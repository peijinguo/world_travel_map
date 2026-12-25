import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Things that lie flat on the snow. Each follows the ground a little above it,
// with its own crisp outline. Points are metres from the north-west corner.
export function flatShapes(scene, data, { width, depth, ground }) {
  const lay = (triangles, color, lift) => {
    const positions = new Float32Array(triangles.flatMap(([x, z]) => [x - width / 2, ground(x, z) + lift, z - depth / 2]));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    // Lit as level snow, whichever way each sliver was wound.
    geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(positions.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const material = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -lift * 4, polygonOffsetUnits: -lift * 4 });
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);");
    };
    scene.add(new THREE.Mesh(geometry, material));
  };

  // A band of the given width along a line, cut short enough to hug the hill.
  const band = (line, halfWidth) => {
    const points = line.slice(1).flatMap(([x, z], i) => {
      const [ax, az] = line[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(x - ax, z - az) / 4));
      return Array.from({ length: steps }, (_, s) => [ax + ((x - ax) * s) / steps, az + ((z - az) * s) / steps]);
    }).concat([line.at(-1)]);
    const sides = points.map(([x, z], i) => {
      const [px, pz] = points[Math.max(0, i - 1)];
      const [nx, nz] = points[Math.min(points.length - 1, i + 1)];
      const long = Math.hypot(nx - px, nz - pz) || 1;
      const ox = (-(nz - pz) / long) * halfWidth;
      const oz = ((nx - px) / long) * halfWidth;
      return [[x + ox, z + oz], [x - ox, z - oz]];
    });
    return sides.slice(1).flatMap(([left, right], i) => [sides[i][0], sides[i][1], left, left, sides[i][1], right]);
  };

  // A filled outline, halved until no edge is longer than the hill's grid.
  const fill = (outline) => {
    const corners = outline.map(([x, z]) => new THREE.Vector2(x, z));
    const out = [];
    const cut = (a, b, c) => {
      const sides = [a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)];
      const longest = Math.max(...sides);
      if (longest < 7) { out.push([a.x, a.y], [b.x, b.y], [c.x, c.y]); return; }
      const [p, q, r] = [[a, b, c], [b, c, a], [c, a, b]][sides.indexOf(longest)];
      const middle = p.clone().lerp(q, 0.5);
      cut(p, middle, r);
      cut(middle, q, r);
    };
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(corners, [])) cut(corners[a], corners[b], corners[c]);
    return out;
  };
  const closed = (outline) => [...outline, outline[0]];

  // Ploughed snow: paler than any run colour, with a kerb of banked snow.
  for (const outline of data.parking) {
    lay(fill(outline), "#b9c4d4", 0.6);
    lay(band(closed(outline), 0.7), "#8694ab", 0.9);
  }
  // Both kerbs first, then every road surface, so junctions join cleanly.
  for (const { points, width: across } of data.roads) lay(band(points, across / 2 + 0.9), "#8694ab", 0.8);
  for (const { points, width: across } of data.roads) lay(band(points, across / 2), "#c3ccda", 1.1);
  for (const { points, color } of data.areas) {
    lay(fill(points), color, 1.2);
    lay(band(closed(points), 0.45), new THREE.Color(color).multiplyScalar(0.55), 1.5);
  }
}

// A snow escalator (magic carpet): one unbroken dark rubber belt lying on the
// snow, finely ribbed, with a low rail each side, a return roller at the foot
// and the drive housing at the top. No roof: the official map shows none.
export function snowBelt(scene, [[ax, az], [bx, bz]], { place }) {
  const HALF = 1.5;
  const length = Math.hypot(bx - ax, bz - az);
  const along = [(bx - ax) / length, (bz - az) / length];
  const side = [-along[1], along[0]];
  const turn = Math.atan2(along[0], along[1]);
  const at = (d, across, lift) => place(ax + along[0] * d + side[0] * across, az + along[1] * d + side[1] * across, lift);

  const parts = { rubber: [], rib: [], rail: [], case: [] };
  // A slab from one point to another, following the slope between them.
  const beam = (list, from, to, w, h) => {
    const box = new THREE.BoxGeometry(w, h, from.distanceTo(to));
    const aim = new THREE.Object3D();
    aim.position.copy(from).lerp(to, 0.5);
    aim.lookAt(to);
    aim.updateMatrix();
    list.push(box.applyMatrix4(aim.matrix));
  };
  const steps = Math.ceil(length / 4);
  for (let i = 0; i < steps; i += 1) {
    const from = (length * i) / steps;
    const to = (length * (i + 1)) / steps;
    beam(parts.rubber, at(from, 0, 1.6), at(to, 0, 1.6), HALF * 2, 0.35);
    for (const s of [-1, 1]) {
      beam(parts.rail, at(from, s * (HALF + 0.2), 2.05), at(to, s * (HALF + 0.2), 2.05), 0.22, 0.5);
      beam(parts.rail, at(from, s * (HALF + 0.2), 3), at(to, s * (HALF + 0.2), 3), 0.12, 0.12);
      beam(parts.case, at(from, s * (HALF + 0.2), 1.6), at(from, s * (HALF + 0.2), 3), 0.14, 0.14);
    }
  }
  for (let d = 0.6; d < length - 0.4; d += 0.55) beam(parts.rib, at(d, -HALF + 0.12, 1.82), at(d, HALF - 0.12, 1.82), 0.12, 0.05);
  const block = (list, d, w, h, deep, lift) => list.push(new THREE.BoxGeometry(w, h, deep).rotateY(turn).translate(...at(d, 0, lift).toArray()));
  block(parts.case, -0.5, HALF * 2 + 0.8, 0.8, 1.2, 1.5); // foot roller
  block(parts.case, length + 1, HALF * 2 + 0.9, 1.8, 2.2, 2); // drive housing

  for (const [name, color] of [["rubber", "#3a414c"], ["rib", "#5b6472"], ["rail", "#aab4c2"], ["case", "#3f6f9f"]]) {
    scene.add(new THREE.Mesh(mergeGeometries(parts[name]), new THREE.MeshLambertMaterial({ color })));
    parts[name].forEach((geometry) => geometry.dispose());
  }
}
