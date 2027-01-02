import * as THREE from "three";
import { bake } from "./brickSkiers";
import { leafAt } from "./skiLift";
import { reachOf } from "./skiPosts";

// Toy-block skiers using the running lifts: they queue at the bottom, board the
// car as it comes in, ride up (chairs with skis on, or inside a gondola cabin)
// and glide off at the top. One instanced mesh per outfit and pose.
export const OUTFITS = [["#d92b2b", "#1f4fc4", "#f4f6f9"], ["#1f6fd1", "#232a36", "#14161c"], ["#19975c", "#4a3b5c", "#e23b3f"],
  ["#f2a81d", "#232a36", "#f4f6f9"], ["#e5127d", "#f4f6f9", "#7a4a24"]];
const ROW = 4.2; // metres between the rows of a queue
const HIPS = 1.55; // a standing figure's hips above its feet
export const LONGEST = 1.8; // how much a queue is enlarged, seen from far off
const LEAVING = 7; // seconds someone is followed after getting off
const smooth = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

// Sitting (origin on the seat) or standing (origin at the feet), facing +z.
export const figure = ([shirt, legs, hat], sitting, skis, poles = true) => () => {
  const group = new THREE.Group();
  const add = (geometry, color, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }));
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const hips = sitting ? 0 : HIPS;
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
  if (poles && skis && !sitting) for (const x of [-1.35, 1.35]) add(box(0.12, 2.5, 0.12), "#3a414d", x, 1.25, 0.65).rotation.x = -0.12;
  return group;
};

// Where people are in one car: [x, y, z, turn] from the point on the cable.
const places = (kind) => {
  if (kind === "gondola") return [[-0.85, -6.75, -0.95, 0], [0.85, -6.75, -0.95, 0], [-0.85, -6.75, 0.95, Math.PI], [0.85, -6.75, 0.95, Math.PI]];
  const across = kind === "pair" ? [-0.82, 0.82] : [-2.25, -0.75, 0.75, 2.25];
  return across.map((x) => [x, -5.9, -0.15, 0]);
};
const SIZE = { pair: 0.66, four: 0.6, quad: 0.6, gondola: 0.62 }; // so that neighbours do not touch

// Skis (a pair) or a board, stood on end: what hangs outside a cabin.
const gear = (color, board) => () => {
  const group = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({ color });
  for (const z of board ? [0] : [-0.16, 0.16]) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, board ? 2.7 : 3.2, board ? 0.65 : 0.2), material);
    mesh.position.set(0, board ? 1.35 : 1.6, z);
    group.add(mesh);
  }
  return group;
};

// The same person in the same seat on the same trip, every time it is asked.
const chance = (...parts) => {
  const x = Math.sin(parts.reduce((sum, part, i) => sum + (part + 1.7) * [12.9898, 78.233, 37.719, 4.581][i], 0)) * 43758.5453;
  return x - Math.floor(x);
};

