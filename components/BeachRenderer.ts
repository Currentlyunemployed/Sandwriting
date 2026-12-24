import * as THREE from "three";
import { LOOKS, lookState, mixLook, type BeachLook, type LookState } from "./BeachLooks";
import { Shore, sandHeight } from "./BeachShore";
import { BeachWater } from "./BeachWater";
import * as S from "./BeachShaders";

export type BeachAngle = "front" | "left" | "right" | "low" | "write";
export const ANGLES: Record<BeachAngle, { label: string; yaw: number; pitch: number; up: number; z: number; fov: number }> = {
  front: { label: "Front", yaw: 0, pitch: -13, up: 1.95, z: 7.7, fov: 50 },
  left: { label: "Look left", yaw: -36, pitch: -11, up: 1.75, z: 4.9, fov: 52 },
  right: { label: "Look right", yaw: 36, pitch: -11, up: 1.75, z: 4.9, fov: 52 },
  low: { label: "Low", yaw: 0, pitch: -4.5, up: 0.8, z: 5.6, fov: 48 },
  write: { label: "Close up", yaw: 0, pitch: -21, up: 2.2, z: 7.1, fov: 48 },
};

export interface BeachParams {
  look: BeachLook; angle: BeachAngle; turn: number; tilt: number; height: number; zoom: number; dragView: boolean;
  fingerSize: number; grooveDepth: number; washAfter: number; autoWash: boolean; pen: boolean;
  waveSize: number; waveGap: number; waveReach: number; sandFoam: number; clarity: number; caustics: number; wetShine: number; waterColor: string; sandColor: string;
  glow: number; saturation: number; play: boolean; speed: number; quality: number;
}
export interface BeachEvents { onWriting?: (hasWriting: boolean) => void; onView?: (moved: boolean) => void; onLost?: () => void; onRestored?: (canvas: HTMLCanvasElement) => void }

/* a pen as the mouse pointer; its tip is where the line starts */
const PEN = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M3 29l2-8L22 4a3 3 0 0 1 4.200 0l1.800 1.800a3 3 0 0 1 0 4.200L11 27z" fill="#fff" stroke="#33262a" stroke-width="1.800" stroke-linejoin="round"/><path d="M5 21l6 6M19 7l6 6" stroke="#33262a" stroke-width="1.800"/><path d="M3 29l1-4 3 3z" fill="#33262a"/></svg>')}") 3 29, crosshair`;
const D2R = Math.PI / 180, clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const MAX_SEG = 384;

export class BeachRenderer {
  private gl: THREE.WebGLRenderer; private cam = new THREE.PerspectiveCamera(50, 1, 0.12, 6000); private shore = new Shore();
  private scene = new THREE.Scene(); private quadScene = new THREE.Scene(); private quadCam = new THREE.Camera(); private quad: THREE.Mesh;
  private U: Record<string, THREE.IUniform>; private junk: { dispose(): void }[] = []; private raf = 0; private ro: ResizeObserver; private io: IntersectionObserver; private seen = true;
  private sea!: BeachWater; private left: THREE.WebGLRenderTarget; private leftMat: THREE.ShaderMaterial; private leftPx = new Uint8Array(32 * 32 * 4); private asking = false; private asked = 0; private draw: THREE.WebGLRenderTarget; private main!: THREE.WebGLRenderTarget; private blooms: THREE.WebGLRenderTarget[] = [];
  private stampScene = new THREE.Scene(); private stampGeo: THREE.InstancedBufferGeometry; private segs: number[] = []; private wear: THREE.ShaderMaterial; private down: THREE.ShaderMaterial; private final: THREE.ShaderMaterial;
  private cloud: THREE.WebGLRenderTarget[]; private cloudMat: THREE.ShaderMaterial; private sketch: THREE.WebGLRenderTarget[]; private bake!: { strip: number; strips: number; to: THREE.WebGLRenderTarget; quick: boolean }; private skyMs = 0;
  private A: LookState; private B: LookState; private cur: LookState; private mix = 1; private shown: BeachLook;
  private view = { yaw: 0, pitch: 0, up: 0, z: 0, fov: 0 }; private vel = { yaw: 0, pitch: 0, up: 0, z: 0, fov: 0 }; private nudge = { yaw: 0, pitch: 0 };
  private last = 0; private time = 0; private dt = 1 / 60; private scale = 1; private avg = 16; private calm = 0; private failed = 0;
  private hand = { id: -1, mode: "" as "" | "write" | "look", x: 0, y: 0, pts: [] as THREE.Vector2[] };
  private box = { any: false, z1: -9, idle: 0, n: 0 };
  stats = { ms: 16, scale: 1 };

