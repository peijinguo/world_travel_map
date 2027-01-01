import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// A lift: a double chairlift, a hooded quad or a gondola. T-shaped towers with yellow padding and sheave wheels,
// a cable up and a cable down, a bullwheel at each end, and chairs with a
// seat, a back and a safety bar. Everything of one colour is merged, so a
// whole lift costs a handful of draws.
const CABLE_UP = 14.6; // metres above the snow
export const GAUGE = 3.8; // half the distance between the two cables
// How high the cable comes in at the two stations, so people can step on.
const STATION = { pair: 7.1, four: 7.1, quad: 7.1, gondola: 8.3 };
const STATION_PAD = 0.8; // radius of the padded post under a bullwheel
const LOAD = 5; // metres up from the bottom bullwheel where people step on
const DWELL = 3.2; // seconds a gondola stands at a station with its doors open
const BRAKE = 5; // metres it takes to slow down, and to get going again
const CRAWL = 0.3; // a chair's speed past the people boarding, against its own
const LEVEL = 13; // metres the cable stays low at each end of a running lift
const ease = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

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

// The cabins of each resort's gondola, coloured from photos of them: the shell
// below the windows, the frame round them, the glass and the car's number.
const CABINS = {
  happo: { body: "#eef0f2", frame: "#c3cad1", glass: "#8fa6b8", stripe: "#b8323c" },
  zaotop: { body: "#2b2628", frame: "#161517", glass: "#8fa6b8", stripe: "#8e2436" },
  noah: { body: "#e3e6ea", frame: "#3a3f46", glass: "#8fa6b8", other: "#8e2f3a" },
  hirafu: { body: "#3b424b", frame: "#1d2229", glass: "#93a6b4" },
  annupuri: { body: "#e2e5e8", frame: "#aab2ba", glass: "#a8c6da", stripe: "#b8323c", number: "30", ink: "#23262b" },
  niseko: { body: "#d9dde1", frame: "#9aa3ad", glass: "#a9c4d4" },
  express: { body: "#2b8ccc", frame: "#1d252e", glass: "#a9c4d4", other: "#2f9a62" },
  hanazono: { body: "#23272d", frame: "#2f9a62", glass: "#93a6b4", other: "#c8462f" },
  nanae: { body: "#dfe3e6", frame: "#aab3bc", glass: "#7fc0dc", number: "47", ink: "#3f9bd8" },
  aomori: { body: "#b4bcc4", frame: "#1b212b", glass: "#7f9cc8", number: "25", ink: "#3f9bd8" },
  kokusai: { body: "#e4651c", frame: "#c9540f", glass: "#a9bdc8", number: "10", ink: "#f4f6f8" },
  furano: { body: "#e4e8ea", frame: "#b4bcc3", glass: "#9fd0e8", number: "24", ink: "#2b9fdd" },
  kamui: { body: "#f2c318", frame: "#d9ab0c", glass: "#a9c4d4", number: "43", ink: "#1b212b" },
  teine: { body: "#2272bd", frame: "#1a5c9c", glass: "#8fb0d0" },
};

