// Nobody goes through a post. posts: [x, z, radius], in scene units. Returns
// move(point, reach, way): shifts a point { x, z } until someone reaching that
// far from it is clear of every post. Going along way (a unit [x, z]) they
// swerve past to the side; standing, they are just set apart.
export const clearOf = (posts) => (point, reach, way) => {
  for (const [x, z, radius] of posts) {
    const least = radius + reach;
    const dx = point.x - x;
    const dz = point.z - z;
    const away = Math.hypot(dx, dz);
    if (away >= least) continue;
    if (way) {
      const along = dx * way[0] + dz * way[1];
      const across = dz * way[0] - dx * way[1];
      const wide = Math.sqrt(least * least - along * along) * (across < 0 ? -1 : 1);
      point.x = x + way[0] * along - way[1] * wide;
      point.z = z + way[1] * along + way[0] * wide;
    } else {
      point.x = x + (away ? dx / away : 1) * least;
      point.z = z + (away ? dz / away : 0) * least;
    }
  }
  return point;
};

// Nobody stands in anybody else. groups: { feet, give, widest }, where feet is
// [[mesh, …twins]] of upright figures placed by instance matrices (twins share
// theirs), give is how readily that group steps aside, and widest caps the room
// one of them takes however large they are drawn.
export const spaceOut = (groups, clear) => {
  const everyone = [];
  for (const { feet, give, widest } of groups) {
    for (const meshes of feet) {
      const array = meshes[0].instanceMatrix.array;
      const count = Math.min(meshes[0].count, meshes[0].instanceMatrix.count);
      for (let i = 0; i < count; i += 1) {
        const o = i * 16;
        const size = Math.hypot(array[o], array[o + 1], array[o + 2]);
        if (size < 0.2) continue;
        everyone.push({ meshes, o, x: array[o + 12], z: array[o + 14], r: Math.min(widest, size * 1.15), give });
      }
    }
  }
  const CELL = 8;
  for (let pass = 0; pass < 4; pass += 1) {
    const cells = new Map();
    for (const one of everyone) {
      const cx = Math.floor(one.x / CELL);
      const cz = Math.floor(one.z / CELL);
      for (let i = -1; i <= 1; i += 1) {
        for (let j = -1; j <= 1; j += 1) {
          for (const other of cells.get((cx + i) * 10000 + cz + j) ?? []) {
            const dx = one.x - other.x;
            const dz = one.z - other.z;
            const least = one.r + other.r;
            const away = Math.hypot(dx, dz);
            if (away >= least) continue;
            const push = (least - away) / (one.give + other.give);
            const ux = away ? dx / away : 1;
            const uz = away ? dz / away : 0;
            one.x += ux * push * one.give;
            one.z += uz * push * one.give;
            other.x -= ux * push * other.give;
            other.z -= uz * push * other.give;
          }
        }
      }
      const key = cx * 10000 + cz;
      if (cells.has(key)) cells.get(key).push(one);
      else cells.set(key, [one]);
    }
    for (const one of everyone) if (one.give === 1) clear(one, one.r);
  }
  for (const { meshes, o, x, z } of everyone) {
    for (const mesh of meshes) {
      mesh.instanceMatrix.array[o + 12] = x;
      mesh.instanceMatrix.array[o + 14] = z;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
};
