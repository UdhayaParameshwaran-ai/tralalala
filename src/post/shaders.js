// Post-processing shaders recovered verbatim from the site's bundle.
//   TRANSITION_*  : intro "ring reveal" (D_ / Ore), used by IntroTransition (tS)
//   FLUID_*       : cursor fluid sim passes (Tl, sZ, rZ, oZ, aZ, lZ, cZ, uZ, hZ)
//   FLUID_EFFECT  : fluid composite effect with CA + ASCII (pZ)
//   PAGE_BG       : PageBackgroundEffect (QZ) — fills transparent areas with the page colour

export const TRANSITION_VERTEX = /* glsl */ `varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const TRANSITION_FRAGMENT = /* glsl */ `uniform sampler2D homeTexture;
uniform sampler2D uForegroundTexture;
uniform sampler2D uNoise;
uniform float uNoiseStrength;
uniform float uTransition;
uniform vec2 uResolution;

uniform float uRingWidth;
uniform float uRingSharpness;
uniform float uRingGlow;
uniform float uCARingStrength;
uniform float uCARadialStrength;
uniform float uEdgeSoftness;
uniform float uDesatSpeed;
uniform float uGridSize;
uniform float uGridStrength;
uniform float uOutroMode;

uniform float uForegroundFade;
uniform vec2 uCenter;

varying vec2 vUv;

void main() {
  float t = 1.0 - uTransition;
  vec2 uv = vUv;

  if(t < 0.001) {
    if (uOutroMode > 0.5) {
      gl_FragColor = texture2D(homeTexture, uv);
    } else {
      gl_FragColor = vec4(0.0);
    }
    return;
  }

  if(t > 0.999) {
    if (uOutroMode > 0.5) {
      vec4 fgOnly = texture2D(uForegroundTexture, uv);
      gl_FragColor = vec4(fgOnly.rgb, fgOnly.a * (1.0 - uForegroundFade));
    } else {
      gl_FragColor = texture2D(homeTexture, uv);
    }
    return;
  }

  float aspect = uResolution.x / uResolution.y;
  vec2 coord = (uv - uCenter) * vec2(aspect, 1.0);
  float distToCenter = length(coord);

  vec2 noiseUv = (uv - 0.5) * 0.8 + 0.5;
  float noiseVal = texture2D(uNoise, noiseUv).r - 0.5;
  float noiseMask = smoothstep(0.0, 0.4, t) * smoothstep(1.0, 0.6, t);
  float distortion = noiseVal * uNoiseStrength * noiseMask;

  vec2 farCorner = max(uCenter, 1.0 - uCenter) * vec2(aspect, 1.0);
  float maxRadius = length(farCorner) * 1.3;
  float radius = maxRadius * t;
  float circle = radius - distToCenter + distortion;

  float ringEnvelope = pow(1.0 - t, 0.6);

  float primaryRing = pow(clamp(1.0 - abs(circle * uRingWidth), 0.0, 1.0), uRingSharpness);
  float secondaryRing = pow(clamp(1.0 - abs((circle - 0.06) * uRingWidth * 0.5), 0.0, 1.0), uRingSharpness * 0.5) * 0.3;
  float ringFactor = ringEnvelope * (primaryRing + secondaryRing);

  vec2 gridCell = floor(uv * uGridSize) / uGridSize;
  vec2 cellNoise = texture2D(uNoise, gridCell * 0.5 + 0.25).rg - 0.5;
  float gridMask = ringFactor * uGridStrength;
  vec2 gridOffset = cellNoise * gridMask;

  vec2 lensDir = normalize(coord + 0.0001);

  float lensStrength = ringFactor * 0.04;
  vec2 lensedUv = uv + lensDir * lensStrength + gridOffset;
  lensedUv = clamp(lensedUv, 0.0, 1.0);

  float ringCA = ringFactor * uCARingStrength;
  float radialCA = (1.0 - t) * distToCenter * uCARadialStrength;
  float totalCA = ringCA + radialCA;

  vec2 offsetR = lensDir * totalCA;
  vec2 offsetG = lensDir * totalCA * 0.25;
  vec2 offsetB = -lensDir * totalCA;

  float revealMask = smoothstep(-uEdgeSoftness, uEdgeSoftness, circle);

  float r = texture2D(homeTexture, clamp(lensedUv + offsetR, 0.0, 1.0)).r;
  float g = texture2D(homeTexture, clamp(lensedUv + offsetG, 0.0, 1.0)).g;
  float b = texture2D(homeTexture, clamp(lensedUv + offsetB, 0.0, 1.0)).b;
  vec3 scene = vec3(r, g, b);

  float glowIntensity = ringFactor * uRingGlow;
  scene = mix(scene, vec3(1.0), glowIntensity * 0.5);
  scene *= 1.0 + glowIntensity * 0.8;

  float lum = dot(scene, vec3(0.299, 0.587, 0.114));
  float sat = smoothstep(0.0, uDesatSpeed, revealMask * t);
  scene = mix(vec3(lum), scene, sat);

  float edgeFade = smoothstep(0.0, 0.08, t);

  if (uOutroMode > 0.5) {
    float effectiveReveal = revealMask * edgeFade;
    vec4 bg = texture2D(homeTexture, uv);
    vec4 fg = texture2D(uForegroundTexture, uv);
    fg.a *= 1.0 - uForegroundFade;
    vec3 rgb = mix(bg.rgb, fg.rgb, effectiveReveal);
    rgb = mix(rgb, vec3(1.0), glowIntensity * 0.5 * edgeFade);
    float alpha = mix(bg.a, fg.a, effectiveReveal);
    gl_FragColor = vec4(rgb, alpha);
  } else {
    gl_FragColor = vec4(scene, revealMask * edgeFade);
  }
}`;

// ---------------------------------------------------------------------------
// Fluid simulation (stable-fluids style), driven by pointer splats.

export const FLUID_VERTEX = /* glsl */ `#ifdef USE_V_UV
  varying vec2 vUv;