// A skin over rounded rectangles stacked from the bottom up, closed at both
// ends. Each level is [height, half width, half depth].
const loft = (levels) => {
  const ring = ([y, w, d]) => {
    const r = Math.min(w, d) * 0.38;
    return [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sz], corner) =>
      [0, 1, 2, 3].map((i) => {
        const angle = (corner + i / 3) * (Math.PI / 2);
        return [sx * (w - r) + Math.cos(angle) * r, y, sz * (d - r) + Math.sin(angle) * r];
      }),
    );
  };
  const rings = levels.map(ring);
  const n = rings[0].length;
  const position = rings.flat(2);
  const index = [];
  for (let level = 0; level < rings.length - 1; level++) {
    for (let i = 0; i < n; i++) {
      const low = level * n + i;
      const next = level * n + ((i + 1) % n);
      index.push(low, low + n, next, next, low + n, next + n);
    }
  }
  // The caps have their own corners, so the sides keep their normals.
  for (const [points, y, up] of [[rings[0], levels[0][0], false], [rings.at(-1), levels.at(-1)[0], true]]) {
    const first = position.length / 3;
    position.push(...points.flat(), 0, y, 0);
    for (let i = 0; i < n; i++) {
      const edge = [first + i, first + ((i + 1) % n)];
      index.push(first + n, ...(up ? edge.reverse() : edge));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
};

// A gondola cabin: an egg-shaped car, widest at the sill, glazed all round,
// hung from a swan-neck arm.
const cabinShape = ({ number, stripe }) => {
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const bar = (points, radius) =>
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 10, radius, 6);
  const windows = [[-6, 2.2, 2.3], [-4.9, 2.18, 2.26], [-3.95, 1.95, 2.02]];
  // A strip up the glass, where it stands [sx, sz] from the middle.
  const post = (sx, sz, inset) => bar(windows.map(([y, w, d]) => [sx * (w - inset), y, sz * (d - inset)]), 0.12);
  return {
    shell: [loft([[-8.1, 1.45, 1.6], [-7.8, 1.85, 2], [-6.9, 2.16, 2.27], [-6.15, 2.22, 2.32]])],
    rim: [
      loft([[-6.18, 2.27, 2.37], [-5.93, 2.27, 2.37]]), // the sill
      loft([[-3.98, 2.02, 2.09], [-3.62, 1.82, 1.9], [-3.35, 1.2, 1.3]]), // the roof
      ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sz]) => post(sx, sz, 0.21)),
      post(1, 0, -0.02), // between the two leaves of each door
      post(-1, 0, -0.02),
    ],
    pane: [loft(windows)],
    ...(stripe && { stripe: [loft([[-6.45, 2.25, 2.36], [-6.22, 2.27, 2.38]])] }),
    arm: [
      bar([[0, -3.4, 0], [0.15, -2.8, 0], [1, -2.1, 0], [1.05, -1.2, 0], [0.35, -0.45, 0], [0, 0, 0]], 0.2),
      box(0.45, 0.35, 1.7, 0, 0, 0), // the grip on the cable
      box(2.2, 0.18, 0.5, 0, -3.3, 0),
    ],
    ...(number && {
      number: [
        new THREE.PlaneGeometry(1.7, 0.95).translate(0, -7.0, 2.34),
        new THREE.PlaneGeometry(1.7, 0.95).translate(0, -7.0, 2.34).rotateY(Math.PI),
      ],
    }),
  };
};

// Furano's ropeway: two big dark cars for 101, each under a tall white yoke,
// with the red, blue and green stripes down the side.
const tramShape = () => {
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const sides = [-1, 1];
  return {
    tram: [box(5, 2.6, 8.4, 0, -10.2, 0), box(5, 0.5, 8.4, 0, -6.6, 0),
      ...sides.flatMap((x) => [-4.1, -1.4, 1.4, 4.1].map((z) => box(0.25, 2.4, 0.25, x * 2.4, -7.9, z)))],
    pane: [box(4.8, 2.2, 8.2, 0, -7.95, 0)],
    arm: [box(0.6, 5.8, 0.9, 0, -3.4, 0), box(0.8, 0.5, 4, 0, -6.2, 0), box(0.7, 0.6, 3.4, 0, -0.4, 0)],
    red: sides.map((x) => box(0.1, 0.3, 6, x * 2.55, -9.5, 0)),
    blue: sides.map((x) => box(0.1, 0.3, 6, x * 2.55, -9.9, 0.5)),
    green: sides.map((x) => box(0.1, 0.3, 6, x * 2.55, -10.3, 1)),
  };
};

const numberPaint = ({ number, ink }) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 128, height: 72 });
  const pen = canvas.getContext("2d");
  pen.font = "bold 64px sans-serif";
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillStyle = ink;
  pen.fillText(number, 64, 39);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
};

// Where a door leaf is when the doors are this far open: like the real cabins,
// it first comes out from the wall, then moves aside, turning its back edge in.
export const leafAt = (open) => ({
  x: 2.3 + 0.75 * ease(open / 0.4),
  z: 0.62 + 1.25 * ease((open - 0.3) / 0.7),
  turn: 0.3 * ease((open - 0.3) / 0.7),
});

