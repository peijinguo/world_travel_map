import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bake } from "./brickSkiers";
import { figure, OUTFITS } from "./skiRiders";

// A rope tow (ロープ塔), drawn from a frame of the one at とうま山 (video
// 48H0WqtSBuY at 2:32), and on purpose nothing like a chairlift: two thin ropes
// at knee height, far apart, each over the groove skis have worn, a snow bank
// between them and no posts or crossbars on the way. Pale hooked handles hang
// from the rope down to the snow. At the bottom the low machine under its
// tarpaulins and a small shed; orange netting along the outside. Riders stay on
// their skis and are pulled up: a hand on the black tape, the grey hook behind
// their bottom. Near the top they let go, ski down beside the tow and come
// round to take the rope again. A tow that is not running has nobody on it.
const ROPE_UP = 1.8; // metres above the snow, drawn over size like the people
const ROPE_GAUGE = 1.3;
const SIZE = 1; // of a figure
const SPEED = 2.5; // metres a second
const ROPE = "#333d4a";
const BACK = 4.6; // from the middle line out to the returning rope
const NET = 7; // and to the net, outside it
const BESIDE = 1.25;
const GRAB = 3.5; // metres from the bottom wheel to where the rope is taken
const DROP = 5; // and short of the top one, where it is let go
const SCHUSS = 7; // metres a second, coming down

// A snowboarder being towed: side on, facing the rope, front foot (uphill, +z)
// strapped in and leading, head turned up the hill.
const boarder = (outfit) => () => {
  const group = figure(outfit, false, false)();
  const parts = group.children.slice();
  const turn = new THREE.Vector3(0, 1, 0);
  for (const mesh of parts.slice(0, 2)) mesh.position.x *= 1.5;
  // Everything after the legs, body and arms is the head.
  for (const mesh of parts.slice(5)) {
    mesh.position.applyAxisAngle(turn, -Math.PI / 2);
    mesh.rotateOnWorldAxis(turn, -Math.PI / 2);
  }
  const add = (geometry, color, x, y) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }));
    mesh.position.set(x, y, 0);
    group.add(mesh);
  };
  add(new THREE.BoxGeometry(3.6, 0.18, 1.1), "#2ad0c8", 0, 0.12);
  for (const x of [-1.8, 1.8]) add(new THREE.CylinderGeometry(0.55, 0.55, 0.18, 12), "#2ad0c8", x, 0.12);
  add(new THREE.BoxGeometry(0.85, 0.3, 1.0), "#14161c", -0.68, 0.33); // front binding
  group.rotation.y = Math.PI / 2;
  return group;
};

