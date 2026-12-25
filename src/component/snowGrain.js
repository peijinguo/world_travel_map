import * as THREE from "three";

// Wind ripples and grain in the snow: a small tiling noise laid over the
// ground at two sizes, so it still has a surface when seen from close up.
export function snowGrain(next) {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const lattice = (cells) => {
    const values = Array.from({ length: cells * cells }, next);
    const at = (x, y) => values[(y % cells) * cells + (x % cells)];
    const ease = (t) => t * t * (3 - 2 * t);
    return (u, v) => {
      const x = Math.floor(u * cells);
      const y = Math.floor(v * cells);
      const tx = ease(u * cells - x);
      const ty = ease(v * cells - y);
      return (at(x, y) * (1 - tx) + at(x + 1, y) * tx) * (1 - ty) + (at(x, y + 1) * (1 - tx) + at(x + 1, y + 1) * tx) * ty;
    };
  };
  const octaves = [[lattice(8), 0.5], [lattice(32), 0.3], [lattice(96), 0.2]];
  for (let i = 0; i < size * size; i += 1) {
    const value = octaves.reduce((sum, [noise, weight]) => sum + noise((i % size) / size, Math.floor(i / size) / size) * weight, 0);
    data.set([value * 255, value * 255, value * 255, 255], i * 4);
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

snowGrain.apply = (material, texture) => {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grain = { value: texture };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGround;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround = position.xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D grain;\nvarying vec2 vGround;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        float ripple = texture2D(grain, vGround * vec2(1.0 / 90.0, 1.0 / 55.0)).r - 0.5;
        float fleck = texture2D(grain, vGround / 17.0).r - 0.5;
        diffuseColor.rgb *= 1.0 + ripple * 0.16 + fleck * 0.1;`);
  };
};
