# ANABATIC: implementation prompt

## 1. Concept

Build ANABATIC, a golden-hour alpine soaring experience in the browser. The visitor flies a 15-metre sailplane over a fully procedural 6 km mountain range, hunting thermals, ridge-soaring the windward cliffs, threading three waypoint gates, and landing on a high mountain airstrip. There is no engine: altitude is earned. The central subject is the glider against the range, and every element exists to make lift visible and flyable. All geometry, textures and audio are generated in code. No external assets, no runtime network calls.

## 2. Visual direction

Sun elevation 15 degrees. Warm key light #FFC98A intensity 3.0, cool hemispheric fill #7FA8D9 at 0.55, exponential height fog #F4C69B density 0.00016, ACES tone mapping. Palette: zenith #17395E, horizon amber #F2A65A, granite #6C6577, shadowed rock #4A4657, snow #F4F1F6, conifer #2E4A3A, meadow #87925A, signal orange #FF7A2F for gates and UI accents. UI panels are dark glass rgba(10,16,24,0.72) with text #E9EFF5. Typography is self-hosted woff2: Space Grotesk 600 for UI, JetBrains Mono 400/600 for telemetry numerals. No CDN fonts.

## 3. Scene composition

- Terrain: 6000 x 6000 m heightfield in a 7 x 7 grid of 850 m chunks, each 257 x 257 height samples, ridged multifractal noise, one carved valley, one plateau at 1,650 m holding a 420 m grass airstrip with windsock, threshold markers and a mountain hut. Snowline 2,200 m, tree line 1,900 m. Scatter 4,000 instanced conifers and 600 instanced rocks at two LODs.
- Sky: shader dome with sun disk, three layers of procedural cumulus whose positions mark thermals, and cloud shadows projected onto terrain.
- Glider: procedural geometry, 15 m span, 11 m2 wing area, 350 kg, tinted canopy, control surfaces that visibly deflect with input.
- Task layer: three 40 m radius gate rings plus the airstrip.

## 4. Materials, lighting, atmosphere

Rock uses triplanar procedural shading that blends granite into snow above 2,200 m and into meadow below 1,900 m, with slope-angle blending so cliffs stay bare. Snow gets 0.35 roughness and a warm specular from the low sun. The canopy is 0.1 roughness transmission-style gloss. Fog thickens with distance and height so ridgelines layer into haze. Cumulus are soft-alpha billboards lit from the sun vector, drifting at 0.4x wind. Gate rings pulse emissive orange at 0.8 Hz. Shadows are PCF soft, one 2048 px directional map focused on the glider.

## 5. Simulation and physics

All flight math lives in `src/lib/soar/` as a pure TypeScript module with no three.js imports, fixed 120 Hz timestep, max 5 substeps per frame.

- Polar curve: sink(V) = 0.40 + 0.0016 * (V_kmh - 52)^2 m/s. Minimum sink 0.40 m/s at 52 km/h, best glide 37:1 at 54 km/h, stall at 45 km/h, airbrakes add 2.0 m/s sink.
- 6-DOF rigid body with quaternion orientation. Roll rate 30 deg/s, pitch 15 deg/s, yaw 10 deg/s, load clamp +/-2.5 G, stall buffet above 14 deg angle of attack, spin entry above 18 deg when uncoordinated.
- Wind: logarithmic profile, 4 m/s at surface rising to 12 m/s at 2,500 m, direction 240 degrees. Ridge lift = 0.6 * wind speed * windward slope component, active within 400 m above slopes when wind is at least 3 m/s.
- Thermals: 14 seeded Gaussian columns, core strength 1.5 to 5.5 m/s, radius 40 to 120 m, scaled by sun elevation (peaking at 14:00) and sun-facing slope aspect, capped at a 2,500 m inversion, drifting downwind at 0.4x wind. Smooth-air gusts 0.3 m/s Perlin, lee rotor 1.2 m/s, both at 2 Hz.
- One integer seed drives terrain, trees, thermals and gates. New seed re-rolls all of it.

## 6. Interaction

Every control does something real; no decorative UI.

- Keyboard: Arrow Up/Down elevator, Arrow Left/Right ailerons, A/D rudder, Space airbrakes, C cycle camera, P pause, R restart run, T thermal overlay (draws updraft columns as translucent cones), M vario audio mute, H hide HUD.
- Vario audio: Web Audio oscillator, 300 Hz at 0 m/s rising to 900 Hz at +5 m/s, starting on first user gesture, mute with M.
- Cameras: Chase (14 m spring arm, 4 m above, damped), Cockpit (FOV 65), Wing (FOV 70), Free orbit (damped, 5 to 500 m). Mouse wheel zooms in every mode.
- Sliders: wind 0 to 10 m/s, time of day 06:00 to 18:00, which moves the sun, light color and thermal strength together. Toggle: stability assist (auto-coordinates turns, G-limits, prevents spin entry).
- Selection: clicking the glider pins a live spec panel (AoA, G, glide ratio, airspeed); clicking the airstrip pins elevation, length and wind; Esc closes either.
- Task Ridge Run: pass three gates, then touch down below 2.5 m/s sink within 60 m of the threshold. Score card shows time, lowest gate altitude and landing accuracy. R restarts, New seed regenerates the world.
- Touch: virtual stick plus airbrake and camera buttons, 44 px minimum targets.

