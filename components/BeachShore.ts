/* The sea's timing. Every wave is one object with an arrival time, so the breaker you see offshore is the same one that
   later runs into the water simulation (BeachWater) and washes up the sand. */
export const SHORE_PERIOD = 48, WAVES = 8;
const TAU = Math.PI * 2, K = TAU / SHORE_PERIOD, ENTERS = 3.6; // seconds before arrival that a wave reaches the simulated part

interface Wave { at: number; amp: number; seed: number; big: number }
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

export class Shore {
  waves: Wave[] = []; uniform = new Float32Array(WAVES * 4);
  clock = 0; private n = 0; private hurry = 1;
  size = 1; every = 6;
  /* extra strength for the next wave, 0 to about 1.5. Used to reach writing that is far up the beach. */
  want = 0;

  constructor() { this.clock = 20; this.fill(12); }
  /* extra strength of the wave that is running into the sand right now */
  get landing() { let b = 0; for (const w of this.waves) { const t = w.at - this.clock; b = Math.max(b, w.big * Math.max(0, 1 - Math.abs(t - 2.6) / 1.6)); } return b; }
  private fill(from: number) {
    let last = this.waves.length ? this.waves[this.waves.length - 1].at : from;
    while (last < this.clock + 46) { const s = this.n++; last += this.every * (0.8 + 0.4 * hash(s + 0.3)); this.waves.push({ at: last, amp: 0.74 + 0.42 * hash(s + 5.1), seed: hash(s + 2.2) * TAU, big: 0 }); }
    this.waves = this.waves.filter((w) => w.at > this.clock - 9);
  }
  step(dt: number) {
    const next = this.waves.find((w) => w.at > this.clock + ENTERS);
    this.hurry += ((this.want > 0 && next && !this.waves.some((w) => w.big > 0.3 && w.at <= this.clock + ENTERS && w.at > this.clock - 1) ? 1.7 : 1) - this.hurry) * (1 - Math.exp(-dt * 1.5));
    this.clock += dt * this.hurry; this.fill(0);
    for (const w of this.waves) if (w.at > this.clock + ENTERS) w.big += ((w === next ? this.want : 0) - w.big) * (1 - Math.exp(-dt * 2.4));
    const u = this.uniform; u.fill(0);
    this.waves.slice(0, WAVES).forEach((w, i) => { u[i * 4] = w.at - this.clock; u[i * 4 + 1] = w.amp * this.size * (1 + 0.4 * w.big); u[i * 4 + 2] = w.seed; u[i * 4 + 3] = w.big; });
    for (let i = this.waves.length; i < WAVES; i++) u[i * 4] = 99;
  }
}
/* The beach is not flat across: shallow bays and points a few metres wide bend the water into curved tongues. */
export const sandHeight = (x: number, z: number) => {
  const cusp = Math.min(1, Math.max(0, (z + 1.5) / 4)), c = cusp * cusp * (3 - 2 * cusp);
  return (z > 0 ? 0.76 * Math.log(1 + z * 0.145) : -5.5 * (1 - Math.exp(z * 0.0145))) + c * (0.03 * Math.sin(K * 5 * x + 1.3 + 0.6 * Math.sin(K * 2 * x)) + 0.014 * Math.sin(K * 13 * x + z * 0.35 + 0.4) + 0.006 * Math.sin(K * 29 * x - z * 0.9));
};
