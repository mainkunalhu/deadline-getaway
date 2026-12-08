import * as THREE from 'three';
import { makeRng } from './rng';
import { COAST_X, WATER_X, WORLD_LIMIT, PARKED_CARS, STREETS, LAND_EDGES, LAND_EDGE_WALL_HEIGHT, landEdgePoint, pointBlocked, type LandEdge, type WorldData, type Building, type Obstacle } from './world-data';
import { Simulation, clamp, type Car, type GameEvent, type SupplyType } from './simulation';
import { screenToDrive } from './controls';
import { readTimeOverride, timeAt, type TimeOfDay } from './day-night';
import { playerCar } from './vehicles';

type ModelData = { positions: number[]; normals: number[]; colors: number[]; emissive: number[]; indices: number[] };
type EnvironmentModel = ModelData & { dimensions: [number, number, number]; footprint?: [number, number]; wallHeight?: number; light?: [number, number, number] };
type Box = { x: number; y: number; z: number; w: number; h: number; d: number; color: number };
type Particle = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; maxLife: number; size: number; color: number; smoke: boolean };
type VehicleView = { group: THREE.Group; body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>; turret?: THREE.Group; shadow: THREE.Mesh; health: THREE.Mesh; healthGroup: THREE.Group };
type PickupView = { group: THREE.Group; item: THREE.Mesh; ring: THREE.Mesh };
type PropPlacement = { matrix: THREE.Matrix4; color: number };

const SUPPLY_COLORS: Record<SupplyType, number> = { fuel: 0xf5bb61, ammo: 0x8cbcff, repair: 0x74dbaa };
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const matrixHelper = new THREE.Object3D();
const scratchColor = new THREE.Color();

function canvasTexture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  paint(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  return texture;
}

