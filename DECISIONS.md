# DEADLINE / game and art decisions

Deliverable: game — Vite + TypeScript + Three.js, a complete local browser game.
Anchor: none

FRAME: responsive orthographic view, one art pixel = two CSS pixels on desktop and one on small screens. The 24×44 voxel hero reads at about 60–85 CSS px. Nearest filtering, no anti-aliasing.
OPENING VIEW: a staged intersection in Copperline City, the teal muscle car, two distant police cruisers, crosswalks, a garage, diner and supply beacons. The title sits over a full-viewport city view; the camera follows the player during a run.
INPUT: the user's car-survival idea; finite fuel/ammo, police waves, city obstacles and supplies are required. Creative direction is a late-night industrial city with warm windows, mint paint, amber fuel and blue ammunition.
PLANES: asphalt at ground; 0.2-unit curbs and road furniture; vehicles at 0–2.6 units; buildings at 5–16 units, softened when blocking the player. Darkest values belong to asphalt and vehicle rubber; highlights belong to lamps, pickup markers and the player paint.
SHAPES: long low muscle car, squared police sedan, armored police van, low diner, stepped apartments, brick workshops, rooftop water tanks, street lights, potted trees, shipping containers, crates, gas station and parking lots. Building density leaves navigable roads and parking courts.
FORMS: sculpted voxel vehicle hulls and independently rotating roof turret, exported with the supplied sprite-stacking VoxelVolume toolkit. City forms are layered rectilinear meshes with real surface normals. Warm key light, cool fill, long shadows.
MATERIALS: asphalt (large quiet patches and seams), concrete (curbs and slabs), brick (horizontal courses), painted steel (vehicle bodies), dark glass (connected blue clusters), emissive windows and signs. No photographic textures.
LIGHT: a moving directional sun/moon and sky fill shift smoothly through dawn, day, dusk and night in 300 seconds. Lamps, voxel window emission, headlights, sirens, fog, sea colors and wet reflections follow daylight. Bright accents are small. Real directional shadows ground the stacked art.
MOTION: 60 Hz fixed physics, damped steering, drifting rear tires, pursuit steering and street graph pathfinding, muzzle flashes, planted skid marks, ejected sparks, smoke and supply bobbing. Moving surf crests, bobbing boats/buoys and a rotating lighthouse beacon animate the east coast. Seeded world generation.
PALETTE: blue-black #171e2b, slate #354457, muted brick #76525b, warm concrete #8e8b87, dusty purple #666075, petrol #427b7b; hero teal #55c7b5, interface acid #c6f564, fuel amber #f5bb61, ammo blue #8cbcff, repair mint #74dbaa.
FORMAT: browser game with built production output. No account or backend. High scores and settings in localStorage. Native Web Audio effects; all game art generated locally. Supplied skill repositories remain source references.
QA: real keyboard driving, firing and mouse aim; obstacle and vehicle collisions; pickups and resource depletion; wave transitions and upgrades; pause/resume/retry; desktop and touch layouts; no browser exceptions; production build.

## Shared interface controls

- Button: 44 px height, icon + label, primary/secondary/ghost variants; common focus, hover and active states.
- Icon button: 40 px square; same shape and states for sound, help, theme, pause and fullscreen.
- Resource meter: icon + label + numeric amount + segmented track. Fuel, armor and ammunition share one source.
- Modal: backdrop, eyebrow, heading, content and action row; focus returns to the trigger on close.
- The HUD keeps a neutral dark palette over every world phase; the clock identifies the current time and phase.

## Engine integration

The sprite-stacking repository's `articulate.py` sculpts vehicles and props and exports genuine horizontal slice strips. `scripts/build-assets.py` also derives exposed voxel faces from the same volumes for Three.js, so the game uses one depth-buffered renderer with directional lighting and correct turret occlusion. Pixelcore's seeded RNG is vendored in `src/game/rng.ts` with its MIT notice; its art guidance informs the pixel grid, quiet materials and fixed simulation. All runtime art is included in `public/assets/`, so a clean clone builds and plays without any skill repositories. Only optional art regeneration needs the separate sprite-stacking toolkit.

