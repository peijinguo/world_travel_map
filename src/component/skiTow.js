import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bake } from "./brickSkiers";
import { figure, OUTFITS } from "./skiRiders";

// A rope tow (ロープ塔): a rope at waist height running up one side and back the
// other round a wheel at each end, with red T-shaped grips. Riders stay on their
// skis on the snow, the grip behind their hips, and are pulled up. A tow that
// is not running has nobody on it: only its grips hang from the rope.
const ROPE_UP = 2.5; // metres above the snow, drawn over size like the people
const ROPE_GAUGE = 1.3;
const SIZE = 1; // of a figure
const SPEED = 2.5; // metres a second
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

  // The wheels, each on a short frame: nothing else stands along the way.
  const steel = [];
  const posts = [0, total].map((d) => {
    const foot = spot(d, 0, 0);
    const { way } = along(d);
    const turn = Math.atan2(way.x, way.y);
    const put = (geometry) => steel.push(geometry.rotateY(turn).translate(foot.x, foot.y, foot.z));
    put(new THREE.CylinderGeometry(0.25, 0.35, ROPE_UP + 1, 8).translate(0, ROPE_UP / 2 - 0.5, 0));
    put(new THREE.TorusGeometry(ROPE_GAUGE, 0.18, 6, 22).rotateX(Math.PI / 2).translate(0, ROPE_UP, 0));
    for (const x of [-1.1, 1.1]) put(new THREE.BoxGeometry(0.2, ROPE_UP + 0.9, 0.2).rotateZ(x * 0.3).translate(x, ROPE_UP / 2 - 0.3, 0));
    return [foot.x, foot.z, 1.6];
  });
  scene.add(new THREE.Mesh(mergeGeometries(steel), solid("#5b6777")));
  steel.forEach((geometry) => geometry.dispose());
  const steps = Math.ceil(total / 5);
  for (const offset of [-ROPE_GAUGE, ROPE_GAUGE]) {
    line(Array.from({ length: steps + 1 }, (_, i) => spot((total * i) / steps, offset, ROPE_UP)), "#2b3440", 1.8, 3);
  }

  const climbing = place(...points[0]).y <= place(...points.at(-1)).y ? 1 : -1;
  const uphill = (distance) => along(distance).way.clone().multiplyScalar(climbing);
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

  // People on the way up, well apart; the free grips come back down.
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
  const free = instances(new THREE.BoxGeometry(0.35, 1.1, 0.35).translate(0, -0.55, 0), red, moving ? count : count * 2);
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
      if (moving) {
        set(held, i, rope, way);
        set(people[i % OUTFITS.length], Math.floor(i / OUTFITS.length), rider, way, SIZE, -0.1);
      } else set(free, count + i, rope, way);
      const back = climbing > 0 ? total - up : up;
      set(free, i, spot(back, -climbing * ROPE_GAUGE, ROPE_UP), way);
    }
    for (const mesh of [held, free, ...people].filter(Boolean)) mesh.instanceMatrix.needsUpdate = true;
  };
  // Standing still, as on a tow that has stopped, until the feed says it runs.
  tick(total / count / SPEED / 2);
  return { middle: along(total / 2).at, tick: moving ? tick : null, ride: null, posts };
}
