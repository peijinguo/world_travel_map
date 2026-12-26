import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Toy-block skiers and snowboarders. Each is put together from simple shapes,
// then baked into one coloured geometry so a whole crowd costs a few draws.
// Few sides to every round shape: they are only a few pixels across.
let detail = 0.4;
const n = (count) => Math.max(5, Math.round(count * detail));
const M = (color) => new THREE.MeshLambertMaterial({ color });
const gloss = M;
const DARK = M("#14161c"), WHITE = M("#f4f6f9");
const add = (g, geometry, material, x = 0, y = 0, z = 0) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
};
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const ball = (r) => new THREE.SphereGeometry(r, n(24), n(18));
const cyl = (a, b, h) => new THREE.CylinderGeometry(a, b, h, n(20));
const cone = (r, h) => new THREE.ConeGeometry(r, h, n(24));
const ring = (r, tube, sides, around, arc) => new THREE.TorusGeometry(r, tube, n(sides), n(around), arc);
const dome = (g, r, material, y, z = 0, part = 0.5) =>
  add(g, new THREE.SphereGeometry(r, n(24), n(14), 0, Math.PI * 2, 0, Math.PI * part), material, 0, y, z);
// A rod between two points.
const rod = (g, a, b, r, material) => {
  const from = new THREE.Vector3(...a);
  const way = new THREE.Vector3(...b).sub(from);
  const mesh = add(g, new THREE.CapsuleGeometry(r, way.length(), n(8) - 3, n(20)), material);
  mesh.position.copy(from).addScaledVector(way, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
  return mesh;
};
const skis = (g, color) => {
  for (const x of [-0.55, 0.55]) {
    add(g, box(0.34, 0.14, 4.2), gloss(color), x, 0.12, 0.2);
    add(g, box(0.34, 0.14, 0.55), gloss(color), x, 0.27, 2.5).rotation.x = -0.55;
  }
};
const poles = (g, hands) => {
  for (const [x, y, z] of hands) {
    rod(g, [x, y, z], [x * 1.35, 0.25, z - 1.3], 0.06, M("#3a414d"));
    add(g, cyl(0.24, 0.24, 0.07), M("#3a414d"), x * 1.33, 0.45, z - 1.2);
  }
};
const board = (color, stripe = "#f2f4f8") => {
  const deck = new THREE.Group();
  add(deck, box(3.8, 0.18, 1.15), gloss(color), 0, 0.14);
  for (const s of [-1, 1]) add(deck, cyl(0.575, 0.575, 0.18), gloss(color), s * 1.9, 0.14);
  add(deck, box(3.8, 0.02, 0.25), M(stripe), 0, 0.25);
  return deck;
};
const beanie = (g, color, y, z, pom = "#ffffff") => {
  const hat = new THREE.Group();
  dome(hat, 0.6, M(color), 0);
  add(hat, cyl(0.62, 0.62, 0.2), WHITE, 0, 0.03);
  add(hat, ball(0.23), M(pom), 0, 0.7);
  hat.position.set(0, y, z);
  hat.scale.setScalar(1.2);
  g.add(hat);
};

// Toy-block figure. o: colours, hat (drawn on the head), gear.
const brick = (o) => () => {
  const g = new THREE.Group(); if (!o.board) skis(g, o.skis ?? "#14161c");
  const shirt = gloss(o.shirt), skin = gloss(o.skin ?? "#ffcf1f");
  for (const s of [-1, 1]) { add(g, box(0.75, 1.35, 0.85), gloss(o.legs), s * 0.45, 0.88); rod(g, [s * 0.95, 3, 0], [s * 1.3, 2.2, 0.35], 0.24, gloss(o.arms ?? o.shirt)); add(g, ring(0.2, 0.11, 10, 20, Math.PI * 1.6), skin, s * 1.35, 2.02, 0.45); }
  add(g, box(1.75, 0.25, 0.9), gloss(o.belt ?? "#14161c"), 0, 1.66);
  add(g, new THREE.CylinderGeometry(0.98, 1.24, 1.55, 4).rotateY(Math.PI / 4).scale(1, 1, 0.6), shirt, 0, 2.55);
  add(g, cyl(0.68, 0.68, 0.95), skin, 0, 3.82);
  for (const x of [-0.24, 0.24]) add(g, ball(0.1), DARK, x, 3.95, 0.65);
  add(g, ring(0.28, 0.05, 8, 20, Math.PI), DARK, 0, 3.72, 0.68).rotation.z = Math.PI;
  o.hat(g);
  if (o.board) g.add(board(o.board, o.stripe)); else poles(g, [[-1.35, 2.05, 0.45], [1.35, 2.05, 0.45]]);
  g.userData.board = Boolean(o.board);
  return g;
};
const stud = (g, mat, y) => add(g, cyl(0.3, 0.3, 0.3), mat, 0, y);
const helmet = (c) => (g) => { dome(g, 0.75, gloss(c), 4.15, 0); stud(g, gloss(c), 4.9); };
const front = (g, c, w, h, x, y) => add(g, box(w, h, 0.08), gloss(c), x, y, 0.62);
// The same figures on snowboards.
const goggles = (g, c, y = 3.98) => { add(g, box(1.05, 0.34, 0.25), gloss(c), 0, y, 0.68); add(g, ring(0.69, 0.06, 8, 28).rotateX(Math.PI / 2), DARK, 0, y); };
const hair = (g, c) => { const h = gloss(c); dome(g, 0.76, h, 4.1, 0, 0.45); stud(g, h, 4.9); return h; };
const boarder = (o, pose) => () => { const g = brick({ board: "#2ad0c8", ...o })(); pose?.(g); return g; };
// Tilts or lifts the whole rider and board together.
const moved = (tilt, up, spray) => (g) => {
  const inner = new THREE.Group(); inner.add(...g.children.slice()); g.add(inner);
  inner.rotation.z = tilt; inner.position.y = up;
  if (spray) for (let i = 0; i < 14; i++) add(g, ball(0.08 + (i % 4) * 0.04), WHITE, 1.7 + (i % 6) * 0.2, 0.2 + (i % 5) * 0.26, -0.3 + (i % 4) * 0.28);
};
// Name, then how it is built. Feet at the origin, facing +z.
export const OUTFITS = [
  ["原本的紅衣款", brick({ shirt: "#d92b2b", legs: "#1f4fc4", hat: (g) => { helmet("#f4f6f9")(g); stud(g, gloss("#ffcf1f"), 4.9); } })],
  ["藍衣雪鏡款", brick({ shirt: "#1f6fd1", legs: "#232a36", skis: "#f2a81d", hat: (g) => { helmet("#14161c")(g); add(g, box(1.05, 0.34, 0.25), gloss("#f29a1f"), 0, 4.0, 0.68); } })],
  ["雙馬尾女孩", brick({ shirt: "#e5127d", legs: "#f4f6f9", skis: "#8a5cd1", hat: (g) => { const h = gloss("#7a4a24"); dome(g, 0.76, h, 4.1, 0, 0.45); stud(g, h, 4.9); for (const s of [-1, 1]) { rod(g, [s * 0.72, 4.3, -0.1], [s * 1.05, 3.55, -0.15], 0.22, h); add(g, ball(0.15), gloss("#2ad0c8"), s * 0.76, 4.3, 0); } } })],
  ["毛球帽圍巾", brick({ shirt: "#19975c", legs: "#4a3b5c", skis: "#c8362f", hat: (g) => { beanie(g, "#e23b3f", 4.28, 0); add(g, ring(0.65, 0.2, 10, 24).rotateX(Math.PI / 2), M("#f2a81d"), 0, 3.35); add(g, box(0.4, 1, 0.15), M("#f2a81d"), 0.4, 2.85, 0.72); } })],
  ["聖誕裝", brick({ shirt: "#d3202a", legs: "#d3202a", skis: "#19975c", hat: (g) => { add(g, cyl(0.76, 0.76, 0.26), WHITE, 0, 4.36); const h = add(g, cone(0.66, 1.4), M("#d3202a"), 0.22, 5.05); h.rotation.z = -0.4; add(g, ball(0.23), WHITE, 0.55, 5.72); add(g, ball(0.48), WHITE, 0, 3.45, 0.45).scale.set(1.3, 0.8, 0.8); front(g, "#f2bd1d", 0.4, 0.3, 0, 1.75); } })],
  ["雪場救難隊", brick({ shirt: "#d92b2b", legs: "#14161c", skis: "#d92b2b", hat: (g) => { helmet("#d92b2b")(g); front(g, "#ffffff", 0.7, 0.22, 0, 2.7); front(g, "#ffffff", 0.22, 0.7, 0, 2.7); add(g, box(0.5, 0.15, 0.1), WHITE, 0, 4.55, 0.68); add(g, box(0.15, 0.45, 0.1), WHITE, 0, 4.55, 0.68); } })],
  ["熊貓帽", brick({ shirt: "#f4f6f9", legs: "#14161c", arms: "#14161c", hat: (g) => { dome(g, 0.8, WHITE, 4.12, 0, 0.45); for (const s of [-1, 1]) add(g, ball(0.3), DARK, s * 0.58, 4.82, 0); for (const s of [-1, 1]) add(g, ball(0.1), DARK, s * 0.25, 4.55, 0.66).scale.set(1.5, 1, 0.6); } })],
  ["忍者裝", brick({ shirt: "#22252e", legs: "#22252e", belt: "#d92b2b", skis: "#d92b2b", hat: (g) => { const c = gloss("#22252e"); dome(g, 0.76, c, 4.05, 0, 0.48); stud(g, c, 4.9); add(g, cyl(0.72, 0.72, 0.45), c, 0, 3.55); add(g, ring(0.73, 0.09, 8, 28).rotateX(Math.PI / 2), gloss("#d92b2b"), 0, 4.22); rod(g, [-0.9, 1.9, -0.65], [0.95, 3.9, -0.65], 0.09, gloss("#9aa3ad")); } })],
  ["太空人", brick({ shirt: "#eef0f4", legs: "#eef0f4", belt: "#9aa3ad", skin: "#ffcf1f", skis: "#2a62c4", hat: (g) => { add(g, ball(1.02), new THREE.MeshLambertMaterial({ color: "#bfe4ff", transparent: true, opacity: 0.3, depthWrite: false }), 0, 3.95); add(g, ring(0.82, 0.13, 10, 28).rotateX(Math.PI / 2), gloss("#eef0f4"), 0, 3.32); add(g, box(1, 1.4, 0.55), gloss("#9aa3ad"), 0, 2.75, -0.8); front(g, "#2a62c4", 0.55, 0.4, 0, 2.8); } })],
  ["積木單板手", brick({ shirt: "#f2801d", legs: "#232a36", board: "#2ad0c8", hat: (g) => { beanie(g, "#14161c", 4.28, 0, "#14161c"); add(g, box(1.05, 0.34, 0.25), gloss("#7ee081"), 0, 3.98, 0.68); } })],
  ["單板・紫衣毛帽", boarder({ shirt: "#9b3d96", legs: "#6b7280", hat: (g) => { beanie(g, "#14161c", 4.28, 0, "#14161c"); goggles(g, "#7ee081"); } })],
  ["單板・全罩安全帽", boarder({ shirt: "#f2a81d", legs: "#232a36", board: "#14161c", stripe: "#f2a81d", hat: (g) => { dome(g, 0.82, gloss("#f4f6f9"), 4.12, 0, 0.52); stud(g, gloss("#f4f6f9"), 4.95); goggles(g, "#e5127d"); } })],
  ["單板・連帽外套", boarder({ shirt: "#5c6b3f", legs: "#c9b48a", board: "#e4651c", hat: (g) => { const c = M("#5c6b3f"); add(g, ball(0.82), c, 0, 4.05, -0.22); add(g, ring(0.74, 0.22, 10, 28), c, 0, 3.95, 0.22); goggles(g, "#39b6e8"); } })],
  ["單板・長馬尾女生", boarder({ shirt: "#ff7fa8", legs: "#f4f6f9", board: "#8a5cd1", hat: (g) => { const h = hair(g, "#6b4226"); rod(g, [0, 4.35, -0.65], [0.35, 3.6, -1.15], 0.24, h); rod(g, [0.35, 3.6, -1.15], [0.55, 2.7, -1.15], 0.16, h); add(g, ring(0.72, 0.09, 8, 28).rotateX(Math.PI / 2), M("#2ad0c8"), 0, 4.3); } })],
  ["單板・小熊裝", boarder({ shirt: "#a56a3a", legs: "#a56a3a", board: "#19975c", hat: (g) => { const f = M("#a56a3a"); dome(g, 0.82, f, 4.1, 0, 0.45); for (const s of [-1, 1]) { add(g, ball(0.3), f, s * 0.6, 4.82, 0); add(g, ball(0.15), M("#f3ddc0"), s * 0.6, 4.82, 0.24); } front(g, "#f3ddc0", 0.9, 0.85, 0, 2.45); } })],
  ["單板・兔耳帽背包", boarder({ shirt: "#7ec8e3", legs: "#2b3a66", board: "#ffcc33", stripe: "#e23b3f", hat: (g) => { dome(g, 0.76, WHITE, 4.14, 0); for (const s of [-1, 1]) { rod(g, [s * 0.3, 4.75, 0], [s * 0.6, 5.7, -0.05], 0.18, WHITE); rod(g, [s * 0.33, 4.9, 0.16], [s * 0.56, 5.55, 0.12], 0.07, M("#ff9ab5")); } add(g, box(1.2, 1.3, 0.6), M("#e23b3f"), 0, 2.6, -0.85); goggles(g, "#f29a1f"); } })],
  ["單板・壓刃噴雪", boarder({ shirt: "#1f6fd1", legs: "#14161c", board: "#e23b3f", hat: (g) => { helmet("#14161c")(g); goggles(g, "#f29a1f"); } }, moved(0.32, 0.45, true))],
  ["單板・空中跳躍", boarder({ shirt: "#e23b3f", legs: "#232a36", board: "#f2c318", stripe: "#14161c", hat: (g) => { beanie(g, "#f2c318", 4.28, 0, "#14161c"); goggles(g, "#39b6e8"); } }, moved(0.22, 0.65))],
];

// Merged and coloured: solid parts, and any see-through ones (a helmet bubble).
export function bake(build) {
  const group = build();
  // A snowboard runs along the way it travels, its rider standing across it.
  if (group.userData.board) group.rotation.y = Math.PI / 2 - 0.4;
  group.updateMatrixWorld(true);
  const solid = [];
  const clear = [];
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    geometry.deleteAttribute("uv");
    const { r, g, b } = mesh.material.color;
    const count = geometry.attributes.position.count;
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3));
    (mesh.material.transparent ? clear : solid).push(geometry);
  });
  return { solid: mergeGeometries(solid), clear: clear.length ? mergeGeometries(clear) : null };
}
