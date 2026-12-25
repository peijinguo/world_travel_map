import * as THREE from "three";

// Rime-covered trees (樹冰) as in a winter beech wood: dark trunks and forks,
// white-furred twigs you can see through, low brush at the edges. Each is a
// picture painted once and stood facing the viewer, so it can be far finer
// than a solid model while costing only two triangles.
const CELL_W = 256;
const CELL_H = 384;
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
const limb = (pen, next, x, y, angle, length, width, depth) => {
  const bend = (next() - 0.5) * 0.5;
  const mx = x + Math.cos(angle + bend) * length * 0.55;
  const my = y + Math.sin(angle + bend) * length * 0.55;
  const tx = x + Math.cos(angle) * length;
  const ty = y + Math.sin(angle) * length;
  if (width > 1.9) {
    stroke(pen, [x, y, mx, my, tx, ty], width, next() > 0.5 ? "#2f3138" : "#41444c");
    stroke(pen, [x - width * 0.35, y - 1, mx - width * 0.35, my - 1.5, tx - width * 0.3, ty - 1], Math.max(1.2, width * 0.22), "#eef4fa");
  } else {
    stroke(pen, [x, y, mx, my, tx, ty], 2.2, frostWhite(next));
  }
  // Short side twigs, and beads of rime.
  if (depth < 4) {
    for (let i = 0; i < 3; i += 1) {
      const t = 0.2 + next() * 0.8;
      const px = x + (tx - x) * t;
      const py = y + (ty - y) * t;
      const a = angle + (next() > 0.5 ? 1 : -1) * (0.6 + next() * 0.8);
      const reach = 5 + next() * 10;
      const ex = px + Math.cos(a) * reach;
      const ey = py + Math.sin(a) * reach;
      stroke(pen, [px, py, (px + ex) / 2, (py + ey) / 2 - 2, ex, ey], 1.5, frostWhite(next));
      dot(pen, ex, ey, 1.2 + next() * 1.6, frostWhite(next));
    }
  }
  if (!depth) return;
  const forks = depth > 3 ? 2 : 2 + Math.floor(next() * 2);
  for (let i = 0; i < forks; i += 1) {
    const spread = (i / (forks - 1) - 0.5) * (0.6 + next() * 0.45) + (next() - 0.5) * 0.35;
    // Branches reach for the sky again after splaying.
    const aim = angle + spread + (-Math.PI / 2 - angle) * 0.12;
    limb(pen, next, tx, ty, aim, length * (0.66 + next() * 0.14), width * 0.62, depth - 1);
  }
};

const broadleaf = (pen, next) => {
  const lean = (next() - 0.5) * 0.16;
  limb(pen, next, 128, 382, -Math.PI / 2 + lean, 94 + next() * 12, 18, 5);
  // A lower limb or a second stem, as beeches on a slope have.
  limb(pen, next, 128, 318, -Math.PI / 2 + (next() > 0.5 ? 0.6 : -0.6), 46, 6, 3);
  if (next() > 0.5) limb(pen, next, 138, 382, -Math.PI / 2 + 0.2, 74, 9, 3);
};

// Several thin stems from one foot.
const bush = (pen, next) => {
  for (let i = 0; i < 5; i += 1) {
    const angle = -Math.PI / 2 + (i - 2) * 0.33 + (next() - 0.5) * 0.3;
    limb(pen, next, 128 + (i - 2) * 7, 382, angle, 58 + next() * 28, 6, 3);
  }
};

// A fir bowed under snow, dark green showing only between the tiers.
const fir = (pen, next) => {
  pen.fillStyle = "#4a4644";
  pen.fillRect(122, 320, 12, 64);
  const tiers = 9;
  for (let t = 0; t < tiers; t += 1) {
    const y = 338 - t * 32;
    const half = 78 - t * 7.4 + next() * 10;
    pen.fillStyle = "#4d6469";
    pen.beginPath();
    pen.moveTo(128, y - 58);
    for (let i = 0; i <= 8; i += 1) {
      const x = 128 + half - (half * 2 * i) / 8;
      pen.lineTo(x, y + (i % 2 ? -9 : 7) + next() * 7 - Math.abs(x - 128) * 0.04);
    }
    pen.closePath();
    pen.fill();
    for (let i = 0; i < 60 - t * 4; i += 1) {
      const across = next() * 2 - 1;
      const down = next();
      dot(pen, 128 + across * half * (0.25 + down * 0.75), y - 52 + down * 50, 2.5 + next() * 5, frostWhite(next));
    }
  }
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
      pen.beginPath();
      pen.rect(2, 2, CELL_W - 4, CELL_H - 2);
      pen.clip();
      // Drawn a little inside its cell, so no crown is cut off square.
      pen.translate(CELL_W / 2, CELL_H);
      pen.scale(0.86, 0.96);
      pen.translate(-CELL_W / 2, -CELL_H);
      draw(pen, next);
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
    varying vec2 vUv;
    #include <fog_pars_vertex>
    void main() {
      float column = mod(cell, ${COLUMNS}.0);
      float row = floor(cell / ${COLUMNS}.0);
      vUv = vec2((column + uv.x) / ${COLUMNS}.0, 1.0 - (row + 1.0 - uv.y) / ${ROWS}.0);
      vec4 mvPosition = modelViewMatrix * vec4(spot.xyz, 1.0);
      mvPosition.xy += position.xy * spot.w;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D atlas;
    varying vec2 vUv;
    #include <fog_pars_fragment>
    void main() {
      vec4 texel = texture2D(atlas, vUv);
      // Fine twigs average away in the small copies used far off; give them
      // back their weight so the woods do not thin out with distance.
      vec2 step = fwidth(vUv * vec2(${CELL_W * COLUMNS}.0, ${CELL_H * ROWS}.0));
      float far = max(0.0, log2(max(step.x, step.y)));
      float alpha = texel.a * (1.0 + far * 0.3);
      if (alpha < 0.22) discard;
      gl_FragColor = vec4(texel.rgb / max(texel.a, 0.001), min(1.0, alpha * 1.3));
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
  geometry.instanceCount = trees.length;
  const box = new THREE.Box3().setFromPoints(trees.map((t) => new THREE.Vector3(t.x, t.y, t.z))).expandByScalar(20);
  geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return new THREE.Mesh(geometry, material);
};
