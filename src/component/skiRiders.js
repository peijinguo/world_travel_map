import * as THREE from "three";
import { bake } from "./brickSkiers";

// Toy-block skiers using the running lifts: they queue at the bottom, board the
// car as it comes in, ride up (chairs with skis on, or inside a gondola cabin)
// and glide off at the top. One instanced mesh per outfit and pose.
const OUTFITS = [["#d92b2b", "#1f4fc4", "#f4f6f9"], ["#1f6fd1", "#232a36", "#14161c"], ["#19975c", "#4a3b5c", "#e23b3f"],
  ["#f2a81d", "#232a36", "#f4f6f9"], ["#e5127d", "#f4f6f9", "#7a4a24"]];
const ROW = 4.2; // metres between the rows of a queue
const LEAVING = 7; // seconds someone is followed after getting off
const STEP_ON = 1.4; // seconds to settle onto a seat, or to stand up from it
const smooth = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

// Sitting (origin on the seat) or standing (origin at the feet), facing +z.
const figure = ([shirt, legs, hat], sitting, skis) => () => {
  const group = new THREE.Group();
  const add = (geometry, color, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }));
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const hips = sitting ? 0 : 1.55;
  for (const x of [-0.45, 0.45]) {
    if (sitting) {
      add(box(0.75, 0.55, 1.5), legs, x, 0.28, 0.5);
      add(box(0.75, 1.3, 0.6), legs, x, -0.35, 1.3);
    } else add(box(0.75, 1.35, 0.85), legs, x, 0.88, 0);
    if (skis) add(box(0.34, 0.16, 3.8), "#14161c", x, sitting ? -1.1 : 0.12, sitting ? 1.8 : 0.2);
  }
  add(new THREE.CylinderGeometry(0.95, 1.2, 1.55, 4).rotateY(Math.PI / 4).scale(1, 1, 0.6), shirt, 0, hips + 1.05);
  for (const x of [-1, 1]) add(box(0.42, 1.3, 0.5), shirt, x * 1.02, hips + 1.05, 0.25).rotation.x = -0.5;
  add(new THREE.CylinderGeometry(0.68, 0.68, 0.95, 10), "#ffcf1f", 0, hips + 2.3);
  for (const x of [-0.24, 0.24]) add(box(0.16, 0.16, 0.08), "#14161c", x, hips + 2.4, 0.68);
  add(new THREE.SphereGeometry(0.76, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), hat, 0, hips + 2.6);
  // Poles, planted while standing.
  if (skis && !sitting) for (const x of [-1.35, 1.35]) add(box(0.12, 2.5, 0.12), "#3a414d", x, 1.25, 0.65).rotation.x = -0.12;
  return group;
};

// Where people are in one car: [x, y, z, turn] from the point on the cable.
const places = (kind) => {
  if (kind === "gondola") return [[-0.85, -6.75, -0.95, 0], [0.85, -6.75, -0.95, 0], [-0.85, -6.75, 0.95, Math.PI], [0.85, -6.75, 0.95, Math.PI]];
  const across = kind === "pair" ? [-0.82, 0.82] : [-2.25, -0.75, 0.75, 2.25];
  return across.map((x) => [x, -5.9, -0.15, 0]);
};
const SIZE = { pair: 0.85, four: 0.72, quad: 0.72, gondola: 0.7 };

// The same person in the same seat on the same trip, every time it is asked.
const chance = (...parts) => {
  const x = Math.sin(parts.reduce((sum, part, i) => sum + (part + 1.7) * [12.9898, 78.233, 37.719, 4.581][i], 0)) * 43758.5453;
  return x - Math.floor(x);
};

