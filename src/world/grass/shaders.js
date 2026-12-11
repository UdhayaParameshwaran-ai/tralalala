// GLSL for the grass field, terrain, water and height bake.
// Generated verbatim from the site bundle (minified names in brackets).

/** Shared terrain sampling helpers prepended to terrain/grass/water vertex shaders [YT] */
export const TERRAIN_COMMON = /* glsl */ `uniform sampler2D uBakedHeight;
uniform float uBakeWorldSize;
uniform float uWaterLevelWorld;
uniform float uShoreSize;

float getTerrainHeight(vec2 worldXZ) {
    vec2 uv = worldXZ / uBakeWorldSize + 0.5;
    return texture2D(uBakedHeight, uv).r;
}

vec4 getTerrainData(vec2 worldXZ) {
    vec3 data = texture2D(uBakedHeight, worldXZ / uBakeWorldSize + 0.5).rgb;
    vec3 n = normalize(vec3(data.g * 2.0 - 1.0, 1.0, data.b * 2.0 - 1.0));
    return vec4(data.r, n);
}

float fastHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}`;

/** Terrain vertex body [Wte] */
export const TERRAIN_VERTEX_BODY = /* glsl */ `uniform vec2 uTileOrigin;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vHeight;
varying float vViewDist;

#include <fog_pars_vertex>

void main() {
    vec2 stableXZ = uTileOrigin + position.xz;

    
    vec4 terrainData = getTerrainData(stableXZ);
    float h = terrainData.x;
    vec3 normal = terrainData.yzw;

    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    worldPos.y += h;

    vWorldPos = worldPos.xyz;
    vNormal = normal;
    vHeight = h;
    vec4 viewPos = viewMatrix * worldPos;
    vViewDist = length(viewPos.xyz);
    gl_Position = projectionMatrix * viewPos;

    vec4 mvPosition = viewPos;
    #include <fog_vertex>
}`;

/** Terrain fragment [qte] */
export const TERRAIN_FRAGMENT = /* glsl */ `uniform vec3 uGroundColor;
uniform vec3 uGrassTexColor;
uniform float uWaterLevelWorld;
uniform float uShoreSize;
uniform sampler2D uGrassTexture;
uniform vec3 uTipColor;
uniform float uNight;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vHeight;
varying float vViewDist;

float _patternHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

float grassPattern(vec2 uv) {
    float n1 = _patternHash(floor(uv * 40.0));
    float n2 = _patternHash(floor(uv * 80.0));
    
    
    return mix(0.55, 1.05, n1 * 0.6 + n2 * 0.4);
}

#include <fog_pars_fragment>

void main() {
    
    float shoreBlend = smoothstep(uWaterLevelWorld - uShoreSize, uWaterLevelWorld + uShoreSize * 2.0, vHeight);

    
    
    vec3 sandColor = mix(vec3(0.35, 0.22, 0.38), vec3(0.075, 0.045, 0.135), uNight);

    
    float heightBlend = smoothstep(-8.0, 8.0, vHeight);
    vec3 grassBlend = mix(uGroundColor, uGrassTexColor, heightBlend);

    
    float slope = 1.0 - vNormal.y;
    float rockBlend = smoothstep(0.3, 0.6, slope);
    vec3 rockColor = mix(vec3(0.25, 0.15, 0.3), vec3(0.058, 0.032, 0.10), uNight);

    
    vec3 color = mix(sandColor, grassBlend, shoreBlend);
    color = mix(color, rockColor, rockBlend);

    float pattern = grassPattern(vWorldPos.xz);
    color *= pattern;

    
    
    
    
    float grassTexBlend = smoothstep(60.0, 150.0, vViewDist) * shoreBlend * (1.0 - rockBlend);
    vec3 grassTint = mix(color, uTipColor * 0.9, 0.4) * 0.839;
    color = mix(color, grassTint, grassTexBlend);

    
    float wetness = 1.0 - smoothstep(uWaterLevelWorld - uShoreSize * 0.5, uWaterLevelWorld + uShoreSize, vHeight);
    color *= mix(1.0, 0.7, wetness);

    
    
    vec3 lightDir = normalize(vec3(5.0, 10.0, 22.0));
    float NdotL = dot(vNormal, lightDir);
    float diffuse = max(0.0, NdotL * 0.5 + 0.5);
    float ambientLevel = mix(0.45, 0.22, uNight);
    vec3 keyColor = mix(vec3(0.85, 0.8, 0.75), vec3(0.42, 0.32, 0.55), uNight);
    float keyGain = mix(0.55, 0.32, uNight);
    vec3 light = vec3(ambientLevel) + keyColor * diffuse * keyGain;
    color *= light;

    gl_FragColor = vec4(color, 1.0);

    #include <fog_fragment>
}`;

