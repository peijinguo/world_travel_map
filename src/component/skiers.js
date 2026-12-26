import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Little skiers carving down the open runs. Each part of every figure is one
// instanced mesh, so a crowd costs three draws.
const JACKETS = ["#e23b3f", "#1f6fd1", "#f2a81d", "#19975c", "#9b3d96", "#e5127d", "#14161c", "#ff6a2b"];
const MOST = 260;

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// runs: [[Vector3, …], …] laid on the snow. busy: 0 to 1.
export function addSkiers(scene, runs, { busy, next }) {
  const paths = runs.map((points) => {
    // Every path runs downhill.
    const down = points[0].y >= points.at(-1).y ? points : [...points].reverse();
    const marks = [0];
    for (let i = 1; i < down.length; i += 1) marks.push(marks[i - 1] + down[i].distanceTo(down[i - 1]));
    return { points: down, marks, length: marks.at(-1) };
  }).filter((path) => path.length > 30);
  const total = paths.reduce((sum, path) => sum + path.length, 0);
  if (!total) return null;
  const count = Math.min(MOST, Math.max(4, Math.round((total / 45) * busy)));

  const people = Array.from({ length: count }, () => {
    let pick = next() * total;
    const path = paths.find((candidate) => (pick -= candidate.length) <= 0) ?? paths.at(-1);
    return { path, start: next() * path.length, speed: 6 + next() * 7, turn: 18 + next() * 16, phase: next() * 7, swing: 2 + next() * 4 };
  });

  // About 4.6 m tall before scaling, feet at the origin, facing +z.
  const body = mergeGeometries([box(1.5, 1.7, 0.9, 0, 2.55, 0), box(2.7, 0.4, 0.4, 0, 2.9, 0.15)]);
  const legs = mergeGeometries([box(0.45, 1.6, 0.5, -0.45, 0.95, 0), box(0.45, 1.6, 0.5, 0.45, 0.95, 0),
    box(0.35, 0.18, 4.2, -0.55, 0.15, 0.2), box(0.35, 0.18, 4.2, 0.55, 0.15, 0.2)]);
  const head = new THREE.SphereGeometry(0.62, 8, 6).translate(0, 4, 0);
  const meshes = [[body, "#ffffff"], [legs, "#232a36"], [head, "#3a2f2a"]].map(([geometry, color]) => {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ color }), count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });
  const paint = new THREE.Color();
  people.forEach((_, i) => meshes[0].setColorAt(i, paint.set(JACKETS[Math.floor(next() * JACKETS.length)])));

  const dummy = new THREE.Object3D();
  dummy.rotation.order = "YXZ";
  const spot = (path, distance, person, out) => {
    const { points, marks } = path;
    let low = 0;
    let high = marks.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (marks[mid] <= distance) low = mid;
      else high = mid;
    }
    const a = points[low];
    const b = points[high];
    out.lerpVectors(a, b, (distance - marks[low]) / (marks[high] - marks[low] || 1));
    // S-turns across the fall line.
    const across = Math.sin(distance / person.turn + person.phase) * person.swing;
    const flat = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    out.x += (-(b.z - a.z) / flat) * across;
    out.z += ((b.x - a.x) / flat) * across;
    return out;
  };
  const here = new THREE.Vector3();
  const ahead = new THREE.Vector3();

  // seconds: the clock. scale: how much to enlarge them so they show from afar.
  return (seconds, scale) => {
    people.forEach((person, i) => {
      const distance = (person.start + person.speed * seconds) % person.path.length;
      spot(person.path, distance, person, here);
      spot(person.path, Math.min(person.path.length, distance + 3), person, ahead);
      // The runs are drawn a little above the snow; skiers stand on it.
      dummy.position.set(here.x, here.y - 2.2, here.z);
      dummy.rotation.set(0, Math.atan2(ahead.x - here.x, ahead.z - here.z), -Math.cos(distance / person.turn + person.phase) * 0.3);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      for (const mesh of meshes) mesh.setMatrixAt(i, dummy.matrix);
    });
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
  };
}
