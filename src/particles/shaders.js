// Particle shaders recovered verbatim from the site bundle.
export const quadVertex = `in vec3 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export const initFragment = `precision highp float;
in vec2 vUv;
uniform sampler2D initPos;
uniform sampler2D initVel;
layout(location = 0) out vec4 outPosition;
layout(location = 1) out vec4 outVelocity;
void main() {
  outPosition = texture(initPos, vUv);
  outVelocity = texture(initVel, vUv);
}`;

export const simFragment = `precision highp float;

precision highp int;
precision highp sampler2D;

uniform vec2 resolution;
uniform float time;
uniform float delta;

uniform float springStiffness;
uniform float damping;
uniform float viscosity;
uniform float flowStrength;
uniform float flowScale;
uniform float flowSpeed;
uniform float returnSharpness;
uniform float scatterDuration;

uniform float pulseAmplitude;
uniform float burstIntensity;

uniform vec2 uMouseUV;
uniform vec2 uMouseVel;
uniform float uAspect;
uniform float uImpulseScale;

uniform mat4 uMVP;

uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uInteractForce;

// Birthday story controls
uniform float uStir;      // morph swirl kick (decays)
uniform float uSmoke;     // whole figure dissolves upward like smoke
uniform float uFlameOut;  // candle flames blown out -> rising smoke
uniform float uWish;      // 0..1 while she holds to make a wish: flames grow tall and bright
uniform float uGust;      // −1..1 a breeze through the dandelion: its seeds (frost kind) lean
uniform float uFlameLift; // 0..1 each flame gathers into itself and rises off its candle
uniform vec2 uFlameRow;   // candle spacing along x, and the flames' z (to find each flame's centre)
uniform float uCrisp;     // 0 = original loose motion, 1 = tighter so outlines read

uniform float repulsionStrength;
uniform float repulsionRadius;

uniform sampler2D texturePosition;
uniform sampler2D textureVelocity;
uniform sampler2D textureTarget;

in vec2 vUv;

layout(location = 0) out vec4 outPosition;
layout(location = 1) out vec4 outVelocity;

uvec2 _pcg3d16(uvec3 p) {
  uvec3 v = p * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  return v.xy;
}

vec3 _gradient3d(uint hash) {
  vec3 g = vec3(uvec3(hash) & uvec3(0x80000u, 0x40000u, 0x20000u));
  return g * (1.0 / vec3(0x40000, 0x20000, 0x10000)) - 1.0;
}

vec3 BitangentNoise3D(vec3 p) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(p + dot(p, C.yyy));
  vec3 x0 = p - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = i + 32768.5;
  uvec2 hash0 = _pcg3d16(uvec3(i));
  uvec2 hash1 = _pcg3d16(uvec3(i + i1));
  uvec2 hash2 = _pcg3d16(uvec3(i + i2));
  uvec2 hash3 = _pcg3d16(uvec3(i + 1.0));
  vec3 p00 = _gradient3d(hash0.x);
  vec3 p01 = _gradient3d(hash0.y);
  vec3 p10 = _gradient3d(hash1.x);
  vec3 p11 = _gradient3d(hash1.y);
  vec3 p20 = _gradient3d(hash2.x);
  vec3 p21 = _gradient3d(hash2.y);
  vec3 p30 = _gradient3d(hash3.x);
  vec3 p31 = _gradient3d(hash3.y);
  vec4 m = clamp(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0, 1.0);
  vec4 mt = m * m;
  vec4 m4 = mt * mt;
  mt = mt * m;
  vec4 pdotx = vec4(dot(p00, x0), dot(p10, x1), dot(p20, x2), dot(p30, x3));
  vec4 temp = mt * pdotx;
  vec3 gradient0 = -8.0 * (temp.x * x0 + temp.y * x1 + temp.z * x2 + temp.w * x3);
  gradient0 += m4.x * p00 + m4.y * p10 + m4.z * p20 + m4.w * p30;
  pdotx = vec4(dot(p01, x0), dot(p11, x1), dot(p21, x2), dot(p31, x3));
  temp = mt * pdotx;
  vec3 gradient1 = -8.0 * (temp.x * x0 + temp.y * x1 + temp.z * x2 + temp.w * x3);
  gradient1 += m4.x * p01 + m4.y * p11 + m4.z * p21 + m4.w * p31;
  return cross(gradient0, gradient1) * 3918.76;
}

