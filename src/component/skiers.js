import * as THREE from "three";
import { bake, OUTFITS } from "./brickSkiers";

// Little skiers carving down the open runs. Each outfit is one instanced mesh,
// so a crowd costs about ten draws.
const MOST = 260;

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

  // The outfits take turns through the crowd.
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const bubble = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false });
  const meshes = OUTFITS.map(([, build], outfit) => {
    const { solid, clear } = bake(build);
    const share = Math.ceil((count - outfit) / OUTFITS.length);
    return [[solid, material], [clear, bubble]].filter(([geometry]) => geometry && share > 0).map(([geometry, look]) => {
      const mesh = new THREE.InstancedMesh(geometry, look, share);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    });
  });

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
      // The block figures stand a little taller than a skier should.
      // They come and go smoothly at the two ends of a run.
      const ends = Math.min(1, distance / 14, (person.path.length - distance) / 14);
      dummy.scale.setScalar(scale * 0.9 * Math.max(0.01, ends));
      dummy.updateMatrix();
      for (const mesh of meshes[i % OUTFITS.length]) mesh.setMatrixAt(Math.floor(i / OUTFITS.length), dummy.matrix);
    });
    for (const mesh of meshes.flat()) mesh.instanceMatrix.needsUpdate = true;
  };
}
