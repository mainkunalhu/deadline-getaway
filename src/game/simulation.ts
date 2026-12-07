import { makeRng } from './rng';
import { WORLD_LIMIT, COAST_X, STREETS, hasDrivingLine, hasLineOfSight, pointBlocked, segmentBox, findStreetPath, type WorldData } from './world-data';

export type Phase = 'menu' | 'playing' | 'paused' | 'upgrade' | 'gameover';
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
  kind: 'hero' | 'police' | 'van';
  role: 'pursuit' | 'interceptor' | 'heavy';
  hitTimer: number;
  path: { x: number; z: number }[];
  pathTimer: number;
  stuckTimer: number;
}
export interface Pickup { id: number; x: number; z: number; kind: SupplyType; age: number }
export interface Bullet { id: number; x: number; z: number; px: number; pz: number; vx: number; vz: number; life: number; damage: number }
export interface GameEvent {
  type: 'shot' | 'hit' | 'explode' | 'pickup' | 'wave' | 'waveClear' | 'collision' | 'skid' | 'empty' | 'gameover';
  x: number;
  z: number;
  angle?: number;
  kind?: SupplyType;
  value?: number;
}
export const EMPTY_CONTROLS: Controls = { throttle: 0, steer: 0, drift: false, boost: false, fire: false, aim: null };
const STARTING_AMMO = 84;
export const WAVE_DEFINITIONS = [
  { name: 'FIRST RESPONSE', modifier: '3 cruisers · clear the streets', total: 3, active: 3, interval: 1.8 },
  { name: 'INTERCEPTORS', modifier: 'Fast pursuit · predictive flanking', total: 7, active: 5, interval: 1.4 },
  { name: 'ARMORED RESPONSE', modifier: 'Armored vans · harder impacts', total: 10, active: 7, interval: 1.2 },
  { name: 'HOT PURSUIT', modifier: 'Relentless spawns · faster units', total: 13, active: 8, interval: 1.0 },
  { name: 'HEAVY RESPONSE', modifier: 'Elite command van · armored convoy', total: 16, active: 10, interval: 0.8 },
] as const;
export const UPGRADES = [
  { id: 'gun', name: 'HOT LEAD', tag: 'FIREPOWER', description: '25% more damage. Make every round count.', detail: '+25% gun damage', icon: 'crosshair' },
  { id: 'armor', name: 'IRON HIDE', tag: 'SURVIVABILITY', description: 'A tougher shell for a rougher night.', detail: '+25 max armor · full repair', icon: 'shield' },
  { id: 'engine', name: 'AFTERBURNER', tag: 'PERFORMANCE', description: 'More speed. Less fuel. Leave them behind.', detail: '+12% speed · −15% fuel use', icon: 'bolt' },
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
  return { id, kind, role: kind === 'van' ? 'heavy' : 'pursuit', x, z, vx: 0, vz: 0, heading, health, maxHealth: health, hitTimer: 0, path: [], pathTimer: 0, stuckTimer: 0 };
}

export class Simulation {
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

  get waveDefinition() { return WAVE_DEFINITIONS[Math.min(this.wave - 1, WAVE_DEFINITIONS.length - 1)]; }
  get waveName() { return this.waveDefinition.name; }
  get waveModifier() { return this.waveDefinition.modifier; }
  get maxActiveEnemies() { return Math.min(14, this.waveDefinition.active + Math.max(0, this.wave - 5)); }
  get spawnInterval() { return Math.max(0.6, this.waveDefinition.interval - Math.max(0, this.wave - 5) * 0.04); }

  preview() {
    this.enemies = [createCar(this.nextId++, 'police', -17, 1, -1.35, 54), createCar(this.nextId++, 'police', 1, -21, -0.1, 54)];
    this.pickups = [
      { id: this.nextId++, kind: 'fuel', x: -1, z: 16, age: 0 },
      { id: this.nextId++, kind: 'ammo', x: 19, z: 0, age: 1 },
      { id: this.nextId++, kind: 'repair', x: -25, z: -3, age: 2 },
    ];
  }

  start() {
    this.rng = makeRng(23019);
    this.nextId = 1;
    this.player = createCar(0, 'hero', 0, 0, -Math.PI * 0.65, 100);
    this.enemies = [];
    this.pickups = [];
    this.bullets = [];
    this.events = [];
    this.wave = 1; this.waveTotal = WAVE_DEFINITIONS[0].total; this.waveKills = 0; this.waveSpawned = 0;
    this.waveIntroTimer = 2.4;
    this.kills = 0; this.score = 0; this.time = 0; this.distance = 0;
    this.fuel = 100; this.ammo = STARTING_AMMO; this.nitro = 100;
    this.damage = 18; this.speedMultiplier = 1; this.economy = 1;
    this.gunCooldown = 0; this.gunAngle = this.player.heading;
    this.spawnTimer = 1.9; this.supplyTimer = 8; this.fuelEmptyTimer = 0;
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
  }

