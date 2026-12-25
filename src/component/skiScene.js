import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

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

const paint = (geometry, color) => {
  const tone = new THREE.Color(color);
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const count = flat.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) tone.toArray(colors, i * 3);
  flat.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  flat.deleteAttribute("uv");
  return flat;
};

// A snow-laden fir and a frosted bare tree, one unit tall. Tens of thousands
// are drawn every frame, so each is only a couple of dozen triangles.
const firShape = () => mergeGeometries([
  paint(new THREE.ConeGeometry(0.3, 0.5, 5, 1, true).translate(0, 0.33, 0), "#4f6663"),
  paint(new THREE.ConeGeometry(0.23, 0.42, 5, 1, true).translate(0, 0.57, 0), "#8ea3a8"),
  paint(new THREE.ConeGeometry(0.15, 0.36, 5, 1, true).translate(0, 0.82, 0), "#e4edf3"),
]);
const frostShape = (next) => {
  const crown = new THREE.IcosahedronGeometry(0.3, 0);
  const points = crown.attributes.position;
  // Lumpy, not a ball: the same corner moves the same way on every face.
  for (let i = 0; i < points.count; i += 1) {
    const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)];
    const swell = 1 + 0.35 * Math.sin(x * 37 + y * 53 + z * 71);
    points.setXYZ(i, x * swell, y * swell * 1.15 + 0.66, z * swell);
  }
  crown.computeVertexNormals();
  return mergeGeometries([
    paint(new THREE.CylinderGeometry(0.03, 0.05, 0.55, 3, 1, true).translate(0, 0.27, 0), "#6d625c"),
    paint(crown, next() > 0.5 ? "#dfe7ee" : "#d3dde6"),
  ]);
};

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
  const SPACING = 11.5;
  for (let z = SPACING; z < depth - SPACING; z += SPACING) {
    for (let x = SPACING; x < width - SPACING; x += SPACING) {
      const tx = x + (next() - 0.5) * SPACING;
      const tz = z + (next() - 0.5) * SPACING;
      const size = 10 + next() * 7;
      const turn = next() * Math.PI * 2;
      // Firs grow in stands among the broadleaves.
      const fir = Math.sin(tx / 130) + Math.cos(tz / 95) + next() * 1.4 > 1.5;
      if ([[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].some(([dx, dz]) => masked(tx + dx, tz + dz))) continue;
      trees.push({ x: tx, z: tz, size, turn, fir });
    }
  }

  // The ground: snow, a shade darker under the woods, with a shadow per tree.
  const skin = document.createElement("canvas");
  skin.width = 1024;
  skin.height = Math.round((1024 * depth) / width);
  const pen = skin.getContext("2d");
  const scale = skin.width / width;
  pen.fillStyle = "#cbd8e6";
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
  pen.fillStyle = "rgba(70, 96, 130, 0.2)";
  for (const tree of trees) {
    pen.beginPath();
    pen.ellipse((tree.x + 3) * scale, (tree.z - 2) * scale, tree.size * 0.34 * scale, tree.size * 0.22 * scale, -0.5, 0, Math.PI * 2);
    pen.fill();
  }
  tint(1, [110, 119, 133], 0);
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

  const dummy = new THREE.Object3D();
  const bark = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const PATCHES = 4;
  for (const [shape, kind] of [[firShape(), true], [frostShape(next), false]]) {
    const patches = Array.from({ length: PATCHES * PATCHES }, () => []);
    for (const tree of trees) {
      if (tree.fir !== kind) continue;
      patches[Math.floor((tree.z / depth) * PATCHES) * PATCHES + Math.floor((tree.x / width) * PATCHES)].push(tree);
    }
    for (const list of patches) {
      if (!list.length) continue;
      const mesh = new THREE.InstancedMesh(shape, bark, list.length);
      list.forEach((tree, i) => {
        dummy.position.copy(place(tree.x, tree.z, -0.5));
        dummy.rotation.set(0, tree.turn, 0);
        dummy.scale.setScalar(tree.size);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.computeBoundingSphere();
      scene.add(mesh);
    }
  }

  for (const [x, z, w, d, h, turn] of data.buildings) {
    const house = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2 - 2, 0), new THREE.MeshLambertMaterial({ color: "#e8d9c4" }));
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 3, 2.5, d + 3).translate(0, h - 1, 0), new THREE.MeshLambertMaterial({ color: h > 12 ? "#2f7a63" : "#9a4a3c" }));
    house.add(walls, roof);
    house.position.copy(place(x, z));
    house.rotation.y = THREE.MathUtils.degToRad(turn);
    scene.add(house);
  }

  const lineMaterials = [];
  const line = (points, color, linewidth, order) => {
    const geometry = new LineGeometry();
    geometry.setPositions(points.flatMap((p) => [p.x, p.y, p.z]));
    const material = new LineMaterial({ color, linewidth, transparent: true, depthWrite: false });
    lineMaterials.push(material);
    const mesh = new Line2(geometry, material);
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
    element.className = `ski3d-label${extra.course ? "" : " is-lift"}`;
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
    const rimLine = line(points, "#ffffff", 7, 1);
    const core = line(points, color, 4, 2);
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

  // Look up the hill from the base side, as the resort's own map does.
  const spots = data.runs.flatMap((run) => run.points.map(([x, z]) => place(x, z)));
  const middle = new THREE.Box3().setFromPoints(spots).getCenter(new THREE.Vector3());
  const camera = new THREE.PerspectiveCamera(36, 1, 10, 12000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = true;
  controls.screenSpacePanning = false;
  controls.minDistance = 250;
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
    zoom(factor) {
      const offset = camera.position.clone().sub(controls.target);
      offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance));
      camera.position.copy(controls.target).add(offset);
      controls.update();
      redraw();
    },
    turn(angle) {
      camera.position.sub(controls.target).applyAxisAngle(camera.up, angle).add(controls.target);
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
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      labels.remove();
    },
  };
}
