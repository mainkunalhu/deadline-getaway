import { makeRng } from './rng';

// The outer boulevard adds a full ring of districts around the original city.
export const WORLD_LIMIT = 156;
export const COAST_X = 156;
export const WATER_X = 164;
export const STREETS = [-144, -104, -52, 0, 52, 104, 144];
export const ROAD_HALF = 8;
export const LAND_EDGE_WALL_HEIGHT = 5.2;
export const LAND_EDGES = [
  { side: 'west', x: -WORLD_LIMIT, z: 0, heading: Math.PI / 2 },
  { side: 'north', x: 0, z: -WORLD_LIMIT, heading: 0 },
  { side: 'south', x: 0, z: WORLD_LIMIT, heading: Math.PI },
] as const;
export type LandEdge = typeof LAND_EDGES[number];

// Local +Z faces into the city; positive outward runs behind the boundary wall.
export function landEdgePoint(edge: LandEdge, along: number, outward: number) {
  return {
    x: edge.x + Math.cos(edge.heading) * along - Math.sin(edge.heading) * outward,
    z: edge.z - Math.sin(edge.heading) * along - Math.cos(edge.heading) * outward,
  };
}
export const PARKED_CARS = [
  { x: 16, z: 14, heading: 0 },
  { x: 31, z: 14, heading: 0 },
  { x: -36, z: 20, heading: Math.PI / 2 },
  { x: 76, z: -63, heading: 0 },
  { x: -61, z: 70, heading: Math.PI / 2 },
];

export interface Obstacle {
  x: number;
  z: number;
  hx: number;
  hz: number;
  height: number;
}

type Point = Pick<Obstacle, 'x' | 'z'>;

export interface Building extends Obstacle {
  id: number;
  style: 'brick' | 'apartment' | 'workshop' | 'diner' | 'store' | 'rowhouse' | 'corner_shop' | 'laundromat' | 'noodle' | 'pharmacy' | 'arcade' | 'bakery' | 'harbor' | 'lighthouse' | 'pier_shed' | 'tenement' | 'brownstone' | 'walkup';
  heading?: number;
  edge?: boolean;
  color: number;
  sign?: string;
  signColor?: number;
}

export interface District {
  x: number;
  z: number;
  kind: 'city' | 'park' | 'gas' | 'diner' | 'garage';
  halfX?: number;
  halfZ?: number;
}

export type EdgeLotKind = 'homes' | 'garden' | 'allotment' | 'square' | 'grove';
export interface EdgeLot {
  edge: LandEdge;
  along: number;
  kind: EdgeLotKind;
}

