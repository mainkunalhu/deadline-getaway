import { makeRng } from './rng';
import { POLICE_VEHICLES, playerCar, type PlayerCarId, type PoliceKind, type VehicleKind, type VehicleModel } from './vehicles';
import { WORLD_LIMIT, COAST_X, STREETS, hasDrivingLine, hasLineOfSight, pointBlocked, segmentBox, findStreetPath, type WorldData } from './world-data';

export type Phase = 'menu' | 'playing' | 'paused' | 'upgrade' | 'gameover' | 'victory';
export type SupplyType = 'fuel' | 'ammo' | 'repair';
export interface Controls {
  throttle: number;
  steer: number;
  drift: boolean;
  boost: boolean;
  fire: boolean;
  aim: { x: number; z: number } | null;
  drive?: { x: number; z: number } | null;
}
export interface Car {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  health: number;
  maxHealth: number;
  kind: VehicleKind;
  model: VehicleModel;
  role: 'pursuit' | 'interceptor' | 'heavy' | 'blocker' | 'escort' | 'boss';
  radius: number;
  hitTimer: number;
  path: { x: number; z: number }[];
  pathTimer: number;
  stuckTimer: number;
}
export interface Pickup { id: number; x: number; z: number; kind: SupplyType; age: number }
export interface Bullet { id: number; x: number; z: number; px: number; pz: number; vx: number; vz: number; life: number; damage: number; enemy?: boolean; pierce?: number; hitIds?: number[] }
export interface GameEvent {
  type: 'shot' | 'hit' | 'explode' | 'pickup' | 'wave' | 'waveClear' | 'collision' | 'skid' | 'empty' | 'gameover' | 'bossWarning' | 'bossDefeated';
  x: number;
  z: number;
  angle?: number;
  kind?: SupplyType;
  value?: number;
}
export const EMPTY_CONTROLS: Controls = { throttle: 0, steer: 0, drift: false, boost: false, fire: false, aim: null };
const STARTING_AMMO = 84;
export const WAVE_DEFINITIONS = [
  { name: 'FIRST RESPONSE', modifier: 'Cruisers · coupes join the response', total: 7, active: 4, interval: 1.5 },
  { name: 'INTERCEPTORS', modifier: 'Fast coupes · riot SUV roadblocks', total: 9, active: 5, interval: 1.4 },
  { name: 'ARMORED RESPONSE', modifier: 'Transports · armored van support', total: 11, active: 7, interval: 1.2 },
  { name: 'HOT PURSUIT', modifier: 'Relentless spawns · faster units', total: 13, active: 8, interval: 1.0 },
  { name: 'THE WARDEN', modifier: 'Command siege rig · dodge the marked charge', total: 7, active: 5, interval: 1.4 },
] as const;
export const UPGRADES = [
  { id: 'gun', name: 'HOT LEAD', tag: 'FIREPOWER', detail: '+25% damage per tier', icon: 'crosshair', maxTier: 3 },
  { id: 'rapid', name: 'OVERDRIVE', tag: 'FIRE RATE', detail: '+18% fire rate per tier', icon: 'bolt', maxTier: 3 },
  { id: 'pierce', name: 'NEEDLEPOINT', tag: 'PENETRATION', detail: '+1 target pierced per round', icon: 'arrow', maxTier: 2 },
  { id: 'twin', name: 'TWIN FANG', tag: 'DUAL BARRELS', detail: 'Two barrels · two rounds per burst', icon: 'ammo', maxTier: 1 },
  { id: 'ammo', name: 'BELT FED', tag: 'AMMUNITION', detail: '+40 capacity · full ammo refill', icon: 'ammo', maxTier: 3 },
  { id: 'armor', name: 'IRON HIDE', tag: 'SURVIVABILITY', detail: '+25 max armor · full repair', icon: 'shield', maxTier: 3 },
  { id: 'engine', name: 'AFTERBURNER', tag: 'PERFORMANCE', detail: '+12% speed · −15% fuel use', icon: 'bolt', maxTier: 3 },
  { id: 'handling', name: 'RALLY KIT', tag: 'HANDLING / NITRO', detail: '+15% turn · +25 nitro · +20% recharge', icon: 'drift', maxTier: 3 },
] as const;
export const SERVICE_UPGRADES = [
  { id: 'repair', name: 'BODY SHOP', tag: 'PIT SERVICE', detail: 'Restore all armor', icon: 'repair', maxTier: 0 },
  { id: 'refuel', name: 'FULL TANK', tag: 'PIT SERVICE', detail: 'Refill fuel for the next wave', icon: 'fuel', maxTier: 0 },
  { id: 'restock', name: 'REARM', tag: 'PIT SERVICE', detail: 'Refill all ammunition', icon: 'ammo', maxTier: 0 },
  { id: 'recharge', name: 'NITRO FLUSH', tag: 'PIT SERVICE', detail: 'Refill nitro and +250 score', icon: 'bolt', maxTier: 0 },
] as const;

