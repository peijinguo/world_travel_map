import * as THREE from "three";

// The town below a city hill: every house a box under a snowy gable roof, drawn
// as two instanced shapes so that a thousand of them stay light. Each is
// [x, z, length, breadth, turn], metres from the north-west corner.
const WALLS = ["#d8d2c4", "#8f99a8", "#b7a38c", "#5f6b7c", "#e6e9ee", "#9b6b5a"];

export function townHouses(scene, town, { width, depth, ground }) {
  if (!town.length) return;
  const gable = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]);
  const shapes = [
    [new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), "#ffffff"],
    // A ridge along the length, overhanging a little.
    [new THREE.ExtrudeGeometry(gable, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(Math.PI / 2), "#eef3fa"],
  ];
  const [walls, roofs] = shapes.map(([geometry, color]) => {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ color }), town.length);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  town.forEach(([x, z, long, across, turn], i) => {
    const floor = ground(x, z);
    const tall = 3.5 + ((i * 7) % 4);
    dummy.position.set(x - width / 2, floor - 1, z - depth / 2);
    dummy.rotation.set(0, -turn, 0);
    dummy.scale.set(long, tall + 1, across);
    dummy.updateMatrix();
    walls.setMatrixAt(i, dummy.matrix);
    walls.setColorAt(i, color.set(WALLS[(i * 5) % WALLS.length]));
    dummy.position.y = floor + tall;
    dummy.scale.set(long * 1.06, Math.min(4, across * 0.32), across * 1.14);
    dummy.updateMatrix();
    roofs.setMatrixAt(i, dummy.matrix);
  });
}

// Whether a spot is on or beside a house, so that no tree grows there.
export function builtUp(town, cell = 22) {
  const taken = new Set();
  for (const [x, z] of town) {
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) taken.add(`${Math.floor(x / cell) + i},${Math.floor(z / cell) + j}`);
    }
  }
  return (x, z) => taken.has(`${Math.floor(x / cell)},${Math.floor(z / cell)}`);
}
