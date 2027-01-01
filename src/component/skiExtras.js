import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// A soft white halo, drawn once and shared by every lamp.
const glowPicture = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const pen = canvas.getContext("2d");
  const fade = pen.createRadialGradient(32, 32, 2, 32, 32, 32);
  fade.addColorStop(0, "rgba(255,255,255,0.8)");
  fade.addColorStop(0.35, "rgba(222,238,255,0.3)");
  fade.addColorStop(1, "rgba(200,225,255,0)");
  pen.fillStyle = fade;
  pen.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
};

// Night-skiing lamps as real hills have them: a tall galvanised pole with an
// eight-sided top carrying four floodlights, each facing its own way and tipped
// down at the snow. Everything of one colour is merged.
export function floodlights(scene, spots, { place }) {
  if (!spots.length) return;
  const steel = [];
  const dark = [];
  const lit = [];
  const halos = [];
  for (const [x, z] of spots) {
    const foot = place(x, z);
    const put = (list, geometry) => list.push(geometry.toNonIndexed().translate(foot.x, foot.y, foot.z));
    put(steel, new THREE.CylinderGeometry(0.2, 0.32, 12, 8).translate(0, 6, 0));
    put(dark, new THREE.BoxGeometry(0.9, 0.5, 0.9).translate(0, 0.2, 0));
    put(dark, new THREE.CylinderGeometry(1.35, 1.35, 0.22, 8).translate(0, 12, 0));
    for (let i = 0; i < 4; i += 1) {
      const turn = (i * Math.PI) / 2 + 0.55;
      const head = (geometry) => geometry.rotateX(0.5).translate(0, 12.7, 1.5).rotateY(turn);
      put(dark, head(new THREE.BoxGeometry(1.5, 1.15, 0.6)));
      put(lit, head(new THREE.PlaneGeometry(1.28, 0.93).translate(0, 0, 0.31)));
      put(steel, head(new THREE.BoxGeometry(1.6, 0.12, 0.7).translate(0, 0.64, 0.08)));
    }
    halos.push(foot.x, foot.y + 12.8, foot.z);
  }
  const parts = [[steel, new THREE.MeshLambertMaterial({ color: "#8f9bab" })],
    [dark, new THREE.MeshLambertMaterial({ color: "#39424f" })],
    [lit, new THREE.MeshBasicMaterial({ color: "#f1f7ff" })]];
  for (const [list, material] of parts) {
    scene.add(new THREE.Mesh(mergeGeometries(list), material));
    list.forEach((geometry) => geometry.dispose());
  }
  const points = new THREE.BufferGeometry();
  points.setAttribute("position", new THREE.Float32BufferAttribute(halos, 3));
  scene.add(new THREE.Points(points, new THREE.PointsMaterial({ map: glowPicture(), size: 15, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
}

// A summit bell hung from a curved post.
export function peakBell(at) {
  const bell = new THREE.Group();
  const iron = new THREE.MeshLambertMaterial({ color: "#2c333f" });
  const brass = new THREE.MeshLambertMaterial({ color: "#c9992e" });
  const add = (geometry, material) => bell.add(new THREE.Mesh(geometry, material));
  add(new THREE.CylinderGeometry(0.3, 0.4, 7, 8).translate(0, 3, 0), iron);
  add(new THREE.BoxGeometry(2.6, 0.35, 0.35).translate(1.2, 6.5, 0), iron);
  add(new THREE.CylinderGeometry(0.45, 1.1, 1.6, 12).translate(2.2, 5.3, 0), brass);
  bell.position.copy(at);
  bell.scale.setScalar(1.3);
  return bell;
}

// A lookout tower: a white shaft with a round glazed room near the top.
export function lookout(at) {
  const tower = new THREE.Group();
  const add = (geometry, color) => tower.add(new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color })));
  add(new THREE.BoxGeometry(12, 9, 12).translate(0, 4, 0), "#c9a27a");
  add(new THREE.CylinderGeometry(2.6, 3.4, 38, 12).translate(0, 27, 0), "#eef1f4");
  add(new THREE.CylinderGeometry(6, 4.5, 3, 16).translate(0, 46, 0), "#dfe4ea");
  add(new THREE.CylinderGeometry(6, 6, 3, 16).translate(0, 49, 0), "#2c4a6e");
  add(new THREE.ConeGeometry(6.4, 3.5, 16).translate(0, 52.2, 0), "#eef1f4");
  add(new THREE.CylinderGeometry(0.2, 0.2, 7, 6).translate(0, 57, 0), "#4a5464");
  tower.position.copy(at);
  return tower;
}
