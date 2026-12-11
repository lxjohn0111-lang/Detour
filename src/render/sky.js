// Sky dome + region-blended atmosphere (fog, light colours, sun direction).
import * as THREE from 'three';
import { clamp, lerp } from '../core/util.js';

// Atmosphere presets per region (hazy, painterly palettes).
export const ATMOS = {
  dust:    { zenith: '#c9a48e', horizon: '#f0c6a4', fog: '#e7b996', fogDensity: 0.0042, sun: '#ffe2bf', sunI: 3.38, hemiSky: '#ffd9bc', hemiGround: '#8a5a43', hemiI: 0.71, clouds: 0.35 },
  turbine: { zenith: '#9fd3df', horizon: '#dff1ea', fog: '#d4ebe4', fogDensity: 0.0034, sun: '#fff4dc', sunI: 3.64, hemiSky: '#e3f5f5', hemiGround: '#9a7550', hemiI: 0.68, clouds: 0.55 },
  flood:   { zenith: '#8fc4c6', horizon: '#c9e2d8', fog: '#bcd9cf', fogDensity: 0.0052, sun: '#f6f1df', sunI: 2.99, hemiSky: '#d4ecea', hemiGround: '#4f6b5c', hemiI: 0.74, clouds: 0.7 },
  frost:   { zenith: '#a9d7e2', horizon: '#e4f4f6', fog: '#d6ecf0', fogDensity: 0.0068, sun: '#f4fbff', sunI: 2.86, hemiSky: '#eaf7fb', hemiGround: '#9fb6bd', hemiI: 0.84, clouds: 0.8 },
  rift:    { zenith: '#c7b9a4', horizon: '#e6d6bb', fog: '#d9c7a7', fogDensity: 0.0048, sun: '#ffe8c4', sunI: 3.12, hemiSky: '#f2e2c6', hemiGround: '#7a6142', hemiI: 0.68, clouds: 0.4 },
  spire:   { zenith: '#b7a7b0', horizon: '#dccbc8', fog: '#cdbab6', fogDensity: 0.0056, sun: '#ffe1d0', sunI: 2.86, hemiSky: '#ead8d4', hemiGround: '#5d4a4a', hemiI: 0.65, clouds: 0.5 },
};

const SKY_VERT = /* glsl */`varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`;
const SKY_FRAG = /* glsl */`
uniform vec3 uZenith, uHorizon, uSunDir, uSunColor; uniform float uTime, uClouds, uNight;
varying vec3 vDir;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p*=2.03; a*=.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -1.0, 1.0);
  float t = pow(clamp(h, 0.0, 1.0), 0.55);
  vec3 col = mix(uHorizon, uZenith, t);
  col = mix(col, uHorizon * 0.92, clamp(-h * 4.0, 0.0, 1.0));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunColor * (pow(sd, 6.0) * 0.18 + pow(sd, 64.0) * 0.35 + pow(sd, 900.0) * 2.5);
  // soft painterly clouds on a dome plane
  if (h > 0.01) {
    vec2 uv = d.xz / (h + 0.18) * 1.6 + vec2(uTime * 0.004, uTime * 0.0015);
    float c = fbm(uv * 1.2);
    float m = smoothstep(0.55 - uClouds * 0.18, 0.85, c) * smoothstep(0.0, 0.25, h);
    vec3 cc = mix(uHorizon * 1.08, vec3(1.0), 0.45) + uSunColor * pow(sd, 3.0) * 0.15;
    col = mix(col, cc, m * 0.55 * uClouds);
  }
  col *= mix(1.0, 0.35, uNight);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const ENV_FRAG = /* glsl */`
