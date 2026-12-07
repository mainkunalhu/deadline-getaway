import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_CONTROLS, Simulation, UPGRADES } from '../src/game/simulation';
import { PLAYER_CARS, POLICE_VEHICLES } from '../src/game/vehicles';
import { createWorld, pointBlocked } from '../src/game/world-data';

const step = 1 / 60;
function isolated() {
  const sim = new Simulation({ buildings: [], districts: [], obstacles: [] });
  sim.start(); sim.enemies = []; sim.pickups = []; sim.spawnTimer = Infinity;
  return sim;
}
function upgrade(sim: Simulation, id: string) {
  sim.phase = 'upgrade'; sim.chooseUpgrade(id); sim.enemies = []; sim.spawnTimer = Infinity;
}

test('three player cars have separate models, stats and persistent restart identity', () => {
  for (const car of PLAYER_CARS) {
    const sim = isolated();
    sim.phase = 'menu'; sim.selectCar(car.id); sim.start();
    assert.equal(sim.player.kind, 'hero');
    assert.equal(sim.player.model, car.id);
    assert.equal(sim.player.health, car.health);
    assert.equal(sim.speedMultiplier, car.speed);
    assert.equal(sim.handlingMultiplier, car.handling);
    assert.ok(Math.abs(sim.fireInterval - 0.17 / car.fireRate) < 1e-9);
    sim.player.health = 1; sim.start();
    assert.equal(sim.player.model, car.id);
    assert.equal(sim.player.health, car.health);
    sim.selectCar('hero');
    assert.equal(sim.selectedCar, car.id, 'cannot swap cars during a run');
  }
});

test('invalid garage saves fall back to the original Copperhead', () => {
  const sim = isolated(); sim.phase = 'menu'; sim.selectCar('not-a-car'); sim.start();
  assert.equal(sim.selectedCar, 'hero'); assert.equal(sim.player.maxHealth, 100);
});

test('opening wave has seven units, four active slots, two visible responders and late coupes', () => {
  const sim = new Simulation(createWorld()); sim.start();
  assert.equal(sim.waveTotal, 7); assert.equal(sim.maxActiveEnemies, 4);
  assert.equal(sim.enemies.length, 2); assert.equal(sim.waveSpawned, 2);
  for (const e of sim.enemies) {
    assert.ok(Math.hypot(e.x, e.z) >= 20 && Math.hypot(e.x, e.z) < 30);
    assert.equal(pointBlocked(e.x, e.z, sim.world.obstacles, e.radius), false);
  }
  for (let i = 0; i < 600; i++) sim.update(step, EMPTY_CONTROLS);
  assert.ok(sim.enemies.length <= 4);
  sim.enemies = []; sim.waveSpawned = 5; sim.spawnEnemy(); sim.spawnEnemy();
  assert.ok(sim.enemies.every(e => e.kind === 'interceptor'));
});

test('new police have distinct hulls, tactical roles, collision sizes, speeds and rewards', () => {
  const sim = isolated(); sim.wave = 3; sim.waveSpawned = 0;
  for (let i = 0; i < 5; i++) sim.spawnEnemy();
  for (const kind of ['interceptor', 'riot', 'transport'] as const) {
    const enemy = sim.enemies.find(e => e.kind === kind)!;
    assert.ok(enemy); assert.equal(enemy.model, kind);
    assert.equal(enemy.role, POLICE_VEHICLES[kind].role);
    assert.equal(enemy.radius, POLICE_VEHICLES[kind].radius);
    assert.equal(enemy.health, POLICE_VEHICLES[kind].health + 12);
  }
  assert.equal(new Set(['interceptor', 'riot', 'transport'].map(k => POLICE_VEHICLES[k as 'riot'].speed)).size, 3);
  assert.ok(sim.enemies.some(e => e.kind === 'van'));
});

