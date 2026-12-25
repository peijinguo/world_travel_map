import * as THREE from "three";

// Rime-covered trees (樹冰) as in a winter beech wood: dark trunks and forks,
// white-furred twigs you can see through, low brush at the edges. Each is a
// picture painted once and stood facing the viewer, so it can be far finer
// than a solid model while costing only two triangles.
// Pictures are drawn on a 256 × 384 grid and painted at twice that, so a tree
// stays sharp when the view comes right up to it.
const DRAW_W = 256;
const DRAW_H = 384;
const SHARP = 2;
const CELL_W = DRAW_W * SHARP;
const CELL_H = DRAW_H * SHARP;
const COLUMNS = 4;
const ROWS = 3;
// Cells: bare broadleaves, then firs, then the low brush at the woods' edge.
const KINDS = { broadleaf: [0, 6], fir: [6, 2], bush: [8, 4] };

const stroke = (pen, points, width, color) => {
  pen.strokeStyle = color;
  pen.lineWidth = width;
  pen.beginPath();
  pen.moveTo(points[0], points[1]);
  pen.quadraticCurveTo(points[2], points[3], points[4], points[5]);
  pen.stroke();
};
const dot = (pen, x, y, radius, color) => {
  pen.fillStyle = color;
  pen.beginPath();
  pen.arc(x, y, radius, 0, Math.PI * 2);
  pen.fill();
};

// Wood under rime: blue-grey bark, or pale for a birch.
const DARK = ["#1d2330", "#2b3344"];
const BIRCH = ["#cfccc6", "#a9a7a6"];
// Rime from its shaded side to its sunny side.
const RIME = [[106, 120, 146], [166, 179, 201], [234, 239, 247]];
const rime = (light) => {
  const t = Math.min(0.999, Math.max(0, light)) * 2;
  const [from, to] = t < 1 ? [RIME[0], RIME[1]] : [RIME[1], RIME[2]];
  const k = t % 1;
  return `rgb(${from.map((v, i) => Math.round(v + (to[i] - v) * k)).join(",")})`;
};
// One knob of rime: its shadow just under it, then the lit top.
const knob = (pen, x, y, radius, light) => {
  dot(pen, x + radius * 0.35, y + radius * 0.55, radius, rime(light - 0.42));
  dot(pen, x, y, radius * 0.92, rime(light));
};

