// Builds the mesh the particles are sampled from.
// The site used /models/e.glb (an extruded "ə", 1.30 w × 1.91 h × 0.18 d).
// Here we extrude our own "r" outline at the same depth ratio.
// To use your own logo instead, pass `svgUrl` (single-path SVG) in MARK config.
import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';

/**
 * Lowercase serif "r" — SVG coordinate space (y down), ~120 × 128 units.
 * Stem 18 wide, thin arm, teardrop terminal, bracketed foot serif, flag top serif.
 */
export const R_PATH = [
  ['M', 6, 160],
  ['L', 72, 160],
  ['L', 72, 155],
  ['C', 58, 154, 50, 151, 50, 140], // right foot bracket
  ['L', 50, 78], // stem right side up to the crotch
  ['C', 56, 62, 70, 50, 86, 48], // underside of the arm
  ['C', 92, 47, 96, 49, 98, 52],
  ['C', 96, 60, 100, 70, 110, 70], // teardrop terminal
  ['C', 120, 70, 126, 62, 126, 54],
  ['C', 126, 42, 116, 34, 102, 34],
  ['C', 80, 34, 62, 40, 50, 54], // top of the arm back into the stem
  ['L', 50, 32], // stem top
  ['L', 16, 40], // flag serif
  ['L', 16, 44],
  ['L', 32, 47],
  ['L', 32, 140], // stem left side down
  ['C', 32, 151, 24, 154, 6, 155], // left foot bracket
  ['Z'],
];

function shapeFromCommands(cmds) {
  const s = new THREE.Shape();
  // flip y so the glyph is upright in three.js (y up)
  for (const [c, ...a] of cmds) {
    if (c === 'M') s.moveTo(a[0], -a[1]);
    else if (c === 'L') s.lineTo(a[0], -a[1]);
    else if (c === 'C') s.bezierCurveTo(a[0], -a[1], a[2], -a[3], a[4], -a[5]);
    else if (c === 'Z') s.closePath();
  }
  return [s];
}

async function shapesFromSvg(url) {
  const data = await new SVGLoader().loadAsync(url);
  const shapes = [];
  for (const path of data.paths) {
    for (const sh of SVGLoader.createShapes(path)) {
      // SVG is y-down: mirror the shape points
      const flipped = new THREE.Shape(sh.getPoints(24).map((p) => new THREE.Vector2(p.x, -p.y)));
      flipped.holes = sh.holes.map((h) => new THREE.Path(h.getPoints(24).map((p) => new THREE.Vector2(p.x, -p.y))));
      shapes.push(flipped);
    }
  }
  return shapes;
}

/**
 * @returns {Promise<THREE.BufferGeometry>} glyph geometry in the XY plane, extruded along Z.
 */
export async function buildMarkGeometry({ svgUrl = null, depthRatio = 0.095, bevelRatio = 0.012 } = {}) {
  const shapes = svgUrl ? await shapesFromSvg(svgUrl) : shapeFromCommands(R_PATH);

  // Measure the outline to scale depth/bevel relative to glyph height.
  const tmp = new THREE.ShapeGeometry(shapes);
  tmp.computeBoundingBox();
  const h = tmp.boundingBox.max.y - tmp.boundingBox.min.y;
  tmp.dispose();

  const bevel = h * bevelRatio;
  const geo = new THREE.ExtrudeGeometry(shapes, {
    depth: Math.max(0.0001, h * depthRatio - bevel * 2),
    curveSegments: 24,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 3,
  });
  // keep only position/normal (like the site's _te() does with GLB meshes)
  for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
  return geo;
}