uniform vec3 uZenith, uHorizon, uGround, uSunDir, uSunColor; varying vec3 vDir;
void main(){ vec3 d = normalize(vDir); float h = d.y;
  vec3 col = h > 0.0 ? mix(uHorizon, uZenith, pow(h, 0.6)) : mix(uHorizon, uGround, pow(-h, 0.5));
  float sd = max(dot(d, uSunDir), 0.0); col += uSunColor * (pow(sd, 32.0) * 2.0 + pow(sd, 4.0) * 0.25);
  gl_FragColor = vec4(col, 1.0); }`;

export class Atmosphere {
  constructor(scene, quality, renderer) {
    this.renderer = renderer;
    if (renderer) {
      this.pmrem = new THREE.PMREMGenerator(renderer);
      this.envUniforms = { uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() } };
      this.envScene = new THREE.Scene();
      this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({ uniforms: this.envUniforms, vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`, fragmentShader: ENV_FRAG, side: THREE.BackSide })));
      this.envTimer = 0;
      this.envRT = null;
    }
    this.scene = scene;
    this.quality = quality;
    this.uniforms = {
      uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.3).normalize() }, uSunColor: { value: new THREE.Color() },
      uTime: { value: 0 }, uClouds: { value: 0.5 }, uNight: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: true });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    scene.add(this.dome);

    this.fog = new THREE.FogExp2(0xe7b996, 0.004);
    scene.fog = this.fog;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x886644, 1.1);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = true;
    const ss = quality === 'high' ? 2048 : quality === 'med' ? 1536 : 1024;
    this.sun.shadow.mapSize.set(ss, ss);
    const ext = quality === 'low' ? 45 : 60;
    const sc = this.sun.shadow.camera;
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = 400;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 3;
    sc.updateProjectionMatrix();
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.shadowSnap = (ext * 2) / ss;

    this.cur = this._blank();
    this.weatherFog = 1; // multiplier from events (dust storms etc.)
    this.night = 0;
    this.sunAngle = 0.9;
  }

  _blank() {
    return { zenith: new THREE.Color(), horizon: new THREE.Color(), fog: new THREE.Color(), sun: new THREE.Color(), hemiSky: new THREE.Color(), hemiGround: new THREE.Color(), fogDensity: 0.004, sunI: 3.25, hemiI: 0.68, clouds: 0.5 };
  }

  // weights: { dust: w, turbine: w, ... } (sum ~1)
  update(dt, weights, focus, time) {
    const target = this._blank();
    const keys = ['zenith', 'horizon', 'fog', 'sun', 'hemiSky', 'hemiGround'];
    const tmp = new THREE.Color();
    for (const k of keys) target[k].setRGB(0, 0, 0);
    target.fogDensity = 0; target.sunI = 0; target.hemiI = 0; target.clouds = 0;
    let tw = 0;
    for (const name in weights) {
      const w = weights[name]; if (w <= 0) continue; tw += w;
      const a = ATMOS[name];
      for (const k of keys) { tmp.set(a[k]); target[k].r += tmp.r * w; target[k].g += tmp.g * w; target[k].b += tmp.b * w; }
      target.fogDensity += a.fogDensity * w; target.sunI += a.sunI * w; target.hemiI += a.hemiI * w; target.clouds += a.clouds * w;
    }
    if (tw > 0) { for (const k of keys) target[k].multiplyScalar(1 / tw); target.fogDensity /= tw; target.sunI /= tw; target.hemiI /= tw; target.clouds /= tw; }
    // smooth transitions between regions
    const s = 1 - Math.exp(-dt * 1.2);
    for (const k of keys) this.cur[k].lerp(target[k], s);
    this.cur.fogDensity = lerp(this.cur.fogDensity, target.fogDensity, s);
    this.cur.sunI = lerp(this.cur.sunI, target.sunI, s);
    this.cur.hemiI = lerp(this.cur.hemiI, target.hemiI, s);
    this.cur.clouds = lerp(this.cur.clouds, target.clouds, s);

    // gentle day cycle: golden hours dominate (never fully dark)
    this.sunAngle = 0.55 + Math.sin(time * 0.0045) * 0.35; // elevation-ish
    const night = clamp((0.42 - this.sunAngle) * 3.0, 0, 0.55);
    this.night = night;
    const az = time * 0.0025 + 0.8;
    const el = clamp(this.sunAngle, 0.12, 1.1);
    const dir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
    this.uniforms.uSunDir.value.copy(dir);

    const dusk = clamp((0.6 - this.sunAngle) * 2.2, 0, 1);
    const sunCol = this.cur.sun.clone().lerp(new THREE.Color('#ffb27a'), dusk * 0.55);
    const fogCol = this.cur.fog.clone().lerp(new THREE.Color('#f2b38f'), dusk * 0.25).lerp(new THREE.Color('#4b5370'), night * 0.8);
    const horiz = this.cur.horizon.clone().lerp(new THREE.Color('#f7b48c'), dusk * 0.3).lerp(new THREE.Color('#4b5370'), night * 0.8);
    const zen = this.cur.zenith.clone().lerp(new THREE.Color('#2b3550'), night * 0.9);

    this.uniforms.uZenith.value.copy(zen);
    this.uniforms.uHorizon.value.copy(fogCol.clone().lerp(horiz, 0.35));
    this.uniforms.uSunColor.value.copy(sunCol);
    this.uniforms.uTime.value = time;
    this.uniforms.uClouds.value = this.cur.clouds;
    this.uniforms.uNight.value = 0;

    this.fog.color.copy(fogCol);
    this.fog.density = this.cur.fogDensity * this.weatherFog;
    this.hemi.color.copy(this.cur.hemiSky).lerp(new THREE.Color('#7d8fc0'), night * 0.7);
    this.hemi.groundColor.copy(this.cur.hemiGround);
    this.hemi.intensity = this.cur.hemiI * (1 - night * 0.45);
    this.sun.color.copy(sunCol);
    this.sun.intensity = this.cur.sunI * (1 - night * 0.8) * (1 - dusk * 0.15);

    // shadow camera follows focus, snapped to texel grid to avoid shimmering
    const snap = this.shadowSnap;
    const fx = Math.round(focus.x / snap) * snap, fz = Math.round(focus.z / snap) * snap;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx + dir.x * 150, focus.y + dir.y * 150, fz + dir.z * 150);
    this.dome.position.copy(focus);

    if (this.pmrem) {
      this.envTimer -= dt;
      if (this.envTimer <= 0) {
        this.envTimer = 2.5;
        const u = this.envUniforms;
        u.uZenith.value.copy(zen); u.uHorizon.value.copy(fogCol); u.uGround.value.copy(this.cur.hemiGround).multiplyScalar(0.8);
        u.uSunDir.value.copy(dir); u.uSunColor.value.copy(sunCol);
        const old = this.envRT;
        this.envRT = this.pmrem.fromScene(this.envScene, 0.02);
        this.scene.environment = this.envRT.texture;
        this.scene.environmentIntensity = 0.4;
        if (old) old.dispose();
      }
    }
  }
}
