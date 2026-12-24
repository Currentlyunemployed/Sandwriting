import * as THREE from "three";
import { SHORE_PERIOD } from "./BeachShore";
import { COMMON, FULL_VS, SIM, SWELL } from "./BeachShaders";

/* The water on the sand is simulated, not drawn. A grid of depth and speed follows the shallow-water equations over the
   shape of the beach, so each wave rushes up, slows, spreads into tongues, meets the one before it and drains back.
   Foam is made where the water piles up on itself and is then carried along by the flow. */

const HEAD = /* glsl */ `varying vec2 vUv; ${COMMON}${SWELL}
uniform sampler2D uS; uniform float uDt,uPush,uSandFoam; const int NX=${SIM.nx},NZ=${SIM.nz}; const vec2 N=vec2(${SIM.nx}.,${SIM.nz}.), D=vec2(${(SHORE_PERIOD / SIM.nx).toFixed(6)},${((SIM.z1 - SIM.z0) / SIM.nz).toFixed(6)}); const float G=9.8;
vec4 S(int a,int b){ ivec2 i=ivec2(gl_FragCoord.xy)+ivec2(a,b); return texelFetch(uS,ivec2((i.x+NX)%NX,clamp(i.y,0,NZ-1)),0); }
vec2 pos(){ return vec2(vUv.x*${SHORE_PERIOD}.,${SIM.z0.toFixed(2)}+vUv.y*${(SIM.z1 - SIM.z0).toFixed(2)}); }
// where the open sea takes over. Eased in and uneven along the beach, so water draining back never piles up in a straight line
float zone(vec2 p){ float k=smoothstep(-3.5,-5.,p.y+.32*sin(K*9.*p.x+1.)+.2*sin(K*23.*p.x)); return k*k*k; }
`;
const SPEED_FS = /* glsl */ `${HEAD}
void main(){ vec4 c=S(0,0),r=S(1,0),t=S(0,1),l=S(-1,0),b=S(0,-1),br=S(1,-1),tl=S(-1,1); vec2 p=pos(); float B=sandH(p),Br=sandH(p+vec2(D.x,0.)),Bt=sandH(p+vec2(0.,D.y));
  vec2 vu=vec2(c.y,(c.z+r.z+b.z+br.z)*.25), vw=vec2((c.y+t.y+l.y+tl.y)*.25,c.z);
  float u=texture(uS,vUv-vu*uDt/D/N).y, w=texture(uS,vUv-vw*uDt/D/N).z; const float E=.0004;
  float e=B+c.x,er=Br+r.x,et=Bt+t.x;
  u=((c.x<E&&B>=er)||(r.x<E&&Br>=e)||(c.x<E&&r.x<E))?0.:u-G*uDt*(er-e)/D.x;
  w=((c.x<E&&B>=et)||(t.x<E&&Bt>=e)||(c.x<E&&t.x<E))?0.:w-G*uDt*(et-e)/D.y;
  float hu=max(max(c.x,r.x),.008),hw=max(max(c.x,t.x),.008),sp=length(vec2(u,w)); u/=1.+uDt*.011*sp/hu; w/=1.+uDt*.011*sp/hw;
  float k=zone(p); if(k>0.){ vec4 F; float h=swell(p,F).x; float d=max(-B,.15); w=mix(w,clamp(uPush*.70*h*sqrt(G/(d+max(h,0.))),-1.5,2.7),k*.35); u*=1.-k*.2; }
  if(gl_FragCoord.y>N.y-2.)w=0.; gl_FragColor=vec4(c.x,clamp(u,-2.6,2.6),clamp(w,-3.4,3.4),c.w); }`;
