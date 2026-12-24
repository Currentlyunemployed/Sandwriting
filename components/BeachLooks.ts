import * as THREE from "three";

/* Five times of day, one for each reference photo. Colours are plain CSS hex; angles are degrees. */
export type BeachLook = "sunset" | "dawn" | "midday" | "golden" | "palms";

interface LookSpec {
  label: string; swatch: [string, string];
  zenith: string; mid: string; horizon: string; glow: string; glowAmt: number;
  sunEl: number; sunAz: number; sun: string; sunPow: number; disc: number; amb: string; ambPow: number;
  cloudLit: string; cloudShade: string; cover: number; cirrus: number; cirrusCol: string; seed: number;
  shallow: string; deep: string; murk: number; absorb: [number, number, number]; caustic: number;
  sand: string; wet: string; foam: string; haze: number; palm: number;
}

export const LOOKS: Record<BeachLook, LookSpec> = {
  sunset: {
    label: "Sunset", swatch: ["#F08A86", "#3FB3A6"],
    zenith: "#7C86C8", mid: "#D79ABF", horizon: "#FF9A6A", glow: "#FFA05C", glowAmt: 0.85,
    sunEl: 4.2, sunAz: -9, sun: "#FFC078", sunPow: 1.5, disc: 9, amb: "#F3B9B6", ambPow: 0.8,
    cloudLit: "#FF8F86", cloudShade: "#BC7C9E", cover: 0.47, cirrus: 1, cirrusCol: "#FF6F80", seed: 3.1,
    shallow: "#3FBFAE", deep: "#1C6E7E", murk: 0.62, absorb: [0.62, 0.1, 0.13], caustic: 0.25,
    sand: "#E0C2B0", wet: "#B8968A", foam: "#FFF1EE", haze: 0.5, palm: 0,
  },
  dawn: {
    label: "Pastel dawn", swatch: ["#F6B7B4", "#8CC4E6"],
    zenith: "#74AEDF", mid: "#C3D6EC", horizon: "#FFAFA0", glow: "#FFDC9A", glowAmt: 0.7,
    sunEl: 8, sunAz: 4, sun: "#FFD9A8", sunPow: 1.6, disc: 9, amb: "#E6C6D4", ambPow: 0.88,
    cloudLit: "#FFC9B6", cloudShade: "#B79ABF", cover: 0.5, cirrus: 0.3, cirrusCol: "#FFC2B8", seed: 11.7,
    shallow: "#45C3C4", deep: "#2E7FA6", murk: 0.46, absorb: [0.55, 0.09, 0.09], caustic: 0.35,
    sand: "#E4C6BE", wet: "#BA9A98", foam: "#FFF7F8", haze: 0.45, palm: 0,
  },
  midday: {
    label: "Clear midday", swatch: ["#2A8FE0", "#1FC4D4"],
    zenith: "#0A5CBC", mid: "#2C92E4", horizon: "#A6DAF4", glow: "#FFFFFF", glowAmt: 0.22,
    sunEl: 46, sunAz: -24, sun: "#FFF4DE", sunPow: 2.3, disc: 12, amb: "#A9CDEB", ambPow: 0.62,
    cloudLit: "#FFFFFF", cloudShade: "#93B7DA", cover: 0.47, cirrus: 0.25, cirrusCol: "#FFFFFF", seed: 22.4,
    shallow: "#17BCCB", deep: "#0A5E9E", murk: 0.40, absorb: [0.6, 0.06, 0.045], caustic: 1,
    sand: "#DCC6A6", wet: "#A98A66", foam: "#FFFFFF", haze: 0.35, palm: 0,
  },
  golden: {
    label: "Golden sand", swatch: ["#EFC48C", "#138C8C"],
    zenith: "#4C9CCB", mid: "#A9D3DC", horizon: "#F8E3C0", glow: "#FFE6B0", glowAmt: 0.5,
    sunEl: 24, sunAz: -30, sun: "#FFDFAE", sunPow: 2.1, disc: 12, amb: "#C7D2D2", ambPow: 0.6,
    cloudLit: "#FFF4E0", cloudShade: "#B7B9C4", cover: 0.36, cirrus: 0.6, cirrusCol: "#FFF6E8", seed: 37.9,
    shallow: "#1FA79E", deep: "#0A6670", murk: 0.5, absorb: [0.75, 0.1, 0.12], caustic: 0.7,
    sand: "#EEC894", wet: "#B98650", foam: "#FFFDF6", haze: 0.4, palm: 0,
  },
  palms: {
    label: "Palm shade", swatch: ["#F2DCC8", "#5AD3CB"],
    zenith: "#55AEDC", mid: "#9FD6E8", horizon: "#E9F4F0", glow: "#FFF6E0", glowAmt: 0.3,
    sunEl: 50, sunAz: 38, sun: "#FFF0D6", sunPow: 2.1, disc: 12, amb: "#D3DCE4", ambPow: 0.66,
    cloudLit: "#FFFFFF", cloudShade: "#BBD0DE", cover: 0.38, cirrus: 0.5, cirrusCol: "#FFFFFF", seed: 51.3,
    shallow: "#4CD0C8", deep: "#1C9DB0", murk: 0.3, absorb: [0.5, 0.05, 0.06], caustic: 0.9,
    sand: "#EFD6BF", wet: "#C5A488", foam: "#FFFFFF", haze: 0.4, palm: 1,
  },
};

/* The numbers the shaders read. Two looks can be mixed, so a change of light fades instead of cutting. */
const COL = ["zenith", "mid", "horizon", "glow", "sun", "amb", "cloudLit", "cloudShade", "cirrusCol", "shallow", "deep", "sand", "wet", "foam"] as const;
const NUM = ["glowAmt", "sunPow", "disc", "ambPow", "murk", "caustic", "haze", "palm", "cover", "cirrus", "seed"] as const;
export type LookState = Record<(typeof COL)[number], THREE.Color> & Record<(typeof NUM)[number], number> & { sunDir: THREE.Vector3; absorb: THREE.Vector3 };

export function lookState(k: BeachLook): LookState {
  const s = LOOKS[k] ?? LOOKS.sunset, o = {} as any;
  COL.forEach((c) => (o[c] = new THREE.Color(s[c]))); NUM.forEach((n) => (o[n] = s[n]));
  const e = (s.sunEl * Math.PI) / 180, a = (s.sunAz * Math.PI) / 180;
  o.sunDir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
  o.absorb = new THREE.Vector3(...s.absorb);
  return o;
}
export function mixLook(o: LookState, a: LookState, b: LookState, t: number) {
  COL.forEach((c) => o[c].copy(a[c]).lerp(b[c], t)); NUM.forEach((n) => (o[n] = a[n] + (b[n] - a[n]) * t));
  o.sunDir.copy(a.sunDir).lerp(b.sunDir, t).normalize(); o.absorb.copy(a.absorb).lerp(b.absorb, t);
}