for (const item of UPGRADES) {
  test(`${item.name} applies every tier and refuses upgrades beyond its cap`, () => {
    const sim = isolated();
    for (let i = 0; i < item.maxTier; i++) {
      upgrade(sim, item.id); assert.equal(sim.upgradeTiers[item.id], i + 1);
    }
    const wave = sim.wave;
    sim.phase = 'upgrade'; sim.chooseUpgrade(item.id);
    assert.equal(sim.phase, 'upgrade'); assert.equal(sim.wave, wave);
    assert.equal(sim.upgradeTiers[item.id], item.maxTier);
    assert.ok(!sim.upgradeChoices.some(choice => choice.id === item.id));
    assert.equal(sim.upgradeChoices.length, 4);
  });
}

test('weapon upgrades increase real damage, firing cadence and twin projectiles', () => {
  const sim = isolated();
  const originalInterval = sim.fireInterval;
  upgrade(sim, 'gun'); upgrade(sim, 'rapid'); upgrade(sim, 'twin');
  assert.equal(sim.damage, 22.5); assert.ok(sim.fireInterval < originalInterval);
  const before = sim.ammo;
  sim.update(step, { ...EMPTY_CONTROLS, fire: true });
  assert.equal(sim.bullets.length, 2); assert.equal(sim.ammo, before - 2);
  assert.ok(sim.bullets.every(b => b.damage === 22.5));
  assert.notEqual(sim.bullets[0].x, sim.bullets[1].x);
  assert.equal(sim.turretTier, 4);
  sim.ammo = 1; sim.gunCooldown = 0; sim.bullets = [];
  sim.update(step, { ...EMPTY_CONTROLS, fire: true });
  assert.equal(sim.ammo, 0); assert.equal(sim.bullets.length, 1);
});

test('piercing rounds hit two targets in one tick, never damage a target twice, and stop at walls', () => {
  for (const wall of [false, true]) {
    const sim = isolated();
    if (wall) sim.world.obstacles.push({ x: 0, z: 8, hx: 4, hz: 0.5, height: 6 });
    sim.wave = 3; sim.waveSpawned = 0; sim.spawnEnemy(); sim.spawnEnemy();
    Object.assign(sim.enemies[0], { x: 0, z: 5, health: 100, heading: Math.PI });
    Object.assign(sim.enemies[1], { x: 0, z: 12, health: 100, heading: Math.PI });
    const [first, second] = sim.enemies;
    sim.bullets = [{ id: 999, x: 0, z: 0, px: 0, pz: 0, vx: 0, vz: 150, life: 1, damage: 20, pierce: 1, hitIds: [] }];
    sim.update(0.1, EMPTY_CONTROLS);
    assert.equal(first.health, 80);
    assert.equal(second.health, wall ? 100 : 80);
    sim.update(step, EMPTY_CONTROLS); assert.equal(first.health, 80);
  }
});

test('armor, capacity, engine economy and rally kit change usable resources and driving', () => {
  const sim = isolated(); sim.player.health = 20; sim.ammo = 1; sim.nitro = 1;
  upgrade(sim, 'armor'); upgrade(sim, 'ammo'); upgrade(sim, 'engine'); upgrade(sim, 'handling');
  assert.equal(sim.player.maxHealth, 125); assert.equal(sim.player.health, 125);
  assert.equal(sim.maxAmmo, 172); assert.equal(sim.ammo, 172);
  assert.ok(Math.abs(sim.speedMultiplier - 1.12) < 1e-9); assert.equal(sim.economy, 0.85);
  assert.equal(sim.maxNitro, 125); assert.equal(sim.nitro, 125); assert.equal(sim.handlingMultiplier, 1.15);
  sim.nitro = 50; sim.update(1, EMPTY_CONTROLS); assert.ok(Math.abs(sim.nitro - 64.4) < 1e-9);
});