## Build and publishing

- The application scaffold follows the official Vite `vanilla` template, generated with `bun create vite ... --template vanilla`. `index.html` loads `src/main.js`, which imports the existing styles and typed game in `src/game.ts`. The template changes only the application entry; gameplay, interface and assets are preserved. Vite 8 and TypeScript 7 provide the build; Bun 1.4.4 and `bun.lock` define the package workflow. `start` and `dev` both run Vite, `build` type-checks and bundles, and `preview` serves the production output.
- `vercel.json` selects the Vite framework, installs with Bun's frozen lockfile, builds with `bun run build` and serves `dist/`. Deployment requires no backend, environment variables or skill repositories.
- The public repository includes game source, generated runtime art, reproducible art/capture scripts, tests, selected screenshots and the social demo. Skill checkouts, Python environments, dependency folders, raw captures, build output and handoffs are ignored.
- The 16:9 demo is a continuous keyboard replay at 1920×1080 and 30 fps, including varied street turns, braking, combat, a natural upgrade choice and the waterfront. Capture never changes simulation state or replaces controls, and the normal day/night cycle continues. The export contains no audio, added text bars or background; only the finished MP4, GIF and poster are included.

## Coastal world expansion

- The driveable world limit grows from ±116 to ±156 (34% more width); 36 districts replace the original 16, with an outer boulevard at ±144. The existing central neighborhoods and controls remain intact.
- The west, north and south boulevards end at enclosed neighborhood courts. Continuous 5.2-unit brick walls, stone piers and locked iron gates close the street mouths; the boulevard itself stays clear for pursuit and turning back. Small clusters of homes alternate with gardens, vegetable plots, fountain squares and tree groves. Land and paved foundations continue beneath the scenery.
- The east edge is a promenade and stone seawall at X=156, followed by wet sand, layered water, two piers, fishing boats, buoys and a lighthouse on a breakwater. The collision shoreline matches the visible seawall, including at the piers.
- Ten new building sculptures: row house, corner shop, laundromat, noodle bar, pharmacy, arcade, bakery, harbor warehouse, lighthouse and pier shed. Seven new prop sculptures: fishing boat, buoy, umbrella, hydrant, newspaper box, bollard and fishing net. All are generated locally with the supplied voxel toolkit.
- World colors remain muted during the day; night adds warm windows and lamps against cool asphalt. The cycle begins at 17:30, continues through the menu and runs, and freezes during pause and upgrade selection. A fixed `?time=HH:MM` override supports inspection; decimal precision must preserve the requested clock minute.

## Wave pacing and immersive layout

- Wave 01 has seven units, four active slots and 1.5-second reinforcement intervals. Two cruisers are visible from the start and two coupes close the wave. Wave 02 has nine units with coupes and riot SUVs; Wave 03 adds heavy transports and retains armored vans. Wave 05 is the Warden encounter. Later five-wave cycles increase counts and active limits.
- Each wave has a 2.4-second announcement with its name and modifier. The HUD shows remaining/total units and clear progress; upgrade selection shows the completed wave and resumes the next announcement. A paused announcement retains its remaining simulation time.
- The stage and canvas fill the viewport with no 1920px cap, header row or footer row. Start requests native fullscreen from the click/tap; a denied request leaves the same full-viewport layout. Exiting fullscreen pauses the run.
- Desktop places wave/score in the upper corners, a clock and floating controls at top center, resources at lower left and radar at lower right. Mobile moves the toolbar below the scores, keeps the clock beside it, and lifts resources/radar above the touch controls.
- Validation covers controls, all day phases and the 300-second wrap, exact clock overrides, wave transitions, heavy response, coastline collisions, clear-land spawns, and browser layouts at 1366×768, 1920×1080, 2560×1440, 3440×1440 and 320×568.

## Residential dead ends