export function createWorld() {
  const rng = makeRng(79041);
  const buildings: Building[] = [];
  const props: Obstacle[] = PARKED_CARS.map(car => ({
    x: car.x, z: car.z, hx: car.heading ? 2.4 : 1.25, hz: car.heading ? 1.25 : 2.4, height: 1.8,
  }));
  const districts: District[] = [];
  const edgeLots: EdgeLot[] = [];
  const colors = [0x66647d, 0x6b7985, 0x73585e, 0x5e7377, 0x8c776e, 0x4d6479];
  function add(x: number, z: number, hx: number, hz: number, height: number, style: Building['style'], sign?: string, signColor?: number) {
    buildings.push({ id: buildings.length, x, z, hx, hz, height, style, color: rng.pick(colors), sign, signColor });
  }
  for (const x of [-124, -78, -26, 26, 78, 124]) {
    for (const z of [-124, -78, -26, 26, 78, 124]) {
      const kind = x === -26 && z === -26 ? 'park' : x === -26 && z === 26 ? 'gas' : x === 26 && z === 26 ? 'diner' : x === 26 && z === -26 ? 'garage' : 'city';
      const outerX = Math.abs(x) === 124, outerZ = Math.abs(z) === 124;
      districts.push({ x, z, kind, halfX: outerX ? 12 : 18, halfZ: outerZ ? 12 : 18 });
      if (outerX || outerZ) {
        const shops: Building['style'][] = ['rowhouse', 'corner_shop', 'laundromat', 'noodle', 'pharmacy', 'arcade', 'bakery'];
        const style = x === 124 ? (z < 0 ? 'harbor' : z === 26 ? 'bakery' : 'pier_shed') : shops[(Math.abs(x + z) / 2 + buildings.length) % shops.length];
        const hx = outerX ? 8.5 : 14;
        const hz = outerZ ? 8.5 : 13;
        add(x, z, hx, hz, style === 'rowhouse' ? 11 : style === 'harbor' ? 9 : rng.range(5.5, 9), style);
        continue;
      }
      if (kind === 'park') {
        props.push({ x, z, hx: 4, hz: 4, height: 2.5 });
        for (const dx of [-10, 10]) for (const dz of [-10, 10]) {
          props.push({ x: x + dx, z: z + dz, hx: 1.9, hz: 1.9, height: 1 });
        }
        continue;
      }
      if (kind === 'gas') {
        add(x, z + 9, 13, 6, 5.5, 'store', 'LAST STOP', 0xf2b861);
        for (const dx of [-5, 5]) props.push({ x: x + dx, z: z - 7, hx: 1.75, hz: 2.25, height: 2.7 });
      } else if (kind === 'diner') {
        add(x + 2, z + 5, 13, 9, 6, 'diner', '24 / 7 DINER', 0xffad9f);
      } else if (kind === 'garage') {
        add(x + 1, z - 4, 14, 11, 8, 'workshop', 'COPPERLINE', 0x86d4bc);
      } else {
        const orientation = rng.chance(0.5);
        if (orientation) {
          add(x - 8.5, z + 1, 7, 14, rng.range(8, 16), rng.chance(0.5) ? 'apartment' : 'brick');
          add(x + 9, z - 7, 7, 7, rng.range(5, 10), 'store', rng.pick(['NITE OWL', 'RADIO', 'NOODLES', 'AUTO PARTS', 'MOTEL']), rng.pick([0xf3b975, 0x9ec4dd, 0x99c4ad]));
          add(x + 9, z + 10, 7, 6, rng.range(5, 9), 'brick');
        } else {
          add(x + 1, z - 8, 14, 7, rng.range(8, 15), 'apartment');
          add(x - 8, z + 9, 7, 8, rng.range(5, 10), 'workshop');
          add(x + 10, z + 9, 6, 8, rng.range(6, 11), 'brick');
        }
      }
    }
  }
  // Alternate homes with planted and civic spaces behind the closed street ends.
  const edgeStyles: Building['style'][] = ['tenement', 'brownstone', 'walkup'];
  const lotKinds: EdgeLotKind[] = ['homes', 'garden', 'homes', 'allotment', 'square', 'grove'];
  for (const [sideIndex, edge] of LAND_EDGES.entries()) {
    const vertical = edge.side === 'west';
    const wall = landEdgePoint(edge, 0, 0.8);
    props.push({ ...wall, hx: vertical ? 0.8 : WORLD_LIMIT, hz: vertical ? WORLD_LIMIT : 0.8, height: LAND_EDGE_WALL_HEIGHT });
    for (let n = 0, along = -146; along <= 146; along += 19, n++) {
      const kind = lotKinds[(n + sideIndex * 3) % lotKinds.length];
      edgeLots.push({ edge, along, kind });
      if (kind !== 'homes') continue;
      for (let row = 0; row < 2; row++) {
        const depth = row ? 8.5 : 7.5;
        // Small clusters of two homes give the gardens room along the boundary.
        const outward = (row ? 41 : 17) + (n % 3) * 1.2;
        const point = landEdgePoint(edge, along, outward);
        if (point.x > COAST_X - 6 || (edge.side !== 'west' && point.x < -WORLD_LIMIT - 2)) continue;
        const style = edgeStyles[(n + sideIndex + row) % edgeStyles.length];
        add(point.x, point.z, vertical ? depth : 8.7, vertical ? 8.7 : depth,
          (row ? 16 : 13) + (n % 4) * 1.7, style);
        Object.assign(buildings.at(-1)!, { heading: edge.heading, edge: true });
      }
    }
  }
  for (const side of [-1, 1]) {
    add(-174, side * 174, 10, 10, 18, side === -1 ? 'tenement' : 'brownstone');
    Object.assign(buildings.at(-1)!, { heading: side === -1 ? Math.PI / 4 : Math.PI * 3 / 4, edge: true });
  }
  // The lighthouse sits on the harbor's rock breakwater, safely beyond the seawall.
  add(174, -70, 3.8, 3.8, 21, 'lighthouse');
  buildings.at(-1)!.edge = true;
  // Continuous physical shoreline matches the rendered stone seawall, including at the pier.
  props.push({ x: COAST_X + 1.8, z: 0, hx: 1.8, hz: WORLD_LIMIT + 5, height: 1.1 });
  return { buildings, districts, edgeLots, obstacles: [...buildings, ...props] };
}

export interface WorldData {
  buildings: Building[];
  districts: District[];
  obstacles: Obstacle[];
  edgeLots?: EdgeLot[];
}

export function nearestStreet(value: number) {
  return STREETS.reduce((a, b) => Math.abs(b - value) < Math.abs(a - value) ? b : a);
}

export function pointBlocked(x: number, z: number, obstacles: Obstacle[], radius = 2) {
  return obstacles.some(o => Math.abs(x - o.x) < o.hx + radius && Math.abs(z - o.z) < o.hz + radius);
}

