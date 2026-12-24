import { SHORE_PERIOD, WAVES } from "./BeachShore";

/* World: x runs along the beach, y is up, -z is out to sea. The still waterline is z = 0. Units are metres. */

export const MAP = { x: 10, z0: -1, z1: 9 };   // the patch of sand that can be written on
export const SIM = { nx: 768, nz: 256, z0: -5.2, z1: 10.8 };   // the grid the water on the sand is worked out on

/* The shape of the beach. Same as sandHeight in BeachShore. */
export const COMMON = /* glsl */ `
const float K=${((Math.PI * 2) / SHORE_PERIOD).toFixed(8)};
float sandH(vec2 p){ float z=p.y; return (z>0.?.76*log(1.+z*.145):-5.5*(1.-exp(z*.0145)))+smoothstep(-1.5,2.5,z)*(.03*sin(K*5.*p.x+1.3+.6*sin(K*2.*p.x))+.014*sin(K*13.*p.x+z*.35+.4)+.006*sin(K*29.*p.x-z*.9)); }
float bend(float x,float s){ return .55*sin(K*x+s)+.3*sin(K*3.*x+s*2.3)+.12*sin(K*7.*x+s*4.1); }
`;
/* Waves before they reach the sand. Returns height and how far the crest leans; F: breaking foam, foam trail, thin crest, curl. */
export const SWELL = /* glsl */ `uniform vec4 uWave[${WAVES}];
vec2 swell(vec2 p,out vec4 F){ F=vec4(0.); float h=0.,dz=0.;
  for(int i=0;i<${WAVES};i++){ vec4 w=uWave[i]; if(w.x>60.)continue; float cz=-(w.x>0.?1.5*w.x+.055*w.x*w.x:1.5*w.x)+bend(p.x,w.z)*1.;
    float side=sin(K*2.*p.x+w.z*3.)*.5+sin(K*5.*p.x+w.z*7.)*.32+sin(K*11.*p.x+w.z*5.)*.18; float u=p.y-cz; float st=smoothstep(-30.,-8.5,cz+side*2.);
    float A=.62*w.y*(1.+.24*side)*mix(.30,1.,smoothstep(-55.,-10.,cz))*(1.-smoothstep(-8.,.2,cz)*.62)*smoothstep(.6,-1.6,cz);
    float wf=mix(3.4,.58,st),wb=mix(4.2,2.0,st); float g=u>0.?exp(-u*u/(wf*wf)):mix(exp(-u*u/(wb*wb)),1./(1.+u*u/(wb*wb)),.45); h+=A*g;
    float curl=smoothstep(-14.,-9.,cz+side*2.)*(1.-smoothstep(-6.5,-3.,cz)); dz+=curl*A*1.05*g*g*g;
    float b=smoothstep(-11.,-7.2,cz+side*3.2); float dens=b*(u>0.?exp(-u*u/(wf*wf*1.5)):exp(-u*u/.45))*smoothstep(1.2,-.8,cz);
    float tr=b*(u<0.?exp(u/(3.6+1.6*side)):0.)*(.85+.25*side); F.x=max(F.x,dens); F.y=max(F.y,tr*step(-14.,u)); F.z+=A*g*st*(1.-b*.6); F.w+=curl*g*(u>0.?1.:exp(u*2.)); }
  return vec2(h,dz); }
`;

const NOISE = /* glsl */ `
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
`;

/* ---------- textures made once at the start ---------- */
export const FULL_VS = /* glsl */ `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;

/* R foam net, G small bubbles, B soft noise, A caustic light. Tiles without a seam. */
export const FOAM_FS = /* glsl */ `varying vec2 vUv; ${NOISE}
float vn(vec2 p,float P){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); 
  return mix(mix(h12(mod(i,P)),h12(mod(i+vec2(1,0),P)),f.x),mix(h12(mod(i+vec2(0,1),P)),h12(mod(i+1.,P)),f.x),f.y); }
