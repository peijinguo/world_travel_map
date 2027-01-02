import * as THREE from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { paintTrees, shadowMaterial, shadowPatch, treeCell, treeMaterial, treePatch } from "./frostTrees";
import { buildRopeTow } from "./skiTow";
import { buildLift, GAUGE } from "./skiLift";
import { clearOf, spaceOut } from "./skiPosts";
import { addSkiers } from "./skiers";
import { addRiders, LONGEST } from "./skiRiders";
import { crowd, liveHill } from "./skiLive";
import { builtUp, townHouses } from "./skiTown";
import { snowGrain } from "./snowGrain";
import { LIMITS, mapGestures } from "./mapGestures";
import { floodlights, lookout, peakBell, nets } from "./skiExtras";
import { flatShapes, snowBelt, surfaceOf } from "./skiGround";
import { house } from "./skiHouse";
import { farMountains, HAZE, sample, skyDome, woodsPicture } from "./skiCountry";

export const LEVEL_COLORS = { easy: "#17a75a", mid: "#9b3d96", hard: "#e23b3f", expert: "#14161c", maroon: "#7d1224", pink: "#e5127d", blue: "#1f5fc4", teal: "#2f8f86" };
// Heights are the survey's own, metre for metre, so every slope is as steep as
// it really is. Only the shading pretends the hill is taller, to show its shape.
const RISE = 1;
const SHADING = 1.9;
// Snow under the woods, and groomed snow in the open.
const FLOOR = "#9ba8bd";
const PISTE = [235, 240, 248];
// Where the sun stands: west-south-west, not high. A hill whose runs face away
// from there, and would lie in shade, names its own with view.sun.
const WEST_SUN = new THREE.Vector3(-0.8, 0.55, 0.35).normalize();
// How far down the picture the view is pushed, to leave room for the sky.
const SKY = 0.17;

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

