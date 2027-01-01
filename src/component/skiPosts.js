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
