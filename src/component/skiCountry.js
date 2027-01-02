import * as THREE from "three";

// The country around the ski hill and the sky over it, so the map is a place
// with a horizon and not a block cut out of one.

const HORIZON = "#c3d4ea";
const ZENITH = "#4a80c0";
export const HAZE = HORIZON;

export function skyDome() {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(15000, 24, 16),
    new THREE.ShaderMaterial({
      uniforms: { low: { value: new THREE.Color(HORIZON) }, high: { value: new THREE.Color(ZENITH) } },
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vWay;
        void main() {
          vWay = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 low;
        uniform vec3 high;
        varying vec3 vWay;
        void main() {
          float up = clamp(normalize(vWay).y / 0.22, 0.0, 1.0);
          gl_FragColor = vec4(mix(low, high, pow(up, 0.75)), 1.0);
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  return sky;
}

// Height (decimetres) of one baked sheet at a point in the hill's metres.
export const sample = (sheet, x, z) => {
  const fx = THREE.MathUtils.clamp(((x - sheet.x) / sheet.width) * (sheet.cols - 1), 0, sheet.cols - 1.001);
  const fz = THREE.MathUtils.clamp(((z - sheet.z) / sheet.depth) * (sheet.rows - 1), 0, sheet.rows - 1.001);
  const c = Math.floor(fx);
  const r = Math.floor(fz);
  const tx = fx - c;
  const tz = fz - r;
  const at = (row, col) => sheet.heights[row * sheet.cols + col];
  const top = at(r, c) * (1 - tx) + at(r, c + 1) * tx;
  const low = at(r + 1, c) * (1 - tx) + at(r + 1, c + 1) * tx;
  return top * (1 - tz) + low * tz;
};

// The mountains out to the horizon: coarse, coloured by hand (snow above,
// grey woods on the lower slopes, blue where the sea and lakes are).
export function farMountains(far, hole, { width, depth, base, rise, next }) {
  const { cols, rows } = far;
  const geometry = new THREE.PlaneGeometry(far.width, far.depth, cols - 1, rows - 1);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(far.x + far.width / 2 - width / 2, 0, far.z + far.depth / 2 - depth / 2);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i += 1) position.setY(i, ((far.heights[i] - base) / 10) * rise - 14);
  geometry.computeVertexNormals();
  // Well under the nearer ground where the two overlap, or its broad slopes
  // would poke up through the finer valleys.
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i) + width / 2;
    const z = position.getZ(i) + depth / 2;
    if (x > hole.x && x < hole.x + hole.width && z > hole.z && z < hole.z + hole.depth) position.setY(i, position.getY(i) - 90);
  }
  const normal = geometry.attributes.normal;
  const snow = new THREE.Color("#e4ecf8");
  const woods = new THREE.Color("#788499");
  const water = new THREE.Color("#4f74a8");
  const colors = new Float32Array(position.count * 3);
  const tone = new THREE.Color();
  for (let i = 0; i < position.count; i += 1) {
    const high = far.heights[i] / 10;
    if (high < 1.5) tone.copy(water);
    else {
      const steep = 1 - normal.getY(i);
      const cover = THREE.MathUtils.clamp((high - 250) / 500 + next() * 0.7 - steep * 1.2, 0, 1);
      tone.copy(woods).lerp(snow, cover);
      // Shade baked in, so ridge and valley still tell apart through the haze.
      tone.multiplyScalar(THREE.MathUtils.clamp(1 + (normal.getX(i) * -1.6 + normal.getZ(i) * 0.7), 0.6, 1.2));
    }
    tone.toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  // Leave out the middle, which the nearer ground covers.
  const index = geometry.index.array;
  const kept = [];
  for (let i = 0; i < index.length; i += 3) {
    const inside = [0, 1, 2].every((k) => {
      const x = position.getX(index[i + k]) + width / 2;
      const z = position.getZ(index[i + k]) + depth / 2;
      return x > hole.x + 260 && x < hole.x + hole.width - 260 && z > hole.z + 260 && z < hole.z + hole.depth - 260;
    });
    if (!inside) kept.push(index[i], index[i + 1], index[i + 2]);
  }
  geometry.setIndex(kept);
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
}

// The picture on the ground around the hill: the same snow under woods, with a
// crown and its shadow dabbed everywhere a tree would stand.
export function woodsPicture(around, { width, depth, built, floor, next, size }) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = Math.round((size * around.depth) / around.width);
  const pen = canvas.getContext("2d");
  const scale = canvas.width / around.width;
  pen.fillStyle = floor;
  pen.fillRect(0, 0, canvas.width, canvas.height);
  for (let z = around.z; z < around.z + around.depth; z += 17) {
    for (let x = around.x; x < around.x + around.width; x += 17) {
      const tx = x + (next() - 0.5) * 17;
      const tz = z + (next() - 0.5) * 17;
      if ((tx > 0 && tx < width && tz > 0 && tz < depth) || built(tx, tz)) continue;
      // Gaps here and there, so it is woods and not a printed pattern.
      if (Math.sin(tx / 210) + Math.cos(tz / 170) + next() * 1.6 < -0.5) continue;
      const u = (tx - around.x) * scale;
      const v = (tz - around.z) * scale;
      const r = (5 + next() * 4) * scale;
      pen.fillStyle = "rgba(58, 78, 112, 0.2)";
      pen.beginPath();
      pen.arc(u + r * 0.8, v - r * 0.4, r, 0, Math.PI * 2);
      pen.fill();
      pen.fillStyle = next() > 0.22 ? "rgba(188, 201, 222, 0.6)" : "rgba(84, 104, 136, 0.55)";
      pen.beginPath();
      pen.arc(u, v, r * 0.85, 0, Math.PI * 2);
      pen.fill();
    }
  }
  return canvas;
}