// A round crown of fine branches reaching out from a few limbs to hundreds of
// tips, each knobbed with rime. Drawn from the far side of the crown to the
// near one, and lit from the upper left, so that it reads as a ball of twigs
// with air in it and not as a flat fan.
const crown = (pen, next, { cx, cy, rx, ry, foot, tips, limbs, bark, trunk }) => {
  const fork = [cx + (next() - 0.5) * 14, cy + ry * 0.55];
  stroke(pen, [128, foot, 128 + (next() - 0.5) * 18, (foot + fork[1]) / 2, fork[0], fork[1]], trunk, bark[0]);
  // The leader and the limbs that spread from it.
  const stems = Array.from({ length: limbs }, (_, i) => {
    const angle = -Math.PI + ((i + 0.5) / limbs) * Math.PI + (next() - 0.5) * 0.3;
    const end = [cx + Math.cos(angle) * rx * (0.5 + next() * 0.2), cy + Math.sin(angle) * ry * (0.55 + next() * 0.2) + ry * 0.05];
    const mid = [fork[0] + (end[0] - fork[0]) * 0.3, fork[1] + (end[1] - fork[1]) * 0.75];
    return { end, mid };
  });
  const along = ({ mid, end }, t) => [0, 1].map((k) => (1 - t) ** 2 * fork[k] + 2 * (1 - t) * t * mid[k] + t ** 2 * end[k]);

  const points = Array.from({ length: tips }, () => {
    // Evenly through the ball, a few more toward its skin.
    const around = next() * Math.PI * 2;
    const reach = next() ** 0.42 * (0.92 + next() * 0.14);
    const z = (next() - 0.5) * 2;
    return { x: cx + Math.cos(around) * reach * rx, y: cy + Math.sin(around) * reach * ry, z };
  }).sort((a, b) => a.z - b.z);

  // Forks off the limbs, so that twigs spring from all through the crown and
  // not from a handful of knots.
  const joints = stems.flatMap((stem) => [0.3, 0.55, 0.8, 1].map((t) => along(stem, t)));
  const forks = [];
  for (let i = 0; i < limbs * 7; i += 1) {
    const from = joints[Math.floor(next() * joints.length)];
    const angle = -Math.PI / 2 + (next() - 0.5) * 4;
    const length = 0.22 + next() * 0.22;
    const end = [from[0] + Math.cos(angle) * rx * length, from[1] + Math.sin(angle) * ry * length];
    forks.push({ from, end });
  }
  const bough = ({ from, end }, width) => stroke(pen, [from[0], from[1], (from[0] + end[0]) / 2 + (next() - 0.5) * 9, (from[1] + end[1]) / 2 + 4, end[0], end[1]], width, bark[1]);
  const ends = [...joints, ...forks.map((f) => f.end)];
  const branch = (tip) => {
    let best = fork;
    let near = Infinity;
    for (const at of ends) {
      // Join from below, as branches grow.
      const far = Math.hypot(at[0] - tip.x, at[1] - tip.y) + (at[1] < tip.y ? 12 : 0) + next() * 14;
      if (far < near) { near = far; best = at; }
    }
    const bend = [(best[0] + tip.x) / 2 + (next() - 0.5) * 14, (best[1] + tip.y) / 2 + 4 + next() * 7];
    stroke(pen, [best[0], best[1], bend[0], bend[1], tip.x, tip.y], 2.2 + next() * 1.1, bark[tip.z > 0 ? 0 : 1]);
  };
  const tuft = (tip) => {
    const light = 0.62 - ((tip.x - cx) / rx) * 0.22 - ((tip.y - cy) / ry) * 0.34 + tip.z * 0.24;
    for (let i = 0; i < 3; i += 1) {
      const angle = -Math.PI / 2 + (next() - 0.5) * 3.4;
      const length = 6 + next() * 10;
      const ex = tip.x + Math.cos(angle) * length;
      const ey = tip.y + Math.sin(angle) * length;
      stroke(pen, [tip.x, tip.y, (tip.x + ex) / 2, (tip.y + ey) / 2 - 2, ex, ey], 1.6, bark[1]);
      knob(pen, ex, ey, 1.6 + next() * 1.9, light + (next() - 0.5) * 0.2);
    }
    for (let i = 0; i < 3; i += 1) {
      knob(pen, tip.x + (next() - 0.5) * 16, tip.y + (next() - 0.5) * 12, 1.4 + next() * 2.3, light + (next() - 0.5) * 0.24);
    }
  };

  // Far half, then the limbs, then the near half over them.
  const half = Math.floor(points.length * 0.45);
  for (const tip of points.slice(0, half)) { branch(tip); tuft(tip); }
  for (const stem of stems) {
    stroke(pen, [fork[0], fork[1], stem.mid[0], stem.mid[1], stem.end[0], stem.end[1]], trunk * 0.5, bark[0]);
    stroke(pen, [fork[0] - 1.5, fork[1], stem.mid[0] - 1.5, stem.mid[1] - 1, stem.end[0] - 1, stem.end[1] - 1], 1.1, "#c3cfe0");
  }
  for (const item of forks) bough(item, 3.2 + next() * 1.5);
  for (const tip of points.slice(half)) { branch(tip); tuft(tip); }
  stroke(pen, [128 - trunk * 0.32, foot, 128 - trunk * 0.3, (foot + fork[1]) / 2, fork[0] - trunk * 0.3, fork[1]], 2, "#c3cfe0");
  if (bark === BIRCH) {
    for (let i = 0; i < 7; i += 1) {
      const y = foot - next() * (foot - fork[1]);
      stroke(pen, [124, y, 128, y + 1, 132, y], 1.5, "#3c3b3a");
    }
  }
};

const broadleaf = (pen, next, cell) => {
  const bark = cell === 4 || cell === 5 ? BIRCH : DARK;
  const slim = bark === BIRCH ? 0.7 : 1;
  crown(pen, next, {
    cx: 128 + (next() - 0.5) * 12, cy: 172 + next() * 24, rx: 128 + next() * 10, ry: 138 + next() * 16,
    foot: 382, tips: cell % 3 === 2 ? 170 : 250, limbs: 5 + Math.floor(next() * 3), bark, trunk: 19 * slim,
  });
};

// Low brush: the same, small and close to the snow.
const bush = (pen, next) => {
  crown(pen, next, { cx: 128, cy: 302, rx: 96, ry: 66, foot: 382, tips: 70, limbs: 5, bark: DARK, trunk: 7 });
};

