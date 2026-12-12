/* ------------------------------------------------------------------ *
 *  3D-звук на WebAudio: шаги, ветер, колокол, фонари, гул лампы.
 *  Ни одного звукового файла — всё синтезируется в браузере.
 * ------------------------------------------------------------------ */

export class WinterAudio {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.volume = 0.75;
    this.lastStep = 0;
  }

  async init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    const limiter = ctx.createGain();
    limiter.gain.value = 0.9;
    this.master.connect(comp).connect(limiter).connect(ctx.destination);

    // shared noise buffer
    const len = ctx.sampleRate * 4;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    this._wind();
    this._cityHum();
    this._lampHum();
    this.ready = true;
  }

  _panner(x, y, z, { ref = 2, rolloff = 1.2, hrtf = true } = {}) {
    const ctx = this.ctx;
    const p = ctx.createPanner();
    p.panningModel = hrtf ? 'HRTF' : 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = ref;
    p.maxDistance = 140;
    p.rolloffFactor = rolloff;
    p.positionX.value = x;
    p.positionY.value = y;
    p.positionZ.value = z;
    return p;
  }

  _wind() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 420;
    bp.Q.value = 0.7;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    const g = ctx.createGain();
    g.gain.value = 0.055;
    src.connect(bp).connect(lp).connect(g).connect(this.master);
    src.start();

    // slow swell of the wind
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.028;
    lfo.connect(lfoGain).connect(g.gain);
    lfo.start();

    // light snow hiss
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.noise;
    hiss.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 5200;
    const hg = ctx.createGain();
    hg.gain.value = 0.012;
    hiss.connect(hp).connect(hg).connect(this.master);
    hiss.start();
  }

  _cityHum() {
    // very quiet low drone of a sleeping town
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 58;
    const g = ctx.createGain();
    g.gain.value = 0.012;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = 87;
    const g2 = ctx.createGain();
    g2.gain.value = 0.006;
    const sub = ctx.createGain();
    sub.gain.value = 1;
    o.connect(g).connect(sub);
    o2.connect(g2).connect(sub);
    sub.connect(this.master);
    o.start(); o2.start();
  }

  _lampHum() {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 100;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    const g = ctx.createGain();
    g.gain.value = 0.0;
    const p = this._panner(0, 3.7, 0, { ref: 3.5, rolloff: 1.6, hrtf: false });
    o.connect(lp).connect(g).connect(p).connect(this.master);
    o.start();
    this.lampHum = { gain: g, panner: p };
  }

  setListener(camera) {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const p = camera.position;
    const fwd = this._fwd || (this._fwd = p.clone());
    camera.getWorldDirection(fwd);
    if (l.positionX) {
      l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z;
      l.forwardX.value = fwd.x; l.forwardY.value = fwd.y; l.forwardZ.value = fwd.z;
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else {
      l.setPosition(p.x, p.y, p.z);
      l.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0);
    }
  }

  setLamp(pos, distance) {
    if (!this.lampHum) return;
    const t = this.ctx.currentTime;
    this.lampHum.panner.positionX.setTargetAtTime(pos.x, t, 0.3);
    this.lampHum.panner.positionY.setTargetAtTime(pos.y, t, 0.3);
    this.lampHum.panner.positionZ.setTargetAtTime(pos.z, t, 0.3);
    const near = Math.max(0, 1 - distance / 26);
    this.lampHum.gain.gain.setTargetAtTime(0.02 * near, t, 0.4);
  }

  step(x, y, z) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.85 + Math.random() * 0.3;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620 + Math.random() * 260;
    bp.Q.value = 0.9;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.13, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    const p = this._panner(x, y + 0.08, z, { ref: 1.4, rolloff: 1.6 });
    src.connect(bp).connect(lp).connect(g).connect(p).connect(this.master);
    src.start(t, Math.random() * 2, 0.22);
  }

  chime(x, y, z, idx = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const p = this._panner(x, y, z, { ref: 3, rolloff: 1.1 });
    p.connect(this.master);
    const scale = [0, 4, 7, 11, 14, 18];
    const base = 523.25 * Math.pow(2, scale[idx % scale.length] / 12);
    [1, 2, 2.997, 4.2].forEach((mult, i) => {
      const o = ctx.createOscillator();
      o.type = i === 0 ? 'sine' : 'triangle';
      o.frequency.value = base * mult;
      const g = ctx.createGain();
      const amp = 0.16 / (i + 1.3);
      g.gain.setValueAtTime(0.0001, t0 + i * 0.02);
      g.gain.exponentialRampToValueAtTime(amp, t0 + 0.02 + i * 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.6 - i * 0.3);
      o.connect(g).connect(p);
      o.start(t0 + i * 0.02);
      o.stop(t0 + 3);
    });
  }

  bell(x, y, z) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const p = this._panner(x, y, z, { ref: 14, rolloff: 0.7 });
    p.connect(this.master);
    const base = 174;
    [1, 2.02, 2.99, 4.16, 5.43, 6.79].forEach((mult, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = base * mult;
      const g = ctx.createGain();
      const amp = 0.22 / (i + 1.4);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(amp, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 7 - i * 0.7);
      o.connect(g).connect(p);
      o.start(t0);
      o.stop(t0 + 7.5);
    });
  }

  ui(freq = 660) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.08, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.2);
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) {
      this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.05);
    }
  }
}
