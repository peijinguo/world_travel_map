import * as THREE from "three";

// Rime-covered trees (樹冰), as the reference shows them: each is a picture
// painted once and stood facing the viewer, so it can be far finer than a
// solid model while costing only two triangles.
const CELL_W = 128;
const CELL_H = 192;
const COLUMNS = 4;
const BROADLEAF = 5; // cells 0–4; the rest of the eight are firs
const FIRS = 3;

const dot = (pen, x, y, radius, color) => {
  pen.fillStyle = color;
  pen.beginPath();
  pen.arc(x, y, radius, 0, Math.PI * 2);
  pen.fill();
};
// Lit from the upper left: white there, blue-grey on the far side.
const rime = (next, x, y) => {
  const light = (64 - x) / 90 + (90 - y) / 130 + (next() - 0.5) * 0.9;
  if (light > 0.35) return "#ffffff";
  if (light > -0.05) return "#e6eef6";
  if (light > -0.45) return "#c2d0df";
  return "#93a7bd";
};

// A bare tree with every twig furred in ice.
const broadleaf = (pen, next) => {
  const tips = [];
  const branch = (x, y, angle, length, width, depth) => {
    const tx = x + Math.cos(angle) * length;
    const ty = y + Math.sin(angle) * length;
    pen.strokeStyle = depth > 2 ? "#5f636d" : depth > 1 ? "#8d9bad" : "#dbe6f0";
    pen.lineWidth = width;
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(tx, ty);
    pen.stroke();
    if (depth <= 2) tips.push([tx, ty]);
    if (!depth) return;
    for (const turn of [-1, 0, 1]) {
      branch(tx, ty, angle + turn * (0.45 + next() * 0.45) + (next() - 0.5) * 0.3, length * (0.62 + next() * 0.2), Math.max(1.4, width * 0.62), depth - 1);
    }
  };
  pen.lineCap = "round";
  // Shade inside the crown, so it has body from far off.
  for (let i = 0; i < 26; i += 1) {
    const a = next() * Math.PI * 2;
    const r = Math.sqrt(next());
    dot(pen, 64 + Math.cos(a) * r * 34, 80 + Math.sin(a) * r * 44, 9 + next() * 7, "rgba(128, 148, 172, 0.5)");
  }
  pen.strokeStyle = "#5f636d";
  pen.lineWidth = 8;
  pen.beginPath();
  pen.moveTo(64, 186);
  pen.lineTo(64, 134);
  pen.stroke();
  for (const [dx, lean] of [[0, 0], [-2, -0.6], [2, 0.6], [0, -0.25], [0, 0.3]]) {
    branch(64 + dx, 140 - Math.abs(lean) * 8, -Math.PI / 2 + lean, 34 + next() * 8, 4, 3);
  }
  for (const [x, y] of tips) {
    for (let i = 0; i < 3; i += 1) {
      const px = x + (next() - 0.5) * 9;
      const py = y + (next() - 0.5) * 9;
      dot(pen, px, py, 1.2 + next() * 2.2, rime(next, px, py));
    }
  }
};

// A fir bowed under snow, dark green showing only between the tiers.
const fir = (pen, next) => {
  pen.fillStyle = "#55504e";
  pen.fillRect(61, 160, 6, 26);
  const tiers = 8;
  for (let t = 0; t < tiers; t += 1) {
    const y = 166 - t * 18;
    const half = 44 - t * 4.6 + next() * 5;
    pen.fillStyle = "#4d6469";
    pen.beginPath();
    pen.moveTo(64, y - 34);
    for (let i = 0; i <= 8; i += 1) {
      const x = 64 + half - (half * 2 * i) / 8;
      pen.lineTo(x, y + (i % 2 ? -5 : 4) + next() * 4 - Math.abs(x - 64) * 0.04);
    }
    pen.closePath();
    pen.fill();
    for (let i = 0; i < 46 - t * 3; i += 1) {
      const across = next() * 2 - 1;
      const down = next();
      const x = 64 + across * half * (0.25 + down * 0.75);
      const py = y - 30 + down * 29;
      dot(pen, x, py, 1.6 + next() * 3, rime(next, x, py));
    }
  }
  dot(pen, 64, 20, 4, "#ffffff");
};

export function paintTrees(next) {
  const canvas = document.createElement("canvas");
  canvas.width = CELL_W * COLUMNS;
  canvas.height = CELL_H * 2;
  const pen = canvas.getContext("2d");
  for (let cell = 0; cell < BROADLEAF + FIRS; cell += 1) {
    pen.save();
    pen.translate((cell % COLUMNS) * CELL_W, Math.floor(cell / COLUMNS) * CELL_H);
    pen.beginPath();
    pen.rect(2, 2, CELL_W - 4, CELL_H - 4);
    pen.clip();
    (cell < BROADLEAF ? broadleaf : fir)(pen, next);
    pen.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.premultiplyAlpha = true;
  return texture;
}

// Which picture a tree wears.
export const treeCell = (isFir, next) => (isFir ? BROADLEAF + Math.floor(next() * FIRS) : Math.floor(next() * BROADLEAF));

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
      vUv = vec2((column + uv.x) / ${COLUMNS}.0, 1.0 - (row + 1.0 - uv.y) / 2.0);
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
      if (texel.a < 0.3) discard;
      gl_FragColor = vec4(texel.rgb / texel.a, min(1.0, texel.a * 1.5));
      #include <colorspace_fragment>
      #include <fog_fragment>
    }
  `,
});

// One patch of woods: trees are { x, y, z, size, cell }, drawn together.
export const treePatch = (trees, material) => {
  const quad = new THREE.PlaneGeometry(0.72, 1).translate(0, 0.46, 0);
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
