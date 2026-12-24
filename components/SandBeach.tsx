"use client";
import React, { useEffect, useRef, useState } from "react";
import { ANGLES, BeachRenderer, LOOKS, type BeachAngle } from "./BeachRenderer";
import type { BeachLook } from "./BeachLooks";

/* SandBeach: a beach you can write on. Click the pen, then drag on the sand to write or draw; click it again to put it
   away. The waves wash the writing off. Without the pen, dragging looks around. On a phone there is no pen: a finger on
   the sand writes straight away. */

export interface SandBeachProps {
  /* Light */
  look?: "sunset" | "dawn" | "midday" | "golden" | "palms"; glow?: number; saturation?: number;
  /* Camera */
  angle?: "front" | "left" | "right" | "low" | "write"; turn?: number; tilt?: number; height?: number; zoom?: number; dragView?: boolean;
  /* Writing */
  pen?: boolean; fingerSize?: number; grooveDepth?: number; autoWash?: boolean; washAfter?: number; hint?: string;
  /* Sea and sand */
  waveSize?: number; waveGap?: number; waveReach?: number; sandFoam?: number; clarity?: number; caustics?: number; wetShine?: number; customWater?: boolean; waterColor?: string; customSand?: boolean; sandColor?: string;
  /* Playback */
  showButtons?: boolean; play?: boolean; speed?: number; quality?: number;
  className?: string; style?: React.CSSProperties;
}

const CSS = `
.sb-ui{position:absolute;inset:0;pointer-events:none;font:500 14px/1 "Figtree",system-ui,sans-serif;color:#fff;-webkit-font-smoothing:antialiased}
.sb-bar{position:absolute;left:20px;right:20px;bottom:20px;display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap}
.sb-set{display:flex;gap:2px;padding:4px;border-radius:14px;background:rgba(38,28,30,.42);backdrop-filter:blur(14px) saturate(1.3);-webkit-backdrop-filter:blur(14px) saturate(1.3);pointer-events:auto;max-width:100%;overflow-x:auto;scrollbar-width:none}
.sb-set button{all:unset;box-sizing:border-box;cursor:pointer;height:36px;padding:0 13px;border-radius:10px;display:flex;align-items:center;gap:8px;white-space:nowrap;color:rgba(255,255,255,.86);transition:background-color .15s,color .15s,transform .15s}
.sb-set button:active{transform:scale(.97)}
.sb-set button[aria-pressed=true]{background:rgba(255,255,255,.94);color:#33262a}
.sb-set button:focus-visible{outline:2px solid #fff;outline-offset:-2px}
.sb-set i{width:22px;height:22px;border-radius:50%;display:block;box-shadow:inset 0 0 0 1px rgba(255,255,255,.35)}
.sb-set .sb-dot{padding:0 7px}
.sb-hint{position:absolute;left:0;right:0;bottom:82px;text-align:center;font-size:16px;text-shadow:0 1px 10px rgba(60,30,30,.55);transition:opacity .5s}
.sb-mid{position:absolute;left:50%;bottom:20px;transform:translateX(-50%);display:flex;gap:8px}
.sb-mid svg{width:18px;height:18px;flex:none}
.sb-pen[data-on=true]{background:rgba(255,255,255,.94)}
.sb-pen[data-on=true] button,.sb-pen[data-on=true] button:hover{color:#33262a!important;background:none!important}
.sb-wash{animation:sb-in .25s cubic-bezier(.2,.8,.2,1)}
@keyframes sb-in{from{opacity:0;transform:translateY(8px)}}
@media (hover:hover){.sb-set button:not([aria-pressed=true]):hover{background:rgba(255,255,255,.16);color:#fff}}
@container (max-width:1240px){.sb-mid{bottom:78px}.sb-hint{bottom:140px}}
@container (max-width:760px){.sb-bar{left:12px;right:12px;bottom:12px;flex-direction:column;align-items:center;gap:8px}.sb-set button{height:40px}.sb-mid{bottom:124px}.sb-hint{bottom:188px}.sb-low{bottom:128px}}
@media (prefers-reduced-motion:reduce){.sb-ui *{transition:none!important;animation:none!important}}`;

