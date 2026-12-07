import { GameAudio } from './game/audio';
import { GameRenderer } from './game/renderer';
import { EMPTY_CONTROLS, Simulation, type Controls, type Phase, type SupplyType } from './game/simulation';
import { PLAYER_CARS } from './game/vehicles';
import { COAST_X, createWorld, landEdgePoint, ROAD_HALF, STREETS, WORLD_LIMIT } from './game/world-data';
import { TouchDrive } from './game/touch-controls';

const icons = {
  route: '<path d="M5 19 10 5h5l4 14M12 8v3m0 3v3"/>',
  play: '<path d="m9 5 11 7-11 7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M9 5v14m6-14v14" stroke-width="3"/>',
  sound: '<path d="M4 9h3l5-4v14l-5-4H4zm11 0a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/>',
  mute: '<path d="M4 9h3l5-4v14l-5-4H4zm12 1 5 5m0-5-5 5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01"/>',
  fullscreen: '<path d="M8 4H4v4m12-4h4v4m0 8v4h-4m-8 0H4v-4"/>',
  shrink: '<path d="M4 8h4V4m12 4h-4V4m0 16v-4h4M4 16h4v4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  shield: '<path d="m12 3 8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6z"/>',
  fuel: '<path d="M4 21V4h10v17M3 21h13M4 7h10m0 7h2v3a2 2 0 0 0 4 0v-6l-3-3m3 3h-2V9"/>',
  ammo: '<path d="M5 19V9l2-4 2 4v10zm10 0V9l2-4 2 4v10zM5 15h4m6 0h4"/>',
  bolt: '<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>',
  crosshair: '<circle cx="12" cy="12" r="6"/><path d="M12 2v6m0 8v6M2 12h6m8 0h6"/>',
  restart: '<path d="M5 10a7.5 7.5 0 1 1 1.5 7M5 4v6h6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  up: '<path d="m5 15 7-7 7 7"/>',
  down: '<path d="m5 9 7 7 7-7"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  drift: '<path d="M3 17h3c6 0 5-10 11-10h4m-4-4 4 4-4 4m-6 6h10"/>',
  repair: '<path d="M9 5h6v4h4v6h-4v4H9v-4H5V9h4z"/>',
  radio: '<path d="M4 20v-5m5 5v-8m6 8V8m5 12V4"/>',
  trophy: '<path d="M8 4h8v7a4 4 0 0 1-8 0zm0 2H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 3v5m-4 0h8"/>',
};
type Icon = keyof typeof icons;

