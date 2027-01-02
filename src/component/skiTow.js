import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bake } from "./brickSkiers";
import { figure, OUTFITS } from "./skiRiders";

// A rope tow (ロープ塔), which should not look like a chairlift: a thick tan rope
// at waist height, out of a motor hut at the bottom, over small rollers on low
// posts, round two upright pulleys on a timber frame at the top. Riders stay on
// their skis on the snow and are pulled up, a red grip behind their hips. A tow
// that is not running is the bare rope.
const ROPE_UP = 2.5; // metres above the snow, drawn over size like the people
const ROPE_GAUGE = 1.3;
const SIZE = 1; // of a figure
const SPEED = 2.5; // metres a second
const ROPE = "#a8743a";
const BESIDE = 1.5; // from the rope to the rider's middle

export function buildRopeTow(scene, points, { place, line, moving }) {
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

  // Everything that stands on the snow, gathered by colour.
  const parts = { timber: [], steel: [], snow: [], dark: [] };
  const stand = (d) => {
    const foot = spot(d, 0, 0);
    const way = uphill(d);
    const turn = Math.atan2(way.x, way.y);
    // x across the tow, z up the hill.
    return [foot, (list, geometry) => list.push(geometry.toNonIndexed().rotateY(turn).translate(foot.x, foot.y, foot.z))];
  };
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

  // The motor hut the rope runs out of, just below the start.
  const [hut, atHut] = stand(climbing > 0 ? 0 : total);
  atHut(parts.timber, box(4.4, 4.4, 4.2, 0, 1.6, -2.1));
  for (const side of [-1, 1]) {
    atHut(parts.snow, new THREE.BoxGeometry(2.9, 0.45, 5).rotateZ(-side * 0.5).translate(side * 1.2, 4.4, -2.1));
    atHut(parts.dark, box(0.8, 0.8, 0.12, side * ROPE_GAUGE, ROPE_UP, 0.03));
  }

  // At the top, a timber frame holding a pulley for each side.
  const [head, atHead] = stand(climbing > 0 ? total : 0);
  for (const side of [-1, 1]) {
    atHead(parts.timber, box(0.4, 4.4, 0.4, side * 2.3, 1.9, 0));
    atHead(parts.dark, new THREE.TorusGeometry(0.55, 0.16, 6, 16).rotateY(Math.PI / 2).translate(side * ROPE_GAUGE, ROPE_UP - 0.55, 0));
  }
  atHead(parts.timber, box(5.2, 0.4, 0.4, 0, ROPE_UP - 0.55, 0));

  // Low posts on the way, a roller under each side of the rope.
  const spans = Math.max(1, Math.round(total / 35));
  for (let i = 1; i < spans; i += 1) {
    const [, put] = stand((total * i) / spans);
    put(parts.steel, new THREE.CylinderGeometry(0.16, 0.22, ROPE_UP, 6).translate(0, ROPE_UP / 2 - 0.4, 0));
    put(parts.steel, box(ROPE_GAUGE * 2, 0.18, 0.18, 0, ROPE_UP - 0.45, 0));
    for (const side of [-1, 1]) put(parts.dark, new THREE.CylinderGeometry(0.22, 0.22, 0.3, 10).rotateZ(Math.PI / 2).translate(side * ROPE_GAUGE, ROPE_UP - 0.22, 0));
  }
  for (const [name, color] of [["timber", "#9a6539"], ["steel", "#6a7686"], ["snow", "#f3f7fc"], ["dark", "#2b3440"]]) {
    if (!parts[name].length) continue;
    scene.add(new THREE.Mesh(mergeGeometries(parts[name]), solid(color)));
    parts[name].forEach((geometry) => geometry.dispose());
  }
  const posts = [[hut.x, hut.z, 4], [head.x, head.z, 2.6]];
  const steps = Math.ceil(total / 5);
  for (const offset of [-ROPE_GAUGE, ROPE_GAUGE]) {
    line(Array.from({ length: steps + 1 }, (_, i) => spot((total * i) / steps, offset, ROPE_UP)), ROPE, 2.6, 3);
  }
  const end = climbing > 0 ? total : 0;
  line([spot(end, -ROPE_GAUGE, ROPE_UP), spot(end, ROPE_GAUGE, ROPE_UP)], ROPE, 2.6, 3);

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

  // People on the way up, well apart.
  const count = Math.max(2, Math.round(total / 45));
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const people = !moving ? [] : OUTFITS.map((outfit) => instances(bake(figure(outfit, false, true)).solid, material, Math.ceil(count / OUTFITS.length)));
  // From the rope across and down to behind a rider (who is at -x, heading up):
  // an arm, a stem, then the cross bar against the back of the thighs.
  const grip = mergeGeometries([
    new THREE.BoxGeometry(BESIDE, 0.3, 0.3).translate(-BESIDE / 2, 0, -0.9),
    new THREE.BoxGeometry(0.35, 1.1, 0.35).translate(-BESIDE, -0.55, -0.9),
    new THREE.BoxGeometry(2.6, 0.45, 0.45).translate(-BESIDE, -1.1, -0.9),
  ]);
  const red = solid("#c8362f");
  const held = moving ? instances(grip, red, count) : null;
    const tick = (seconds) => {
    for (let i = 0; i < count; i += 1) {
      const start = (total * i) / count;
      // Where the rider is, counted from the bottom wheel.
      const up = wrap(start + seconds * SPEED);
      const d = climbing > 0 ? up : total - up;
      const way = uphill(d);
      // The grip reaches across from the rope to the rider, outside the tow.
      const rider = spot(d, climbing * (ROPE_GAUGE + BESIDE), 0);
      const rope = spot(d, climbing * ROPE_GAUGE, ROPE_UP);
      if (!moving) continue;
      set(held, i, rope, way);
      set(people[i % OUTFITS.length], Math.floor(i / OUTFITS.length), rider, way, SIZE, -0.1);
    }
    for (const mesh of [held, ...people].filter(Boolean)) mesh.instanceMatrix.needsUpdate = true;
  };
  // Standing still, as on a tow that has stopped, until the feed says it runs.
  tick(total / count / SPEED / 2);
  return { middle: along(total / 2).at, tick: moving ? tick : null, ride: null, posts };
}