#endif

#ifdef USE_OFFSETS
  varying vec2 vL;
  varying vec2 vR;
  varying vec2 vT;
  varying vec2 vB;
  uniform vec2 texelSize;
#endif

void main() {
  #ifdef USE_V_UV
    vUv = uv;
  #endif

  #ifdef USE_OFFSETS
    vL = uv - vec2(texelSize.x, 0.0);
    vR = uv + vec2(texelSize.x, 0.0);
    vT = uv + vec2(0.0, texelSize.y);
    vB = uv - vec2(0.0, texelSize.y);
  #endif

  gl_Position = vec4(position, 1.0);
}`;

export const FLUID_CLEAR = /* glsl */ `precision highp float;

varying vec2 vUv;
uniform sampler2D uTexture;
uniform float uClearValue;

void main() { gl_FragColor = uClearValue * texture2D(uTexture, vUv); }`;

export const FLUID_CURL = /* glsl */ `precision highp float;

varying vec2 vL;
varying vec2 vR;
varying vec2 vT;
varying vec2 vB;

uniform sampler2D uVelocity;

void main() {
    float L = texture2D(uVelocity, vL).y;
    float R = texture2D(uVelocity, vR).y;
    float T = texture2D(uVelocity, vT).x;
    float B = texture2D(uVelocity, vB).x;
    float vorticity = R - L - T + B;
    gl_FragColor = vec4(vorticity, 0.0, 0.0, 1.0);
}`;

export const FLUID_DIVERGENCE = /* glsl */ `precision highp float;

varying highp vec2 vUv;
varying highp vec2 vL;
varying highp vec2 vR;
varying highp vec2 vT;
varying highp vec2 vB;

uniform sampler2D uVelocity;

void main() {
    float L = texture2D(uVelocity, vL).x;
    float R = texture2D(uVelocity, vR).x;
    float T = texture2D(uVelocity, vT).y;
    float B = texture2D(uVelocity, vB).y;

    vec2 C = texture2D(uVelocity, vUv).xy;

    if(vL.x < 0.0) { L = -C.x; }
    if(vR.x > 1.0) { R = -C.x; }
    if(vT.y > 1.0) { T = -C.y; }
    if(vB.y < 0.0) { B = -C.y; }

    float div = 0.5 * (R - L + T - B);
    gl_FragColor = vec4(div, 0.0, 0.0, 1.0);
}`;

export const FLUID_GRADIENT_SUBTRACT = /* glsl */ `precision highp float;

varying highp vec2 vUv;
varying highp vec2 vL;
varying highp vec2 vR;
varying highp vec2 vT;
varying highp vec2 vB;

uniform sampler2D uPressure;
uniform sampler2D uVelocity;

void main() {
    float L = texture2D(uPressure, vL).x;
    float R = texture2D(uPressure, vR).x;
    float T = texture2D(uPressure, vT).x;
    float B = texture2D(uPressure, vB).x;

    vec2 velocity = texture2D(uVelocity, vUv).xy;
    velocity.xy -= vec2(R - L, T - B);

    gl_FragColor = vec4(velocity, 0.0, 1.0);
}`;

export const FLUID_PRESSURE = /* glsl */ `precision highp float;

