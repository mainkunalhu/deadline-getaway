/** Vehicle identity is shared by the garage, physics and voxel renderer. */
export const PLAYER_CARS = [
  { id: 'hero', name: 'COPPERHEAD', className: 'BALANCED MUSCLE', description: 'The original getaway car. A steady hand in a bad situation.', health: 100, speed: 1, handling: 1, fireRate: 1, resistance: 1, ram: 1, roof: 2.05, color: '#55c7b5' },
  { id: 'wraith', name: 'WRAITH', className: 'LIGHT INTERCEPTOR', description: 'Low, quick and lethal. Trade armor for speed and a faster turret.', health: 80, speed: 1.18, handling: 1.15, fireRate: 1.18, resistance: 1.1, ram: 0.8, roof: 1.8, color: '#c0b0ed' },
  { id: 'bastion', name: 'BASTION', className: 'ARMORED BRUISER', description: 'A reinforced six-wheel pickup. Absorb impacts and ram through pursuit.', health: 140, speed: 0.87, handling: 0.9, fireRate: 1, resistance: 0.65, ram: 1.65, roof: 2.65, color: '#d5ad73' },
] as const;
export type PlayerCarId = typeof PLAYER_CARS[number]['id'];
export const playerCar = (id: string) => PLAYER_CARS.find(car => car.id === id) ?? PLAYER_CARS[0];

export const POLICE_VEHICLES = {
  police: { name: 'CRUISER', role: 'pursuit', health: 44, speed: 18, radius: 1.7, impact: 8, points: 100 },
  interceptor: { name: 'INTERCEPTOR COUPE', role: 'interceptor', health: 38, speed: 22, radius: 1.5, impact: 7, points: 140 },
  van: { name: 'ARMORED VAN', role: 'heavy', health: 100, speed: 16, radius: 1.9, impact: 14, points: 220 },
  riot: { name: 'RIOT SUV', role: 'blocker', health: 90, speed: 18, radius: 1.95, impact: 14, points: 200 },
  transport: { name: 'ARMORED TRANSPORT', role: 'escort', health: 150, speed: 13, radius: 2.35, impact: 19, points: 320 },
  boss: { name: 'THE WARDEN', role: 'boss', health: 720, speed: 11, radius: 2.8, impact: 22, points: 3000 },
} as const;
export type PoliceKind = keyof typeof POLICE_VEHICLES;
export type VehicleKind = 'hero' | PoliceKind;
export type VehicleModel = VehicleKind | PlayerCarId;