// A fir bowed under snow: whorl on whorl of drooping boughs, dark needles with
// each one's load heaped on top, brighter on the side the sun is.
const fir = (pen, next) => {
  pen.fillStyle = "#363a44";
  pen.fillRect(122, 300, 12, 84);
  const whorls = 19;
  for (let t = 0; t < whorls; t += 1) {
    const y = 344 - t * 16.5;
    const half = 98 * (1 - t / (whorls + 1.2)) * (0.85 + next() * 0.3);
    // Outer boughs first, the ones reaching toward the viewer last.
    for (const across of [-1, 1, -0.68, 0.68, -0.36, 0.36, 0]) {
      const ex = 128 + (across + (next() - 0.5) * 0.16) * half;
      const ey = y + 8 + (1 - Math.abs(across)) * 14 + next() * 6;
      const curve = (u) => [128 + (ex - 128) * u, y - 18 + (ey - y + 18) * u * u];
      pen.fillStyle = next() > 0.5 ? "#1c2b3b" : "#27394b";
      pen.beginPath();
      pen.moveTo(128, y - 24);
      pen.quadraticCurveTo(128 + (ex - 128) * 0.7, y - 16, ex, ey);
      pen.quadraticCurveTo(128 + (ex - 128) * 0.45, ey + 7, 128, y + 2);
      pen.fill();
      for (let k = 0; k < 7; k += 1) {
        const [nx, ny] = curve(0.3 + next() * 0.7);
        stroke(pen, [nx, ny, nx, ny + 4, nx + (next() - 0.5) * 11, ny + 6 + next() * 8], 1.6, "#22344a");
      }
      const light = 0.74 - across * 0.24 - (1 - Math.abs(across)) * 0.04;
      // A slab of snow lying along the bough, ragged underneath.
      const from = 0.22 + next() * 0.16;
      const run = Array.from({ length: 7 }, (_, k) => {
        const u = from + ((1 - from) * k) / 6;
        const [sx, sy] = curve(u);
        const thick = Math.sin((Math.PI * (k + 0.6)) / 7.2);
        return { x: sx, top: sy - 3 - thick * (4 + next() * 3), low: sy - 1 + thick * next() * 4 + (k % 2) * 2 };
      });
      const slab = (drop, shade) => {
        pen.fillStyle = rime(shade);
        pen.beginPath();
        pen.moveTo(run[0].x, run[0].top + drop);
        for (const point of run.slice(1)) pen.lineTo(point.x, point.top + drop);
        for (const point of [...run].reverse()) pen.lineTo(point.x, point.low + drop);
        pen.fill();
      };
      const lit = light + (next() - 0.5) * 0.14;
      slab(3, lit - 0.45);
      slab(0, lit);
    }
  }
  knob(pen, 128, 28, 4, 0.9);
};

export function paintTrees(next) {
  const canvas = document.createElement("canvas");
  canvas.width = CELL_W * COLUMNS;
  canvas.height = CELL_H * ROWS;
  const pen = canvas.getContext("2d");
  pen.lineCap = "round";
  for (const [draw, [first, count]] of [[broadleaf, KINDS.broadleaf], [fir, KINDS.fir], [bush, KINDS.bush]]) {
    for (let cell = first; cell < first + count; cell += 1) {
      pen.save();
      pen.translate((cell % COLUMNS) * CELL_W, Math.floor(cell / COLUMNS) * CELL_H);
      pen.scale(SHARP, SHARP);
      pen.beginPath();
      pen.rect(2, 2, DRAW_W - 4, DRAW_H - 2);
      pen.clip();
      // Drawn a little inside its cell, so no crown is cut off square.
      pen.translate(DRAW_W / 2, DRAW_H);
      pen.scale(0.86, 0.96);
      pen.translate(-DRAW_W / 2, -DRAW_H);
      draw(pen, next, cell);
      // One side and the underside in shade, so a crown reads as round.
      pen.globalCompositeOperation = "source-atop";
      const round = pen.createLinearGradient(30, 40, DRAW_W - 20, DRAW_H - 40);
      round.addColorStop(0, "rgba(255, 255, 255, 0.22)");
      round.addColorStop(0.42, "rgba(255, 255, 255, 0)");
      round.addColorStop(1, "rgba(46, 66, 104, 0.32)");
      pen.fillStyle = round;
      pen.fillRect(-20, 0, DRAW_W + 40, DRAW_H);
      pen.restore();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.premultiplyAlpha = true;
  return texture;
}

// Which picture a tree wears.
export const treeCell = (kind, next) => KINDS[kind][0] + Math.floor(next() * KINDS[kind][1]);

export const treeMaterial = (texture) => new THREE.ShaderMaterial({
  uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), atlas: { value: texture } },
  fog: true,
  alphaToCoverage: true,
  vertexShader: /* glsl */ `
    attribute vec4 spot; // foot of the trunk, and height
    attribute float cell;
    attribute float tone;
    varying vec2 vUv;
    varying vec3 vLight;
    #include <fog_pars_vertex>
    void main() {
      float column = mod(cell, ${COLUMNS}.0);
      float row = floor(cell / ${COLUMNS}.0);
      vUv = vec2((column + uv.x) / ${COLUMNS}.0, 1.0 - (row + 1.0 - uv.y) / ${ROWS}.0);
      // Trees in shade are darker and bluer than those in the sun.
      vLight = mix(vec3(0.82, 0.9, 1.08), vec3(1.0, 1.0, 1.02), clamp((tone - 0.75) / 0.35, 0.0, 1.0)) * pow(tone, 1.6);
      vec4 mvPosition = modelViewMatrix * vec4(spot.xyz, 1.0);
      mvPosition.xy += position.xy * spot.w;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D atlas;
    varying vec2 vUv;
    varying vec3 vLight;
    #include <fog_pars_fragment>
    void main() {
      vec4 texel = texture2D(atlas, vUv);
      // Fine twigs average away in the small copies used far off; give them
      // back their weight so the woods do not thin out with distance.
      vec2 step = fwidth(vUv * vec2(${CELL_W * COLUMNS}.0, ${CELL_H * ROWS}.0));
      float far = max(0.0, log2(max(step.x, step.y)));
      float alpha = texel.a * (1.0 + far * 0.2);
      if (alpha < 0.22) discard;
      gl_FragColor = vec4(texel.rgb / max(texel.a, 0.001) * vLight * 1.04, min(1.0, alpha * 1.3));
      #include <colorspace_fragment>
      #include <fog_fragment>
    }
  `,
});