varying highp vec2 vUv;
varying highp vec2 vL;
varying highp vec2 vR;
varying highp vec2 vT;
varying highp vec2 vB;

uniform sampler2D uPressure;
uniform sampler2D uDivergence;

void main() {
    float L = texture2D(uPressure, vL).x;
    float R = texture2D(uPressure, vR).x;
    float T = texture2D(uPressure, vT).x;
    float B = texture2D(uPressure, vB).x;
    float C = texture2D(uPressure, vUv).x;

    float divergence = texture2D(uDivergence, vUv).x;
    float pressure = (L + R + B + T - divergence) * 0.25;

    gl_FragColor = vec4(pressure, 0.0, 0.0, 1.0);
}`;

export const FLUID_SPLAT = /* glsl */ `precision highp float;

varying vec2 vUv;

uniform sampler2D uTarget;
uniform float aspectRatio;
uniform vec3 uColor;
uniform vec2 uPointer;
uniform float uRadius;

void main() {
    vec2 p = vUv - uPointer.xy;
    p.x *= aspectRatio;

    vec3 splat = exp(-dot(p, p) / uRadius) * uColor;
    vec3 base = texture2D(uTarget, vUv).xyz;

    gl_FragColor = vec4(base + splat, 1.0);
}`;

export const FLUID_ADVECTION = /* glsl */ `precision highp float;

varying vec2 vUv;
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 texelSize;
uniform float dt;
uniform float uDissipation;

void main() {
    vec2 coord = vUv - dt * texture2D(uVelocity, vUv).xy * texelSize;
    gl_FragColor = uDissipation * texture2D(uSource, coord);
    gl_FragColor.a = 1.0;
}`;

export const FLUID_VORTICITY = /* glsl */ `precision highp float;

varying vec2 vUv;
varying vec2 vL;
varying vec2 vR;
varying vec2 vT;
varying vec2 vB;

uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform float uCurlValue;
uniform float dt;

void main() {
    float L = texture2D(uCurl, vL).x;
    float R = texture2D(uCurl, vR).x;
    float T = texture2D(uCurl, vT).x;
    float B = texture2D(uCurl, vB).x;
    float C = texture2D(uCurl, vUv).x;

    vec2 force = vec2(abs(T) - abs(B), abs(R) - abs(L)) * 0.5;
    force /= length(force) + 1.;
    force *= uCurlValue * C;
    force.y *= -1.;

    vec2 vel = texture2D(uVelocity, vUv).xy;
    gl_FragColor = vec4(vel + force * dt, 0.0, 1.0);
}`;

export const FLUID_EFFECT = /* glsl */ `precision highp float;

uniform sampler2D tFluid;

uniform vec3 uColor;
uniform vec3 uBackgroundColor;

uniform float uDistort;
uniform float uIntensity;
uniform float uRainbow;
uniform float uBlend;
uniform float uShowBackground;

uniform float uChromaticAberration;
uniform float uAsciiIntensity;
uniform float uFluidActive;
uniform vec2 uResolution;

uniform float uTopFadeBand;
uniform float uTopFadeAmount;

#define TOP_FADE_SPAN 3.0

float asciiChar(float brightness, vec2 cellUv) {
    float level = floor(brightness * 6.0);

    if(level < 1.0)
        return 0.0;

    if(level < 2.0) {
        vec2 d = cellUv - vec2(0.5, 0.25);
        return smoothstep(0.15, 0.05, length(d));
    }

    if(level < 3.0) {
        vec2 d1 = cellUv - vec2(0.5, 0.3);
        vec2 d2 = cellUv - vec2(0.5, 0.7);
        return max(smoothstep(0.15, 0.05, length(d1)), smoothstep(0.15, 0.05, length(d2)));
    }

    if(level < 4.0) {
        float h = smoothstep(0.18, 0.08, abs(cellUv.y - 0.5)) * smoothstep(0.45, 0.15, abs(cellUv.x - 0.5));
        float v = smoothstep(0.18, 0.08, abs(cellUv.x - 0.5)) * smoothstep(0.45, 0.15, abs(cellUv.y - 0.5));
        return max(h, v);
    }

    if(level < 5.0) {
        float h1 = smoothstep(0.12, 0.04, abs(cellUv.y - 0.35));
        float h2 = smoothstep(0.12, 0.04, abs(cellUv.y - 0.65));
        float v1 = smoothstep(0.12, 0.04, abs(cellUv.x - 0.35));
        float v2 = smoothstep(0.12, 0.04, abs(cellUv.x - 0.65));
        return max(max(h1, h2), max(v1, v2));
    }

    float outer = smoothstep(0.48, 0.38, length(cellUv - vec2(0.5)));
    float inner = smoothstep(0.18, 0.28, length(cellUv - vec2(0.55, 0.55)));
    return outer * inner;
}

