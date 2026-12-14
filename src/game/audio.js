// Fully procedural WebAudio: RPM-driven engine, gravel/tyre roar, skids,
// wind, water, crane servo, one-shot effects, ambience and a gentle
// generative soundtrack. Respects platform mute + ad pauses.
export class Audio {
  constructor() {
    this.ctx = null; this.ready = false;
    this.muted = false; this.paused = false;
    this.vol = { master: 0.8, music: 0.45, sfx: 0.9 };
    this.region = 'dust';
  }
  init() {
    if (this.ctx) { if (this.ctx.state !== 'running' && !this.paused) this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; comp.connect(this.master);
    this.sfx = ctx.createGain(); this.sfx.connect(comp);
    this.music = ctx.createGain(); this.music.connect(comp);
    this.ambG = ctx.createGain(); this.ambG.connect(comp);
    // noise buffer
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = w * 0.5 + b * 3; }
    // ---- engine: harmonic-rich periodic wave + sub, through a lowpass
    const real = new Float32Array(16), imag = new Float32Array(16);
    for (let i = 1; i < 16; i++) { imag[i] = (i % 2 ? 1 : 0.55) / Math.pow(i, 1.15) * (i === 2 ? 1.4 : 1); }
    const wave = ctx.createPeriodicWave(real, imag);
    this.engOsc = ctx.createOscillator(); this.engOsc.setPeriodicWave(wave);
    this.engSub = ctx.createOscillator(); this.engSub.type = 'sine';
    this.engLP = ctx.createBiquadFilter(); this.engLP.type = 'lowpass'; this.engLP.Q.value = 3;
    this.engG = ctx.createGain(); this.engG.gain.value = 0;
    // amplitude "chug" LFO (cylinder firing)
    this.engLfo = ctx.createOscillator(); this.engLfo.type = 'square';
    this.engLfoG = ctx.createGain(); this.engLfoG.gain.value = 0.25;
    this.engAM = ctx.createGain(); this.engAM.gain.value = 0.75;
    this.engLfo.connect(this.engLfoG); this.engLfoG.connect(this.engAM.gain);
    this.engOsc.connect(this.engLP); this.engSub.connect(this.engLP);
    this.engLP.connect(this.engAM); this.engAM.connect(this.engG); this.engG.connect(this.sfx);
    this.engOsc.start(); this.engSub.start(); this.engLfo.start();
    // ---- loops from noise
    const loop = (type, freq, q) => {
      const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0;
      s.connect(f); f.connect(g); g.connect(this.sfx); s.start(0, Math.random() * 1.5);
      return { s, f, g };
    };
    this.gravel = loop('bandpass', 900, 0.6);
    this.road = loop('lowpass', 380, 0.7);
    this.skid = loop('bandpass', 1500, 4);
    this.wind = loop('bandpass', 500, 0.5);
    this.water = loop('lowpass', 700, 1);
    this.servo = (() => {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 140;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 2;
      const g = ctx.createGain(); g.gain.value = 0;
      o.connect(f); f.connect(g); g.connect(this.sfx); o.start();
      return { o, f, g };
    })();
    this.ready = true;
    this.applyVolume();
    this._musicLoop();
    this._ambLoop();
  }
  applyVolume() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const on = this.muted || this.paused ? 0 : 1;
    this.master.gain.setTargetAtTime(on * this.vol.master, t, 0.05);
    this.music.gain.setTargetAtTime(this.vol.music * 0.5, t, 0.2);
    this.sfx.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
    this.ambG.gain.setTargetAtTime(0.35 * this.vol.sfx, t, 0.2);
  }
  setMuted(m) { this.muted = m; this.applyVolume(); }
  setPaused(p) { this.paused = p; this.applyVolume(); if (this.ctx) { if (p) this.ctx.suspend(); else this.ctx.resume(); } }

  // continuous vehicle sounds
  vehicle(v, surf, skid, waterDepth, servoActive, dt) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const rpm = Math.max(0, v.rpm);
    const on = rpm > 100;
    const f0 = 22 + rpm / 60 * 1.1;
    this.engOsc.frequency.setTargetAtTime(f0, t, 0.04);
    this.engSub.frequency.setTargetAtTime(f0 * 0.5, t, 0.04);
    this.engLfo.frequency.setTargetAtTime(Math.max(4, rpm / 60 * 2), t, 0.05);
    const thr = Math.max(v.input.throttle, v.input.brake);
    this.engLP.frequency.setTargetAtTime(380 + rpm * 0.22 + thr * 900, t, 0.06);
    this.engG.gain.setTargetAtTime(on ? 0.12 + thr * 0.1 + Math.min(rpm / 6000, 1) * 0.06 : 0, t, 0.08);
    const sp = v.speed;
    const loose = surf === 2 || surf === 3 || surf === 6 || surf === 4 || surf === 0;
    const ground = v.grounded > 0 ? 1 : 0;
    this.gravel.g.gain.setTargetAtTime(ground * (loose ? Math.min(sp / 18, 1) * 0.32 : Math.min(sp / 25, 1) * 0.05), t, 0.1);
    this.gravel.f.frequency.setTargetAtTime(600 + sp * 30, t, 0.1);
    this.road.g.gain.setTargetAtTime(ground * Math.min(sp / 25, 1) * (loose ? 0.12 : 0.2), t, 0.1);
    this.skid.g.gain.setTargetAtTime(ground * Math.min(skid, 1) * (loose ? 0.1 : 0.22), t, 0.05);
    this.skid.f.frequency.setTargetAtTime(loose ? 700 : 1800, t, 0.1);
    this.wind.g.gain.setTargetAtTime(Math.min(sp / 35, 1) * 0.14 + (v.grounded ? 0 : 0.06), t, 0.2);
    this.wind.f.frequency.setTargetAtTime(300 + sp * 25, t, 0.2);
    this.water.g.gain.setTargetAtTime(waterDepth > 0.05 ? Math.min(0.15 + sp * 0.04, 0.45) : 0, t, 0.1);
    this.servo.g.gain.setTargetAtTime(servoActive ? 0.035 : 0, t, 0.05);
    this.servo.o.frequency.setTargetAtTime(servoActive ? 120 + Math.random() * 60 : 90, t, 0.1);
  }

  // ---------------------------------------------------------- one shots
  _env(g, t, a, peak, dcy) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy); }
  tone(freq, type = 'sine', dur = 0.25, vol = 0.2, when = 0, glide = 0, dest = null) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * glide), t + dur);
    const g = this.ctx.createGain();
    this._env(g, t, 0.008, vol, dur);
    o.connect(g); g.connect(dest || this.sfx); o.start(t); o.stop(t + dur + 0.05);
  }
  noise(dur = 0.2, vol = 0.3, freq = 1000, type = 'bandpass', when = 0, q = 1) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + when;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain(); this._env(g, t, 0.005, vol, dur);
    s.connect(f); f.connect(g); g.connect(this.sfx); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  play(name, opt = {}) {
    if (!this.ready) return;
    switch (name) {
      case 'impact': { const v = Math.min(1, (opt.v || 5) / 14); this.noise(0.25 + v * 0.2, 0.25 + v * 0.4, 260, 'lowpass'); this.tone(70, 'sine', 0.25, 0.25 * v + 0.1, 0, 0.5); this.noise(0.1, 0.15 * v, 2500, 'bandpass'); break; }
      case 'clunk': this.noise(0.12, 0.3, 400, 'lowpass'); this.tone(110, 'triangle', 0.12, 0.18, 0, 0.6); break;
      case 'land': this.noise(0.2, 0.35, 180, 'lowpass'); this.tone(55, 'sine', 0.2, 0.3, 0, 0.6); break;
      case 'grip': this.tone(320, 'square', 0.05, 0.05); this.noise(0.06, 0.12, 3000); break;
      case 'store': this.tone(523, 'triangle', 0.12, 0.12); this.tone(784, 'triangle', 0.18, 0.12, 0.07); this.noise(0.08, 0.15, 500, 'lowpass'); break;
      case 'pickup': this.tone(660, 'sine', 0.1, 0.12); this.tone(990, 'sine', 0.15, 0.1, 0.06); break;
      case 'coins': for (let i = 0; i < 5; i++) this.tone(1200 + Math.random() * 900, 'triangle', 0.09, 0.07, i * 0.045); break;
      case 'cone': this.tone(420, 'square', 0.06, 0.07, 0, 0.6); this.noise(0.12, 0.2, 1200); break;
      case 'smash': this.noise(0.3, 0.35, 900); this.noise(0.15, 0.2, 3000, 'highpass', 0.03); this.tone(150, 'square', 0.1, 0.08, 0, 0.5); break;
      case 'horn': { const d = opt.d || 0.45; this.tone(392, 'sawtooth', d, 0.09); this.tone(494, 'sawtooth', d, 0.08); break; }
      case 'shift': this.noise(0.08, 0.06, 1800); break;
      case 'ui': this.tone(880, 'sine', 0.05, 0.06); break;
      case 'uiBack': this.tone(520, 'sine', 0.06, 0.05); break;
      case 'error': this.tone(180, 'square', 0.12, 0.06); this.tone(150, 'square', 0.14, 0.06, 0.1); break;
      case 'buy': this.tone(523, 'triangle', 0.1, 0.12); this.tone(659, 'triangle', 0.1, 0.12, 0.08); this.tone(784, 'triangle', 0.25, 0.12, 0.16); this.noise(0.4, 0.06, 6000, 'highpass', 0.1); break;
      case 'level': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 'triangle', 0.3, 0.12, i * 0.08)); this.tone(262, 'sine', 0.9, 0.12, 0.3); break;
      case 'key': [784, 988, 1175, 1568, 1976].forEach((f, i) => { this.tone(f, 'sine', 0.5, 0.1, i * 0.1); this.tone(f * 2, 'sine', 0.3, 0.03, i * 0.1 + 0.02); }); break;
      case 'maple': this.tone(1320, 'sine', 0.06, 0.05); this.tone(990, 'sine', 0.08, 0.05, 0.07); break;
      case 'meow': { if (!this.ready) break; const t = this.ctx.currentTime; const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(520, t); o.frequency.linearRampToValueAtTime(820, t + 0.12); o.frequency.linearRampToValueAtTime(430, t + 0.45); const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(1800, t + 0.15); f.frequency.linearRampToValueAtTime(700, t + 0.45); f.Q.value = 4; const g = this.ctx.createGain(); this._env(g, t, 0.04, 0.12, 0.45); o.connect(f); f.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + 0.55); break; }
      case 'cluck': for (let i = 0; i < 3; i++) { this.tone(700 + Math.random() * 200, 'square', 0.04, 0.04, i * 0.09, 0.7); } break;
      case 'honk_goose': this.tone(330, 'sawtooth', 0.18, 0.08, 0, 0.8); this.tone(300, 'sawtooth', 0.22, 0.07, 0.2, 0.75); break;
      case 'zap': this.noise(0.25, 0.3, 2400, 'bandpass', 0, 3); this.tone(1800, 'sawtooth', 0.2, 0.06, 0, 0.3); break;
      case 'saw': this.noise(0.18, 0.12, 2600, 'bandpass', 0, 5); this.tone(240 + Math.random() * 60, 'sawtooth', 0.15, 0.05); break;
      case 'splash': this.noise(0.5, 0.3, 800, 'lowpass'); this.noise(0.3, 0.15, 2500, 'bandpass', 0.05); break;
      case 'stall': this.tone(90, 'sawtooth', 0.5, 0.12, 0, 0.4); this.noise(0.4, 0.15, 300, 'lowpass'); break;
      case 'drone': this.tone(660, 'sine', 0.3, 0.05, 0, 1.5); this.tone(440, 'sine', 0.3, 0.05, 0.25, 1.5); break;
      case 'scan': this.tone(1200, 'sine', 0.4, 0.04, 0, 0.5); break;
      case 'achieve': [659, 784, 988, 1319].forEach((f, i) => this.tone(f, 'sine', 0.35, 0.1, i * 0.07)); break;
      case 'whoosh': this.noise(0.6, 0.18, 600, 'bandpass', 0, 0.7); break;
      case 'pop': this.tone(600, 'sine', 0.08, 0.12, 0, 1.8); break;
      case 'build': for (let i = 0; i < 6; i++) { this.noise(0.08, 0.2, 500 + i * 100, 'lowpass', i * 0.12); this.tone(200 + i * 40, 'square', 0.05, 0.04, i * 0.12); } this.play('buy'); break;
      default: break;
    }
  }

  // ---------------------------------------------------------- music
  setRegion(r) { this.region = r; }
  _pluck(freq, when, vol = 0.06, decay = 1.2, type = 'triangle') {
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const o2 = this.ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 2.003;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq * 6, t); f.frequency.exponentialRampToValueAtTime(freq * 1.5, t + decay);
    const g = this.ctx.createGain(); this._env(g, t, 0.005, vol, decay);
    const g2 = this.ctx.createGain(); this._env(g2, t, 0.005, vol * 0.25, decay * 0.5);
    o.connect(f); o2.connect(g2); f.connect(g); g.connect(this.music); g2.connect(this.music);
    o.start(t); o2.start(t); o.stop(t + decay + 0.1); o2.stop(t + decay + 0.1);
  }
  _pad(freqs, when, dur, vol = 0.018) {
    const t = this.ctx.currentTime + when;
    for (const fr of freqs) for (const det of [-4, 4]) {
      const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fr; o.detune.value = det;
      const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.35); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.music); o.start(t); o.stop(t + dur + 0.1);
    }
  }
  _musicLoop() {
    const N = (n) => 440 * Math.pow(2, (n - 69) / 12);
    // warm folk progressions per region (MIDI roots), I-V-vi-IV style
    const progs = {
      dust: [[55, 59, 62], [50, 54, 57], [52, 55, 59], [48, 52, 55]],
      turbine: [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]],
      flood: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
      frost: [[62, 65, 69], [58, 62, 65], [60, 64, 67], [57, 60, 64]],
      rift: [[52, 55, 59], [48, 52, 55], [50, 53, 57], [47, 50, 54]],
      spire: [[50, 53, 57], [46, 50, 53], [48, 51, 55], [45, 48, 52]],
    };
    let bar = 0;
    const beat = 60 / 76;
    const tick = () => {
      if (!this.ready) return;
      if (this.muted || this.paused || this.vol.music <= 0.01) { setTimeout(tick, 2000); return; }
      const prog = progs[this.region] || progs.dust;
      const chord = prog[bar % prog.length];
      const bell = this.region === 'frost' || this.region === 'spire';
      // arpeggio pattern with rests & variation
      const pat = [0, 1, 2, 1, 0, 2, 1, 2];
      for (let i = 0; i < 8; i++) {
        if (Math.random() < 0.18) continue;
        const n = chord[pat[i]] + (i >= 4 && Math.random() < 0.3 ? 12 : 0);
        this._pluck(N(n), i * beat / 2, bell ? 0.035 : 0.05, bell ? 2.2 : 1.1, bell ? 'sine' : 'triangle');
      }
      if (bar % 2 === 0) this._pad(chord.map((n) => N(n - 12)), 0, beat * 8, 0.012);
      this._pluck(N(chord[0] - 24), 0, 0.07, 1.6, 'sine');
      this._pluck(N(chord[0] - 24), beat * 2, 0.05, 1.2, 'sine');
      // occasional melody phrase
      if (Math.random() < 0.45) {
        const scale = [0, 2, 4, 7, 9, 12];
        for (let k = 0; k < 3; k++) if (Math.random() < 0.7) this._pluck(N(chord[0] + 12 + scale[Math.floor(Math.random() * scale.length)]), beat * (4 + k * 1.5), 0.04, 1.4, 'sine');
      }
      bar++;
      setTimeout(tick, beat * 4 * 1000);
    };
    setTimeout(tick, 1500);
  }
  _ambLoop() {
    const tick = () => {
      if (!this.ready) return;
      if (!this.muted && !this.paused) {
        const r = this.region;
        if ((r === 'turbine' || r === 'flood' || r === 'dust') && Math.random() < 0.6) {
          // bird chirps
          const base = 2200 + Math.random() * 1600, n = 2 + Math.floor(Math.random() * 4);
          for (let i = 0; i < n; i++) {
            const t = this.ctx.currentTime + i * 0.11;
            const o = this.ctx.createOscillator(); o.type = 'sine';
            o.frequency.setValueAtTime(base, t); o.frequency.exponentialRampToValueAtTime(base * (1.3 + Math.random() * 0.3), t + 0.06);
            const g = this.ctx.createGain(); this._env(g, t, 0.005, 0.02, 0.07);
            o.connect(g); g.connect(this.ambG); o.start(t); o.stop(t + 0.1);
          }
        }
        if (r === 'flood' && Math.random() < 0.4) { // frog croak
          for (let i = 0; i < 2; i++) this.tone(140 + Math.random() * 30, 'square', 0.07, 0.015, i * 0.12, 0.8, this.ambG);
        }
      }
      setTimeout(tick, 2500 + Math.random() * 5000);
    };
    setTimeout(tick, 3000);
  }
}