void main() {
  vec2 uv = vUv;

  vec4 posData = texture(texturePosition, uv);
  vec4 velData = texture(textureVelocity, uv);
  vec4 targetData = texture(textureTarget, uv);

  vec3 pos = posData.xyz;
  vec3 vel = velData.xyz;
  vec3 target = targetData.xyz;
  float isFlame = step(1.5, targetData.w) * step(targetData.w, 2.5);

  // Candle flames: coherent sway + flicker; while she holds to wish they stretch up tall
  // and lively; then once out they drift up and spread like smoke.
  if (isFlame > 0.5) {
    float seed = targetData.x * 2.1 + targetData.z * 1.7;
    float h = fract(sin(dot(uv, vec2(12.9898, 78.233))) * 43758.5453);
    float sway = 0.05 + uWish * 0.08;
    target.x += sin(time * 9.0 + seed) * sway + sin(time * 23.0 + h * 6.28) * 0.02;
    target.z += cos(time * 7.0 + seed * 1.3) * sway * 0.6;
    target.y += (sin(time * 14.0 + seed * 1.7) * 0.5 + 0.5) * 0.12 * (1.0 + uWish * 2.0);
    target.y += uWish * h * h * 1.6; // taller flame
    if (uFlameLift > 0.0) {
      float cx = floor(target.x / uFlameRow.x + 0.5) * uFlameRow.x;
      target.x = mix(target.x, cx, uFlameLift * 0.85);
      target.z = mix(target.z, uFlameRow.y, uFlameLift * 0.85);
      target.y += uFlameLift * uFlameLift * 6.0;
    }
    float rise = uFlameOut * (2.5 + h * 7.0);
    target.y += rise;
    target.x += uFlameOut * sin(seed * 3.0 + time * 0.8 + h * 4.0) * (0.4 + h * 1.6);
    target.z += uFlameOut * cos(seed * 2.0 + time * 0.6 + h * 5.0) * (0.4 + h * 1.6);
  }

  // Dandelion seeds lean with the breeze, the outer fluff most.
  float isSeed = step(3.5, targetData.w) * step(targetData.w, 4.5);
  if (isSeed > 0.5 && abs(uGust) > 0.0) {
    float h = fract(sin(dot(uv, vec2(39.3468, 11.135))) * 43758.5453);
    target.x += uGust * (0.35 + h * 0.9);
    target.y -= abs(uGust) * h * 0.25;
  }

  float pulse = 1.0 + burstIntensity * pulseAmplitude * 0.15;
  target *= pulse;
  vel += normalize(pos + vec3(0.001)) * burstIntensity * pulseAmplitude * 0.08;

  
  vec4 clipPos = uMVP * vec4(pos, 1.0);
  float interactMask = 0.0;
  if(clipPos.w > 0.0) {
    vec2 screenUV = clamp((clipPos.xy / clipPos.w) * 0.5 + 0.5, 0.001, 0.999);
    vec2 d = screenUV - uMouseUV;
    d.x *= uAspect;
    interactMask = 1.0 - smoothstep(0.05, 0.12, length(d));
  }
  vec2 fluidVelXY = vec2(uMouseVel.x * uAspect, uMouseVel.y) * 50.0
                  * uImpulseScale * interactMask;
  float rawLen = length(fluidVelXY);
  fluidVelXY *= min(1.0, 1.5 / max(rawLen, 1e-4));
  float fluidMag = min(rawLen, 1.5) * uInteractForce;

  vec3 fluidDisp = uCamRight * fluidVelXY.x + uCamUp * fluidVelXY.y;
  vel += fluidDisp * 0.07 * uInteractForce;

  vec3 toTarget = target - pos;
  float dist = length(toTarget);

  float scatter = velData.w;
  float threshold = 1.0 / max(returnSharpness, 1.0);
  float holdFactor = smoothstep(0.0, threshold, scatter);

  float invFluidStrength = max(0.3, 1.0 - fluidMag * 0.8);
  float springReduction = invFluidStrength * (1.0 - holdFactor * 0.6);
  springReduction = max(springReduction, 0.2);

  float distAmp = mix(1.0 + dist * 0.5, 1.0, scatter);
  float springK = springStiffness * distAmp * springReduction;
  // Small parts (candles, flames) are thinner than the figure's natural jitter,
  // so they get stiffer springs and calmer flow to stay crisp.
  // uCrisp does the same, more gently, for whole story shapes (age, heart, cake) whose
  // outlines must read; the "r" keeps the original's looser, living motion (uCrisp = 0).
  float fine = step(1.5, targetData.w);
  springK *= (1.0 + fine * 2.0 + uCrisp * 1.2) * (1.0 - uSmoke * 0.8);
  vel += toTarget * springK * delta;

  vec3 flowPos = pos * flowScale + vec3(0.0, 0.0, time * flowSpeed);
  float calm = mix(1.0, 0.12, fine) * (1.0 - uCrisp * 0.6);
  float mouseFlowBoost = calm + fluidMag * 2.6 + uStir * 7.0 + uSmoke * 6.0;
  vel += BitangentNoise3D(flowPos) * flowStrength * mouseFlowBoost;
  vel.y += uSmoke * 0.005;

  vec2 repUvStep = vec2(1.0 / resolution.x, 1.0 / resolution.y) * 2.0;
  vec3 repulsionForce = vec3(0.0);
  for(int i = 0; i < 2; i++) {
    vec2 off = i == 0 ? vec2(1.0, 1.0) : vec2(-1.0, -1.0);
    vec3 neighborPos = texture(texturePosition, uv + off * repUvStep).xyz;
    vec3 diff = pos - neighborPos;
    float neighborDist = length(diff);
    if(neighborDist > 0.001 && neighborDist < repulsionRadius * 10.0) {
      float repulse = 1.0 / (neighborDist * neighborDist + 0.1);
      repulsionForce += normalize(diff) * repulse * repulsionStrength;
    }
  }
  vel += repulsionForce;

  float uvStep = 1.0 / resolution.x;
  vec3 velSum = vel;
  velSum += texture(textureVelocity, uv + vec2(uvStep, uvStep)).xyz;
  velSum += texture(textureVelocity, uv + vec2(-uvStep, -uvStep)).xyz;
  vel = mix(vel, velSum / 3.0, viscosity);

  vel *= damping;

  
  float vMag = length(vel);
  vel *= min(1.0, 6.0 / max(vMag, 1e-4));

  float targetScatter = clamp(fluidMag * 2.5, 0.0, 1.0);
  float newScatter;
  if(targetScatter > scatter) {
    newScatter = scatter + (targetScatter - scatter) * min(1.0, delta * 15.0);
  } else {
    newScatter = scatter - delta / max(scatterDuration, 0.01);
  }
  newScatter = clamp(newScatter, 0.0, 1.0);

  
  
  
  float dt60 = delta * 60.0;
  vec3 newPos = pos + vel * dt60;

  
  float prevGlow = posData.w;
  float speed = length(vel);
  float velGlow = clamp((speed - 0.05) * 2.5, 0.0, 1.0);
  float scatterGlow = newScatter * 0.7;
  float impulseMag = length(uMouseVel) * 50.0 * uImpulseScale * interactMask;
  float proxGlow = min(impulseMag * 1.5, 0.8);
  float flameGlow = isFlame * (0.45 + 0.25 * sin(time * 17.0 + pos.y * 9.0)) * (1.0 - uFlameOut);
  float targetGlow = clamp(velGlow + proxGlow + scatterGlow + flameGlow, 0.0, 1.0);
  float glow;
  if (targetGlow > prevGlow) {
    glow = prevGlow + (targetGlow - prevGlow) * min(1.0, delta * 12.0);
  } else {
    glow = prevGlow + (targetGlow - prevGlow) * min(1.0, delta * 3.0);
  }

  outPosition = vec4(newPos, clamp(glow, 0.0, 1.0));
  outVelocity = vec4(vel, newScatter);
}`;

export const renderVertex = `uniform sampler2D positionTexture;
uniform sampler2D velocityTexture;
uniform float extrapolateTau;
uniform float size;
uniform float pixelRatio;
uniform float centerGlowSize;
uniform float centerGlowPulse;
uniform vec3 centerGlowColor;
uniform float centerGlowOpacity;
uniform float burstIntensity;
uniform float uTime;
uniform vec3 glowColor;
uniform vec3 tintColor;
uniform vec3 energyColor;
uniform sampler2D targetTexture;
uniform float uFlameOut;
uniform float uWish;      // flames glow brighter while she wishes
uniform float uFlameLift; // flames rising off as light: their sprites shrink away
uniform float uFlap;      // butterfly wing beat amplitude (0 = off)
uniform float uSizeScale; // sprite size multiplier (small shapes need finer sprites)

