// Stylised "hand-painted" materials: vertex colours + world-space grunge noise,
// optional wind sway, ground speckles and soft wrap lighting.
import * as THREE from 'three';

export const globalUniforms = {
  uTime: { value: 0 },
  uWind: { value: 1 },
  uSnow: { value: 0 },
};

const NOISE_GLSL = /* glsl */`
varying vec3 vWPos;
float h31(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(h31(i+vec3(0,0,0)),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;

const cache = new Map();

/**
 * opts: { color, roughness, metalness, grunge, grungeScale, wind, ground, flat, emissive, emissiveIntensity,
 *         transparent, opacity, side, vertexColors, wrap }
 */
export function painted(opts = {}) {
  const key = JSON.stringify(opts);
  if (cache.has(key) && !opts.unique) return cache.get(key);
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color ?? 0xffffff,
    roughness: opts.roughness ?? 0.88,
    metalness: opts.metalness ?? 0.0,
    vertexColors: opts.vertexColors ?? true,
    flatShading: !!opts.flat,
    transparent: !!opts.transparent,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
  });
  const grunge = opts.grunge ?? 0.14;
  const gscale = opts.grungeScale ?? 1.4;
  const wind = opts.wind ?? 0;
  const ground = !!opts.ground;
  const wrap = opts.wrap ?? 0.35;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = globalUniforms.uTime;
    shader.uniforms.uWindAmt = globalUniforms.uWind;
    shader.uniforms.uSnow = globalUniforms.uSnow;
    if (opts.noFlip) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\nuniform float uTime;\nuniform float uWindAmt;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      ${wind > 0 ? `
      {
        vec3 origin = vec3(0.0);
        #ifdef USE_INSTANCING
          origin = (instanceMatrix * vec4(0.0,0.0,0.0,1.0)).xyz;
        #endif
        origin = (modelMatrix * vec4(origin,1.0)).xyz;
        float hgt = max(position.y, 0.0);
        float ph = origin.x * 0.21 + origin.z * 0.17;
        float sway = sin(uTime * 1.6 + ph) * 0.6 + sin(uTime * 3.1 + ph * 1.7) * 0.25;
        float gust = 0.5 + 0.5 * sin(uTime * 0.37 + origin.x * 0.01);
        transformed.x += sway * ${wind.toFixed(3)} * hgt * hgt * (0.6 + gust) * uWindAmt;
        transformed.z += cos(uTime * 1.3 + ph) * ${(wind * 0.5).toFixed(3)} * hgt * hgt * uWindAmt;
      }` : ''}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      {
        vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        vWPos = (modelMatrix * wp).xyz;
      }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nuniform float uSnow;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float n = vnoise(vWPos * ${gscale.toFixed(3)}) * 0.6 + vnoise(vWPos * ${(gscale * 3.7).toFixed(3)}) * 0.4;
        diffuseColor.rgb *= mix(${(1 - grunge).toFixed(3)}, ${(1 + grunge * 0.55).toFixed(3)}, n);
        ${ground ? `
        float sp = vnoise(vec3(vWPos.xz * 0.55, 3.1));
        float sp2 = vnoise(vec3(vWPos.xz * 2.3, 7.7));
        diffuseColor.rgb *= 1.0 - 0.10 * smoothstep(0.62, 0.68, sp) - 0.06 * smoothstep(0.7, 0.74, sp2);
        float big = vnoise(vec3(vWPos.xz * 0.045, 1.3));
        diffuseColor.rgb *= mix(0.92, 1.06, big);
        ` : ''}
      }`)
      // soft wrap lighting for a painterly terminator
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>`);
    if (wrap > 0) {
      const chunk = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
        'vec3 irradiance = dotNL * directLight.color;',
        `vec3 irradiance = dotNL * directLight.color;
         float wrapNL = saturate((dot(geometryNormal, directLight.direction) + ${wrap.toFixed(3)}) / ${(1 + wrap).toFixed(3)});
         vec3 wrapIrradiance = wrapNL * directLight.color;`).replace(
        'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
        'reflectedLight.directDiffuse += wrapIrradiance * diffuseBRDF * ( 1.0 - F );');
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', chunk);
    }
  };
  mat.customProgramCacheKey = () => 'painted' + key;
  if (!opts.unique) cache.set(key, mat);
  return mat;
}

// Basic unlit glow material (lenses, lamps)
export function glow(color, intensity = 2.5) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), toneMapped: false, fog: true });
}

export const M = {
  get std() { return painted({}); },
  get metal() { return painted({ roughness: 0.55, metalness: 0.35, grunge: 0.2 }); },
  get rubber() { return painted({ roughness: 0.95, grunge: 0.08 }); },
  get glass() { return painted({ roughness: 0.18, metalness: 0.2, grunge: 0.04 }); },
  get foliage() { return painted({ wind: 0.035, grunge: 0.18, grungeScale: 2.2, wrap: 0.6 }); },
  get grass() { return painted({ wind: 0.42, grunge: 0.2, grungeScale: 0.7, side: THREE.DoubleSide, wrap: 0.8 }); },
  get flatRock() { return painted({ flat: true, grunge: 0.16, grungeScale: 0.9 }); },
  get ground() { return painted({ ground: true, grunge: 0.1, grungeScale: 0.35, roughness: 0.95, wrap: 0.25 }); },
};
