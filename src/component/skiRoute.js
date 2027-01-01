// Skiers go round where people queue and board. A zone is everything within r
// of the line from a loading spot (ax, az) to behind the last of its queue
// (bx, bz). Points are { x, y, z }.
const STEP = 3; // metres between the points of a route

const frame = ({ ax, az, bx, bz }) => {
  const length = Math.hypot(bx - ax, bz - az);
  return { length, ux: (bx - ax) / length, uz: (bz - az) / length };
};
// How far outside a zone a point is; negative inside it.
export const outside = (zone, x, z) => {
  const { length, ux, uz } = frame(zone);
  const along = Math.max(0, Math.min(length, (x - zone.ax) * ux + (z - zone.az) * uz));
  return Math.hypot(x - zone.ax - ux * along, z - zone.az - uz * along) - zone.r;
};

// The edge of a zone, measured round from beside its loading spot.
const edge = (zone) => {
  const { length, ux, uz } = frame(zone);
  const { ax, az, r } = zone;
  const round = 2 * length + 2 * Math.PI * r;
  const at = (s) => {
    const t = ((s % round) + round) % round;
    let u;
    let v;
    if (t < length) [u, v] = [t, -r];
    else if (t < length + Math.PI * r) {
      const turn = (t - length) / r - Math.PI / 2;
      [u, v] = [length + r * Math.cos(turn), r * Math.sin(turn)];
    } else if (t < 2 * length + Math.PI * r) [u, v] = [2 * length + Math.PI * r - t, r];
    else {
      const turn = (t - 2 * length - Math.PI * r) / r;
      [u, v] = [-r * Math.sin(turn), r * Math.cos(turn)];
    }
    return [ax + ux * u - uz * v, az + uz * u + ux * v];
  };
  // The place on the edge nearest a point.
  const of = ({ x, z }) => {
    const u = (x - ax) * ux + (z - az) * uz;
    const v = (z - az) * ux - (x - ax) * uz;
    if (u > length) return length + r * (Math.atan2(v, u - length) + Math.PI / 2);
    if (u < 0) return 2 * length + Math.PI * r + r * Math.atan2(-u, v);
    return v < 0 ? u : length + Math.PI * r + (length - u);
  };
  return { at, of, round };
};

// line with everything inside the zone replaced by the shorter way round it.
// A line ending inside stops at the edge; one starting inside begins outside.
const round = (line, zone, height) => {
  const { at, of, round: whole } = edge(zone);
  const into = (s) => {
    const [x, z] = at(s);
    return { x, y: height(x, z), z };
  };
  const out = [];
  for (let i = 0; i < line.length; i += 1) {
    if (outside(zone, line[i].x, line[i].z) >= -0.05) {
      out.push(line[i]);
      continue;
    }
    let j = i;
    while (j < line.length && outside(zone, line[j].x, line[j].z) < -0.05) j += 1;
    if (out.length) {
      const from = of(out.at(-1));
      let by = j < line.length ? ((of(line[j]) - from) % whole + whole) % whole : 0;
      if (by > whole / 2) by -= whole;
      const steps = Math.ceil(Math.abs(by) / STEP);
      for (let k = 0; k <= steps; k += 1) out.push(into(from + (by * k) / (steps || 1)));
    }
    i = j - 1;
  }
  return out;
};

// points: a line down the hill. height(x, z): the y of a point added to it.
export const route = (points, zones, height) => {
  let line = points.flatMap((point, i) => {
    const next = points[i + 1];
    if (!next) return [point];
    const steps = Math.max(1, Math.ceil(Math.hypot(next.x - point.x, next.z - point.z) / STEP));
    return Array.from({ length: steps }, (_, k) => {
      const t = k / steps;
      return { x: point.x + (next.x - point.x) * t, y: point.y + (next.y - point.y) * t, z: point.z + (next.z - point.z) * t };
    });
  });
  // Several times over: going round one queue can lead into its neighbour.
  for (let pass = 0; pass < 4; pass += 1) for (const zone of zones) line = round(line, zone, height);
  return line;
};