export function SandBeach({
  look = "sunset", glow = 1, saturation = 1,
  angle = "front", turn = 0, tilt = 0, height = 1, zoom = 1, dragView = true,
  pen = false, fingerSize = 1, grooveDepth = 1, autoWash = true, washAfter = 1.2, hint = "Drag on the sand to write",
  waveSize = 1, waveGap = 6, waveReach = 1, sandFoam = 1, clarity = 1, caustics = 1, wetShine = 1, customWater = false, waterColor = "#2FB8B0", customSand = false, sandColor = "#E2C3A4",
  showButtons = true, play = true, speed = 1, quality = 1, className, style }: SandBeachProps) {
  const [nowLook, setLook] = useState<BeachLook>(look), [nowAngle, setAngle] = useState<BeachAngle>(angle), [moved, setMoved] = useState(false), [writing, setWriting] = useState(false), [wrote, setWrote] = useState(false), [failed, setFailed] = useState(false), [penOn, setPen] = useState(pen), [phone, setPhone] = useState<boolean | null>(null);
  useEffect(() => setLook(look), [look]); useEffect(() => setAngle(angle), [angle]); useEffect(() => setPen(pen), [pen]);
  const canWrite = phone === true || (phone === false && penOn);
  const p = { look: nowLook, angle: nowAngle, turn, tilt, height, zoom, dragView, fingerSize, grooveDepth, autoWash, washAfter, pen: canWrite, waveSize, waveGap, waveReach, sandFoam, clarity, caustics, wetShine, waterColor: customWater ? waterColor : "", sandColor: customSand ? sandColor : "", glow, saturation, play, speed, quality };
  const root = useRef<HTMLDivElement>(null), scene = useRef<BeachRenderer | null>(null), key = JSON.stringify(p), now = useRef(p); now.current = p;

  useEffect(() => {
    const el = root.current; if (!el) return; let gone = false, tries = 0;
    const start = (canvas?: HTMLCanvasElement) => {
      try {
        scene.current = new BeachRenderer(el, tries ? { ...now.current, quality: Math.min(now.current.quality, 0.6) } : now.current, {
          onWriting: (v) => { setWriting(v); if (v) setWrote(true); }, onView: setMoved,
          // if the graphics card is reset, the beach is built again on the same canvas, a little lighter
          onLost: () => { setWriting(false); if (++tries > 3) setFailed(true); },
          onRestored: (cv) => { if (gone || tries > 3) return; scene.current?.dispose(true); start(cv); },
        }, canvas);
        (el as any).__beach = scene.current;
      } catch (e) { console.error(e); setFailed(true); }
    };
    start(); return () => { gone = true; scene.current?.dispose(); scene.current = null; };
  }, []);
  // send prop changes to the running scene without starting it again
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { scene.current?.setProps(p); }, [key]);

  // a phone is a narrow frame, or a small touch screen held sideways
  useEffect(() => {
    const el = root.current; if (!el) return; const touch = window.matchMedia("(pointer: coarse)");
    const look = () => setPhone(el.clientWidth < 640 || (touch.matches && Math.min(el.clientWidth, el.clientHeight) < 500));
    const ro = new ResizeObserver(look); ro.observe(el); look(); return () => ro.disconnect();
  }, []);
  // Escape puts the pen away
  useEffect(() => { if (!penOn) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") setPen(false); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [penOn]);

  const pick = (a: BeachAngle) => { setAngle(a); scene.current?.resetView(); };
  return (
    <div ref={root} className={className} style={{ position: "relative", overflow: "hidden", width: "100%", height: 900, background: "linear-gradient(#EE9FAE,#FF9A58 36%,#DDB9A2 60%)", containerType: "inline-size", userSelect: "none", WebkitUserSelect: "none", ...style }}>
      <style>{CSS}</style>
      <div className="sb-ui">
        {failed && <div className="sb-hint">This beach needs WebGL 2 and a working graphics card. Turn on hardware acceleration in your browser to see it.</div>}
        {showButtons && !failed && <>
          {phone !== null && <>
            {hint && <div className={phone ? "sb-hint sb-low" : "sb-hint"} style={{ opacity: canWrite && !wrote ? 1 : 0 }}>{hint}</div>}
            <div className="sb-mid">
              {!phone && <div className="sb-set sb-pen" data-on={penOn}><button type="button" onClick={() => setPen(!penOn)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20l1-4.500L16.500 4a1.800 1.800 0 0 1 2.500 0l1 1a1.800 1.800 0 0 1 0 2.500L8.500 19z" /><path d="M14.500 6l3.500 3.500" /></svg>
                {penOn ? "Put the pen away" : "Write in the sand"}</button></div>}
              {writing && <div className="sb-set sb-wash"><button type="button" onClick={() => scene.current?.washNow()}>Send the wave now</button></div>}
            </div>
          </>}
          <div className="sb-bar">
            <div className="sb-set" role="group" aria-label="Camera angle">
              {(Object.keys(ANGLES) as BeachAngle[]).map((a) => <button type="button" key={a} aria-pressed={nowAngle === a && !moved} onClick={() => pick(a)}>{ANGLES[a].label}</button>)}
            </div>
            <div className="sb-set" role="group" aria-label="Light">
              {(Object.keys(LOOKS) as BeachLook[]).map((l) => <button type="button" key={l} className={nowLook === l ? "" : "sb-dot"} aria-pressed={nowLook === l} aria-label={LOOKS[l].label} title={LOOKS[l].label} onClick={() => setLook(l)}><i style={{ background: `linear-gradient(${LOOKS[l].swatch[0]} 50%,${LOOKS[l].swatch[1]} 50%)` }} />{nowLook === l && LOOKS[l].label}</button>)}
            </div>
          </div>
        </>}
      </div>
    </div>
  );
}

SandBeach.lunagraphControls = {
  look: { section: "Light", label: "Time of day", kind: "select", options: ["sunset", "dawn", "midday", "golden", "palms"] },
  glow: { section: "Light", label: "Sun glow", kind: "slider", min: 0, max: 2, step: 0.05 },
  saturation: { section: "Light", label: "Colour strength", kind: "slider", min: 0.5, max: 1.5, step: 0.01 },
  angle: { section: "Camera", label: "Angle", kind: "select", options: ["front", "left", "right", "low", "write"] },
  turn: { section: "Camera", label: "Turn left or right", kind: "slider", min: -50, max: 50, step: 1 },
  tilt: { section: "Camera", label: "Tilt up or down", kind: "slider", min: -20, max: 15, step: 0.5 },
  height: { section: "Camera", label: "Camera height", kind: "slider", min: 0.3, max: 1.8, step: 0.05 },
  zoom: { section: "Camera", label: "Zoom", kind: "slider", min: 0.7, max: 2, step: 0.05 },
  dragView: { section: "Camera", label: "Drag the sea or sky to look around", kind: "toggle" },
  pen: { section: "Writing", label: "Start with the pen on (desktop)", kind: "toggle" },
  fingerSize: { section: "Writing", label: "Line thickness", kind: "slider", min: 0.4, max: 3, step: 0.05 },
  grooveDepth: { section: "Writing", label: "Line depth", kind: "slider", min: 0.3, max: 1.8, step: 0.05 },
  autoWash: { section: "Writing", label: "Wave comes by itself", kind: "toggle" },
  washAfter: { section: "Writing", label: "Seconds to wait after writing", kind: "slider", min: 0.5, max: 12, step: 0.1 },
  hint: { section: "Writing", label: "Hint", kind: "text" },
  waveSize: { section: "Sea", label: "Wave height", kind: "slider", min: 0.3, max: 1.8, step: 0.05 },
  waveGap: { section: "Sea", label: "Seconds between waves", kind: "slider", min: 4, max: 12, step: 0.1 },
  waveReach: { section: "Sea", label: "How far waves run up", kind: "slider", min: 0.4, max: 1.8, step: 0.05 },
  sandFoam: { section: "Sea", label: "Foam on the sand", kind: "slider", min: 0, max: 2, step: 0.05 },
  clarity: { section: "Sea", label: "Water clarity", kind: "slider", min: 0.3, max: 3, step: 0.05 },
  caustics: { section: "Sea", label: "Light on the sea bed", kind: "slider", min: 0, max: 2, step: 0.05 },
  customWater: { section: "Sea", label: "Use my own water colour", kind: "toggle" },
  waterColor: { section: "Sea", label: "Water colour", kind: "color" },
  wetShine: { section: "Sand", label: "Shine on wet sand", kind: "slider", min: 0, max: 1.6, step: 0.05 },
  customSand: { section: "Sand", label: "Use my own sand colour", kind: "toggle" },
  sandColor: { section: "Sand", label: "Sand colour", kind: "color" },
  showButtons: { section: "Playback", label: "Show the buttons", kind: "toggle" },
  play: { section: "Playback", label: "Play", kind: "toggle" },
  speed: { section: "Playback", label: "Speed", kind: "slider", min: 0.2, max: 2, step: 0.05 },
  quality: { section: "Playback", label: "Render quality", kind: "slider", min: 0.4, max: 1, step: 0.05 },
};