  constructor(private host: HTMLElement, private p: BeachParams, private ev: BeachEvents = {}, reuse?: HTMLCanvasElement) {
    const gl = (this.gl = new THREE.WebGLRenderer({ canvas: reuse, antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: false }));
    gl.outputColorSpace = THREE.LinearSRGBColorSpace; gl.autoClear = false; gl.toneMapping = THREE.NoToneMapping;
    const cv = gl.domElement; Object.assign(cv.style, { position: "absolute", inset: "0", width: "100%", height: "100%", display: "block", touchAction: "none" }); host.prepend(cv);

    this.left = this.rt(32, 32, THREE.UnsignedByteType);
    this.draw = this.rt(gl.capabilities.maxTextureSize >= 4096 && p.quality > 0.6 ? 3072 : 2048, gl.capabilities.maxTextureSize >= 4096 && p.quality > 0.6 ? 1536 : 1024, THREE.HalfFloatType);
    const wide = (w: number, h: number) => { const t = this.rt(w, h, THREE.HalfFloatType); t.texture.generateMipmaps = true; t.texture.minFilter = THREE.LinearMipmapLinearFilter; return t; }, fineSky = p.quality > 0.6;
    this.cloud = [0, 1].map(() => (fineSky ? wide(2560, 864) : wide(1536, 512))); this.sketch = [0, 1].map(() => wide(640, 216));

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.quadScene.add(this.quad);
    const foam = this.bakeTile(S.FOAM_FS, 1024), ripple = this.bakeTile(S.RIPPLE_FS, 1024, THREE.HalfFloatType), grain = this.bakeTile(S.GRAIN_FS, 1024);

    this.shown = p.look; this.A = lookState(p.look); this.B = lookState(p.look); this.cur = lookState(p.look);
    const u = (value: any) => ({ value });
    this.U = {
      uSim: u(null), uFlow: u(null), uWetMap: u(null), uPhase: u(0), uFoam: u(foam), uRipple: u(ripple), uGrain: u(grain), uDraw: u(this.draw.texture), uPalmTex: u(this.palms()), uCloudA: u(this.cloud[0].texture), uCloudB: u(this.cloud[1].texture), uCloudMix: u(1), uDrift: u(0),
      uWave: u(Array.from({ length: 8 }, () => new THREE.Vector4(99, 0, 0, 0))), uTime: u(0), uHasDraw: u(0), uPalm: u(0), uGroove: u(1), uCausticAmt: u(1), uSheen: u(1), uMurk: u(0.4), uClear: u(1), uSandFoam: u(1),
      uSand: u(new THREE.Color()), uWet: u(new THREE.Color()), uFoamCol: u(new THREE.Color()), uAbsorb: u(new THREE.Vector3()), uShallow: u(new THREE.Color()), uDeep: u(new THREE.Color()),
      uZenith: u(new THREE.Color()), uMid: u(new THREE.Color()), uHorizon: u(new THREE.Color()), uGlow: u(new THREE.Color()), uSunCol: u(new THREE.Color()), uAmb: u(new THREE.Color()), uSunDir: u(new THREE.Vector3()), uKeyDir: u(new THREE.Vector3()),
      uGlowAmt: u(0), uSunPow: u(1), uDisc: u(1), uAmbPow: u(1), uHaze: u(1),
    };
    this.cloudMat = this.mat(S.FULL_VS, S.CLOUD_FS, { uVol: u(this.volume()), uSunDir: u(new THREE.Vector3()), uLit: u(new THREE.Color()), uShade: u(new THREE.Color()), uCir: u(new THREE.Color()), uHor: u(new THREE.Color()), uSunC: u(new THREE.Color()), uCover: u(0.4), uCirrus: u(1), uSeed: u(0) });
    this.wear = this.mat(S.FULL_VS, S.WEAR_FS, { ...this.U, uDt: u(0), uFade: u(0) }); Object.assign(this.wear, { blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    this.down = this.mat(S.FULL_VS, S.DOWN_FS, { uSrc: u(null), uPx: u(new THREE.Vector2()), uFirst: u(0) });
    this.final = this.mat(S.FULL_VS, S.FINAL_FS, { uSrc: u(null), uB1: u(null), uB2: u(null), uB3: u(null), uB4: u(null), uPx: u(new THREE.Vector2()), uBloom: u(0.3), uTime: this.U.uTime, uSat: u(1) });

    this.leftMat = this.mat(S.FULL_VS, S.LEFT_FS, { uDraw: this.U.uDraw });
    this.sea = new BeachWater(gl, (m, t) => this.pass(m, t), this.U); this.junk.push(this.sea); this.shore.size = p.waveSize; this.shore.every = p.waveGap;
    for (let i = 0; i < 100; i++) this.flood(1 / 30);   // start with a wave already on the sand

    // sky, sand, sea
    const add = (g: THREE.BufferGeometry, m: THREE.ShaderMaterial, order: number) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; this.scene.add(o); this.junk.push(g); return o; };
    const sand = this.mat(S.SAND_VS, S.SAND_FS, this.U); sand.depthTest = sand.depthWrite = true; sand.side = THREE.DoubleSide;
    const water = this.mat(S.WATER_VS, S.WATER_FS, this.U); water.depthTest = water.depthWrite = true; water.side = THREE.DoubleSide; water.transparent = true; water.polygonOffset = true; water.polygonOffsetFactor = -1; water.polygonOffsetUnits = -4;
    const sky = this.mat(S.SKY_VS, S.SKY_FS, this.U); sky.depthTest = true; sky.side = THREE.BackSide;
    const xs = axis(12, 0.3, 1.09, 2600), low = p.quality <= 0.6;
    const zs: number[] = []; { let z = 9, s = 0.3; while (z > -5200) { zs.push(z); s = z > 7 ? 0.3 : z > -3.5 ? 0.2 : z > -10 ? (low ? 0.2 : 0.14) : s * (z > -40 ? 1.028 : 1.09); z -= s; } }
    const zsand: number[] = []; for (let z = 70, s = 6; z > -1.4; ) { zsand.push(z); s = z > 14 ? 5 : 0.4; z -= s; } zsand.push(-1.4);
    add(sheet(axis(14, 0.5, 1.12, 2600), zsand), sand, 0); add(sheet(xs, zs), water, 1); add(new THREE.SphereGeometry(1, 48, 32), sky, 2);

    // finger strokes
    const g = (this.stampGeo = new THREE.InstancedBufferGeometry()); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("seg", new THREE.InstancedBufferAttribute(new Float32Array(MAX_SEG * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute("rad", new THREE.InstancedBufferAttribute(new Float32Array(MAX_SEG), 1).setUsage(THREE.DynamicDrawUsage)); this.junk.push(g);
    const sm = this.mat(S.STAMP_VS, S.STAMP_FS, { uGrain: u(grain) }); Object.assign(sm, { blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide });
    const st = new THREE.Mesh(g, sm); st.frustumCulled = false; this.stampScene.add(st);
    this.clearDraw();

    // The clouds are heavy to paint. A small, quick picture goes up first; the sharp one is painted a sliver at a time while the beach plays, then fades in
    this.paint(p.look, true); this.bake.strips = 8; this.bakeStrip(); this.skyMs = this.timed(() => { while (this.bake.strip < 8) this.bakeStrip(); }) * 8 / 7;
    this.mix = 1; this.resize(); this.aim(true); this.touch(); this.calibrate();
    cv.addEventListener("pointerdown", this.onDown); cv.addEventListener("pointermove", this.onMove); cv.addEventListener("pointerup", this.onUp); cv.addEventListener("pointercancel", this.onUp);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host); this.resize();
    this.io = new IntersectionObserver((e) => { this.seen = e[e.length - 1].isIntersecting; this.wake(); }); this.io.observe(host);
    cv.addEventListener("webglcontextlost", this.lost); document.addEventListener("visibilitychange", this.wake); this.frame(performance.now());
  }

  /* ---- setup helpers ---- */
  private mat(vs: string, fs: string, uniforms: Record<string, THREE.IUniform>) { const m = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false }); this.junk.push(m); return m; }
  private rt(w: number, h: number, type: THREE.TextureDataType, samples = 0, depth = false) { const t = new THREE.WebGLRenderTarget(w, h, { type, format: THREE.RGBAFormat, depthBuffer: depth, samples, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); this.junk.push(t); return t; }
  private pass(m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.gl.setRenderTarget(t); this.gl.render(this.quadScene, this.quadCam); }
  private bakeTile(fs: string, n: number, type: THREE.TextureDataType = THREE.UnsignedByteType) {
    const t = this.rt(n, n, type), x = t.texture; x.wrapS = x.wrapT = THREE.RepeatWrapping; x.generateMipmaps = true; x.minFilter = THREE.LinearMipmapLinearFilter; x.anisotropy = Math.min(4, this.gl.capabilities.getMaxAnisotropy());
    this.pass(this.mat(S.FULL_VS, fs, {}), t); return x;
  }
  private volume() {
    // a small repeating block of cloud noise: R billows, G fine cells
    const n = 48, d = new Uint8Array(n * n * n * 2), h = (x: number, y: number, z: number, s: number) => { let k = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177); k = Math.imul(k ^ (k >>> 13), 1274126177); return ((k ^ (k >>> 16)) >>> 0) / 4294967296; };
    const cells = (P: number, s: number) => { const a = new Float32Array(P * P * P * 3); for (let i = 0, z = 0; z < P; z++) for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) for (let c = 0; c < 3; c++) a[i++] = h(x, y, z, s + c); return a; };
    const wor = (a: Float32Array, P: number, u: number, v: number, w: number) => { u *= P; v *= P; w *= P; const X = Math.floor(u), Y = Math.floor(v), Z = Math.floor(w); let m = 9; for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const c = (((Z + k + P) % P) * P * P + ((Y + j + P) % P) * P + ((X + i + P) % P)) * 3, x = X + i + a[c] - u, y = Y + j + a[c + 1] - v, z = Z + k + a[c + 2] - w, r = x * x + y * y + z * z; if (r < m) m = r; } return 1 - Math.min(1, Math.sqrt(m)); };
    const c4 = cells(4, 1), c8 = cells(8, 5), c14 = cells(14, 9), c5 = cells(5, 21);
    for (let i = 0, z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n, v = y / n, w = z / n, b = wor(c8, 8, u, v, w), f = wor(c14, 14, u, v, w); d[i++] = 255 * clamp((wor(c4, 4, u, v, w) * 0.5 + wor(c5, 5, u, v, w) * 0.22 + b * 0.2 + f * 0.08 - 0.25) * 1.75, 0, 1); d[i++] = 255 * clamp(1 - (b * 0.55 + f * 0.45), 0, 1); }
    const t = new THREE.Data3DTexture(d, n, n, n); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; this.junk.push(t); return t;
  }
  private palms() {
    const n = 2048, c = document.createElement("canvas"); c.width = c.height = n; const g = c.getContext("2d", { willReadFrequently: true })!; g.fillStyle = "#000"; g.fillRect(0, 0, n, n); g.strokeStyle = g.fillStyle = "#fff"; g.lineCap = "round";
    let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const tree = (x: number, y: number, R: number) => { const k = 11; for (let i = 0; i < k; i++) { const a = (i / k) * 6.283 + r() * 0.35, L = R * (0.8 + r() * 0.3), bend = (r() - 0.5) * 0.9; let px = x, py = y, an = a; const N = 20;
        for (let j = 1; j <= N; j++) { const t = j / N; an = a + bend * t * t; const nx = px + (Math.cos(an) * L) / N, ny = py + (Math.sin(an) * L) / N; g.lineWidth = 6 * (1 - t) + 2; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
          const l = R * 0.34 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.12)) * (0.85 + r() * 0.3); for (const q of [-1, 1]) { const b = an + q * (1.05 - 0.45 * t); g.lineWidth = 4.6 * (1 - t * 0.45); g.beginPath(); g.moveTo(nx, ny); g.quadraticCurveTo(nx + Math.cos(b) * l * 0.6, ny + Math.sin(b) * l * 0.6, nx + Math.cos(b - q * 0.3) * l, ny + Math.sin(b - q * 0.3) * l); g.stroke(); } px = nx; py = ny; } }
      g.lineWidth = 15; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + R * 0.9, y + R * 0.35, x + R * 2.4, y + R * 0.75); g.stroke(); };
    [[700, 440, 116], [850, 590, 122], [668, 690, 108], [300, 660, 116], [170, 480, 104], [905, 370, 110], [500, 800, 104]].forEach(([x, y, R]) => tree(x * 2, y * 2, R * 2));
    // soften everything once at the end: blurring each leaf by itself is so slow that the graphics card can give up
    const o = document.createElement("canvas"); o.width = o.height = n; const b = o.getContext("2d", { willReadFrequently: true })!; b.filter = "blur(2px)"; b.drawImage(c, 0, 0);
    const t = new THREE.CanvasTexture(o); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; this.junk.push(t); return t;
  }

  /* ---- light ---- */
  private paint(k: BeachLook, quick: boolean) {
    const s = lookState(k), u = this.cloudMat.uniforms; u.uSunDir.value.copy(s.sunDir); u.uLit.value.copy(s.cloudLit); u.uShade.value.copy(s.cloudShade); u.uCir.value.copy(s.cirrusCol); u.uHor.value.copy(s.horizon); u.uSunC.value.copy(s.sun); u.uCover.value = s.cover; u.uCirrus.value = s.cirrus; u.uSeed.value = s.seed;
    const U = this.U, set = quick ? this.sketch : this.cloud, to = set[0].texture === U.uCloudB.value ? set[1] : set[0], q = this.sketch[0], ms = (this.skyMs * to.width * to.height) / (q.width * q.height);
    this.bake = { strip: 0, strips: quick ? clamp(Math.ceil(ms / 6), 1, 32) : clamp(Math.ceil(ms / 3), 48, 640), to, quick }; if (quick) { U.uCloudA.value = U.uCloudB.value; U.uCloudB.value = to.texture; this.mix = 0; }
  }
  private bakeStrip() {
    const b = this.bake, t = b.to, at = (i: number) => Math.round((i * t.width) / b.strips), x = at(b.strip++); t.scissorTest = true; t.scissor.set(x, 0, at(b.strip) - x, t.height); t.texture.generateMipmaps = b.strip === b.strips; this.pass(this.cloudMat, t);
  }
  private light(dt: number) {
    const b = this.bake, busy = b.strip < b.strips;
    if (busy && b.quick) this.bakeStrip();
    else if (this.mix < 1) this.mix = Math.min(1, this.mix + dt / 1.8);
    else if (this.shown !== this.p.look) { this.shown = this.p.look; this.A = this.B; this.B = lookState(this.shown); this.paint(this.shown, true); }
    else if (b.quick) this.paint(this.shown, false);
    else if (busy) { this.bakeStrip(); if (b.strip === b.strips) { this.A = this.B; this.U.uCloudA.value = this.U.uCloudB.value; this.U.uCloudB.value = b.to.texture; this.mix = 0; } }
    const m = this.mix, e = m * m * (3 - 2 * m), c = this.cur, U = this.U, p = this.p; mixLook(c, this.A, this.B, e); U.uCloudMix.value = e;
    U.uZenith.value.copy(c.zenith); U.uMid.value.copy(c.mid); U.uHorizon.value.copy(c.horizon); U.uGlow.value.copy(c.glow); U.uSunCol.value.copy(c.sun); U.uAmb.value.copy(c.amb); U.uSunDir.value.copy(c.sunDir);
    U.uKeyDir.value.copy(c.sunDir); U.uKeyDir.value.y = Math.max(U.uKeyDir.value.y, 0.3); U.uKeyDir.value.normalize();
    U.uGlowAmt.value = c.glowAmt; U.uSunPow.value = c.sunPow; U.uDisc.value = c.disc; U.uAmbPow.value = c.ambPow; U.uHaze.value = c.haze; U.uPalm.value = c.palm;
    U.uSand.value.copy(c.sand); U.uWet.value.copy(c.wet); U.uFoamCol.value.copy(c.foam); U.uShallow.value.copy(c.shallow); U.uDeep.value.copy(c.deep);
    if (p.sandColor) { const t = new THREE.Color(p.sandColor); U.uSand.value.copy(t); U.uWet.value.copy(t).multiply(new THREE.Color(0.58, 0.5, 0.45)); }
    if (p.waterColor) { const t = new THREE.Color(p.waterColor); U.uShallow.value.copy(t); U.uDeep.value.copy(t).multiplyScalar(0.42); }
    U.uAbsorb.value.copy(c.absorb).multiplyScalar(1 / Math.max(p.clarity, 0.2)); U.uMurk.value = c.murk / Math.max(p.clarity, 0.2); U.uCausticAmt.value = c.caustic * p.caustics; U.uSheen.value = p.wetShine; U.uSandFoam.value = p.sandFoam; U.uGroove.value = p.grooveDepth;
    U.uDrift.value = 0.006 * Math.sin(this.time * 0.012); this.final.uniforms.uBloom.value = 0.34 * p.glow; this.final.uniforms.uSat.value = p.saturation;
  }

  /* ---- camera ---- */
  private aim(now = false, dt = 0) {
    const a = ANGLES[this.p.angle] ?? ANGLES.front, p = this.p, portrait = clamp(1.25 - this.cam.aspect, 0, 0.8);
    const to = { yaw: clamp(a.yaw + p.turn + this.nudge.yaw, -58, 58), pitch: clamp(a.pitch + p.tilt + this.nudge.pitch, -34, 9), up: Math.max(0.35, a.up * p.height), z: a.z, fov: clamp((a.fov + portrait * 22) / p.zoom, 18, 82) };
    const w = this.hand.mode === "look" ? 16 : 3.6;   // a spring with no overshoot; quicker while the view is being dragged
    for (const k of ["yaw", "pitch", "up", "z", "fov"] as const) { if (now) { this.view[k] = to[k]; this.vel[k] = 0; continue; } const x = this.view[k] - to[k], e = Math.exp(-w * dt), j = (this.vel[k] + w * x) * dt; this.vel[k] = (this.vel[k] - w * j) * e; this.view[k] = to[k] + (x + j) * e; }
    const v = this.view, c = this.cam; c.position.set(0, sandHeight(0, v.z) + v.up, v.z); c.rotation.set(v.pitch * D2R, -v.yaw * D2R, 0, "YXZ"); if (c.fov !== v.fov) { c.fov = v.fov; c.updateProjectionMatrix(); } c.updateMatrixWorld();
  }
  resetView() { this.nudge.yaw = this.nudge.pitch = 0; this.ev.onView?.(false); }

  /* ---- writing ---- */
  private ground(e: { clientX: number; clientY: number }) {
    const b = this.gl.domElement.getBoundingClientRect(), d = new THREE.Vector3(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2, 0.5).unproject(this.cam).sub(this.cam.position).normalize(), o = this.cam.position;
    if (d.y > -0.02) return null; let t = (o.y - 0.2) / -d.y; for (let i = 0; i < 12; i++) t = (sandHeight(o.x + d.x * t, o.z + d.z * t) - o.y) / d.y;
    const x = o.x + d.x * t, z = o.z + d.z * t; return Math.abs(x) < S.MAP.x - 0.2 && z < S.MAP.z1 - 0.2 && z > 0.35 ? new THREE.Vector2(x, z) : null;
  }
  private onDown = (e: PointerEvent) => {
    if (this.hand.mode || (e.pointerType === "mouse" && e.button > 2)) return; const g = e.button === 0 && this.p.pen ? this.ground(e) : null; if (!g && !this.p.dragView) return;
    this.hand = { id: e.pointerId, mode: g ? "write" : "look", x: e.clientX, y: e.clientY, pts: g ? [g] : [] }; try { this.gl.domElement.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    if (!g) this.gl.domElement.style.cursor = "grabbing"; if (g) { this.mark(g, g); }
  };
  private onMove = (e: PointerEvent) => {
    const h = this.hand; if (!h.mode) { this.gl.domElement.style.cursor = this.p.pen && this.ground(e) ? PEN : this.p.dragView ? "grab" : "default"; return; }
    if (e.pointerId !== h.id) return;
    if (h.mode === "look") { const k = this.view.fov / this.host.clientHeight; this.nudge.yaw -= (e.clientX - h.x) * k; this.nudge.pitch += (e.clientY - h.y) * k; const a = ANGLES[this.p.angle]; this.nudge.yaw = clamp(this.nudge.yaw, -58 - a.yaw - this.p.turn, 58 - a.yaw - this.p.turn); this.nudge.pitch = clamp(this.nudge.pitch, -34 - a.pitch - this.p.tilt, 9 - a.pitch - this.p.tilt); h.x = e.clientX; h.y = e.clientY; this.ev.onView?.(true); return; }
    const ev = e.getCoalescedEvents?.() ?? []; for (const q of ev.length ? ev : [e]) { const g = this.ground(q); if (!g) { h.pts = []; continue; } this.trace(g); }
  };
  private onUp = (e: PointerEvent) => { const h = this.hand; if (e.pointerId !== h.id) return; if (h.mode === "write" && h.pts.length > 1) this.mark(mid(h.pts[h.pts.length - 2], h.pts[h.pts.length - 1]), h.pts[h.pts.length - 1]); this.hand = { id: -1, mode: "", x: 0, y: 0, pts: [] }; if (h.mode === "write") this.box.idle = 0; this.gl.domElement.style.cursor = this.p.pen && h.mode === "write" ? PEN : this.p.dragView ? "grab" : "default"; };
  /* joins the pointer's positions with curves, so fast writing stays round */
  private trace(g: THREE.Vector2) {
    const P = this.hand.pts; if (P.length && P[P.length - 1].distanceTo(g) < 0.006) return; P.push(g); if (P.length === 1) return this.mark(g, g); if (P.length === 2) return this.mark(P[0], mid(P[0], g));
    const c = P[P.length - 2], a = mid(P[P.length - 3], c), b = mid(c, g), n = clamp(Math.ceil((a.distanceTo(c) + c.distanceTo(b)) / 0.03), 1, 24); let q = a;
    for (let i = 1; i <= n; i++) { const t = i / n, s = 1 - t, r = new THREE.Vector2(a.x * s * s + 2 * c.x * s * t + b.x * t * t, a.y * s * s + 2 * c.y * s * t + b.y * t * t); this.mark(q, r); q = r; } if (P.length > 8) P.splice(0, 4);
  }
  private mark(a: THREE.Vector2, b: THREE.Vector2) {
    const s = this.segs, B = this.box; s.push(a.x, a.y, b.x, b.y, 0.036 * this.p.fingerSize); if (!B.any) this.ev.onWriting?.(true);
    this.asked = 0; B.any = true; B.idle = 0; B.n++; B.z1 = Math.max(B.z1, a.y, b.y);
  }
  private clearDraw() { const g = this.gl; g.setRenderTarget(this.draw); g.setClearColor(0, 0); g.clear(true, false, false); }
  washNow() { this.box.idle = 1e3; if (!this.box.any) this.calls = 1; }
  private calls = 0;
  private flood(dt: number) { this.shore.step(dt); const w = this.U.uWave.value as THREE.Vector4[]; for (let i = 0; i < 8; i++) w[i].fromArray(this.shore.uniform, i * 4); this.sea.push = this.p.waveReach * (1 + 0.42 * this.shore.landing); this.sea.step(dt); }
  private writing(dt: number) {
    const B = this.box, sh = this.shore, busy = this.hand.mode === "write"; if (!busy) B.idle += dt;
    // the ordinary waves wear away whatever they touch, all the time. Once the hand stops, the next ones come in stronger until it is all gone
    const done = B.any && !busy && (B.idle >= 1e3 || (this.p.autoWash && B.idle > this.p.washAfter));
    sh.want = done ? clamp((B.z1 - 1) * 0.42 + Math.min(B.idle, 30) * 0.06, 0.5, 2) : this.calls > 0 ? 0.8 : 0; if (this.calls > 0) this.calls -= dt / 6;
    if (B.any && !busy && !this.asking && (this.asked += dt) > 0.35) this.look();
    const n = Math.min(this.segs.length / 5, MAX_SEG);
    if (n) { const g = this.stampGeo, a = g.attributes.seg as THREE.InstancedBufferAttribute, r = g.attributes.rad as THREE.InstancedBufferAttribute; for (let i = 0; i < n; i++) { a.setXYZW(i, this.segs[i * 5], this.segs[i * 5 + 1], this.segs[i * 5 + 2], this.segs[i * 5 + 3]); r.setX(i, this.segs[i * 5 + 4]); } a.needsUpdate = r.needsUpdate = true; g.instanceCount = n; this.segs.splice(0, n * 5); this.gl.setRenderTarget(this.draw); this.gl.render(this.stampScene, this.quadCam); }
    if (B.any && dt > 0) { this.wear.uniforms.uDt.value = dt; this.wear.uniforms.uFade.value = 0; this.pass(this.wear, this.draw); }
    this.U.uHasDraw.value = B.any ? 1 : 0;
  }

  /* asks the graphics card, without waiting for it, how much writing is left */
  private look() {
    this.asked = 0; this.asking = true; this.pass(this.leftMat, this.left); const at = this.box.n;
    this.gl.readRenderTargetPixelsAsync(this.left, 0, 0, 32, 32, this.leftPx).then(() => {
      this.asking = false; const B = this.box; if (at !== B.n || !this.seen) return; let top = -1; for (let i = 0; i < 1024; i++) if (this.leftPx[i * 4] > 20) top = i >> 5;
      if (top < 0) { this.clearDraw(); Object.assign(B, { any: false, z1: -9 }); this.ev.onWriting?.(false); } else B.z1 = S.MAP.z0 + ((top + 1) / 32) * (S.MAP.z1 - S.MAP.z0);
    }).catch(() => { this.asking = false; });
  }

  /* ---- loop ---- */
  /* with the pen away, a finger moving up or down still scrolls the page */
  private touch() { const s = this.gl.domElement.style; s.touchAction = this.p.pen ? "none" : "pan-y"; if (!this.hand.mode && !this.p.pen) s.cursor = this.p.dragView ? "grab" : "default"; }
  setProps(p: BeachParams) { if (p.angle !== this.p.angle) this.resetView(); this.p = p; this.touch(); if (!p.play) this.wake(); }
  private resize() {
    const w = Math.max(2, this.host.clientWidth), h = Math.max(2, this.host.clientHeight), r = Math.min(window.devicePixelRatio || 1, 1.75) * this.scale * clamp(this.p.quality, 0.4, 1); this.gl.setPixelRatio(1); this.gl.setSize(Math.round(w * r), Math.round(h * r), false);
    const W = Math.round(w * r), H = Math.round(h * r); if (!this.main) { this.main = this.rt(W, H, THREE.HalfFloatType, 0, true); for (let i = 0; i < 5; i++) this.blooms.push(this.rt(2, 2, THREE.HalfFloatType)); }
    this.main.setSize(W, H); this.blooms.forEach((b, i) => b.setSize(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1)))); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }
  /* how long the graphics card really takes for something */
  private timed(f: () => void) { const g = this.gl.getContext() as WebGL2RenderingContext, px = new Uint8Array(4), wait = () => { g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); this.gl.setRenderTarget(null); }; wait(); const t = performance.now(); f(); wait(); return performance.now() - t; }
  /* times a few real frames before the first one is shown and picks a resolution this graphics card can hold at 60 a second */
  private calibrate() {
    const g = this.gl.getContext() as WebGL2RenderingContext, px = new Uint8Array(4), one = () => { const t = performance.now(); this.render(1 / 60, 1 / 60); g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); return performance.now() - t; };
    one(); one(); const ms = Math.min(one(), one(), one()); if (ms > 12.5) { this.scale = clamp(Math.sqrt(9.5 / (ms - 3)), 0.55, 1); this.resize(); }
  }
  /* the graphics card was reset: everything drawn so far is gone, so the beach has to be built again */
  private lost = (e: Event) => { e.preventDefault(); this.dead = true; cancelAnimationFrame(this.raf); this.raf = 0; const cv = this.gl.domElement; cv.addEventListener("webglcontextrestored", () => this.ev.onRestored?.(cv), { once: true }); this.ev.onLost?.(); };
  private dead = false;
  private wake = () => { if (!this.raf && !this.dead && this.seen && !document.hidden) { this.last = 0; this.raf = requestAnimationFrame(this.frame); } };
  private frame = (now: number) => {
    this.raf = 0; const gap = this.last ? now - this.last : 16.7; this.last = now;
    if (gap < 200) this.pace(gap); this.dt += (clamp(gap / 1000, 0.002, 0.05) - this.dt) * 0.2; const real = this.dt, dt = this.p.play ? real * this.p.speed : 0;
    this.render(real, dt); if (this.seen && !document.hidden) this.raf = requestAnimationFrame(this.frame);
  };
  /* keeps motion smooth by lowering the resolution a step when frames come late */
  private pace(ms: number) {
    this.avg += (ms - this.avg) * 0.04; this.calm += ms; this.stats = { ms: this.avg, scale: this.scale }; if (this.calm < 1500 || (this.bake.quick && this.bake.strip < this.bake.strips)) return;
    if (this.avg > 19.5 && this.scale > 0.5) { this.scale = Math.max(0.5, this.scale * 0.87); this.failed++; this.calm = 0; this.avg = 16; this.resize(); }
    else if (this.avg < 17.2 && this.scale < 1 && this.calm > 9000 && this.failed < 4) { this.scale = Math.min(1, this.scale * 1.08); this.calm = 0; this.resize(); }
  }
  render(real: number, dt: number) {
    const U = this.U, sh = this.shore, p = this.p; this.time += dt; U.uTime.value = this.time; sh.size = p.waveSize; sh.every = p.waveGap;
    this.light(real); this.writing(dt); if (dt > 0) this.flood(dt); this.aim(false, real);
    const g = this.gl; g.setRenderTarget(this.main); g.clear(true, true, false); g.render(this.scene, this.cam);
    let src: THREE.WebGLRenderTarget = this.main; this.blooms.forEach((b, i) => { const u = this.down.uniforms; u.uSrc.value = src.texture; u.uPx.value.set(1 / src.width, 1 / src.height); u.uFirst.value = i ? 0 : 1; this.pass(this.down, b); src = b; });
    const f = this.final.uniforms; f.uSrc.value = this.main.texture; f.uPx.value.set(1 / this.main.width, 1 / this.main.height); [1, 2, 3, 4].forEach((i) => (f["uB" + i].value = this.blooms[i].texture)); this.pass(this.final, null);
  }
  /* again: the canvas is kept, to build the beach on once more after the graphics card was reset */
  dispose(again = false) {
    cancelAnimationFrame(this.raf); this.raf = 0; this.seen = false; this.ro.disconnect(); this.io.disconnect(); document.removeEventListener("visibilitychange", this.wake); const cv = this.gl.domElement; cv.removeEventListener("webglcontextlost", this.lost); cv.removeEventListener("pointerdown", this.onDown); cv.removeEventListener("pointermove", this.onMove); cv.removeEventListener("pointerup", this.onUp); cv.removeEventListener("pointercancel", this.onUp); this.junk.forEach((j) => j.dispose()); this.quad.geometry.dispose(); this.gl.dispose(); if (!again) this.gl.forceContextLoss(); this.gl.domElement.remove();
  }
}
export { LOOKS };

const mid = (a: THREE.Vector2, b: THREE.Vector2) => new THREE.Vector2((a.x + b.x) / 2, (a.y + b.y) / 2);
/* evenly spaced near the middle, wider and wider apart towards the ends */
function axis(near: number, step: number, grow: number, far: number) { const r: number[] = []; for (let x = 0; x < near; x += step) r.push(x); for (let x = r[r.length - 1], s = step; x < far; s *= grow) r.push((x += s)); return [...r.slice(1).reverse().map((x) => -x), ...r]; }
function sheet(xs: number[], zs: number[]) {
  const v = new Float32Array(xs.length * zs.length * 3), ix = new Uint32Array((xs.length - 1) * (zs.length - 1) * 6); let k = 0; for (const z of zs) for (const x of xs) { v[k++] = x; v[k++] = 0; v[k++] = z; } k = 0;
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) { const a = j * xs.length + i, b = a + xs.length; ix[k++] = a; ix[k++] = a + 1; ix[k++] = b; ix[k++] = b; ix[k++] = a + 1; ix[k++] = b + 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(v, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
}