## 7. Architecture and stack

Next.js 15 App Router, React 19, TypeScript strict with no `any`, React Three Fiber v9, Zustand (flight, environment, task, HUD slices), drei only for OrbitControls. The scene is fully client-side (`"use client"`), no server data, no database. Pure math module is import-isolated so tests never touch WebGL. Deterministic procedural generation only; everything reproducible from the seed.

## 8. Responsiveness and performance budgets

- Draw calls: 150 max desktop, 90 max mobile. Triangles: 900k desktop, 400k mobile. Texture memory: 128 MB max.
- DPR clamp: 1.75 desktop, 1.25 mobile.
- Adaptive governor: rolling 60-frame average below 45 fps for 2 s steps DPR through 1.75, 1.4, 1.1, 0.9, then shadow map through 2048, 1024, off. Recovers one step after 15 s above 55 fps.
- Targets: 60 fps desktop, 40 fps mobile floor.
- Below 768 px the HUD collapses to a bottom bar, canvas fills the viewport, no horizontal scroll at 390 px.

## 9. Loading, errors, fallback

Loading overlay shows real chunk progress (0 of 49) in the amber palette. First interactive frame under 6 s desktop, 10 s mobile, hard ceiling of a non-blank first frame at 60 s. No WebGL2: static poster panel explaining the requirement. Canvas wrapped in an error boundary that renders a readable failure card with a reload button. Zero runtime network requests: fonts bundled, no CDN, no telemetry.

## 10. Testing and visual iteration

- Vitest: polar minimum and 37:1 glide at 54 km/h, wind profile values, thermal falloff and inversion cap, seed determinism (same seed, identical height hash), quaternion integration surviving 10,000 steps without NaN, gate pass geometry, landing scorer thresholds.
- Playwright smoke on Chromium with SwiftShader: page loads, canvas is non-blank by screenshot pixel variance, HUD shows airspeed text, C changes the camera (screenshots differ), no console or page errors, 390x844 viewport has no overflow.
- Visual iteration is mandatory, not optional: run the dev server, screenshot the scene, inspect light, composition and HUD readability, fix, repeat at every milestone.

## 11. Repository and deployment rules

- New public repo under github.com/devtechedge. Check name availability at build time; candidates in order: `anabatic`, `thermals-3d`, `soarline`. Never modify unrelated repos.
- 55+ granular commits (aim 60-75): scaffold, each math function, each scene layer, each control, tests, fixes. No bulk dumps.
- README with concept, control table, screenshots, architecture, performance numbers and honest status. MIT license. No secrets, tokens or credentials in the repo or its history.
- Vercel: production build succeeds, `vercel --prod` completes, the production alias reports READY and the URL is verified HTTP 200 before claiming deployment. Never claim a live URL that has not been checked.

## 12. Milestones

- M1 Scaffold: Next 15, TS strict, R3F, Zustand, Vitest and Playwright wired, tests green.
- M2 Terrain: seeded noise, chunking, unit tests, first non-blank render.
- M3 Atmosphere: sky, sun, fog, cumulus, cloud shadows, golden-hour grade.
- M4 Flight math: polar, 6-DOF, wind profile, thermals, full unit coverage.
- M5 Controls: input, four cameras, HUD, vario audio.
- M6 Task loop: gates, landing, score card, seed regeneration.
- M7 Controls polish: sliders, assist, selection panels, mobile layout.
- M8 Ship: performance governor, full test suite, README with screenshots, Vercel production verified.

## 13. Acceptance criteria

- Non-blank first frame under 60 s, interactive under 6 s on desktop.
- Thermals climb, ridges lift, stalls buffet, airbrakes sink: all visible on the vario and audible through the tone.
- Three gates and landing scoring work; R restarts; New seed changes the world.
- Every listed control alters simulation or view; zero decorative UI.
- 60 fps desktop and 40 fps mobile with the governor engaged; no console errors.
- Fully offline after load; no overflow at 390 px.

## 14. QA checklist

- Screenshots at 06:00, 14:00 and 18:00 sun positions.
- Camera cycle and zoom verified in all four modes.
- Stall, spin with assist off and recovery, touchdown below 2.5 m/s.
- Governor path forced via dev flag and observed stepping down.
- Touch targets and layout checked at 390x844.
- Test suite green; production alias checked HTTP 200.

## 15. Truth rules

Never claim benchmark scores, rankings or AA-3D results; the benchmark is a design reference only. No fake badges or invented metrics. State honestly that generation is procedural and deterministic and that the demo has no server. Do not claim deployment before the live URL has been checked.
