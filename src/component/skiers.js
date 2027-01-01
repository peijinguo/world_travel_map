import * as THREE from "three";
import { bake, OUTFITS } from "./brickSkiers";
import { reachOf } from "./skiPosts";
import { outside, route } from "./skiRoute";

// Little skiers carving down the open runs. Each outfit is one instanced mesh,
// so a crowd costs about ten draws.
const MOST = 260;
const NEAR = 90; // metres from a run's foot to a lift it leads to
const BRAKE = 24; // metres in which someone pulls up behind a queue

// runs: [[Vector3, …], …] laid on the snow. busy: 0 to 1. queues: the running
// lifts' queues, as addRiders gives them. ground(x, z): the height of the snow.
// Returns a function that puts everyone where they are at a moment.
export function addSkiers(scene, runs, { busy, next, queues = [], ground, clear }) {
  const laid = runs.map((points) => {
    // Every path runs downhill.
    const down = points[0].y >= points.at(-1).y ? points : [...points].reverse();
    const marks = [0];
    for (let i = 1; i < down.length; i += 1) marks.push(marks[i - 1] + down[i].distanceTo(down[i - 1]));
    return { points: down, marks, length: marks.at(-1) };
  }).filter((path) => path.length > 30);
  // Every run goes round the queues. One ending by a running lift leads round
  // to behind its queue and joins it from there.
  const zones = queues.map((queue) => queue.zone);
  const height = (x, z) => ground(x, z) + 2.2;
  for (const path of laid) {
    const end = path.points.at(-1);
    const away = (queue) => Math.hypot(queue.at.x - end.x, queue.at.y - end.z);
    const nearest = queues.reduce((best, next) => (!best || away(next) < away(best) ? next : best), null);
    const queue = nearest && away(nearest) <= NEAR ? nearest : null;
    let points = path.points;
    let behind = null;
    if (queue) {
      const { bx, bz, r } = queue.zone;
      const [x, z] = [bx + queue.lean[0] * r, bz + queue.lean[1] * r];
      behind = { x, z };
      points = [...points, { x, y: height(x, z), z }];
    }
    path.points = route(points, zones, height);
    path.marks = [0];
    for (let i = 1; i < path.points.length; i += 1) {
      const [a, b] = [path.points[i - 1], path.points[i]];
      path.marks.push(path.marks[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
    }
    path.length = path.marks.at(-1) ?? 0;
    // How far each point of it may be swung about without entering a queue.
    path.room = path.points.map(({ x, z }) => Math.max(0, Math.min(99, ...zones.map((zone) => outside(zone, x, z)))));
    const last = path.points.at(-1);
    // Only from behind: where another queue is in the way, they stop short.
    if (queue && last && Math.hypot(last.x - behind.x, last.z - behind.z) < 4) {
      path.queue = queue;
      const tail = queue.tail(1);
      path.extra = Math.hypot(tail.x - last.x, tail.y - last.z) || 1;
    }
  }
  // (A run lying wholly inside a queue's zone is not skied at all.)
  const paths = laid.filter((path) => path.points.length > 1);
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
  // queue: how much the queues are enlarged just now.
  const spot = (path, distance, person, out, queue) => {
    const { points, marks, length } = path;
    if (distance > length) {
      // The last steps, from behind, up to the queue's last row.
      const last = points.at(-1);
      const tail = path.queue.tail(queue);
      const t = Math.min(1, (distance - length) / path.extra);
      // Not everyone stops on the same spot.
      const apart = Math.sin(person.phase * 5) * 1.6 * t;
      out.set(last.x + (tail.x - last.x) * t + path.queue.side[0] * apart, 0, last.z + (tail.y - last.z) * t + path.queue.side[1] * apart);
      out.y = ground(out.x, out.z) + 2.2;
      return out;
    }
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
    const t = (distance - marks[low]) / (marks[high] - marks[low] || 1);
    const settle = path.queue ? Math.min(1, (length - distance) / 20) : 1;
    const swing = Math.min(person.swing * settle, path.room[low] + (path.room[high] - path.room[low]) * t);
    const across = Math.sin(distance / person.turn + person.phase) * swing;
    const flat = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    out.x += (-(b.z - a.z) / flat) * across;
    out.z += ((b.x - a.x) / flat) * across;
    return out;
  };
  const here = new THREE.Vector3();
  const ahead = new THREE.Vector3();

  // seconds: the clock. scale: how much to enlarge them so they show from afar.
  // queue: how much the queues are enlarged.
  const move = (seconds, scale, queue = 1) => {
    people.forEach((person, i) => {
      const { path } = person;
      const full = path.length + (path.queue ? path.extra : 0);
      const travelled = person.start + person.speed * seconds;
      let distance;
      // How much of the figure is there: they come in smoothly at the top.
      let there;
      // The block figures stand a little taller than a skier should.
      let size = scale * 0.9;
      if (path.queue) {
        // Down, slowing to a stop behind the queue, and a moment in its last row.
        const cycle = travelled % (full + BRAKE + person.speed);
        const braking = Math.min(2 * BRAKE, Math.max(0, cycle - (full - BRAKE)));
        distance = cycle < full - BRAKE ? cycle : full - BRAKE + braking - (braking * braking) / (4 * BRAKE);
        there = Math.min(1, cycle / 14, (full + BRAKE + person.speed - cycle) / 3);
        // Down to the size of the people they are joining.
        const join = Math.min(1, Math.max(0, (full - distance) / 60));
        size = queue * 0.85 + (size - queue * 0.85) * join;
      } else {
        distance = travelled % full;
        there = Math.min(1, distance / 14, (full - distance) / 14);
      }
      spot(path, distance, person, here, queue);
      spot(path, Math.min(full, distance + 3), person, ahead, queue);
      const going = Math.hypot(ahead.x - here.x, ahead.z - here.z);
      const way = going > 0.01 ? [(ahead.x - here.x) / going, (ahead.z - here.z) / going] : undefined;
      // Wider round a post the larger they are drawn.
      const reach = reachOf(size);
      clear(here, reach, way);
      clear(ahead, reach, way);
      // The runs are drawn a little above the snow; skiers stand on it.
      dummy.position.set(here.x, here.y - 2.2, here.z);
      const carving = distance < path.length;
      // Stopped, they face the way the queue does.
      const heading = path.queue && full - distance < 0.5 ? Math.atan2(-path.queue.lean[0], -path.queue.lean[1])
        : Math.atan2(ahead.x - here.x, ahead.z - here.z);
      dummy.rotation.set(0, heading, carving ? -Math.cos(distance / person.turn + person.phase) * 0.3 : 0);
      dummy.scale.setScalar(size * Math.max(0.01, there));
      dummy.updateMatrix();
      for (const mesh of meshes[i % OUTFITS.length]) mesh.setMatrixAt(Math.floor(i / OUTFITS.length), dummy.matrix);
    });
    for (const mesh of meshes.flat()) mesh.instanceMatrix.needsUpdate = true;
  };
  // (With only a few skiers out, some outfits are worn by nobody.)
  return { move, feet: meshes.filter((twins) => twins.length) };
}