// A rope tow (ロープ塔): a rope at hand height on short posts, up one side and back
// the other, a drive wheel at each end and red T-shaped grips hanging from it.
// Drawn over size, like the chairs, so it reads from across the hill.
const ROPE_UP = 3.2;
const ROPE_GAUGE = 1.6;
function buildRopeTow(scene, points, { place, line, moving }) {
  const vertices = points.map(([x, z]) => new THREE.Vector2(x, z));
  const lengths = vertices.slice(1).map((v, i) => v.distanceTo(vertices[i]));
  const total = lengths.reduce((sum, n) => sum + n, 0);
  const along = (distance) => {
    let i = 0;
    while (i < lengths.length - 1 && distance > lengths[i]) distance -= lengths[i++];
    const way = vertices[i + 1].clone().sub(vertices[i]).normalize();
    return { at: vertices[i].clone().lerp(vertices[i + 1], Math.min(1, distance / lengths[i])), side: new THREE.Vector2(-way.y, way.x), turn: Math.atan2(way.x, way.y) };
  };
  const spans = Math.max(2, Math.round(total / 22));
  const spot = (distance, offset, up) => {
    const { at, side } = along(distance);
    return place(at.x + side.x * offset, at.y + side.y * offset, up);
  };
  const steel = [];
  const posts = [];
  for (let i = 0; i <= spans; i += 1) {
    const d = (total * i) / spans;
    const { turn } = along(d);
    const foot = spot(d, 0, 0);
    const end = i === 0 || i === spans;
    const put = (geometry) => steel.push(geometry.rotateY(turn).translate(foot.x, foot.y, foot.z));
    put(new THREE.CylinderGeometry(0.22, 0.3, ROPE_UP + 1, 8).translate(0, ROPE_UP / 2 - 0.5, 0));
    if (end) {
      put(new THREE.TorusGeometry(ROPE_GAUGE, 0.22, 6, 22).rotateX(Math.PI / 2).translate(0, ROPE_UP, 0));
      for (const x of [-1.5, 1.5]) put(new THREE.BoxGeometry(0.25, ROPE_UP + 1.4, 0.25).rotateZ(x * 0.25).translate(x, ROPE_UP / 2 - 0.3, 0));
    } else {
      put(new THREE.BoxGeometry(ROPE_GAUGE * 2 + 0.6, 0.25, 0.25).translate(0, ROPE_UP + 0.2, 0));
    }
    posts.push([foot.x, foot.z, end ? 1.6 : 0.4]);
  }
  scene.add(new THREE.Mesh(mergeGeometries(steel), solid("#5b6777")));
  steel.forEach((geometry) => geometry.dispose());
  const steps = Math.ceil(total / 6);
  for (const offset of [-ROPE_GAUGE, ROPE_GAUGE]) {
    line(Array.from({ length: steps + 1 }, (_, i) => spot((total * i) / steps, offset, ROPE_UP)), "#2b3440", 1.8, 3);
  }
  // The grips: a stem and a cross bar, hanging from the rope.
  const grip = mergeGeometries([
    new THREE.BoxGeometry(0.3, 2, 0.3).translate(0, -1, 0),
    new THREE.BoxGeometry(2, 0.35, 0.35).translate(0, -2.1, 0),
  ]);
  const count = Math.max(3, Math.round(total / 24));
  const grips = new THREE.InstancedMesh(grip, solid("#b3362e"), count * 2);
  grips.frustumCulled = false;
  scene.add(grips);
  const climbing = place(...points[0]).y <= place(...points.at(-1)).y ? 1 : -1;
  const dummy = new THREE.Object3D();
  const tick = (seconds) => {
    for (let i = 0; i < count * 2; i += 1) {
      const up = i < count;
      // 2.5 m a second; one side goes up the hill, the other comes back down.
      const d = ((((i % count) * total) / count + (up ? climbing : -climbing) * seconds * 2.5) % total + total) % total;
      dummy.position.copy(spot(d, (up ? climbing : -climbing) * ROPE_GAUGE, ROPE_UP));
      dummy.rotation.y = along(d).turn;
      dummy.updateMatrix();
      grips.setMatrixAt(i, dummy.matrix);
    }
    grips.instanceMatrix.needsUpdate = true;
  };
  tick(0);
  return { middle: along(total / 2).at, tick: moving ? tick : null, ride: null, posts };
}