float fbm(vec2 p,float P){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*vn(p,P); p=p*2.+3.; P*=2.; a*=.5; } return s; }
vec2 wor(vec2 p,float P){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),o=h22(mod(i+g,P)+7.3); float d=length(g+o*.92-f); if(d<a){b=a;a=d;}else if(d<b)b=d; } return vec2(a,b); }
void main(){ vec2 u=vUv;
  vec2 w=vec2(fbm(u*5.,5.),fbm(u*5.+31.,5.))-.5, w2=vec2(fbm(u*14.+9.,14.),fbm(u*14.+57.,14.))-.5;
  vec2 q=u+w*.16+w2*.035;
  vec2 a=wor(q*7.,7.), b=wor(q*17.+3.,17.), c=wor((q+w2*.02)*41.+5.,41.);
  float n=fbm(u*8.+17.,8.);
  float e1=(a.y-a.x), e2=(b.y-b.x), e3=(c.y-c.x);
  float d=min(e1*1.05, e2*.95+.10+.35*smoothstep(.35,.65,n)); d=min(d, e3*.9+.26+.3*smoothstep(.6,.35,n));
  float net=1.-clamp(d*1.25+(n-.5)*.35,0.,1.);
  vec2 s=wor((u+w2*.01)*73.,73.); float bub=1.-smoothstep(.1,.62,s.x);
  vec2 q2=u+w*.10; vec2 k=wor(q2*9.+1.7,9.), k2=wor((u+w*.13)*9.+4.,9.);
  float ca=pow(1.-clamp((k.y-k.x)*1.1,0.,1.),5.)*.75+pow(k.x,2.2)*.35;
  gl_FragColor=vec4(net,bub,fbm(u*6.+3.,6.),ca); }`;

/* Water ripples: slope and height of many small wave trains going roughly the same way. */
export const RIPPLE_FS = /* glsl */ `varying vec2 vUv; ${NOISE}
void main(){ vec2 s=vec2(0.); float h=0.; for(int i=0;i<64;i++){ float f=float(i); vec2 r=h22(vec2(f,3.7)); float k=2.+floor(pow(f/63.,1.7)*30.);
  float a=(r.x-.5)*3.6+1.57; vec2 K=floor(vec2(cos(a),sin(a))*k+.5); float L=max(length(K),1.), A=pow(L,-1.25); float ph=6.2832*(dot(K,vUv)+r.y);
  float e=exp(.9*sin(ph)-.9); s+=K/L*L*A*cos(ph)*e; h+=A*e; }
  gl_FragColor=vec4(s*.085+.5,h*.12,1.); }`;

/* Sand: RG slope of the bumps, B grain colour, A broad patches. */
export const GRAIN_FS = /* glsl */ `varying vec2 vUv; ${NOISE}
float vn(vec2 p,float P){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h12(mod(i,P)),h12(mod(i+vec2(1,0),P)),f.x),mix(h12(mod(i+vec2(0,1),P)),h12(mod(i+1.,P)),f.x),f.y); }
float H(vec2 u){ float s=0.,a=.5,P=16.; for(int i=0;i<6;i++){ s+=a*vn(u*P+float(i)*5.,P); P*=2.; a*=.56; } return s; }
void main(){ float e=1./1024.; float h=H(vUv); vec2 g=vec2(H(vUv+vec2(e,0.))-h,H(vUv+vec2(0.,e))-h);
  float sp=h12(floor(vUv*1024.)), sp2=h12(floor(vUv*512.)+9.); float pa=0.,a=.5,P=4.; for(int i=0;i<5;i++){ pa+=a*vn(vUv*P+7.,P); P*=2.; a*=.5; }
  gl_FragColor=vec4(clamp(g*5.+.5,0.,1.),sp*.6+sp2*.4,pa); }`;

/* ---------- sky ---------- */
const SKY = /* glsl */ `
uniform vec3 uZenith,uMid,uHorizon,uGlow,uSunCol,uAmb,uSunDir,uKeyDir; uniform float uGlowAmt,uSunPow,uDisc,uAmbPow,uHaze;
uniform sampler2D uCloudA,uCloudB; uniform float uCloudMix,uDrift;
const float AZ=2.2;
vec2 skyUv(vec3 d){ float el=asin(clamp(d.y,0.,1.)); return vec2(atan(d.x,-d.z)/(2.*AZ)+.5+uDrift, pow(el/1.5708,.6)); }
vec3 skyBase(vec3 d){ float t=max(d.y,0.); vec3 c=mix(uHorizon,uMid,smoothstep(0.,.24,t)); c=mix(c,uZenith,smoothstep(.12,.72,t));
  float s=max(dot(d,uSunDir),0.); float away=smoothstep(-.3,1.,dot(normalize(d.xz+1e-4),normalize(uSunDir.xz)));
  c=mix(c,mix(c,uMid,.55),(1.-away)*(1.-smoothstep(0.,.3,t)));
  c=mix(c,uGlow*1.05,uGlowAmt*(pow(s,9.)*.30+pow(s,60.)*.38)); c+=uGlow*uGlowAmt*pow(s,500.)*.6; return c; }
vec3 sky(vec3 d,float lod){ d.y=max(d.y,.002); vec3 c=skyBase(d); vec2 u=skyUv(d); u.x=clamp(u.x,.002,.998);
  vec4 a=mix(textureLod(uCloudA,u,lod),textureLod(uCloudB,u,lod),uCloudMix); return c*(1.-a.a)+a.rgb; }
`;
export const SKY_VS = /* glsl */ `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`;
export const SKY_FS = /* glsl */ `varying vec3 vD; ${SKY}
void main(){ vec3 d=normalize(vD); vec3 c=sky(d,0.); float a=acos(clamp(dot(d,uSunDir),-1.,1.));
  vec2 u=skyUv(d); float cl=mix(texture(uCloudA,u).a,texture(uCloudB,u).a,uCloudMix);
  c+=(uSunCol+.25)*uDisc*(smoothstep(.0135,.0105,a)+.05*exp(-a*46.))*(1.-.85*cl);
  gl_FragColor=vec4(c,1.); }`;

/* Clouds are marched once into a wide picture of the sky, a strip per frame, so they cost nothing while you play. */
export const CLOUD_FS = /* glsl */ `precision highp sampler3D; varying vec2 vUv; uniform sampler3D uVol; uniform vec3 uSunDir,uLit,uShade,uCir,uHor,uSunC; uniform float uCover,uCirrus,uSeed,uHazeC;
const float AZ=2.2; ${NOISE}
float dens(vec3 p,bool fine){ float h=(p.y-1.05)/1.15; if(h<0.||h>1.)return 0.;
  vec3 q=p+vec3(uSeed*1.7,0.,uSeed); float cov=texture(uVol,vec3(q.xz*.052,.37)).r*.62+texture(uVol,vec3(q.zx*.14,.71)).r*.38;
  cov=smoothstep(1.-uCover-.13,1.-uCover+.22,cov); float prof=smoothstep(0.,.10,h)*(1.-smoothstep(.15,1.,h)*(1.25-cov*.45));
  float n=texture(uVol,q*vec3(.30,.36,.30)).r*.62+texture(uVol,q*.83).r*.38; float d=n*.9+cov*prof*.95-1.02+.18*cov;
  if(d>-.1&&fine){ d-=texture(uVol,q*1.9).g*.17+texture(uVol,q*4.7).g*.09-.06; } return clamp(d*4.5,0.,1.)*prof*step(.01,cov); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+1.),f.x),f.y); }