class Batch {
  boxes: Box[] = [];
  add(x: number, y: number, z: number, w: number, h: number, d: number, color: number) { this.boxes.push({ x, y, z, w, h, d, color }); }
  build(parent: THREE.Object3D, emissive = false, shadow = true) {
    if (!this.boxes.length) return null;
    const material = emissive ? new THREE.MeshBasicMaterial({ color: 0xffffff }) : new THREE.MeshLambertMaterial({ color: 0xffffff });
    const mesh = new THREE.InstancedMesh(UNIT_BOX, material, this.boxes.length);
    this.boxes.forEach((b, i) => {
      matrixHelper.position.set(b.x, b.y, b.z);
      matrixHelper.rotation.set(0, 0, 0);
      matrixHelper.scale.set(b.w, b.h, b.d);
      matrixHelper.updateMatrix();
      mesh.setMatrixAt(i, matrixHelper.matrix);
      mesh.setColorAt(i, scratchColor.setHex(b.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
    mesh.castShadow = shadow && !emissive;
    mesh.receiveShadow = !emissive;
    mesh.computeBoundingSphere();
    parent.add(mesh);
    return mesh;
  }
}

function edgeBox(batch: Batch, edge: LandEdge, along: number, outward: number, y: number,
  width: number, height: number, depth: number, color: number) {
  const point = landEdgePoint(edge, along, outward);
  batch.add(point.x,y,point.z,edge.side === 'west' ? depth : width,height,edge.side === 'west' ? width : depth,color);
}

export class GameRenderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera(-40, 40, 26, -26, 0.1, 400);
  private sun = new THREE.DirectionalLight(0xffdfc8, 1.75);
  private hemisphere = new THREE.HemisphereLight(0xa6b9df, 0x374b55, 1.75);
  private glowUniform = { value: 1.2 };
  private cycleElapsed = 0;
  private timeOverride = readTimeOverride(new URLSearchParams(location.search).get('time'));
  timeOfDay: TimeOfDay = timeAt(0, this.timeOverride);
  private waterMaterials: { material: THREE.MeshBasicMaterial; day: number; night: number }[] = [];
  private foam: THREE.InstancedMesh | null = null;
  private foamLines: { x: number; z: number; length: number; phase: number; shore: boolean }[] = [];
  private floaters: { mesh: THREE.Mesh; base: number; phase: number }[] = [];
  private beacon: THREE.Group | null = null;
  private beaconLight: THREE.SpotLight | null = null;
  private reflectionBatch = new Batch();
  private nightReflections: THREE.InstancedMesh | null = null;
  private geometries = new Map<string, THREE.BufferGeometry>();
  private environment: Record<string, EnvironmentModel> = {};
  private propPlacements = new Map<string, PropPlacement[]>();
  private vehicles = new Map<number, VehicleView>();
  private pickupViews = new Map<number, PickupView>();
  private buildings: { data: Obstacle; materials: THREE.Material[] }[] = [];
  private particles: Particle[] = [];
  private particleMesh: THREE.InstancedMesh;
  private bulletMesh: THREE.InstancedMesh;
  private skidMesh: THREE.InstancedMesh;
  private skidIndex = 0;
  private skidCount = 0;
  private lastSkid = 0;
  private lastSmoke = 0;
  private gunFlash: THREE.Mesh;
  private bossTelegraph = new THREE.Group();
  private flashTime = 0;
  private heroLight = new THREE.PointLight(0x7ddac0, 28, 10, 2);
  private headlights = new THREE.SpotLight(0xffedbc, 85, 17, 0.44, 0.45);
  private sirenLights: THREE.PointLight[] = [];
  private streetLights: THREE.PointLight[] = [];
  private lampPositions: THREE.Vector3[] = [];
  private litArea = new THREE.Vector3(Infinity, 0, Infinity);
  private focus = new THREE.Vector3();
  private lookTarget = new THREE.Vector3();
  private driveTarget = new THREE.Vector3();
  private cameraOffset = new THREE.Vector3(46, 64, 46);
  private shake = 0;
  private rng = makeRng(81039);
  private width = 1;
  private height = 1;
  private pixelScale = 2;
  private elapsed = 0;
  private menuCarChange = 0;
  private ray = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -2.5);
  private mouse = new THREE.Vector2();
  private aimResult = new THREE.Vector3();
  private resizeObserver: ResizeObserver;
  private shadowTexture: THREE.CanvasTexture;
  ready = false;

  constructor(private host: HTMLElement, public world: WorldData) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.domElement.className = 'world-canvas';
    this.renderer.domElement.setAttribute('aria-label', 'Copperline City game world');
    this.host.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color(0x222d39);
    this.scene.fog = new THREE.Fog(0x222d39, 155, 280);
    this.scene.add(this.hemisphere);
    this.sun.position.set(-45, 80, -30);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -70; this.sun.shadow.camera.right = 70;
    this.sun.shadow.camera.top = 70; this.sun.shadow.camera.bottom = -70;
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 200;
    this.sun.shadow.normalBias = 0.12;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.intensity = 0.7;
    this.scene.add(this.sun, this.sun.target, this.heroLight, this.headlights, this.headlights.target);
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xff5577, 0, 12, 2);
      this.sirenLights.push(light); this.scene.add(light);
    }
    for (let i = 0; i < 5; i++) {
      const light = new THREE.PointLight(0xffca87, 140, 14, 2);
      this.streetLights.push(light);
      this.scene.add(light);
    }
    this.shadowTexture = canvasTexture(40, 64, ctx => {
      ctx.fillStyle = '#000000';
      ctx.beginPath(); ctx.roundRect(3, 5, 34, 55, 8); ctx.fill();
    });
    this.particleMesh = new THREE.InstancedMesh(UNIT_BOX, new THREE.MeshBasicMaterial({ vertexColors: false, transparent: true, opacity: 0.9 }), 800);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.count = 0; this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);
    this.bulletMesh = new THREE.InstancedMesh(UNIT_BOX, new THREE.MeshBasicMaterial({ color: 0xffeda5 }), 120);
    this.bulletMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bulletMesh.count = 0; this.bulletMesh.frustumCulled = false;
    this.scene.add(this.bulletMesh);
    const skidMaterial = new THREE.MeshBasicMaterial({ color: 0x131c28, transparent: true, opacity: 0.7, depthWrite: false });
    this.skidMesh = new THREE.InstancedMesh(UNIT_BOX, skidMaterial, 1200);
    this.skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.skidMesh.count = 0; this.skidMesh.frustumCulled = false;
    this.scene.add(this.skidMesh);
    this.gunFlash = new THREE.Mesh(new THREE.OctahedronGeometry(0.7, 0), new THREE.MeshBasicMaterial({ color: 0xfff1b3 }));
    this.gunFlash.visible = false;
    this.scene.add(this.gunFlash);
    // A locked lane is visible for 1.6 seconds before the Warden commits.
    for (let i = 0; i < 6; i++) {
      const lane = new THREE.Mesh(new THREE.PlaneGeometry(i === 0 ? 5.6 : 1.25, i === 0 ? 30 : 54), new THREE.MeshBasicMaterial({ color: i === 0 ? 0xffb85e : 0xff7d72, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }));
      lane.rotation.x = -Math.PI / 2;
      this.bossTelegraph.add(lane);
    }
    this.bossTelegraph.visible = false;
    this.scene.add(this.bossTelegraph);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
  }

  async load() {
    const [models, environment] = await Promise.all(['models', 'environment'].map(async name => {
      const response = await fetch(`${import.meta.env.BASE_URL}assets/${name}.json`);
      if (!response.ok) throw new Error(`Game art could not load (${response.status})`);
      return response.json();
    }));
    this.environment = environment;
    for (const [name, data] of Object.entries<ModelData>({ ...models, ...environment })) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
      const colors = new Float32Array(data.colors.length);
      for (let i = 0; i < data.colors.length; i += 3) {
        scratchColor.setRGB(data.colors[i]/255, data.colors[i+1]/255, data.colors[i+2]/255, THREE.SRGBColorSpace);
        colors[i] = scratchColor.r; colors[i+1] = scratchColor.g; colors[i+2] = scratchColor.b;
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geometry.setAttribute('aGlow', new THREE.Float32BufferAttribute(data.emissive, 1));
      geometry.setIndex(data.indices);
      geometry.computeBoundingSphere();
      geometry.computeBoundingBox();
      this.geometries.set(name, geometry);
    }
    this.buildWorld();
    this.ready = true;
  }

  private voxelMaterial() {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow;');
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
      shader.uniforms.uNightGlow = this.glowUniform;
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow; uniform float uNightGlow;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * diffuseColor.rgb * uNightGlow;');
    };
    material.customProgramCacheKey = () => 'deadline-voxel-glow-v2';
    return material;
  }

  private makeVehicle(car: Car) {
    const group = new THREE.Group();
    const material = this.voxelMaterial();
    const body = new THREE.Mesh(this.geometries.get(car.model)!, material);
    body.castShadow = true; body.receiveShadow = true;
    group.add(body);
    let turret: THREE.Group | undefined;
    if (car.kind === 'hero') {
      turret = new THREE.Group();
      for (let i = 0; i < 2; i++) {
        const barrel = new THREE.Mesh(this.geometries.get('turret')!, this.voxelMaterial());
        barrel.castShadow = true;
        turret.add(barrel);
      }
      turret.position.y = playerCar(car.model).roof;
      group.add(turret);
    }
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 6.3), new THREE.MeshBasicMaterial({ map: this.shadowTexture, transparent: true, opacity: 0.4, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    group.add(shadow);
    shadow.scale.set(car.radius / 1.65, car.kind === 'boss' ? 1.45 : 1, 1);
    const healthGroup = new THREE.Group();
    const health = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.22), new THREE.MeshBasicMaterial({ color: 0xffa297, depthTest: false }));
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.4), new THREE.MeshBasicMaterial({ color: 0x17232e, depthTest: false }));
    health.position.z = 0.01;
    healthGroup.add(bg, health);
    healthGroup.renderOrder = 10;
    this.scene.add(group, healthGroup);
    const view = { group, body, turret, shadow, health, healthGroup };
    this.vehicles.set(car.id, view);
    return view;
  }

  private makePickup(kind: SupplyType) {
    const group = new THREE.Group();
    const item = new THREE.Mesh(this.geometries.get(kind)!, this.voxelMaterial());
    item.scale.setScalar(1.35);
    item.castShadow = true;
    group.add(item);
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.3, 4), new THREE.MeshBasicMaterial({ color: SUPPLY_COLORS[kind], transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI/2;
    ring.rotation.z = Math.PI/4;
    ring.position.y = 0.08;
    group.add(ring);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 5, 4), new THREE.MeshBasicMaterial({ color: SUPPLY_COLORS[kind], transparent: true, opacity: 0.23, depthWrite: false }));
    beam.position.y = 2.5;
    group.add(beam);
    this.scene.add(group);
    return { group, item, ring };
  }

  private disposeView(group: THREE.Object3D, sharedGeometry = true) {
    group.traverse(object => {
      if (object instanceof THREE.Mesh) {
        if (!sharedGeometry || ![...this.geometries.values()].includes(object.geometry)) object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach(m => m.dispose());
      }
    });
    this.scene.remove(group);
  }

  reset() {
    this.particles = [];
    this.skidCount = 0; this.skidIndex = 0; this.skidMesh.count = 0;
    this.elapsed = 0; this.lastSkid = 0; this.lastSmoke = 0;
    this.shake = 0; this.flashTime = 0;
    for (const view of this.vehicles.values()) { this.disposeView(view.group); this.disposeView(view.healthGroup); }
    this.vehicles.clear();
    for (const view of this.pickupViews.values()) this.disposeView(view.group);
    this.pickupViews.clear();
    this.focus.set(0, 0, 0);
  }

  resize() {
    this.width = this.host.clientWidth;
    this.height = this.host.clientHeight;
    this.pixelScale = this.width < 600 ? 1 : 2;
    const w = Math.ceil(this.width / this.pixelScale), h = Math.ceil(this.height / this.pixelScale);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    const aspect = this.width / Math.max(1, this.height);
    const frustum = aspect < 0.8 ? 66 : 54;
    this.camera.left = -frustum * aspect / 2; this.camera.right = frustum * aspect / 2;
    this.camera.top = frustum / 2; this.camera.bottom = -frustum / 2;
    this.camera.updateProjectionMatrix();
  }

  aimAt(clientX: number, clientY: number) {
    const rect = this.host.getBoundingClientRect();
    this.mouse.set((clientX-rect.left)/rect.width*2-1, -(clientY-rect.top)/rect.height*2+1);
    this.ray.setFromCamera(this.mouse, this.camera);
    if (this.ray.ray.intersectPlane(this.plane, this.aimResult)) return { x: this.aimResult.x, z: this.aimResult.z };
    return null;
  }

  driveDirection(screenX: number, screenY: number) {
    return screenToDrive(screenX, screenY, this.cameraOffset);
  }

  animateMenuCarChange() { this.menuCarChange = 0.48; }

  project(x: number, z: number, y = 3) {
    const p = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (p.x+1)*this.width/2, y: (1-p.y)*this.height/2 };
  }

  onEvent(event: GameEvent) {
    const {x,z} = event;
    if (event.type === 'shot') {
      this.gunFlash.position.set(x, 2.6, z);
      this.gunFlash.rotation.set(0, event.angle || 0, Math.PI/4);
      this.flashTime = 0.055;
      this.shake = Math.max(this.shake, 0.065);
      this.emitParticles(x, 2.5, z, 3, [0xffeba5, 0xfac579], 5, 0.18, 0.12);
    }
    if (event.type === 'hit') this.emitParticles(x, 1.9, z, 8, [0xffdc93, 0xfab45a, 0xd9e6da], 7, 0.32, 0.13);
    if (event.type === 'collision') {
      this.shake = 0.5;
      this.emitParticles(x, 1, z, 13, [0xffdca4, 0xb9c2ca], 9, 0.5, 0.16);
    }
    if (event.type === 'explode' || event.type === 'gameover') {
      this.shake = 0.85;
      this.emitParticles(x, 1.6, z, 55, [0xffc56d, 0xed9360, 0xe4d7a1, 0x4b5663, 0x38434f], 16, 0.9, 0.32);
      this.emitParticles(x, 1.6, z, 16, [0x46515b, 0x53626c, 0x333e4a], 5, 1.6, 0.7, true);
    }
    if (event.type === 'pickup') this.emitParticles(x, 1.2, z, 16, [SUPPLY_COLORS[event.kind!]], 6, 0.65, 0.17);
  }

  private emitParticles(x: number, y: number, z: number, count: number, colors: number[], velocity: number, life: number, size: number, smoke = false) {
    for (let i = 0; i < count && this.particles.length < 780; i++) {
      const t = life*this.rng.range(0.6,1.2);
      this.particles.push({x,y,z,vx:this.rng.signed()*velocity,vy:this.rng.range(1,velocity*0.8),vz:this.rng.signed()*velocity,life:t,maxLife:t,size:size*this.rng.range(0.6,1.5),color:this.rng.pick(colors),smoke});
    }
  }

  render(sim: Simulation, dt: number) {
    if (!this.ready) return;
    const frozen = sim.phase === 'paused' || sim.phase === 'upgrade' || sim.phase === 'victory';
    const fxdt = frozen ? 0 : dt;
    this.elapsed += fxdt;
    this.cycleElapsed += fxdt;
    this.updateDayNight();
    this.updateCoast(this.elapsed);
    const t = this.elapsed;
    const p = sim.player;
    const isMenu = sim.phase === 'menu';
    if (isMenu) {
      this.menuCarChange = Math.max(0, this.menuCarChange - fxdt);
      // Center a turntable-scale car shot in portraits; frame it beside the garage on desktop.
      const portrait = this.width < this.height;
      this.focus.set(p.x - (portrait ? 0 : 4.5), 0, p.z + (portrait ? 0 : 4.5));
      p.heading = -Math.PI * 0.65 + Math.sin(t * 0.32) * 0.24;
      this.cameraOffset.set(12, 17, 12);
    } else {
      this.driveTarget.set(p.x + p.vx*0.32, 0, p.z + p.vz*0.32);
      this.focus.lerp(this.driveTarget, 1 - Math.exp(-dt * 5));
      this.cameraOffset.set(46, 64, 46);
    }
    this.shake *= Math.exp(-dt*12);
    this.lookTarget.copy(this.focus);
    if (isMenu && this.width < this.height) this.lookTarget.y -= 2.3;
    if (!frozen) {
      this.lookTarget.x += this.rng.signed()*this.shake;
      this.lookTarget.z += this.rng.signed()*this.shake;
    }
    const aspect = this.width / Math.max(1, this.height);
    const frustum = isMenu ? (this.width < this.height ? 32 : 22) : (aspect < 0.8 ? 66 : 54);
    this.camera.left = -frustum * aspect / 2;
    this.camera.right = frustum * aspect / 2;
    this.camera.top = frustum / 2;
    this.camera.bottom = -frustum / 2;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.lookTarget).add(this.cameraOffset);
    this.camera.lookAt(this.lookTarget);
    this.camera.updateMatrixWorld();
    const sunAngle = (this.timeOfDay.hours - 6) / 24 * Math.PI * 2;
    this.sun.position.set(this.focus.x + Math.cos(sunAngle) * 65, 38 + this.timeOfDay.daylight * 52, this.focus.z - 35);
    this.sun.target.position.copy(this.focus);
    this.heroLight.position.set(p.x,isMenu ? 6 : 3,p.z);
    this.heroLight.color.setHex(isMenu ? 0xc6f564 : 0x7ddac0);
    this.heroLight.distance = isMenu ? 52 : 10;
    this.heroLight.intensity = isMenu ? 90 : (sim.boosting ? 45 : 20) * (1 - this.timeOfDay.daylight * 0.75);
    const forwardX = Math.sin(p.heading), forwardZ = Math.cos(p.heading);
    this.headlights.position.set(p.x + forwardX * 2.4, 1.1, p.z + forwardZ * 2.4);
    this.headlights.target.position.set(p.x + forwardX * 11, 0, p.z + forwardZ * 11);
    this.headlights.intensity = sim.phase === 'gameover' ? 0 : 15 + (1 - this.timeOfDay.daylight) * 100;
    if (this.litArea.distanceToSquared(this.focus) > 16) {
      this.litArea.copy(this.focus);
      this.lampPositions.sort((a, b) => a.distanceToSquared(this.focus) - b.distanceToSquared(this.focus));
      this.streetLights.forEach((light, i) => light.position.copy(this.lampPositions[i]));
    }
    const active = isMenu ? [p] : [p, ...sim.enemies];
    const ids = new Set(active.map(car => car.id));
    for (const [id, view] of this.vehicles) {
      if (!ids.has(id)) { this.disposeView(view.group); this.disposeView(view.healthGroup); this.vehicles.delete(id); }
    }
    for (const car of active) {
      const view = this.vehicles.get(car.id) || this.makeVehicle(car);
      view.body.geometry = this.geometries.get(car.model)!;
      const changeProgress = isMenu && this.menuCarChange > 0 ? this.menuCarChange / 0.48 : 0;
      const transition = 1 - changeProgress;
      view.group.position.set(car.x + changeProgress * 3.4, 0.08, car.z);
      view.group.rotation.y = car.heading + changeProgress * 0.28;
      view.group.scale.setScalar(isMenu ? 1.7 + Math.sin(transition * Math.PI) * 0.22 : 1);
      const motion = Math.min(1,Math.hypot(car.vx,car.vz)/25);
      view.body.rotation.x = sim.boosting && car.kind === 'hero' ? -0.025 : 0;
      view.body.position.y = Math.sin(t*22)*motion*0.018;
      view.body.material.emissive.setHex(car.hitTimer > 0 && Math.floor(t*20)%2 === 0 ? 0x784e49 : 0x000000);
      if (view.turret) {
        view.turret.position.y = sim.carDefinition.roof;
        view.turret.rotation.y = sim.gunAngle - car.heading;
        const twin = Boolean(sim.upgradeTiers.twin);
        view.turret.children.forEach((barrel, i) => {
          barrel.visible = i === 0 || twin;
          barrel.position.x = twin ? (i === 0 ? -0.48 : 0.48) : 0;
          barrel.scale.set(twin ? 0.7 : 1, 1 + (sim.turretTier - 1) * 0.025, 1 + (sim.upgradeTiers.gun ?? 0) * 0.09);
        });
      }
      view.healthGroup.visible = car.kind !== 'hero' && car.health < car.maxHealth;
      view.healthGroup.position.set(car.x, car.kind === 'boss' ? 5.7 : car.kind === 'transport' ? 4.5 : 3.5,car.z);
      view.healthGroup.quaternion.copy(this.camera.quaternion);
      view.health.scale.x = Math.max(0.01,car.health/car.maxHealth);
    }
    const boss = sim.boss;
    const chargeWarning = sim.bossState === 'chargeWarning';
    const volleyWarning = sim.bossState === 'volleyWarning';
    this.bossTelegraph.visible = Boolean(boss && (chargeWarning || volleyWarning));
    if (boss) {
      this.bossTelegraph.position.set(boss.x, 0.16, boss.z);
      this.bossTelegraph.rotation.y = sim.bossAngle;
      const spreads = boss.health <= boss.maxHealth / 2 ? [-0.3, -0.15, 0, 0.15, 0.3] : [-0.2, 0, 0.2];
      this.bossTelegraph.children.forEach((object, i) => {
        const lane = object as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
        lane.visible = i === 0 ? chargeWarning : volleyWarning && i <= spreads.length;
        const angle = i === 0 ? 0 : spreads[i - 1] ?? 0;
        const length = i === 0 ? 17 : 31;
        lane.position.set(Math.sin(angle) * length, 0, Math.cos(angle) * length);
        lane.rotation.set(-Math.PI / 2, 0, angle);
        lane.material.opacity = 0.28 + Math.sin(t * 15) * 0.1;
      });
    }
    const closest = [...sim.enemies].sort((a,b)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z));
    this.sirenLights.forEach((light,i)=>{
      const car = closest[i];
      if (car) {
        light.position.set(car.x,2.6,car.z);
        light.color.setHex(Math.sin(t*15+i*2)>0 ? 0xff4971 : 0x5a96ff);
        light.intensity = (42 + Math.sin(t*30+i)*15) * (1 - this.timeOfDay.daylight * 0.5);
      } else light.intensity = 0;
    });
    const pickupIds = new Set(sim.pickups.map(item=>item.id));
    for (const [id,view] of this.pickupViews) if (!pickupIds.has(id)) { this.disposeView(view.group); this.pickupViews.delete(id); }
    for (const item of isMenu ? [] : sim.pickups) {
      let view = this.pickupViews.get(item.id);
      if (!view) { view = this.makePickup(item.kind); this.pickupViews.set(item.id,view); }
      view.group.position.set(item.x,0,item.z);
      view.item.position.y = 0.75 + Math.sin(t*2.7+item.id)*0.28;
      view.item.rotation.y = t*0.65+item.id;
      (view.ring.material as THREE.MeshBasicMaterial).opacity = 0.45+Math.sin(t*3+item.id)*0.13;
    }
    this.flashTime = Math.max(0,this.flashTime-fxdt);
    this.gunFlash.visible = this.flashTime>0;
    const speed = Math.hypot(p.vx,p.vz);
    if (sim.phase === 'playing' && (sim.drifting || sim.boosting) && speed>8 && t-this.lastSkid>0.035) {
      this.lastSkid=t;
      for (const side of [-1,1]) {
        const x=p.x + Math.cos(p.heading)*side*1.15-Math.sin(p.heading)*1.65;
        const z=p.z - Math.sin(p.heading)*side*1.15-Math.cos(p.heading)*1.65;
        matrixHelper.position.set(x,0.035,z);
        matrixHelper.rotation.set(0,p.heading,0);
        matrixHelper.scale.set(0.22,0.012,0.65);
        matrixHelper.updateMatrix();
        this.skidMesh.setMatrixAt(this.skidIndex,matrixHelper.matrix);
        this.skidIndex=(this.skidIndex+1)%1200;
        this.skidCount=Math.min(1200,this.skidCount+1);
        this.emitParticles(x,0.25,z,1,[0x89939c],1,0.45,0.24,true);
      }
      this.skidMesh.count=this.skidCount;
      this.skidMesh.instanceMatrix.needsUpdate=true;
    }
    if (sim.phase==='playing' && t-this.lastSmoke>0.12 && (p.health<35 || sim.boosting)) {
      this.lastSmoke=t;
      const x=p.x-Math.sin(p.heading)*2.5,z=p.z-Math.cos(p.heading)*2.5;
      this.emitParticles(x,0.7,z,2,sim.boosting?[0xa6eaf0,0x70b9e0]:[0x56616b,0x7a8289],2,0.6,0.3,true);
    }
    this.particles=this.particles.filter(q=>q.life>0);
    this.particles.forEach((q,i)=>{
      q.life-=fxdt;
      q.x+=q.vx*fxdt; q.z+=q.vz*fxdt; q.y+=q.vy*fxdt;
      q.vy-= (q.smoke ? -0.3 : 20)*fxdt;
      q.vx*=Math.exp(-fxdt*2); q.vz*=Math.exp(-fxdt*2);
      if(q.y<0.1){q.y=0.1;q.vy=Math.abs(q.vy)*0.3;}
      const progress=clamp(q.life/q.maxLife,0,1);
      const size=q.size*(q.smoke?1.8-progress:Math.min(1,progress*4));
      matrixHelper.position.set(q.x,q.y,q.z);
      matrixHelper.rotation.set(q.smoke?0:q.life*4,q.life*2,0);
      matrixHelper.scale.setScalar(size);
      matrixHelper.updateMatrix();
      this.particleMesh.setMatrixAt(i,matrixHelper.matrix);
      this.particleMesh.setColorAt(i,scratchColor.setHex(q.color));
    });
    this.particleMesh.count=this.particles.length;
    this.particleMesh.instanceMatrix.needsUpdate=true;
    if(this.particleMesh.instanceColor)this.particleMesh.instanceColor.needsUpdate=true;
    this.bulletMesh.count=Math.min(120,sim.bullets.length);
    sim.bullets.slice(0,120).forEach((b,i)=>{
      matrixHelper.position.set(b.x,b.enemy ? 3.5 : sim.carDefinition.roof + 0.5,b.z);
      matrixHelper.rotation.set(0,Math.atan2(b.vx,b.vz),0);
      matrixHelper.scale.set(b.enemy ? 0.5 : 0.13, b.enemy ? 0.5 : 0.13, b.enemy ? 1 : 1.35 + (sim.upgradeTiers.gun ?? 0) * 0.25);
      matrixHelper.updateMatrix();
      this.bulletMesh.setMatrixAt(i,matrixHelper.matrix);
      this.bulletMesh.setColorAt(i, scratchColor.setHex(b.enemy ? 0xff5d49 : b.pierce ? 0x8de9ff : 0xffffff));
    });
    this.bulletMesh.instanceMatrix.needsUpdate=true;
    if (this.bulletMesh.instanceColor) this.bulletMesh.instanceColor.needsUpdate = true;
    this.updateOcclusion(p,dt,isMenu);
    this.renderer.render(this.scene,this.camera);
  }

  private updateOcclusion(player: Car, dt: number, isMenu: boolean) {
    for (const building of this.buildings) {
      const b=building.data;
      // A point between the hero and camera at roof height: its footprint predicts occlusion.
      const roofX=player.x+b.height*this.cameraOffset.x/this.cameraOffset.y;
      const roofZ=player.z+b.height*this.cameraOffset.z/this.cameraOffset.y;
      const blocking=!isMenu && Math.abs(roofX-b.x)<b.hx+2.2 && Math.abs(roofZ-b.z)<b.hz+2.2;
      for (const material of building.materials) {
        const target=blocking?0.22:1;
        const value=material.opacity+(target-material.opacity)*(1-Math.exp(-dt*10));
        const transparent=value<0.995;
        if(material.transparent!==transparent){material.transparent=transparent;material.needsUpdate=true;}
        material.opacity=transparent?value:1;
        material.depthWrite=!transparent;
      }
    }
  }

  private buildWorld() {
    // Continue land underneath the scenery beyond the last driveable boulevard.
    const landWest = -WORLD_LIMIT - 72;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(COAST_X - landWest,(WORLD_LIMIT + 72) * 2),new THREE.MeshLambertMaterial({color:0x303c4d}));
    floor.rotation.x=-Math.PI/2; floor.position.x=(COAST_X + landWest) / 2; floor.receiveShadow=true;
    this.scene.add(floor);
    const ground = new Batch(), paint = new Batch();
    // Road paint is laid down in large quiet clusters, never per-pixel noise.
    for (const street of STREETS) {
      for(let d=-WORLD_LIMIT;d<WORLD_LIMIT;d+=6){
        if(STREETS.some(s=>Math.abs(d-s)<10))continue;
        paint.add(street,0.025,d,0.14,0.025,2.6,0x939083);
        paint.add(d,0.025,street,2.6,0.025,0.14,0x939083);
      }
      for(const cross of STREETS){
        for(const side of [-1,1])for(let i=-5;i<=5;i+=2){
          paint.add(street+i,0.03,cross+side*10,0.9,0.03,2.4,0x9da5a5);
          paint.add(street+side*10,0.03,cross+i,2.4,0.03,0.9,0x9da5a5);
        }
      }
    }
    // Stitched asphalt repairs, drains and utility covers.
    for(let i=0;i<155;i++){
      const street=this.rng.pick(STREETS),d=this.rng.range(-WORLD_LIMIT+4,WORLD_LIMIT-4);
      const vertical=this.rng.chance(0.5);
      const x=vertical?street+this.rng.signed()*5:d,z=vertical?d:street+this.rng.signed()*5;
      ground.add(x,0.012,z,this.rng.range(1.5,4),0.014,this.rng.range(2,6),this.rng.pick([0x2d3949,0x344152,0x374454]));
      if(i%5===0){
        paint.add(x,0.03,z,1.1,0.035,1.1,0x56606a);
        for(let j=-1;j<=1;j++)paint.add(x+j*0.25,0.055,z,0.08,0.02,0.75,0x293443);
      }
    }
    for(const district of this.world.districts){
      const {x,z,kind}=district;
      const hx = district.halfX ?? 18, hz = district.halfZ ?? 18;
      ground.add(x,0.12,z,hx*2,0.24,hz*2,0x71767d);
      ground.add(x,0.25,z,hx*2-2.5,0.08,hz*2-2.5,kind==='park'?0x4d6f65:0x5b626d);
      for(const side of [-1,1]){
        for(let i=-hx+2;i<hx;i+=4) ground.add(x+i,0.27,z+side*(hz-1),0.08,0.015,1.7,0x545c68);
        for(let i=-hz+2;i<hz;i+=4) ground.add(x+side*(hx-1),0.27,z+i,1.7,0.015,0.08,0x545c68);
        this.lamp(x+side*(hx-2),z-hz+2,side);
        this.lamp(x+side*(hx-2),z+hz-2,side);
      }
      if (hx < 18 || hz < 18) {
        if (x < 124) {
          this.addProp('hydrant',x-hx+2,z+hz-3,0.9,1.4,0.9);
          this.addProp('newsbox',x+hx-2,z+hz-3,1.2,1.8,1.1);
          this.addProp('bench',x,z+hz-1.5,3.6,1.7,1.3);
        }
        continue;
      }
      if(kind==='park')this.park(ground,x,z);
      if(kind==='gas')this.gasStation(paint,x,z);
      if(kind==='diner'){
        this.parking(paint,x,z-12,26,6);
        for(const side of [-1,1]){
          this.addProp('planter',x+side*14,z-9,1.8,2.2,1.8);
          this.tree(x+side*14,z-12,6.5);
        }
      }
      if(kind==='garage'){
        this.parking(paint,x,z+12,24,5);
        this.addProp('dumpster',x-10,z+10,3.4,2.3,2.4);
        this.addProp('crate',x-5.8,z+10,2,2,2);
        this.addProp('crate',x-3.4,z+11,1.6,1.6,1.6,0.12);
      }
      if(kind==='city'){
        const treePosition = [[17, 6], [-17, 6], [6, 17], [6, -17]].find(([dx, dz]) =>
          !pointBlocked(x + dx, z + dz, this.world.obstacles, 1.7));
        if (treePosition && this.rng.chance(0.7)) this.tree(x + treePosition[0], z + treePosition[1], this.rng.range(6.5, 8.5));
        const containerPosition = [[13, -13], [-13, 13], [13, 13], [-13, -13]].find(([dx, dz]) =>
          !pointBlocked(x + dx, z + dz, this.world.obstacles, 3));
        if (containerPosition) this.addProp('container', x + containerPosition[0], z + containerPosition[1], 3.3, 2.9, 5);
      }
    }
    for(const b of this.world.buildings){
      if(b.edge && b.style !== 'lighthouse'){
        ground.add(b.x,0.12,b.z,b.hx*2+2,0.24,b.hz*2+2,0x71767d);
        ground.add(b.x,0.25,b.z,b.hx*2+1,0.08,b.hz*2+1,0x5b626d);
      }
      this.building(b);
    }
    this.buildLandEdges(ground, paint);
    this.buildEdgeGardens(ground, paint);
    this.buildCoast(ground, paint);
    ground.build(this.scene,false,false);
    paint.build(this.scene,false,false);
    this.nightReflections = this.reflectionBatch.build(this.scene,true,false);
    if (this.nightReflections) {
      const material = this.nightReflections.material as THREE.MeshBasicMaterial;
      material.transparent = true; material.opacity = 0; material.depthWrite = false;
    }
    for (const car of PARKED_CARS) this.addParkedCar(car.x, car.z, car.heading);
    this.buildPropInstances();
  }

  setTimeOfDay(hours: number | null) {
    this.timeOverride = hours === null ? null : ((hours % 24) + 24) % 24;
    this.updateDayNight();
  }

  private updateDayNight() {
    this.timeOfDay = timeAt(this.cycleElapsed, this.timeOverride);
    const { daylight, hours } = this.timeOfDay;
    const night = 1 - daylight;
    const twilight = Math.max(0, 1 - Math.min(Math.abs(hours - 6.5), Math.abs(hours - 19.5)) / 2.5);
    const sky = new THREE.Color(0x192b40).lerp(new THREE.Color(0x80a4b1), daylight);
    sky.lerp(new THREE.Color(0x987d8b), twilight * 0.45);
    (this.scene.background as THREE.Color).copy(sky);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(sky); fog.near = 150 + daylight * 60; fog.far = 265 + daylight * 100;
    this.sun.color.setHex(0xb5c7ef).lerp(new THREE.Color(0xffe3bc), daylight).lerp(new THREE.Color(0xffb88b), twilight * 0.65);
    this.sun.intensity = 0.48 + daylight * 1.4;
    this.sun.shadow.intensity = 0.5 + daylight * 0.22;
    this.hemisphere.color.setHex(0x91a5d4).lerp(new THREE.Color(0xc2dbe6), daylight);
    this.hemisphere.groundColor.setHex(0x273e50).lerp(new THREE.Color(0x687c79), daylight);
    this.hemisphere.intensity = 1.18 + daylight * 0.55;
    this.glowUniform.value = 0.14 + night * 1.55;
    for (const light of this.streetLights) light.intensity = 12 + night * 160;
    if (this.nightReflections) (this.nightReflections.material as THREE.MeshBasicMaterial).opacity = night * 0.28;
    for (const water of this.waterMaterials) water.material.color.setHex(water.night).lerp(scratchColor.setHex(water.day), daylight);
    if (this.foam) (this.foam.material as THREE.MeshBasicMaterial).color.setHex(0x81b5bd).lerp(scratchColor.setHex(0xc1e6d6), daylight);
    if (this.beacon) this.beacon.visible = daylight < 0.72;
    if (this.beaconLight) this.beaconLight.intensity = night * 180;
  }

  private oceanPlane(x: number, z: number, width: number, depth: number, day: number, night: number, y: number) {
    const material = new THREE.MeshBasicMaterial({ color: day });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.waterMaterials.push({ material, day, night });
  }

  private buildLandEdges(ground: Batch, paint: Batch) {
    const wallHeight = LAND_EDGE_WALL_HEIGHT;
    const brickColors = [0x8b665b, 0x947362, 0x7c6861];
    const localBox = edgeBox;
    for (const [sideIndex, edge] of LAND_EDGES.entries()) {
      const masonry = new Batch(), metal = new Batch();
      // A continuous sidewalk and enclosed courtyards join the houses to the boulevard.
      localBox(ground,edge,0,3,0.12,WORLD_LIMIT*2,0.24,12,0x737a76);
      localBox(ground,edge,0,27,0.09,WORLD_LIMIT*2,0.18,38,0x596361);
      for (let along = -150; along <= 150; along += 5) {
        localBox(paint,edge,along,-1,0.25,0.08,0.025,4,0x92958a);
      }
      // Gate openings line up with the streets, and end at locked ironwork.
      const gateHalf = 5.1;
      const intervals: [number,number][] = [];
      let cursor = -WORLD_LIMIT;
      for (const street of STREETS) {
        intervals.push([cursor,street-gateHalf]);
        cursor = street+gateHalf;
      }
      intervals.push([cursor,WORLD_LIMIT]);
      for (const [index,[start,end]] of intervals.entries()) {
        const width = end-start, center = (start+end)/2;
        const color = brickColors[(index+sideIndex)%brickColors.length];
        const h = wallHeight + (index%3 === 0 ? 0.45 : 0);
        localBox(masonry,edge,center,0.8,h/2,width,h,1.6,color);
        localBox(masonry,edge,center,0.8,0.46,width,0.92,2.05,0x626d6c);
        localBox(masonry,edge,center,0.8,h+0.08,width+0.12,0.28,1.95,0xb0ac95);
        // Coherent brick courses and staggered joints break up the long street face.
        for (let row = 0,y = 1.1; y < h-0.2; y += 0.55,row++) {
          for (const face of [-0.04,1.64]) {
            localBox(masonry,edge,center,face,y,width,0.055,0.06,0x665b56);
            for (let a = start+0.7+(row%2)*0.85; a < end-0.2; a += 1.8) {
              localBox(masonry,edge,a,face,y+0.24,0.065,0.45,0.065,0x77665a);
            }
          }
        }
        for (let a = start+5; a < end-2; a += 8.5) {
          localBox(masonry,edge,a,0.6,h/2,1.05,h+0.5,2.1,0x9b8873);
          localBox(masonry,edge,a,0.6,h+0.42,1.35,0.3,2.35,0xb6b19c);
        }
        // Raised planting beds, drainpipes and bins make each court an occupied place.
        if (width > 12) {
          const planter = landEdgePoint(edge,center,5.5);
          this.addProp('planter',planter.x,planter.z,2.6,2.2,2.6);
          if (index%2 === 0) {
            const bin = landEdgePoint(edge,center+5,5.5);
            this.addProp('dumpster',bin.x,bin.z,2.4,2.1,1.8,edge.heading);
          }
        }
      }
      for (const [index,street] of STREETS.entries()) {
        // Heavy gate piers, stone lintel and a solid threshold match the collision plane.
        for (const side of [-1,1]) {
          const a = street+side*(gateHalf+0.25);
          localBox(masonry,edge,a,0.8,3.05,1.5,6.1,2.5,0x9d8c75);
          localBox(masonry,edge,a,0.8,6.2,1.85,0.3,2.85,0xc1b69b);
          localBox(masonry,edge,a,0.8,6.48,0.85,0.25,1.65,0x6c7771);
        }
        localBox(masonry,edge,street,0.8,5.9,gateHalf*2,0.55,2.2,0x9b8c76);
        localBox(masonry,edge,street,0.8,0.17,gateHalf*2,0.34,2.3,0x969b8b);
        // Two closed gate leaves: square pickets, diagonal braces and forged tips.
        for (let a = street-gateHalf+0.35; a < street+gateHalf; a += 0.5) {
          localBox(metal,edge,a,0.65,2.8,0.11,5.1,0.18,0x354b50);
          localBox(metal,edge,a,0.65,5.4,0.2,0.3,0.25,0x7f9490);
        }
        for (const y of [0.55,1.35,4.45,5.15]) localBox(metal,edge,street,0.65,y,gateHalf*2,0.13,0.22,0x617a7b);
        for (const side of [-1,1]) {
          for (let step = 0; step < 15; step++) {
            localBox(metal,edge,street+side*(0.3+step*0.31),0.52,0.9+step*0.23,0.4,0.19,0.18,0x526d70);
          }
        }
        localBox(metal,edge,street,0.44,2.7,0.24,5.1,0.25,0x83948c);
        localBox(metal,edge,street,0.28,2.7,0.6,0.45,0.35,0xb49a6a);
        // A striped end marker is visible as the driver approaches the wall.
        for (let stripe = 0; stripe < 8; stripe++) {
          localBox(paint,edge,street-4.4+stripe*1.25,-2.1,0.265,0.72,0.03,0.6,stripe%2 ? 0x424e4f : 0xc3ae78);
        }
        const lamp = landEdgePoint(edge,street+6.8,3.2);
        this.lamp(lamp.x,lamp.z,index%2 ? 1 : -1);
        // The label belongs to the locked court, mounted above each street end.
        const texture = canvasTexture(128,32,ctx=>{
          ctx.fillStyle='#334b50';ctx.fillRect(0,0,128,32);
          ctx.fillStyle='#d5ccaa';ctx.font='bold 13px monospace';ctx.textAlign='center';
          ctx.fillText('NO THROUGH ROAD',64,13);
          ctx.font='10px monospace';ctx.fillText(`${edge.side.toUpperCase()} COURT ${String(index+1).padStart(2,'0')}`,64,26);
        });
        const label = new THREE.Mesh(new THREE.PlaneGeometry(5,1.2),new THREE.MeshBasicMaterial({map:texture}));
        localBox(metal,edge,street,-0.9,5.45,5.3,1.4,0.2,0x354b50);
        const signPoint = landEdgePoint(edge,street,-1.02);
        label.position.set(signPoint.x,5.45,signPoint.z);label.rotation.y=edge.heading;this.scene.add(label);
      }
      masonry.build(this.scene);
      metal.build(this.scene);
    }
  }

  private buildEdgeGardens(ground: Batch, paint: Batch) {
    const planting = new Batch(), timber = new Batch();
    const flowers = [0xcb927a,0xd9b369,0xb7adcd,0xdebd9e];
    for (const [index,lot] of (this.world.edgeLots ?? []).entries()) {
      if (lot.kind === 'homes') continue;
      const { edge, along, kind } = lot;
      const box = (batch: Batch, offset: number, outward: number, y: number,
        width: number, height: number, depth: number, color: number) =>
        edgeBox(batch,edge,along+offset,outward,y,width,height,depth,color);
      const prop = (name: string, offset: number, outward: number, width: number, height: number, depth: number, turn = 0) => {
        const point = landEdgePoint(edge,along+offset,outward);
        this.addProp(name,point.x,point.z,width,height,depth,edge.heading+turn);
      };
      const tree = (offset: number, outward: number, height: number) => {
        const point = landEdgePoint(edge,along+offset,outward);
        this.tree(point.x,point.z,height);
      };
      const hedge = (offset: number, outward: number, width: number, depth: number) => {
        box(planting,offset,outward,0.8,width,1.0,depth,0x416952);
        box(planting,offset+0.12,outward,1.36,width-0.25,0.28,depth-0.22,0x789267);
      };
      const flowerBed = (offset: number, outward: number, tint: number) => {
        box(timber,offset,outward,0.55,4.5,0.55,5.2,0x8f7b60);
        box(ground,offset,outward,0.86,4.05,0.08,4.75,0x4d4b39);
        for (const x of [-1.25,0,1.25]) for (const z of [-1.5,0,1.5]) {
          box(planting,offset+x,outward+z,1.1,0.48,0.48,0.55,0x5d8152);
          box(planting,offset+x,outward+z,1.45,0.78,0.25,0.65,tint);
          box(planting,offset+x+0.1,outward+z,1.6,0.3,0.12,0.3,0xe0c988);
        }
      };
      // Each former housing plot becomes a complete, bounded neighborhood space.
      box(ground,0,28.5,0.23,18.2,0.26,44.5,0x89947e);
      box(ground,0,28.5,0.4,16.8,0.1,43.1,kind === 'square' ? 0xaaa48e : 0x58795d);
      box(ground,0,27.5,0.48,2.4,0.08,43,0xb6b09a);
      for (const side of [-1,1]) {
        // Low rails separate the plots without filling the skyline again.
        for (let outward = 9; outward <= 49; outward += 5) {
          box(timber,side*8.65,outward,1.0,0.28,1.5,0.28,0x6b7a68);
        }
        for (const height of [0.85,1.5]) box(timber,side*8.65,29,height,0.14,0.12,40,0x8b9981);
      }
      const lamp = landEdgePoint(edge,along+6.5,17);
      this.lamp(lamp.x,lamp.z,index%2 ? 1 : -1);

      if (kind === 'garden') {
        // Flower courts: paired beds, a broad cross path and an open wooden pergola.
        box(ground,0,25,0.5,16.5,0.08,2.5,0xb6b09a);
        for (const side of [-1,1]) {
          flowerBed(side*4.8,17,flowers[(index+(side+1)/2)%flowers.length]);
          flowerBed(side*4.8,31,flowers[(index+2)%flowers.length]);
          hedge(side*6,44,4,3.2);
          prop('bench',side*4.7,24.7,3.5,1.6,1.2,Math.PI/2);
        }
        for (const x of [-4,4]) for (const z of [37,45]) {
          box(timber,x,z,2.7,0.45,4.5,0.45,0x947b58);
        }
        for (const x of [-4,4]) box(timber,x,41,5.0,0.55,0.4,9,0xb49a6e);
        for (let z = 36.5; z < 46; z += 1.25) box(timber,0,z,5.35,9.2,0.25,0.38,0xb9a378);
        hedge(-4,40,1.8,3.4);
        prop('bench',0,42,4,1.7,1.3);
        tree(5.3,39,7.5);
      } else if (kind === 'allotment') {
        // Community beds alternate leafy crops and timber tomato trellises.
        box(ground,0,28,0.46,15.5,0.1,40,0x9b9578);
        box(ground,0,28,0.53,2.1,0.06,40,0xb7b099);
        for (const side of [-1,1]) for (let row = 0; row < 4; row++) {
          const outward = 13+row*7.3;
          box(timber,side*4.8,outward,0.75,5.1,0.65,5.1,0x9b7d57);
          box(ground,side*4.8,outward,1.1,4.5,0.1,4.5,0x544c37);
          for (const x of [-1.35,0,1.35]) for (const z of [-1.3,1.3]) {
            box(planting,side*4.8+x,outward+z,1.5,0.9,0.65,1.1,row%2 ? 0x75965d : 0x4a7959);
            box(planting,side*4.8+x,outward+z,1.87,0.5,0.15,0.65,0x9eae72);
            if (row%2) box(planting,side*4.8+x,outward+z+0.4,1.65,0.35,0.35,0.35,0xc38b61);
          }
          if (row%2 === 0) {
            for (const x of [-2,2]) box(timber,side*4.8+x,outward,2.2,0.14,2.4,0.16,0xab936c);
            for (const height of [1.9,2.9]) box(timber,side*4.8,outward,height,4.2,0.13,0.15,0xb5a07d);
          }
        }
        // A modest timber toolshed belongs to the garden, with no shop signage.
        box(timber,4.8,44,1.85,5.3,3.0,4.7,0x8a9373);
        for (let x = 2.6; x <= 7.1; x += 0.65) {
          box(timber,x,41.6,1.9,0.09,2.8,0.12,0x6b7f68);
        }
        box(timber,4,41.5,1.7,1.45,2.7,0.2,0x3f665d);
        box(timber,6.2,41.5,2.4,1.4,1.05,0.2,0xc1bc9e);
        box(timber,6.2,41.35,2.4,1.1,0.78,0.16,0x6f9997);
        for (let x = -2.9; x <= 2.9; x += 0.4) {
          box(timber,4.8+x,44,3.7+(2.9-Math.abs(x))*0.22,0.45,0.25,5.3,0x5a7377);
        }
        prop('crate',-4.8,42,1.8,1.4,1.8);
        box(timber,-4.7,45.5,1.2,1.6,1.65,1.6,0x587f85);
        box(timber,-4.7,45.5,2.1,1.7,0.15,1.7,0x91aaa0);
        prop('bench',0,46,3.4,1.5,1.2);
      } else if (kind === 'square') {
        // Small fountain plazas add a different silhouette and a place to sit.
        box(ground,0,25,0.5,16.5,0.08,7,0xc0b99f);
        for (let z = 9; z <= 49; z += 3.5) box(paint,0,z,0.47,16.2,0.025,0.07,0x8f9385);
        prop('fountain',0,25,6.3,2.5,6.3);
        for (const side of [-1,1]) {
          prop('bench',side*5.7,25,3.8,1.7,1.3,side*Math.PI/2);
          hedge(side*5.8,12,4.3,2.5);
          hedge(side*5.8,46,4.3,2.5);
        }
        prop('umbrella',0,39,6.2,4.9,6.2);
        box(timber,0,39,1.4,3.3,0.25,2.5,0xb08c60);
        for (const side of [-1,1]) box(timber,side*2.8,39,0.9,0.8,0.18,3,0x8f795b);
        tree(-5.6,38,9);
        prop('newsbox',5.9,39,1.1,1.7,1);
      } else {
        // Tree groves keep open grass between loose clusters and stepping stones.
        box(ground,0,27,0.48,2.4,0.08,40,0x668365);
        for (let z = 10; z <= 48; z += 3.4) box(ground,Math.sin(z*0.19)*1.8,z,0.56,1.8,0.15,1.7,0xa9ae96);
        for (const [x,z,height] of [[-5.2,15,8.5],[5.5,21,10],[-5.5,31,11],[5.3,40,9.5],[-4.5,46,8]]) tree(x,z,height);
        prop('bench',-4.5,24,3.5,1.6,1.2,Math.PI/2);
        prop('bench',4.8,32,3.5,1.6,1.2,-Math.PI/2);
        hedge(5.2,12,3,2.2);
        flowerBed(-4.8,38,flowers[index%flowers.length]);
      }
    }
    planting.build(this.scene);
    timber.build(this.scene);
  }

  private floatingProp(name: string, x: number, z: number, width: number, height: number, depth: number, heading = 0) {
    const geometry = this.geometries.get(name)!;
    const bounds = geometry.boundingBox!, size = bounds.getSize(new THREE.Vector3());
    const mesh = new THREE.Mesh(geometry, this.voxelMaterial());
    mesh.scale.set(width / size.x, height / size.y, depth / size.z);
    mesh.position.set(x, 0.05 - bounds.min.y * mesh.scale.y, z);
    mesh.rotation.y = heading; mesh.castShadow = true; mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.floaters.push({ mesh, base: mesh.position.y, phase: this.rng.range(0, Math.PI * 2) });
  }

  private buildCoast(ground: Batch, paint: Batch) {
    // Color shelves, moving stepped crests and a narrow wet strand create depth without textures.
    this.oceanPlane(WATER_X + 220, 0, 440, 900, 0x245675, 0x102b43, -0.15);
    this.oceanPlane(WATER_X + 31, 0, 62, 740, 0x2b7189, 0x193d55, -0.12);
    this.oceanPlane(WATER_X + 10, 0, 20, 740, 0x398d99, 0x245569, -0.09);
    this.oceanPlane(WATER_X + 2.5, 0, 5, 740, 0x6aa8a3, 0x3e7581, -0.06);
    ground.add(151, 0.13, 0, 10, 0.26, 344, 0x999b8e);
    ground.add(161, 0.035, 0, 6, 0.12, 344, 0xb6a98a);
    ground.add(163, -0.015, 0, 2, 0.055, 344, 0x829a8e);
    // The visible stone seawall is exactly the collision shoreline.
    ground.add(COAST_X + 1.8, 0.44, 0, 3.6, 0.88, 344, 0x78868a);
    ground.add(COAST_X + 1.8, 0.96, 0, 3.85, 0.16, 344, 0xaeb3a4);
    for (let z = -168; z <= 168; z += 5) ground.add(COAST_X + 1.8, 0.49, z, 3.65, 0.05, 0.09, 0x566770);
    for (let z = -148; z <= 148; z += 18) {
      this.lamp(153, z, -1);
      this.addProp('bollard',155,z+5,0.7,1.3,0.7);
      this.addProp('bench',151,z+8,3.6,1.6,1.3,Math.PI/2);
      if (Math.abs(z) > 42) this.addProp('umbrella',161,z+4,4,3.7,4);
    }
    // Two working timber piers, with pylons, ropes, stacks of cargo and moored fishing boats.
    for (const pierZ of [-22, 63]) {
      ground.add(176, 0.86, pierZ, 39, 0.65, 7.6, 0x786f61);
      for (let x = 158; x < 196; x += 1.5) ground.add(x, 1.2, pierZ, 0.12, 0.04, 7.6, 0xb1a082);
      for (let x = 160; x <= 194; x += 6) for (const side of [-1, 1]) {
        ground.add(x, 0.35, pierZ+side*3.3, 0.65, 4, 0.65, 0x555953);
        ground.add(x, 2.25, pierZ+side*3.3, 0.95, 0.18, 0.95, 0xb3a68c);
        if (x > 164) ground.add(x-3, 1.9, pierZ+side*3.3, 6, 0.14, 0.12, 0xb5ae99);
      }
      this.addProp('crate',178,pierZ+1.8,2.1,2.1,2.1);
      this.addProp('fishing_net',184,pierZ+1.4,3.6,1.7,2.4);
      this.floatingProp('boat_fishing',181,pierZ-7,3.8,4.5,9.5,Math.PI/2);
      this.floatingProp('boat_fishing',191,pierZ+7,3.2,3.8,8.3,-Math.PI/2+0.1);
    }
    // Lighthouse on a stepped breakwater, a recognizable beacon at the harbor entrance.
    ground.add(171, 0.38, -70, 25, 1.2, 12, 0x596c71);
    ground.add(176, 0.58, -70, 15, 1.5, 16, 0x6d7a7b);
    ground.add(174, 0.8, -70, 10, 1.8, 10, 0x95998a);
    for (let i = 0; i < 15; i++) {
      const x = 170 + this.rng.range(0,8), z = -82 + this.rng.range(0,25);
      ground.add(x,0.1,z,this.rng.range(1,3),this.rng.range(0.6,1.2),this.rng.range(1,2.5),0x66767b);
    }
    this.beacon = new THREE.Group(); this.beacon.position.set(174,21,-70);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(7, 50, 12, 1, true), new THREE.MeshBasicMaterial({color:0xffe8af,transparent:true,opacity:0.065,depthWrite:false,side:THREE.DoubleSide}));
    beam.rotation.z = Math.PI/2; beam.position.x = 25;
    this.beacon.add(beam); this.scene.add(this.beacon);
    this.beaconLight = new THREE.SpotLight(0xffe8af,120,65,0.15,0.7,1.4);
    this.beaconLight.position.copy(this.beacon.position); this.scene.add(this.beaconLight,this.beaconLight.target);
    for (let i = 0; i < 12; i++) this.floatingProp('buoy', 174 + this.rng.range(5, 36), -144 + i*26, 1.2, 2.3, 1.2);
    for (const z of [-116, -12, 104]) {
      this.addProp('crate',150,z,2,2,2);
      this.addProp('fishing_net',152,z+3,2.8,1.8,2);
    }
    // Promenade lane markers lead the player toward the sea and remain clear of the boulevard.
    for (let z = -152; z < 152; z += 9) paint.add(148,0.28,z,0.1,0.03,3,0xdbd0ac);
    const label = canvasTexture(256,48, ctx=> {
      ctx.fillStyle='#244552';ctx.fillRect(0,0,256,48);ctx.fillStyle='#c6d9c8';
      ctx.font='bold 23px monospace';ctx.textAlign='center';ctx.fillText('COPPERLINE HARBOR',128,31);
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(15,2.8),new THREE.MeshBasicMaterial({map:label,side:THREE.DoubleSide}));
    sign.position.set(143,4,-8);sign.rotation.y=Math.PI/2;this.scene.add(sign);
    ground.add(143,2,-15,0.35,4,0.35,0x58676e);ground.add(143,2,-1,0.35,4,0.35,0x58676e);
    for (let i = 0; i < 235; i++) {
      const shore = i < 90;
      this.foamLines.push({x: shore ? WATER_X + this.rng.range(0,7) : WATER_X+this.rng.range(10,100),z:this.rng.range(-240,240),length:this.rng.range(1.3,shore?6.5:10),phase:this.rng.range(0,Math.PI*2),shore});
    }
    this.foam = new THREE.InstancedMesh(UNIT_BOX,new THREE.MeshBasicMaterial({color:0xb5dcd4,transparent:true,opacity:0.63}),this.foamLines.length);
    this.foam.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.scene.add(this.foam);
  }

  private updateCoast(time: number) {
    if (this.foam) {
      this.foamLines.forEach((line,i)=>{
        const surge = Math.sin(time*0.8+line.phase);
        const x=line.x+(line.shore?surge*1.8:Math.sin(time*0.25+line.phase)*3);
        const z=line.z+Math.sin(time*0.18+line.phase)*0.6;
        matrixHelper.position.set(x,-0.025+Math.max(0,surge)*0.04,z);
        matrixHelper.rotation.set(0,0,0);
        matrixHelper.scale.set(line.shore?0.15+Math.max(0,surge)*0.28:0.11,0.025,line.length*(0.55+(surge+1)*0.25));
        matrixHelper.updateMatrix();this.foam!.setMatrixAt(i,matrixHelper.matrix);
      });
      this.foam.instanceMatrix.needsUpdate=true;this.foam.computeBoundingSphere();
    }
    for (const {mesh,base,phase} of this.floaters) {
      mesh.position.y=base+Math.sin(time*1.5+phase)*0.14;
      mesh.rotation.z=Math.sin(time*1.3+phase)*0.035;
      mesh.rotation.x=Math.cos(time*1.1+phase)*0.025;
    }
    if(this.beacon){
      this.beacon.rotation.y=time*0.2;
      this.beaconLight!.target.position.set(174+Math.cos(-time*0.2)*55,4,-70+Math.sin(-time*0.2)*55);
    }
  }

  private parking(batch: Batch,x: number,z: number,w: number,d: number){
    for(let dx=-w/2;dx<=w/2;dx+=5)batch.add(x+dx,0.31,z,0.12,0.03,d,0xadb1a7);
    batch.add(x,0.31,z-d/2,w,0.03,0.12,0xadb1a7);
  }

  private addProp(name: string, x: number, z: number, width: number, height: number, depth: number, heading = 0, color = 0xffffff) {
    const bounds = this.geometries.get(name)!.boundingBox!;
    const size = bounds.getSize(new THREE.Vector3());
    matrixHelper.position.set(x, 0.3 - bounds.min.y * height / size.y, z);
    matrixHelper.rotation.set(0, heading, 0);
    matrixHelper.scale.set(width / size.x, height / size.y, depth / size.z);
    matrixHelper.updateMatrix();
    const placements = this.propPlacements.get(name) ?? [];
    placements.push({ matrix: matrixHelper.matrix.clone(), color });
    this.propPlacements.set(name, placements);
  }

  private buildPropInstances() {
    for (const [name, placements] of this.propPlacements) {
      const mesh = new THREE.InstancedMesh(this.geometries.get(name)!, this.voxelMaterial(), placements.length);
      placements.forEach((placement, index) => {
        mesh.setMatrixAt(index, placement.matrix);
        mesh.setColorAt(index, scratchColor.setHex(placement.color));
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.scene.add(mesh);
    }
    this.propPlacements.clear();
  }

  private lamp(x: number, z: number, side: number) {
    this.addProp('streetlamp', x, z, 2.4, 6.4, 0.9, side === 1 ? 0 : Math.PI);
    this.reflectionBatch.add(x+side*0.8,0.293,z,2.4,0.012,3.6,0xbaa478);
    this.reflectionBatch.add(x+side*0.8,0.3,z+0.8,1.1,0.012,1.5,0xebc386);
    const model = this.environment.streetlamp;
    const bounds = this.geometries.get('streetlamp')!.boundingBox!;
    const [sourceX, sourceY, sourceZ] = model.light!;
    this.lampPositions.push(new THREE.Vector3(
      x + (sourceX - model.dimensions[0] / 2) * 2.4 / (bounds.max.x - bounds.min.x) * side,
      0.3 + (sourceZ - bounds.min.y) * 6.4 / (bounds.max.y - bounds.min.y),
      z + (sourceY - model.dimensions[1] / 2) * 0.9 / (bounds.max.z - bounds.min.z) * side,
    ));
  }

  private tree(x: number, z: number, height: number) {
    const name = this.rng.pick(['tree_oak', 'tree_oak', 'tree_maple', 'tree_cypress']);
    const geometry = this.geometries.get(name)!;
    const size = geometry.boundingBox!.getSize(new THREE.Vector3());
    const material = this.voxelMaterial();
    const mesh = new THREE.Mesh(geometry, material);
    const scale = height / size.y;
    mesh.scale.setScalar(scale);
    mesh.position.set(x, 0.3 - geometry.boundingBox!.min.y * scale, z);
    mesh.rotation.y = this.rng.int(0, 3) * Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.buildings.push({
      data: { x, z, hx: size.x * scale / 2, hz: size.z * scale / 2, height },
      materials: [material],
    });
  }

  private park(ground: Batch, x: number, z: number) {
    ground.add(x, 0.31, z, 5, 0.08, 32, 0x989689);
    ground.add(x, 0.32, z, 32, 0.08, 5, 0x989689);
    for (const side of [-1, 1]) for (const direction of [-1, 1]) {
      this.tree(x + side * 10, z + direction * 10, this.rng.range(7.5, 9.5));
    }
    this.addProp('fountain', x, z, 8, 3.6, 8);
    for (const side of [-1, 1]) {
      this.addProp('bench', x + side * 7, z + 5, 4, 1.8, 1.7);
    }
  }

  private gasStation(paint: Batch, x: number, z: number) {
    this.addProp('gas_canopy', x, z - 6, 25, 5.8, 12);
    for (const dx of [-5, 5]) this.addProp('fuel_pump', x + dx, z - 7, 3.3, 3.1, 3.6);
    paint.add(x - 14, 0.32, z - 6, 0.15, 0.03, 11, 0xe1ca8e);
    paint.add(x + 14, 0.32, z - 6, 0.15, 0.03, 11, 0xe1ca8e);
  }

  private building(b: Building) {
    let name = `building_${b.style}`;
    const variant = `${name}_2`;
    if (b.id % 2 && this.environment[variant]) name = variant;
    const model = this.environment[name];
    const [width, depth] = model.footprint!;
    const geometry = this.geometries.get(name)!;
    const material = this.voxelMaterial();
    const mesh = new THREE.Mesh(geometry, material);
    const rotated = b.heading !== undefined ? Math.abs(Math.sin(b.heading)) > 0.5 : b.hz > b.hx;
    mesh.scale.set((rotated ? b.hz : b.hx) * 2 / width, b.height / model.wallHeight!, (rotated ? b.hx : b.hz) * 2 / depth);
    mesh.rotation.y = b.heading ?? (rotated ? Math.PI / 2 : 0);
    mesh.position.set(b.x, 0.3, b.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.buildings.push({
      data: { ...b, height: geometry.boundingBox!.max.y * mesh.scale.y },
      materials: [material],
    });
  }

  private addParkedCar(x: number, z: number, heading: number) {
    this.addProp('hero', x, z, 2.5, 1.8, 4.8, heading, this.rng.pick([0xc6b19d, 0x9badc5, 0xc29ba1]));
  }

  getStats(){return {drawCalls:this.renderer.info.render.calls,triangles:this.renderer.info.render.triangles,geometries:this.renderer.info.memory.geometries,textures:this.renderer.info.memory.textures,particles:this.particles.length};}

  dispose(){
    this.resizeObserver.disconnect();
    this.renderer.setAnimationLoop(null);
    this.scene.traverse(object=>{
      if(object instanceof THREE.Mesh){object.geometry.dispose();const materials=Array.isArray(object.material)?object.material:[object.material];materials.forEach(m=>m.dispose());}
    });
    this.shadowTexture.dispose();
    this.renderer.dispose();
  }
}
