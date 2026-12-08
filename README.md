# DEADLINE — Copperline City

**Choose your getaway. An entire city against you.**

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

Open http://localhost:4173/. `bun run dev -- --port 4173 --strictPort` is an equivalent development command. Play requests fullscreen; the game also fills the browser viewport when native fullscreen is unavailable. No account, API keys or backend is required. Best score, sound preferences and the selected garage car are saved locally.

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
| Choose an upgrade | Click a card or press 1–4 |

Touch screens use a compact directional joystick, Fire and a small optional Boost button. Drift stays available on keyboard. During a run, the HUD shows a small wave number and compact armor, fuel and ammunition bars, with a corner pause button; sound, help and fullscreen live in the pause dialog.

## World and waves

The map has 36 districts and a 312-unit driveable span. The three land edges end at tall brick courtyard walls and closed iron gates, with small groups of townhouses between flower gardens, vegetable plots, fountain squares and tree groves. Most boundary plots are green or public spaces, with benches, pergolas and paths. The outer boulevard stays open so the car can turn back into the city. Follow the east boulevard to the promenade, animated surf, fishing piers, moored boats and lighthouse. The seawall is a collision boundary; piers and boats are scenery.

Wave 01 has seven responders with four active slots: two cruisers start at the intersection, reinforcements arrive every 1.5 seconds, and the final two units are interceptor coupes. Wave 02 adds riot SUVs; Wave 03 introduces armored transports alongside the existing vans. Coupes flank and predict your path, SUVs try to block your route, and transports screen the command rig or ram at close range. Each model has its own hull, armor, collision size, speed and score value.

Wave 05 deploys **THE WARDEN**, a unique six-wheel siege rig with 720 armor and six escorts. A compact named armor bar identifies the encounter. Amber lanes telegraph a committed ram; red lanes mark a slow, dodgeable cannon volley. Aim locks 1.6 seconds before an attack, cover blocks shells, and the rig pauses to recover afterward. Below half armor it attacks more often and fires five shells instead of three. Destroy the rig to break the command network and make the escorts retreat. The victory screen lets you return to the garage or choose an upgrade for endless pursuit. Later five-wave cycles grow tougher and culminate in another Warden.

The clock starts at 17:30 and completes 24 game hours in 300 real seconds. Dawn, day, dusk and night change the sky, fog, sun/moon, street lamps, windows, headlights and sea. Pause and upgrade selection freeze the cycle.

## Garage and upgrades

Pick a car in the garage before starting. The menu showcases the selected 3D model with slim armor, speed and fire bars, previous/next arrows, three selection dots and one Play button. Swipe or use Left/Right or A/D to switch cars. Selection is saved under `deadline.car` in localStorage and applies to retries as well. These are separate voxel sculptures, all with the same roof-turret, boost and drift controls.

| Car | Armor | Speed | Specialty |
| --- | --- | --- | --- |
| **COPPERHEAD** | 100 | Standard | Original teal muscle car; balanced handling and turret |
| **WRAITH** | 80 | +18% | Low wedge sports car; +18% fire rate, +15% handling, lighter protection |
| **BASTION** | 140 | −13% | Armored six-wheel pickup; 35% less impact damage, 65% stronger ramming |

Each cleared wave offers **four** upgrades from a rotating pool. Cards show the current and next tier; capped upgrades disappear. Every weapon upgrade is reflected on the turret model: damage upgrades lengthen the barrels, twin shot mounts two visible turret assemblies, and piercing rounds use blue tracers.

| Upgrade | Effect per tier | Cap |
| --- | --- | --- |
| HOT LEAD | +25% bullet damage | 3 |
| OVERDRIVE | +18% fire rate | 3 |
| NEEDLEPOINT | Pierce one additional target; walls still stop rounds | 2 |
| TWIN FANG | Two offset bullets per burst, consuming two rounds | 1 |
| BELT FED | +40 ammo capacity and full restock | 3 |
| IRON HIDE | +25 max armor and full repair | 3 |
| AFTERBURNER | +12% speed and −15% fuel use | 3 |
| RALLY KIT | +15% handling, +25 nitro capacity and +20% recharge | 3 |

When fewer than four permanent upgrades remain, pit services fill the spare slots: repair, fuel, ammunition and nitro. Fully upgraded endless runs can still choose four useful services.

## Screenshots

| Copperline by day | Copperline at night |
| --- | --- |
| ![Daytime city](docs/screenshots/day.jpg) | ![Nighttime city](docs/screenshots/night.jpg) |
| **Harbor and coast** | **Wave 02 — interceptors** |
| ![Animated coastline and fishing piers](docs/screenshots/coast.jpg) | ![Wave 02 with the compact transparent wave label](docs/screenshots/wave-02.jpg) |
| **Neighborhood gardens** | **3D car-select menu** |
| ![Community gardens](docs/screenshots/gardens.jpg) | ![DEADLINE's minimal car selection screen, with the full-scale selected car and compact specifications](docs/screenshots/menu.jpg) |

| Selectable garage | The Warden / marked ram lane |
| --- | --- |
| ![Three distinct getaway cars](docs/screenshots/garage-bastion.png) | ![Warden boss with dedicated armor bar and telegraphed charge](docs/screenshots/warden-charge.png) |
| **Four tiered upgrades** | **Twin turret MK V** |
| ![Four weapon upgrade choices](docs/screenshots/upgrade-four-choices.png) | ![Upgraded twin-barrel turret fighting the boss](docs/screenshots/turret-mk-v.png) |

Fleet detail captures: [interceptor coupe](docs/screenshots/police-interceptor.png), [riot SUV](docs/screenshots/police-riot.png), [armored transport](docs/screenshots/police-transport.png). The existing demo above remains available and was recorded before the garage and Warden update.

## Validation and capture

```sh
bun run build
bun test
bunx playwright install chromium
bun run test:browser
```

Install Chromium once with the command above. Playwright starts a server on port 4173 if one is not already running. Browser checks include driving, combat, touch input, day/night, ocean collision, the Wave 02 transition, fullscreen layouts up to 3440×1440, persisted garage selection, all new police hulls, four upgrade cards at 320px, the boss windup, real twin-barrel damage and boss victory. Minimal menu, HUD and boss-warning layout checks cover 320×731, 420×900, 1920×1080 and 2560×1440, including overflow, control overlap and console errors. `bunfig.toml` keeps Playwright specs out of plain `bun test`. General test captures are ignored under `artifacts/`; selected fleet and garage previews are included in `docs/screenshots/`.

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
