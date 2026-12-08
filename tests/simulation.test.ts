import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_CONTROLS, Simulation, angleDifference, type Controls } from '../src/game/simulation';
import { COAST_X, WORLD_LIMIT, LAND_EDGES, landEdgePoint, createWorld, findStreetPath, hasDrivingLine, pointBlocked } from '../src/game/world-data';

const step = 1 / 60;

test('police can route around a building when both cars are close to its walls', () => {
  const obstacles = [{ x: 0, z: 0, hx: 3, hz: 6, height: 4 }];
  const cruiser = { x: 4.71, z: 0 };
  const player = { x: -4.66, z: 0 };
  const route = findStreetPath(cruiser, player, obstacles);

  assert.equal(hasDrivingLine(cruiser, player, obstacles), false);
  assert.deepEqual(route.at(-1), player);
  const positions = [cruiser, ...route];
  for (let i = 1; i < positions.length; i++) {
    assert.equal(hasDrivingLine(positions[i - 1], positions[i], obstacles), true);
  }
});

test('a fatal collision ends a run even when it destroys the final cruiser', () => {
  const sim = new Simulation(createWorld());
  sim.start();
  sim.spawnEnemy();
  sim.waveSpawned = sim.waveTotal;
  sim.waveKills = sim.waveTotal - 1;
  sim.player.health = 1;
  Object.assign(sim.enemies[0], { x: 3, z: 0, heading: -Math.PI / 2, health: 1 });

  sim.update(step, EMPTY_CONTROLS);

  assert.equal(sim.waveKills, sim.waveTotal);
  assert.equal(sim.player.health, 0);
  assert.equal(sim.phase, 'gameover');
});

test('restarting clears the empty ammo notification cooldown', () => {
  const sim = new Simulation(createWorld());
  const fire = { ...EMPTY_CONTROLS, fire: true };
  for (let attempt = 0; attempt < 2; attempt++) {
    sim.start();
    sim.ammo = 0;
    sim.update(step, fire);
    assert.equal(sim.drainEvents().filter(event => event.type === 'empty').length, 1);
  }
});

test('an ammo crate stays available while the car is fully stocked', () => {
  const sim = new Simulation(createWorld());
  sim.start();
  const crate = sim.pickups.find(pickup => pickup.kind === 'ammo')!;
  Object.assign(sim.player, { x: crate.x, z: crate.z });
  sim.ammo = sim.maxAmmo;

  sim.update(step, EMPTY_CONTROLS);
  assert.ok(sim.pickups.includes(crate));

  sim.ammo -= 50;
  sim.update(step, EMPTY_CONTROLS);
  assert.equal(sim.ammo, sim.maxAmmo - 10);
  assert.ok(!sim.pickups.includes(crate));
});

function drivingSimulation(heading = 0) {
  const sim = new Simulation({ buildings: [], districts: [], obstacles: [] });
  sim.start();
  sim.player.heading = heading;
  sim.enemies = [];
  sim.pickups = [];
  sim.spawnTimer = Infinity;
  return sim;
}

function driveFor(sim: Simulation, drive: Controls['drive'], seconds: number, dt = step) {
  for (let i = 0; i < Math.round(seconds / dt); i++) sim.update(dt, { ...EMPTY_CONTROLS, drive });
}

test('directional driving turns toward the requested direction from any initial heading', () => {
  for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const sim = drivingSimulation(heading);
    driveFor(sim, { x: 1, z: 0 }, 1.5);
    assert.ok(sim.player.x > 12);
    assert.ok(Math.abs(angleDifference(Math.PI / 2, sim.player.heading)) < 0.01);
    assert.ok(sim.player.vx > 23);
    assert.ok(Math.abs(sim.player.vz) < 0.05);
  }
});