// lifts: the running ones, { kind, tick, ride } as buildLift gives them.
// busy: 0 to 1. ground(x, z): the height of the snow, in scene units. Returns
// move(seconds, enlarge), which takes the lifts and everyone on them to a
// moment, and the queues, for skiers to join.
export function addRiders(scene, lifts, { busy, ground, blocked, clear }) {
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
  if (carried.some(({ kind }) => kind === "gondola")) {
    OUTFITS.forEach(([color], i) => {
      for (const board of [true, false]) {
        const mesh = new THREE.InstancedMesh(bake(gear(color, board)).solid, material, Math.ceil(room / 3) + 8);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.count = 0;
        scene.add(mesh);
        meshes.set(`gear${i}${board}`, mesh);
      }
    });
  }
  const dummy = new THREE.Object3D();
  const racked = new THREE.Matrix4();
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

  // Which way each queue lines up: out to the side of the loading spot and a
  // little back down the hill, swung elsewhere if something stands there. The
  // cars come round the bullwheel behind, so nobody waits there.
  const lanes = carried.map(({ ride: { bottom } }) => {
    const { at, way, out } = bottom;
    return [0.6, 1, 0.2, 1.35, -0.3].map((swing) => {
      const lean = [out.x * Math.cos(swing) - way.x * Math.sin(swing), out.y * Math.cos(swing) - way.y * Math.sin(swing)];
      const hits = Array.from({ length: 32 }, (_, i) => (blocked(at.x + lean[0] * (5 + i * 1.6), at.y + lean[1] * (5 + i * 1.6)) ? 1 : 0))
        .reduce((sum, hit) => sum + hit, 0);
      return { lean, hits };
    }).reduce((best, next) => (next.hits < best.hits ? next : best)).lean;
  });

  // x to the side and z ahead of someone facing a given way at a point.
  const spot = ([px, pz], x, z, facing) => [px + Math.cos(facing) * x + Math.sin(facing) * z, pz - Math.sin(facing) * x + Math.cos(facing) * z];
  const mix = (a, b, t) => a + (b - a) * t;
  // Turning the shorter way round.
  const swivel = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
  const seated = new THREE.Vector3();
  const shifted = { x: 0, z: 0 };
  // [x, z] of someone on their feet, moved off any post; by: how fully.
  const around = (x, z, size, by = 1) => {
    shifted.x = x;
    shifted.z = z;
    clear(shifted, reachOf(size));
    return [mix(x, shifted.x, by), mix(z, shifted.z, by)];
  };
  const rowsOf = (starts) => Math.min(starts.length, Math.round(2 + busy * 9));
  const gateOf = (kind) => (kind === "pair" || kind === "gondola" ? 5 : 6.5);
  const queues = carried.map(({ kind, ride: { bottom, starts } }, n) => {
    const lean = lanes[n];
    // Square to the queue, on its downhill side: the way round to its back.
    const turn = lean[1] * bottom.way.x - lean[0] * bottom.way.y > 0 ? -1 : 1;
    // Where nobody skis: the loading spot and the whole queue with room about it.
    const seats = places(kind);
    const wide = Math.max(...seats.map(([x]) => Math.abs(x))) * 1.6 * LONGEST;
    const end = gateOf(kind) + rowsOf(starts) * ROW * LONGEST;
    return {
      zone: {
        ax: bottom.at.x,
        az: bottom.at.y,
        bx: bottom.at.x + lean[0] * end,
        bz: bottom.at.y + lean[1] * end,
        // (A gondola's passengers also wait to one side of the line.)
        r: Math.max(wide, kind === "gondola" ? 5 : 0) + 6,
      },
      side: [lean[1] * turn, -lean[0] * turn],
      at: bottom.at,
      lean,
      // Where the last row stands, on a queue enlarged so many times.
      tail: (enlarge) => {
        const back = gateOf(kind) + (rowsOf(starts) - 0.5) * ROW * enlarge;
        return new THREE.Vector2(bottom.at.x + lean[0] * back, bottom.at.y + lean[1] * back);
      },
    };
  });

  const move = (seconds, enlarge = 1) => {
    used.clear();
    lifts.forEach(({ kind, tick, ride }) => {
      if (!ride) { tick(seconds); return; }
      const { starts, speed, length, load, unload, dwell, bottom, top } = ride;
      const seats = places(kind);
      const size = SIZE[kind] ?? 0.72;
      const gondola = kind === "gondola";
      const skis = !gondola;
      const n = carried.findIndex((lift) => lift.ride === ride);
      const up = Math.atan2(bottom.way.x, bottom.way.y);
      const topUp = Math.atan2(top.way.x, top.way.y);
      const outSide = (station) => {
        const [x, z] = [station.way.y, -station.way.x];
        return Math.sign(station.out.x * x + station.out.y * z) || 1;
      };
      const lean = lanes[n];
      // Facing from the queue toward the loading spot.
      const toSpot = Math.atan2(-lean[0], -lean[1]);
      const gate = gateOf(kind);
      const travelled = starts.map((start) => start + speed * seconds);
      const step = length / starts.length;
      const rows = rowsOf(starts);
      // Seconds into a gondola's stop by which everyone is in, or out.
      const through = dwell * 0.75;
      const last = unload + through * speed;
      // Where one of a group stands, waiting for the car to come.
      const ready = (station, facing, x, z) => {
        // Gondola passengers stand beside the line, clear of the cabin.
        const aside = gondola ? outSide(station) * 4 : 0;
        return spot([station.at.x, station.at.y], x + aside, z, facing);
      };

      tick(seconds, (car, at, door, doorSide) => {
        const trip = Math.floor(travelled[car] / length);
        const far = travelled[car] % length;

        // Aboard: from the loading spot to the top station.
        if (gondola && far >= load && far < last) {
          // In through the open doors at the bottom, out through them at the top.
          const atTop = far >= unload;
          const station = atTop ? top : bottom;
          const facing = atTop ? topUp : up;
          const since = (far - (atTop ? unload : load)) / speed;
          const toDoor = facing - outSide(station) * (Math.PI / 2);
          for (const person of aboard(n, car, trip, seats)) {
            const [x, y, z, turn] = seats[person.seat];
            const walked = smooth((since - 0.5 - person.a * 0.5) / (through - 1.1));
            const inside = atTop ? (far < unload ? 1 : 1 - walked) : (since < through ? walked : 1);
            const sitting = inside > 0.97;
            const hips = HIPS * size * person.size;
            seated.set(x, y, z).applyMatrix4(at);
            const [gx, gz] = ready(station, facing, x, z);
            const walking = atTop ? toDoor + Math.PI : toDoor;
            put(`${person.outfit}${sitting}${skis}`, local(mix(gx, seated.x, inside), mix(ground(gx, gz) + hips, seated.y, inside) - (sitting ? 0 : hips),
              mix(gz, seated.z, inside), sitting ? facing + turn : walking, size * person.size));
            // Aboard, their skis or board stand in the pocket on a door; not everyone's.
            if (sitting && person.b < 0.65) {
              const leaf = leafAt(door);
              const end = person.seat % 2 ? 1 : -1;
              const beside = person.seat < 2 ? -0.22 : 0.22;
              racked.multiplyMatrices(at, local((leaf.x + 0.32) * doorSide, -7.75, end * leaf.z + beside, 0, 1));
              put(`gear${person.outfit}${person.c > 0.7}`, racked);
            }
          }
        } else if (!gondola && far >= load && far < unload) {
          for (const person of aboard(n, car, trip, seats)) {
            const [x, y, z, turn] = seats[person.seat];
            // They sit down on to the chair as it reaches them, ride wherever
            // it goes, and stand up off it at the top.
            const sat = smooth((far - load) / (speed * 0.45)) * smooth((unload - far) / (speed * 0.45));
            const sitting = sat > 0.25;
            // A standing figure is measured from its feet and a sitting one
            // from its hips: blend the hips, so changing pose does not jump.
            const hips = HIPS * size * person.size;
            seated.set(x, y, z).applyMatrix4(at);
            const facing = far > (load + unload) / 2 ? topUp : up;
            put(`${person.outfit}${sitting}${skis}`, local(seated.x, mix(ground(seated.x, seated.z) + hips, seated.y, sat) - (sitting ? 0 : hips),
              seated.z, facing + turn * sat, size * person.size));
          }
        }

        // Waiting for this car: in the queue, then moving in to the spot once
        // the car ahead has gone by.
        const ahead = far < load ? load - far : length - far + load;
        const next = far < load ? trip : trip + 1;
        const wait = ahead / step;
        if (wait < rows + 1) {
          const come = smooth(rows + 1 - wait);
          for (const person of aboard(n, car, next, seats)) {
            const { a, b, c } = person;
            const [x, , z] = seats[person.seat];
            const rest = Math.max(0, wait - 1);
            const row = Math.floor(rest);
            const back = (row + smooth((rest - row - a * 0.2) / 0.55)) * ROW;
            const loose = Math.min(1, back / ROW);
            const [qx, qz] = spot([bottom.at.x, bottom.at.y], (x * (1 + 0.6 * loose) + (b - 0.5) * 0.4 * loose) * enlarge,
              -(gate + back * enlarge) + (c - 0.5) * 1.6 * loose, toSpot);
            const facing = toSpot + ((c - 0.5) * 0.9 + Math.sin(seconds * (0.5 + a) + b * 9) * 0.18) * loose;
            // 0 in the queue, 1 on the spot, there before the car is.
            // A cabin's passengers wait until the last lot are aboard.
            const moved = smooth(((gondola ? 0.5 : 0.85) - wait - a * 0.08) / (gondola ? 0.42 : 0.55));
            const [rx, rz] = ready(bottom, up, x, z);
            // At the loading spot they stand where the car will take them.
            const [px, pz] = around(mix(qx, rx, moved), mix(qz, rz, moved), size * mix(enlarge, 1, moved), 1 - moved);
            put(`${person.outfit}false${skis}`, local(px, ground(px, pz), pz, swivel(facing, gondola ? up - outSide(bottom) * (Math.PI / 2) : up, smooth((moved - 0.5) * 2)), size * person.size * come * mix(enlarge, 1, moved)));
          }
        }

        // Off at the top: pushing ahead and out from under the line, each their
        // own way, dwindling into the distance.
        const since = (far - unload) / speed - (gondola ? through : 0);
        if (since >= 0 && since <= LEAVING) {
          for (const person of aboard(n, car, trip, seats)) {
            const { a, b, c } = person;
            const [x, , z] = seats[person.seat];
            const t = Math.max(0, since - b * 0.3);
            const side = outSide(top);
            const gone = t * t * (0.25 + c * 0.15) + t * 1.5;
            const turned = side * (0.7 + a * 0.7) * smooth(t / 1.6);
            const start = ready(top, topUp, x, gondola ? z : 0);
            const [px, pz] = spot(start, side * smooth(t / 2) * 3, gone * Math.cos(turned * 0.6), topUp);
            const [nx, nz] = spot([px, pz], Math.sin(turned) * gone * 0.7, 0, topUp);
            const [ox, oz] = around(nx, nz, size * person.size, smooth(t * 2));
            const shrink = Math.min(1, (LEAVING - since) / 1.5);
            // Aboard until this moment; drawn walking from here on.
            put(`${person.outfit}false${skis}`, local(ox, ground(ox, oz), oz, topUp + turned, size * person.size * shrink));
          }
        }
      });
    });
    for (const [look, mesh] of meshes) {
      mesh.count = used.get(look) ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  // Those on their feet, who must not stand in one another.
  const feet = [...meshes].filter(([look]) => /^\dfalse/.test(look)).map(([, mesh]) => [mesh]);
  return { move, queues, feet };
}