/** Grass/flower billboard vertex body [$te] */
export const GRASS_VERTEX_BODY = /* glsl */ `uniform float uTime;
uniform float uWindSpeed;
uniform float uWindStrength;
uniform float uBillboardHeight;
uniform vec2 uTileOrigin;
uniform float uFadeDist;
uniform vec2 uOfficeCenter;
uniform vec2 uOfficeHalf;

attribute vec4 aData;

varying vec2 vUv;
varying float vFadeAlpha;
varying float vViewDist;
#ifdef USE_FLOWER_VARIANTS
varying float vTexIndex;
#endif

#include <fog_pars_vertex>

mat3 rotateY(float a) {
    float c = cos(a); float s = sin(a);
    return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
}

void main() {
    vec3 offset = vec3(aData.x, 0.0, aData.y);
    float windScale = aData.z;

    
    vec2 stableXZ = uTileOrigin + offset.xz;

    
    float terrainH = getTerrainHeight(stableXZ);

    
    float shoreFade = smoothstep(uWaterLevelWorld, uWaterLevelWorld + uShoreSize, terrainH);

    
    vec2 od = abs(stableXZ - uOfficeCenter) - uOfficeHalf;
    float officeDist = length(max(od, 0.0)) + min(max(od.x, od.y), 0.0);
    float fade = shoreFade * smoothstep(0.0, 3.0, officeDist);

    
    
    vec3 originView = (modelViewMatrix * vec4(offset.x, terrainH, offset.z, 1.0)).xyz;
    float collapseDist = uFadeDist + 8.0;

    if (fade < 0.01 || dot(originView, originView) > collapseDist * collapseDist) {
        gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
        vUv = vec2(0.0);
        vFadeAlpha = 0.0;
        vViewDist = 9999.0;
        return;
    }

    
    float seed1 = fastHash(stableXZ * 0.37);
    float seed2 = fastHash(stableXZ * 0.73);
    float rotation = seed1 * 6.2831853;
    float scale = 0.7 + seed2 * 0.6;

    
    if (windScale < 0.5) {
        scale *= 1.8;
    }

    
    
    
    vec3 p = position;
    if (windScale < 0.5 && gl_VertexID >= PLANE_VERTS) {
        gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
        vUv = vec2(0.0);
        vFadeAlpha = 0.0;
        vViewDist = 9999.0;
        return;
    }
    p = rotateY(rotation) * p;
    p *= scale * fade;

    
    
    
    float windMask = clamp(position.y / uBillboardHeight, 0.0, 1.0) * windScale;
    float windPhase = stableXZ.x * 0.3 + stableXZ.y * 0.2 + seed1 * 5.0;
    float wind = sin(uTime * uWindSpeed * 1.5 + windPhase) * uWindStrength;
    float gusts = sin(uTime * uWindSpeed * 0.4 + stableXZ.x * 0.08) * uWindStrength * 0.5;
    p.x += (wind + gusts) * windMask;
    p.z += wind * windMask * 0.3;

    
    vec3 finalPos = offset + p;
    finalPos.y += terrainH;

    vec4 worldPosition = modelMatrix * vec4(finalPos, 1.0);
    vec4 viewPosition = viewMatrix * worldPosition;
    gl_Position = projectionMatrix * viewPosition;

    vUv = uv;
#ifdef USE_FLOWER_VARIANTS
    vTexIndex = aData.w;
#endif

    
    vViewDist = length(viewPosition.xyz);
    vFadeAlpha = 1.0 - smoothstep(uFadeDist * 0.85, uFadeDist, vViewDist);

    vec4 mvPosition = viewPosition;
    #include <fog_vertex>
}`;

/** Grass/flower fragment [MP] */
export const GRASS_FRAGMENT = /* glsl */ `uniform sampler2D uGrassTexture;
#ifdef USE_FLOWER_VARIANTS
uniform sampler2D uGrassTexture1;
uniform sampler2D uGrassTexture2;
#endif
uniform vec3 uTipColor;
uniform vec3 uBaseColor;

varying vec2 vUv;
varying float vFadeAlpha;
varying float vViewDist;
#ifdef USE_FLOWER_VARIANTS
varying float vTexIndex;
#endif

#include <fog_pars_fragment>

void main() {
    vec4 tex;
#ifdef USE_FLOWER_VARIANTS
    int idx = int(vTexIndex + 0.5);
    if(idx == 1) {
        tex = texture2D(uGrassTexture1, vUv);
    } else if(idx == 2) {
        tex = texture2D(uGrassTexture2, vUv);
    } else {
        tex = texture2D(uGrassTexture, vUv);
    }
#else
    tex = texture2D(uGrassTexture, vUv);
#endif

    
    
    
    float mipFill = 1.0 + smoothstep(25.0, 160.0, vViewDist) * 0.9;
    float alpha = min(tex.a * mipFill, 1.0) * vFadeAlpha;
    if(alpha < 0.4)
        discard;

    
    float lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
    vec3 color = mix(uBaseColor, uTipColor, lum);

    
    
    color *= mix(0.5, 0.95, vUv.y);

    gl_FragColor = vec4(color, 1.0);

    #include <fog_fragment>
}`;

