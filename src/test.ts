/* Test helpers for the browser console: drive the scene by hand and write with synthetic pointer events. */
const B = () => ([...document.querySelectorAll("div")] as any[]).find((d) => d.__beach)!.__beach;
export const hold = () => { const r = B(); r.p = { ...r.p, play: false }; };
const tick = (r: any, dt: number) => { r.time += dt; r.U.uTime.value = r.time; r.writing(dt); r.flood(dt); };
const rest = () => new Promise((f) => setTimeout(f, 30));
export const step = async (sec: number) => { const r = B(); let n = 0; for (let t = 0; t < sec; t += 1 / 30) { tick(r, 1 / 30); if (++n % 15 === 0) await rest(); } };
export const quick = (sec: number) => { const r = B(); for (let t = 0; t < sec; t += 1 / 30) { r.time += 1 / 30; r.flood(1 / 30); } r.render(1 / 60, 1 / 60); };
/* text in fractions of the canvas */
export function write(x0 = 0.3, y0 = 0.66, w = 0.4, h = 0.16) {
  const c = document.querySelector("canvas")!, b = c.getBoundingClientRect(), ev = (t: string, x: number, y: number) => c.dispatchEvent(new PointerEvent(t, { pointerId: 1, clientX: b.left + x * b.width, clientY: b.top + y * b.height, button: 0, bubbles: true, pointerType: "mouse" }));
  const line = (p: [number, number][]) => { ev("pointerdown", x0 + p[0][0] * w, y0 + p[0][1] * h); p.slice(1).forEach((q) => ev("pointermove", x0 + q[0] * w, y0 + q[1] * h)); const l = p[p.length - 1]; ev("pointerup", x0 + l[0] * w, y0 + l[1] * h); };
  const seg = (a: [number, number], d: [number, number]) => line(Array.from({ length: 12 }, (_, i) => [a[0] + ((d[0] - a[0]) * i) / 11, a[1] + ((d[1] - a[1]) * i) / 11]));
  const arc = (cx: number, cy: number, rx: number, ry: number, a: number, z: number) => line(Array.from({ length: 30 }, (_, i) => { const t = a + ((z - a) * i) / 29; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; }));
  seg([0, 0], [0, 1]); seg([0.14, 0], [0.14, 1]); seg([0, 0.5], [0.14, 0.5]); arc(0.27, 0.68, 0.06, 0.32, 0, -5.6); seg([0.40, 0], [0.40, 1]); seg([0.47, 0], [0.47, 1]); arc(0.58, 0.68, 0.055, 0.32, 0, 6.3);
  line(Array.from({ length: 50 }, (_, i) => { const t = (i / 49) * 6.283; return [0.86 + 0.0068 * 16 * Math.sin(t) ** 3, 0.5 - 0.036 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]; }));
}
/* farthest wet point up the beach right now, as seen by the simulation: [lowest, middle, highest] across the view */
export const reach = () => { const r = B(), t = r.sea.s[0], px = new Float32Array(768 * 256 * 4); r.gl.readRenderTargetPixels(t, 0, 0, 768, 256, px); const e: number[] = []; let bad = 0; for (let x = 0; x < 768; x += 4) { let m = 0; for (let z = 0; z < 256; z++) { const h = px[(z * 768 + x) * 4]; if (!(h < 5)) bad++; if (h > 0.003) m = z; } e.push(-5.2 + m * 0.0625); } e.sort((a, b) => a - b); return [e[0], e[96], e[191], bad].map((v) => +v.toFixed(2)); };
/* true cost of a frame: draws n frames and waits for the graphics card to finish them */
export const cost = async (n = 40) => { const r = B(), g = r.gl.getContext(), px = new Uint8Array(4), out: number[] = []; const done = () => { g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); };
  for (let i = 0; i < n; i++) { done(); const t = performance.now(); r.render(1 / 60, 1 / 60); done(); out.push(performance.now() - t); if (i % 5 === 4) await rest(); } out.sort((a, b) => a - b); const c = r.gl.domElement; return { size: c.width + "x" + c.height, median: +out[n >> 1].toFixed(1), p95: +out[Math.floor(n * 0.95)].toFixed(1) }; };

