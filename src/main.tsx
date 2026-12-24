import React from "react";
import { createRoot } from "react-dom/client";
import { SandBeach } from "../components/SandBeach";
const q = new URLSearchParams(location.search);
createRoot(document.getElementById("root")!).render(
  <SandBeach style={{ height: "100vh" }} look={(q.get("look") as any) || undefined} angle={(q.get("angle") as any) || undefined} />
);
