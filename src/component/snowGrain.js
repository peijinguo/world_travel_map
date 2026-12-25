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
  const value = Float32Array.from({ length: size * size }, (_, i) =>
    octaves.reduce((sum, [noise, weight]) => sum + noise((i % size) / size, Math.floor(i / size) / size) * weight, 0));
  // Red: the grain. Green and blue: how it climbs eastward and southward over a
  // few texels, worked out once here so the snow costs a phone little to light.
  const REACH = 9;
  for (let i = 0; i < size * size; i += 1) {
    const x = i % size;
    const y = Math.floor(i / size);
    const east = value[y * size + ((x + REACH) % size)] - value[i];
    const south = value[((y + REACH) % size) * size + x] - value[i];
    data.set([value[i] * 255, (0.5 + east) * 255, (0.5 + south) * 255, 255], i * 4);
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
      .replace("#include <common>", `#include <common>
        uniform sampler2D grain;
        varying vec2 vGround;
        // Which way a drift leans here: wind drifts some tens of metres long,
        // stretched across the wind, and small ripples on them.
        vec2 lean(vec2 at, vec2 size, float reach) {
          return (texture2D(grain, at / size).gb - 0.5) / reach;
        }`)
      .replace("#include <map_fragment>", `#include <map_fragment>
        float fleck = texture2D(grain, vGround / 11.0).r - 0.5;
        diffuseColor.rgb *= 1.0 + fleck * 0.035;`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        vec2 slope = lean(vGround, vec2(170.0, 100.0), 6.0) * 3.0 + lean(vGround.yx + 37.0, vec2(60.0, 44.0), 2.5) * 0.45;
        normal = normalize(normal - (viewMatrix * vec4(slope.x, 0.0, slope.y, 0.0)).xyz);`);
  };
};
