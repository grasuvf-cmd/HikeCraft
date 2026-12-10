import * as THREE from 'three';
import type { Atlas } from './atlas';

/** World material: turns the mesher's light channels into brightness. `userData.uSky` is the day/night sky-light multiplier (0-1). */
export function makeLitMaterial(atlas: Atlas, opts: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true, ...opts });
  m.userData.uSky = { value: 1 };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSky = m.userData.uSky;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSky;')
      .replace('#include <color_fragment>', `
        float lightLevel = max(vColor.r * uSky, vColor.g);               // 0..1 = light 0..15
        float brightness = max(pow(0.8, 15.0 * (1.0 - lightLevel)), 0.035); // ~20% darker per light level, like the original
        diffuseColor.rgb *= brightness * vColor.b;                       // b = face shade x ambient occlusion`);
  };
  return m;
}

/** Unlit-by-the-engine material for entities (drops): plain vertex shading, dimmed by time of day through `color`. */
export function makeFlatMaterial(atlas: Atlas): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true, alphaTest: 0.5 });
}
