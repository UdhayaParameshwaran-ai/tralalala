// Grass tile worker — port of the site's tileWorker-gyiVipfF.js.
// Scatters grass and flower instances inside one tile using deterministic sin-hashes,
// so a tile always regenerates identically. Output per instance (stride 4):
//   grass:  [localX, localZ, 0 (windScale, filled on pack), 0]
//   flower: [localX, localZ, 0 (windScale, filled on pack), textureIndex]

const fract = (v) => v - Math.floor(v);

function buildTile(msg) {
  const {
    worldX, worldZ, lod, tileSize, grassDensity, flowerDensity,
    grassOverlap, flowerTextureCount, lodMedDensity,
  } = msg;
  const span = tileSize + grassOverlap;
  const area = span * span;

  let grassCount = 0;
  let grassData = new Float32Array(0);
  if (lod <= 1) {
    const density = lod === 0 ? grassDensity : grassDensity * lodMedDensity;
    const n = Math.floor(area * density);
    grassData = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const hx = Math.sin(i * 127.1 + worldX * 311.7) * 43758.5453;
      const hz = Math.sin(i * 269.5 + worldZ * 183.3) * 43758.5453;
      const o = grassCount * 4;
      grassData[o] = (fract(hx) - 0.5) * span;
      grassData[o + 1] = (fract(hz) - 0.5) * span;
      grassCount++;
    }
  }

  let flowerCount = 0;
  let flowerData = new Float32Array(0);
  if (lod <= 1) {
    const n = Math.floor(area * flowerDensity);
    flowerData = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const hx = Math.sin(i * 431.2 + worldX * 97.1) * 43758.5453;
      const hz = Math.sin(i * 157.8 + worldZ * 523.7) * 43758.5453;
      const ht = Math.sin(i * 347.9 + worldX * 211.3 + worldZ * 149.7) * 43758.5453;
      const o = flowerCount * 4;
      flowerData[o] = (fract(hx) - 0.5) * span;
      flowerData[o + 1] = (fract(hz) - 0.5) * span;
      flowerData[o + 3] = Math.floor(fract(ht) * flowerTextureCount);
      flowerCount++;
    }
  }

  return { id: msg.id, worldX, worldZ, lod, grassData, grassCount, flowerData, flowerCount };
}

self.onmessage = (e) => {
  const result = buildTile(e.data);
  const transfer = [];
  if (result.grassData.byteLength > 0) transfer.push(result.grassData.buffer);
  if (result.flowerData.byteLength > 0) transfer.push(result.flowerData.buffer);
  self.postMessage(result, transfer);
};