const icon = (name: Icon, className = '') =>
  `<svg class="icon ${className}" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;

const button = (action: string, label: string, glyph: Icon, variant = 'secondary') =>
  `<button type="button" class="button ${variant}" data-action="${action}">${icon(glyph)}<span>${label}</span></button>`;

const iconButton = (action: string, label: string, glyph: Icon, hidden = false) =>
  `<button type="button" class="icon-button" data-action="${action}" title="${label}" aria-label="${label}"${hidden ? ' hidden' : ''}>${icon(glyph)}</button>`;

const touchKey = (control: string, label: string, glyph: Icon) =>
  `<button type="button" class="touch-key" data-control="${control}" aria-label="${label}">${icon(glyph)}<span>${label}</span></button>`;

const meter = (kind: string, label: string, glyph: Icon, initial: string) => `
  <div class="meter" data-kind="${kind}">
    <div class="meter-head">${icon(glyph)}<span>${label}</span><strong class="meter-value" data-meter="${kind}">${initial}</strong></div>
    <div class="meter-track" aria-hidden="true"><span></span></div>
  </div>`;

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <main class="shell" data-phase="menu" data-modal="none">
    <header class="topbar">
      <div class="brand" aria-label="Deadline">
        <span class="brand-icon">${icon('route')}</span>
        <span class="brand-text">DEADLINE</span>
        <span class="brand-sub">COPPERLINE CITY</span>
      </div>
      <div class="top-actions">
        ${iconButton('sound', 'Mute sound', 'sound')}
        ${iconButton('help', 'Controls', 'help')}
        ${iconButton('fullscreen', 'Enter fullscreen', 'fullscreen')}
        ${iconButton('pause', 'Pause run', 'pause', true)}
      </div>
    </header>

    <section class="stage" aria-label="Deadline game" tabindex="-1">
      <div class="scene"></div>
      <div class="view-effects" aria-hidden="true"></div>
      <div class="damage-flash" aria-hidden="true"></div>
      <div class="crosshair" hidden aria-hidden="true">${icon('crosshair')}</div>
      <div class="target-marker" hidden aria-hidden="true"></div>

      <div class="hud" hidden>
        <div class="hud-top">
          <div class="wave-hud">
            <span class="eyebrow">PURSUIT / <span data-wave-name>FIRST RESPONSE</span></span>
            <strong>WAVE <span data-wave>01</span></strong>
            <span class="wave-count" data-wave-count>7 UNITS REMAINING</span>
            <div class="wave-track" aria-hidden="true"><span data-wave-progress></span></div>
          </div>
          <div class="world-clock"><span class="clock-dot"></span><span data-clock>17:30</span><span data-day-phase>DUSK</span></div>
          <div class="dispatch" role="status" hidden></div>
          <div class="score-hud">
            <span class="eyebrow">SCORE</span>
            <strong data-score>000000</strong>
            <span class="combo" data-combo hidden></span>
          </div>
        </div>
        <div class="boss-hud" hidden>
          <div class="boss-heading"><strong>THE WARDEN</strong><span data-boss-health>720 / 720</span></div>
          <div class="boss-track" role="progressbar" aria-label="The Warden armor" aria-valuemin="0" aria-valuemax="720"><span></span></div>
          <span data-boss-state>COMMAND SIEGE RIG / ESCORTS INBOUND</span>
        </div>
        <div class="wave-announcement" role="status" aria-live="polite" hidden>
          <span class="announcement-kicker">COPPERLINE DISPATCH</span>
          <strong data-announcement-wave>WAVE 01</strong>
          <span class="announcement-name" data-announcement-name>FIRST RESPONSE</span>
          <span class="announcement-modifier" data-announcement-modifier></span>
        </div>
        <div class="toast" role="status" hidden></div>
        <div class="driving-hint desktop-only" hidden>
          <span><kbd>WASD</kbd> <kbd>↑ ← ↓ →</kbd> Drive in the direction you press</span>
          <span>Release to slow down <span aria-hidden="true">·</span> Hold <kbd>SPACE</kbd> to fire with auto-aim</span>
        </div>
        <div class="hud-bottom">
          <div class="resources" aria-label="Vehicle status">
            <div class="loadout"><strong data-car-name>COPPERHEAD</strong><span data-turret-tier>TURRET MK I</span><span data-weapon-stats>18 DMG · SINGLE</span></div>
            ${meter('armor', 'ARMOR', 'shield', '100')}
            ${meter('fuel', 'FUEL', 'fuel', '100%')}
            ${meter('ammo', 'AMMO', 'ammo', '84')}
            ${meter('nitro', 'NITRO', 'bolt', '100%')}
          </div>
          <div class="map-panel">
            <div class="map-head"><span class="eyebrow">LOCAL RADAR</span>${icon('radio')}</div>
            <canvas class="minimap" width="144" height="108" aria-label="Nearby police and supplies"></canvas>
          </div>
        </div>
      </div>

      <div class="touch-controls" hidden aria-label="Touch driving controls">
        <div class="touch-left">
          <div class="drive-stick" aria-label="Drag to drive" tabindex="-1"><div class="drive-stick-knob"></div></div>
          <span class="stick-label">MOVE</span>
        </div>
        <div class="touch-right">
          ${touchKey('drift', 'Drift', 'drift')}
          ${touchKey('boost', 'Boost', 'bolt')}
          ${touchKey('fire', 'Fire', 'crosshair')}
        </div>
      </div>

      <div class="menu">
        <div class="menu-kicker eyebrow"><span class="status-dot"></span> COPPERLINE CITY / COASTAL PURSUIT</div>
        <h1 class="menu-title">DEAD<span>LINE</span></h1>
        <p class="menu-tagline">No brakes. No backup.</p>
        <p class="menu-copy">From downtown to the ocean. Outdrive escalating police waves, scavenge supplies, and survive until sunrise.</p>
        <section class="garage" aria-label="Select your getaway car">
          <div class="garage-heading"><span class="eyebrow">YOUR GETAWAY / <span data-garage-class></span></span><span class="garage-saved">SAVED LOCALLY</span></div>
          <div class="garage-cars"></div>
          <p class="garage-description" data-garage-description></p>
        </section>
        <div class="menu-actions">
          ${button('start', 'Start run', 'play', 'primary')}
          ${button('help', 'How to play', 'help', 'secondary')}
        </div>
        <div class="menu-best" hidden>${icon('trophy')}<span>BEST SCORE</span><strong data-best>000000</strong></div>
        <div class="menu-controls desktop-only">
          <span><kbd>WASD</kbd> Move on screen</span><span><kbd>SPACE</kbd> Fire</span><span><kbd>SHIFT</kbd> Boost</span>
        </div>
      </div>
      <div class="stage-label" aria-hidden="true"><span class="status-dot"></span> A CITY THAT NEVER STOPS / DRIVE. FIGHT. SURVIVE.</div>

      <div class="boot" role="status"><span class="status-dot"></span><span>Loading Copperline City…</span></div>
      <div class="dialog-layer" hidden>
        <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" tabindex="-1"></section>
      </div>
    </section>

    <footer class="footer">
      <span><span class="status-dot"></span> <span data-status>GARAGE</span></span>
      <span class="desktop-only footer-controls">WASD / ARROWS TO MOVE <span class="footer-separator">/</span> SPACE TO FIRE <span class="footer-separator">/</span> ESC TO PAUSE</span>
      <span>ENDLESS PURSUIT</span>
    </footer>
  </main>`;

function element<T extends HTMLElement = HTMLElement>(selector: string) { return app.querySelector<T>(selector)!; }