- Three local voxel sculptures — brick tenement, mansard brownstone and green walkup — use clean brick facades, framed windows, front stoops and varied rooftop equipment. Exterior fire escapes and roof ladders were removed following visual feedback. Residential scenery is reduced from 98 homes to 36, in small clusters around 21 gated street ends.
- Of the 48 boundary plots, 31 become open spaces: eight flower gardens, nine community allotments, seven fountain squares and seven tree groves. The remaining plots hold small pairs of houses, with two corner homes. Garden paths and low rails define the plots, and the local radar shows their green footprints.
- Flower gardens use raised beds, benches and open timber pergolas. Allotments have leafy crops, trellises, a toolshed and water storage. Squares combine fountains, seating and umbrella tables; groves have grass, mature trees and stepping-stone paths. These spaces replace both rows of buildings so the greenery can be seen from the street.
- Each street mouth has paired gate leaves, braces, lock plates, stone lintels, striped road-end markers and a mounted NO THROUGH ROAD sign. Visible masonry and gates match continuous collision obstacles; they stop the car before the numeric world clamp.
- The beach and sea remain on the east edge. Regression checks drive against and back away from all three land boundaries, verify boulevard clearance, and capture each edge in day and night.

## Fleet, garage and weapon progression

- Keep the existing Vite vanilla entry, Bun workflow, Three.js renderer, city art, coastal collisions, day/night and fullscreen composition. `vehicles.ts` shares definitions between simulation, garage and renderer. Player `kind` remains `hero` for backwards compatibility; `model` selects the actual hull. Invalid localStorage car ids fall back to the original Copperhead.
- SHAPES: Copperhead retains its long muscle silhouette; Wraith is a low wedge with a narrow swept cabin, front splitter and rear wing; Bastion is a tall six-wheel pickup with an open armored bed. The police coupe shares the wedge body plan but adds police bodywork and lights. Riot is a four-wheel, tall enclosed SUV; Transport is a six-wheel long carrier with side armor and aerial. The Warden is a wider 40×68×40-voxel siege rig with six wheels, striped ram, cooling fins and elevated cannon. These are sculptures in the existing voxel pipeline, not scaled/recolored copies of the original car.
- FORMS / MATERIALS / LIGHT: body panels, exposed tires, wheel hubs, recessed glass, stepped armor and roof equipment provide real lit faces. Materials stay in the existing muted paint/steel/glass ramps; small headlamps and red/blue lights are emissive. The same directional, hemisphere and local lights shade the new hulls. Garage thumbnails come from those exact volumes.
- MOTION: coupes predict and flank, SUVs aim farther ahead to block, transports screen the boss at range and ram up close. Sizes, impact damage, speed, armor and rewards are explicit per model. Bastion takes 35% less impact/shell damage and rams 65% harder; Wraith trades 20 armor for speed, handling and fire rate.
- BOSS: Wave 05 starts with the 720-armor Warden and a six-unit support roster. Charges and volleys alternate, preceded by a locked 1.6-second ground telegraph and HUD text. Charges last 0.85 seconds, stop against obstacles and recover; cannon shells travel at 24 units/second, deal 10 base damage and stop at walls. Below half health, the pursuit interval drops from 4 to 2.3 seconds and volleys widen from three to five shells. Defeating the Warden triggers an actual victory state, retreats its escorts, awards points, clears projectiles and permits an endless continuation.
- UPGRADES: eight capped upgrades cover damage, fire rate, penetration, twin barrels, ammo capacity, armor, speed/fuel efficiency and handling/nitro. Four deterministic rotating choices appear per clear, excluding capped items. Consumable pit services keep late endless choices useful. Pierce checks targets in swept-hit order before the nearest wall, remembers hit ids and cannot damage the same car twice. Twin shot consumes two rounds, falling back to one when only one round remains.
- UI: reuse the stage palette, condensed names, monospace readouts and button states. Garage cards share preview → identity → stat meters → selected state; selection persists across reload/retry. Desktop upgrade cards use four columns, phone cards a compact 2×2 grid with keyboard 1–4. The HUD shows player identity, turret MK and weapon effects; boss armor and warnings use a separate centered panel. At 320px every car and every upgrade remains reachable without horizontal overflow.
