# ANABATIC

[![Live Demo](https://img.shields.io/badge/Live%20Demo-anabatic.vercel.app-FF7A2F)](https://anabatic.vercel.app)


Golden-hour alpine soaring in the browser. Fly a 15-metre sailplane over a fully procedural 6 km mountain range, hunt seeded thermals, ridge-soar the windward cliffs, thread three waypoint gates, and land on a high mountain airstrip. There is no engine: altitude is earned.

Everything is generated in code. No external assets, no runtime network calls, no server data. One integer seed drives terrain, trees, rocks, thermals and gates, so every world is reproducible.

## Screenshots

![Golden-hour alpine range at 17:00](docs/screenshots/hero-golden-hour.png)

| 06:00 | 14:00 | 18:00 |
| --- | --- | --- |
| ![06:00 sun](docs/screenshots/time-0600.png) | ![14:00 sun](docs/screenshots/time-1400.png) | ![18:00 sun](docs/screenshots/time-1800.png) |

Sun position, key-light colour and intensity, fog, cloud lighting and thermal strength all move together with the time-of-day slider.

## Controls

| Input | Action |
| --- | --- |
| Arrow Up / Arrow Down | Elevator: pull / push |
| Arrow Left / Arrow Right | Ailerons: roll left / right |
| A / D | Rudder: yaw left / right |
| Space | Airbrakes |
| C | Cycle camera: chase, cockpit, wing, free orbit |
| P | Pause |
| R | Restart run |
| T | Thermal overlay: translucent cones on every updraft column |
| M | Mute vario audio |
| H | Hide HUD |
| Esc | Close selection pin |
| Mouse wheel | Zoom in every camera mode |
| Click glider | Pin live specs: AoA, G, glide ratio, airspeed |
| Click airstrip | Pin elevation, length, width, wind |
| Wind slider | Surface wind 0 to 10 m/s |
| Time slider | Time of day 06:00 to 18:00 |
| Stability assist | Auto-coordinate turns, G-limit, prevent spin entry |
| New seed | Re-roll seed; regenerate terrain, scatter, thermals, gates |
| Touch (mobile) | Virtual stick, airbrake, camera, pause; 44 px targets |

### Cameras

- **Chase**: 14 m spring arm, 4 m above, damped.
- **Cockpit**: FOV 65, inside the nose.
- **Wing**: FOV 70, from the right wing.
- **Free orbit**: damped, 5 to 500 m.

### Vario audio

Synthesized Web Audio oscillator, no samples. Tone is 300 Hz at 0 m/s climb rising linearly to 900 Hz at +5 m/s. Starts on first user gesture, muted with M.

## Task: Ridge Run

Pass three 40 m radius gates, then touch down below 2.5 m/s sink within 60 m of the west threshold on the airstrip. Score card shows time, lowest gate altitude and landing accuracy. R restarts; New seed regenerates the world.

## Flight model

Pure TypeScript in `src/lib/soar/`, no three.js, fixed 120 Hz timestep, max 5 substeps per frame, 6-DOF quaternion integration. Sink polar `sink(V) = 0.40 + 0.0016 * (V_kmh - 52)^2` m/s, minimum sink 0.40 at 52 km/h, best glide 37:1 at 54 km/h, stall at 45 km/h, airbrakes add 2.0 m/s sink. Wind: logarithmic profile, 4 m/s at surface to 12 m/s at 2,500 m, direction 240 deg, ridge lift on windward slopes. Fourteen seeded Gaussian thermal columns, core strength 1.5 to 5.5 m/s, radius 40 to 120 m, sun-scaled, 2,500 m inversion, drifting downwind at 0.4x wind, smooth-air gusts and lee rotor. Full model in `src/lib/soar/flight.ts`.

## Architecture

Next.js 15 App Router, React 19, TypeScript strict with no `any`, React Three Fiber v9, drei (OrbitControls only), Zustand single store composed from flight, environment, task and HUD slices. Scene is fully client-side.

### Terrain

6,000 x 6,000 m heightfield in a 7x7 grid of 850 m chunks, 257x257 samples, ridged multifractal noise, carved valley, 1,650 m plateau with 420 m airstrip, snowline 2,200 m, tree line 1,900 m. Four-level LOD ladder, incremental build budget, 4,000 instanced conifers and 600 instanced rocks at two LODs. Shader sky dome with sun disk, three procedural cumulus layers drifting at 0.4x wind, cloud shadows on terrain, exponential height fog, ACES tone mapping, PCF 2048 shadows on the key light.

### Performance

Adaptive governor (`src/components/scene/PerformanceGovernor.tsx`): rolling 60-frame average below 45 fps for 2 s steps down one level, recover one level after 15 s above 55 fps. Ladder: DPR 1.75, 1.4, 1.1, 0.9, then shadow map 2048, 1024, off. QA flag `?gov=force` steps straight to the bottom. Live stats published to `window.__perf` and the store.

Measured in a headless Chromium SwiftShader QA environment at 1280x800 on the production build (not a claim about your hardware):

- Draw calls: ~53 rendered, budget 150 desktop / 90 mobile.
- Triangles: ~660k rendered, budget 900k desktop / 400k mobile.
- DPR clamp 1.75 desktop / 1.25 mobile; the governor trades resolution and shadows for frame rate.
- 60 fps desktop / 40 fps mobile targets; actual frame rate depends on GPU and browser. No console errors.

## Testing

- **Vitest**: pure-math suites for polar, 6-DOF flight, quaternion integration, wind, thermals, terrain determinism, gates, landing scorer, sun. `npm test`
- **Playwright** Chromium + SwiftShader smoke: non-blank screenshot pixel variance, HUD airspeed, C changes camera, no console or page errors, 390x844 no horizontal overflow. `npm run test:e2e`
- `npm run verify`: typecheck + lint + unit tests + production build.
- `npm run typecheck`, `npm run lint`.

## Run

```bash
npm install
npm run dev      # http://localhost:3000
npm run build
npm start
```

No secrets, tokens or credentials are required or read. Fully offline after load.

## Honest status

Procedural and deterministic generation only. No external assets, no CDN, no telemetry, no server, no database. Not a benchmark; no ranking or score claims. Fonts are self-hosted woff2 (Space Grotesk, JetBrains Mono). WebGL2 required; a readable poster is shown otherwise, with an error boundary fallback.

## License

MIT. See `LICENSE`.
