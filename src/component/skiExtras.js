import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Night-skiing floodlights: a pole with a warm lamp head at each spot.
export function floodlights(scene, spots, { place }) {
  if (!spots.length) return;
  const poles = [];
  const lamps = [];
  for (const [x, z] of spots) {
    const foot = place(x, z);
    poles.push(new THREE.CylinderGeometry(0.3, 0.45, 13, 6).translate(foot.x, foot.y + 6, foot.z));
    lamps.push(new THREE.BoxGeometry(2.2, 1.1, 1.2).translate(foot.x, foot.y + 12.8, foot.z));
  }
  scene.add(new THREE.Mesh(mergeGeometries(poles), new THREE.MeshLambertMaterial({ color: "#4a5464" })));
  scene.add(new THREE.Mesh(mergeGeometries(lamps), new THREE.MeshBasicMaterial({ color: "#ffd45e" })));
  [...poles, ...lamps].forEach((geometry) => geometry.dispose());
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
