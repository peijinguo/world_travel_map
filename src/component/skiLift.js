import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// A double chairlift: T-shaped towers with yellow padding and sheave wheels,
// a cable up and a cable down, a bullwheel at each end, and chairs with a
// seat, a back and a safety bar. Everything of one colour is merged, so a
// whole lift costs a handful of draws.
const CABLE_UP = 14.6; // metres above the snow
const GAUGE = 3.8; // half the distance between the two cables

const solid = (color) => new THREE.MeshLambertMaterial({ color });

// One chair, hanging from the origin and facing +z.
const chairShape = () => {
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  return {
    frame: [
      box(0.3, 3.9, 0.3, 0, -1.95, -0.9), // hanger
      box(0.3, 0.3, 1.2, 0, -0.1, -0.4),
      box(3.5, 0.25, 0.25, 0, -3.9, -0.9), // yoke over the back
      box(0.22, 2.4, 0.22, -1.7, -5, -0.9),
      box(0.22, 2.4, 0.22, 1.7, -5, -0.9),
      box(0.22, 0.22, 2.2, -1.7, -5.2, 0.1), // armrests
      box(0.22, 0.22, 2.2, 1.7, -5.2, 0.1),
      box(3.5, 0.18, 0.18, 0, -5.2, 1.2), // safety bar
      box(3, 0.12, 0.12, 0, -7.4, 1.5), // footrest
      box(0.12, 2.3, 0.12, -1.4, -6.3, 1.35),
      box(0.12, 2.3, 0.12, 1.4, -6.3, 1.35),
    ],
    // Two places side by side: a seat and a back for each.
    seat: [-0.82, 0.82].flatMap((x) => [
      box(1.5, 0.35, 1.5, x, -6.1, -0.1),
      box(1.5, 1.45, 0.28, x, -5.1, -0.85),
    ]),
  };
};

export function buildLift(scene, points, { place, line }) {
  const vertices = points.map(([x, z]) => new THREE.Vector2(x, z));
  const lengths = vertices.slice(1).map((v, i) => v.distanceTo(vertices[i]));
  const total = lengths.reduce((sum, n) => sum + n, 0);
  const along = (distance) => {
    let i = 0;
    while (i < lengths.length - 1 && distance > lengths[i]) distance -= lengths[i++];
    const at = vertices[i].clone().lerp(vertices[i + 1], Math.min(1, distance / lengths[i]));
    const way = vertices[i + 1].clone().sub(vertices[i]).normalize();
    return { at, side: new THREE.Vector2(-way.y, way.x), turn: Math.atan2(way.x, way.y) };
  };
  const parts = { steel: [], frame: [], seat: [], pad: [] };
  const put = (list, geometry, position, turn) => list.push(geometry.rotateY(turn).translate(position.x, position.y, position.z));

  const spans = Math.ceil(total / 75);
  const towers = Array.from({ length: spans + 1 }, (_, i) => along((total * i) / spans));
  towers.forEach(({ at, turn }, i) => {
    const foot = place(at.x, at.y);
    const end = i === 0 || i === spans;
    put(parts.steel, new THREE.CylinderGeometry(0.55, 0.85, 17, 10).translate(0, 6.5, 0), foot, turn);
    put(parts.pad, new THREE.CylinderGeometry(1.25, 1.25, 3.6, 12).translate(0, 1.6, 0), foot, turn);
    put(parts.steel, new THREE.BoxGeometry(GAUGE * 2 + 1.6, 0.8, 0.9).translate(0, 15.6, 0), foot, turn);
    // Sheave wheels the cables run under.
    for (const side of [-GAUGE, GAUGE]) {
      put(parts.frame, new THREE.BoxGeometry(0.35, 0.45, 3).translate(side, 15.1, 0), foot, turn);
      for (const z of [-1, 0, 1]) {
        put(parts.frame, new THREE.CylinderGeometry(0.42, 0.42, 0.45, 10).rotateZ(Math.PI / 2).translate(side, 14.8, z), foot, turn);
      }
    }
    // The bullwheel that turns the cable round at each end.
    if (end) put(parts.frame, new THREE.TorusGeometry(GAUGE, 0.3, 6, 28).rotateX(Math.PI / 2).translate(0, CABLE_UP, 0), foot, turn);
  });

  const { frame, seat } = chairShape();
  const chair = { frame: mergeGeometries(frame), seat: mergeGeometries(seat) };
  for (const offset of [-GAUGE, GAUGE]) {
    const cable = towers.map(({ at, side }) => place(at.x, at.y).add(new THREE.Vector3(side.x * offset, CABLE_UP, side.y * offset)));
    line(cable, "#2b3440", 1.8, 3);
    // The cable's shadow on the snow.
    const fallen = Array.from({ length: Math.ceil(total / 8) + 1 }, (_, i) => {
      const { at, side } = along((total * i) / Math.ceil(total / 8));
      return place(at.x + side.x * offset + 9, at.y + side.y * offset - 5, 1.4);
    });
    line(fallen, "#7c8ca8", 1.2, 0).material.opacity = 0.55;
    const span = total / spans;
    const hung = (distance) => {
      const i = Math.min(spans - 1, Math.floor(distance / span));
      return cable[i].clone().lerp(cable[i + 1], distance / span - i);
    };
    // One side rides up, the other comes back facing down the hill.
    const back = offset > 0 ? 0 : Math.PI;
    for (let d = offset > 0 ? 12 : 28; d < total - 8; d += 30) {
      const hook = hung(d);
      const turn = along(d).turn + back;
      put(parts.frame, chair.frame.clone(), hook, turn);
      put(parts.seat, chair.seat.clone(), hook, turn);
    }
  }
  chair.frame.dispose();
  chair.seat.dispose();

  for (const [name, color] of [["steel", "#5b6777"], ["frame", "#262d38"], ["seat", "#3b4556"], ["pad", "#f2bd1d"]]) {
    scene.add(new THREE.Mesh(mergeGeometries(parts[name]), solid(color)));
    parts[name].forEach((geometry) => geometry.dispose());
  }
  return { middle: along(total / 2).at };
}
