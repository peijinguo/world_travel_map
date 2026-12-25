import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// A building from its footprint: walls with rows of windows and a door, and a
// pitched roof in its own colour with snow lying on top.
export function house({ points, height, wall, roof }, { ground, width, depth }) {
  const group = new THREE.Group();
  const floor = Math.min(...points.map(([x, z]) => ground(x, z)));
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x - width / 2, depth / 2 - z)));
  const flat = (geometry) => geometry.rotateX(-Math.PI / 2);
  const lambert = (color) => new THREE.MeshLambertMaterial({ color });

  const walls = flat(new THREE.ExtrudeGeometry(shape, { depth: height + 2, bevelEnabled: false })).translate(0, floor - 2, 0);
  group.add(new THREE.Mesh(walls, lambert(wall)));

  // The narrowest reach of the footprint sets how far the roof can lean in.
  const edges = points.map((a, i) => [a, points[(i + 1) % points.length]]);
  const area = Math.abs(edges.reduce((sum, [[ax, az], [bx, bz]]) => sum + ax * bz - bx * az, 0)) / 2;
  const around = edges.reduce((sum, [[ax, az], [bx, bz]]) => sum + Math.hypot(bx - ax, bz - az), 0);
  const inset = Math.min(4.5, (area / around) * 0.9);
  const eaves = 0.7;
  const roofing = (from, rise, lean, color, out) => {
    const geometry = flat(new THREE.ExtrudeGeometry(shape, {
      depth: 0.01, bevelEnabled: true, bevelSegments: 1, bevelThickness: rise, bevelSize: lean, bevelOffset: out - lean,
    })).translate(0, from, 0);
    group.add(new THREE.Mesh(geometry, lambert(color)));
  };
  roofing(floor + height, inset * 0.85, inset, roof, eaves);
  roofing(floor + height + inset * 0.45, inset * 0.45, inset * 0.5, "#e8eef7", eaves - inset * 0.5);

  // Which way is out of each wall depends on how the outline was drawn.
  const turn = Math.sign(edges.reduce((sum, [[ax, az], [bx, bz]]) => sum + ax * bz - bx * az, 0));
  const panes = { dark: [], lit: [], door: [] };
  let count = 0;
  let longest = null;
  for (const [[ax, az], [bx, bz]] of edges) {
    const long = Math.hypot(bx - ax, bz - az);
    if (long < 3.5) continue;
    const out = [(turn * (bz - az)) / long, (-turn * (bx - ax)) / long];
    const facing = Math.atan2(out[0], out[1]);
    const put = (list, t, y, w, h) => list.push(new THREE.BoxGeometry(w, h, 0.3).rotateY(facing).translate(
      ax + (bx - ax) * t + out[0] * 0.05 - width / 2, y, az + (bz - az) * t + out[1] * 0.05 - depth / 2));
    const across = Math.max(1, Math.floor(long / 3.2));
    for (let storey = 2.6; storey < height - 1; storey += 3.6) {
      for (let i = 0; i < across; i += 1) {
        count += 1;
        put(count % 5 === 0 ? panes.lit : panes.dark, (i + 0.5) / across, floor + storey, 1.5, 1.7);
      }
    }
    // The door goes on the longest wall that faces down the picture.
    if (out[1] > 0.3 && (!longest || long > longest.long)) longest = { long, put };
  }
  longest?.put(panes.door, 0.5, floor + 1.6, 2.6, 3.2);
  for (const [name, color] of [["dark", "#33445f"], ["lit", "#ffd27a"], ["door", "#4a2f20"]]) {
    if (!panes[name].length) continue;
    group.add(new THREE.Mesh(mergeGeometries(panes[name]), name === "lit" ? new THREE.MeshBasicMaterial({ color }) : lambert(color)));
    panes[name].forEach((geometry) => geometry.dispose());
  }
  return group;
}
