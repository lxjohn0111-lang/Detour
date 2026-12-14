// CrazyGames SDK v3 wrapper with graceful fallbacks (local dev, other hosts,
// adblock). Handles loading/gameplay events, happytime, midgame + rewarded
// ads (mute & pause while playing), platform mute setting, device type and
// persistent data (SDK data module, localStorage fallback).
export class SDK {
  constructor() {
    this.sdk = null; this.env = 'disabled'; this.ready = false;
    this.device = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform)) ? 'mobile' : 'desktop';
    this.onPause = () => {}; this.onResume = () => {}; this.onMute = () => {};
    this.adPlaying = false; this.lastMidgame = 0; this.gameplay = false;
    this.adblock = false;
    this.dataMode = 'local';      // 'sdk' once the CrazyGames data module is usable
    this.appType = 'web';
    this.onAuth = () => {};
  }
  async init() {
    try {
      const CG = window.CrazyGames && window.CrazyGames.SDK;
      if (!CG) throw new Error('no sdk');
      await Promise.race([CG.init(), new Promise((_, rej) => setTimeout(() => rej(new Error('sdk timeout')), 8000))]);
      this.sdk = CG;
      this.env = CG.environment || 'crazygames';
      if (this.env === 'disabled') { this.sdk = null; }
      else {
        this.ready = true;
        try { const t = CG.user && CG.user.systemInfo && CG.user.systemInfo.device && CG.user.systemInfo.device.type; if (t) this.device = t === 'desktop' ? 'desktop' : 'mobile'; } catch (e) { /* ignore */ }
        try {
          if (CG.game && CG.game.settings) this.onMute(!!CG.game.settings.muteAudio);
          if (CG.game && CG.game.addSettingsChangeListener) CG.game.addSettingsChangeListener((s) => this.onMute(!!s.muteAudio));
        } catch (e) { /* ignore */ }
        try { if (CG.ad && CG.ad.hasAdblock) this.adblock = await CG.ad.hasAdblock(); } catch (e) { this.adblock = false; }
        if (CG.data) this.dataMode = 'sdk';
        try { this.appType = (CG.user && CG.user.systemInfo && CG.user.systemInfo.applicationType) || 'web'; } catch (e) { /* ignore */ }
        try { if (CG.user && CG.user.addAuthListener) CG.user.addAuthListener((u) => this.onAuth(u)); } catch (e) { /* ignore */ }
      }
    } catch (e) {
      this.sdk = null; this.ready = false;
    }
    return this;
  }
  get platformMuted() { try { return !!(this.sdk && this.sdk.game.settings.muteAudio); } catch (e) { return false; } }
  loadingStart() { try { this.sdk && this.sdk.game.loadingStart(); } catch (e) { /* ignore */ } }
  loadingStop() { try { this.sdk && this.sdk.game.loadingStop(); } catch (e) { /* ignore */ } }
  gameplayStart() { if (this.gameplay) return; this.gameplay = true; try { this.sdk && this.sdk.game.gameplayStart(); } catch (e) { /* ignore */ } }
  gameplayStop() { if (!this.gameplay) return; this.gameplay = false; try { this.sdk && this.sdk.game.gameplayStop(); } catch (e) { /* ignore */ } }
  happytime() { try { this.sdk && this.sdk.game.happytime(); } catch (e) { /* ignore */ } }
  get adsAvailable() { return !!(this.sdk && this.sdk.ad) && !this.adblock; }

  // natural breaks only (e.g. after delivering a big job at the garage)
  midgame() {
    return new Promise((resolve) => {
      if (!this.adsAvailable || this.adPlaying || performance.now() - this.lastMidgame < 200000) { resolve(false); return; }
      this.lastMidgame = performance.now();
      this._ad('midgame', resolve);
    });
  }
  rewarded() {
    return new Promise((resolve) => {
      if (!this.adsAvailable || this.adPlaying) { resolve(false); return; }
      this._ad('rewarded', resolve);
    });
  }
  _ad(type, resolve) {
    let started = false;
    const done = (ok) => {
      if (this.adPlaying) { this.adPlaying = false; this.onResume(); }
      if (started) this.gameplayStart();
      resolve(ok);
    };
    try {
      this.sdk.ad.requestAd(type, {
        adStarted: () => { started = true; this.adPlaying = true; this.gameplayStop(); this.onPause(); },
        adFinished: () => done(true),
        adError: () => done(false),
      });
    } catch (e) { done(false); }
  }

  // ------------------------------------------------ data
  // On CrazyGames all progress goes through the SDK data module only: it keeps
  // guest saves in localStorage itself and syncs them to the player's account
  // after login. Plain localStorage is used only when the SDK is unavailable
  // (other hosts, adblock) or the data module is switched off for the game.
  get cloudSave() { return this.dataMode === 'sdk'; }
  _dataFail(e) {
    const code = e && (e.code || e.message);
    if (code === 'dataModuleDisabled' || /disabled/i.test(String(code))) { this.dataMode = 'local'; return true; }
    if (code === 'dataLimitExcedeed') console.warn('[save] data limit reached', e);
    return false;
  }
  getItem(k) {
    if (this.dataMode === 'sdk') {
      try { return this.sdk.data.getItem(k); } catch (e) { if (!this._dataFail(e)) return null; }
    }
    try { return localStorage.getItem(k); } catch (e) { return null; }
  }
  setItem(k, v) {
    if (this.dataMode === 'sdk') {
      try { this.sdk.data.setItem(k, v); return; } catch (e) { if (!this._dataFail(e)) return; }
    }
    try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ }
  }
  removeItem(k) {
    if (this.dataMode === 'sdk') {
      try { this.sdk.data.removeItem(k); return; } catch (e) { if (!this._dataFail(e)) return; }
    }
    try { localStorage.removeItem(k); } catch (e) { /* storage blocked */ }
  }
}
