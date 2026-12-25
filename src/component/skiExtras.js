import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// A soft warm halo, drawn once and shared by every lamp.
const glowPicture = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const pen = canvas.getContext("2d");
  const fade = pen.createRadialGradient(32, 32, 2, 32, 32, 32);
  fade.addColorStop(0, "rgba(255,226,140,0.85)");
  fade.addColorStop(0.35, "rgba(255,196,80,0.35)");
  fade.addColorStop(1, "rgba(255,180,60,0)");
  pen.fillStyle = fade;
  pen.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
};

// Night-skiing lamps, old lanterns on black posts: a six-sided lit glass in an
// iron cage under a pointed cap. Everything of one colour is merged.
export function floodlights(scene, spots, { place }) {
  if (!spots.length) return;
  const iron = [];
  const glass = [];
  const halos = [];
  for (const [x, z] of spots) {
    const foot = place(x, z);
    const put = (list, geometry) => list.push(geometry.toNonIndexed().translate(foot.x, foot.y, foot.z));
    put(iron, new THREE.CylinderGeometry(0.24, 0.32, 9.6, 6).translate(0, 4.8, 0));
    put(iron, new THREE.CylinderGeometry(0.7, 0.45, 0.3, 6).translate(0, 9.6, 0));
    put(glass, new THREE.CylinderGeometry(0.95, 0.65, 1.8, 6).translate(0, 10.6, 0));
    for (let i = 0; i < 6; i += 1) {
      const turn = (i * Math.PI) / 3;
      put(iron, new THREE.BoxGeometry(0.13, 1.85, 0.13).translate(0, 10.6, 0.83).rotateY(turn));
    }
    put(iron, new THREE.ConeGeometry(1.45, 1.1, 6).translate(0, 12.05, 0));
    put(iron, new THREE.SphereGeometry(0.24, 8, 6).translate(0, 12.75, 0));
    halos.push(foot.x, foot.y + 10.7, foot.z);
  }
  scene.add(new THREE.Mesh(mergeGeometries(iron), new THREE.MeshLambertMaterial({ color: "#232830" })));
  scene.add(new THREE.Mesh(mergeGeometries(glass), new THREE.MeshBasicMaterial({ color: "#ffe9a8" })));
  [...iron, ...glass].forEach((geometry) => geometry.dispose());
  const points = new THREE.BufferGeometry();
  points.setAttribute("position", new THREE.Float32BufferAttribute(halos, 3));
  scene.add(new THREE.Points(points, new THREE.PointsMaterial({ map: glowPicture(), size: 11, transparent: true, depthWrite: false })));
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