const DEPTH_FS = /* glsl */ `${HEAD} uniform sampler2D uFoam; uniform float uTime;
float up(float v,float a,float b){ return v>0.?v*a:v*b; }
void main(){ vec4 c=S(0,0),r=S(1,0),t=S(0,1),l=S(-1,0),b=S(0,-1); vec2 p=pos();
  float fx=up(c.y,c.x,r.x)-up(l.y,l.x,c.x), fz=up(c.z,c.x,t.x)-up(b.z,b.x,c.x); float h=max(c.x-uDt*(fx/D.x+fz/D.y),0.);
  h=max(h-uDt*.0022*step(.0,p.y),0.); vec2 v=.5*vec2(c.y+l.y,c.z+b.z); float f=texture(uS,vUv-v*uDt/D/N).w;
  float con=max(-((c.y-l.y)/D.x+(c.z-b.z)/D.y),0.), sp=length(v), n=texture(uFoam,vec2(p.x/${SHORE_PERIOD}.*5.,uTime*.02)).b;
  float ash=smoothstep(-2.4,.6,p.y); // on the sand the water froths up and the foam lasts
  float gen=mix(1.,.3+1.1*uSandFoam,ash)*smoothstep(.9,4.5,con)*smoothstep(.2,.8,sp)*step(.002,h)*smoothstep(.34,.60,n+.10*sp); f+=(1.-f)*(1.-exp(-uDt*13.*gen));
  float lip=smoothstep(.25,1.1,c.z)*smoothstep(.0015,.006,h)*smoothstep(.0045,.0,min(S(0,2).x,min(S(1,2).x,S(-1,2).x)))*step(-.5,p.y); f+=(1.-f)*(1.-exp(-uDt*11.*mix(1.,.3+1.1*uSandFoam,ash)*lip*smoothstep(.30,.56,n))); // the front edge churns as it climbs
  f*=exp(-uDt*(.16+.25*smoothstep(.02,.004,h)+.55*f*f+ash*1.1*max(1.-uSandFoam,0.)-ash*.08*min(uSandFoam,1.))); if(h<.0003)f=0.;
  float k=zone(p); if(k>0.){ vec4 F; float s=swell(p,F).x; h=mix(h,max(s-sandH(p),0.),k*.35); f=max(f,max(F.x,F.y*.5)*k); }
  float top=1.1-min(sandH(p),0.); if(!(h<=top)){ h=min(top,max(-sandH(p),0.)); c.yz=vec2(0.); f=0.; } // never let one bad cell spread
  gl_FragColor=vec4(h,c.y,c.z,clamp(f,0.,1.)); }`;
/* where the foam pattern at each spot came from, twice, so one copy can restart while the other is showing */
const FLOW_FS = /* glsl */ `${HEAD} uniform sampler2D uD; uniform vec2 uReset;
void main(){ vec4 s=texture(uS,vUv); vec2 v=s.yz*smoothstep(.0005,.004,s.x); vec4 d=texture(uD,vUv-v*uDt/D/N)-vec4(v,v)*uDt; d.xy*=uReset.x; d.zw*=uReset.y; gl_FragColor=d; }`;
/* what the water leaves behind: R shine, G damp, B stranded foam */
const WET_FS = /* glsl */ `${HEAD} uniform sampler2D uD;
void main(){ vec4 s=texture(uS,vUv),o=texture(uD,vUv); float w=smoothstep(.0008,.004,s.x); o.r=max(w,o.r-uDt*(.10+.12*o.r)); o.g=max(w,o.g-uDt*.022); o.b=max(s.w*w,o.b*exp(-uDt*.75)-uDt*.03); gl_FragColor=max(o,0.); }`;
/* softened copy for drawing: depth, slope across, slope up the beach, foam */
const VIEW_FS = /* glsl */ `${HEAD}
void main(){ vec4 c=S(0,0),r=S(1,0),l=S(-1,0),t=S(0,1),b=S(0,-1),rt=S(1,1),lt=S(-1,1),rb=S(1,-1),lb=S(-1,-1); vec4 m=(c*4.+2.*(r+l+t+b)+rt+lt+rb+lb)/16.;
  gl_FragColor=vec4(m.x,(2.*(r.x-l.x)+rt.x+rb.x-lt.x-lb.x)/(8.*D.x),(2.*(t.x-b.x)+rt.x+lt.x-rb.x-lb.x)/(8.*D.y),m.w); }`;