/** Water vertex body [Dte] */
export const WATER_VERTEX_BODY = /* glsl */ `uniform vec2 uTileOrigin;
uniform mat4 uTextureMatrix;

varying vec2 vWorldXZ;
varying float vTerrainHeight;
varying vec3 vViewDir;
varying vec4 vReflectUV;

#include <fog_pars_vertex>

void main() {
    vec2 stableXZ = uTileOrigin + position.xz;
    vWorldXZ = stableXZ;

    
    vTerrainHeight = getTerrainHeight(stableXZ);

    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vViewDir = cameraPosition - worldPos.xyz;

    
    vReflectUV = uTextureMatrix * worldPos;

    vec4 viewPos = viewMatrix * worldPos;
    gl_Position = projectionMatrix * viewPos;

    vec4 mvPosition = viewPos;
    #include <fog_vertex>
}`;

/** Water fragment [Bte] */
export const WATER_FRAGMENT = /* glsl */ `uniform float uTime;
uniform float uWaterLevelWorld;
uniform float uShoreSize;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform sampler2D uNormalMap0;
uniform sampler2D uNormalMap1;
uniform sampler2D uReflectionMap;
uniform float uScale;
uniform float uFlowSpeed;
uniform float uReflectivity;
uniform float uNightGlint;
uniform vec3 uMoonDir;
uniform float uMoonGlint;

varying vec2 vWorldXZ;
varying float vTerrainHeight;
varying vec3 vViewDir;
varying vec4 vReflectUV;

#include <fog_pars_fragment>

void main() {
    
    float heightDiff = uWaterLevelWorld - vTerrainHeight;
    if(heightDiff < 0.0)
        discard;

    
    float shoreFade = smoothstep(0.0, uShoreSize, heightDiff);

    
    float t = uTime * uFlowSpeed;
    vec2 flow1 = vWorldXZ * uScale + vec2(t * 1.2, t * 0.8);
    vec2 flow2 = vWorldXZ * (uScale * 0.75) + vec2(-t * 0.9, t * 1.1);

    vec3 n1 = texture2D(uNormalMap0, flow1).rgb * 2.0 - 1.0;
    vec3 n2 = texture2D(uNormalMap1, flow2).rgb * 2.0 - 1.0;

    vec3 blendedNormal = normalize(vec3(n1.x + n2.x, n1.z + n2.z, n1.y + n2.y));
    
    
    
    float normalMix = mix(0.5, 0.9, uNightGlint);
    vec3 N = normalize(mix(vec3(0.0, 1.0, 0.0), blendedNormal, normalMix));

    
    vec3 V = normalize(vViewDir);
    float NdotV = max(dot(N, V), 0.001);
    
    float fresnel = uReflectivity + (1.0 - uReflectivity) * pow(1.0 - NdotV, 5.0);

    
    float depth = clamp(heightDiff / 8.0, 0.0, 1.0);
    depth = depth * depth;
    vec3 waterBody = mix(uShallowColor, uDeepColor, depth);

    
    
    
    
    float distortStrength = 0.02 + 0.14 * uNightGlint;
    vec2 distortion = N.xz * distortStrength;
    vec2 reflUV = (vReflectUV.xy / vReflectUV.w) + distortion;
    
    reflUV = clamp(reflUV, 0.001, 0.999);
    vec3 reflection = texture2D(uReflectionMap, reflUV).rgb;

    
    vec3 color = mix(waterBody, reflection, fresnel);

    
    
    float ny = max(N.y, 0.0);
    float caustic = ny * ny * ny;
    caustic *= caustic * caustic;
    
    
    float causticGain = 0.15 * (1.0 - uNightGlint);
    color += uShallowColor * caustic * (1.0 - depth) * causticGain;

    if (uNightGlint > 0.0) {
      
      
      float depthGate = smoothstep(0.0, 0.25, depth);

      
      
      
      
      
      float waveGrad = length(blendedNormal.xz);
      float crest = smoothstep(0.15, 0.55, waveGrad);
      
      
      crest = crest * crest;
      color += vec3(0.70, 0.58, 0.95) * crest * uNightGlint * 0.9 * depthGate;

      
      
      
      
      
      vec3 moonDir = normalize(uMoonDir);
      vec3 halfDir = normalize(V + moonDir);
      float nh = clamp(dot(N, halfDir), 0.0, 1.0);
      float spec = clamp(pow(nh, 56.0), 0.0, 1.0);
      float halo = clamp(pow(nh, 12.0), 0.0, 1.0) * 0.35;
      color += vec3(0.82, 0.68, 0.98) * (spec + halo) * uNightGlint * uMoonGlint * depthGate;
    }

    
    
    
    color = min(color, vec3(1.0));

    
    float alpha = shoreFade * mix(0.6, 1.0, depth);

    gl_FragColor = vec4(color, alpha);

    #include <fog_fragment>
}`;

