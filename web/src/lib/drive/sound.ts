/** Engine and wind, made from scratch with the Web Audio API. */
export class Engine {
  private ctx = new AudioContext();
  private out = this.ctx.createGain();
  private saws: OscillatorNode[] = [];
  private low = this.ctx.createBiquadFilter();
  private eng = this.ctx.createGain();
  private wind = this.ctx.createGain();
  constructor() {
    this.out.gain.value = 0.5;
    this.out.connect(this.ctx.destination);
    this.low.type = "lowpass"; this.low.Q.value = 2;
    this.eng.gain.value = 0;
    for (const [type, vol] of [["sawtooth", 0.5], ["square", 0.22], ["sawtooth", 0.3]] as [OscillatorType, number][]) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; g.gain.value = vol; o.connect(g); g.connect(this.low); o.start(); this.saws.push(o);
    }
    this.low.connect(this.eng); this.eng.connect(this.out);
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter();
    n.buffer = buf; n.loop = true; f.type = "bandpass"; f.frequency.value = 900; f.Q.value = 0.4;
    n.connect(f); f.connect(this.wind); this.wind.connect(this.out); this.wind.gain.value = 0; n.start();
  }
  set(v: number, throttle: number, off: boolean) {
    const now = this.ctx.currentTime, g = gear(v), rpm = g.rpm;
    const f = 70 + rpm * 190;
    [1, 0.5, 2.01].forEach((m, i) => this.saws[i].frequency.setTargetAtTime(f * m, now, 0.025));
    this.low.frequency.setTargetAtTime(500 + rpm * 1500 + throttle * 1400, now, 0.05);
    this.eng.gain.setTargetAtTime(0.05 + 0.075 * throttle + rpm * 0.02, now, 0.05);
    this.wind.gain.setTargetAtTime((v / 95) ** 2 * 0.07 + (off && v > 5 ? 0.18 : 0), now, 0.1);
  }
  beep(high: boolean) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime;
    o.frequency.value = high ? 1050 : 520; g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + (high ? 0.6 : 0.2));
    o.connect(g); g.connect(this.out); o.start(); o.stop(t + 0.7);
  }
  mute(m: boolean) { this.out.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.05); }
  pause(p: boolean) { void (p ? this.ctx.suspend() : this.ctx.resume()); }
  close() { void this.ctx.close(); }
}

const TOPS = [24, 34, 44, 54, 64, 74, 84, 97];
export function gear(v: number): { n: number; rpm: number } {
  const i = Math.max(0, TOPS.findIndex((t) => v < t)), lo = i ? TOPS[i - 1] * 0.86 : 0, n = v >= 97 ? 7 : i;
  return { n: n + 1, rpm: Math.max(0.15, Math.min(1, (v - lo) / (TOPS[n] - lo))) };
}
