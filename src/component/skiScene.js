import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { paintTrees, treeCell, treeMaterial, treePatch } from "./frostTrees";

export const LEVEL_COLORS = { easy: "#17a75a", hard: "#e23b3f", expert: "#14161c" };
const DATA_URL = `${import.meta.env.BASE_URL}ski-map/greenpia-3d.json`;
const MASK_URL = `${import.meta.env.BASE_URL}ski-map/greenpia-3d-mask.png`;
// Heights are stretched a little so a small hill still reads as one.
const RISE = 1.35;
const HAZE = "#d6e3ef";

// The same woods every visit.
const random = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

const loadImage = (url) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`cannot load ${url}`));
  image.src = url;
});

export async function createSkiScene(holder, { onPick }) {
  const [data, maskImage] = await Promise.all([
    fetch(DATA_URL).then((response) => {
      if (!response.ok) throw new Error(`${response.status} ${DATA_URL}`);
      return response.json();
    }),
    loadImage(MASK_URL),
  ]);
  const { width, depth } = data;
  const base = Math.min(...data.heights);
  // The hill is drawn about every 13 m: finer is more than a phone can turn
  // smoothly. Runs and trees sit on this same surface.
  const cols = Math.round(width / 13) + 1;
  const rows = Math.round(depth / 13) + 1;
  const heights = Array.from({ length: cols * rows }, (_, i) => {
    const fx = ((i % cols) / (cols - 1)) * (data.cols - 1.001);
    const fz = (Math.floor(i / cols) / (rows - 1)) * (data.rows - 1.001);
    const at = (row, col) => data.heights[row * data.cols + col];
    const c = Math.floor(fx);
    const row = Math.floor(fz);
    const top = at(row, c) * (1 - fx + c) + at(row, c + 1) * (fx - c);
    const low = at(row + 1, c) * (1 - fx + c) + at(row + 1, c + 1) * (fx - c);
    return top * (1 - fz + row) + low * (fz - row);
  });

  // Ground height under a point given in metres from the north-west corner.
  const ground = (x, z) => {
    const fx = THREE.MathUtils.clamp((x / width) * (cols - 1), 0, cols - 1.001);
    const fz = THREE.MathUtils.clamp((z / depth) * (rows - 1), 0, rows - 1.001);
    const c = Math.floor(fx);
    const r = Math.floor(fz);
    const tx = fx - c;
    const tz = fz - r;
    const at = (row, col) => heights[row * cols + col];
    const top = at(r, c) * (1 - tx) + at(r, c + 1) * tx;
    const low = at(r + 1, c) * (1 - tx) + at(r + 1, c + 1) * tx;
    return ((top * (1 - tz) + low * tz - base) / 10) * RISE;
  };
  const place = (x, z, lift = 0) => new THREE.Vector3(x - width / 2, ground(x, z) + lift, z - depth / 2);

  const reader = document.createElement("canvas");
  reader.width = maskImage.width;
  reader.height = maskImage.height;
  const readerContext = reader.getContext("2d", { willReadFrequently: true });
  readerContext.drawImage(maskImage, 0, 0);
  const mask = readerContext.getImageData(0, 0, reader.width, reader.height).data;
  const masked = (x, z) => {
    const i = Math.min(reader.width - 1, Math.max(0, Math.floor((x / width) * reader.width)));
    const j = Math.min(reader.height - 1, Math.max(0, Math.floor((z / depth) * reader.height)));
    const at = (j * reader.width + i) * 4;
    return mask[at] > 80 || mask[at + 1] > 80;
  };

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  const sharp = Math.min(window.devicePixelRatio, 2);
  const moving = Math.min(window.devicePixelRatio, 1.25);
  renderer.setPixelRatio(sharp);
  const labels = document.createElement("div");
  labels.className = "ski3d-labels";
  holder.append(renderer.domElement, labels);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE, 2200, 5200);
  scene.add(new THREE.HemisphereLight("#f4f8ff", "#7f93ad", 2.1));
  const sun = new THREE.DirectionalLight("#fff1dc", 1.5);
  sun.position.set(-1, 0.75, 0.55);
  scene.add(sun);

  // Trees everywhere the ground is not cleared.
  const next = random(20261225);
  const trees = [];
  const SPACING = 13;
  for (let z = SPACING; z < depth - SPACING; z += SPACING) {
    for (let x = SPACING; x < width - SPACING; x += SPACING) {
      const tx = x + (next() - 0.5) * SPACING;
      const tz = z + (next() - 0.5) * SPACING;
      const size = 15 + next() * 10;
      // Firs grow in stands among the broadleaves.
      const fir = Math.sin(tx / 130) + Math.cos(tz / 95) + next() * 1.4 > 2.2;
      if ([[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].some(([dx, dz]) => masked(tx + dx, tz + dz))) continue;
      trees.push({ x: tx, z: tz, size, kind: fir ? "fir" : "broadleaf" });
    }
  }

  // Low brush where the woods meet open snow.
  const around = (x, z, r) => [[r, 0], [-r, 0], [0, r], [0, -r]].some(([dx, dz]) => masked(x + dx, z + dz));
  const brush = [];
  for (let z = 6; z < depth - 6; z += 6) {
    for (let x = 6; x < width - 6; x += 6) {
      const bx = x + (next() - 0.5) * 6;
      const bz = z + (next() - 0.5) * 6;
      const size = 5 + next() * 4;
      if (masked(bx, bz) || around(bx, bz, 2) || !around(bx, bz, 9)) continue;
      brush.push({ x: bx, z: bz, size, kind: "bush" });
    }
  }

  // The ground: snow, a shade darker under the woods, with a shadow per tree.
  const skin = document.createElement("canvas");
  skin.width = 1024;
  skin.height = Math.round((1024 * depth) / width);
  const pen = skin.getContext("2d");
  const scale = skin.width / width;
  pen.fillStyle = "#cbd8e8";
  pen.fillRect(0, 0, skin.width, skin.height);
  const tint = (channel, color, blur) => {
    const layer = document.createElement("canvas");
    layer.width = reader.width;
    layer.height = reader.height;
    const context = layer.getContext("2d");
    const pixels = context.createImageData(layer.width, layer.height);
    const [r, g, b] = color;
    for (let i = 0; i < pixels.data.length; i += 4) pixels.data.set([r, g, b, mask[i + channel]], i);
    context.putImageData(pixels, 0, 0);
    pen.filter = `blur(${blur}px)`;
    pen.drawImage(layer, 0, 0, skin.width, skin.height);
    pen.filter = "none";
  };
  tint(0, [250, 252, 255], 4);
  pen.fillStyle = "rgba(64, 90, 126, 0.15)";
  for (const tree of trees) {
    pen.beginPath();
    pen.ellipse((tree.x + 4) * scale, (tree.z - 2) * scale, tree.size * 0.36 * scale, tree.size * 0.2 * scale, -0.5, 0, Math.PI * 2);
    pen.fill();
  }
  tint(1, [110, 119, 133], 0);
  for (const area of data.areas) {
    pen.beginPath();
    area.points.forEach(([x, z]) => pen.lineTo(x * scale, z * scale));
    pen.closePath();
    pen.fillStyle = area.color;
    pen.fill();
  }
  const texture = new THREE.CanvasTexture(skin);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const terrain = new THREE.PlaneGeometry(width, depth, cols - 1, rows - 1);
  terrain.rotateX(-Math.PI / 2);
  const positions = terrain.attributes.position;
  for (let i = 0; i < positions.count; i += 1) positions.setY(i, ((heights[i] - base) / 10) * RISE);
  terrain.computeVertexNormals();
  scene.add(new THREE.Mesh(terrain, new THREE.MeshLambertMaterial({ map: texture })));

  // The cut sides of the block, so its edge does not look like paper.
  const rim = [];
  const edge = (count, point) => {
    for (let i = 0; i < count - 1; i += 1) {
      const a = point(i / (count - 1));
      const b = point((i + 1) / (count - 1));
      const under = (v) => new THREE.Vector3(v.x, -60, v.z);
      rim.push(a, under(a), b, b, under(a), under(b));
    }
  };
  edge(cols, (t) => place(t * width, 0));
  edge(cols, (t) => place(width * (1 - t), depth));
  edge(rows, (t) => place(0, depth * (1 - t)));
  edge(rows, (t) => place(width, depth * t));
  scene.add(new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(rim), new THREE.MeshBasicMaterial({ color: "#8fa5bd", side: THREE.DoubleSide })));

  const pictures = paintTrees(next);
  pictures.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const frost = treeMaterial(pictures);
  const PATCHES = 4;
  const patches = Array.from({ length: PATCHES * PATCHES }, () => []);
  for (const tree of [...trees, ...brush]) {
    const at = place(tree.x, tree.z, -0.5);
    patches[Math.floor((tree.z / depth) * PATCHES) * PATCHES + Math.floor((tree.x / width) * PATCHES)]
      .push({ x: at.x, y: at.y, z: at.z, size: tree.size, cell: treeCell(tree.kind, next) });
  }
  for (const list of patches) if (list.length) scene.add(treePatch(list, frost));

  // Buildings from their footprints: walls, and a roof slab in their colour.
  const block = (points, from, to, color) => {
    const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x - width / 2, depth / 2 - z)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: to - from, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2).translate(0, from, 0);
    scene.add(new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color })));
  };
  for (const { points, height, wall, roof } of data.buildings) {
    const floor = Math.min(...points.map(([x, z]) => ground(x, z)));
    block(points, floor - 2, floor + height, wall);
    block(points, floor + height, floor + height + 2, roof);
  }
  // Cabins: timber walls, a door and lit windows, and a pitched roof under snow.
  const timber = new THREE.MeshLambertMaterial({ color: "#8a5a37" });
  const doorWood = new THREE.MeshLambertMaterial({ color: "#3f2a1d" });
  const glass = new THREE.MeshBasicMaterial({ color: "#ffd577" });
  for (const hut of data.huts) {
    const { width: w, depth: d } = hut;
    const cabin = new THREE.Group();
    const add = (geometry, material) => cabin.add(new THREE.Mesh(geometry, material));
    const box = (bw, bh, bd, x, y, z) => new THREE.BoxGeometry(bw, bh, bd).translate(x, y, z);
    const gable = (span, rise, length, y) => {
      const shape = new THREE.Shape([new THREE.Vector2(-span / 2, 0), new THREE.Vector2(span / 2, 0), new THREE.Vector2(0, rise)]);
      return new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false }).translate(0, y, -length / 2);
    };
    add(box(w, 7, d, 0, 2.5, 0), timber);
    add(gable(w, 5, d, 6), timber);
    // Two roof slabs that overhang the walls, meeting at the ridge.
    const slope = Math.atan2(5, w / 2);
    const run = Math.hypot(w / 2, 5) + 1.6;
    const roof = new THREE.MeshLambertMaterial({ color: hut.roof });
    for (const side of [-1, 1]) {
      const slab = new THREE.BoxGeometry(run, 1.1, d + 2.4).rotateZ(-side * slope)
        .translate(side * ((run / 2) * Math.cos(slope) - 0.1), 11.5 - (run / 2) * Math.sin(slope), 0);
      add(slab, roof);
    }
    add(box(2.6, 4.2, 0.4, 0, 2.6, d / 2), doorWood);
    for (const x of [-w * 0.3, w * 0.3]) add(box(2.2, 2, 0.4, x, 3.6, d / 2), glass);
    for (const x of [-w / 2, w / 2]) add(box(0.4, 2, 2.6, x, 3.6, 0), glass);
    cabin.position.copy(place(hut.at[0], hut.at[1]));
    // Door toward the viewer of the opening picture.
    cabin.rotation.y = THREE.MathUtils.degToRad(24);
    scene.add(cabin);
  }
  // Snow escalators: a dark belt with yellow treads.
  const belt = new THREE.MeshLambertMaterial({ color: "#232b38" });
  const tread = new THREE.MeshLambertMaterial({ color: "#f2c230" });
  for (const [[ax, az], [bx, bz]] of data.carpets) {
    const steps = 9;
    for (let i = 0; i < steps; i += 1) {
      const from = place(ax + ((bx - ax) * i) / steps, az + ((bz - az) * i) / steps, 1.2);
      const to = place(ax + ((bx - ax) * (i + 1)) / steps, az + ((bz - az) * (i + 1)) / steps, 1.2);
      const piece = new THREE.Group();
      piece.add(
        new THREE.Mesh(new THREE.BoxGeometry(5, 0.8, from.distanceTo(to)), belt),
        new THREE.Mesh(new THREE.BoxGeometry(4, 0.4, 0.9).translate(0, 0.5, 0), tread),
      );
      piece.position.copy(from).lerp(to, 0.5);
      piece.lookAt(to);
      scene.add(piece);
    }
  }

  const rope = new THREE.MeshLambertMaterial({ color: "#d8332c" });
  for (const [[ax, az], [bx, bz]] of data.ropes) {
    const steps = 6;
    for (let i = 0; i < steps; i += 1) {
      const from = place(ax + ((bx - ax) * i) / steps, az + ((bz - az) * i) / steps, 2);
      const to = place(ax + ((bx - ax) * (i + 1)) / steps, az + ((bz - az) * (i + 1)) / steps, 2);
      const piece = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, from.distanceTo(to)), rope);
      piece.position.copy(from).lerp(to, 0.5);
      piece.lookAt(to);
      scene.add(piece);
    }
  }

  const lineMaterials = [];
  const line = (points, color, linewidth, order, dashed = false) => {
    const geometry = new LineGeometry();
    geometry.setPositions(points.flatMap((p) => [p.x, p.y, p.z]));
    const material = new LineMaterial({ color, linewidth, transparent: true, depthWrite: false, dashed, dashSize: 12, gapSize: 7 });
    lineMaterials.push(material);
    const mesh = new Line2(geometry, material);
    if (dashed) mesh.computeLineDistances();
    mesh.renderOrder = order;
    scene.add(mesh);
    return mesh;
  };
  // A path laid on the snow, in steps short enough to follow the ground.
  const drape = (points) => points.slice(1).flatMap(([x, z], i) => {
    const [ax, az] = points[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(x - ax, z - az) / 6));
    return Array.from({ length: steps + (i === points.length - 2 ? 1 : 0) }, (_, s) =>
      place(ax + ((x - ax) * s) / steps, az + ((z - az) * s) / steps, 3.5));
  });

  const tags = [];
  const tag = (text, anchor, priority, extra) => {
    const element = document.createElement(extra.course ? "button" : "span");
    element.className = `ski3d-label${extra.course ? "" : extra.place ? " is-place" : " is-lift"}`;
    element.textContent = text;
    if (extra.course) {
      element.type = "button";
      element.style.setProperty("--dot", extra.color);
      element.addEventListener("click", () => onPick(extra.course));
    }
    labels.append(element);
    tags.push({ element, anchor, priority, course: extra.course, size: null });
  };

  const runs = data.runs.map((run) => {
    const points = drape(run.points);
    const color = LEVEL_COLORS[run.level];
    const rimLine = line(points, "#ffffff", 7, 1, run.dashed);
    const core = line(points, color, 4, 2, run.dashed);
    if (run.label) tag(run.course, points[Math.floor((points.length - 1) * run.label)], 1, { course: run.course, color });
    return { course: run.course, rim: rimLine, core };
  });

  // Every mast, arm and chair, merged so the lifts cost two draws, not 200.
  const steelParts = [];
  const seatParts = [];
  const set = (geometry, position, turn) => geometry.rotateY(turn).translate(position.x, position.y, position.z);
  for (const lift of data.lifts) {
    const vertices = lift.points.map(([x, z]) => new THREE.Vector2(x, z));
    const lengths = vertices.slice(1).map((v, i) => v.distanceTo(vertices[i]));
    const total = lengths.reduce((sum, n) => sum + n, 0);
    const along = (distance) => {
      let i = 0;
      while (i < lengths.length - 1 && distance > lengths[i]) distance -= lengths[i++];
      const at = vertices[i].clone().lerp(vertices[i + 1], Math.min(1, distance / lengths[i]));
      const way = vertices[i + 1].clone().sub(vertices[i]).normalize();
      return { at, side: new THREE.Vector2(-way.y, way.x), turn: Math.atan2(way.x, way.y) };
    };
    const spans = Math.ceil(total / 75);
    const towers = Array.from({ length: spans + 1 }, (_, i) => along((total * i) / spans));
    for (const { at, turn } of towers) {
      const foot = place(at.x, at.y);
      steelParts.push(
        set(new THREE.CylinderGeometry(0.9, 1.3, 15, 5).translate(0, 6.5, 0), foot, 0),
        set(new THREE.BoxGeometry(9, 1.2, 1.4).translate(0, 14, 0), foot, turn),
      );
    }
    for (const offset of [-3.8, 3.8]) {
      const cable = towers.map(({ at, side }) => place(at.x, at.y).add(new THREE.Vector3(side.x * offset, 14.6 * 1, side.y * offset)));
      line(cable, "#2b3440", 1.3, 3);
      const curve = (distance) => {
        const span = total / spans;
        const i = Math.min(spans - 1, Math.floor(distance / span));
        return cable[i].clone().lerp(cable[i + 1], distance / span - i);
      };
      for (let d = offset > 0 ? 12 : 28; d < total; d += 34) {
        const hook = curve(d);
        const { turn } = along(d);
        steelParts.push(set(new THREE.BoxGeometry(0.5, 4.5, 0.5).translate(0, -2.2, 0), hook, turn));
        seatParts.push(set(new THREE.BoxGeometry(3.6, 1.6, 1.6).translate(0, -4.8, 0), hook, turn));
      }
    }
    const middle = along(total / 2).at;
    tag(lift.name, place(middle.x, middle.y, 20), 2, {});
  }

  for (const [parts, color] of [[steelParts, "#3b4654"], [seatParts, "#d8412f"]]) {
    scene.add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ color })));
    parts.forEach((part) => part.dispose());
  }

  for (const { at: [x, z], name, up, priority } of data.places) {
    tag(name, place(x, z, up), priority, { place: true });
  }

  // Look up the hill from the base side, as the resort's own map does.
  const spots = [...data.runs.flatMap((run) => run.points), ...data.places.map((spot) => spot.at)].map(([x, z]) => place(x, z));
  const middle = new THREE.Box3().setFromPoints(spots).getCenter(new THREE.Vector3());
  const camera = new THREE.PerspectiveCamera(36, 1, 10, 12000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = true;
  controls.screenSpacePanning = false;
  controls.minDistance = 130;
  controls.maxDistance = 4200;
  controls.maxPolarAngle = 1.3;

  const HEADING = THREE.MathUtils.degToRad(24);
  const POLAR = THREE.MathUtils.degToRad(48);
  // Stand just far enough back that every run is in the picture.
  const frame = () => {
    controls.target.copy(middle);
    const from = new THREE.Vector3().setFromSphericalCoords(1, POLAR, HEADING);
    let distance = 900;
    for (; distance < 4000; distance += 60) {
      camera.position.copy(from).multiplyScalar(distance).add(middle);
      camera.lookAt(middle);
      camera.updateMatrixWorld();
      if (spots.every((spot) => {
        const seen = spot.clone().project(camera);
        return Math.abs(seen.x) < 0.94 && seen.y < 0.72 && seen.y > -0.74;
      })) break;
    }
    controls.update();
  };

  let queued = 0;
  let picked = null;
  const draw = () => {
    queued = 0;
    renderer.render(scene, camera);
    // The compass needle in the toolbar follows the view.
    holder.parentElement.style.setProperty("--north", `${controls.getAzimuthalAngle()}rad`);
    const { clientWidth: w, clientHeight: h } = holder;
    const taken = [];
    const order = [...tags].sort((a, b) => (b.course === picked) - (a.course === picked) || a.priority - b.priority);
    for (const item of order) {
      const { element, anchor, course } = item;
      const seen = anchor.clone().project(camera);
      let x = ((seen.x + 1) / 2) * w;
      const y = ((1 - seen.y) / 2) * h;
      element.classList.toggle("is-picked", Boolean(course) && course === picked);
      element.style.display = "";
      item.size ||= [element.offsetWidth, element.offsetHeight];
      const halfW = item.size[0] / 2;
      const tall = item.size[1];
      const onScreen = x >= 0 && x <= w;
      x = THREE.MathUtils.clamp(x, halfW + 4, Math.max(halfW + 4, w - halfW - 4));
      // Above its spot; if another tag is there, try stacking higher or below.
      const top = [y - tall - 4, y - tall * 2 - 8, y + 6].find((candidate) =>
        !taken.some((t) => x - halfW < t.right && x + halfW > t.left && candidate < t.bottom && candidate + tall > t.top));
      if (seen.z > 1 || top === undefined || !onScreen || y < 0 || y > h) {
        element.style.display = "none";
        continue;
      }
      taken.push({ left: x - halfW, right: x + halfW, top, bottom: top + tall });
      element.style.transform = `translate(${Math.round(x - halfW)}px, ${Math.round(top)}px)`;
    }
  };
  const redraw = () => { queued ||= requestAnimationFrame(draw); };
  controls.addEventListener("change", redraw);
  controls.addEventListener("start", () => { renderer.setPixelRatio(moving); redraw(); });
  controls.addEventListener("end", () => { renderer.setPixelRatio(sharp); redraw(); });

  let framed = false;
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = holder;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    lineMaterials.forEach((material) => material.resolution.set(w, h));
    if (!framed) { framed = true; frame(); }
    redraw();
  };
  const watcher = new ResizeObserver(resize);
  watcher.observe(holder);
  resize();

  // In the page, an upward swipe still scrolls; full screen takes every finger.
  const setFull = (full) => {
    renderer.domElement.style.touchAction = full ? "none" : "pan-y";
  };
  setFull(false);

  return {
    setFull,
    reset: () => { frame(); redraw(); },
    // Close in on the foot of the hill, where the buildings and carpets are.
    foot() {
      const [x, z] = data.carpets[1][0];
      controls.target.copy(place(x + 18, z + 8));
      camera.position.setFromSphericalCoords(holder.clientWidth < 600 ? 430 : 300, THREE.MathUtils.degToRad(46), HEADING).add(controls.target);
      controls.update();
      redraw();
    },
    zoom(factor) {
      const offset = camera.position.clone().sub(controls.target);
      offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance));
      camera.position.copy(controls.target).add(offset);
      controls.update();
      redraw();
    },
    faceNorth() {
      camera.position.sub(controls.target).applyAxisAngle(camera.up, -controls.getAzimuthalAngle()).add(controls.target);
      controls.update();
      redraw();
    },
    highlight(course) {
      picked = course;
      for (const run of runs) {
        const on = run.course === course;
        run.core.material.linewidth = on ? 7 : 4;
        run.rim.material.linewidth = on ? 12 : 7;
        run.core.material.opacity = run.rim.material.opacity = course && !on ? 0.35 : 1;
      }
      redraw();
    },
    dispose() {
      cancelAnimationFrame(queued);
      watcher.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        object.geometry?.dispose();
        object.material?.dispose?.();
      });
      texture.dispose();
      pictures.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      labels.remove();
    },
  };
}
