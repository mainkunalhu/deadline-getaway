# DEADLINE — Copperline City

**One car. An entire city against you.**

A pixel-art car survival game built on Vite's vanilla template with TypeScript game modules and Three.js. Outdrive escalating police waves, fire the roof gun, collect supplies and upgrade your ride. Explore 36 city districts, neighborhood gardens and a working coastline through a five-minute day/night cycle.

## Watch the demo

<p align="center">
  <a href="https://raw.githubusercontent.com/mainkunalhu/deadline-getaway/main/docs/demo/deadline-gameplay.mp4">
    <img src="docs/demo/deadline-preview.gif" width="800" alt="DEADLINE widescreen gameplay: driving through Copperline City, fighting police and reaching the waterfront" />
  </a>
</p>

[Watch / download the gameplay video](https://raw.githubusercontent.com/mainkunalhu/deadline-getaway/main/docs/demo/deadline-gameplay.mp4) · [Poster](docs/demo/poster.jpg) · [Recording details](docs/demo/README.md)

43.2 seconds · 1920 × 1080 · 16:9 · 30 fps · silent. One continuous keyboard-driven run with street turns, braking, combat, upgrade choices and a waterfront escape. The game fills the frame, with its normal HUD and no added text bars, background or music. The preview above is a smaller GIF excerpt.

## Run locally with Bun

Use [Bun](https://bun.sh/) 1.4.4 or newer. The project uses the official Vite `vanilla` template: `index.html` loads the JavaScript entry point at `src/main.js`, which imports the styles and existing TypeScript game at `src/game.ts`. The game, art, interface and controls are preserved.

```sh
bun install
bun run start -- --port 4173 --strictPort
```

Open http://localhost:4173/. `bun run dev -- --port 4173 --strictPort` is an equivalent development command. Start run requests fullscreen; the game also fills the browser viewport when native fullscreen is unavailable. No account, API keys or backend is required. Best score and sound preferences are saved locally.

| Command | Purpose |
| --- | --- |
| `bun run start` | Start the Vite development server |
| `bun run dev` | Start the same development server |
| `bun run build` | Type-check and build production files into `dist/` |
| `bun run preview` | Serve the production build locally |
| `bun run test` | Run the simulation, controls and day/night unit tests |
| `bun run test:browser` | Run the Playwright browser suite |
| `bun run demo:record` | Record and encode the silent 16:9 gameplay video; see recording details |
| `bun run assets` | Regenerate art with the optional external toolkit |

## Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fmainkunalhu%2Fdeadline-getaway)

Import `mainkunalhu/deadline-getaway` in Vercel, or use the button above. Keep the root directory at the repository root. The included [vercel.json](vercel.json) configures:

| Setting | Value |
| --- | --- |
| Framework | Vite |
| Install command | `bun install --frozen-lockfile` |
| Build command | `bun run build` |
| Output directory | `dist` |

No environment variables or external services are needed. Vercel serves the compiled game, fonts and voxel assets as static files. The local production check is:

```sh
bun run build
bun run preview -- --port 4173 --strictPort
```

## Controls

| Action | Keyboard / mouse |
| --- | --- |
| Drive toward a screen direction | WASD or arrow keys |
| Slow down | Release the driving keys |
| Fire with automatic aim | Hold Space |
| Aim and fire manually | Hold the mouse button over the world |
| Boost | Hold Shift while driving |
| Drift | Hold X while turning |
| Pause / resume | Escape or P |
| Choose an upgrade | Click a card or press 1, 2 or 3 |

Touch screens use a directional joystick and separate Fire, Boost and Drift buttons. Sound, help, fullscreen and pause controls float over the game.

## World and waves

The map has 36 districts and a 312-unit driveable span. The three land edges end at tall brick courtyard walls and closed iron gates, with small groups of townhouses between flower gardens, vegetable plots, fountain squares and tree groves. Most boundary plots are green or public spaces, with benches, pergolas and paths. The outer boulevard stays open so the car can turn back into the city. Follow the east boulevard to the promenade, animated surf, fishing piers, moored boats and lighthouse. The seawall is a collision boundary; piers and boats are scenery.

The opening response has three cruisers. Wave 02 introduces interceptors, Wave 03 adds armored vans and Wave 05 deploys an elite command van. Each wave announces its name and modifier, tracks remaining police units and ends with an upgrade choice. Later waves increase unit counts, spawn speed and resource pressure.

The clock starts at 17:30 and completes 24 game hours in 300 real seconds. Dawn, day, dusk and night change the sky, fog, sun/moon, street lamps, windows, headlights and sea. Pause and upgrade selection freeze the cycle.

## Screenshots

| Copperline by day | Copperline at night |
| --- | --- |
| ![Daytime city](docs/screenshots/day.jpg) | ![Nighttime city](docs/screenshots/night.jpg) |
| **Harbor and coast** | **Wave 02 — interceptors** |
| ![Animated coastline and fishing piers](docs/screenshots/coast.jpg) | ![Wave 02 announcement](docs/screenshots/wave-02.jpg) |
| **Neighborhood gardens** | **Title screen** |
| ![Community gardens](docs/screenshots/gardens.jpg) | ![DEADLINE title screen](docs/screenshots/menu.jpg) |

## Validation and capture

```sh
bun run build
bun run test
bunx playwright install chromium
bun run test:browser
```

Install Chromium once with the command above. Playwright starts a server on port 4173 if one is not already running. Browser checks include driving, combat, touch input, day/night, ocean collision, the Wave 02 transition and fullscreen layouts up to 3440×1440. Generated test screenshots and recordings are ignored under `artifacts/`; selected previews are included in `docs/`.

Fixed-time inspection URLs include `/?time=12:00`, `/?time=06:30`, `/?time=19:30` and `/?time=00:00`. In development only, adding `debug=1` exposes `window.__deadline` with the simulation, renderer and world for scene inspection. For example, `renderer.setTimeOfDay(null)` restores the normal cycle.

With the local development server running, `bun scripts/capture-world-update.mjs` captures additional coast and lighthouse views at 1920×1080 and 2560×1440.

## Local art generation

All shipped art is included in `public/assets/`. A clean clone installs, builds, tests and plays without any skill folders or Python environment.

The optional Python scripts preserve the original voxel sculptures for regeneration. They require the separate [sprite-stacking toolkit](https://github.com/danielwh2/sprite-stacking) at `sprite-stacking/skills/sprite-stacking/scripts/`, plus NumPy and Pillow. Supply that toolkit locally before running:

```sh
python3 -m venv .venv
.venv/bin/pip install numpy pillow
bun run assets
```

`scripts/environment_buildings.py`, `scripts/environment_edges.py` and `scripts/environment_props.py` define the city sculptures. Outputs include `models.json`, `environment.json`, sprite stacks and contact sheets. The boundary walls, water, surf and lighthouse beam use procedural geometry.

The tiny seeded random helper is included in [src/game/rng.ts](src/game/rng.ts), adapted from [Pixelcore](https://github.com/xikhar/pixelcore) with its original MIT notice. The skill repositories themselves are excluded from this repository.

See [DECISIONS.md](DECISIONS.md) for the art direction, world dimensions and system decisions.