test('changing direction brakes a moving car before it turns and accelerates away', () => {
  const sim = drivingSimulation();
  driveFor(sim, { x: 0, z: 1 }, 1);
  const initialZ = sim.player.z;
  driveFor(sim, { x: 0, z: -1 }, 0.15);
  assert.ok(Math.hypot(sim.player.vx, sim.player.vz) < 17);
  driveFor(sim, { x: 0, z: -1 }, 1.3);
  assert.ok(sim.player.z < initialZ - 10);
  assert.ok(sim.player.vz < -23);
  assert.ok(Math.abs(angleDifference(Math.PI, sim.player.heading)) < 0.01);
});

test('releasing directional input stops the car promptly and keeps its heading', () => {
  const sim = drivingSimulation(Math.PI / 2);
  driveFor(sim, { x: 1, z: 0 }, 1);
  const initialX = sim.player.x;
  driveFor(sim, { x: 0, z: 0 }, 0.6);
  assert.equal(sim.player.vx, 0);
  assert.equal(sim.player.vz, 0);
  assert.equal(sim.player.heading, Math.PI / 2);
  assert.ok(sim.player.x - initialX < 5);
});

test('directional input clamps diagonals and preserves analog speed', () => {
  const diagonal = drivingSimulation(Math.PI / 4);
  const analog = drivingSimulation(Math.PI / 4);
  driveFor(diagonal, { x: 1, z: 1 }, 1.5);
  driveFor(analog, { x: Math.SQRT1_2 / 2, z: Math.SQRT1_2 / 2 }, 1.5);
  assert.ok(Math.abs(Math.hypot(diagonal.player.vx, diagonal.player.vz) - 24) < 0.01);
  assert.ok(Math.abs(Math.hypot(analog.player.vx, analog.player.vz) - 12) < 0.01);
});

test('directional driving has comparable travel at 30 and 60 simulation ticks per second', () => {
  const highRate = drivingSimulation(Math.PI / 2);
  const lowRate = drivingSimulation(Math.PI / 2);
  driveFor(highRate, { x: 0, z: 1 }, 1.5, 1 / 60);
  driveFor(lowRate, { x: 0, z: 1 }, 1.5, 1 / 30);
  assert.ok(Math.hypot(highRate.player.x - lowRate.player.x, highRate.player.z - lowRate.player.z) < 0.6);
  assert.ok(Math.abs(highRate.player.vz - lowRate.player.vz) < 0.01);
});

test('directional input cannot accelerate or boost an empty tank', () => {
  const sim = drivingSimulation();
  sim.fuel = 0;
  for (let i = 0; i < 60; i++) sim.update(step, { ...EMPTY_CONTROLS, drive: { x: 1, z: 0 }, boost: true });
  assert.equal(sim.player.x, 0);
  assert.equal(sim.player.z, 0);
  assert.equal(sim.boosting, false);
  assert.equal(sim.nitro, 100);
});

test('clearing the opening response announces a harder interceptor wave after the upgrade', () => {
  const sim = drivingSimulation();
  const openingTotal = sim.waveTotal;
  const openingInterval = sim.spawnInterval;
  const openingActive = sim.maxActiveEnemies;
  sim.drainEvents();
  sim.waveSpawned = sim.waveTotal;
  sim.waveKills = sim.waveTotal;
  sim.update(step, EMPTY_CONTROLS);

  assert.equal(sim.phase, 'upgrade');
  assert.equal(sim.drainEvents().filter(event => event.type === 'waveClear').length, 1);
  sim.chooseUpgrade('gun');

  assert.equal(sim.phase, 'playing');
  assert.equal(sim.wave, 2);
  assert.equal(sim.waveName, 'INTERCEPTORS');
  assert.ok(sim.waveTotal > openingTotal);
  assert.ok(sim.spawnInterval < openingInterval);
  assert.ok(sim.maxActiveEnemies > openingActive);
  assert.equal(sim.waveIntroTimer, 1.35);
  assert.ok(sim.drainEvents().some(event => event.type === 'wave' && event.value === 2));
  sim.spawnEnemy();
  assert.equal(sim.enemies[0].role, 'interceptor');
});

