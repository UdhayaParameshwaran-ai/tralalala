// Energy burst + floor ripple shaders, verbatim from the site bundle.
export const burstVertex = `uniform float time;
uniform float size;
uniform float pixelRatio;

attribute float aSpawnTime;
attribute float aLifetime;
attribute vec3 aVelocity;
attribute vec3 aSpawnPos;
attribute float aPhase;

varying float vAlpha;
varying float vAge;

void main() {
  float age = time - aSpawnTime;
  float progress = clamp(age / aLifetime, 0.0, 1.0);

  
  if(progress >= 1.0 || aSpawnTime < 0.0) {
    gl_Position = vec4(0.0, 0.0, -999.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    return;
  }

  
  float decel = 1.0 - progress * 0.6;
  vec3 pos = aSpawnPos + aVelocity * age * decel;

  
  float swirlAngle = age * (2.0 + aPhase * 3.0);
  vec3 radial = normalize(pos + vec3(0.001));
  
  vec3 up = abs(radial.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 tangent = normalize(cross(radial, up));
  vec3 bitangent = cross(radial, tangent);
  float swirlRadius = (0.9 + aPhase * 0.5) * (1.0 - progress);
  pos += tangent * sin(swirlAngle) * swirlRadius + bitangent * cos(swirlAngle) * swirlRadius;

  
  float waveFreq = 3.0 + aPhase * 4.0;
  float waveAmp = 0.4 * (1.0 - progress * 0.8);
  pos.x += sin(age * waveFreq + aPhase * 6.28) * waveAmp;
  pos.y += cos(age * waveFreq * 0.7 + aPhase * 4.0) * waveAmp * 0.6;

  
  float fadeIn = smoothstep(0.0, 0.05, progress);
  float fadeOut = 1.0 - smoothstep(0.4, 1.0, progress);
  vAlpha = fadeIn * fadeOut;
  vAge = progress;

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  
  float sizeScale = (1.0 - progress * 0.7) * (0.7 + aPhase * 0.6);
  float sizeAttenuation = 350.0 / -mvPosition.z;
  gl_PointSize = size * pixelRatio * sizeAttenuation * sizeScale;
  gl_PointSize = clamp(gl_PointSize, 1.0, 60.0);
}`;

export const burstFragment = `uniform vec3 color;
uniform vec3 glowColor;

varying float vAlpha;
varying float vAge;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float dist = length(uv);

  if(dist > 0.5)
    discard;

  
  float core = 1.0 - smoothstep(0.0, 0.15, dist);
  float glow = 1.0 - smoothstep(0.0, 0.5, dist);
  glow = pow(glow, 2.0);

  
  vec3 col = mix(glowColor, color, smoothstep(0.0, 0.3, vAge));

  
  col += glowColor * core * 0.8;

  
  col *= 1.5 + core * 2.0;

  float alpha = glow * vAlpha;

  gl_FragColor = vec4(col, alpha);
}`;

export const rippleVertex = `varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const rippleFragment = `uniform float time;
uniform float waveDuration;
uniform float waveStartTimes[4];
uniform float waveRadius;
uniform float planeSize;
uniform vec3 color;
uniform vec3 glowColor;

varying vec2 vUv;

float easeOutCubic(float t) {
  return 1.0 - pow(1.0 - t, 3.0);
}

float renderWave(float dist, float waveProgress) {
  if(waveProgress <= 0.0 || waveProgress >= 1.0)
    return 0.0;

  float smoothProgress = easeOutCubic(waveProgress);
  float currentRadius = smoothProgress * waveRadius;

  
  float ringWidth = 0.06 * (1.0 - smoothProgress * 0.5);
  float ringInner = smoothstep(currentRadius - ringWidth, currentRadius, dist);
  float ringOuter = 1.0 - smoothstep(currentRadius, currentRadius + ringWidth, dist);
  float ring = ringInner * ringOuter;

  
  float glowWidth = 0.4;
  float outerGlow = 1.0 - smoothstep(currentRadius, currentRadius + glowWidth, dist);
  outerGlow = pow(outerGlow, 3.0) * 0.15;

  
  float fade = 1.0 - smoothstep(0.1, 0.7, waveProgress);
  fade = pow(fade, 2.0);

  float alpha = (ring + outerGlow) * fade;
  alpha *= smoothstep(0.0, 0.03, waveProgress);

  return alpha;
}

void main() {
  vec2 center = vUv - 0.5;
  float dist = length(center) * planeSize;

  
  float totalAlpha = 0.0;
  for(int i = 0; i < 4; i++) {
    float waveTime = time - waveStartTimes[i];
    float waveProgress = clamp(waveTime / waveDuration, 0.0, 1.0);
    totalAlpha += renderWave(dist, waveProgress);
  }

  
  totalAlpha = min(totalAlpha, 0.6);

  vec3 finalColor = mix(color, glowColor, totalAlpha * 0.3);

  gl_FragColor = vec4(finalColor, totalAlpha);
}`;