/** Procedural terrain height function used by the bake [Gte] */
export const HEIGHT_FUNCTIONS = /* glsl */ `uniform sampler2D uHeightMap;
uniform float uWorldSize;
uniform float uHeightScale;
uniform float uBlurRadius;
uniform float uHeightmapWeight;
uniform float uFbmLargeWeight;
uniform float uFbmLargeFreq;
uniform float uFbmSmallWeight;
uniform float uFbmSmallFreq;

uniform vec2 uPadCenter;
uniform vec2 uPadHalf;
uniform float uPadFeather;
uniform float uPadHeight;

float _hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

    float a = _hash(i);
    float b = _hash(i + vec2(1.0, 0.0));
    float c = _hash(i + vec2(0.0, 1.0));
    float d = _hash(i + vec2(1.0, 1.0));

    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
    float v = vnoise(p) * 0.5;
    v += vnoise(p * 2.0) * 0.25;
    return v;
}

float sampleHeightmap(vec2 worldXZ) {
    vec2 uv = worldXZ / uWorldSize;
    return texture2D(uHeightMap, uv).r;
}

float getTerrainHeight(vec2 worldXZ) {
    float s = uBlurRadius;
    float blurred = sampleHeightmap(worldXZ) * 0.4;
    blurred += sampleHeightmap(worldXZ + vec2(s, 0.0)) * 0.15;
    blurred += sampleHeightmap(worldXZ + vec2(-s, 0.0)) * 0.15;
    blurred += sampleHeightmap(worldXZ + vec2(0.0, s)) * 0.15;
    blurred += sampleHeightmap(worldXZ + vec2(0.0, -s)) * 0.15;

    float terrain = blurred * uHeightScale * uHeightmapWeight;
    terrain += fbm(worldXZ * uFbmLargeFreq) * uHeightScale * uFbmLargeWeight;
    terrain += fbm(worldXZ * uFbmSmallFreq) * uHeightScale * uFbmSmallWeight;

    
    vec2 d = abs(worldXZ - uPadCenter) - uPadHalf;
    float outside = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
    float pad = 1.0 - smoothstep(0.0, uPadFeather, outside);

    return mix(terrain, uPadHeight, pad);
}

float fastHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}`;

/** Height bake vertex [Vte] */
export const BAKE_VERTEX = /* glsl */ `
uniform float uBakeWorldSize;
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = vec4(position, 1.0);
}
`;

/** Height bake fragment: Gte + body [zte] */
export const BAKE_FRAGMENT = HEIGHT_FUNCTIONS + /* glsl */ `
uniform float uBakeWorldSize;
varying vec2 vUv;
void main() {
    // Map UV 0-1 → world [-half, +half] so FBM gets unique values across entire area
    vec2 worldXZ = (vUv - 0.5) * uBakeWorldSize;
    float h = getTerrainHeight(worldXZ);

    // Normals via finite differences
    float d = 1.0;
    float hR = getTerrainHeight(worldXZ + vec2(d, 0.0));
    float hU = getTerrainHeight(worldXZ + vec2(0.0, d));
    vec3 n = normalize(vec3((h - hR) / d, 1.0, (h - hU) / d));

    gl_FragColor = vec4(h, n.x * 0.5 + 0.5, n.z * 0.5 + 0.5, 1.0);
}
`;

/** [Xte] */
export const TERRAIN_VERTEX = TERRAIN_COMMON + TERRAIN_VERTEX_BODY;
/** [IP] */
export const GRASS_VERTEX = TERRAIN_COMMON + GRASS_VERTEX_BODY;
/** [Lte] */
export const WATER_VERTEX = TERRAIN_COMMON + WATER_VERTEX_BODY;