export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
export const angleDifference = (to: number, from: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function segmentCircle(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, r: number): number | null {
  const dx = bx - ax, dz = bz - az, ox = ax - cx, oz = az - cz;
  const a = dx * dx + dz * dz;
  const c = ox * ox + oz * oz - r * r;
  if (c <= 0) return 0;
  if (a < 1e-10) return null;
  const b = 2 * (ox * dx + oz * dz);
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;
  const t = (-b - Math.sqrt(discriminant)) / (2 * a);
  return t >= 0 && t <= 1 ? t : null;
}

function createCar(id: number, kind: Car['kind'], x: number, z: number, heading: number, health: number): Car {
  return { id, kind, model: kind, radius: kind === 'hero' ? 1.65 : POLICE_VEHICLES[kind].radius, role: kind === 'hero' ? 'pursuit' : POLICE_VEHICLES[kind].role, x, z, vx: 0, vz: 0, heading, health, maxHealth: health, hitTimer: 0, path: [], pathTimer: 0, stuckTimer: 0 };
}

export class Simulation {
  selectedCar: PlayerCarId = 'hero';
  phase: Phase = 'menu';
  player = createCar(0, 'hero', 0, 0, -Math.PI * 0.65, 100);
  enemies: Car[] = [];
  pickups: Pickup[] = [];
  bullets: Bullet[] = [];
  events: GameEvent[] = [];
  wave = 1;
  waveTotal = WAVE_DEFINITIONS[0].total as number;
  waveSpawned = 0;
  waveKills = 0;
  waveIntroTimer = 0;
  kills = 0;
  score = 0;
  time = 0;
  fuel = 100;
  ammo = STARTING_AMMO;
  maxAmmo = 132;
  nitro = 100;
  gunAngle = this.player.heading;
  gunCooldown = 0;
  spawnTimer = 2.5;
  supplyTimer = 8;
  nextId = 1;
  damage = 18;
  upgradeTiers: Record<string, number> = {};
  handlingMultiplier = 1;
  maxNitro = 100;
  bossState: 'pursuit' | 'chargeWarning' | 'charge' | 'volleyWarning' | 'recovery' = 'pursuit';
  bossTimer = 4;
  bossAttack = 0;
  bossAngle = 0;
  bossDefeated = false;
  speedMultiplier = 1;
  economy = 1;
  fuelEmptyTimer = 0;
  endReason = '';
  boosting = false;
  drifting = false;
  autoFire = false;
  combo = 0;
  comboTimer = 0;
  distance = 0;
  private rng = makeRng(23019);
  private noticeTimer = 0;

  constructor(public world: WorldData) { this.preview(); }

  get waveDefinition() { return WAVE_DEFINITIONS[(this.wave - 1) % WAVE_DEFINITIONS.length]; }
  get carDefinition() { return playerCar(this.selectedCar); }
  get boss() { return this.enemies.find(e => e.kind === 'boss' && e.health > 0); }
  get fireInterval() { return 0.17 / (this.carDefinition.fireRate * 1.18 ** (this.upgradeTiers.rapid ?? 0)); }
  get turretTier() { return 1 + ['gun', 'rapid', 'pierce', 'twin'].reduce((n, id) => n + (this.upgradeTiers[id] ?? 0), 0); }
  get upgradeChoices() {
    const offset = ((this.wave - 1) * 3) % UPGRADES.length;
    const ordered = [...UPGRADES.slice(offset), ...UPGRADES.slice(0, offset)];
    const eligible = ordered.filter(u => (this.upgradeTiers[u.id] ?? 0) < u.maxTier);
    return [...eligible, ...SERVICE_UPGRADES].slice(0, 4);
  }
  get waveName() { return this.waveDefinition.name; }
  get waveModifier() { return this.waveDefinition.modifier; }
  get maxActiveEnemies() { return Math.min(14, this.waveDefinition.active + Math.max(0, this.wave - 5)); }
  get spawnInterval() { return Math.max(0.6, this.waveDefinition.interval - Math.max(0, this.wave - 5) * 0.04); }

  preview() {
    this.player = createCar(0, 'hero', 0, 0, -Math.PI * 0.65, this.carDefinition.health);
    this.player.model = this.selectedCar;
    this.enemies = [createCar(this.nextId++, 'police', -17, 1, -1.35, 54), createCar(this.nextId++, 'police', 1, -21, -0.1, 54)];
    this.pickups = [
      { id: this.nextId++, kind: 'fuel', x: -1, z: 16, age: 0 },
      { id: this.nextId++, kind: 'ammo', x: 19, z: 0, age: 1 },
      { id: this.nextId++, kind: 'repair', x: -25, z: -3, age: 2 },
    ];
  }

  selectCar(id: string) {
    if (this.phase !== 'menu') return;
    this.selectedCar = playerCar(id).id;
    this.preview();
  }

  start() {
    this.rng = makeRng(23019);
    this.nextId = 1;
    this.player = createCar(0, 'hero', 0, 0, -Math.PI * 0.65, this.carDefinition.health);
    this.player.model = this.selectedCar;
    this.enemies = [];
    this.pickups = [];
    this.bullets = [];
    this.events = [];
    this.wave = 1; this.waveTotal = WAVE_DEFINITIONS[0].total; this.waveKills = 0; this.waveSpawned = 0;
    this.waveIntroTimer = 1.35;
    this.kills = 0; this.score = 0; this.time = 0; this.distance = 0;
    this.fuel = 100; this.ammo = STARTING_AMMO; this.nitro = 100;
    this.damage = 18; this.speedMultiplier = this.carDefinition.speed; this.economy = 1;
    this.handlingMultiplier = this.carDefinition.handling; this.maxNitro = 100; this.maxAmmo = 132;
    this.upgradeTiers = {};
    this.bossDefeated = false; this.bossState = 'pursuit'; this.bossTimer = 4; this.bossAttack = 0;
    this.gunCooldown = 0; this.gunAngle = this.player.heading;
    this.spawnTimer = 1.5; this.supplyTimer = 8; this.fuelEmptyTimer = 0;
    this.endReason = ''; this.boosting = false; this.drifting = false;
    this.combo = 0; this.comboTimer = 0;
    this.noticeTimer = 0;
    this.phase = 'playing';
    this.pickups.push(
      { id: this.nextId++, kind: 'fuel', x: -2, z: -26, age: 0 },
      { id: this.nextId++, kind: 'ammo', x: -28, z: -2, age: 0 },
      { id: this.nextId++, kind: 'repair', x: 25, z: 2, age: 0 },
      { id: this.nextId++, kind: 'ammo', x: 2, z: 29, age: 0 },
      { id: this.nextId++, kind: 'fuel', x: 45, z: -52, age: 0 },
      { id: this.nextId++, kind: 'ammo', x: -52, z: 32, age: 0 },
    );
    this.emit('wave', 0, 0, { value: 1 });
    // Two visible responders, followed by five reinforcements. No opening ambush.
    this.spawnEnemy(); this.spawnEnemy();
    Object.assign(this.enemies[0], { x: -23, z: 0, heading: Math.PI / 2 });
    Object.assign(this.enemies[1], { x: 0, z: -26, heading: 0 });
  }

  togglePause() {
    if (this.phase === 'playing') this.phase = 'paused';
    else if (this.phase === 'paused') this.phase = 'playing';
  }

  chooseUpgrade(id: string) {
    if (this.phase !== 'upgrade') return;
    const upgrade = [...UPGRADES, ...SERVICE_UPGRADES].find(u => u.id === id);
    if (!upgrade || (upgrade.maxTier && (this.upgradeTiers[id] ?? 0) >= upgrade.maxTier)) return;
    if (upgrade.maxTier) this.upgradeTiers[id] = (this.upgradeTiers[id] ?? 0) + 1;
    if (id === 'gun') this.damage *= 1.25;
    else if (id === 'rapid' || id === 'pierce' || id === 'twin') { /* Applied by the weapon pipeline. */ }
    else if (id === 'ammo') { this.maxAmmo += 40; this.ammo = this.maxAmmo; }
    else if (id === 'armor') { this.player.maxHealth += 25; this.player.health = this.player.maxHealth; }
    else if (id === 'engine') { this.speedMultiplier *= 1.12; this.economy *= 0.85; }
    else if (id === 'handling') { this.handlingMultiplier *= 1.15; this.maxNitro += 25; this.nitro = this.maxNitro; }
    else if (id === 'repair') this.player.health = this.player.maxHealth;
    else if (id === 'refuel') this.fuel = 100;
    else if (id === 'restock') this.ammo = this.maxAmmo;
    else if (id === 'recharge') { this.nitro = this.maxNitro; this.score += 250; }
    this.wave++;
    this.waveTotal = this.waveDefinition.total + Math.floor((this.wave - 1) / 5) * 3;
    this.waveKills = 0; this.waveSpawned = 0;
    this.waveIntroTimer = 1.35;
    this.spawnTimer = 1.9;
    this.bossDefeated = false; this.bossState = 'pursuit'; this.bossTimer = 4; this.bossAttack = 0;
    this.phase = 'playing';
    if (this.wave % 5 === 0) this.spawnEnemy();
    this.emit('wave', this.player.x, this.player.z, { value: this.wave });
  }

  emit(type: GameEvent['type'], x: number, z: number, extra: Partial<GameEvent> = {}) { this.events.push({ type, x, z, ...extra }); }
  drainEvents() { const result = this.events; this.events = []; return result; }

  update(dt: number, input: Controls) {
    if (this.phase !== 'playing') return;
    this.time += dt;
    this.waveIntroTimer = Math.max(0, this.waveIntroTimer - dt);
    this.noticeTimer -= dt;
    this.gunCooldown -= dt;
    this.comboTimer = Math.max(0, this.comboTimer - dt);
    if (!this.comboTimer) this.combo = 0;
    this.player.hitTimer = Math.max(0, this.player.hitTimer - dt);
    this.updatePlayer(dt, input);
    this.updateEnemies(dt);
    if (this.player.health <= 0) {
      this.end('Your ride took its last hit.');
      return;
    }
    this.updateGun(dt, input);
    this.updateBullets(dt);
    if (this.player.health <= 0) {
      this.end('The Warden cannon found its mark.');
      return;
    }
    this.updatePickups(dt);
    this.fuelEmptyTimer = this.fuel <= 0 ? this.fuelEmptyTimer + dt : 0;
    if (this.fuelEmptyTimer > 12) {
      this.end('An empty tank. The end of the road.');
      return;
    }
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.waveSpawned < this.waveTotal && this.enemies.length < this.maxActiveEnemies) {
      this.spawnEnemy();
      this.spawnTimer = this.spawnInterval;
    }
    if (this.waveKills >= this.waveTotal && this.enemies.length === 0) {
      this.phase = this.wave === 5 && this.bossDefeated ? 'victory' : 'upgrade';
      this.bullets = [];
      this.fuel = Math.min(100, this.fuel + 12);
      this.ammo = Math.min(this.maxAmmo, this.ammo + 20);
      this.player.health = Math.min(this.player.maxHealth, this.player.health + 12);
      this.score += this.wave * 500;
      this.waveIntroTimer = 0;
      this.emit('waveClear', this.player.x, this.player.z, { value: this.wave });
    }
  }

  private updatePlayer(dt: number, input: Controls) {
    const p = this.player;
    if (input.drive !== undefined) this.updateDirectionalDrive(dt, input);
    else this.updateSteeringDrive(dt, input);
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    this.distance += Math.hypot(p.vx, p.vz) * dt;
    const impact = this.resolveWorld(p, p.radius);
    if (impact > 9 && p.hitTimer <= 0) {
      p.health -= Math.min(14, (impact - 6) * 0.65) * this.carDefinition.resistance;
      p.hitTimer = 0.65;
      this.emit('collision', p.x, p.z, { value: impact });
    }
    const speed = Math.hypot(p.vx, p.vz);
    this.fuel = Math.max(0, this.fuel - (0.22 + speed * 0.03 + (this.boosting ? 1.4 : 0)) * this.economy * dt);
    this.nitro = clamp(this.nitro + (this.boosting ? -32 : 12 * 1.2 ** (this.upgradeTiers.handling ?? 0)) * dt, 0, this.maxNitro);
  }

  private updateDirectionalDrive(dt: number, input: Controls) {
    const p = this.player;
    const drive = input.drive ?? { x: 0, z: 0 };
    const magnitude = Math.hypot(drive.x, drive.z);
    const strength = Number.isFinite(magnitude) ? Math.min(1, magnitude) : 0;
    const moving = strength > 0.001;
    const speed = Math.hypot(p.vx, p.vz);
    this.drifting = input.drift && speed > 5;
    this.boosting = input.boost && moving && this.nitro > 2 && this.fuel > 0;
    let turn = 0;
    if (moving) {
      turn = angleDifference(Math.atan2(drive.x, drive.z), p.heading);
      // Turn from rest and tighten a turn as the car slows down.
      const turnRate = ((this.drifting ? 6.5 : 7.5) - Math.min(1, speed / 24) * 2) * this.handlingMultiplier;
      p.heading += clamp(turn, -turnRate * dt, turnRate * dt);
    }
    const forwardX = Math.sin(p.heading), forwardZ = Math.cos(p.heading);
    let forward = p.vx * forwardX + p.vz * forwardZ;
    let side = p.vx * forwardZ - p.vz * forwardX;
    const maxSpeed = (this.boosting ? 36 : 24) * this.speedMultiplier;
    // Brake into a sharp turn before accelerating along the new heading.
    const alignment = Math.max(0, Math.cos(turn));
    const targetSpeed = moving && this.fuel > 0 ? maxSpeed * strength * alignment : 0;
    const acceleration = targetSpeed > forward ? (this.boosting ? 46 : 34) : (this.drifting ? 28 : 58);
    forward += clamp(targetSpeed - forward, -acceleration * dt, acceleration * dt);
    side *= Math.exp(-(this.drifting ? 3 : 14) * dt);
    if (!moving && Math.abs(forward) < 0.02 && Math.abs(side) < 0.02) {
      forward = 0;
      side = 0;
    }
    p.vx = forwardX * forward + forwardZ * side;
    p.vz = forwardZ * forward - forwardX * side;
  }

  private updateSteeringDrive(dt: number, input: Controls) {
    const p = this.player;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const forward = p.vx * fx + p.vz * fz;
    let side = p.vx * fz - p.vz * fx;
    this.boosting = input.boost && input.throttle > 0 && this.nitro > 2 && this.fuel > 0;
    this.drifting = input.drift && Math.abs(forward) > 7;
    const maxSpeed = (this.boosting ? 40 : 27) * this.speedMultiplier;
    const acceleration = this.fuel > 0 ? input.throttle * (this.boosting ? 38 : 23) : 0;
    let nextForward = forward + acceleration * dt;
    const drag = input.throttle === 0 ? 1.6 : 0.45;
    nextForward *= Math.exp(-drag * dt);
    nextForward = clamp(nextForward, -11 * this.speedMultiplier, maxSpeed);
    side *= Math.exp(-(this.drifting ? 1.25 : 9) * dt);
    const steerStrength = (this.drifting ? 2.7 : 1.95) * Math.min(1, Math.abs(nextForward) / 7) * this.handlingMultiplier;
    p.heading += input.steer * steerStrength * dt * (nextForward >= 0 ? 1 : -1);
    p.vx = Math.sin(p.heading) * nextForward + Math.cos(p.heading) * side;
    p.vz = Math.cos(p.heading) * nextForward - Math.sin(p.heading) * side;
  }

  resolveWorld(car: Car, radius: number) {
    let impact = 0;
    for (const box of this.world.obstacles) {
      const cx = clamp(car.x, box.x - box.hx, box.x + box.hx);
      const cz = clamp(car.z, box.z - box.hz, box.z + box.hz);
      let dx = car.x - cx, dz = car.z - cz;
      let distance = Math.hypot(dx, dz);
      if (distance >= radius) continue;
      if (distance < 1e-6) {
        const distances = [car.x - (box.x - box.hx), box.x + box.hx - car.x, car.z - (box.z - box.hz), box.z + box.hz - car.z];
        const side = distances.indexOf(Math.min(...distances));
        dx = side === 0 ? -1 : side === 1 ? 1 : 0;
        dz = side === 2 ? -1 : side === 3 ? 1 : 0;
        distance = -distances[side];
      } else { dx /= distance; dz /= distance; }
      car.x += dx * (radius - distance + 0.01);
      car.z += dz * (radius - distance + 0.01);
      const velocity = car.vx * dx + car.vz * dz;
      if (velocity < 0) {
        impact = Math.max(impact, -velocity);
        car.vx -= velocity * dx * 1.25;
        car.vz -= velocity * dz * 1.25;
      }
    }
    const bound = WORLD_LIMIT - radius;
    const coastBound = COAST_X - radius;
    if (car.x < -bound || car.x > coastBound) { impact = Math.max(impact, Math.abs(car.vx)); car.x = clamp(car.x, -bound, coastBound); car.vx *= -0.3; }
    if (Math.abs(car.z) > bound) { impact = Math.max(impact, Math.abs(car.vz)); car.z = clamp(car.z, -bound, bound); car.vz *= -0.3; }
    return impact;
  }

  private updateEnemies(dt: number) {
    const p = this.player;
    for (const e of [...this.enemies]) {
      if (e.health <= 0) continue;
      e.hitTimer = Math.max(0, e.hitTimer - dt);
      e.pathTimer -= dt;
      // Interceptors aim ahead of a moving car and approach from alternating flanks.
      // Fall back to the player's actual position if the intercept point crosses a block.
      let pursuitTarget = { x: p.x, z: p.z };
      const stats = POLICE_VEHICLES[e.kind as PoliceKind];
      if (e.role === 'blocker') {
        const prediction = { x: p.x + p.vx * 1.2, z: p.z + p.vz * 1.2 };
        if (hasDrivingLine(p, prediction, this.world.obstacles)) pursuitTarget = prediction;
      }
      if (e.role === 'escort' && this.boss) {
        // Transports screen the command rig rather than chasing the player's tail.
        const boss = this.boss;
        const side = e.id % 2 ? 1 : -1;
        const screen = { x: boss.x + Math.cos(boss.heading) * side * 7, z: boss.z - Math.sin(boss.heading) * side * 7 };
        if (Math.hypot(e.x - p.x, e.z - p.z) > 15 && !pointBlocked(screen.x, screen.z, this.world.obstacles, e.radius)) pursuitTarget = screen;
      }
      if (e.role === 'interceptor' && Math.hypot(p.vx, p.vz) > 3) {
        const speed = Math.hypot(p.vx, p.vz);
        const flank = e.id % 2 === 0 ? 2.8 : -2.8;
        const prediction = {
          x: clamp(p.x + p.vx * 0.72 + p.vz / speed * flank, -WORLD_LIMIT + 4, COAST_X - 4),
          z: clamp(p.z + p.vz * 0.72 - p.vx / speed * flank, -WORLD_LIMIT + 4, WORLD_LIMIT - 4),
        };
        if (hasDrivingLine(p, prediction, this.world.obstacles)) pursuitTarget = prediction;
      }
      const direct = hasDrivingLine(e, pursuitTarget, this.world.obstacles);
      if (e.pathTimer <= 0) {
        e.path = direct ? [] : findStreetPath(e, p, this.world.obstacles);
        e.pathTimer = (e.role === 'interceptor' ? 0.45 : 0.65) + (e.id % 4) * 0.1;
      }
      while (e.path.length > 1 && Math.hypot(e.path[0].x - e.x, e.path[0].z - e.z) < 5 &&
        hasDrivingLine(e, e.path[1], this.world.obstacles)) e.path.shift();
      const target = direct ? pursuitTarget : e.path[0] || p;
      let dx = target.x - e.x, dz = target.z - e.z;
      // Separation keeps the wave from collapsing into one immovable pile.
      for (const other of this.enemies) {
        if (other === e) continue;
        const d = Math.hypot(e.x - other.x, e.z - other.z);
        if (d < 5 && d > 0.01) { dx += (e.x - other.x) / d * (5-d) * 2; dz += (e.z - other.z) / d * (5-d) * 2; }
      }
      const desired = Math.atan2(dx, dz);
      const turn = angleDifference(desired, e.heading);
      const turnRate = e.role === 'interceptor' ? 2.9 : e.role === 'boss' ? 1.15 : e.role === 'escort' ? 1.6 : 2.4;
      e.heading += clamp(turn, -turnRate * dt, turnRate * dt);
      const targetSpeed = stats.speed + Math.min(5, this.wave * 0.65);
      const waypointSpeed = direct || e.path.length < 2 ? targetSpeed : Math.min(targetSpeed, 4 + Math.hypot(dx, dz) * 2);
      let speed = waypointSpeed * Math.max(0.2, 1 - Math.abs(turn) / 3.3);
      if (e.role === 'boss') {
        this.updateBoss(e, dt, direct);
        if (this.bossState === 'charge') { e.heading = this.bossAngle; speed = 34; }
        else if (this.bossState !== 'pursuit') speed = 0;
      }
      const smoothing = 1 - Math.exp(-(e.role === 'boss' ? 10 : e.role === 'interceptor' ? 4 : 3) * dt);
      e.vx += (Math.sin(e.heading) * speed - e.vx) * smoothing;
      e.vz += (Math.cos(e.heading) * speed - e.vz) * smoothing;
      e.x += e.vx * dt;
      e.z += e.vz * dt;
      const impact = this.resolveWorld(e, e.radius);
      if (impact > 7 && e.role === 'boss' && this.bossState === 'charge') { this.bossState = 'recovery'; this.bossTimer = 1.8; }
      if (impact > 7) e.pathTimer = 0;
      if (Math.hypot(e.vx, e.vz) < 2) e.stuckTimer += dt;
      else e.stuckTimer = 0;
      if (e.stuckTimer > 1.5 && (e.role !== 'boss' || this.bossState === 'pursuit')) {
        e.heading += Math.PI * 0.65;
        e.vx = Math.sin(e.heading) * 9;
        e.vz = Math.cos(e.heading) * 9;
        e.pathTimer = 0; e.stuckTimer = 0;
      }
      const distance = Math.hypot(e.x - p.x, e.z - p.z);
      const contact = p.radius + e.radius;
      if (distance < contact) {
        const nx = (e.x - p.x) / Math.max(distance, 0.01), nz = (e.z - p.z) / Math.max(distance, 0.01);
        const penetration = (contact + 0.05 - distance) * 0.5;
        e.x += nx * penetration; e.z += nz * penetration;
        p.x -= nx * penetration; p.z -= nz * penetration;
        const relative = Math.hypot(e.vx - p.vx, e.vz - p.vz);
        e.vx += nx * 8; e.vz += nz * 8;
        p.vx -= nx * 5; p.vz -= nz * 5;
        if (p.hitTimer <= 0) {
          p.health -= (stats.impact + Math.min(4, (this.wave - 1) * 0.75) + Math.min(5, relative * 0.14)) * this.carDefinition.resistance;
          p.hitTimer = this.wave === 1 ? 0.95 : 0.85;
          e.health -= (10 + relative * 0.3) * this.carDefinition.ram;
          this.emit('collision', p.x, p.z, { value: relative });
          if (e.health <= 0) this.destroyEnemy(e);
        }
      }
    }
    for (let i = 0; i < this.enemies.length; i++) {
      for (let j = i + 1; j < this.enemies.length; j++) {
        const a = this.enemies[i], b = this.enemies[j];
        const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz);
        const contact = a.radius + b.radius;
        if (d > 0.01 && d < contact) {
          const shift = (contact - d) * 0.5;
          a.x += dx/d * shift; a.z += dz/d * shift;
          b.x -= dx/d * shift; b.z -= dz/d * shift;
        }
      }
    }
    this.enemies = this.enemies.filter(e => e.health > 0);
    this.resolveWorld(p, p.radius);
  }

  private updateBoss(boss: Car, dt: number, direct: boolean) {
    this.bossTimer -= dt;
    if (this.bossTimer > 0) return;
    const enraged = boss.health <= boss.maxHealth / 2;
    if (this.bossState === 'pursuit') {
      if (!direct || Math.hypot(boss.x - this.player.x, boss.z - this.player.z) > 46) { this.bossTimer = 0.5; return; }
      this.bossAngle = Math.atan2(this.player.x - boss.x, this.player.z - boss.z);
      boss.heading = this.bossAngle;
      // Lock the aim before the attack. A side-step or cover always avoids it.
      this.bossState = this.bossAttack++ % 2 === 0 ? 'chargeWarning' : 'volleyWarning';
      this.bossTimer = 1.6;
      this.emit('bossWarning', boss.x, boss.z, { value: this.bossState === 'chargeWarning' ? 0 : 1 });
    } else if (this.bossState === 'chargeWarning') {
      this.bossState = 'charge'; this.bossTimer = 0.85;
    } else if (this.bossState === 'volleyWarning') {
      for (const spread of (enraged ? [-0.3, -0.15, 0, 0.15, 0.3] : [-0.2, 0, 0.2])) {
        const angle = this.bossAngle + spread;
        const x = boss.x + Math.sin(angle) * 4, z = boss.z + Math.cos(angle) * 4;
        // Never create shells on the far side of a wall near the cannon.
        if (this.world.obstacles.some(o => segmentBox(boss.x, boss.z, x, z, o) !== null)) continue;
        this.bullets.push({ id: this.nextId++, x, z, px: x, pz: z, vx: Math.sin(angle) * 24, vz: Math.cos(angle) * 24, life: 2.2, damage: 10, enemy: true });
      }
      this.bossState = 'recovery'; this.bossTimer = 1.8;
    } else if (this.bossState === 'charge') {
      this.bossState = 'recovery'; this.bossTimer = 1.8;
    } else {
      this.bossState = 'pursuit'; this.bossTimer = enraged ? 2.3 : 4;
    }
  }

  private updateGun(dt: number, input: Controls) {
    const p = this.player;
    let aimAngle = p.heading;
    let target: Car | null = null;
    let nearest = 46;
    for (const e of this.enemies) {
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < nearest && hasLineOfSight(p.x, p.z, e.x, e.z, this.world.obstacles)) { target = e; nearest = d; }
    }
    if (input.aim && !this.autoFire) aimAngle = Math.atan2(input.aim.x - p.x, input.aim.z - p.z);
    else if (target) {
      const lead = nearest / 105;
      aimAngle = Math.atan2(target.x + target.vx * lead - p.x, target.z + target.vz * lead - p.z);
    }
    this.gunAngle += angleDifference(aimAngle, this.gunAngle) * Math.min(1, dt * 18);
    if ((input.fire || (this.autoFire && target)) && this.gunCooldown <= 0) {
      if (this.ammo <= 0) {
        if (this.noticeTimer <= 0) { this.emit('empty', p.x, p.z); this.noticeTimer = 2.5; }
        return;
      }
      const barrels = this.upgradeTiers.twin ? Math.min(2, this.ammo) : 1;
      this.gunCooldown = this.fireInterval;
      for (let barrel = 0; barrel < barrels; barrel++) {
        const side = barrels === 2 ? (barrel === 0 ? -0.5 : 0.5) : 0;
        const angle = this.gunAngle + this.rng.signed() * 0.012 + side * 0.018;
        const fx = Math.sin(angle), fz = Math.cos(angle);
        const x = p.x + fx * 2.25 + Math.cos(angle) * side, z = p.z + fz * 2.25 - Math.sin(angle) * side;
        const blocked = this.world.obstacles.some(o => segmentBox(p.x, p.z, x, z, o) !== null);
        this.ammo--;
        if (!blocked) this.bullets.push({ id: this.nextId++, x, z, px: x, pz: z, vx: fx * 105 + p.vx * 0.25, vz: fz * 105 + p.vz * 0.25, life: 0.7, damage: this.damage, pierce: this.upgradeTiers.pierce ?? 0, hitIds: [] });
        this.emit('shot', x, z, { angle });
      }
    }
  }

  private updateBullets(dt: number) {
    for (const b of this.bullets) {
      b.px = b.x; b.pz = b.z;
      b.x += b.vx * dt; b.z += b.vz * dt;
      b.life -= dt;
      let wallAt = 1.01;
      for (const o of this.world.obstacles) {
        const t = segmentBox(b.px, b.pz, b.x, b.z, o);
        if (t !== null && t < wallAt) wallAt = t;
      }
      const targets = b.enemy ? [this.player] : this.enemies;
      const hits = targets.filter(e => e.health > 0 && !b.hitIds?.includes(e.id)).map(e => ({ e, t: segmentCircle(b.px, b.pz, b.x, b.z, e.x, e.z, e.radius + 0.15) }))
        .filter((hit): hit is { e: Car; t: number } => hit.t !== null && hit.t < wallAt).sort((a, c) => a.t - c.t);
      for (const { e, t } of hits) {
        if (e.health <= 0) continue;
        const x = b.px + (b.x - b.px) * t, z = b.pz + (b.z - b.pz) * t;
        this.emit('hit', x, z);
        if (!b.enemy || e.hitTimer <= 0) {
          e.health -= b.damage * (b.enemy ? this.carDefinition.resistance : 1);
          e.hitTimer = b.enemy ? 0.45 : 0.12;
          if (e.health <= 0 && !b.enemy) this.destroyEnemy(e);
          if (this.bossDefeated) return;
        }
        (b.hitIds ??= []).push(e.id);
        if ((b.pierce ?? 0) <= 0 || b.enemy) { b.life = 0; break; }
        b.pierce = (b.pierce ?? 0) - 1;
      }
      if (wallAt <= 1) b.life = 0;
    }
    this.bullets = this.bullets.filter(b => b.life > 0);
    this.enemies = this.enemies.filter(e => e.health > 0);
  }

  destroyEnemy(e: Car) {
    if (e.health === -999) return;
    e.health = -999;
    this.kills++; this.waveKills++;
    this.combo = this.comboTimer > 0 ? Math.min(5, this.combo + 1) : 1;
    this.comboTimer = 5;
    const points = POLICE_VEHICLES[e.kind as PoliceKind].points * this.combo;
    this.score += points;
    this.emit('explode', e.x, e.z, { value: points, angle: e.heading });
    if (e.kind === 'boss') {
      this.bossDefeated = true;
      this.emit('bossDefeated', e.x, e.z);
      // The command network breaks: surviving escorts retreat; no cleanup chase.
      for (const escort of this.enemies) escort.health = -999;
      this.enemies = [];
      this.waveSpawned = this.waveTotal; this.waveKills = this.waveTotal;
      this.bullets = [];
    }
    const kind: SupplyType = this.fuel < 40 ? 'fuel' : this.ammo < 35 ? 'ammo' : this.rng.pick(['fuel', 'ammo', 'ammo', 'repair']);
    if (this.pickups.length < 20) this.pickups.push({ id: this.nextId++, x: e.x, z: e.z, kind, age: 0 });
  }

  spawnEnemy() {
    let kind: PoliceKind = 'police';
    const index = this.waveSpawned;
    if (this.wave % 5 === 0) kind = (['boss', 'transport', 'riot', 'interceptor', 'van', 'riot', 'interceptor'] as const)[Math.min(index, 6)];
    else if (this.wave >= 3) kind = (['riot', 'interceptor', 'transport', 'police', 'van'] as const)[index % 5];
    else if (this.wave >= 2) kind = (['interceptor', 'police', 'riot'] as const)[index % 3];
    else if (index >= 5) kind = 'interceptor';
    const stats = POLICE_VEHICLES[kind];
    const p = this.player;
    const edge = WORLD_LIMIT - 8;
    const coast = COAST_X - 8;
    const options: { x: number; z: number; d: number }[] = [];
    for (const street of STREETS) {
      for (const direction of [-1, 1]) {
        options.push({ x: street, z: direction * edge, d: Math.hypot(street - p.x, direction * edge - p.z) });
        const x = direction < 0 ? -edge : coast;
        options.push({ x, z: street, d: Math.hypot(x - p.x, street - p.z) });
      }
    }
    // Spawn on a clear nearby street, outside the close camera area.
    for (let i = 0; i < 24; i++) {
      const angle = this.rng.range(-Math.PI, Math.PI);
      const distance = this.rng.range(35, this.wave === 1 ? 45 : 54);
      const x = p.x + Math.sin(angle) * distance, z = p.z + Math.cos(angle) * distance;
      if (x > -edge && x < coast && Math.abs(z) < edge && !pointBlocked(x, z, this.world.obstacles, 4)) {
        options.push({ x, z, d: distance });
      }
    }
    const valid = options.filter(o => o.x > -WORLD_LIMIT + 4 && o.x < COAST_X - 4 && Math.abs(o.z) < WORLD_LIMIT - 4 &&
      o.d > 30 && !pointBlocked(o.x, o.z, this.world.obstacles, Math.max(3, stats.radius + 0.5)) &&
      !this.enemies.some(e => Math.hypot(e.x-o.x,e.z-o.z) < 6)).sort((a,b) => a.d - b.d);
    const pos = valid.length ? valid[this.rng.int(0, Math.min(3, valid.length-1))] : { x: 0, z: -edge };
    const health = stats.health + (kind === 'boss' ? Math.floor((this.wave - 1) / 5) * 120 : (this.wave - 1) * 6);
    const enemy = createCar(this.nextId++, kind, pos.x, pos.z, Math.atan2(p.x-pos.x,p.z-pos.z), health);
    this.enemies.push(enemy);
    this.waveSpawned++;
  }

  private updatePickups(dt: number) {
    this.supplyTimer -= dt;
    for (const item of this.pickups) {
      item.age += dt;
      if (Math.hypot(item.x - this.player.x, item.z - this.player.z) > 3.2) continue;
      if (item.kind === 'fuel') {
        if (this.fuel >= 100) continue;
        this.fuel = Math.min(100, this.fuel + 32);
      } else if (item.kind === 'ammo') {
        if (this.ammo >= this.maxAmmo) continue;
        this.ammo = Math.min(this.maxAmmo, this.ammo + 40);
      } else {
        if (this.player.health >= this.player.maxHealth) continue;
        this.player.health = Math.min(this.player.maxHealth, this.player.health + 30);
      }
      this.emit('pickup', item.x, item.z, { kind: item.kind });
      item.age = -999;
    }
    this.pickups = this.pickups.filter(p => p.age >= 0);
    if (this.supplyTimer <= 0 && this.pickups.length < 16) {
      const kind: SupplyType = this.fuel < 35 ? 'fuel' : this.ammo < 35 ? 'ammo' : this.rng.pick(['fuel', 'ammo', 'repair']);
      for (let i = 0; i < 40; i++) {
        const angle = this.rng.range(-Math.PI, Math.PI), distance = this.rng.range(13, 36);
        const x = this.player.x + Math.sin(angle)*distance, z = this.player.z + Math.cos(angle)*distance;
        if (x > -WORLD_LIMIT + 8 && x < COAST_X - 8 && Math.abs(z) < WORLD_LIMIT - 8 && !pointBlocked(x,z,this.world.obstacles,3)) {
          this.pickups.push({ id: this.nextId++, x, z, kind, age: 0 });
          break;
        }
      }
      this.supplyTimer = this.wave === 1 ? 7 : 8.5;
    }
  }

  end(reason: string) {
    if (this.phase === 'gameover') return;
    this.player.health = Math.max(0, this.player.health);
    this.phase = 'gameover';
    this.endReason = reason;
    this.emit('gameover', this.player.x, this.player.z);
  }
}
