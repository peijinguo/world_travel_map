import * as THREE from "three";
import { bake } from "./brickSkiers";

// Toy-block skiers using the running lifts: they queue at the bottom, board the
// car as it comes in, ride up (chairs with skis on, or inside a gondola cabin)
// and glide off at the top. One instanced mesh per outfit and pose.
const OUTFITS = [["#d92b2b", "#1f4fc4", "#f4f6f9"], ["#1f6fd1", "#232a36", "#14161c"], ["#19975c", "#4a3b5c", "#e23b3f"],
  ["#f2a81d", "#232a36", "#f4f6f9"], ["#e5127d", "#f4f6f9", "#7a4a24"]];
const ROW = 4.2; // metres between the rows of a queue
const LEAVING = 5; // seconds someone is followed after getting off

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
export function addRiders(scene, lifts, { busy, ground }) {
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
  const matrix = new THREE.Matrix4();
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
  // Who is in car i on its trip up: [seat, outfit] for each taken seat.
  const aboard = (lift, car, trip, seats) => seats.flatMap((_, seat) =>
    chance(lift, car, trip, seat) < share ? [[seat, Math.floor(chance(seat, lift, car, trip) * OUTFITS.length)]] : []);

  return (seconds) => {
    used.clear();
    lifts.forEach(({ kind, tick, ride }, n) => {
      if (!ride) { tick(seconds); return; }
      const { starts, speed, total, bottom, top, way } = ride;
      const seats = places(kind);
      const size = SIZE[kind] ?? 0.72;
      const skis = kind !== "gondola";
      const heading = Math.atan2(way.x, way.y);
      // x across the lift and z along it, turned to face up the hill.
      const spot = (from, x, along) => [from.x + Math.cos(heading) * x + way.x * along, from.y - Math.sin(heading) * x + way.y * along];
      const travelled = starts.map((start) => start + speed * seconds);

      tick(seconds, (car, at) => {
        const trip = Math.floor(travelled[car] / total);
        for (const [seat, outfit] of aboard(n, car, trip, seats)) {
          const [x, y, z, turn] = seats[seat];
          put(`${outfit}true${skis}`, matrix.multiplyMatrices(at, local(x, y, z, turn, size)));
        }
      });

      // The queue: whoever takes the next cars, shuffling up as they come in.
      const coming = travelled.map((far, car) => ({ car, trip: Math.floor(far / total), wait: total - (far % total) }))
        .sort((a, b) => a.wait - b.wait);
      const step = total / starts.length;
      const rows = Math.min(coming.length, Math.round(2 + busy * 9));
      for (let row = 0; row < rows; row += 1) {
        const { car, trip, wait } = coming[row];
        // One row per car still to come, so the line moves at the lift's pace.
        const back = (wait / step) * ROW;
        for (const [seat, outfit] of aboard(n, car, trip + 1, seats)) {
          const [x, , z] = seats[seat];
          const [px, pz] = spot(bottom, x, z - back);
          put(`${outfit}false${skis}`, local(px, ground(px, pz), pz, heading, size));
        }
      }

      // Getting off: away from the top station, off to the side.
      travelled.forEach((far, car) => {
        const since = (far % total) / speed;
        if (since > LEAVING) return;
        const trip = Math.floor(far / total) - 1;
        for (const [seat, outfit] of aboard(n, car, trip, seats)) {
          const [x] = seats[seat];
          const [px, pz] = spot(top, x + since * since * 0.9, since * 5);
          const shrink = Math.min(1, (LEAVING - since) / 1.2);
          put(`${outfit}false${skis}`, local(px, ground(px, pz), pz, heading + since * 0.25, size * shrink));
        }
      });
    });
    for (const [look, mesh] of meshes) {
      mesh.count = used.get(look) ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