// One patch of woods: trees are { x, y, z, size, cell }, drawn together.
export const treePatch = (trees, material) => {
  const quad = new THREE.PlaneGeometry(0.67, 1).translate(0, 0.49, 0);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute("position", quad.attributes.position);
  geometry.setAttribute("uv", quad.attributes.uv);
  geometry.setAttribute("spot", new THREE.InstancedBufferAttribute(new Float32Array(trees.flatMap((t) => [t.x, t.y, t.z, t.size])), 4));
  geometry.setAttribute("cell", new THREE.InstancedBufferAttribute(new Float32Array(trees.map((t) => t.cell)), 1));
  geometry.setAttribute("tone", new THREE.InstancedBufferAttribute(new Float32Array(trees.map((t) => t.tone)), 1));
  geometry.instanceCount = trees.length;
  const box = new THREE.Box3().setFromPoints(trees.map((t) => new THREE.Vector3(t.x, t.y, t.z))).expandByScalar(20);
  geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return new THREE.Mesh(geometry, material);
};

// Each tree's shadow is its own picture laid on the snow, away from the sun,
// so close up the shade has trunks and forks in it. trees: { x, y, z, size,
// cell, along, across }: the last two are the ground vectors the shadow spans.
export const shadowMaterial = (texture) => new THREE.ShaderMaterial({
  uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), atlas: { value: texture } },
  fog: true,
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -4,
  vertexShader: /* glsl */ `
    attribute vec3 spot;
    attribute vec3 along;
    attribute vec3 across;
    attribute float cell;
    varying vec2 vUv;
    #include <fog_pars_vertex>
    void main() {
      float column = mod(cell, ${COLUMNS}.0);
      float row = floor(cell / ${COLUMNS}.0);
      vUv = vec2((column + uv.x) / ${COLUMNS}.0, 1.0 - (row + 1.0 - uv.y) / ${ROWS}.0);
      vec4 mvPosition = modelViewMatrix * vec4(spot + across * position.x + along * position.y, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D atlas;
    varying vec2 vUv;
    #include <fog_pars_fragment>
    void main() {
      // A blurrier copy makes a soft edge.
      float shade = texture2D(atlas, vUv, 1.6).a;
      if (shade < 0.04) discard;
      gl_FragColor = vec4(0.09, 0.16, 0.3, min(0.5, shade * 0.75));
      #include <colorspace_fragment>
      #include <fog_fragment>
    }
  `,
});

export const shadowPatch = (trees, material) => {
  const quad = new THREE.PlaneGeometry(1, 1, 1, 3).translate(0, 0.5, 0);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute("position", quad.attributes.position);
  geometry.setAttribute("uv", quad.attributes.uv);
  const spread = (name, pick) => geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(trees.flatMap(pick)), 3));
  spread("spot", (t) => [t.x, t.y + 1.1, t.z]);
  spread("along", (t) => t.along);
  spread("across", (t) => t.across);
  geometry.setAttribute("cell", new THREE.InstancedBufferAttribute(new Float32Array(trees.map((t) => t.cell)), 1));
  geometry.instanceCount = trees.length;
  const box = new THREE.Box3().setFromPoints(trees.map((t) => new THREE.Vector3(t.x, t.y, t.z))).expandByScalar(30);
  geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 0;
  return mesh;
};