attribute vec2 texCoord;
attribute vec3 color;
attribute float aHash;

varying vec3 vColor;
varying vec3 vAddColor;
varying vec3 vBoostColor;

varying vec3 vFx;

void main() {
  vec4 posData = texture2D(positionTexture, texCoord);
  vec4 velData = texture2D(velocityTexture, texCoord);
  vec3 currVel = velData.xyz;
  
  
  vec3 pos = posData.xyz + currVel * extrapolateTau;
  float glow = posData.w;
  float scatter = velData.w;
  float speed = length(currVel);

  vColor = color;

  float distToCenter = length(pos);
  float glowRadius = centerGlowSize * centerGlowPulse;
  float centerGlow = 1.0 - smoothstep(0.0, glowRadius, distToCenter);
  centerGlow *= centerGlow;

  
  
  float speedMix = smoothstep(0.05, 0.5, speed) * 0.5;
  vAddColor = glowColor * glow * 1.5
    + centerGlowColor * centerGlow * centerGlowOpacity
    + energyColor * speedMix;
  vBoostColor = tintColor
    * (1.3 * (1.0 + glow * 0.4 + centerGlow * 0.3 + burstIntensity));

  // Candle flames: hot orange core → pale gold tips; blown out → soft grey smoke.
  // Candles: pale wax with soft pink stripes.
  float kind = texture2D(targetTexture, texCoord).w;
  float isFlame = step(1.5, kind) * step(kind, 2.5);
  float isCandle = step(2.5, kind) * step(kind, 3.5);
  float isFrost = step(3.5, kind) * step(kind, 4.5);
  float isDark = step(4.5, kind);
  // Dark accents (butterfly body, wing borders and veins): deep violet.
  if (isDark > 0.5) {
    vColor = mix(vec3(0.07, 0.02, 0.2), vec3(0.16, 0.05, 0.36), aHash);
    vAddColor *= 0.25;
    vBoostColor = vec3(1.15);
  }
  if (isCandle > 0.5) {
    float stripe = smoothstep(-0.2, 0.2, sin((pos.y - pos.x * 0.6) * 7.0));
    vColor = mix(vec3(0.95, 0.92, 0.95), vec3(0.85, 0.4, 0.75), stripe);
    vAddColor *= 0.4;
  }
  // Frosting: soft cream with a hint of lilac, so tiers separate from the sponge.
  if (isFrost > 0.5) {
    vColor = mix(vec3(0.9, 0.84, 0.92), vec3(1.0, 0.96, 0.98), aHash);
    vAddColor *= 0.3;
  }
  if (isFlame > 0.5) {
    vec3 flame = mix(vec3(1.0, 0.42, 0.06), vec3(1.0, 0.88, 0.5), aHash);
    vec3 smoke = vec3(0.62, 0.58, 0.66);
    vColor = mix(flame, smoke, uFlameOut);
    vAddColor = mix(flame * (0.25 + glow * 0.35) * (1.0 + uWish * 1.6), vec3(0.0), uFlameOut);
    vBoostColor = mix(vec3(1.1 + uWish * 0.35), vec3(1.0), uFlameOut);
  }

  float blowoutKey = clamp(
    glow * 0.7 +
    burstIntensity * 0.5 +
    scatter * 0.45 +
    smoothstep(0.08, 0.45, speed) * 0.45,
    0.0, 1.0
  );
  vFx = vec3(
    1.0 + 0.05 * sin(uTime * 1.5 + aHash * 6.28318),
    scatter * 0.2,
    smoothstep(0.25, 0.95, blowoutKey) * 0.25
  );

  // Butterfly: fold both wings up about the body axis (local y). Done here, not in the
  // simulation, so the beat stays crisp whatever the spring lag is.
  if (uFlap > 0.0) {
    float beat = 0.5 + 0.5 * sin(uTime * 13.0);
    float th = uFlap * (0.16 + 1.0 * beat * beat);
    float ax = abs(pos.x);
    pos.z += ax * sin(th);
    pos.x *= cos(th);
  }

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  float sizeAttenuation = 350.0 / -mvPosition.z;
  float bloomScale = 1.0 + glow * 0.35;
  gl_PointSize = size * uSizeScale * pixelRatio * sizeAttenuation * bloomScale;


  gl_PointSize = clamp(gl_PointSize, 2.0, 100.0) * 0.84;
  gl_PointSize *= 1.0 - (isFlame + isCandle) * 0.3 - (isFrost + isDark) * 0.15; // finer sprites keep small parts readable
  gl_PointSize *= 1.0 - isFlame * uFlameLift * 0.97;
}`;

export const renderFragment = `varying vec3 vColor;
varying vec3 vAddColor;
varying vec3 vBoostColor;
varying vec3 vFx;

