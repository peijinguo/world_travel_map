import * as THREE from "three";
import { bake, OUTFITS } from "./brickSkiers";
import { LONGEST } from "./skiRiders";
import { reachOf } from "./skiPosts";

// Little skiers carving down the open runs. Each outfit is one instanced mesh,
// so a crowd costs about ten draws.
const MOST = 260;
const NEAR = 90; // metres from a run's foot to a lift it leads to
const BRAKE = 14; // metres in which someone pulls up behind a queue

// runs: [[Vector3, …], …] laid on the snow. busy: 0 to 1. queues: the running
// lifts' queues, as addRiders gives them. ground(x, z): the height of the snow.
// Returns a function that puts everyone where they are at a moment.
export function addSkiers(scene, runs, { busy, next, queues = [], ground, clear }) {
  const paths = runs.map((points) => {
    // Every path runs downhill.
    const down = points[0].y >= points.at(-1).y ? points : [...points].reverse();
    const marks = [0];
    for (let i = 1; i < down.length; i += 1) marks.push(marks[i - 1] + down[i].distanceTo(down[i - 1]));
    return { points: down, marks, length: marks.at(-1) };
  }).filter((path) => path.length > 30);
  // From the foot of a run, past the side of its queue and in at the back.
  function round(path, enlarge) {
    const end = path.points.at(-1);
    const { at, lean, side, tail } = path.queue;
    const back = tail(enlarge);
    const beside = (x, z, off) => [x + side[0] * off, z + side[1] * off];
    return [[end.x, end.z], beside(at.x + lean[0] * 5, at.y + lean[1] * 5, 7), beside(back.x, back.y, 6), [back.x, back.y]];
  }
  const lengthOf = (legs) => legs.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - legs[i][0], z - legs[i][1]), 0);
  const total = paths.reduce((sum, path) => sum + path.length, 0);
  if (!total) return null;
  // A run ending by a running lift carries on to the back of its queue.
  for (const path of paths) {
    const end = path.points.at(-1);
    const away = (queue) => Math.hypot(queue.at.x - end.x, queue.at.y - end.z);
    const queue = queues.reduce((best, next) => (!best || away(next) < away(best) ? next : best), null);
    if (!queue || away(queue) > NEAR) continue;
    path.queue = queue;
    // Measured for the longest the queue is drawn.
    path.extra = lengthOf(round(path, LONGEST));
  }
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
      // Off the run, on the way to the queue.
      const legs = round(path, queue);
      let gone = Math.min(1, (distance - length) / path.extra) * lengthOf(legs);
      let i = 0;
      while (i < legs.length - 2) {
        const leg = Math.hypot(legs[i + 1][0] - legs[i][0], legs[i + 1][1] - legs[i][1]);
        if (gone <= leg) break;
        gone -= leg;
        i += 1;
      }
      const [[ax, az], [bx, bz]] = [legs[i], legs[i + 1]];
      const t = Math.min(1, gone / (Math.hypot(bx - ax, bz - az) || 1));
      // Not everyone stops on the same spot.
      const apart = Math.sin(person.phase * 5) * 1.6 * (i === legs.length - 2 ? t : 0);
      out.set(ax + (bx - ax) * t + path.queue.side[0] * apart, 0, az + (bz - az) * t + path.queue.side[1] * apart);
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
    const settle = path.queue ? Math.min(1, (length - distance) / 40) : 1;
    const across = Math.sin(distance / person.turn + person.phase) * person.swing * settle;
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
  return { move, feet: meshes };
}