export class BeachWater {
  private s: THREE.WebGLRenderTarget[]; private d: THREE.WebGLRenderTarget[]; private w: THREE.WebGLRenderTarget[]; private view: THREE.WebGLRenderTarget;
  private speed: THREE.ShaderMaterial; private depth: THREE.ShaderMaterial; private flow: THREE.ShaderMaterial; private wet: THREE.ShaderMaterial; private out: THREE.ShaderMaterial; private t = 0; private junk: { dispose(): void }[] = [];
  push = 1;
  constructor(private gl: THREE.WebGLRenderer, private pass: (m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget) => void, private U: Record<string, THREE.IUniform>) {
    gl.getContext().getExtension("OES_texture_float_linear");
    const rt = (type: THREE.TextureDataType, k = 1) => { const t = new THREE.WebGLRenderTarget(SIM.nx / k, SIM.nz / k, { type, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping }); this.junk.push(t); return t; };
    this.s = [rt(THREE.FloatType), rt(THREE.FloatType)]; this.d = [rt(THREE.HalfFloatType, 2), rt(THREE.HalfFloatType, 2)]; this.w = [rt(THREE.HalfFloatType), rt(THREE.HalfFloatType)]; this.view = rt(THREE.HalfFloatType);
    const mat = (fs: string) => { const m = new THREE.ShaderMaterial({ vertexShader: FULL_VS, fragmentShader: fs, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { ...U, uS: { value: null }, uD: { value: null }, uDt: { value: 0 }, uPush: { value: 1 }, uReset: { value: new THREE.Vector2(1, 1) } } }); this.junk.push(m); return m; };
    this.speed = mat(SPEED_FS); this.depth = mat(DEPTH_FS); this.flow = mat(FLOW_FS); this.wet = mat(WET_FS); this.out = mat(VIEW_FS);
    const start = mat(`${HEAD} void main(){ gl_FragColor=vec4(max(-sandH(pos()),0.),0.,0.,0.); }`); this.pass(start, this.s[0]);
    const damp = mat(`${HEAD} void main(){ vec2 p=pos(); float z=p.y+bend(p.x,2.)*.9; gl_FragColor=vec4(smoothstep(2.6,.8,z)*.8,smoothstep(4.6,2.8,z),0.,0.); }`); // the sand starts out damp, as if waves had just been there
    for (const t of this.d) { gl.setRenderTarget(t); gl.setClearColor(0, 0); gl.clear(true, false, false); } this.w.forEach((t) => this.pass(damp, t));
  }
  step(dt: number) {
    const n = Math.max(1, Math.ceil(dt / 0.0086)), h = dt / n, run = (m: THREE.ShaderMaterial, a: THREE.WebGLRenderTarget[]) => { m.uniforms.uS.value = this.s[0].texture; m.uniforms.uD.value = a[0].texture; m.uniforms.uDt.value = a === this.s ? h : dt; m.uniforms.uPush.value = this.push; this.pass(m, a[1]); a.reverse(); };
    for (let i = 0; i < n; i++) { run(this.speed, this.s); run(this.depth, this.s); }
    const T = 2.2, a = this.t / T, b = (this.t += dt) / T, turn = (o: number) => (Math.floor(a + o) === Math.floor(b + o) ? 1 : 0), ph = b - Math.floor(b);
    this.flow.uniforms.uReset.value.set(turn(0), turn(0.5)); run(this.flow, this.d); run(this.wet, this.w); this.out.uniforms.uS.value = this.s[0].texture; this.pass(this.out, this.view);
    this.U.uSim.value = this.view.texture; this.U.uFlow.value = this.d[0].texture; this.U.uWetMap.value = this.w[0].texture; this.U.uPhase.value = Math.abs(ph * 2 - 1); // weight of the second copy
  }
  dispose() { this.junk.forEach((j) => j.dispose()); }
}