  togglePause() {
    if (this.phase === 'playing') this.phase = 'paused';
    else if (this.phase === 'paused') this.phase = 'playing';
  }

  chooseUpgrade(id: string) {
    if (this.phase !== 'upgrade') return;
    if (id === 'gun') this.damage *= 1.25;
    else if (id === 'armor') { this.player.maxHealth += 25; this.player.health = this.player.maxHealth; }
    else if (id === 'engine') { this.speedMultiplier *= 1.12; this.economy *= 0.85; }
    else return;
    this.wave++;
    this.waveTotal = this.waveDefinition.total + Math.max(0, this.wave - 5) * 3;
    this.waveKills = 0; this.waveSpawned = 0;
    this.waveIntroTimer = 2.4;
    this.spawnTimer = 1.9;
    this.phase = 'playing';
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
      this.phase = 'upgrade';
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
    const impact = this.resolveWorld(p, 1.65);
    if (impact > 9 && p.hitTimer <= 0) {
      p.health -= Math.min(14, (impact - 6) * 0.65);
      p.hitTimer = 0.65;
      this.emit('collision', p.x, p.z, { value: impact });
    }
    const speed = Math.hypot(p.vx, p.vz);
    this.fuel = Math.max(0, this.fuel - (0.22 + speed * 0.03 + (this.boosting ? 1.4 : 0)) * this.economy * dt);
    this.nitro = clamp(this.nitro + (this.boosting ? -32 : 12) * dt, 0, 100);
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
      const turnRate = (this.drifting ? 6.5 : 7.5) - Math.min(1, speed / 24) * 2;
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
    const steerStrength = (this.drifting ? 2.7 : 1.95) * Math.min(1, Math.abs(nextForward) / 7);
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
    for (const e of this.enemies) {
      e.hitTimer = Math.max(0, e.hitTimer - dt);
      e.pathTimer -= dt;
      // Interceptors aim ahead of a moving car and approach from alternating flanks.
      // Fall back to the player's actual position if the intercept point crosses a block.
      let pursuitTarget = { x: p.x, z: p.z };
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
      const turnRate = e.role === 'interceptor' ? 2.9 : 2.4;
      e.heading += clamp(turn, -turnRate * dt, turnRate * dt);
      const targetSpeed = (e.kind === 'van' ? 17 : e.role === 'interceptor' ? 21.5 : 18) + Math.min(7, this.wave * 0.85);
      const waypointSpeed = direct || e.path.length < 2 ? targetSpeed : Math.min(targetSpeed, 4 + Math.hypot(dx, dz) * 2);
      const speed = waypointSpeed * Math.max(0.2, 1 - Math.abs(turn) / 3.3);
      const smoothing = 1 - Math.exp(-(e.role === 'interceptor' ? 4 : 3) * dt);
      e.vx += (Math.sin(e.heading) * speed - e.vx) * smoothing;
      e.vz += (Math.cos(e.heading) * speed - e.vz) * smoothing;
      e.x += e.vx * dt;
      e.z += e.vz * dt;
      const impact = this.resolveWorld(e, e.kind === 'van' ? 1.9 : 1.7);
      if (impact > 7) e.pathTimer = 0;
      if (Math.hypot(e.vx, e.vz) < 2) e.stuckTimer += dt;
      else e.stuckTimer = 0;
      if (e.stuckTimer > 1.5) {
        e.heading += Math.PI * 0.65;
        e.vx = Math.sin(e.heading) * 9;
        e.vz = Math.cos(e.heading) * 9;
        e.pathTimer = 0; e.stuckTimer = 0;
      }
      const distance = Math.hypot(e.x - p.x, e.z - p.z);
      if (distance < 3.3) {
        const nx = (e.x - p.x) / Math.max(distance, 0.01), nz = (e.z - p.z) / Math.max(distance, 0.01);
        const penetration = (3.35 - distance) * 0.5;
        e.x += nx * penetration; e.z += nz * penetration;
        p.x -= nx * penetration; p.z -= nz * penetration;
        const relative = Math.hypot(e.vx - p.vx, e.vz - p.vz);
        e.vx += nx * 8; e.vz += nz * 8;
        p.vx -= nx * 5; p.vz -= nz * 5;
        if (p.hitTimer <= 0) {
          p.health -= (e.kind === 'van' ? 16 : 8) + Math.min(4, (this.wave - 1) * 0.75) + Math.min(5, relative * 0.14);
          p.hitTimer = this.wave === 1 ? 0.95 : 0.85;
          e.health -= 10 + relative * 0.3;
          this.emit('collision', p.x, p.z, { value: relative });
          if (e.health <= 0) this.destroyEnemy(e);
        }
      }
    }
    for (let i = 0; i < this.enemies.length; i++) {
      for (let j = i + 1; j < this.enemies.length; j++) {
        const a = this.enemies[i], b = this.enemies[j];
        const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz);
        if (d > 0.01 && d < 3.4) {
          const shift = (3.4 - d) * 0.5;
          a.x += dx/d * shift; a.z += dz/d * shift;
          b.x -= dx/d * shift; b.z -= dz/d * shift;
        }
      }
    }
    this.enemies = this.enemies.filter(e => e.health > 0);
    this.resolveWorld(p, 1.65);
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
      const angle = this.gunAngle + this.rng.signed() * 0.022;
      const fx = Math.sin(angle), fz = Math.cos(angle);
      const x = p.x + fx * 2.25, z = p.z + fz * 2.25;
      // Prevent a muzzle close to a wall from spawning a round on the far side.
      const blocked = this.world.obstacles.some(o => segmentBox(p.x, p.z, x, z, o) !== null);
      this.ammo--;
      this.gunCooldown = 0.17;
      if (!blocked) this.bullets.push({ id: this.nextId++, x, z, px: x, pz: z, vx: fx * 105 + p.vx * 0.25, vz: fz * 105 + p.vz * 0.25, life: 0.7, damage: this.damage });
      this.emit('shot', x, z, { angle });
    }
  }

  private updateBullets(dt: number) {
    for (const b of this.bullets) {
      b.px = b.x; b.pz = b.z;
      b.x += b.vx * dt; b.z += b.vz * dt;
      b.life -= dt;
      let hitAt = 1.01;
      let target: Car | null = null;
      for (const o of this.world.obstacles) {
        const t = segmentBox(b.px, b.pz, b.x, b.z, o);
        if (t !== null && t < hitAt) { hitAt = t; target = null; }
      }
      for (const e of this.enemies) {
        if (e.health <= 0) continue;
        const t = segmentCircle(b.px, b.pz, b.x, b.z, e.x, e.z, 2);
        if (t !== null && t < hitAt) { hitAt = t; target = e; }
      }
      if (hitAt <= 1) {
        b.life = 0;
        const x = b.px + (b.x - b.px) * hitAt, z = b.pz + (b.z - b.pz) * hitAt;
        this.emit('hit', x, z);
        if (target) {
          target.health -= b.damage;
          target.hitTimer = 0.12;
          if (target.health <= 0) this.destroyEnemy(target);
        }
      }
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
    const points = (e.kind === 'van' ? 250 : 100) * this.combo;
    this.score += points;
    this.emit('explode', e.x, e.z, { value: points, angle: e.heading });
    const kind: SupplyType = this.fuel < 40 ? 'fuel' : this.ammo < 35 ? 'ammo' : this.rng.pick(['fuel', 'ammo', 'ammo', 'repair']);
    if (this.pickups.length < 20) this.pickups.push({ id: this.nextId++, x: e.x, z: e.z, kind, age: 0 });
  }

  spawnEnemy() {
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
      o.d > 30 && !pointBlocked(o.x, o.z, this.world.obstacles, 3) &&
      !this.enemies.some(e => Math.hypot(e.x-o.x,e.z-o.z) < 6)).sort((a,b) => a.d - b.d);
    const pos = valid.length ? valid[this.rng.int(0, Math.min(3, valid.length-1))] : { x: 0, z: -edge };
    const command = this.wave >= 5 && this.waveSpawned === 0;
    const kind = command || (this.wave >= 3 && (this.waveSpawned + 1) % (this.wave >= 5 ? 2 : 3) === 0) ? 'van' : 'police';
    const health = (command ? 180 : kind === 'van' ? 105 : this.wave === 1 ? 44 : 48) + (this.wave - 1) * 8;
    const enemy = createCar(this.nextId++, kind, pos.x, pos.z, Math.atan2(p.x-pos.x,p.z-pos.z), health);
    if (this.wave >= 2 && kind === 'police' && this.waveSpawned % 2 === 0) enemy.role = 'interceptor';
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