// lifts: the running ones, { kind, tick, ride } as buildLift gives them.
// busy: 0 to 1. ground(x, z): the height of the snow, in scene units. Returns a function that
// moves the lifts and everyone on them to a moment.
export function addRiders(scene, lifts, { busy, ground, blocked }) {
  const share = 0.2 + busy * 0.65;
  const carried = lifts.filter((lift) => lift.ride);
  const room = carried.reduce((sum, { kind, ride }) => sum + ride.starts.length * places(kind).length * 2, 0);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const meshes = new Map();
  const used = new Map();
  if (room) {
    OUTFITS.forEach((outfit, i) => {
      for (const sitting of [true, false]) {
        for (const skis of [true, false]) {
          const mesh = new THREE.InstancedMesh(bake(figure(outfit, sitting, skis)).solid, material, Math.ceil(room / 3) + 8);
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.frustumCulled = false;
          mesh.count = 0;
          scene.add(mesh);
          meshes.set(`${i}${sitting}${skis}`, mesh);
        }
      }
    });
  }
  const dummy = new THREE.Object3D();
  const put = (look, world) => {
    const mesh = meshes.get(look);
    const slot = used.get(look) ?? 0;
    if (slot >= mesh.instanceMatrix.count) return;
    mesh.setMatrixAt(slot, world);
    used.set(look, slot + 1);
  };
  const local = (x, y, z, turn, scale) => {
    dummy.position.set(x, y, z);
    dummy.rotation.y = turn;
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    return dummy.matrix;
  };
  // Who is in car i on its trip up, seat by seat. Each has their own outfit,
  // height (a few are children), stance and habits.
  const aboard = (lift, car, trip, seats) => seats.flatMap((_, seat) => {
    if (chance(lift, car, trip, seat) >= share) return [];
    const own = (salt) => chance(seat + salt * 7, lift, car, trip);
    const child = own(1) < 0.14;
    return [{ seat, outfit: Math.floor(own(0) * OUTFITS.length), size: (child ? 0.74 : 0.93 + own(2) * 0.14), a: own(3), b: own(4), c: own(5) }];
  });
  const seated = new THREE.Vector3();
  const stood = new THREE.Vector3();

  // Which way each queue stretches from the boarding point: straight back down
  // the hill where that is clear, otherwise swung round whatever is there.
  const lanes = carried.map(({ ride: { bottom, way } }) => {
    const heading = Math.atan2(way.x, way.y);
    const inTheWay = (turn) => Array.from({ length: 32 }, (_, i) => {
      const far = 2 + i * 1.6;
      return blocked(bottom.x - Math.sin(heading + turn) * far, bottom.y - Math.cos(heading + turn) * far) ? 1 : 0;
    }).reduce((sum, hit) => sum + hit, 0);
    return [0, 0.6, -0.6, 1.2, -1.2, 1.7, -1.7].map((turn) => [turn, inTheWay(turn)])
      .reduce((best, next) => (next[1] < best[1] ? next : best))[0];
  });

  return (seconds) => {
    used.clear();
    lifts.forEach(({ kind, tick, ride }, n) => {
      if (!ride) { tick(seconds); return; }
      const { starts, speed, total, bottom, top, way } = ride;
      const seats = places(kind);
      const size = SIZE[kind] ?? 0.72;
      const skis = kind !== "gondola";
      const heading = Math.atan2(way.x, way.y);
      const lane = heading + lanes[carried.indexOf(lifts[n])];
      // x across and z along a way of facing, from a point on the ground.
      const spot = (from, x, along, facing = heading) => [from.x + Math.cos(facing) * x + Math.sin(facing) * along,
        from.y - Math.sin(facing) * x + Math.cos(facing) * along];
      const travelled = starts.map((start) => start + speed * seconds);
      const stepOn = STEP_ON * speed;

      tick(seconds, (car, at) => {
        const trip = Math.floor(travelled[car] / total);
        const far = travelled[car] % total;
        for (const person of aboard(n, car, trip, seats)) {
          const [x, y, z, turn] = seats[person.seat];
          // 0 on the snow, 1 in the seat: eased on at the bottom, off at the top.
          const settled = smooth(Math.min(far, total - far) / stepOn);
          seated.set(x, y, z).applyMatrix4(at);
          const end = far < total / 2 ? bottom : top;
          const [gx, gz] = far < total / 2 ? spot(end, x, z, lane) : spot(end, x, -z);
          stood.set(gx, ground(gx, gz), gz).lerp(seated, settled);
          // From the way the queue faced round to the way the car does.
          const from = far < total / 2 ? lane : heading;
          const yaw = from + (heading + turn - from) * settled;
          put(`${person.outfit}${settled > 0.5}${skis}`, local(stood.x, stood.y, stood.z, yaw, size * person.size));
        }
      });

      // The queue: whoever takes the next cars. It stands a while, then steps
      // forward, each in their own time, facing not quite the same way.
      const step = total / starts.length;
      const rows = Math.min(starts.length, Math.round(2 + busy * 9));
      travelled.forEach((far, car) => {
        const trip = Math.floor(far / total);
        const wait = (total - (far % total)) / step;
        const ahead = Math.floor(wait);
        if (ahead >= rows) return;
        for (const person of aboard(n, car, trip + 1, seats)) {
          const { a, b, c } = person;
          const [x, , z] = seats[person.seat];
          // How much of this row's wait is left before shuffling up one.
          const rest = wait - ahead;
          const back = (ahead + smooth((rest - a * 0.2) / 0.55)) * ROW;
          // The front row steps straight onto its marks; further back, people drift.
          const loose = Math.min(1, back / ROW);
          const [px, pz] = spot(bottom, x + (b - 0.5) * 0.7 * loose, z - back + (c - 0.5) * 1.6 * loose, lane);
          const sway = Math.sin(seconds * (0.5 + a) + b * 9);
          put(`${person.outfit}false${skis}`, local(px, ground(px, pz), pz, lane + ((c - 0.5) * 0.9 + sway * 0.18) * loose, size * person.size));
        }
      });

      // Getting off: a slow push away from the station, gathering speed, each
      // peeling off their own way and dwindling into the distance.
      travelled.forEach((far, car) => {
        const since = (far % total) / speed;
        if (since > LEAVING) return;
        const trip = Math.floor(far / total) - 1;
        for (const person of aboard(n, car, trip, seats)) {
          const { a, b, c } = person;
          const [x, , z] = seats[person.seat];
          const t = Math.max(0, since - b * 0.7);
          const side = x === 0 ? 1 : Math.sign(x);
          const bend = side * (0.25 + a * 0.9);
          const gone = t * t * (0.35 + c * 0.2) + t * 0.8;
          // A gentle curve from straight ahead toward their side.
          const turned = bend * smooth(t / 4);
          const [px, pz] = spot(top, x + Math.sin(turned * 0.7) * gone, -z + Math.cos(turned * 0.7) * gone);
          const shrink = Math.min(1, (LEAVING - since) / 1.5);
          put(`${person.outfit}false${skis}`, local(px, ground(px, pz), pz, heading + turned, size * person.size * shrink));
        }
      });
    });
    for (const [look, mesh] of meshes) {
      mesh.count = used.get(look) ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