float fb(vec2 p){ float s=0.,a=.5; mat2 m=mat2(.8,.6,-.6,.8); for(int i=0;i<7;i++){ s+=a*vn(p); p=m*p*2.03+1.7; a*=.52; } return s; }
void main(){ float el=pow(vUv.y,1./.6)*1.5708, az=(vUv.x-.5)*2.*AZ; vec3 d=vec3(sin(az)*cos(el),sin(el),-cos(az)*cos(el));
  float mu=dot(d,uSunDir); vec4 o=vec4(0.);
  if(d.y>.006){ float t0=1.05/d.y,t1=min(2.2/d.y,t0+26.); const int N=72; float dt=(t1-t0)/float(N), t=t0+dt*h12(gl_FragCoord.xy), T=1.; vec3 C=vec3(0.); float far=0.;
    vec3 L=normalize(vec3(uSunDir.x,max(uSunDir.y,.42),uSunDir.z));
    for(int i=0;i<N;i++){ vec3 p=d*t; float r=dens(p,true); if(r>.004){ float od=0.; for(int j=1;j<=6;j++) od+=dens(p+L*(.045*float(j)*float(j)*.55),j<3);
        float lit=exp(-od*1.05), pw=1.-exp(-r*7.); float h=(p.y-1.05)/1.15; vec3 c=mix(uShade*(.72+.5*h),uLit*1.08,clamp(lit*(.55+.45*pw)*1.9,0.,1.));
        c+=uSunC*pow(max(mu,0.),14.)*lit*.5; float a=1.-exp(-r*dt*9.); C+=T*a*c; far+=T*a*t; T*=1.-a; if(T<.01)break; } t+=dt; }
    float A=1.-T; if(A>.001){ far/=A; float hz=1.-exp(-far*.045); C=mix(C,uHor*A,hz*.62); float k=smoothstep(.012,.05,d.y)*(1.-hz*.35); o=vec4(C*k,A*k); }
    // high thin streaks
    vec2 p=d.xz/(d.y+.09)*1.05+uSeed; mat2 R=mat2(.86,-.51,.51,.86); p=R*p; vec2 w=vec2(fb(p*.55+3.),fb(p*.55+19.))-.5; vec2 q=p+w*1.15;
    float s=fb(vec2(q.x*.42,q.y*1.9)+7.), f=fb(vec2(q.x*1.3,q.y*7.)+31.), band=smoothstep(.36,.66,fb(p*.38+41.));
    float ci=smoothstep(.45,.72,s*.72+f*.36)*mix(.25,1.,band)*uCirrus; ci*=smoothstep(.02,.16,d.y);
    float near=pow(max(mu,0.),3.); vec3 cc=mix(uCir,uCir*vec3(1.08,.98,.86)+uSunC*.25,near); cc=mix(cc*.84,cc*1.12,smoothstep(.35,.7,f));
    float a=clamp(ci*1.0,0.,.86); o.rgb+=(1.-o.a)*cc*a; o.a+=(1.-o.a)*a; }
  gl_FragColor=o; }`;

/* ---------- shared beach ---------- */
const BEACH = /* glsl */ `
uniform sampler2D uSim,uFlow,uWetMap,uFoam,uRipple,uGrain,uDraw,uPalmTex; uniform float uPhase,uTime,uHasDraw,uPalm,uGroove,uCausticAmt,uSheen; uniform vec3 uSand,uWet,uFoamCol,uAbsorb,uShallow,uDeep; uniform float uMurk,uClear,uSandFoam;
${COMMON}
vec2 simUv(vec2 p){ return vec2(p.x/${SHORE_PERIOD}.,(p.y-(${SIM.z0.toFixed(2)}))/${(SIM.z1 - SIM.z0).toFixed(2)}); }
// Smooth reads of the grid. They blend whole cells by hand, because the graphics card's own blending is too coarse this close up and leaves faint bricks.
vec4 even(sampler2D t,vec2 p){ ivec2 z=textureSize(t,0); vec2 u=simUv(p)*vec2(z)-.5,c=floor(u),f=u-c; ivec2 i=ivec2(c)+ivec2(z.x*4,0); int x=i.x%z.x,X=(i.x+1)%z.x,y=clamp(i.y,0,z.y-1),Y=min(y+1,z.y-1);
  return mix(mix(texelFetch(t,ivec2(x,y),0),texelFetch(t,ivec2(X,y),0),f.x),mix(texelFetch(t,ivec2(x,Y),0),texelFetch(t,ivec2(X,Y),0),f.x),f.y); }
vec4 soft(sampler2D t,vec2 p){ ivec2 z=textureSize(t,0); vec2 u=simUv(p)*vec2(z),c=floor(u),f=u-c; ivec2 i=ivec2(c); vec2 a=.5*(1.-f)*(1.-f),d=.5*f*f,b=1.-a-d; vec4 r=vec4(0.);
  for(int y=-1;y<=1;y++){ float wy=y<0?a.y:y>0?d.y:b.y; for(int x=-1;x<=1;x++){ float w=(x<0?a.x:x>0?d.x:b.x)*wy; r+=w*texelFetch(t,ivec2((i.x+x+z.x*4)%z.x,clamp(i.y+y,0,z.y-1)),0); } } return r; }