const shell = element('main');
const stage = element('.stage');
const menu = element('.menu');
const hud = element('.hud');
const touch = element('.touch-controls');
const layer = element('.dialog-layer');
const dialog = element('.dialog');
const boot = element('.boot');
const aim = element('.crosshair');
const marker = element('.target-marker');
const dispatch = element('.dispatch');
const toast = element('.toast');
const drivingHint = element('.driving-hint');
const waveAnnouncement = element('.wave-announcement');
const touchDrive = new TouchDrive(element('.drive-stick'));
const flash = element('.damage-flash');
const map = element<HTMLCanvasElement>('.minimap');
const mapContext = map.getContext('2d')!;
const meters = [...app.querySelectorAll<HTMLElement>('.meter')].map(root => ({
  root, value: root.querySelector<HTMLElement>('.meter-value')!, fill: root.querySelector<HTMLElement>('.meter-track > span')!,
}));
const fullscreenButton = element<HTMLButtonElement>('[data-action="fullscreen"]');
const pauseButton = element<HTMLButtonElement>('[data-action="pause"]');
const soundButton = element<HTMLButtonElement>('[data-action="sound"]');
const startButton = element<HTMLButtonElement>('[data-action="start"]');
const world = createWorld();
const sim = new Simulation(world);
sim.selectCar(loadSetting('car') ?? 'hero');
const audio = new GameAudio();
let renderer: GameRenderer;
let ready = false;
let helpOpen = false;
let resumeAfterHelp = false;
let helpTrigger: HTMLElement | null = null;
let currentModal = '';
let currentPhase: Phase | undefined;
let accumulator = 0;
let lastFrame = 0;
let dispatchUntil = 0;
let toastUntil = 0;
let enteringFullscreen = false;
let mapAt = 0;
let lastMarker: SupplyType | undefined;
let runBest = false;
let best = Math.max(0, Number(loadSetting('best')) || 0);
let pushPointer: { x: number; y: number } | null = null;
let mouseFire = false;
let mousePointer: number | null = null;
const pressed = new Set<string>();
const touchPointers = new Map<number, HTMLButtonElement>();
const input: Controls = { ...EMPTY_CONTROLS };
const FRAME_STEP = 1 / 60;
const supplyNames: Record<SupplyType, string> = { fuel: 'Fuel', ammo: 'Ammo', repair: 'Repair' };
const supplyColors: Record<SupplyType, string> = { fuel: '#f5bb61', ammo: '#8cbcff', repair: '#74dbaa' };
const phaseLabels: Record<Phase, string> = { menu: 'GARAGE', playing: 'PURSUIT ACTIVE', paused: 'RUN PAUSED', upgrade: 'WAVE CLEARED', gameover: 'RUN ENDED', victory: 'WARDEN DEFEATED' };
const driveKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyX']);

function loadSetting(key: string) {
  try { return localStorage.getItem(`deadline.${key}`); } catch { return null; }
}

function saveSetting(key: string, value: string) {
  try { localStorage.setItem(`deadline.${key}`, value); } catch { /* The run still works where storage is unavailable. */ }
}

function count(value: number, length = 2) { return String(Math.floor(value)).padStart(length, '0'); }

function setText(node: HTMLElement, value: string) { if (node.textContent !== value) node.textContent = value; }

function updateBest() {
  element('.menu-best').hidden = best === 0;
  setText(element('[data-best]'), count(best, 6));
}

function renderGarage() {
  element('.garage-cars').innerHTML = PLAYER_CARS.map(car => `
    <button type="button" class="garage-car" data-car="${car.id}" aria-pressed="${car.id === sim.selectedCar}" aria-label="Select ${car.name}">
      <img src="${import.meta.env.BASE_URL}assets/garage/${car.id}.png" alt="${car.name} voxel car" width="160" height="150">
      <strong>${car.name}</strong>
      <span class="garage-stats">${[['ARMOR', car.health / 150], ['SPEED', car.speed / 1.3], ['FIRE', car.fireRate / 1.3]].map(([label, value]) => `<span><span>${label}</span><span class="garage-stat-track"><span style="width:${Number(value) * 100}%"></span></span></span>`).join('')}</span>
      <span class="garage-car-state">${car.id === sim.selectedCar ? 'SELECTED' : 'SELECT CAR'}</span>
    </button>`).join('');
  setText(element('[data-garage-class]'), sim.carDefinition.className);
  setText(element('[data-garage-description]'), sim.carDefinition.description);
}

function updateSoundButton() {
  const label = audio.muted ? 'Unmute sound' : 'Mute sound';
  soundButton.innerHTML = icon(audio.muted ? 'mute' : 'sound');
  soundButton.title = label;
  soundButton.setAttribute('aria-label', label);
  soundButton.setAttribute('aria-pressed', String(audio.muted));
}

function clearInput() {
  pressed.clear();
  mouseFire = false;
  scene.classList.remove('is-aiming');
  if (mousePointer !== null && scene.hasPointerCapture(mousePointer)) scene.releasePointerCapture(mousePointer);
  mousePointer = null;
  pushPointer = null;
  aim.hidden = true;
  touchDrive.reset();
  input.drive = { x: 0, z: 0 };
  for (const [id, key] of touchPointers) {
    if (key.hasPointerCapture(id)) key.releasePointerCapture(id);
    delete key.dataset.held;
  }
  touchPointers.clear();
}