// Slab intersection supports fast bullets and vehicle navigation without tunneling.
export function segmentBox(ax: number, az: number, bx: number, bz: number, box: Obstacle, padding = 0): number | null {
  let enter = 0;
  let exit = 1;
  const delta = [bx - ax, bz - az];
  const origin = [ax, az];
  const center = [box.x, box.z];
  const half = [box.hx + padding, box.hz + padding];
  for (let i = 0; i < 2; i++) {
    if (Math.abs(delta[i]) < 1e-9) {
      if (origin[i] < center[i] - half[i] || origin[i] > center[i] + half[i]) return null;
    } else {
      let lo = (center[i] - half[i] - origin[i]) / delta[i];
      let hi = (center[i] + half[i] - origin[i]) / delta[i];
      if (lo > hi) [lo, hi] = [hi, lo];
      enter = Math.max(enter, lo);
      exit = Math.min(exit, hi);
      if (enter > exit) return null;
    }
  }
  return enter;
}

export function hasLineOfSight(ax: number, az: number, bx: number, bz: number, obstacles: Obstacle[], padding = 0) {
  return !obstacles.some(o => segmentBox(ax, az, bx, bz, o, padding) !== null);
}

const DRIVING_CLEARANCE = 2.1;

function leavesWall(from: Point, to: Point, box: Obstacle) {
  const offsetX = from.x - box.x;
  const offsetZ = from.z - box.z;
  if (Math.abs(offsetX) > box.hx + DRIVING_CLEARANCE || Math.abs(offsetZ) > box.hz + DRIVING_CLEARANCE) return false;
  const wallX = Math.sign(offsetX) * Math.max(0, Math.abs(offsetX) - box.hx);
  const wallZ = Math.sign(offsetZ) * Math.max(0, Math.abs(offsetZ) - box.hz);
  const outward = wallX * (to.x - from.x) + wallZ * (to.z - from.z);
  return (wallX !== 0 || wallZ !== 0) && outward >= 0;
}

export function hasDrivingLine(from: Point, to: Point, obstacles: Obstacle[]) {
  // A car resting against a wall may be inside the routing margin. It can still move away from it.
  return obstacles.every(box =>
    segmentBox(from.x, from.z, to.x, to.z, box, DRIVING_CLEARANCE) === null ||
    leavesWall(from, to, box) || leavesWall(to, from, box),
  );
}

// The visibility graph joins streets to nearby corners so cruisers can reach alleys and courtyards.
export function findStreetPath(start: Point, end: Point, obstacles: Obstacle[]) {
  if (hasDrivingLine(start, end, obstacles)) return [end];
  const nodes = [start, end];
  for (const x of STREETS) for (const z of STREETS) nodes.push({ x, z });
  for (const p of [start, end]) {
    nodes.push({ x: nearestStreet(p.x), z: p.z });
    nodes.push({ x: p.x, z: nearestStreet(p.z) });
  }
  const cornerMargin = DRIVING_CLEARANCE + 0.8;
  for (const box of obstacles) {
    // Street nodes cover long trips; obstacle corners are useful only near the route corridor.
    if (box.x + box.hx < Math.min(start.x, end.x) - 28 || box.x - box.hx > Math.max(start.x, end.x) + 28 ||
      box.z + box.hz < Math.min(start.z, end.z) - 28 || box.z - box.hz > Math.max(start.z, end.z) + 28) continue;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = box.x + sx * (box.hx + cornerMargin);
      const z = box.z + sz * (box.hz + cornerMargin);
      if (Math.abs(x) < WORLD_LIMIT && Math.abs(z) < WORLD_LIMIT && !pointBlocked(x, z, obstacles, DRIVING_CLEARANCE)) nodes.push({ x, z });
    }
  }
  const open = new Set([0]);
  const g = nodes.map(() => Infinity);
  const f = nodes.map(() => Infinity);
  const from = nodes.map(() => -1);
  g[0] = 0;
  f[0] = Math.hypot(end.x - start.x, end.z - start.z);
  while (open.size) {
    let current = -1;
    for (const n of open) if (current === -1 || f[n] < f[current]) current = n;
    if (current === 1) {
      const result = [];
      let n = 1;
      while (n !== 0 && n !== -1) { result.unshift(nodes[n]); n = from[n]; }
      return result;
    }
    open.delete(current);
    const a = nodes[current];
    for (let n = 1; n < nodes.length; n++) {
      if (n === current) continue;
      const b = nodes[n];
      const distance = Math.hypot(a.x - b.x, a.z - b.z);
      if (distance > 77 && n !== 1) continue;
      if (g[current] + distance >= g[n]) continue;
      if (!hasDrivingLine(a, b, obstacles)) continue;
      from[n] = current;
      g[n] = g[current] + distance;
      f[n] = g[n] + Math.hypot(end.x - b.x, end.z - b.z);
      open.add(n);
    }
  }
  return [];
}
