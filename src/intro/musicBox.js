// Soft music-box "Happy Birthday" made with Web Audio — no audio file needed.
// (The melody is public domain.) Each note is a few sine partials with a quick
// metallic "ping" and a long ring-out, through a generated reverb.
//
//   const box = new MusicBox(); box.start(); box.setMuted(true); box.stop();

const BEAT = 0.62; // seconds per beat (≈97 bpm, slightly slow and dreamy)
const LOOP_GAP = 2.2; // silence between repeats (s)

// MIDI note numbers. Melody in C, one octave up for that tiny-music-box sound.
const G5 = 79, A5 = 81, B5 = 83, C6 = 84, D6 = 86, E6 = 88, F6 = 89, G6 = 91;
// [note, beats]
const MELODY = [
  [G5, 0.75], [G5, 0.25], [A5, 1], [G5, 1], [C6, 1], [B5, 2],
  [G5, 0.75], [G5, 0.25], [A5, 1], [G5, 1], [D6, 1], [C6, 2],
  [G5, 0.75], [G5, 0.25], [G6, 1], [E6, 1], [C6, 1], [B5, 1], [A5, 2.6], // a little hold on the name
  [F6, 0.75], [F6, 0.25], [E6, 1], [C6, 1], [D6, 1], [C6, 3],
];
// Soft low notes on the downbeats: [beat offset, note]. Pickup is 1 beat, bars are 3 beats.
const C4 = 60, F4 = 65, G4 = 67, E4 = 64, B3 = 59;
const BASS = [
  [1, C4], [4, G4], [7, G4], [10, C4], [13, C4], [16, F4], [20.6, C4], [22.6, G4], [23.6, C4],
];
const BASS_HARMONY = [ // a gentle third/fifth above some bass notes
  [1, E4], [4, B3 + 12], [10, G4], [13, E4 + 12], [16, C4 + 12], [23.6, E4],
];

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

function makeImpulse(ctx, seconds = 2.8, decay = 3.2) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

export class MusicBox {
  constructor({ volume = 0.5 } = {}) {
    this.volume = volume;
    this.ctx = null;
    this.playing = false;
    this.muted = false;
    this._timer = 0;
    this._nextLoopAt = 0;
  }

  _init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    // master = mute switch (0/1); melodyIn = music volume (fades on start/stop); sfxIn = effects
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(ctx.destination);

    // Warm the top end a little so it is sweet, not piercing.
    this.tone = ctx.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.frequency.value = 6500;
    this.tone.connect(this.master);

    const reverb = ctx.createConvolver();
    reverb.buffer = makeImpulse(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.45;
    reverb.connect(wet).connect(this.tone);
    this.bus = ctx.createGain();
    this.bus.connect(this.tone); // dry
    this.bus.connect(reverb); // wet

    this.melodyIn = ctx.createGain();
    this.melodyIn.gain.value = 0;
    this.melodyIn.connect(this.bus);
    this.sfxIn = ctx.createGain();
    this.sfxIn.gain.value = this.volume;
    this.sfxIn.connect(this.bus);
  }

  /** One music-box tine: fundamental + octave + an inharmonic "ping". */
  _note(t, midi, gain = 1, ring = 1.6, dest = this.melodyIn) {
    const ctx = this.ctx;
    const f = hz(midi);
    const partials = [
      [1, 1.0, ring], // fundamental, long ring
      [2.0, 0.22, ring * 0.45],
      [4.2, 0.1, 0.12], // metallic strike
      [6.8, 0.04, 0.05],
    ];
    for (const [ratio, amp, tau] of partials) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * ratio;
      // tiny detune so repeated notes don't sound identical
      o.detune.value = (Math.random() - 0.5) * 4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp * gain, t + 0.004);
      g.gain.setTargetAtTime(0, t + 0.004, tau);
      o.connect(g).connect(dest);
      o.start(t);
      o.stop(t + 0.01 + tau * 6);
    }
  }

  _scheduleLoop(start) {
    let t = start;
    for (const [m, beats] of MELODY) {
      // slight human timing + velocity variation
      this._note(t + Math.random() * 0.012, m, 0.22 + Math.random() * 0.04);
      t += beats * BEAT;
    }
    for (const [b, m] of BASS) this._note(start + b * BEAT, m, 0.13, 2.2);
    for (const [b, m] of BASS_HARMONY) this._note(start + b * BEAT + 0.03, m, 0.07, 2.0);
    return t + LOOP_GAP;
  }

  /** Candle blow-out: a breathy whoosh, then a rising sparkle arpeggio. */
  blowout() {
    this._init();
    if (!this.ctx) return;
    this.ctx.resume?.();
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    // whoosh: band-passed noise sweeping down
    const len = Math.floor(ctx.sampleRate * 0.9);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(1800, t);
    bp.frequency.exponentialRampToValueAtTime(350, t + 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.5, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
    src.connect(bp).connect(g).connect(this.sfxIn);
    src.start(t);
    src.stop(t + 0.9);
    // sparkle: C E G C E up high, then a soft low C
    [C6, E6, G6, C6 + 12, E6 + 12].forEach((m, i) => this._note(t + 0.35 + i * 0.09, m, 0.2, 1.8, this.sfxIn));
    this._note(t + 0.35, C4 + 12, 0.12, 2.6, this.sfxIn);
  }

  /** Small single "ting" (used when a shape forms). */
  ting(midi = G6) {
    this._init();
    if (!this.ctx) return;
    this._note(this.ctx.currentTime + 0.01, midi, 0.12, 1.4, this.sfxIn);
  }

  /** Start the looping melody (also creates the audio graph). */
  start() {
    this._init();
    if (!this.ctx || this.playing) return;
    this.playing = true;
    this.ctx.resume?.();
    const now = this.ctx.currentTime;
    const g = this.melodyIn.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(this.volume, now + 1.5);
    this._nextLoopAt = now + 0.6;
    // Schedule one loop ahead at a time; check every 500 ms.
    const pump = () => {
      if (!this.playing) return;
      if (this.ctx.currentTime > this._nextLoopAt - 1.5) this._nextLoopAt = this._scheduleLoop(this._nextLoopAt);
    };
    pump();
    this._timer = setInterval(pump, 500);
  }

  /** Create the audio graph without starting the melody (for effects only). */
  wake() {
    this._init();
    this.ctx?.resume?.();
  }

  stop() {
    if (!this.ctx || !this.playing) return;
    this.playing = false;
    clearInterval(this._timer);
    const now = this.ctx.currentTime;
    this.melodyIn.gain.cancelScheduledValues(now);
    this.melodyIn.gain.setTargetAtTime(0, now, 0.3);
  }

  setMuted(muted) {
    this.muted = muted;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(muted ? 0 : 1, now, 0.25);
    if (!muted) this.ctx.resume?.();
  }
}