vec4 sampleChromatic(vec2 uv, vec2 dir, float amount) {
    float r = texture2D(inputBuffer, uv + dir * amount).r;
    vec4 center = texture2D(inputBuffer, uv);
    float b = texture2D(inputBuffer, uv - dir * amount).b;
    return vec4(r, center.g, b, center.a);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {

    if(uFluidActive < 0.5) {
        outputColor = inputColor;
        return;
    }

    vec3 fluidColor = texture2D(tFluid, uv).rgb;

    float topBand = 1.0;
    if(uTopFadeBand > 0.0) {
        topBand = smoothstep(uTopFadeBand, uTopFadeBand * TOP_FADE_SPAN, 1.0 - uv.y);
    }
    fluidColor *= mix(1.0, topBand, uTopFadeAmount);

    float fluidLen = length(fluidColor);

    vec2 distortedUv = uv - fluidColor.rg * uDistort * 0.001;

    vec2 caDir = normalize(fluidColor.rg + vec2(0.001));
    float caAmount = fluidLen * uChromaticAberration * 0.0008;
    vec4 texColor;
    if(caAmount > 0.0001) {
        texColor = sampleChromatic(distortedUv, caDir, caAmount);
    } else {
        texColor = texture2D(inputBuffer, distortedUv);
    }

    float intensity = fluidLen * uIntensity * 0.0001;

    vec3 selectedColor = uColor * fluidLen;

    vec4 colorForFluidEffect = vec4(uRainbow == 1.0 ? fluidColor : selectedColor, 1.0);

    vec4 computedBgColor = uShowBackground != 0.0 ? vec4(uBackgroundColor, 1.0) : vec4(0.0, 0.0, 0.0, 0.0);

    float presence = min(fluidLen, 1.0);
    vec4 computedFluidColor = mix(texColor, colorForFluidEffect, uBlend * 0.01 * presence);

    vec4 finalColor;

    if(uShowBackground > 0.5) {
        finalColor = texColor.a < 0.1
            ? mix(computedBgColor, colorForFluidEffect, intensity)
            : mix(computedFluidColor, computedBgColor, 1.0 - texColor.a);
    } else {
        finalColor = computedFluidColor;
        finalColor.rgb += colorForFluidEffect.rgb * intensity;
    }

    if(uAsciiIntensity > 0.0 && fluidLen > 0.01) {
        float cellSize = 8.0;
        vec2 res = uResolution;
        vec2 pixelCoord = distortedUv * res;

        vec2 cellIndex = floor(pixelCoord / cellSize);
        vec2 cellUv = fract(pixelCoord / cellSize);

        vec2 cellCenterUv = (cellIndex + 0.5) * cellSize / res;
        vec4 cellColor = texture2D(inputBuffer, cellCenterUv);
        float brightness = dot(cellColor.rgb, vec3(0.299, 0.587, 0.114));

        float charValue = asciiChar(brightness, cellUv);

        vec3 asciiColor = mix(finalColor.rgb, vec3(1.0), charValue * 0.3);
        vec4 asciiOutput = vec4(asciiColor, finalColor.a);

        float asciiMix = clamp(fluidLen * uAsciiIntensity * 0.04, 0.0, 0.5);
        finalColor = mix(finalColor, asciiOutput, asciiMix);
    }

    outputColor = finalColor;
}`;

export const PAGE_BG = /* glsl */ `precision highp float;

uniform vec3 uPageBg;

vec3 encode(vec3 c) {
    return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(0.41666)) - 0.055, step(vec3(0.0031308), c));
}

vec3 decode(vec3 c) {
    return mix(c / 12.92, pow((max(c, 0.0) + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    if(inputColor.a >= 1.0) {
        outputColor = vec4(inputColor.rgb, 1.0);
        return;
    }

    vec3 blended = encode(inputColor.rgb) + uPageBg * (1.0 - inputColor.a);
    outputColor = vec4(decode(blended), 1.0);
}`;
