// Lightweight CPU particle pools rendered as soft point sprites.
import * as THREE from 'three';

const VERT = /* glsl */`
attribute float aSize; attribute vec4 aColor; attribute float aShape;
varying vec4 vColor; varying float vShape;
uniform float uScale;
#include <fog_pars_vertex>
void main(){
  vColor = aColor; vShape = aShape;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(-mvPosition.z, 0.1);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
varying vec4 vColor; varying float vShape;
uniform vec3 uLight;
#include <fog_pars_fragment>
void main(){
  vec2 p = gl_PointCoord - 0.5;
  float r = length(p);
  float a;
  if (vShape < 0.5) a = smoothstep(0.5, 0.05, r);           // soft puff
  else if (vShape < 1.5) { // 4-point sparkle
    float s = max(0.0, 1.0 - abs(p.x) * 9.0) * smoothstep(0.5, 0.0, abs(p.y)) + max(0.0, 1.0 - abs(p.y) * 9.0) * smoothstep(0.5, 0.0, abs(p.x));
    a = clamp(s + smoothstep(0.18, 0.0, r), 0.0, 1.0);
  } else if (vShape < 2.5) a = smoothstep(0.5, 0.38, r);    // hard dot (snow/sparks)
  else { a = step(r, 0.5) * step(abs(p.x), 0.18) + step(r, 0.5) * step(abs(p.y), 0.32) * 0.0 + smoothstep(0.5,0.3,r)*0.0; a = smoothstep(0.5, 0.2, max(abs(p.x)*2.2, abs(p.y))); } // confetti rect
  if (a * vColor.a < 0.01) discard;
  gl_FragColor = vec4(vColor.rgb * uLight, a * vColor.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class ParticlePool {
  constructor(scene, max, additive = false) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.shape = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max);
    this.s1 = new Float32Array(max);
    this.a0 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aShape = new THREE.BufferAttribute(this.shape, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aColor', this.aCol);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aShape', this.aShape);
    this.uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 400 }, uLight: { value: new THREE.Color(1, 1, 1) } }]);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, fog: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 5 : 4;
    scene.add(this.points);
    this.active = 0;
  }

  emit(o) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
    const p = o.pos, v = o.vel || { x: 0, y: 0, z: 0 };
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v.x; this.vel[i * 3 + 1] = v.y; this.vel[i * 3 + 2] = v.z;
    const c = o.color || { r: 1, g: 1, b: 1 };
    this.col[i * 4] = c.r; this.col[i * 4 + 1] = c.g; this.col[i * 4 + 2] = c.b; this.col[i * 4 + 3] = o.alpha ?? 1;
    this.a0[i] = o.alpha ?? 1;
    this.s0[i] = o.size ?? 1; this.s1[i] = o.sizeEnd ?? o.size ?? 1;
    this.size[i] = this.s0[i];
    this.life[i] = this.maxLife[i] = o.life ?? 1;
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.shape[i] = o.shape ?? 0;
  }

  update(dt) {
    const n = this.max;
    for (let i = 0; i < n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.col[i * 4 + 3] = 0; this.size[i] = 0; continue; }
      const t = 1 - this.life[i] / this.maxLife[i];
      const dr = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= dr; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * dr - this.grav[i] * dt; this.vel[i * 3 + 2] *= dr;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      const fadeIn = Math.min(1, t * 8);
      this.col[i * 4 + 3] = this.a0[i] * fadeIn * (1 - t) * (1 - t * 0.2);
    }
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSize.needsUpdate = true; this.aShape.needsUpdate = true;
  }

  setScale(h) { this.uniforms.uScale.value = h * 0.9; }
}

export class Particles {
  constructor(scene, quality) {
    const mul = quality === 'low' ? 0.5 : 1;
    this.soft = new ParticlePool(scene, Math.floor(2400 * mul), false);
    this.glow = new ParticlePool(scene, Math.floor(1000 * mul), true);
    this.weather = new ParticlePool(scene, Math.floor(1400 * mul), false);
  }
  update(dt) { this.soft.update(dt); this.glow.update(dt); this.weather.update(dt); }
  setScale(h) { this.soft.setScale(h); this.glow.setScale(h); this.weather.setScale(h); }
  // tint unlit puffs by the scene's light level so dust never glows at dusk
  setLight(k) { this.soft.uniforms.uLight.value.setScalar(k * 0.86); this.weather.uniforms.uLight.value.setScalar(Math.max(k, 0.55)); }

  dust(pos, vel, color, size = 1.4, life = 1.4) {
    this.soft.emit({ pos, vel, color, size, sizeEnd: size * 2.6, life, alpha: 0.55, gravity: -0.15, drag: 1.4 });
  }
  smoke(pos, vel, size = 0.5) {
    this.soft.emit({ pos, vel, color: { r: 0.32, g: 0.3, b: 0.3 }, size, sizeEnd: size * 4, life: 1.1, alpha: 0.35, gravity: -0.6, drag: 1.2 });
  }
  spark(pos, vel, color = { r: 3, g: 1.8, b: 0.6 }) {
    this.glow.emit({ pos, vel, color, size: 0.18, sizeEnd: 0.05, life: 0.5 + Math.random() * 0.3, alpha: 1, gravity: 9, drag: 0.6, shape: 2 });
  }
  sparkle(pos, color = { r: 0.6, g: 2.2, b: 2.4 }, size = 0.7) {
    this.glow.emit({ pos, vel: { x: 0, y: 0.25, z: 0 }, color, size, sizeEnd: 0.05, life: 0.9, alpha: 1, shape: 1 });
  }
  burst(pos, color, count = 20, speed = 4, size = 0.3, shape = 3) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * 0.9 + 0.3;
      this.soft.emit({ pos, vel: { x: Math.cos(a) * speed * Math.cos(e) * Math.random(), y: Math.sin(e) * speed * (0.7 + Math.random() * 0.6), z: Math.sin(a) * speed * Math.cos(e) * Math.random() },
        color: Array.isArray(color) ? color[i % color.length] : color, size, sizeEnd: size * 0.6, life: 1.2 + Math.random() * 0.8, alpha: 1, gravity: 6, drag: 1.2, shape });
    }
  }
  splash(pos, vel) {
    this.soft.emit({ pos, vel, color: { r: 0.85, g: 0.95, b: 0.95 }, size: 0.5, sizeEnd: 1.2, life: 0.8, alpha: 0.7, gravity: 7, drag: 0.8 });
  }
}