test('fully upgraded runs still offer four distinct consumable services', () => {
  const sim = isolated();
  sim.upgradeTiers = Object.fromEntries(UPGRADES.map(u => [u.id, u.maxTier]));
  assert.equal(sim.upgradeChoices.length, 4);
  assert.equal(new Set(sim.upgradeChoices.map(u => u.id)).size, 4);
  assert.ok(sim.upgradeChoices.every(u => u.maxTier === 0));
  sim.ammo = 0; upgrade(sim, 'restock'); assert.equal(sim.ammo, sim.maxAmmo);
});

test('Wave 05 spawns a unique 720 HP Warden and escorts; its defeat clears the encounter', () => {
  const sim = isolated();
  for (const id of ['gun', 'rapid', 'twin', 'pierce']) upgrade(sim, id);
  // upgrade helper isolates enemies; spawn the boss through normal wave progression here.
  sim.waveSpawned = 0; sim.spawnEnemy(); sim.spawnEnemy(); sim.spawnEnemy();
  const boss = sim.boss!;
  assert.ok(boss); assert.equal(boss.model, 'boss'); assert.equal(boss.role, 'boss'); assert.equal(boss.maxHealth, 720);
  assert.ok(sim.enemies.some(e => e.kind === 'transport'));
  sim.destroyEnemy(boss); sim.update(step, EMPTY_CONTROLS);
  assert.equal(sim.phase, 'victory'); assert.equal(sim.enemies.length, 0);
  assert.equal(sim.waveKills, sim.waveTotal); assert.equal(sim.bossDefeated, true);
  assert.ok(sim.score >= 5500); assert.ok(sim.drainEvents().some(e => e.type === 'bossDefeated'));
  const score = sim.score; sim.destroyEnemy(boss); assert.equal(sim.score, score);
});

test('boss charge locks its aim during a fair windup; phase two fires a wider dodgeable volley', () => {
  const sim = isolated(); sim.wave = 5; sim.waveSpawned = 0; sim.spawnEnemy();
  const boss = sim.boss!;
  Object.assign(boss, { x: 0, z: 35, heading: Math.PI }); sim.bossTimer = 0;
  sim.update(step, EMPTY_CONTROLS);
  assert.equal(sim.bossState, 'chargeWarning'); assert.equal(sim.bossTimer, 1.6);
  const locked = sim.bossAngle; sim.player.x = 12;
  for (let i = 0; i < 97; i++) sim.update(step, EMPTY_CONTROLS);
  assert.equal(sim.bossState, 'charge'); assert.equal(sim.bossAngle, locked);
  assert.ok(Math.abs(boss.vx) < 0.1, 'charge does not track a side-stepping player');
  sim.bossState = 'volleyWarning'; sim.bossTimer = 0; boss.health = 350;
  sim.update(step, EMPTY_CONTROLS);
  assert.equal(sim.bullets.filter(b => b.enemy).length, 5);
  assert.equal(sim.bossState, 'recovery');
  assert.ok(sim.bullets.every(b => b.damage === 10 && Math.hypot(b.vx, b.vz) <= 24.01));
});

test('boss shells respect cover, impact protection and a fatal hit ends the run immediately', () => {
  for (const cover of [false, true]) {
    const sim = isolated();
    if (cover) sim.world.obstacles.push({ x: 0, z: 5, hx: 3, hz: 0.5, height: 5 });
    sim.player.health = 5;
    sim.bullets = [{ id: 999, x: 0, z: 10, px: 0, pz: 10, vx: 0, vz: -120, life: 1, damage: 10, enemy: true }];
    sim.update(0.1, EMPTY_CONTROLS);
    assert.equal(sim.phase, cover ? 'playing' : 'gameover');
    assert.equal(sim.player.health, cover ? 5 : 0);
  }
  const sim = isolated(); sim.selectedCar = 'bastion';
  sim.bullets = [{ id: 999, x: 0, z: 3, px: 0, pz: 3, vx: 0, vz: -120, life: 1, damage: 10, enemy: true }];
  sim.update(step, EMPTY_CONTROLS); assert.equal(sim.player.health, 93.5);
});