uniform vec3 lightDirView;
uniform vec3 halfDirView;
uniform float uPresence;

uniform vec3 rimColorCool;
uniform vec3 rimColorWarm;
uniform vec3 specColor;

void main() {
  
  
  vec2 uv = (gl_PointCoord - 0.5) * 0.84;
  float dist = length(uv);

  float solidEdge = 0.42;
  if(dist > solidEdge) discard;

  float z = sqrt(max(0.0, 0.25 - dist * dist));
  
  vec3 normal = vec3(uv.x, -uv.y, z) * 2.0;

  float NdotL = max(dot(normal, lightDirView), 0.0);
  float diffuse = NdotL * 0.4 + 0.6;
  float shadow = smoothstep(-0.3, 0.4, normal.y) * 0.25 + 0.75;

  float rim = 1.0 - max(normal.z, 0.0);
  float rim2 = rim * rim;
  float rimGlow = rim2 * rim * 0.4;

  vec3 baseColor = vColor * diffuse * shadow * 1.2;

  
  float backLit = 1.0 - NdotL;
  baseColor += vColor * (backLit * backLit * 0.18);

  
  vec3 rimMix = mix(rimColorWarm, rimColorCool, rim2);
  baseColor += rimMix * rimGlow;

  float sN = max(dot(normal, halfDirView), 0.0);
  float s2 = sN * sN;
  float s4 = s2 * s2;
  float s8 = s4 * s4;
  float s16 = s8 * s8;
  float spec = s16 * s8 * 0.25;
  baseColor += specColor * spec;

  
  baseColor += vAddColor;

  
  float luma = dot(baseColor, vec3(0.299, 0.587, 0.114));
  baseColor = mix(baseColor, vec3(luma), vFx.y);

  
  baseColor *= vFx.x;

  vec3 boosted = baseColor * vBoostColor;

  
  
  
  baseColor = mix(boosted, vec3(1.8), vFx.z);

  
  
  float ditherNoise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  baseColor += ditherNoise / 255.0;

  float alpha = 1.0 - smoothstep(0.36, solidEdge, dist);

  gl_FragColor = vec4(baseColor, alpha * uPresence);
}`;
