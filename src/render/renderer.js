// Renderer, quality tiers, dynamic resolution and a light bloom post chain.
import * as THREE from 'three';

const FS_VERT = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class Renderer {
  constructor(canvas, quality) {
    this.quality = quality; // 'low' | 'med' | 'high'
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: quality !== 'low', powerPreference: 'high-performance', stencil: false, alpha: false,
    });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.maxDpr = quality === 'high' ? Math.min(window.devicePixelRatio, 1.75) : quality === 'med' ? Math.min(window.devicePixelRatio, 1.25) : 0.85;
    this.dprScale = 1;
    this.useBloom = quality === 'high';
    this.frameTimes = [];
    this.adaptTimer = 0;
    this._initPost();
    this.resize();
  }

  _initPost() {
    if (!this.useBloom) return;
    const opts = { type: THREE.HalfFloatType, depthBuffer: true };
    this.rtScene = new THREE.WebGLRenderTarget(4, 4, { ...opts, samples: 4 });
    const small = { type: THREE.HalfFloatType, depthBuffer: false };
    this.rtA = new THREE.WebGLRenderTarget(4, 4, small);
    this.rtB = new THREE.WebGLRenderTarget(4, 4, small);
    this.rtC = new THREE.WebGLRenderTarget(4, 4, small);
    this.rtD = new THREE.WebGLRenderTarget(4, 4, small);
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.fsQuad.frustumCulled = false;
    this.fsScene = new THREE.Scene();
    this.fsScene.add(this.fsQuad);
    this.brightMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uThreshold: { value: 1.4 } },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */`uniform sampler2D tDiffuse; uniform float uThreshold; varying vec2 vUv;
        void main(){ vec3 c = min(texture2D(tDiffuse, vUv).rgb, vec3(6.0)); if (any(isnan(c))) c = vec3(0.0); float l = max(c.r, max(c.g, c.b));
        gl_FragColor = vec4(c * smoothstep(uThreshold, uThreshold + 0.8, l), 1.0); }`,
      depthTest: false, depthWrite: false,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */`uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
        void main(){ vec3 s = texture2D(tDiffuse, vUv).rgb * 0.227;
          s += texture2D(tDiffuse, vUv + uDir * 1.385).rgb * 0.316; s += texture2D(tDiffuse, vUv - uDir * 1.385).rgb * 0.316;
          s += texture2D(tDiffuse, vUv + uDir * 3.231).rgb * 0.070; s += texture2D(tDiffuse, vUv - uDir * 3.231).rgb * 0.070;
          gl_FragColor = vec4(s, 1.0); }`,
      depthTest: false, depthWrite: false,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: { tScene: { value: null }, tBloom1: { value: null }, tBloom2: { value: null }, uBloom: { value: 0.55 } },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */`uniform sampler2D tScene, tBloom1, tBloom2; uniform float uBloom; varying vec2 vUv;
        void main(){ vec3 c = texture2D(tScene, vUv).rgb;
          c += (texture2D(tBloom1, vUv).rgb * 0.6 + texture2D(tBloom2, vUv).rgb * 0.8) * uBloom;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      depthTest: false, depthWrite: false, toneMapped: true,
    });
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const dpr = Math.max(0.5, this.maxDpr * this.dprScale);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.width = w; this.height = h;
    if (this.useBloom) {
      const pw = Math.floor(w * dpr), ph = Math.floor(h * dpr);
      this.rtScene.setSize(pw, ph);
      this.rtA.setSize(pw >> 2, ph >> 2); this.rtB.setSize(pw >> 2, ph >> 2);
      this.rtC.setSize(pw >> 3, ph >> 3); this.rtD.setSize(pw >> 3, ph >> 3);
    }
  }

  _pass(mat, target) {
    this.fsQuad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.fsCam);
  }

  render(scene, camera) {
    const r = this.renderer;
    if (!this.useBloom) { r.setRenderTarget(null); r.render(scene, camera); return; }
    r.setRenderTarget(this.rtScene);
    r.render(scene, camera);
    this.brightMat.uniforms.tDiffuse.value = this.rtScene.texture;
    this._pass(this.brightMat, this.rtA);
    const bw = this.rtA.width, bh = this.rtA.height;
    this.blurMat.uniforms.tDiffuse.value = this.rtA.texture; this.blurMat.uniforms.uDir.value.set(1 / bw, 0); this._pass(this.blurMat, this.rtB);
    this.blurMat.uniforms.tDiffuse.value = this.rtB.texture; this.blurMat.uniforms.uDir.value.set(0, 1 / bh); this._pass(this.blurMat, this.rtA);
    const cw = this.rtC.width, ch = this.rtC.height;
    this.blurMat.uniforms.tDiffuse.value = this.rtA.texture; this.blurMat.uniforms.uDir.value.set(1 / cw, 0); this._pass(this.blurMat, this.rtC);
    this.blurMat.uniforms.tDiffuse.value = this.rtC.texture; this.blurMat.uniforms.uDir.value.set(0, 1 / ch); this._pass(this.blurMat, this.rtD);
    this.compMat.uniforms.tScene.value = this.rtScene.texture;
    this.compMat.uniforms.tBloom1.value = this.rtA.texture;
    this.compMat.uniforms.tBloom2.value = this.rtD.texture;
    this._pass(this.compMat, null);
  }

  // dynamic resolution: keep things smooth on low-end machines
  adapt(dt) {
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 90) this.frameTimes.shift();
    this.adaptTimer += dt;
    if (this.adaptTimer < 2) return;
    this.adaptTimer = 0;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    if (avg > 1 / 40 && this.dprScale > 0.6) { this.dprScale = Math.max(0.6, this.dprScale - 0.1); this.resize(); }
    else if (avg < 1 / 58 && this.dprScale < 1) { this.dprScale = Math.min(1, this.dprScale + 0.05); this.resize(); }
  }
}

export function detectQuality(deviceType) {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return 'low';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)).toLowerCase() : '';
    const mem = navigator.deviceMemory || 8;
    const cores = navigator.hardwareConcurrency || 4;
    if (deviceType === 'mobile' || deviceType === 'tablet') return mem >= 6 ? 'med' : 'low';
    if (/swiftshader|llvmpipe|software|mali-4|adreno \(tm\) 3/.test(gpu)) return 'low';
    if (mem <= 4 || cores <= 2) return 'low';
    if (/intel|uhd|iris|hd graphics|mali|adreno|powervr|apple gpu/.test(gpu) && mem < 8) return 'med';
    if (/intel|uhd|hd graphics/.test(gpu)) return 'med';
    return 'high';
  } catch (e) { return 'med'; }
}
