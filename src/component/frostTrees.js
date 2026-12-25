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
const frostWhite = (next) => ["#ffffff", "#f4f8fc", "#dfe8f1", "#c9d6e3"][Math.floor(next() * 4)];

// One limb and all that forks from it. Thick wood stays dark with ice along
// its upper side; the fine twigs are white with it, and the sky shows through.
const DARK = ["#2f3138", "#41444c"];
const BIRCH = ["#d8d4cc", "#b9b5ae"];
const limb = (pen, next, x, y, angle, length, width, depth, bark = DARK) => {
  const bend = (next() - 0.5) * 0.5;
  const mx = x + Math.cos(angle + bend) * length * 0.55;
  const my = y + Math.sin(angle + bend) * length * 0.55;
  const tx = x + Math.cos(angle) * length;
  const ty = y + Math.sin(angle) * length;
  if (width > 1.9) {
    stroke(pen, [x, y, mx, my, tx, ty], width, bark[next() > 0.5 ? 0 : 1]);
    stroke(pen, [x - width * 0.35, y - 1, mx - width * 0.35, my - 1.5, tx - width * 0.3, ty - 1], Math.max(1.2, width * 0.22), "#eef4fa");
  } else {
    stroke(pen, [x, y, mx, my, tx, ty], 1.6, frostWhite(next));
  }
  if (bark === BIRCH && width > 3) {
    for (let i = 0; i < 3; i += 1) {
      const t = next();
      stroke(pen, [x + (tx - x) * t - width * 0.4, y + (ty - y) * t, x + (tx - x) * t, y + (ty - y) * t + 1, x + (tx - x) * t + width * 0.3, y + (ty - y) * t], 1.4, "#3c3b3a");
    }
  }
  // Short side twigs, each with finer ones, all beaded with rime.
  if (depth < 4) {
    for (let i = 0; i < 4; i += 1) {
      const t = 0.15 + next() * 0.85;
      const px = x + (tx - x) * t;
      const py = y + (ty - y) * t;
      const a = angle + (next() > 0.5 ? 1 : -1) * (0.6 + next() * 0.8);
      const reach = 6 + next() * 11;
      const ex = px + Math.cos(a) * reach;
      const ey = py + Math.sin(a) * reach;
      stroke(pen, [px, py, (px + ex) / 2, (py + ey) / 2 - 2, ex, ey], 1.1, frostWhite(next));
      for (let k = 0; k < 4; k += 1) {
        const u = 0.3 + next() * 0.7;
        const bx = px + (ex - px) * u;
        const by = py + (ey - py) * u;
        stroke(pen, [bx, by, bx, by, bx + (next() - 0.5) * 9, by + (next() - 0.6) * 9], 0.8, frostWhite(next));
        dot(pen, bx + (next() - 0.5) * 7, by + (next() - 0.6) * 7, 0.6 + next() * 1.5, frostWhite(next));
      }
    }
  }
  if (depth === 1) {
    const reach = 11 + next() * 8;
    for (const [count, shift, colors] of [[9, 4, ["#7d8da8", "#91a2bb"]], [12, 0, ["#cdd9e7", "#dde6f0"]], [9, -4, ["#ffffff", "#f2f7fc"]]]) {
      for (let i = 0; i < count; i += 1) {
        dot(pen, tx + shift * 0.6 + (next() - 0.5) * reach * 2, ty + shift + (next() - 0.5) * reach * 1.4, 1.2 + next() * 2.3, colors[next() > 0.5 ? 0 : 1]);
      }
    }
  }
  if (!depth) return;
  const forks = depth > 3 ? 2 : 2 + Math.floor(next() * 2);
  for (let i = 0; i < forks; i += 1) {
    const spread = (i / (forks - 1) - 0.5) * (0.6 + next() * 0.45) + (next() - 0.5) * 0.35;
    // Branches reach for the sky again after splaying.
    const aim = angle + spread + (-Math.PI / 2 - angle) * 0.12;
    limb(pen, next, tx, ty, aim, length * (0.66 + next() * 0.14), width * 0.62, depth - 1, bark);
  }
};

const broadleaf = (pen, next, cell) => {
  const bark = cell === 4 || cell === 5 ? BIRCH : DARK;
  const slim = bark === BIRCH ? 0.7 : 1;
  const lean = (next() - 0.5) * 0.16;
  limb(pen, next, 128, 382, -Math.PI / 2 + lean, 94 + next() * 12, 18 * slim, 5, bark);
  // A lower limb or a second stem, as beeches on a slope have.
  limb(pen, next, 128, 318, -Math.PI / 2 + (next() > 0.5 ? 0.6 : -0.6), 46, 6 * slim, 3, bark);
  if (next() > 0.5) limb(pen, next, 138, 382, -Math.PI / 2 + 0.2, 74, 9 * slim, 3, bark);
};

// Several thin stems from one foot.
const bush = (pen, next) => {
  for (let i = 0; i < 5; i += 1) {
    const angle = -Math.PI / 2 + (i - 2) * 0.33 + (next() - 0.5) * 0.3;
    limb(pen, next, 128 + (i - 2) * 7, 382, angle, 58 + next() * 28, 6, 3);
  }
};

// A fir bowed under snow: whorl on whorl of drooping boughs, each with its
// own load on top and dark needles showing underneath.
const fir = (pen, next) => {
  pen.fillStyle = "#3d3836";
  pen.fillRect(122, 300, 12, 84);
  const whorls = 20;
  for (let t = 0; t < whorls; t += 1) {
    const y = 344 - t * 16;
    const half = 92 * (1 - t / (whorls + 1.5)) * (0.85 + next() * 0.3);
    for (let b = 0; b < 9; b += 1) {
      const across = (b / 8) * 2 - 1 + (next() - 0.5) * 0.2;
      const ex = 128 + across * half;
      const ey = y + 8 + (1 - Math.abs(across)) * 12 + next() * 6;
      const mx = 128 + across * half * 0.5;
      stroke(pen, [128, y - 18, mx, y - 12, ex, ey], 7, next() > 0.5 ? "#1b2b38" : "#29404e");
      // Needles under the bough.
      for (let k = 0; k < 7; k += 1) {
        const u = 0.25 + next() * 0.75;
        const nx = 128 + (ex - 128) * u;
        const ny = y - 18 + (ey - y + 18) * u * u;
        stroke(pen, [nx, ny, nx, ny + 3, nx + (next() - 0.5) * 9, ny + 5 + next() * 8], 1.4, "#1f3240");
      }
      // Snow lying along its upper side.
      for (let k = 0; k < 6; k += 1) {
        const u = 0.3 + next() * 0.7;
        const sx = 128 + (ex - 128) * u + (next() - 0.5) * 6;
        const sy = y - 20 + (ey - y + 18) * u * u + (next() - 0.5) * 4;
        dot(pen, sx, sy, 1.2 + next() * 3, frostWhite(next));
      }
    }
  }
  dot(pen, 128, 28, 4, "#ffffff");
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
      round.addColorStop(1, "rgba(46, 66, 104, 0.55)");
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
      float alpha = texel.a * (1.0 + far * 0.3);
      if (alpha < 0.22) discard;
      gl_FragColor = vec4(texel.rgb / max(texel.a, 0.001) * vLight * 0.82, min(1.0, alpha * 1.3));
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