function start() {
  if (!ready) return;
  if (document.fullscreenEnabled && !document.fullscreenElement) void enterFullscreen();
  renderer.reset();
  clearInput();
  dispatch.hidden = true;
  toast.hidden = true;
  waveAnnouncement.hidden = true;
  flash.classList.remove('is-hit');
  runBest = false;
  sim.start();
  drivingHint.hidden = false;
  void audio.init().catch(() => {});
  syncScreen();
  stage.focus({ preventScroll: true });
}

function pause() {
  if (sim.phase !== 'playing' && sim.phase !== 'paused') return;
  sim.togglePause();
  syncScreen();
  if (sim.phase === 'playing') {
    stage.focus({ preventScroll: true });
    void audio.init().catch(() => {});
  }
}

function openHelp(trigger: HTMLElement) {
  helpTrigger = trigger;
  resumeAfterHelp = sim.phase === 'playing';
  if (resumeAfterHelp) sim.togglePause();
  helpOpen = true;
  syncScreen();
}

function closeHelp() {
  helpOpen = false;
  if (resumeAfterHelp && sim.phase === 'paused') sim.togglePause();
  syncScreen();
  if (sim.phase === 'playing') stage.focus({ preventScroll: true });
  else if (sim.phase === 'menu') helpTrigger?.focus();
  helpTrigger = null;
}

function garage() {
  renderer.reset();
  clearInput();
  sim.start();
  sim.drainEvents();
  sim.phase = 'menu';
  sim.preview();
  syncScreen();
  startButton.focus({ preventScroll: true });
}

function modalHeader(kicker: string, title: string, close = '') {
  return `<header class="dialog-header">
    <span class="dialog-kicker eyebrow"><span class="status-dot"></span> ${kicker}</span>
    <h2 id="dialog-title">${title}</h2>
    ${close ? iconButton(close, 'Close dialog', 'close') : ''}
  </header>`;
}

function renderDialog(modal: string) {
  if (modal === 'help') {
    dialog.innerHTML = `${modalHeader('DRIVER BRIEFING', 'How to play', 'close-help')}
      <div class="dialog-body">
        <p>Take down every police unit to clear a wave. Drive over supplies to refill your tank, stock up on ammo, and patch your armor.</p>
        <dl class="controls-list desktop-only">
          <div><dt><kbd>WASD</kbd> <kbd>↑ ↓ ← →</kbd></dt><dd>Drive in that direction on screen</dd></div>
          <div><dt>Release the keys</dt><dd>Slow to a stop</dd></div>
          <div><dt><kbd>SPACE</kbd></dt><dd>Fire with automatic aim</dd></div>
          <div><dt><kbd>MOUSE</kbd> <kbd>CLICK</kbd></dt><dd>Aim and fire manually</dd></div>
          <div><dt><kbd>SHIFT</kbd></dt><dd>Hold while driving to boost</dd></div>
          <div><dt><kbd>X</kbd></dt><dd>Hold while turning to drift</dd></div>
          <div><dt><kbd>ESC</kbd></dt><dd>Pause</dd></div>
        </dl>
        <dl class="controls-list touch-only">
          <div><dt>MOVE stick</dt><dd>Drag toward the direction you want to go</dd></div>
          <div><dt>Release the stick</dt><dd>Slow to a stop</dd></div>
          <div><dt>${icon('crosshair')}</dt><dd>Fire with automatic aim</dd></div>
          <div><dt>${icon('bolt')} ${icon('drift')}</dt><dd>Boost and handbrake</dd></div>
        </dl>
      </div>
      <div class="dialog-actions">${button('close-help', 'Got it', 'arrow', 'primary')}</div>`;
  } else if (modal === 'paused') {
    dialog.innerHTML = `${modalHeader('PURSUIT ON HOLD', 'Run paused', 'resume')}
      <div class="dialog-actions">${button('resume', 'Resume run', 'play', 'primary')}${button('help', 'Controls', 'help')}${button('end-run', 'End run', 'left', 'ghost')}</div>`;
  } else if (modal === 'upgrade') {
    dialog.innerHTML = `${modalHeader(`WAVE ${count(sim.wave)} CLEARED`, 'Upgrade your ride')}
      <div class="dialog-body"><p>Pick an upgrade for wave ${count(sim.wave + 1)}.</p></div>
      <div class="upgrade-options">${sim.upgradeChoices.map((upgrade, index) => `
        <button type="button" class="upgrade-card" data-upgrade="${upgrade.id}">
          <span class="upgrade-card-head">${icon(upgrade.icon)}<kbd class="desktop-only">${index + 1}</kbd></span>
          <span class="eyebrow">${upgrade.tag}</span>
          <strong>${upgrade.name}</strong>
          <span class="upgrade-tier">${upgrade.maxTier ? `TIER ${sim.upgradeTiers[upgrade.id] ?? 0}→${(sim.upgradeTiers[upgrade.id] ?? 0) + 1}/${upgrade.maxTier}` : 'PIT SERVICE'}</span>
          <span class="upgrade-detail">${upgrade.detail}</span>
        </button>`).join('')}</div>`;
  } else if (modal === 'gameover' || modal === 'victory') {
    const victory = modal === 'victory';
    dialog.innerHTML = `${modalHeader(victory ? 'COMMAND NETWORK BROKEN / WAVE 05 CLEARED' : runBest ? 'NEW BEST SCORE' : 'PURSUIT ENDED', victory ? 'Warden defeated' : 'End of the road')}
      <div class="dialog-body">
        <p data-end-reason></p>
        <div class="stats-grid">
          <div><span class="eyebrow">SCORE</span><strong>${count(sim.score, 6)}</strong></div>
          <div><span class="eyebrow">WAVE REACHED</span><strong>${count(sim.wave)}</strong></div>
          <div><span class="eyebrow">UNITS DOWN</span><strong>${count(sim.kills)}</strong></div>
        </div>
      </div>
      <div class="dialog-actions">${victory ? button('continue', 'Continue pursuit', 'arrow', 'primary') : button('restart', 'Try again', 'restart', 'primary')}${button('garage', 'Back to garage', 'left')}</div>`;
    setText(element('[data-end-reason]'), victory ? 'The siege rig is down. Its escorts are retreating. Copperline is yours — return to the garage or upgrade for an endless pursuit.' : sim.endReason);
  }
}