/* a contact sheet: n moments, gap seconds apart, laid over the page for one screenshot. crop is [x, y, w, h] as fractions */
export const strip = async (n = 9, gap = 0.6, cols = 3, crop = [0, 0.3, 1, 0.7]) => { document.getElementById("strip")?.remove(); const r = B(), src = r.gl.domElement as HTMLCanvasElement, c = document.createElement("canvas"); c.id = "strip"; const W = innerWidth, w = W / cols, h = (w * src.height * crop[3]) / (src.width * crop[2]); c.width = W; c.height = Math.ceil(n / cols) * h; c.style.cssText = "position:fixed;left:0;top:0;z-index:99"; const g = c.getContext("2d")!;
  for (let i = 0; i < n; i++) { await step(gap); r.render(1 / 60, 0); g.drawImage(src, crop[0] * src.width, crop[1] * src.height, crop[2] * src.width, crop[3] * src.height, (i % cols) * w, Math.floor(i / cols) * h, w - 3, h - 3); await rest(); } document.body.append(c); };
/* the roughest sea the controls allow, for a long time: is the simulation still sane? */
export const storm = async (sec = 60, size = 1.8) => { const r = B(), t = r.sea.s; r.p = { ...r.p, waveSize: size, waveReach: size, waveGap: 4 }; r.shore.size = size; r.shore.every = 4; let worst = 0, bad = 0; for (let s = 0; s < sec; s += 2) { for (let i = 0; i < 60; i++) { r.shore.want = 2; r.time += 1 / 30; r.flood(1 / 30); } await rest(); const px = new Float32Array(768 * 256 * 4); r.gl.readRenderTargetPixels(t[0], 0, 0, 768, 256, px); for (let i = 0; i < px.length; i += 4) { if (!(px[i] < 50)) bad++; else worst = Math.max(worst, px[i]); } } return { deepest: +worst.toFixed(2), bad }; };
/* writes, then follows it until the sand is clean */
export const erase = async () => { const r = B(), o: any[] = []; let t = 0; while (r.box.any && t < 40) { await step(0.5); r.gl.getContext().flush(); await new Promise((f) => setTimeout(f, 60)); t += 0.5; if (t % 2 === 0) o.push(`${t}s left to z ${r.box.z1.toFixed(1)}, want ${r.shore.want.toFixed(2)}, reach ${reach().join(" ")}`); } return { clean: !r.box.any, t, o }; };
export const unstrip = () => document.getElementById("strip")?.remove();

/* where a frame's time goes: the simulation, then the drawing with each object left out */
export const parts = async (n = 16) => { const r = B(), g = r.gl.getContext(), px = new Uint8Array(4), done = () => { g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); }, o: any = {};
  const t = async (k: string, f: () => void) => { const a: number[] = []; for (let i = 0; i < n; i++) { done(); const s = performance.now(); f(); done(); a.push(performance.now() - s); if (i % 5 === 4) await rest(); } a.sort((x, y) => x - y); o[k] = +a[n >> 1].toFixed(1); };
  await t("sim", () => r.flood(1 / 60)); await t("draw", () => r.render(1 / 60, 0)); const c = r.scene.children; for (const [i, k] of ["sand", "water", "sky"].entries()) { c[i].visible = false; await t("draw without " + k, () => r.render(1 / 60, 0)); c[i].visible = true; } o.size = r.gl.domElement.width; return o; };

/* tries small changes to the water shader and times each one */
export const trial = async (list: [string, string, string][]) => { const r = B(), m = r.scene.children[1].material, src = m.fragmentShader, o: any = {}; for (const [k, a, b] of [["as is", "", ""], ...list] as [string, string, string][]) { m.fragmentShader = a ? src.split(a).join(b) : src; if (a && m.fragmentShader === src) { o[k] = "no match"; continue; } m.needsUpdate = true; r.render(1 / 60, 0); await rest(); o[k] = (await parts(9)).draw; } m.fragmentShader = src; m.needsUpdate = true; return o; };