// moving: the lift is running, and the returned tick(seconds) carries its cars.
export function buildLift(scene, points, { place, line, kind = "pair", cabin: livery, moving = false }) {
  if (kind === "rope") return buildRopeTow(scene, points, { place, line, moving });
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
  const parts = { steel: [], frame: [], seat: [], pad: [], hood: [], shell: [], rim: [], pane: [], arm: [], number: [], tram: [], red: [], blue: [], green: [], stripe: [], other: [] };
  const cabin = CABINS[livery] ?? CABINS.nanae;
  const put = (list, geometry, position, turn) => list.push(geometry.rotateY(turn).translate(position.x, position.y, position.z));

  const spans = Math.ceil(total / 75);
  const towers = Array.from({ length: spans + 1 }, (_, i) => along((total * i) / spans));
  towers.forEach(({ at, turn }, i) => {
    const foot = place(at.x, at.y);
    const end = i === 0 || i === spans;
    const low = end && STATION[kind];
    if (low) {
      // A station: a short post and the bullwheel that turns the cable round.
      put(parts.steel, new THREE.CylinderGeometry(0.55, 0.85, low + 2, 10).translate(0, low / 2 - 1, 0), foot, turn);
      put(parts.pad, new THREE.CylinderGeometry(STATION_PAD, STATION_PAD, 3.6, 12).translate(0, 1.6, 0), foot, turn);
      put(parts.frame, new THREE.TorusGeometry(GAUGE, 0.3, 6, 28).rotateX(Math.PI / 2).translate(0, low, 0), foot, turn);
      return;
    }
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

  const shape = kind === "cable" ? {} : kind === "tram" ? tramShape() : kind === "gondola" ? cabinShape(cabin) : kind === "quad" ? quadShape() : kind === "four" ? quadShape(false) : chairShape();
  const chair = Object.entries(shape).map(([part, list]) => [part, mergeGeometries(list)]);
  const gap = kind === "gondola" ? 62 : kind === "quad" ? 42 : kind === "four" ? 38 : 30;
  // Metres a second: a touch quicker than life, to be seen from across the hill.
  const speed = kind === "gondola" ? 9 : kind === "quad" ? 8 : 6;
  const riders = [];
  const cables = {};
  // How far along the lift each point of a cable is.
  const level = moving && STATION[kind] && total / spans > LEVEL + 4;
  const marks = towers.map((_, i) => (total * i) / spans);
  if (level) {
    marks.splice(1, 0, LEVEL);
    marks.splice(marks.length - 1, 0, total - LEVEL);
  }
  for (const offset of [-GAUGE, GAUGE]) {
    const cable = towers.map(({ at, side }, i) => place(at.x, at.y).add(new THREE.Vector3(side.x * offset,
      ((i === 0 || i === spans) && STATION[kind]) || CABLE_UP, side.y * offset)));
    if (level) {
      for (const [p, k] of [[LEVEL, 1], [total - LEVEL, cable.length]]) {
        const { at, side } = along(p);
        cable.splice(k, 0, place(at.x, at.y).add(new THREE.Vector3(side.x * offset, STATION[kind], side.y * offset)));
      }
    }
    cables[offset] = cable;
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
    // A ropeway has one car on each side, passing part way.
    const stops = kind === "tram" ? [total * (offset > 0 ? 0.35 : 0.65)] : [];
    // "cable": no photo of the cabin yet, so only the line is drawn.
    if (kind !== "tram" && kind !== "cable") {
      // Running cars are spaced to close the loop without a jump in the gaps.
      const step = moving ? total / Math.max(1, Math.round(total / gap)) : gap;
      for (let d = offset > 0 ? 12 : 28; d < (moving ? total : total - 8); d += step) stops.push(d % total);
    }
    if (moving) {
      // Chairs and cabins circle the whole loop, built below.
      if (kind === "tram") riders.push({ offset, back, stops, hung });
      continue;
    }
    for (const [i, d] of stops.entries()) {
      const hook = hung(d);
      const turn = along(d).turn + back;
      // Where a gondola runs two colours, every other car has the second.
      for (const [part, geometry] of chair) put(parts[part === "rim" && cabin.other && i % 2 ? "other" : part], geometry.clone(), hook, turn);
    }
  }
  const paints = [["steel", "#5b6777"], ["frame", "#262d38"], ["seat", "#3b4556"], ["pad", "#f2bd1d"], ["hood", "#d9772b"], ["shell", cabin.body], ["rim", cabin.frame], ["pane", cabin.glass], ["arm", "#8f9aa6"], ["number", "#ffffff"], ["stripe", cabin.stripe], ["other", cabin.other], ["tram", "#1c222b"], ["red", "#c8362f"], ["blue", "#2a62c4"], ["green", "#2f9a62"]];
  const paint = (name) => {
    const material = solid(paints.find(([part]) => part === name)[1]);
    if (name === "number") Object.assign(material, { color: new THREE.Color("#ffffff"), map: numberPaint(cabin), alphaTest: 0.5 });
    // Light and a little clear, so the far side shows through.
    if (name === "pane") Object.assign(material, { transparent: true, opacity: moving ? 0.45 : 0.72 });
    if (name === "hood") Object.assign(material, { transparent: true, opacity: 0.8, side: THREE.DoubleSide });
    return material;
  };
  for (const [name] of paints) {
    if (!parts[name].length) continue;
    scene.add(new THREE.Mesh(mergeGeometries(parts[name]), paint(name)));
    parts[name].forEach((geometry) => geometry.dispose());
  }

  // The side on its way up is the one people ride.
  const climbing = place(...points[0]).y <= place(...points.at(-1)).y ? 1 : -1;
  // A running chairlift or gondola is one loop: up one cable, round the top
  // bullwheel, down the other and round the bottom one.
  const looped = moving && kind !== "tram" && kind !== "cable" && total > LOAD * 4;
  const turnLength = Math.PI * GAUGE;
  const length = 2 * total + 2 * turnLength;
  const loopCars = looped ? Math.max(2, Math.round(length / gap)) : 0;
  // At both stations a chair slows right down and a gondola stops. The cars run
  // on a clock measured in metres at full speed, so each of these adds to the loop.
  const stops = looped ? [LOAD, total - LOAD] : [];
  const slowest = kind === "gondola" ? 0 : CRAWL;
  const dwell = kind === "gondola" ? DWELL : 0;
  const braking = (2 * BRAKE) / (1 + slowest); // on that clock
  const extra = speed * dwell + 2 * (braking - BRAKE);
  const round = length + stops.length * extra;
  const starts = Array.from({ length: loopCars }, (_, i) => (round * i) / loopCars + 12);
  // Where a car is (q, metres round the loop) and how far its doors are open.
  const travel = (u) => {
    for (let i = 0; i < stops.length; i += 1) {
      const t = u - (stops[i] - BRAKE + i * extra);
      if (t < 0) return { q: u - i * extra, door: 0 };
      if (t >= braking * 2 + speed * dwell) continue;
      const lost = ((1 - slowest) * Math.min(t, braking) ** 2) / (2 * braking);
      if (t < braking) return { q: stops[i] - BRAKE + t - lost, door: 0 };
      const still = (t - braking) / speed;
      if (still < dwell) return { q: stops[i], door: ease(still / 0.5) * ease((dwell - 0.1 - still) / 0.5) };
      const gone = t - braking - speed * dwell;
      return { q: stops[i] + slowest * gone + ((1 - slowest) * gone * gone) / (2 * braking), door: 0 };
    }
    return { q: u - stops.length * extra, door: 0 };
  };

  // A running lift's cars: one instanced mesh for each colour.
  const groups = [];
  const sets = looped ? [{ rider: null, count: loopCars }] : riders.map((rider) => ({ rider, count: rider.stops.length }));
  for (const { rider, count } of sets) {
    if (!count || !chair.length) continue;
    for (const [part, geometry] of chair) {
      // Every other car in the second colour, where a gondola has two.
      const colours = part === "rim" && cabin.other ? [["rim", 0, 2], ["other", 1, 2]] : [[part, 0, 1]];
      for (const [name, first, every] of colours) {
        const mesh = new THREE.InstancedMesh(geometry.clone(), paint(name), Math.ceil((count - first) / every));
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        scene.add(mesh);
        groups.push({ mesh, rider, first, every });
      }
    }
  }
  chair.forEach(([, geometry]) => geometry.dispose());

  // The doors on the side people use: the dim doorway, and two whole leaves
  // (frame and glass) swinging out and apart, each with its ski pocket.
  const doors = [];
  if (dwell) {
    const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const see = paint("tram").clone();
    Object.assign(see, { transparent: true, opacity: 0.6, depthWrite: false });
    const leaf = [
      [[box(0.14, 1.35, 1.2, 0, -7.2, 0)], paint("shell")],
      [[box(0.06, 2.2, 1.04, 0, -5.4, 0)], paint("pane")],
      [[box(0.18, 0.18, 1.2, 0, -4.25, 0), box(0.18, 0.18, 1.2, 0, -6.5, 0),
        box(0.18, 2.4, 0.16, 0, -5.4, -0.54), box(0.18, 2.4, 0.16, 0, -5.4, 0.54)], paint("rim")],
    ];
    const add = (geometry, material, count, part) => {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      scene.add(mesh);
      doors.push({ mesh, part });
    };
    add(box(0.1, 3.75, 2.3, 0, -6.05, 0), see, loopCars, "hole");
    for (const [geometries, material] of leaf) add(mergeGeometries(geometries), material, loopCars * 2, "leaf");
    // Always there, shut or open: a black pocket for skis and boards.
    add(box(0.34, 0.75, 0.95, 0.2, -7.45, 0), paint("frame"), loopCars * 2, "pocket");
  }

  // The way up at a distance from the bottom station: a unit [x, z].
  const uphill = (p) => {
    const { turn } = along(climbing > 0 ? p : total - p);
    return new THREE.Vector2(Math.sin(turn), Math.cos(turn)).multiplyScalar(climbing);
  };
  // Outward of the climbing cable, seen from the middle of the lift.
  const outward = (p) => {
    const { side } = along(climbing > 0 ? p : total - p);
    return side.clone().multiplyScalar(climbing);
  };
  const car = new THREE.Object3D();
  const set = (i) => {
    car.updateMatrix();
    for (const { mesh, first, every } of groups) if (i % every === first) mesh.setMatrixAt((i - first) / every, car.matrix);
  };
  // Where a car is, q metres round the loop from the bottom of the climb.
  const loop = (q) => {
    const up = cables[climbing * GAUGE];
    const down = cables[-climbing * GAUGE];
    const on = (cable, p) => {
      const distance = climbing > 0 ? p : total - p;
      let i = 0;
      while (i < marks.length - 2 && distance > marks[i + 1]) i += 1;
      return car.position.lerpVectors(cable[i], cable[i + 1], (distance - marks[i]) / (marks[i + 1] - marks[i]));
    };
    let way;
    if (q < total) {
      on(up, q);
      way = uphill(q);
    } else if (q >= total + turnLength && q < 2 * total + turnLength) {
      const p = total - (q - total - turnLength);
      on(down, p);
      way = uphill(p).negate();
    } else {
      // Round a bullwheel: half a circle about the middle of the station.
      const atTop = q < total + turnLength;
      const angle = (atTop ? q - total : q - 2 * total - turnLength) / GAUGE;
      const p = atTop ? total : 0;
      const ahead = uphill(p);
      const out = outward(p).multiplyScalar(atTop ? 1 : -1);
      const onward = atTop ? ahead : ahead.clone().negate();
      const end = (cable) => cable[(climbing > 0) === atTop ? cable.length - 1 : 0];
      car.position.addVectors(end(up), end(down)).multiplyScalar(0.5);
      car.position.x += (out.x * Math.cos(angle) + onward.x * Math.sin(angle)) * GAUGE;
      car.position.z += (out.y * Math.cos(angle) + onward.y * Math.sin(angle)) * GAUGE;
      way = out.multiplyScalar(-Math.sin(angle)).addScaledVector(onward, Math.cos(angle));
    }
    car.rotation.y = Math.atan2(way.x, way.y);
  };
  // onCar(i, matrix): where each car is, to seat its passengers.
  // The side of a cabin facing away from the lift, where people get in.
  let doorSide = 1;
  if (dwell) {
    const way = uphill(LOAD);
    const out = outward(LOAD);
    doorSide = Math.sign(out.x * way.y - out.y * way.x) || 1;
  }
  const hinge = new THREE.Object3D();
  const panelAt = new THREE.Matrix4();
  const put3 = (mesh, slot, x, z, turn, size, deep = size) => {
    hinge.position.set(x * doorSide, 0, z);
    hinge.rotation.y = turn;
    hinge.scale.set(size, size, deep);
    hinge.updateMatrix();
    mesh.setMatrixAt(slot, panelAt.multiplyMatrices(car.matrix, hinge.matrix));
    mesh.instanceMatrix.needsUpdate = true;
  };
  const setDoors = (i, open) => {
    const at = leafAt(open);
    const shown = open > 0 ? 1 : 0;
    for (const { mesh, part } of doors) {
      if (part === "hole") put3(mesh, i, 2.3, 0, 0, shown, Math.min(1, open * 1.4));
      else {
        for (const [k, end] of [-1, 1].entries()) {
          put3(mesh, i * 2 + k, at.x, end * at.z, -end * at.turn * doorSide, part === "leaf" ? shown : 1);
        }
      }
    }
  };
  const tick = groups.length ? (seconds, onCar) => {
    if (looped) {
      for (let i = 0; i < loopCars; i += 1) {
        const { q, door } = travel((starts[i] + speed * seconds) % round);
        loop(q);
        set(i);
        if (doors.length) setDoors(i, door);
        onCar?.(i, car.matrix, door, doorSide);
      }
    } else {
      // The big ropeway's two cars shuttle, passing each other half way.
      for (const { offset, back, hung } of riders) {
        const climb = 0.5 - 0.47 * Math.cos((seconds * 10) / total);
        const d = total * (offset > 0 ? climb : 1 - climb);
        car.position.copy(hung(d));
        car.rotation.y = along(d).turn + back;
        car.updateMatrix();
        for (const { mesh, rider } of groups) if (rider.offset === offset) mesh.setMatrixAt(0, car.matrix);
      }
    }
    for (const { mesh } of groups) mesh.instanceMatrix.needsUpdate = true;
  } : null;
  tick?.(0);
  // Where people get on and off, for the lifts whose cars they can be seen in.
  let ride = null;
  if (tick && looped) {
    // The spot on the snow p metres up the climbing cable, and which way is what.
    const station = (p) => {
      const { at, side } = along(climbing > 0 ? p : total - p);
      const foot = place(at.x + side.x * climbing * GAUGE, at.y + side.y * climbing * GAUGE);
      return { at: new THREE.Vector2(foot.x, foot.z), way: uphill(p), out: outward(p) };
    };
    // load and unload are on the cars' clock: when one reaches each station.
    const [load, unload] = stops.map((q, i) => q - BRAKE + braking + i * extra);
    ride = { starts, speed, total, length: round, load, unload, dwell, bottom: station(LOAD), top: station(total - LOAD) };
  }
  // The posts on the snow, [x, z, radius], for people to keep clear of.
  const posts = towers.map(({ at }, i) => {
    const foot = place(at.x, at.y);
    return [foot.x, foot.z, (i === 0 || i === spans) && STATION[kind] ? STATION_PAD : 1.25];
  });
  return { middle: along(total / 2).at, tick, ride, posts };
}