function syncScreen() {
  if (currentPhase !== sim.phase) {
    accumulator = 0;
    currentPhase = sim.phase;
    shell.dataset.phase = sim.phase;
    setText(element('[data-status]'), phaseLabels[sim.phase]);
    menu.hidden = sim.phase !== 'menu';
    element('.stage-label').hidden = sim.phase !== 'menu';
    hud.hidden = sim.phase === 'menu';
    touch.hidden = sim.phase !== 'playing';
    pauseButton.hidden = sim.phase !== 'playing';
    if (sim.phase !== 'playing') {
      clearInput();
      marker.hidden = true;
    }
    if ((sim.phase === 'gameover' || sim.phase === 'victory') && sim.score > best) {
      best = sim.score;
      runBest = true;
      saveSetting('best', String(best));
      updateBest();
    }
  }
  const isGameModal = sim.phase === 'paused' || sim.phase === 'upgrade' || sim.phase === 'gameover' || sim.phase === 'victory';
  const modal = helpOpen ? 'help' : isGameModal ? sim.phase : '';
  if (modal === currentModal) return;
  currentModal = modal;
  shell.dataset.modal = modal || 'none';
  layer.hidden = !modal;
  menu.inert = Boolean(modal);
  element('.top-actions').inert = Boolean(modal);
  if (modal) {
    renderDialog(modal);
    dialog.focus({ preventScroll: true });
  }
}

function showDispatch(message: string, now: number) {
  dispatch.textContent = message;
  dispatch.hidden = false;
  dispatchUntil = now + 2600;
}

function showToast(message: string, now: number, kind: SupplyType | 'warning') {
  toast.textContent = message;
  toast.dataset.kind = kind;
  toast.hidden = false;
  toastUntil = now + 1900;
}

function announceWave() {
  dispatch.hidden = true;
  setText(element('[data-announcement-wave]'), `WAVE ${count(sim.wave)}`);
  setText(element('[data-announcement-name]'), sim.waveName);
  setText(element('[data-announcement-modifier]'), sim.waveModifier);
  waveAnnouncement.hidden = false;
  waveAnnouncement.classList.remove('is-entering');
  void waveAnnouncement.offsetWidth;
  waveAnnouncement.classList.add('is-entering');
}

function updateHud(now: number) {
  if (sim.phase === 'menu') return;
  if ((sim.distance > 12 && sim.time > 5) || sim.time > 18) drivingHint.hidden = true;
  setText(element('[data-wave]'), count(sim.wave));
  setText(element('[data-wave-name]'), sim.waveName);
  setText(element('[data-wave-count]'), sim.phase === 'upgrade' ? 'ALL UNITS CLEARED' : `${sim.waveTotal - sim.waveKills} / ${sim.waveTotal} UNITS REMAINING`);
  element('[data-wave-progress]').style.width = `${sim.waveKills / sim.waveTotal * 100}%`;
  const time = renderer.timeOfDay;
  setText(element('[data-clock]'), time.clock);
  setText(element('[data-day-phase]'), time.phase);
  shell.dataset.worldPhase = time.phase.toLowerCase();
  setText(element('[data-score]'), count(sim.score, 6));
  setText(element('[data-car-name]'), sim.carDefinition.name);
  setText(element('[data-turret-tier]'), `TURRET MK ${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][sim.turretTier - 1] ?? sim.turretTier}`);
  setText(element('[data-weapon-stats]'), `${Math.round(sim.damage)} DMG · ${sim.upgradeTiers.twin ? 'TWIN' : 'SINGLE'}${sim.upgradeTiers.pierce ? ` · AP ${sim.upgradeTiers.pierce}` : ''}`);
  const boss = sim.boss;
  element('.boss-hud').hidden = !boss;
  if (boss) {
    setText(element('[data-boss-health]'), `${Math.ceil(boss.health)} / ${boss.maxHealth}`);
    const bossTrack = element('.boss-track');
    bossTrack.setAttribute('aria-valuenow', String(Math.max(0, Math.ceil(boss.health))));
    bossTrack.setAttribute('aria-valuemax', String(boss.maxHealth));
    element('.boss-track > span').style.width = `${boss.health / boss.maxHealth * 100}%`;
    const warning = sim.bossState === 'chargeWarning' || sim.bossState === 'volleyWarning';
    element('.boss-hud').classList.toggle('is-warning', warning);
    setText(element('[data-boss-state]'), sim.bossState === 'chargeWarning' ? 'RAM CHARGE / LEAVE THE AMBER LANE' : sim.bossState === 'volleyWarning' ? 'CANNON VOLLEY / DODGE THE RED LANES' : sim.bossState === 'recovery' ? 'COOLING DOWN / OPEN FIRE' : boss.health <= boss.maxHealth / 2 ? 'PHASE II / OVERDRIVE' : 'COMMAND SIEGE RIG / ESCORTS INBOUND');
  }
  const combo = element('[data-combo]');
  combo.hidden = sim.combo < 2;
  setText(combo, `×${sim.combo} COMBO`);
  const values = [sim.player.health, sim.fuel, sim.ammo, sim.nitro];
  const maximums = [sim.player.maxHealth, 100, sim.maxAmmo, sim.maxNitro];
  meters.forEach(({ root, value, fill }, i) => {
    setText(value, `${Math.ceil(i === 3 ? values[i] / sim.maxNitro * 100 : values[i])}${i === 1 || i === 3 ? '%' : ''}`);
    const ratio = values[i] / maximums[i];
    root.classList.toggle('is-low', i !== 3 && ratio <= 0.24);
    fill.style.width = `${Math.max(0, ratio) * 100}%`;
  });
  if (now >= dispatchUntil) dispatch.hidden = true;
  if (now >= toastUntil) toast.hidden = true;
  if (sim.waveIntroTimer <= 0) waveAnnouncement.hidden = true;
}

