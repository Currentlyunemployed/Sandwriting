# Sandwriting

A realistic WebGL beach where you write in the sand and the waves wash it away. Built with React, three.js and GLSL shaders.

The water on the sand is simulated live: each wave rushes up, foams, slides back and meets the next one. Pick from five camera angles and five times of day, on desktop or phone.

![A wave washing over writing in the sand](beach-preview.jpg)

## Try it

Open the live beach: **[write-in-the-sand-pi.vercel.app](https://write-in-the-sand-pi.vercel.app)**

Or download `beach.html` and open it with a double click. Everything is inside that one file.

To run the source code you need [Node.js](https://nodejs.org):

```sh
npm install
npm run dev
```

## How to use it

- **Desktop:** click **Write in the sand**, then hold and drag on the sand. Click again, or press Esc, to put the pen away. Without the pen, dragging looks around.
- **Phone:** write with your finger.
- Pick a camera angle at the bottom left and the time of day at the bottom right.

## What it is made with

TypeScript, React, [three.js](https://threejs.org) and GLSL shaders (WebGL 2), with Vite to run and build it.

| File | What it does |
| --- | --- |
| `components/SandBeach.tsx` | The React component, its buttons and its settings |
| `components/BeachRenderer.ts` | Camera, light, clouds, writing and the drawing loop |
| `components/BeachWater.ts` | The water simulation: depth, speed, foam and wet sand |
| `components/BeachShaders.ts` | Shaders for the sand, sea, sky and foam |
| `components/BeachShore.ts` | The timing of the waves and the shape of the beach |
| `components/BeachLooks.ts` | The colours for each time of day |
| `src/main.tsx` | Starts the page |
| `src/test.ts` | Helpers for testing from the browser console |

## Use it in your own React page

```tsx
import { SandBeach } from "./components/SandBeach";

<SandBeach look="midday" angle="front" style={{ height: "100vh" }} />
```

`look` can be `sunset`, `dawn`, `midday`, `golden` or `palms`. The other settings are listed at the top of `SandBeach.tsx`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs it on your computer |
| `npm run check` | Checks the types |
| `npm run build` | Builds the site into `dist` |
| `npm run single` | Rebuilds `beach.html` |