`;

const LIT = /* glsl */ `
vec3 softSun(){ return mix(vec3(dot(uSunCol,vec3(.3,.5,.2))),uSunCol,.45)*min(uSunPow,1.75); }
vec3 softAmb(){ return mix(vec3(dot(uAmb,vec3(.3,.5,.2))),uAmb,.5)*uAmbPow; }
float palm(vec2 p){ if(uPalm<.01)return 1.; vec2 sw=vec2(sin(uTime*.55+p.y*.35),cos(uTime*.43+p.x*.3))*.06+vec2(sin(uTime*1.3+p.x*1.7+p.y),0.)*.018; vec2 u=(p+sw-vec2(-7.5,-3.5))/vec2(15.,15.); if(u.x<0.||u.x>1.||u.y<0.||u.y>1.)return 1.; return 1.-uPalm*.62*texture(uPalmTex,u).r; }
vec2 mapUv(vec2 p){ return vec2((p.x+${MAP.x}.)/${MAP.x * 2}.,(p.y-(${MAP.z0}.))/${MAP.z1 - MAP.z0}.); }
bool inMap(vec2 u){ return uHasDraw>.5&&u.x>.0&&u.x<1.&&u.y>.0&&u.y<1.; }
float mapH(vec2 p){ vec2 d=textureLod(uDraw,mapUv(p),0.).rg; return uGroove*(-.040*d.r+.013*d.g*(1.-d.r)); }
vec2 mapSlope(vec2 p){ float e=.008; return vec2(mapH(p+vec2(e,0.))-mapH(p-vec2(e,0.)),mapH(p+vec2(0.,e))-mapH(p-vec2(0.,e)))/(2.*e); }
// colour of the lit sand. wet 0..1
vec3 sandCol(vec2 p,float wet,float dist,out vec2 sl){
  vec4 g=texture(uGrain,p*.83), g2=texture(uGrain,p.yx*.171+.3), g3=texture(uGrain,p*.031);
  float near=exp(-dist*.09); sl=((g.rg-.5)*.85*near+(g2.rg-.5)*.85)*mix(1.,.24,wet);
  vec3 c=mix(uSand,uWet,wet*.92); c*=1.+(g.b-.5)*mix(.52,.18,wet)*near; c*=.93+.16*g2.a; c*=mix(.93+.14*g3.a,1.,wet*.6);
  return c; }