test('heavy response deploys the Warden and an armored convoy', () => {
  const sim = drivingSimulation();
  for (let wave = 2; wave <= 5; wave++) {
    sim.phase = 'upgrade';
    sim.chooseUpgrade(wave === 5 ? 'armor' : 'gun');
  }
  for (let i = 0; i < 5; i++) sim.spawnEnemy();
  assert.equal(sim.waveName, 'THE WARDEN');
  assert.equal(sim.enemies[0].kind, 'boss');
  assert.equal(sim.enemies[0].maxHealth, 720);
  assert.ok(sim.enemies.some(enemy => enemy.kind === 'van'));
  assert.ok(sim.enemies.some(enemy => enemy.kind === 'transport'));
});

test('the promenade stops both the player and police before the ocean', () => {
  const sim = drivingSimulation(Math.PI / 2);
  sim.player.x = COAST_X - 2;
  sim.player.z = 0;
  driveFor(sim, { x: 1, z: 0 }, 1);
  assert.ok(sim.player.x <= COAST_X - 1.65);
  sim.spawnEnemy();
  Object.assign(sim.enemies[0], { x: COAST_X + 4, z: 0, vx: 20, vz: 0 });
  const impact = sim.resolveWorld(sim.enemies[0], 1.7);
  assert.equal(sim.enemies[0].x, COAST_X - 1.7);
  assert.ok(sim.enemies[0].vx < 0);
  assert.equal(impact, 20);
});

test('expanded-world police spawns stay on clear land near the city edge', () => {
  const sim = new Simulation(createWorld());
  sim.start();
  sim.player.x = COAST_X - 10;
  sim.player.z = WORLD_LIMIT - 12;
  sim.enemies = [];
  for (let i = 0; i < 12; i++) sim.spawnEnemy();
  assert.equal(sim.enemies.length, 12);
  for (const enemy of sim.enemies) {
    assert.ok(enemy.x < COAST_X - 3);
    assert.ok(enemy.x > -WORLD_LIMIT + 3);
    assert.ok(Math.abs(enemy.z) < WORLD_LIMIT - 3);
    assert.equal(pointBlocked(enemy.x, enemy.z, sim.world.obstacles, 2), false);
  }
});

test('land edges end at continuous courtyard walls while the outer boulevard stays driveable', () => {
  const world = createWorld();
  for (const edge of LAND_EDGES) {
    for (let along = -151; along <= 151; along += 3) {
      const wall = landEdgePoint(edge, along, 0.6);
      assert.ok(pointBlocked(wall.x, wall.z, world.obstacles, 0.1), `${edge.side} wall at ${along}`);
    }
    const left = landEdgePoint(edge, -15, -12), right = landEdgePoint(edge, 15, -12);
    assert.ok(hasDrivingLine(left, right, world.obstacles), `${edge.side} boulevard stays open`);
    assert.equal(hasDrivingLine(landEdgePoint(edge, 0, -6), landEdgePoint(edge, 0, 6), world.obstacles), false);
  }
});

test('the player can leave each land dead end after hitting its visible wall', () => {
  for (const edge of LAND_EDGES) {
    const sim = new Simulation(createWorld());
    sim.start();
    sim.spawnTimer = Infinity;
    const start = landEdgePoint(edge, 0, -6);
    const outward = { x: -Math.sin(edge.heading), z: -Math.cos(edge.heading) };
    Object.assign(sim.player, start, { heading: edge.heading + Math.PI });
    driveFor(sim, outward, 2);
    const stopped = { x: sim.player.x, z: sim.player.z };
    const distance = (stopped.x - edge.x) * outward.x + (stopped.z - edge.z) * outward.z;
    assert.ok(distance <= -1.64, `${edge.side} stops before the gate`);
    driveFor(sim, { x: -outward.x, z: -outward.z }, 1);
    const released = Math.hypot(sim.player.x - stopped.x, sim.player.z - stopped.z);
    assert.ok(released > 7, `${edge.side} player can turn back into the city`);
  }
});