// resort: whose hill, as in public/ski-map/<resort>-3d.json.
export async function createSkiScene(holder, { resort, onPick, onLive, slopes }) {
  const DATA_URL = `${import.meta.env.BASE_URL}ski-map/${resort}-3d.json`;
  const MASK_URL = `${import.meta.env.BASE_URL}ski-map/${resort}-3d-mask.png`;
  const [data, maskImage] = await Promise.all([
    fetch(DATA_URL).then((response) => {
      if (!response.ok) throw new Error(`${response.status} ${DATA_URL}`);
      return response.json();
    }),
    loadImage(MASK_URL),
  ]);
  const { width, depth } = data;
  // How the first picture is taken, and how finely the hill is drawn: a bigger
  // hill gets wider spacing, so a phone draws about as much of it.
  const view = { heading: 24, spacing: 13, mesh: 13, ...data.view };
  const coarse = view.spacing / 13;
  const SUN = view.sun ? new THREE.Vector3(...view.sun).normalize() : WEST_SUN;
  const big = Math.max(1, Math.hypot(width, depth) / 2600);
  // (A big hill has more heights than can be passed as arguments.)
  const base = data.heights.reduce((low, h) => Math.min(low, h), Infinity);
  // Finer than this is more than a phone can turn smoothly. Runs and trees sit
  // on this same surface.
  const cols = Math.round(width / view.mesh) + 1;
  const rows = Math.round(depth / view.mesh) + 1;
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

  // Decimetres under a point on the hill's own grid.
  const fine = (x, z) => {
    const fx = THREE.MathUtils.clamp((x / width) * (cols - 1), 0, cols - 1.001);
    const fz = THREE.MathUtils.clamp((z / depth) * (rows - 1), 0, rows - 1.001);
    const c = Math.floor(fx);
    const r = Math.floor(fz);
    const tx = fx - c;
    const tz = fz - r;
    const at = (row, col) => heights[row * cols + col];
    const top = at(r, c) * (1 - tx) + at(r, c + 1) * tx;
    const low = at(r + 1, c) * (1 - tx) + at(r + 1, c + 1) * tx;
    return top * (1 - tz) + low * tz;
  };
  // Ground height under a point given in metres from the north-west corner of
  // the hill. Outside it, the coarser country takes over within 200 m.
  const ground = (x, z) => {
    const cx = THREE.MathUtils.clamp(x, 0, width);
    const cz = THREE.MathUtils.clamp(z, 0, depth);
    const away = Math.hypot(x - cx, z - cz);
    let h = fine(cx, cz);
    if (away > 0) h = sample(data.around, x, z) + (h - sample(data.around, cx, cz)) * Math.max(0, 1 - away / 200);
    return ((h - base) / 10) * RISE;
  };
  // How much light a spot catches: slopes turned to the sun and ridges are
  // bright, gullies and the far side dim. It is what gives the hill its shape.
  const relief = (x, z) => {
    const e = 28;
    const nx = (-(ground(x + e, z) - ground(x - e, z)) / (2 * e)) * SHADING;
    const nz = (-(ground(x, z + e) - ground(x, z - e)) / (2 * e)) * SHADING;
    const lit = (nx * SUN.x + SUN.y + nz * SUN.z) / Math.hypot(nx, 1, nz);
    const ridge = ground(x, z) - (ground(x + 90, z) + ground(x - 90, z) + ground(x, z + 90) + ground(x, z - 90)) / 4;
    return THREE.MathUtils.clamp(1 + (lit - SUN.y) * 1.15 + ridge * SHADING * 0.024, 0.58, 1.14);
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
  // One resolution throughout: changing it as a finger lands makes a phone
  // stall just as the gesture starts.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
  const labels = document.createElement("div");
  labels.className = "ski3d-labels";
  holder.append(renderer.domElement, labels);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE, 2400 * big ** 1.5, 14000);
  scene.add(new THREE.HemisphereLight("#e2eaf8", "#737f97", 1.85));
  const sun = new THREE.DirectionalLight("#fff0da", 1.6);
  sun.position.copy(SUN);
  const sky = skyDome();
  scene.add(sky);
  scene.add(sun);

  // Trees everywhere the ground is not cleared or built on.
  const built = builtUp(data.town ?? []);
  const next = random(20261225);
  const trees = [];
  const SPACING = view.spacing;
  for (let z = SPACING; z < depth - SPACING; z += SPACING) {
    for (let x = SPACING; x < width - SPACING; x += SPACING) {
      const tx = x + (next() - 0.5) * SPACING;
      const tz = z + (next() - 0.5) * SPACING;
      const size = (14 + next() ** 1.4 * 13) * (1 + (coarse - 1) * 0.6);
      // Firs grow in stands among the broadleaves.
      const fir = Math.sin(tx / 130) + Math.cos(tz / 95) + next() * 1.4 > 1.35;
      // The woods' edge wanders in and out, not along the ruled line of the cut.
      const wx = tx + Math.sin(tz / 23) * 6 + Math.sin(tz / 61) * 7;
      const wz = tz + Math.cos(tx / 19) * 6 + Math.cos(tx / 53) * 7;
      if (built(tx, tz) || (masked(tx, tz) && masked(wx, wz))) continue;
      if ([[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].filter(([dx, dz]) => masked(wx + dx, wz + dz)).length > 1) continue;
      if (data.runs.some((run) => run.points.some(([px, pz]) => Math.hypot(tx - px, tz - pz) < 9))) continue;
      trees.push({ x: tx, z: tz, size, kind: fir ? "fir" : "broadleaf" });
    }
  }

  // The woods go on past the edge of the hill, thinner and without shadows.
  const WIDE = 21 * coarse;
  // More of them behind the eye's side of the hill, which fills the foreground.
  const south = Math.cos(THREE.MathUtils.degToRad(view.heading)) > 0;
  const [before, after] = south ? [620, 1600] : [1600, 620];
  for (let z = -before; z < depth + after; z += WIDE) {
    for (let x = -720; x < width + 720; x += WIDE) {
      const tx = x + (next() - 0.5) * WIDE;
      const tz = z + (next() - 0.5) * WIDE;
      if (tx > SPACING && tx < width - SPACING && tz > SPACING && tz < depth - SPACING) continue;
      if (built(tx, tz) || Math.sin(tx / 210) + Math.cos(tz / 170) + next() * 1.6 < -0.5) continue;
      const fir = Math.sin(tx / 130) + Math.cos(tz / 95) + next() * 1.4 > 1.35;
      trees.push({ x: tx, z: tz, size: 18 + next() * 11, kind: fir ? "fir" : "broadleaf", outer: true });
    }
  }

  // Low brush where the woods meet open snow.
  const around = (x, z, r) => [[r, 0], [-r, 0], [0, r], [0, -r]].some(([dx, dz]) => masked(x + dx, z + dz));
  const brush = [];
  const BUSH = 9 * coarse;
  for (let z = BUSH; z < depth - BUSH; z += BUSH) {
    for (let x = BUSH; x < width - BUSH; x += BUSH) {
      const bx = x + (next() - 0.5) * 11 * coarse;
      const bz = z + (next() - 0.5) * 11 * coarse;
      const size = 5 + next() * 6;
      if (masked(bx, bz) || around(bx, bz, 2) || !around(bx, bz, 9)) continue;
      brush.push({ x: bx, z: bz, size, kind: "bush" });
    }
  }

  // The ground: snow, a shade darker under the woods, with a shadow per tree.
  const skin = document.createElement("canvas");
  skin.width = Math.min(2048, renderer.capabilities.maxTextureSize);
  skin.height = Math.round((skin.width * depth) / width);
  const pen = skin.getContext("2d");
  const scale = skin.width / width;
  pen.fillStyle = FLOOR;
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
  tint(0, PISTE, 5);
  pen.fillStyle = "rgba(54, 70, 102, 0.18)";
  for (const tree of trees) {
    if (tree.outer) continue;
    pen.beginPath();
    pen.ellipse((tree.x + 4) * scale, (tree.z - 2) * scale, tree.size * 0.36 * scale, tree.size * 0.2 * scale, -0.5, 0, Math.PI * 2);
    pen.fill();
  }
  // One sheet of ground from the hill out into the country: fine over the hill,
  // coarse around it, so there is no edge to see and no crack between the two.
  const { around: country } = data;
  const steps = (from, to, step) => {
    const count = Math.max(1, Math.round((to - from) / step));
    return Array.from({ length: count }, (_, i) => from + ((to - from) * i) / count);
  };
  const xs = [...steps(country.x, 0, 45), ...steps(0, width, width / (cols - 1)), ...steps(width, country.x + country.width, 45), country.x + country.width];
  const zs = [...steps(country.z, 0, 45), ...steps(0, depth, depth / (rows - 1)), ...steps(depth, country.z + country.depth, 45), country.z + country.depth];
  const vertices = [];
  const uvs = [];
  const shades = [];
  for (const z of zs) {
    for (const x of xs) {
      vertices.push(x - width / 2, ground(x, z), z - depth / 2);
      uvs.push((x - country.x) / country.width, 1 - (z - country.z) / country.depth);
      const light = relief(x, z);
      // Shade on snow is blue.
      shades.push(light ** 1.3, light ** 1.16, light);
    }
  }
  const inner = [];
  const outer = [];
  for (let j = 0; j < zs.length - 1; j += 1) {
    for (let i = 0; i < xs.length - 1; i += 1) {
      const a = j * xs.length + i;
      const b = a + xs.length;
      const list = xs[i] > -1 && xs[i + 1] < width + 1 && zs[j] > -1 && zs[j + 1] < depth + 1 ? inner : outer;
      list.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const terrain = new THREE.BufferGeometry();
  terrain.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  terrain.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  terrain.setAttribute("color", new THREE.Float32BufferAttribute(shades, 3));
  terrain.setIndex([...inner, ...outer]);
  terrain.addGroup(0, inner.length, 0);
  terrain.addGroup(inner.length, outer.length, 1);
  terrain.computeVertexNormals();
  const grain = snowGrain(random(7));
  const painted = (canvas) => {
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const material = new THREE.MeshLambertMaterial({ map, vertexColors: true });
    snowGrain.apply(material, grain);
    return material;
  };
  const snow = painted(skin);
  // The hill's picture covers only the hill's part of the sheet.
  snow.map.repeat.set(country.width / width, country.depth / depth);
  snow.map.offset.set(country.x / width, 1 - (country.z + country.depth) / depth);
  const woods = painted(woodsPicture(country, { width, depth, built, floor: FLOOR, next: random(11), size: Math.min(2048, renderer.capabilities.maxTextureSize) }));
  scene.add(new THREE.Mesh(terrain, [snow, woods]));
  scene.add(farMountains(data.far, country, { width, depth, base, rise: RISE, next: random(3) }));

  // Roads, parking and the play areas are shapes of their own laid on the
  // snow, not paint on the ground picture, so their edges stay sharp close up.
  flatShapes(scene, data, { width, depth, ground });
  const surface = surfaceOf(data);

  const pictures = paintTrees(next);
  pictures.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const frost = treeMaterial(pictures);
  const PATCHES = 7;
  const reach = { x: -740, z: -before - 20, w: width + 1480, d: depth + before + after + 40 };
  // Patches of light and shade through the woods.
  const mottle = (x, z) => (Math.sin(x / 71 + Math.sin(z / 53) * 2) + Math.cos(z / 88 + x / 190)) * 0.06;
  const patches = Array.from({ length: PATCHES * PATCHES }, () => []);
  for (const tree of [...trees, ...brush]) {
    const at = place(tree.x, tree.z, -0.5);
    if (tree.outer) at.y -= 1.5;
    const column = THREE.MathUtils.clamp(Math.floor(((tree.x - reach.x) / reach.w) * PATCHES), 0, PATCHES - 1);
    const row = THREE.MathUtils.clamp(Math.floor(((tree.z - reach.z) / reach.d) * PATCHES), 0, PATCHES - 1);
    const tone = relief(tree.x, tree.z) + mottle(tree.x, tree.z) + (next() - 0.5) * 0.14;
    patches[row * PATCHES + column]
      .push({ x: at.x, y: at.y, z: at.z, size: tree.kind === "broadleaf" ? tree.size * 1.12 : tree.size, cell: treeCell(tree.kind, next), tone, outer: tree.outer });
  }
  // Shade falls away from the sun.
  const SHADE = (view.sun ? new THREE.Vector2(-SUN.x, -SUN.z) : new THREE.Vector2(0.87, -0.48)).normalize();
  const shade = shadowMaterial(pictures);
  const shadows = new THREE.Group();
  scene.add(shadows);
  for (const list of patches) {
    if (!list.length) continue;
    const near = list.filter((tree) => !tree.outer);
    for (const tree of near) {
      const rise = (dx, dz) => ground(tree.x + width / 2 + dx, tree.z + depth / 2 + dz) - tree.y - 0.5;
      const length = tree.size * 0.8;
      const half = tree.size * 0.67;
      tree.along = [SHADE.x * length, rise(SHADE.x * length, SHADE.y * length), SHADE.y * length];
      tree.across = [-SHADE.y * half, rise(-SHADE.y * half / 2, SHADE.x * half / 2) * 2, SHADE.x * half];
    }
    if (near.length) shadows.add(shadowPatch(near, shade));
    scene.add(treePatch(list, frost));
  }

  townHouses(scene, data.town ?? [], { width, depth, ground });
  nets(scene, data.nets ?? [], { place });
  floodlights(scene, data.lamps ?? [], { place, runs: data.runs.map((run) => run.points), heading: view.heading });
  for (const [x, z] of data.bells ?? []) scene.add(peakBell(place(x, z)));
  for (const [x, z] of data.towers ?? []) scene.add(lookout(place(x, z)));
  for (const building of data.buildings) scene.add(house(building, { ground, width, depth }));
  // Cabins: timber walls, a door and lit windows, and a pitched roof under snow.
  const timber = new THREE.MeshLambertMaterial({ color: "#8a5a37" });
  const doorWood = new THREE.MeshLambertMaterial({ color: "#3f2a1d" });
  const glass = new THREE.MeshBasicMaterial({ color: "#ffd577" });
  const cabins = data.huts.map((hut) => {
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
    return { cabin, at: hut.at, radius: Math.max(w, d) / 2 + 2 };
  });
  // Snow escalators: rubber belts lying on the snow.
  for (const ends of data.carpets) snowBelt(scene, ends, { place });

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
      place(ax + ((x - ax) * s) / steps, az + ((z - az) * s) / steps, 2.5));
  });


  const tags = [];
  const tag = (text, anchor, priority, extra) => {
    const element = document.createElement(extra.course ? "button" : "span");
    element.className = `ski3d-label${extra.course ? "" : extra.place ? " is-place" : " is-lift"}`;
    element.textContent = extra.course ? text.replace(/・?コース$/, "") : text;
    // A run the official map letters shows the letter in the run's colour, in place of the dot.
    if (extra.code) {
      const code = document.createElement("strong");
      code.textContent = extra.code;
      element.classList.add("has-code");
      element.prepend(code);
    }
    if (extra.course) {
      element.type = "button";
      element.style.setProperty("--dot", extra.color);
      element.addEventListener("click", () => onPick(extra.course));
      if (slopes[extra.course]) {
        const slope = document.createElement("b");
        slope.textContent = `${slopes[extra.course]}°`;
        element.append(slope);
      }
    }
    labels.append(element);
    tags.push({ element, anchor, priority, course: extra.course, size: null });
  };

  const runs = data.runs.map((run) => {
    const points = drape(run.points);
    const color = run.color ?? LEVEL_COLORS[run.level];
    const rimLine = line(points, "#ffffff", 7, 1, run.dashed);
    const core = line(points, color, 3.4, 2, run.dashed);
    rimLine.visible = false;
    if (run.label) tag(run.course, points[Math.floor((points.length - 1) * run.label)], 1, { course: run.course, color, code: run.code });
    return { course: run.course, rim: rimLine, core, path: points };
  });

  // What the official feed says is running right now.
  const live = liveHill(resort, data.lifts.map((lift) => lift.name));
  const busy = crowd();
  const carriers = [];
  const posts = (data.lamps ?? []).map(([x, z]) => {
    const foot = place(x, z);
    return [foot.x, foot.z, 0.35];
  });
  for (const lift of data.lifts) {
    const { middle, tick, ride, posts: towers } = (lift.kind === "rope" ? buildRopeTow : buildLift)(scene, lift.points, { place, line, kind: lift.kind, cabin: lift.cabin ?? resort, moving: live.running.has(lift.name), boards: lift.boards });
    if (tick) carriers.push({ tick, kind: lift.kind ?? "pair", ride });
    posts.push(...towers);
    tag(lift.name, place(middle.x, middle.y, 20), 2, {});
  }
  const clear = clearOf(posts);
  // A station hut standing where people board is moved behind the station, as
  // seen in the opening picture, and clear of the cables.
  const boarding = carriers.flatMap(({ ride }) => (ride ? [ride.bottom, ride.top] : []));
  const facing = THREE.MathUtils.degToRad(view.heading);
  for (const hut of cabins) {
    const x = hut.at[0] - width / 2;
    const z = hut.at[1] - depth / 2;
    const near = boarding.find((station) => Math.hypot(x - station.at.x, z - station.at.y) <= hut.radius + 9);
    if (!near) continue;
    const spots = [0, -0.5, 0.5, -1, 1, -1.5, 1.5].map((turn) => {
      const far = hut.radius + 16;
      return [near.at.x - Math.sin(facing + turn) * far, near.at.y - Math.cos(facing + turn) * far];
    });
    // How far a spot is from a station's two cables.
    const room = ([px, pz]) => Math.min(...boarding.map(({ at, way, out }) => {
      if (Math.abs((px - at.x) * way.x + (pz - at.y) * way.y) > 40) return Infinity;
      const side = (px - at.x) * out.x + (pz - at.y) * out.y;
      return side > 0 ? side : Math.max(0, -side - 2 * GAUGE);
    }));
    const spot = spots.find((s) => room(s) > hut.radius + 1) ?? spots[0];
    hut.at = [spot[0] + width / 2, spot[1] + depth / 2];
    hut.cabin.position.copy(place(...hut.at));
  }
  const footprints = [
    ...cabins.map(({ at, radius }) => [...at, radius]),
    ...data.buildings.map(({ points }) => {
      const [cx, cz] = [0, 1].map((i) => points.reduce((sum, point) => sum + point[i], 0) / points.length);
      return [cx, cz, Math.max(...points.map(([x, z]) => Math.hypot(x - cx, z - cz)))];
    }),
    ...data.carpets.flatMap(([[ax, az], [bx, bz]]) => Array.from({ length: 9 }, (_, i) =>
      [ax + ((bx - ax) * i) / 8, az + ((bz - az) * i) / 8, 4])),
  ];
  const { move: moveLifts, queues, feet } = addRiders(scene, carriers, {
    busy: busy.level,
    clear,
    // Scene coordinates are measured from the middle of the hill.
    ground: (x, z) => ground(x + width / 2, z + depth / 2),
    // Huts and buildings, which a queue must not run through.
    blocked: (x, z) => footprints.some(([cx, cz, radius]) => Math.hypot(x + width / 2 - cx, z + depth / 2 - cz) < radius),
  });
  // Skiers coming down also go round where gondolas are left at the top. (Their
  // routes already keep out of where lifts are boarded.)
  const boardings = carriers.flatMap(({ kind, ride }) => (kind === "gondola" && ride ? [ride.top] : []))
    .map(({ at, out }) => [at.x + out.x * 2, at.y + out.y * 2, 6]);
  const clearSkiers = clearOf([...posts, ...boardings]);
  const skiers = addSkiers(scene, data.runs.flatMap((run, i) => (live.skiable(run.course) ? [runs[i].path] : [])), {
    busy: busy.level,
    next: random(5),
    queues,
    clear: clearSkiers,
    ground: (x, z) => ground(x + width / 2, z + depth / 2),
  });
  onLive?.({
    state: live.state,
    updatedAt: live.updatedAt,
    opens: live.opens,
    running: live.running.size,
    lifts: data.lifts.length,
    // What carries skiers here, by name: chairs and cabins, rope tows, or both.
    carries: [["纜車", (lift) => lift.kind !== "rope"], ["拖繩", (lift) => lift.kind === "rope"]]
      .flatMap(([word, is]) => (data.lifts.some(is) ? [word] : [])),
    crowd: live.state === "open" ? busy.word : null,
  });

  for (const { at: [x, z], name, up, priority } of data.places) {
    tag(name, place(x, z, up), priority, { place: true });
  }

  // Look up the hill from the base side, as the resort's own map does.
  const spots = [...data.runs.flatMap((run) => run.points), ...data.places.map((spot) => spot.at)].map(([x, z]) => place(x, z));
  const middle = new THREE.Box3().setFromPoints(spots).getCenter(new THREE.Vector3());
  const camera = new THREE.PerspectiveCamera(42, 1, 10, 32000);
  // Room to stand back from a hill that is much wider than a phone.
  const farthest = LIMITS.far * big * 1.6;
  const haze = { near: scene.fog.near, far: scene.fog.far };
  let moving = false;
  let queued = 0;
  const redraw = () => { queued ||= requestAnimationFrame(draw); };
  const hands = mapGestures(holder, camera, {
    ground: (x, z) => ground(x + width / 2, z + depth / 2),
    bounds: { x: width / 2, z: depth / 2 },
    onChange: redraw,
    onActive: (active) => { moving = active; redraw(); },
    far: farthest,
  });
  const { state } = hands;

  const HEADING = THREE.MathUtils.degToRad(view.heading);
  // A hill with a ridge in front of it is looked at from higher up.
  const POLAR = THREE.MathUtils.degToRad(view.polar ?? 55);
  // Stand just far enough back that every run is in the picture.
  const frame = () => {
    Object.assign(state, { polar: POLAR, heading: HEADING });
    const away = new THREE.Vector3(-Math.sin(HEADING), 0, -Math.cos(HEADING));
    const seen = new THREE.Vector3();
    for (state.distance = view.near ?? 800; state.distance < farthest; state.distance += 60) {
      state.target.copy(middle);
      let across = 0;
      let top = 0;
      let bottom = 0;
      // Slide along the ground until the hill sits a little below the middle,
      // then see whether all of it is in.
      for (let pass = 0; pass < 6; pass += 1) {
        camera.position.setFromSphericalCoords(state.distance, POLAR, HEADING).add(state.target);
        camera.lookAt(state.target);
        camera.updateMatrixWorld();
        across = 0;
        top = -9;
        bottom = 9;
        for (const spot of spots) {
          seen.copy(spot).project(camera);
          across = Math.max(across, Math.abs(seen.x));
          top = Math.max(top, seen.y);
          bottom = Math.min(bottom, seen.y);
        }
        state.target.addScaledVector(away, ((top + bottom) / 2 - 0.02) * state.distance * 0.3);
      }
      if (across < 1.08 && top < 0.62 && bottom > -0.76) break;
    }
    hands.apply();
  };

  let picked = null;
  // The clock of the cars and skiers. Figures grow as the view draws back, or
  // they would vanish.
  let seconds = 0;
  const animate = () => {
    // Queues are enlarged less than the skiers, to stay in proportion with the chairs.
    const far = THREE.MathUtils.clamp(state.distance / 270, 1, 8);
    const queue = Math.min(LONGEST, far);
    moveLifts(seconds, queue);
    skiers?.move(seconds, far, queue);
    spaceOut([{ feet, give: 0.001, widest: 2 }, { feet: skiers?.feet ?? [], give: 1, widest: 3.5 }], clearSkiers, (x, z) => surface(x + width / 2, z + depth / 2));
  };
  function draw() {
    queued = 0;
    animate();
    // Shade is too small to see from far off, and costs a phone to draw.
    shadows.visible = !moving && state.distance < 1000;
    sky.position.copy(camera.position);
    // From far back the haze starts beyond the hill, not on it.
    scene.fog.near = Math.max(haze.near, state.distance * 0.85);
    scene.fog.far = Math.max(haze.far, state.distance * 2.4);
    renderer.render(scene, camera);
    // The compass needle in the toolbar follows the view.
    holder.parentElement.style.setProperty("--north", `${state.heading}rad`);
    const { clientWidth: w, clientHeight: h } = holder;
    // No name goes under the buttons or the legend.
    const view = holder.getBoundingClientRect();
    const taken = Array.from(holder.parentElement.querySelectorAll(".ski3d-tools button, .ski3d-zoom button, .ski3d-legend, .ski3d-live"), (node) => {
      const box = node.getBoundingClientRect();
      return { left: box.left - view.left, right: box.right - view.left, top: box.top - view.top, bottom: box.bottom - view.top };
    });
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
      // Lifts and facilities are named only once the view has come close.
      const onScreen = x >= 0 && x <= w && (item.priority < 2 || (item.priority < 4 ? state.distance < 800 : state.distance < 330));
      x = THREE.MathUtils.clamp(x, halfW + 4, Math.max(halfW + 4, w - halfW - 4));
      // Above its spot; if another tag is there, try stacking higher or below,
      // and for a run (never to be left out if it can be helped) to one side.
      const rises = [y - tall - 4, y - tall * 2 - 8, y + 6];
      if (course) rises.push(y - tall * 3 - 12, y + tall + 10);
      const shifts = course ? [0, -halfW - 14, halfW + 14] : [0];
      let top;
      for (const shift of shifts) {
        const at = THREE.MathUtils.clamp(x + shift, halfW + 4, Math.max(halfW + 4, w - halfW - 4));
        top = rises.find((candidate) =>
          !taken.some((t) => at - halfW < t.right && at + halfW > t.left && candidate < t.bottom && candidate + tall > t.top));
        if (top !== undefined) { x = at; break; }
      }
      if (seen.z > 1 || top === undefined || !onScreen || y < 0 || y > h) {
        element.style.display = "none";
        continue;
      }
      taken.push({ left: x - halfW, right: x + halfW, top, bottom: top + tall });
      element.style.transform = `translate(${Math.round(x - halfW)}px, ${Math.round(top)}px)`;
    }
  }

  let framed = false;
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = holder;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    // An upright phone gets a wider lens, so the whole hill and a strip of
    // sky fit without standing far off.
    camera.fov = w / h < 0.8 ? 52 : 42;
    camera.setViewOffset(w, h, 0, -Math.round(h * SKY), w, h);
    lineMaterials.forEach((material) => material.resolution.set(w, h));
    if (!framed) { framed = true; frame(); }
    redraw();
  };
  const watcher = new ResizeObserver(resize);
  watcher.observe(holder);
  resize();

  // In the page, an upward swipe still scrolls; full screen takes every finger.
  const setFull = (full) => hands.setEmbedded(!full);
  setFull(false);

  // Only a hill with something moving keeps drawing, and only while it is on
  // screen. Every frame the screen offers, unless the phone cannot keep up:
  // then every other one. Names are placed when the view moves.
  let playing = 0;
  let last = 0;
  let previous = 0;
  let pace = 16;
  let halved = false;
  let onScreen = true;
  const play = (now) => {
    playing = requestAnimationFrame(play);
    const gap = Math.min(50, now - previous);
    previous = now;
    if (!onScreen) { last = now; return; }
    if (!halved) {
      pace += (gap - pace) * 0.02;
      halved = pace > 24;
    } else if (now - last < 30) return;
    seconds += Math.min(0.1, (now - last) / 1000);
    last = now;
    if (queued) return;
    animate();
    renderer.render(scene, camera);
  };
  const seen = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; });
  seen.observe(holder);
  if (carriers.length || skiers) playing = requestAnimationFrame(play);

  return {
    setFull,
    reset: () => frame(),
    faceNorth() {
      state.heading = 0;
      hands.apply();
    },
    // Close in on the foot of the hill, where the buildings and carpets are.
    foot() {
      const [x, z] = view.foot ?? [data.carpets[1][0][0] + 18, data.carpets[1][0][1] + 8];
      const distance = view.footDistance ?? 300;
      state.target.copy(place(x, z));
      Object.assign(state, { distance: holder.clientWidth < 600 ? distance + 130 : distance, polar: THREE.MathUtils.degToRad(57), heading: HEADING });
      hands.apply();
    },
    zoom: (factor) => hands.zoom(factor),
    highlight(course) {
      picked = course;
      for (const run of runs) {
        const on = run.course === course;
        run.core.material.linewidth = on ? 6 : 3.4;
        run.rim.material.linewidth = 10;
        run.rim.visible = on;
        run.core.material.opacity = course && !on ? 0.35 : 1;
      }
      redraw();
    },
    dispose() {
      cancelAnimationFrame(queued);
      cancelAnimationFrame(playing);
      seen.disconnect();
      watcher.disconnect();
      hands.dispose();
      scene.traverse((object) => {
        object.geometry?.dispose();
        for (const material of [object.material].flat()) {
          material?.map?.dispose();
          material?.dispose?.();
        }
      });
      pictures.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      labels.remove();
    },
  };
}