`;

/* ---------- sand ---------- */
export const SAND_VS = /* glsl */ `varying vec3 vP; ${BEACH}
void main(){ vec3 p=position; p.y=sandH(p.xz); vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
export const SAND_FS = /* glsl */ `varying vec3 vP; ${NOISE}${SKY}${BEACH}${LIT}
float g0(vec2 p){ return texture(uGrain,p*2.3).a; }
void main(){ vec3 P=vP,V=cameraPosition-P; float dist=length(V); V/=dist; vec2 su=simUv(P.xz); float dep0=texture(uSim,su).x; if(dep0>.05&&P.z<9.&&min(texture(uSim,simUv(P.xz+vec2(0.,.5))).x,texture(uSim,simUv(P.xz+vec2(0.,1.))).x)>.05)discard; // hidden under water; kept near the front, or the sky shows through
  vec2 q=P.xz; float hollow=0.,shade=1.; vec2 ms=vec2(0.);
  if(inMap(mapUv(q))&&dist<24.){ // look into the grooves, then towards the sun for their shadow
    vec2 jit=(texture(uGrain,q*1.9).rg-.5)*.016+(texture(uFoam,q*1.3).rb-.5)*.012; q+=jit; vec2 dir=-V.xz/max(V.y,.12); float top=.014*uGroove,dep=.054*uGroove; vec2 s=q-dir*top; float pr=0.,ph=top; bool hit=false;
    const int N=16; for(int i=1;i<=N;i++){ float r=top-dep*float(i)/float(N); vec2 c=q-dir*r; float h=mapH(c); if(h>=r){ float a=ph-pr,b=h-r; float t=a/max(a+b,1e-5); s=mix(s,c,t); hit=true; break; } s=c; ph=r; pr=h; }
    q=s; float h0=mapH(q); ms=mapSlope(q); vec2 L=uKeyDir.xz/max(uKeyDir.y,.2); float o=0.,jd=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); for(int i=1;i<=9;i++){ float r=.0058*(float(i)-.7*jd); o=max(o,(mapH(q+L*r)-h0-r)/(.007+r*.45)); }
    shade=1.-smoothstep(0.,1.,o)*.72; hollow=clamp(-h0/.04,0.,1.); }
  float mic=texture(uFoam,P.xz*.21).b-.5; vec4 wm=P.z<10.?soft(uWetMap,P.xz):vec4(0.); float wet=smoothstep(.12,.62,wm.g+mic*.5), glass=smoothstep(.08,.85,wm.r+mic*.45);
  wet=max(wet,hollow*.62); glass*=1.-.75*hollow;
  vec2 sl; vec3 a=sandCol(q,wet,dist,sl); vec3 N=normalize(vec3(-sl.x*(1.-.8*glass)-ms.x,1.,-sl.y*(1.-.8*glass)-ms.y-.05));
  float pa=palm(P.xz); float nl=max(dot(N,uKeyDir),0.); vec3 lit=softSun()*nl*shade*pa*.50+softAmb()*(.62+.38*N.y)*(1.-.16*hollow)*(.8+.2*pa);
  // glow from the low sky catches the groove walls
  lit+=uHorizon*.20*max(dot(N,normalize(vec3(uSunDir.x,.05,uSunDir.z))),0.)*(1.-hollow*.3);
  vec3 c=a*lit*1.09*(1.-.20*hollow); // the front of the water stands a little above the sand and shades it
  vec2 Ls=uSunDir.xz/max(length(uSunDir.xz),.01); float cs=smoothstep(.004,.05,textureLod(uSim,simUv(P.xz+Ls*.06),0.).x)*.55+smoothstep(.004,.04,dep0)*.45; c*=1.-.42*cs;
  // a few bits of shell and small stones
  if(dist<11.&&P.z>.6){ vec2 cg=P.xz*1.7,ci=floor(cg); vec2 r=h22(ci+3.1),r2=h22(ci+19.7); if(r.x<.30){ vec2 o=(cg-ci-.25-.5*r2)/1.7; float an=r.y*6.28; vec2 lo=mat2(cos(an),-sin(an),sin(an),cos(an))*o; float rad=mix(.008,.021,r2.x*r2.x); vec2 e2=lo/vec2(rad,rad*mix(.55,.9,r2.y)); float dd=length(e2)+.22*(g0(P.xz)-.5), pxl=max(fwidth(dd),.01);
      vec2 so=o+uSunDir.xz/max(uSunDir.y,.25)*rad*.45; float sd=length(so/rad); float body=(1.-smoothstep(1.-pxl,1.+pxl,dd))*(1.-hollow); c*=1.-.45*(1.-smoothstep(.6,1.5,sd))*(1.-body)*(1.-hollow);
      vec3 sc=r2.y>.45?mix(vec3(.93,.84,.76),vec3(.95,.72,.62),r2.x):mix(vec3(.36,.31,.29),vec3(.60,.52,.46),r2.x); vec3 sn=normalize(vec3(o.x/rad*.8,1.,o.y/rad*.8)); float ribs=r2.y>.45?.88+.12*sin(atan(e2.y+.9,e2.x)*22.):1.; c=mix(c,sc*ribs*(softSun()*pa*max(dot(sn,uKeyDir),0.)*.55+softAmb()*.72),body); } }
  // damp sand mirrors the sky
  vec2 rp=(texture(uRipple,P.xz*.33+vec2(0.,uTime*.01)).rg-.5)*.10; vec3 Nw=normalize(vec3(-rp.x-sl.x*.10-ms.x*.35,1.,-rp.y-sl.y*.10-ms.y*.35)); float nv=max(dot(Nw,V),0.); float F=.02+.98*pow(1.-nv,5.);
  vec3 R=reflect(-V,Nw); R.y=abs(R.y); float gl=glass*uSheen*.62; float dampy=wet*.10*(1.-glass);
  vec3 sk=sky(normalize(R*vec3(1.,.55,1.)+vec3(0.,.02,0.)),3.2); c=mix(c,sk,clamp(F*2.3*gl+gl*.11+F*dampy,0.,.85));
  vec3 H=normalize(V+uSunDir); c+=uSunCol*uSunPow*pow(max(dot(Nw,H),0.),mix(90.,420.,glass))*gl*.75*pa;
  // foam left behind on the sand, popping away
  if(wm.b>.02){ vec4 fl=even(uFlow,P.xz); vec4 fa=mix(texture(uFoam,(P.xz+fl.xy)*.33),texture(uFoam,(P.xz+fl.zw+7.3)*.33),uPhase); float n1=fa.r*.7+texture(uFoam,P.xz*1.3).r*.3, cv=wm.b*(.30+.36*uSandFoam); float fo=smoothstep(1.-cv,1.15-cv,n1)*smoothstep(.02,.1,wm.b)*(1.-hollow*.6); c=mix(c,uFoamCol*(softSun()*pa*.46+softAmb()*.72),fo*.8); }
  float fr=1.-exp(-dist*.0035*uHaze*2.); c=mix(c,skyBase(normalize(vec3(-V.x,.02,-V.z))),fr); gl_FragColor=vec4(c,1.); }`;

/* ---------- water ---------- */
export const WATER_VS = /* glsl */ `varying vec3 vP,vN; varying vec4 vF; ${BEACH}${SWELL}
vec3 surf(vec2 p,out vec4 F){ vec2 s=vec2(0.); F=vec4(0.); float k=smoothstep(-4.9,-3.8,p.y),h=0.; if(k<1.){ s=swell(p,F); h=s.x;
    float sea=smoothstep(-6.,-30.,p.y); h+=sea*(.05*sin(p.y*.42+uTime*.9+p.x*.05)+.035*sin(p.y*.71+p.x*.23+uTime*1.25)+.03*sin(p.x*.41-p.y*.33+uTime*.8))*exp(p.y*.004); F*=1.-k; }
  if(k>0.)h=mix(h,sandH(p)+textureLod(uSim,simUv(p),0.).x,k); return vec3(p.x,h,p.y+s.y*(1.-k)); }
void main(){ vec2 p=position.xz; vec4 a,b; vec3 P=surf(p,a); if(p.y>-3.7){ vN=vec3(0.,1.,0.); vF=a; vP=P; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); return; } float e=max(.04,abs(p.y)*.004); vec3 X=surf(p+vec2(e*2.,0.),b)-P,Z=surf(p+vec2(0.,e),b)-P; vN=normalize(cross(Z,X)); vF=a; vP=P; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }`;

export const WATER_FS = /* glsl */ `varying vec3 vP,vN; varying vec4 vF; ${SKY}${BEACH}${LIT}
// sizes for the texture reads come from the plain position, not from the bent one, or the detail level flickers in small blocks
float fine;
float caustic(vec2 p){ float t=uTime*.045; float a=textureLod(uFoam,p*.23+vec2(t,t*.6),fine-2.1).a,b=textureLod(uFoam,p.yx*.19+vec2(-t*.8,t*.5)+.4,fine-2.4).a; return min(a,b)*1.5+a*b*1.4; }
void main(){ vec3 P=vP,V=cameraPosition-P; float dist=length(V); V/=dist; float k=smoothstep(-4.9,-3.8,P.z), sea=smoothstep(.2,-3.5,P.z);
  if(k>=1.){ vec2 u0=simUv(P.xz); if(textureLod(uSim,u0,0.).x+textureLod(uSim,u0+vec2(.0022,.007),0.).x+textureLod(uSim,u0-vec2(.0022,.007),0.).x<.0009)discard; }
  // the foam pattern rides on the flow: two copies, one fading in while the other restarts
  { float a=length(dFdx(P.xz)),b=length(dFdy(P.xz)); fine=log2(1024.*max(pow(min(a,b),.6)*pow(max(a,b),.4),1e-6)); } vec4 f1,f2,q=vec4(1.,0.,0.,0.); vec2 slope=vec2(0.); vec2 pa1=P.xz-vec2(0.,uTime*.06),pb1=pa1;
  if(k>0.){ vec4 fl=even(uFlow,P.xz); pa1=mix(pa1,P.xz+fl.xy,k); pb1=mix(pb1,P.xz+fl.zw+7.3*k,k); }
  f1=textureLod(uFoam,pa1*.31,fine-1.7); f2=textureLod(uFoam,pa1.yx*.83+.37,fine-.3); if(k>0.){ f1=mix(f1,textureLod(uFoam,pb1*.31,fine-1.7),uPhase); f2=mix(f2,textureLod(uFoam,pb1.yx*.83+.37,fine-.3),uPhase); }
  float cover=1.; if(k>0.){ vec2 j=(vec2(f1.b,f2.b)-.5)*.16; q=soft(uSim,P.xz+j*k); float e=q.x-.0042+(f2.r-.5)*.0036+(f1.b-.5)*.004, aa=max(fwidth(e),.0006); cover=mix(1.,smoothstep(-aa,aa,e),k); if(cover<.004)discard; slope=q.yz; }
  // foam and reflections cross from the open sea to the simulated water over a wide, uneven stretch, so no seam shows
  float wob=(texture(uFoam,P.xz*vec2(.045,.06)).b-.5)*3.2+(f1.b-.5)*1.2, kf=smoothstep(-5.1,-2.4,P.z+min(wob,.0)), kr=smoothstep(-5.,1.2,P.z+wob);
  float ash=smoothstep(-2.6,.8,P.z+wob*.5), few=mix(1.,.6+.5*uSandFoam,ash); // how far onto the sand: the water gets duller and the foam thicker
  // ripples, three sizes
  vec2 w1=(texture(uRipple,P.xz*.062+vec2(uTime*.004,-uTime*.017)).rg-.5), w2=(texture(uRipple,vec2(P.x,P.z*1.1)*.19+vec2(-uTime*.012,-uTime*.028)).rg-.5), w3=(texture(uRipple,P.zx*.61+vec2(uTime*.05,uTime*.034)).rg-.5);
  float amp=mix(.30,1.,sea)*exp(-dist*.006); vec2 sl=(w1*.42*sea+w2*.40+w3*.24*exp(-dist*.05))*amp*uClear;
  sl*=mix(1.,smoothstep(.0,.06,q.x)*.8+.2,k); vec3 N=normalize(mix(normalize(vN),normalize(vec3(-slope.x,1.,-slope.y-.05)),k)+vec3(-sl.x,0.,-sl.y)); if(dot(N,V)<0.02)N=normalize(N+V*(.04-dot(N,V)));
  float sig=.05+.16*(1.-exp(-dist*.022))*sea; float nv=max(dot(N,V),0.); float F=.02+.98*pow(1.-nv,5.*exp(-2.69*sig))/(1.+22.7*pow(sig,1.5));
  // what lies under the surface
  float bed=sandH(P.xz), d=mix(max(P.y-bed,0.),q.x,k); vec3 T=refract(-V,N,.752); float path=d/max(-T.y,.34); vec2 bp=P.xz+T.xz*min(path,6.); d=mix(d,max(P.y-sandH(bp),0.),.6*(1.-k));
  vec2 gs; vec3 a=sandCol(bp,mix(.72,.40,sea),dist,gs); vec2 ms=vec2(0.); float hol=0.; if(inMap(mapUv(bp))){ ms=mapSlope(bp); hol=clamp(-mapH(bp)/.04,0.,1.); }
  vec3 bn=normalize(vec3(-gs.x*1.2-ms.x,1.,-gs.y*1.6-ms.y)); float pa=palm(P.xz); float ca=caustic(bp+uSunDir.xz*d*.5); float cw=uCausticAmt*smoothstep(.015,.28,d)*exp(-d*.42)*exp(-dist*.02);
  vec3 sunL=uSunCol*uSunPow*pa; vec3 bl=softSun()*pa*max(dot(bn,uKeyDir),0.)*.55*(1.+cw*(ca*2.6-.75))+softAmb()*.86; bl*=1.-.3*hol;
  vec3 ext=exp(-uAbsorb*(path*.8+d*.7)); vec3 glowL=softSun()*.40*pa+softAmb()*.66; vec3 body=mix(uShallow,uDeep,1.-exp(-d*.30)); float mk=1.-exp(-path*uMurk*1.5);
  vec3 c=a*bl*ext*(1.-mk*.75)+body*glowL*mk;
  // light coming through the thin top of a wave
  float thru=vF.z*(.35+.65*pow(max(dot(-V,normalize(uSunDir+vec3(0.,-.1,0.))),0.),3.)); c+=uShallow*(softSun()*.42+softAmb()*.6)*thru*1.3*smoothstep(.0,.6,1.-N.y+.25);
  c*=1.-.34*vF.w*smoothstep(.75,.2,N.y);
  // sky in the surface
  vec3 R=reflect(-V,N); R.y=abs(R.y)+sig*.55; R=normalize(R); vec3 sk=sky(R,1.2+sig*17.); c=mix(c,sk,clamp(F*mix(mix(.78,.62,smoothstep(8.,70.,dist)),1.55,kr)*(1.-.5*ash)+.04*kr*(1.-ash),0.,mix(.9,.32,ash)));
  vec3 H=normalize(V+uSunDir); float nh=max(dot(N,H),0.),al=.0045+sig*sig*.9,gg=nh*nh*(al*al-1.)+1.; float D=al*al/(3.1416*gg*gg); float vh=max(dot(V,H),0.); float Fs=.02+.98*pow(1.-vh,5.);
  c+=uSunCol*uSunPow*min(D*Fs*.26,5.)*pa*smoothstep(-.02,.05,uSunDir.y)*(1.-.75*ash);
  // foam: thick where the water piles up, opening into lace, then threads
  vec4 f3=textureLod(uFoam,pa1*1.9,fine+.9); float net=f1.r*.64+f2.r*.36; float big=texture(uFoam,P.xz*vec2(.031,.05)+vec2(0.,uTime*.002)).b;
  float cov=clamp(max(vF.y*(.72+.75*(big-.45)),pow(q.w,.62)*kf*.80*few+.12*(big-.5)*kf*smoothstep(.02,.2,q.w)),0.,.84); float soft=mix(.10,.24,smoothstep(20.,60.,dist));
  float fo=smoothstep(1.-cov,1.-cov+soft+.05,net)*smoothstep(.02,.14,cov); fo*=.86+.14*f3.g;
  float tb=texture(uFoam,vec2(P.x*.42,P.y*1.1+P.z*.35-uTime*.22)).r*.6+texture(uFoam,vec2(P.x*1.15,P.y*2.4+P.z*.8-uTime*.5)).r*.4;
  float roll=smoothstep(.34,.80,vF.x*.95+(tb-.62)*1.25+(f2.b-.5)*.35); fo=max(fo,roll);
  float puff=smoothstep(.60,.98,q.w*kf*few+(f2.b-.5)*.55+(net-.55)*.5); fo=max(fo,puff*(.90+.10*f3.g));
  // froth: a soft, matte veil of small bubbles that fills the gaps between the threads
  float bub=0.; if(ash>.01){ float bl=fine+3.*smoothstep(.06,.4,length(slope)); bub=mix(textureLod(uFoam,pa1*.9,bl).g,textureLod(uFoam,pb1*.9,bl).g,uPhase)*.55+mix(textureLod(uFoam,pa1.yx*2.1,bl+1.2).g,textureLod(uFoam,pb1.yx*2.1,bl+1.2).g,uPhase)*.45;
    fo=max(fo,ash*min(uSandFoam,1.5)*.82*smoothstep(.12,.62,q.w+(f1.b-.5)*.6+(net-.5)*.5)*(.30+.70*smoothstep(.18,.62,bub))); }
  float fh=mix(net*.8+f3.g*.10+puff*.5+bub*.55*ash,tb*1.5,roll); vec2 fg=vec2(dFdx(fh),dFdy(fh)); vec3 sx=dFdx(P),sy=dFdy(P); float det=max(dot(sx,sx)*dot(sy,sy)-pow(dot(sx,sy),2.),1e-9); vec3 gr=(sx*(fg.x*dot(sy,sy)-fg.y*dot(sx,sy))+sy*(fg.y*dot(sx,sx)-fg.x*dot(sx,sy)))/det;
  vec3 fn=normalize(N-gr*.085*exp(-dist*.05)); float fl=mix(.5+.5*dot(fn,uKeyDir),.86,.35+.3*roll); vec3 fc=uFoamCol*(softSun()*pa*(.10+.44*fl*fl)+softAmb()*(.58+.20*fn.y)); fc*=mix(.84+.20*net,.80+.34*tb,roll);
  fc=mix(fc,fc*mix(vec3(1.),uShallow*1.6,.35),smoothstep(.9,.2,vF.x)*vF.z*.5);
  // foam throws a soft shadow on the bed in clear shallows
  c*=1.-.16*smoothstep(.45,.9,texture(uFoam,(pa1+uSunDir.xz*.35*min(d,.8)+.03)*.31).r)*cov*(1.-fo)*smoothstep(.0,.1,d);
  c=mix(c,fc,clamp(fo,0.,1.)*.95);
  float fr=1.-exp(-dist*.0016*uHaze*2.); c=mix(c,skyBase(normalize(vec3(-V.x,.012,-V.z))),fr*.85);
  gl_FragColor=vec4(c,cover); }`;

/* ---------- writing ---------- */
export const STAMP_VS = /* glsl */ `attribute vec4 seg; attribute float rad; varying vec2 vQ; varying vec4 vS; varying float vR;
void main(){ vec2 a=seg.xy,b=seg.zw,d=b-a; float l=length(d); d=l>1e-5?d/l:vec2(1.,0.); vec2 n=vec2(-d.y,d.x); float r=rad*1.9; vec2 p=mix(a-d*r,b+d*r,position.x)+n*r*position.y; vQ=p; vS=seg; vR=rad;
  gl_Position=vec4(p.x/${MAP.x}.,(p.y-(${MAP.z0}.))/${MAP.z1 - MAP.z0}.*2.-1.,0.,1.); }`;
export const STAMP_FS = /* glsl */ `varying vec2 vQ; varying vec4 vS; varying float vR; uniform sampler2D uGrain;
void main(){ vec2 a=vS.xy,ab=vS.zw-a; float t=clamp(dot(vQ-a,ab)/max(dot(ab,ab),1e-8),0.,1.); float n=texture(uGrain,vQ*.9).a-.5, m=texture(uGrain,vQ*2.7).a-.5; float d=length(vQ-a-ab*t)/vR+n*.22+m*.16;
  float g=1.-smoothstep(.28,1.02,d); float r=exp(-pow((d-1.2)/.23,2.))*(.65+1.1*(m+.3)); gl_FragColor=vec4(g,clamp(r,0.,1.),0.,1.); }`;
/* Multiplied over the writing every frame: 1 keeps it, less wears it away under moving water. */
export const WEAR_FS = /* glsl */ `varying vec2 vUv; ${BEACH} uniform float uDt,uFade;
void main(){ vec2 p=vec2((vUv.x*2.-1.)*${MAP.x}.,vUv.y*${MAP.z1 - MAP.z0}.+(${MAP.z0}.)); vec4 s=texture(uSim,simUv(p)); float n=texture(uGrain,p*.4).a; float k=smoothstep(.004,.03,s.x)*(.45+1.3*s.w+3.*min(length(s.yz),.3))*(.7+1.2*n); gl_FragColor=vec4(exp(-uDt*(k*2.1+uFade))); }`;

/* A tiny picture of how much writing is left, read back now and then. */
export const LEFT_FS = /* glsl */ `varying vec2 vUv; uniform sampler2D uDraw;
void main(){ vec2 c=vec2(1./32.,1./32.); float m=0.; for(int y=0;y<12;y++)for(int x=0;x<16;x++) m=max(m,textureLod(uDraw,vUv+((vec2(x,y)+.5)/vec2(16.,12.)-.5)*c,0.).r); gl_FragColor=vec4(m); }`;

/* ---------- finish ---------- */
export const DOWN_FS = /* glsl */ `varying vec2 vUv; uniform sampler2D uSrc; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 o){ vec3 c=min(texture(uSrc,vUv+o*uPx).rgb,vec3(18.)); if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.92,1.7,l)/(1.+l*.12);} return c; }
void main(){ vec3 c=s(vec2(0.))*4.+s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)); c+=2.*(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,2.))+s(vec2(0.,-2.)))*.5; gl_FragColor=vec4(c/12.,1.); }`;
export const FINAL_FS = /* glsl */ `varying vec2 vUv; uniform sampler2D uSrc,uB1,uB2,uB3,uB4; uniform float uBloom,uTime,uSat; uniform vec2 uPx; ${NOISE}
vec3 bl(sampler2D t){ return texture(t,vUv).rgb; }
vec3 tp(vec2 o){ vec3 c=texture(uSrc,vUv+o*uPx).rgb; return c/(1.+max(c.r,max(c.g,c.b))); }
float lu(vec3 c){ return dot(c,vec3(.3,.59,.11)); }
// smooths stair-steps along the horizon and wave tops
vec3 smoothEdge(){ vec3 m=tp(vec2(0.)); float M=lu(m),a=lu(tp(vec2(-1.,-1.))),b=lu(tp(vec2(1.,-1.))),c=lu(tp(vec2(-1.,1.))),d=lu(tp(vec2(1.,1.))); float lo=min(M,min(min(a,b),min(c,d))),hi=max(M,max(max(a,b),max(c,d)));
  vec3 r=m; if(hi-lo>max(.035,hi*.11)){ vec2 g=vec2((c+d)-(a+b),-((b+d)-(a+c))); g=clamp(g/(min(abs(g.x),abs(g.y))+max((a+b+c+d)*.03,.008)),-6.,6.); vec3 A=.5*(tp(g*-.1667)+tp(g*.1667)),B=A*.5+.25*(tp(g*-.5)+tp(g*.5)); float l=lu(B); r=(l<lo||l>hi)?A:B; }
  return r/max(1.-max(r.r,max(r.g,r.b)),.02); }
void main(){ vec3 c=smoothEdge(); vec3 b=bl(uB1)*.4+bl(uB2)*.5+bl(uB3)*.6+bl(uB4)*.7; c+=b*uBloom;
  float l=dot(c,vec3(.2126,.7152,.0722)); c=max(mix(vec3(l),c,uSat),0.);
  vec3 k=vec3(.62); c=mix(c,k+(1.-k)*(1.-exp(-(c-k)/(1.-k))),step(k,c));
  vec2 v=vUv-.5; c*=1.-dot(v,v)*.16; c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
  c+=(h12(gl_FragCoord.xy+fract(uTime)*91.)-.5)*.010; gl_FragColor=vec4(c,1.); }`;