export function buildRopeTow(scene, points, { place, line, moving, boards = true }) {
  const vertices = points.map(([x, z]) => new THREE.Vector2(x, z));
  const lengths = vertices.slice(1).map((v, i) => v.distanceTo(vertices[i]));
  const total = lengths.reduce((sum, n) => sum + n, 0);
  const along = (distance) => {
    let i = 0;
    while (i < lengths.length - 1 && distance > lengths[i]) distance -= lengths[i++];
    const way = vertices[i + 1].clone().sub(vertices[i]).normalize();
    return { at: vertices[i].clone().lerp(vertices[i + 1], Math.min(1, distance / lengths[i])), side: new THREE.Vector2(-way.y, way.x), way };
  };
  const spot = (distance, offset, up) => {
    const { at, side } = along(distance);
    return place(at.x + side.x * offset, at.y + side.y * offset, up);
  };
  const solid = (color) => new THREE.MeshLambertMaterial({ color });

  const climbing = place(...points[0]).y <= place(...points.at(-1)).y ? 1 : -1;
  const uphill = (distance) => along(distance).way.clone().multiplyScalar(climbing);

  // The side the rope comes back down: away from the riders.
  const back = -climbing;
  const lanes = [climbing * ROPE_GAUGE, back * BACK];
  const parts = { yellow: [], blue: [], shed: [], snow: [], dark: [], net: [] };
  const put = (list, d, offset, geometry) => {
    const foot = spot(d, offset, 0);
    const way = uphill(d);
    list.push(geometry.toNonIndexed().rotateY(Math.atan2(way.x, way.y)).translate(foot.x, foot.y, foot.z));
  };
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const bottom = climbing > 0 ? 0 : total;
  const top = total - bottom;
  const inward = bottom === 0 ? 1 : -1; // along the distance, away from the machine

  // The machine at the start, and the shed beside the way back.
  const middle = (lanes[0] + lanes[1]) / 2;
  put(parts.yellow, bottom, middle, box(4.6, 0.9, 2.6, 0, 0.5, -1.6));
  for (const x of [-2, 2]) put(parts.yellow, bottom, middle, box(0.3, 2.2, 0.3, x, 1.1, -0.4));
  put(parts.blue, bottom, middle, box(2.6, 0.9, 2.4, 0.7, 1.4, -1.7));
  put(parts.dark, bottom, middle, new THREE.CylinderGeometry(1, 1, 0.35, 14).translate(-1.1, 1.55, -1.2));
  const beyond = back * (NET + 3);
  put(parts.shed, bottom, beyond, box(3.6, 3.2, 4, 0, 1.4, -1));
  put(parts.snow, bottom, beyond, box(4.1, 0.6, 4.5, 0, 3.2, -1));
  // A wheel on a short stake turns the rope round at the top.
  put(parts.dark, top, middle, box(0.35, ROPE_UP + 0.4, 0.35, 0, ROPE_UP / 2 - 0.2, 0));
  put(parts.dark, top, middle, new THREE.CylinderGeometry(0.6, 0.6, 0.25, 14).translate(0, ROPE_UP, 0));

  // Ground-hugging strips along the tow: across is a list of [offset, up].
  const strip = (across, color, options) => {
    const vertices = [];
    const pieces = Math.ceil(total / 4);
    const at = (i) => across.map(([offset, up]) => spot((total * i) / pieces, offset, up));
    for (let i = 0; i < pieces; i += 1) {
      const here = at(i);
      const next = at(i + 1);
      for (let j = 1; j < across.length; j += 1) {
        for (const q of [here[j - 1], here[j], next[j - 1], next[j - 1], here[j], next[j]]) vertices.push(q.x, q.y, q.z);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();
    scene.add(new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, ...options })));
  };
  // The grooves under both ropes, wider where riders stand beside theirs.
  const worn = { transparent: true, opacity: 0.75, depthWrite: false };
  strip([[lanes[0] - climbing * 0.6, 0.4], [lanes[0] + climbing * 2.8, 0.4]], "#a9bad6", worn);
  strip([[lanes[1] - 1, 0.4], [lanes[1] + 1, 0.4]], "#a9bad6", worn);
  // The bank of snow left between them, one face lit and one in shade.
  const bank = (lanes[0] + lanes[1]) / 2 - climbing * 0.4;
  strip([[bank - 1.5, 0.2], [bank, 1.25]], "#ffffff");
  strip([[bank, 1.25], [bank + 1.5, 0.2]], "#c3d0e8");

  // The orange net outside the way back, on thin stakes.
  const bays = Math.max(1, Math.round(total / 8));
  for (let i = 0; i <= bays; i += 1) {
    const d = THREE.MathUtils.clamp((total * i) / bays + inward * 2, 3, total - 3);
    put(parts.net, d, back * NET, new THREE.CylinderGeometry(0.11, 0.11, 2.5, 5).translate(0, 1, 0));
  }
  strip([[back * NET, 0.6], [back * NET, 2]], "#f26b21", { transparent: true, opacity: 0.8 });
  for (const [name, color] of [["yellow", "#e0a92a"], ["blue", "#2a64b8"], ["shed", "#d8d6cc"], ["snow", "#f3f7fc"], ["dark", "#2b3440"], ["net", "#d9541e"]]) {
    scene.add(new THREE.Mesh(mergeGeometries(parts[name]), solid(color)));
    parts[name].forEach((geometry) => geometry.dispose());
  }
  const posts = [spot(bottom, middle, 0), spot(bottom, beyond, 0), spot(top, middle, 0)].map((at) => [at.x, at.z, 3.6]);

  // The ropes, low all the way, joined round each end.
  const steps = Math.ceil(total / 5);
  for (const offset of lanes) line(Array.from({ length: steps + 1 }, (_, i) => spot((total * i) / steps, offset, ROPE_UP)), ROPE, 1.4, 3);
  for (const d of [bottom, top]) line(lanes.map((offset) => spot(d, offset, ROPE_UP)), ROPE, 1.4, 3);

  const wrap = (d) => ((d % total) + total) % total;
  const dummy = new THREE.Object3D();
  dummy.rotation.order = "YXZ";
  const instances = (geometry, material, count) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const set = (mesh, i, at, way, scale = 1, lean = 0) => {
    dummy.position.copy(at);
    dummy.rotation.set(lean, Math.atan2(way.x, way.y), 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  };

  // The way down, for someone who has let go: out to the open side, down in
  // wide turns and round to face up the hill at the bottom. Points are [metres
  // out from the middle line, metres up from the bottom].
  const beside = ROPE_GAUGE + BESIDE;
  const release = total - DROP;
  const turns = Math.max(1, Math.round((release - 20) / 22));
  const way = new THREE.CatmullRomCurve3([
    [beside, release], [beside + 2.5, release + 2.5], [beside + 7, release + 1], [beside + 9, release - 6],
    ...Array.from({ length: turns - 1 }, (_, i) => [beside + (i % 2 ? 11 : 5), release - 6 - ((release - 20) * (i + 1)) / turns]),
    [beside + 8, 13], [beside + 6, 5], [beside + 3, 1], [beside, GRAB],
  ].map(([out, up]) => new THREE.Vector3(out, 0, up)), false, "centripetal");
  const down = way.getSpacedPoints(Math.ceil(way.getLength())).map((q) => spot(climbing > 0 ? q.z : total - q.z, climbing * q.x, 0));
  // When each of those points is reached: easy at both ends, fast in between.
  const reached = [0];
  for (let i = 1; i < down.length; i += 1) {
    const from = Math.min(i, down.length - i) * (way.getLength() / (down.length - 1));
    reached.push(reached[i - 1] + down[i].distanceTo(down[i - 1]) / Math.min(SCHUSS, SPEED + from * 0.25));
  }

  // One trip is up and down again. It lasts a whole number of handles, so that
  // whoever comes round finds the next one just arriving.
  const handles = Math.max(4, Math.round(total / 30));
  const gap = total / handles / SPEED; // seconds from one handle to the next
  const riding = (release - GRAB) / SPEED;
  const beats = Math.ceil((riding + reached.at(-1)) / gap);
  const trip = beats * gap;
  const pace = reached.at(-1) / (trip - riding);
  const count = THREE.MathUtils.clamp(Math.round((trip * SPEED) / 75), 2, beats);
  // Where someone coming down is, `seconds` after letting go.
  const skiing = (seconds) => {
    const t = seconds * pace;
    let i = 1;
    while (i < down.length - 1 && reached[i] < t) i += 1;
    const from = down[i - 1];
    const to = down[i];
    const at = from.clone().lerp(to, THREE.MathUtils.clamp((t - reached[i - 1]) / (reached[i] - reached[i - 1]), 0, 1));
    const heading = new THREE.Vector2(to.x - from.x, to.z - from.z);
    return { at, heading, lean: -Math.atan2(to.y - from.y, heading.length()) };
  };
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const crowd = (build) => (!moving ? [] : OUTFITS.map((outfit) => instances(bake(build(outfit)).solid, material, Math.ceil(count / OUTFITS.length))));
  // Skiers and, where the hill lets them on this tow, every other one a snowboarder.
  const people = crowd((outfit) => figure(outfit, false, true, false));
  const surfers = boards ? crowd(boarder) : [];
  const onBoard = (i) => boards && i % 2 === 1;
  // A rider's handle, drawn from the rope (the rider stands at -x, facing +z).
  const bar = (from, to, thick) => {
    const way = new THREE.Vector3(...to).sub(new THREE.Vector3(...from));
    const geometry = new THREE.BoxGeometry(thick, thick, way.length());
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), way.clone().normalize()));
    return geometry.translate(...way.multiplyScalar(0.5).add(new THREE.Vector3(...from)).toArray());
  };
  // The grey handle: down off the rope, on the rider's left, to behind their bottom.
  const seat = moving ? instances(mergeGeometries([
    bar([0, 0, -0.1], [-0.45, -0.2, -1.05], 0.34),
    bar([-0.3, -0.2, -1.05], [-BESIDE - 0.2, -0.25, -1.05], 0.6), // ends there: the right side is open
  ]), solid("#7d8695"), count) : null;
  // The black tape on the rope, and the hand closed round it.
  const held = moving ? instances(new THREE.BoxGeometry(0.4, 0.4, 1.5).translate(0, 0, 0.8), solid("#2b3440"), count) : null;
  const hand = moving ? instances(mergeGeometries([
    bar([-BESIDE + 1, 0.35, 0.55], [0, 0.05, 0.75], 0.3),
    new THREE.BoxGeometry(0.55, 0.55, 0.5).translate(0, 0.05, 0.75),
  ]), solid("#ffcf1f"), count) : null;
  // Handles every so often: a pale hook hanging to the snow, black tape beside
  // it. They travel with the rope, up one side and back down the other.
  const hook = instances(mergeGeometries([
    new THREE.BoxGeometry(1.3, 0.34, 0.34).translate(0, ROPE_UP, 0),
    new THREE.BoxGeometry(0.42, ROPE_UP, 0.42).rotateX(0.35).translate(0, ROPE_UP / 2, -0.3),
  ]), solid("#7d8695"), handles);
  const tape = instances(new THREE.BoxGeometry(0.45, 0.45, 1.4).translate(0, ROPE_UP, 1.4), solid("#2b3440"), handles * 2);
  const tick = (seconds) => {
    const taken = new Set();
    for (let i = 0; moving && i < count; i += 1) {
      // How far into their trip this rider is; it starts at the grab.
      const own = (((seconds - Math.round((i * beats) / count) * gap) % trip) + trip) % trip;
      const towed = own < riding;
      let rider;
      let heading;
      let lean = -0.1;
      if (towed) {
        const up = GRAB + own * SPEED;
        const d = climbing > 0 ? up : total - up;
        heading = uphill(d);
        // The rider stands beside the rope, outside the tow.
        rider = spot(d, climbing * beside, 0);
        const rope = spot(d, climbing * ROPE_GAUGE, ROPE_UP);
        for (const mesh of [seat, held, hand]) set(mesh, i, rope, heading);
        // The handle they hold: the one at their place on the rope just now.
        taken.add(Math.round(wrap(up - seconds * SPEED) / (total / handles)) % handles);
      } else {
        ({ at: rider, heading, lean } = skiing(own - riding));
        for (const mesh of [seat, held, hand]) set(mesh, i, rider, heading, 0);
      }
      const slot = Math.floor(i / OUTFITS.length);
      // Each rider has a place in both sets; the one they are not is left empty.
      set(people[i % OUTFITS.length], slot, rider, heading, onBoard(i) ? 0 : SIZE, lean);
      if (boards) set(surfers[i % OUTFITS.length], slot, rider, heading, onBoard(i) ? SIZE : 0, lean);
    }
    for (let i = 0; i < handles; i += 1) {
      lanes.forEach((lane, j) => {
        const along = wrap((total * i) / handles + (j ? -1 : 1) * seconds * SPEED);
        const d = climbing > 0 ? along : total - along;
        const at = spot(d, lane, 0);
        // A handle someone is holding is drawn with them instead.
        const size = j === 0 && taken.has(i) ? 0 : 1;
        set(tape, i * 2 + j, at, uphill(d), size);
        // Coming back down, only the black tape shows on the rope.
        if (j === 0) set(hook, i, at, uphill(d), size);
      });
    }
    for (const mesh of [hook, tape, seat, held, hand, ...people, ...surfers].filter(Boolean)) mesh.instanceMatrix.needsUpdate = true;
  };
  // Standing still, as on a tow that has stopped, until the feed says it runs.
  tick(gap / 2);
  return { middle: along(total / 2).at, tick: moving ? tick : null, ride: null, posts };
}
