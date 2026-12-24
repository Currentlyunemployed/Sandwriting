import React from "react";
import { createRoot } from "react-dom/client";
import { SandBeach } from "../components/SandBeach";
const q = new URLSearchParams(location.search);
// on a wide screen the sea moves a little slower and the light on the sea floor is a little stronger
const wide = innerWidth >= 640 ? { speed: 0.9, caustics: 1.1 } : {};
createRoot(document.getElementById("root")!).render(
  <SandBeach {...wide} style={{ height: "100vh" }} look={(q.get("look") as any) || "midday"} angle={(q.get("angle") as any) || undefined} />
);
