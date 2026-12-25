import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// A lift: a double chairlift, a hooded quad or a gondola. T-shaped towers with yellow padding and sheave wheels,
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

// A four-seat chair with its weather hood raised behind and over the heads.
const quadShape = (hooded = true) => {
  const { frame } = chairShape();
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  return {
    frame: [...frame.slice(0, 2), box(6.4, 0.25, 0.25, 0, -3.9, -0.9), box(6.4, 0.2, 0.2, 0, -5.2, 1.2), box(0.22, 2.4, 0.22, -3.1, -5, -0.9), box(0.22, 2.4, 0.22, 3.1, -5, -0.9)],
    seat: [-2.25, -0.75, 0.75, 2.25].flatMap((x) => [box(1.35, 0.35, 1.5, x, -6.1, -0.1), box(1.35, 1.45, 0.28, x, -5.1, -0.85)]),
    // A quarter barrel from behind the backs to over the laps.
    ...(hooded && {
      hood: [new THREE.CylinderGeometry(2.1, 2.1, 6.3, 12, 1, true, Math.PI * 0.95, Math.PI * 0.6)
        .rotateZ(Math.PI / 2).translate(0, -5.4, 0.2)],
    }),
  };
};

// A six-seat gondola cabin: rounded body, a band of windows, a hanger arm.
const cabinShape = () => {
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const drum = (radius, height, y) => new THREE.CylinderGeometry(radius, radius, height, 8).rotateY(Math.PI / 8).translate(0, y, 0);
  return {
    frame: [box(0.35, 3.2, 0.35, 0, -1.6, 0), box(0.5, 0.4, 1.6, 0, 0, 0)],
    seat: [drum(2.2, 1.7, -6.9), drum(2, 0.5, -3.4)],
    glass: [drum(2.12, 2.4, -4.85)],
  };
};

export function buildLift(scene, points, { place, line, kind = "pair" }) {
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
  const parts = { steel: [], frame: [], seat: [], pad: [], hood: [], glass: [] };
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

  const shape = kind === "gondola" ? cabinShape() : kind === "quad" ? quadShape() : kind === "four" ? quadShape(false) : chairShape();
  const chair = Object.entries(shape).map(([part, list]) => [part, mergeGeometries(list)]);
  const gap = kind === "gondola" ? 62 : kind === "quad" ? 42 : kind === "four" ? 38 : 30;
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
    for (let d = offset > 0 ? 12 : 28; d < total - 8; d += gap) {
      const hook = hung(d);
      const turn = along(d).turn + back;
      for (const [part, geometry] of chair) put(parts[part], geometry.clone(), hook, turn);
    }
  }
  chair.forEach(([, geometry]) => geometry.dispose());

  const seats = kind === "gondola" ? "#c8362f" : "#3b4556";
  for (const [name, color] of [["steel", "#5b6777"], ["frame", "#262d38"], ["seat", seats], ["pad", "#f2bd1d"], ["glass", "#23364f"], ["hood", "#d9772b"]]) {
    if (!parts[name].length) continue;
    const material = solid(color);
    if (name === "hood") Object.assign(material, { transparent: true, opacity: 0.8, side: THREE.DoubleSide });
    scene.add(new THREE.Mesh(mergeGeometries(parts[name]), material));
    parts[name].forEach((geometry) => geometry.dispose());
  }
  return { middle: along(total / 2).at };
}
