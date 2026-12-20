// audio.js — procedural sound: radial-engine hum, wind, splashes and chimes,
// all synthesised with WebAudio so the game ships no audio files.
// One job: everything you hear.
export class FlightAudio {
  constructor() {
    this.ctx = null; this.engineOsc = null; this.engineGain = null;
    this.windGain = null; this.muted = false;
  }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    // Engine: two detuned saws through a low-pass, pitch follows throttle.
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420;
    this.engineOsc = [];
    for (const detune of [0, 7, -5]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth'; osc.frequency.value = 52; osc.detune.value = detune;
      osc.connect(filter); osc.start(); this.engineOsc.push(osc);
    }
    filter.connect(this.engineGain); this.engineGain.connect(ctx.destination);
    // Wind: filtered noise, louder with airspeed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 800; windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noise.connect(windFilter); windFilter.connect(this.windGain);
    this.windGain.connect(ctx.destination); noise.start();
  }
  update(throttle, speedKt, stalled) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rpm = 46 + throttle * 88 + speedKt * 0.12;
    for (const osc of this.engineOsc) osc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineGain.gain.setTargetAtTime(0.015 + throttle * 0.075, t, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.11, speedKt / 1400) + (stalled ? 0.03 : 0), t, 0.15);
  }
  blip(freq, dur = 0.16, type = 'sine', gain = 0.16, when = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }
  chime() { this.blip(880, 0.18); this.blip(1318, 0.26, 'sine', 0.14, 0.09); }
  thud() { this.blip(74, 0.34, 'triangle', 0.3); this.blip(49, 0.42, 'sine', 0.26, 0.02); }
  splash() { this.blip(320, 0.22, 'triangle', 0.1); this.blip(210, 0.3, 'triangle', 0.09, 0.05); }
  alarm() { this.blip(1175, 0.11, 'square', 0.05); }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => this.blip(f, 0.34, 'triangle', 0.15, i * 0.13)); }
}