function drawRadar() {
  const ctx = mapContext;
  const { width, height } = map;
  const { x, z, heading } = sim.player;
  const scale = 1.25;
  ctx.fillStyle = '#10171a';
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(Math.PI / 4);
  ctx.scale(scale, scale);
  ctx.translate(-x, -z);
  ctx.fillStyle = '#235968';
  ctx.fillRect(COAST_X, -WORLD_LIMIT - 100, 300, WORLD_LIMIT * 2 + 200);
  ctx.fillStyle = '#c3b494';
  ctx.fillRect(COAST_X - 3, -WORLD_LIMIT, 6, WORLD_LIMIT * 2);
  ctx.fillStyle = '#253236';
  for (const street of STREETS) {
    ctx.fillRect(street - ROAD_HALF, -WORLD_LIMIT, ROAD_HALF * 2, WORLD_LIMIT * 2);
    ctx.fillRect(-WORLD_LIMIT, street - ROAD_HALF, WORLD_LIMIT * 2, ROAD_HALF * 2);
  }
  for (const lot of world.edgeLots) {
    if (lot.kind === 'homes') continue;
    const vertical = lot.edge.side === 'west';
    const { x, z } = landEdgePoint(lot.edge,lot.along,28.5);
    ctx.fillStyle = lot.kind === 'square' ? '#737d6a' : '#385f48';
    ctx.fillRect(x-(vertical?22:9),z-(vertical?9:22),vertical?44:18,vertical?18:44);
  }
  ctx.fillStyle = '#192426';
  for (const b of world.buildings) ctx.fillRect(b.x - b.hx, b.z - b.hz, b.hx * 2, b.hz * 2);
  for (const item of sim.pickups) {
    ctx.fillStyle = supplyColors[item.kind];
    ctx.fillRect(item.x - 1.4, item.z - 1.4, 2.8, 2.8);
  }
  for (const car of sim.enemies) {
    ctx.fillStyle = car.kind === 'boss' ? '#ffc66b' : car.kind === 'transport' ? '#c4a4f2' : '#ff847e';
    const size = car.kind === 'boss' ? 6 : car.radius * 2;
    ctx.fillRect(car.x - size / 2, car.z - size / 2, size, size);
  }
  ctx.translate(x, z);
  ctx.rotate(-heading);
  ctx.fillStyle = '#d9fb86';
  ctx.beginPath();
  ctx.moveTo(0, 4.8);
  ctx.lineTo(-3, -3.6);
  ctx.lineTo(0, -2.2);
  ctx.lineTo(3, -3.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function updateTargetMarker() {
  if (sim.phase !== 'playing') { marker.hidden = true; return; }
  const kind = sim.fuel < 28 ? 'fuel' : sim.ammo < 20 ? 'ammo' : sim.player.health < 30 ? 'repair' : null;
  if (!kind) { marker.hidden = true; return; }
  let nearest = Infinity;
  let target = null;
  for (const item of sim.pickups) {
    if (item.kind !== kind) continue;
    const dist = Math.hypot(item.x - sim.player.x, item.z - sim.player.z);
    if (dist < nearest) { target = item; nearest = dist; }
  }
  if (!target) { marker.hidden = true; return; }
  const point = renderer.project(target.x, target.z, 5);
  const w = stage.clientWidth, h = stage.clientHeight;
  const inset = Math.min(170, w * 0.18);
  const margin = Math.min(110, h * 0.24);
  if (lastMarker !== kind) {
    marker.innerHTML = `${icon(kind)}<span>${supplyNames[kind]}</span>${icon('arrow', 'marker-direction')}`;
    marker.dataset.kind = kind;
    lastMarker = kind;
  }
  const x = Math.max(inset, Math.min(w - inset, point.x));
  const y = Math.max(margin, Math.min(h - margin, point.y));
  marker.classList.toggle('is-offscreen', x !== point.x || y !== point.y);
  marker.style.setProperty('--direction', `${Math.atan2(point.y - y, point.x - x)}rad`);
  marker.style.left = `${x}px`;
  marker.style.top = `${y}px`;
  marker.hidden = false;
}

function readControls() {
  const held = (control: string) => [...touchPointers.values()].some(key => key.dataset.control === control);
  const down = (...codes: string[]) => codes.some(code => pressed.has(code));
  const keyboardX = Number(down('KeyD', 'ArrowRight')) - Number(down('KeyA', 'ArrowLeft'));
  const keyboardY = Number(down('KeyS', 'ArrowDown')) - Number(down('KeyW', 'ArrowUp'));
  const keyboardActive = keyboardX !== 0 || keyboardY !== 0;
  const stick = touchDrive.direction;
  input.drive = renderer.driveDirection(keyboardActive ? keyboardX : stick.x, keyboardActive ? keyboardY : stick.y);
  input.drift = down('KeyX') || held('drift');
  input.boost = down('ShiftLeft', 'ShiftRight') || held('boost');
  input.fire = mouseFire || down('Space') || held('fire');
  input.aim = pushPointer && mouseFire ? renderer.aimAt(pushPointer.x, pushPointer.y) : null;
}

function frame(now: number) {
  if (!ready) return;
  const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.08) : FRAME_STEP;
  lastFrame = now;
  if (sim.phase === 'playing') readControls();
  accumulator += dt;
  while (accumulator >= FRAME_STEP) {
    sim.update(FRAME_STEP, input);
    accumulator -= FRAME_STEP;
  }
  for (const event of sim.drainEvents()) {
    renderer.onEvent(event);
    audio.event(event);
    if (event.type === 'wave') announceWave();
    if (event.type === 'waveClear') showDispatch(`WAVE ${count(sim.wave)} CLEARED / CHOOSE YOUR UPGRADE`, now);
    if (event.type === 'pickup' && event.kind) showToast(`${supplyNames[event.kind]} collected`, now, event.kind);
    if (event.type === 'empty') showToast('Out of ammo', now, 'warning');
    if (event.type === 'bossWarning') showDispatch(event.value === 0 ? 'WARDEN / CHARGE LOCKED — MOVE SIDEWAYS' : 'WARDEN / VOLLEY LOCKED — FIND COVER', now);
    if (event.type === 'bossDefeated') showDispatch('THE WARDEN IS DOWN / ESCORTS RETREATING', now);
    if (event.type === 'collision' || event.type === 'gameover') {
      flash.classList.remove('is-hit');
      void flash.offsetWidth;
      flash.classList.add('is-hit');
    }
  }
  syncScreen();
  updateHud(now);
  if (!hud.hidden && now >= mapAt) { drawRadar(); mapAt = now + 76; }
  audio.update(sim);
  renderer.render(sim, dt);
  updateTargetMarker();
  requestAnimationFrame(frame);
}

function setAim(event: PointerEvent) {
  if (sim.phase !== 'playing' || event.pointerType === 'touch') return;
  pushPointer = { x: event.clientX, y: event.clientY };
  const rect = stage.getBoundingClientRect();
  aim.style.left = `${event.clientX - rect.left}px`;
  aim.style.top = `${event.clientY - rect.top}px`;
  aim.hidden = !mouseFire;
  scene.classList.toggle('is-aiming', mouseFire);
}

const scene = element('.scene');
scene.addEventListener('pointermove', setAim);
scene.addEventListener('pointerdown', event => {
  if (sim.phase !== 'playing' || event.button !== 0 || event.pointerType === 'touch') return;
  event.preventDefault();
  mouseFire = true;
  mousePointer = event.pointerId;
  scene.setPointerCapture(event.pointerId);
  setAim(event);
});
scene.addEventListener('pointerleave', () => { if (!mouseFire) { pushPointer = null; aim.hidden = true; } });
window.addEventListener('pointerup', event => {
  if (event.pointerId !== mousePointer) return;
  mouseFire = false;
  if (scene.hasPointerCapture(event.pointerId)) scene.releasePointerCapture(event.pointerId);
  mousePointer = null;
  pushPointer = null;
  aim.hidden = true;
  scene.classList.remove('is-aiming');
});
scene.addEventListener('lostpointercapture', () => {
  mouseFire = false;
  mousePointer = null;
  pushPointer = null;
  aim.hidden = true;
  scene.classList.remove('is-aiming');
});

touch.addEventListener('pointerdown', event => {
  const key = (event.target as Element).closest<HTMLButtonElement>('[data-control]');
  if (!key || sim.phase !== 'playing') return;
  event.preventDefault();
  key.setPointerCapture(event.pointerId);
  key.dataset.held = 'true';
  touchPointers.set(event.pointerId, key);
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
  touch.addEventListener(name, event => {
    const key = touchPointers.get(event.pointerId);
    touchPointers.delete(event.pointerId);
    if (key && ![...touchPointers.values()].includes(key)) delete key.dataset.held;
  });
}

function chooseUpgrade(id: string) {
  sim.chooseUpgrade(id);
  syncScreen();
  if (sim.phase === 'playing') stage.focus({ preventScroll: true });
}

window.addEventListener('keydown', event => {
  if (event.code === 'Tab' && currentModal) {
    const buttons = [...dialog.querySelectorAll('button')];
    const first = buttons[0], last = buttons.at(-1);
    if (document.activeElement === dialog || (!event.shiftKey && document.activeElement === last) || (event.shiftKey && document.activeElement === first)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
    return;
  }
  if (event.code === 'Escape' || event.code === 'KeyP') {
    if (event.repeat) return;
    if (helpOpen) closeHelp();
    else pause();
    return;
  }
  if (!helpOpen && sim.phase === 'upgrade' && /^Digit[1-4]$/.test(event.code)) {
    chooseUpgrade(sim.upgradeChoices[Number(event.code.at(-1)) - 1].id);
    return;
  }
  if (sim.phase === 'playing' && driveKeys.has(event.code) && !event.metaKey && !event.altKey && !event.ctrlKey) {
    if (event.code === 'Space' && document.activeElement instanceof HTMLButtonElement) return;
    event.preventDefault();
    pressed.add(event.code);
  }
});
window.addEventListener('keyup', event => pressed.delete(event.code));

function onBackground() {
  if (enteringFullscreen && !document.hidden) return;
  clearInput();
  if (sim.phase === 'playing') pause();
}
window.addEventListener('blur', onBackground);
document.addEventListener('visibilitychange', () => { if (document.hidden) onBackground(); });

async function enterFullscreen() {
  enteringFullscreen = true;
  try { await shell.requestFullscreen(); }
  catch { /* The viewport layout also works when native fullscreen is unavailable. */ }
  finally {
    if (sim.phase === 'playing') stage.focus({ preventScroll: true });
    window.setTimeout(() => { enteringFullscreen = false; }, 200);
  }
}

app.addEventListener('click', event => {
  const target = (event.target as Element).closest<HTMLButtonElement>('button');
  if (!target) return;
  if (target.dataset.upgrade) { chooseUpgrade(target.dataset.upgrade); return; }
  if (target.dataset.car && sim.phase === 'menu') {
    sim.selectCar(target.dataset.car);
    saveSetting('car', sim.selectedCar);
    renderGarage();
    element<HTMLButtonElement>(`[data-car="${sim.selectedCar}"]`).focus({ preventScroll: true });
    return;
  }
  switch (target.dataset.action) {
    case 'start':
    case 'restart': start(); break;
    case 'pause':
    case 'resume': pause(); break;
    case 'end-run': sim.end('You ended the pursuit.'); syncScreen(); break;
    case 'garage': garage(); break;
    case 'continue': if (sim.phase === 'victory') { sim.phase = 'upgrade'; syncScreen(); } break;
    case 'help': openHelp(target); break;
    case 'close-help': closeHelp(); break;
    case 'reload': window.location.reload(); break;
    case 'sound':
      audio.setMuted(!audio.muted);
      saveSetting('muted', String(audio.muted));
      updateSoundButton();
      if (sim.phase === 'playing') stage.focus({ preventScroll: true });
      if (!audio.muted) void audio.init().catch(() => {});
      break;
    case 'fullscreen': {
      const action = document.fullscreenElement ? document.exitFullscreen() : enterFullscreen();
      void action.catch(() => {});
      if (sim.phase === 'playing') stage.focus({ preventScroll: true });
      break;
    }
  }
});

if (!document.fullscreenEnabled) fullscreenButton.hidden = true;
document.addEventListener('fullscreenchange', () => {
  const fullscreen = Boolean(document.fullscreenElement);
  const label = fullscreen ? 'Exit fullscreen' : 'Enter fullscreen';
  fullscreenButton.innerHTML = icon(fullscreen ? 'shrink' : 'fullscreen');
  fullscreenButton.title = label;
  fullscreenButton.setAttribute('aria-label', label);
  if (!fullscreen && sim.phase === 'playing') pause();
});
audio.setMuted(loadSetting('muted') === 'true');
updateSoundButton();
updateBest();
renderGarage();
syncScreen();

function showLoadError(message: string) {
  ready = false;
  startButton.disabled = true;
  boot.innerHTML = `<span></span>${button('reload', 'Reload game', 'restart')}`;
  setText(boot.firstElementChild as HTMLElement, message);
  boot.hidden = false;
}

async function bootGame() {
  startButton.disabled = true;
  try {
    renderer = new GameRenderer(scene, world);
    await renderer.load();
    renderer.render(sim, FRAME_STEP);
    renderer.renderer.domElement.addEventListener('webglcontextlost', () => {
      onBackground();
      showLoadError('The graphics connection was lost. Reload to play again.');
    });
    ready = true;
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('debug')) {
      Object.assign(window, { __deadline: { sim, renderer, world } });
    }
    startButton.disabled = false;
    boot.hidden = true;
    shell.classList.add('is-ready');
    requestAnimationFrame(frame);
  } catch (error) {
    console.error(error);
    showLoadError('Copperline City could not load. Check that WebGL 2 is available and try again.');
  }
}

void bootGame();
