import * as THREE from 'three';
import { InstancedMesh, MeshBasicNodeMaterial } from 'three/webgpu';
import {
  uniform,
  instancedBufferAttribute,
  float,
  vec3,
  vec4,
  color,
  sin,
  cos,
  exp,
  clamp,
  uv,
  length,
  smoothstep,
  positionLocal,
  cameraWorldMatrix,
} from 'three/tsl';
import { ProceduralTextureSet } from './ProceduralTextures';

export interface WallCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  requiresClosedDoor?: boolean;
  requiresClosedExitDoor?: boolean;
  escapeOnly?: boolean;
  blocksBullets?: boolean;
}

export type NpcRole = 'LOOKOUT' | 'BARTENDER' | 'HUSTLER' | 'ENFORCER' | 'PATRON';
export type HostileRole = 'SMUGGLER' | 'RIVAL_DEALER';

export interface HostileRagdollState {
  active: boolean;
  settled: boolean;
  elapsed: number;
  pelvisPos: THREE.Vector3;
  pelvisVel: THREE.Vector3;
  pelvisPitch: number;
  pelvisRoll: number;
  pelvisPitchVel: number;
  pelvisRollVel: number;
  targetPitch: number;
  targetRoll: number;
  torsoPitch: number;
  torsoRoll: number;
  torsoPitchVel: number;
  torsoRollVel: number;
  headPitch: number;
  headRoll: number;
  headPitchVel: number;
  headRollVel: number;
  lArmX: number;
  lArmZ: number;
  lArmXVel: number;
  lArmZVel: number;
  lElbow: number;
  lElbowVel: number;
  rArmX: number;
  rArmZ: number;
  rArmXVel: number;
  rArmZVel: number;
  rElbow: number;
  rElbowVel: number;
  lHipX: number;
  lHipZ: number;
  lHipXVel: number;
  lKnee: number;
  lKneeVel: number;
  rHipX: number;
  rHipZ: number;
  rHipXVel: number;
  rKnee: number;
  rKneeVel: number;
  groundHits: number;
  bleedPulsesLeft: number;
  nextBleedPulseAt: number;
  deathPoolSpawned: boolean;
  hitZone: 'HEAD' | 'BODY';
}

export interface DroppedRevolverRecord {
  id: string;
  hostileId: string;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  active: boolean;
  settled: boolean;
  looted: boolean;
  ammoRemaining: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  bounces: number;
  flatSideSign: number;
}

export interface HostileNpcRecord {
  id: string;
  role: HostileRole;
  name: string;
  group: THREE.Group;
  pelvisGroup: THREE.Group;
  headHitMesh: THREE.Mesh;
  bodyHitMesh: THREE.Mesh;
  censorSquare: THREE.Mesh;
  innerCensor: THREE.Mesh;
  headMesh: THREE.Mesh;
  headGroup: THREE.Group;
  torsoGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  leftElbowPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  rightElbowPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  leftKneePivot: THREE.Group;
  rightLegPivot: THREE.Group;
  rightKneePivot: THREE.Group;
  pistolGroup: THREE.Group;
  muzzleFlashMesh: THREE.Mesh;
  chestWoundGroup: THREE.Group;
  bellyWoundGroup: THREE.Group;
  headGoreGroup: THREE.Group;
  health: number;
  maxHealth: number;
  alive: boolean;
  pos: THREE.Vector3;
  homePos: THREE.Vector3;
  yaw: number;
  shootCooldown: number;
  flinchTimer: number;
  muzzleFlashTimer: number;
  deathProgress: number;
  fallDir: THREE.Vector3;
  headshotKilled: boolean;
  isMoving: boolean;
  moveSpeed: number;
  gaitPhase: number;
  gaitBlend: number;
  velX: number;
  velZ: number;
  aimPitch: number;
  scaleXZ: number;
  scaleY: number;
  phaseOffset: number;
  radius: number;
  stepAccum: number;
  strafeDir: number;
  strafeTimer: number;
  ragdoll: HostileRagdollState;
}

export interface ClubNpcRecord {
  id: string;
  role: NpcRole;
  label: string;
  group: THREE.Group;
  pelvisGroup: THREE.Group;
  hitMesh: THREE.Mesh;
  censorSquare: THREE.Mesh;
  headGroup: THREE.Group;
  torsoGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  leftElbowPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  rightElbowPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  leftKneePivot: THREE.Group;
  rightLegPivot: THREE.Group;
  rightKneePivot: THREE.Group;
  basePos: THREE.Vector3;
  baseYaw: number;
  radius: number;
  isDancer: boolean;
  danceStyle: number;
  phaseOffset: number;
  gaitPhase: number;
  gaitBlend: number;
  smoothSpeed: number;
  scaleXZ: number;
  scaleY: number;
  lineCursor: number;
  walkPath?: Array<{ x: number; z: number }>;
  walkSpeed?: number;
  waypointIdx: number;
  stepAccum: number;
  currentPos: THREE.Vector3;
  currentYaw: number;
}

export interface ClubBeatInput {
  beatPhase: number;
  kickEnergy: number;
  barPhase: number;
  bpm: number;
  isPlaying: boolean;
}

export interface ClubEnvironmentHandle {
  rootGroup: THREE.Group;
  doorPivot: THREE.Group;
  doorHitMesh: THREE.Mesh;
  tableSitHitMesh: THREE.Mesh;
  suitcaseGroup: THREE.Group;
  suitcaseLidPivot: THREE.Group;
  suitcaseHitMesh: THREE.Mesh;
  exitDoorLeftPivot: THREE.Group;
  exitDoorRightPivot: THREE.Group;
  exitDoorHitMesh: THREE.Mesh;
  getawayCarGroup: THREE.Group;
  carDriverDoorPivot: THREE.Group;
  carSteeringWheelPivot: THREE.Group;
  carIgnitionKeyPivot: THREE.Group;
  carShifterPivot: THREE.Group;
  carDoorHitMesh: THREE.Mesh;
  carIgnitionHitMesh: THREE.Mesh;
  carShifterHitMesh: THREE.Mesh;
  carWheels: THREE.Group[];
  carHeadlightLight: THREE.PointLight;
  alleyStreetLight: THREE.PointLight;
  setCarDashboardState: (ignitionOn: boolean, rpmFrac?: number, speedMph?: number) => void;
  npcHitMeshes: THREE.Mesh[];
  npcs: ClubNpcRecord[];
  hostileRootGroup: THREE.Group;
  hostiles: HostileNpcRecord[];
  hostileHitMeshes: THREE.Mesh[];
  droppedRevolvers: DroppedRevolverRecord[];
  droppedRevolverHitMeshes: THREE.Mesh[];
  colliders: WallCollider[];
  setCorridorDoorVisualState: (openProgress: number) => void;
  setExitDoorsVisualState: (openProgress: number) => void;
  setClubAmbushMode: (active: boolean) => void;
  triggerEnemyMuzzleFlash: (worldPos: THREE.Vector3) => void;
  killHostile: (
    hostile: HostileNpcRecord,
    impactDir: THREE.Vector3,
    hitZone: 'HEAD' | 'BODY',
    hitWorldPos: THREE.Vector3
  ) => void;
  resetEscapeEnvironment: () => void;
  segmentBlockedByWall: (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    doorOpenProgress: number,
    exitDoorOpenProgress?: number
  ) => boolean;
  resolvePlayerCollision: (
    pos: THREE.Vector3,
    playerRadius: number,
    doorOpenProgress: number,
    exitDoorOpenProgress?: number,
    allowEscapeExterior?: boolean,
    skipClubCrowd?: boolean
  ) => void;
  updateHostilesVisuals: (
    timeSec: number,
    rawDt: number,
    cameraPos: THREE.Vector3,
    isAmbushActive: boolean,
    callbacks?: {
      onBodyImpact?: (x: number, z: number, intensity: number, isSecondary: boolean) => void;
      onRevolverClatter?: (x: number, z: number, intensity: number, bounceIndex: number) => void;
      onRagdollBloodSpurt?: (worldPos: THREE.Vector3, dir: THREE.Vector3, isPool: boolean) => void;
    }
  ) => void;
  updateClubAnimation: (
    timeSec: number,
    rawDt: number,
    beat: ClubBeatInput,
    cameraPos: THREE.Vector3,
    playerPos: THREE.Vector3,
    isExploring: boolean,
    doorOpenProgress: number,
    onNpcFootstep?: (worldX: number, worldZ: number, heavy: boolean) => void,
    lowPerfMode?: boolean
  ) => void;
  dispose: () => void;
}

function makeSeededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createClubSignTexture(text: string, subText: string, accentColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#070709';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 176);

  ctx.font = 'bold 48px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = accentColor;
  ctx.shadowColor = accentColor;
  ctx.shadowBlur = 18;
  ctx.fillText(text, 256, 76);

  ctx.shadowBlur = 0;
  ctx.font = 'bold 22px monospace';
  ctx.fillStyle = '#a3a3a3';
  ctx.fillText(subText, 256, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createDealerRoomRugTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#191112';
  ctx.fillRect(0, 0, 512, 512);

  // Worn crimson/charcoal woven border
  ctx.strokeStyle = '#381518';
  ctx.lineWidth = 28;
  ctx.strokeRect(24, 24, 464, 464);
  ctx.strokeStyle = '#4e241c';
  ctx.lineWidth = 6;
  ctx.strokeRect(48, 48, 416, 416);

  // Subtle geometric diamond weave
  ctx.strokeStyle = 'rgba(110, 42, 34, 0.28)';
  ctx.lineWidth = 2;
  for (let y = 64; y < 448; y += 32) {
    for (let x = 64; x < 448; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x + 16, y);
      ctx.lineTo(x + 32, y + 16);
      ctx.lineTo(x + 16, y + 32);
      ctx.lineTo(x, y + 16);
      ctx.closePath();
      ctx.stroke();
    }
  }

  // Grime, scuff & dark blood/oil stains
  for (let i = 0; i < 45; i++) {
    const gx = (Math.sin(i * 73.1) * 0.5 + 0.5) * 512;
    const gy = (Math.cos(i * 41.7) * 0.5 + 0.5) * 512;
    const gr = 18 + (i % 7) * 10;
    const grad = ctx.createRadialGradient(gx, gy, 2, gx, gy, gr);
    grad.addColorStop(0, i % 4 === 0 ? 'rgba(28, 6, 6, 0.55)' : 'rgba(6, 6, 8, 0.45)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCctvQuadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#060908';
  ctx.fillRect(0, 0, 512, 384);

  const quads = [
    { x: 6, y: 6, w: 247, h: 183, label: 'CAM 01 // FLOOR' },
    { x: 259, y: 6, w: 247, h: 183, label: 'CAM 02 // CORRIDOR' },
    { x: 6, y: 195, w: 247, h: 183, label: 'CAM 03 // ALLEY' },
    { x: 259, y: 195, w: 247, h: 183, label: 'CAM 04 // STASH' },
  ];

  quads.forEach((q, idx) => {
    ctx.fillStyle = idx === 1 ? '#140c0c' : '#0c1310';
    ctx.fillRect(q.x, q.y, q.w, q.h);
    // Faint architectural silhouettes in each security feed
    ctx.fillStyle = idx === 1 ? 'rgba(210, 80, 70, 0.16)' : 'rgba(130, 195, 165, 0.16)';
    ctx.fillRect(q.x + 28, q.y + 52, 42, 110);
    ctx.fillRect(q.x + 115, q.y + 72, 95, 80);
    // Scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    for (let sy = q.y; sy < q.y + q.h; sy += 4) {
      ctx.fillRect(q.x, sy, q.w, 2);
    }
    ctx.font = 'bold 13px monospace';
    ctx.fillStyle = idx === 1 ? '#f87171' : '#86efac';
    ctx.fillText(q.label, q.x + 10, q.y + 20);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(q.x + q.w - 16, q.y + 16, 4, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, 508, 380);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCorkboardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#4a3524';
  ctx.fillRect(0, 0, 512, 320);

  // Subtle cork grain noise
  for (let i = 0; i < 650; i++) {
    const cx = (Math.sin(i * 91.7) * 0.5 + 0.5) * 512;
    const cy = (Math.cos(i * 37.3) * 0.5 + 0.5) * 320;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(28, 17, 10, 0.25)' : 'rgba(130, 96, 65, 0.2)';
    ctx.fillRect(cx, cy, 3, 2);
  }

  // Pinned street route map / warehouse blueprint scrap
  ctx.fillStyle = '#d4cab8';
  ctx.fillRect(36, 36, 176, 134);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(52, 62);
  ctx.lineTo(148, 86);
  ctx.lineTo(188, 148);
  ctx.moveTo(64, 142);
  ctx.lineTo(184, 58);
  ctx.stroke();

  // Pinned debt ledger sheet
  ctx.fillStyle = '#e5dfd1';
  ctx.fillRect(245, 28, 128, 162);
  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('OWED // ROUTE', 256, 48);
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(256, 62, 95, 4);
  ctx.fillStyle = '#334155';
  for (let r = 0; r < 6; r++) {
    ctx.fillRect(256, 80 + r * 16, 86 - (r % 3) * 14, 3);
  }

  // Dark Polaroids with redactor black squares
  const photos = [
    { x: 398, y: 38, rot: 0.08 },
    { x: 54, y: 194, rot: -0.07 },
    { x: 162, y: 204, rot: 0.05 },
    { x: 388, y: 184, rot: -0.09 },
  ];
  photos.forEach((p) => {
    ctx.save();
    ctx.translate(p.x + 40, p.y + 48);
    ctx.rotate(p.rot);
    ctx.fillStyle = '#dcd7cc';
    ctx.fillRect(-40, -48, 80, 96);
    ctx.fillStyle = '#1c1d22';
    ctx.fillRect(-33, -41, 66, 66);
    // Silhouette + black censor bar
    ctx.fillStyle = '#3b3733';
    ctx.fillRect(-14, -22, 28, 42);
    ctx.fillStyle = '#000000';
    ctx.fillRect(-13, -30, 26, 20);
    ctx.restore();
  });

  // Red yarn lines connecting clues
  ctx.strokeStyle = '#b91c1c';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(124, 98);
  ctx.lineTo(305, 102);
  ctx.lineTo(436, 76);
  ctx.moveTo(305, 102);
  ctx.lineTo(202, 238);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createHazardPlacardTexture(title: string, sub: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#b48a14';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#111111';
  ctx.fillRect(8, 8, 240, 36);
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 120);
  ctx.font = 'bold 22px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#facc15';
  ctx.fillText(title, 128, 33);
  ctx.fillStyle = '#111111';
  ctx.font = 'bold 18px monospace';
  ctx.fillText(sub, 128, 84);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createChainLinkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(138, 146, 158, 0.92)';
  ctx.lineWidth = 4;
  const step = 32;
  for (let o = -256; o <= 512; o += step) {
    ctx.beginPath();
    ctx.moveTo(o, 0);
    ctx.lineTo(o + 256, 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(o + 256, 0);
    ctx.lineTo(o, 256);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(42, 46, 54, 0.85)';
  ctx.lineWidth = 1.5;
  for (let o = -256; o <= 512; o += step) {
    ctx.beginPath();
    ctx.moveTo(o + 2, 0);
    ctx.lineTo(o + 258, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.0, 2.5);
  tex.needsUpdate = true;
  return tex;
}

function createDjDeckScreenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#070a10';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = '#111827';
  ctx.fillRect(8, 8, 240, 22);
  ctx.fillStyle = '#22d3ee';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('128.0 BPM  //  CH-A LIVE', 16, 23);

  // Waveform strips
  for (let i = 0; i < 48; i++) {
    const h1 = 6 + ((Math.sin(i * 0.6) * 0.5 + 0.5) * 28);
    ctx.fillStyle = i % 5 === 0 ? '#ef4444' : '#38bdf8';
    ctx.fillRect(10 + i * 4.9, 64 - h1 * 0.5, 3, h1);
    const h2 = 5 + ((Math.cos(i * 0.45) * 0.5 + 0.5) * 22);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(10 + i * 4.9, 108 - h2 * 0.5, 3, h2);
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(128, 38);
  ctx.lineTo(128, 130);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createHazardTapeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c89b14';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#141416';
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 24, 0);
    ctx.lineTo(x - 16, 64);
    ctx.lineTo(x - 40, 64);
    ctx.closePath();
    ctx.fill();
  }
  // Grime & scuff overlay
  ctx.fillStyle = 'rgba(12, 10, 8, 0.28)';
  for (let i = 0; i < 45; i++) {
    ctx.fillRect((i * 53) % 250, (i * 19) % 58, 12, 6);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(2, 1);
  tex.needsUpdate = true;
  return tex;
}

function createRoadPuddleAlphaTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 256, 256);

  const blobs = [
    [128, 128, 86, 0.92],
    [82, 114, 54, 0.72],
    [172, 138, 60, 0.78],
    [120, 82, 46, 0.65],
    [144, 174, 48, 0.65],
  ];
  blobs.forEach(([bx, by, br, ba]) => {
    const g = ctx.createRadialGradient(bx, by, br * 0.15, bx, by, br);
    g.addColorStop(0, `rgba(255,255,255,${ba})`);
    g.addColorStop(0.7, `rgba(210,210,210,${ba * 0.65})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSteamWispTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 192);
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const cx = 64 + Math.sin(i * 1.9) * 14;
    const cy = 162 - t * 124;
    const r = 24 + t * 28;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    const a = (1 - t * 0.55) * 0.24;
    g.addColorStop(0, `rgba(210, 222, 238, ${a})`);
    g.addColorStop(0.55, `rgba(175, 190, 212, ${a * 0.45})`);
    g.addColorStop(1, 'rgba(150, 165, 190, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


export function createClubEnvironment(
  scene: THREE.Scene,
  textures: ProceduralTextureSet
): ClubEnvironmentHandle {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'clubEnvironmentRoot';
  scene.add(rootGroup);

  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const disposableTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };

  // --- SHARED ARCHITECTURAL MATERIALS (WebGPU & WebGL Safe, True Tangent-Space Normal Maps) ---
  const darkConcreteWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b3a40,
      roughness: 0.92,
      metalness: 0.06,
      map: textures.wallMap,
      roughnessMap: textures.wallRoughnessMap,
      normalMap: textures.wallNormalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
    })
  );

  const brickTintMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x48383a,
      roughness: 0.90,
      metalness: 0.06,
      map: textures.brickMap,
      roughnessMap: textures.brickRoughnessMap,
      normalMap: textures.brickNormalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
    })
  );

  const ceilingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16161a,
      roughness: 0.95,
      metalness: 0.08,
      map: textures.wallMap,
      normalMap: textures.wallNormalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
    })
  );

  const clubFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x626068,
      roughness: 0.48,
      metalness: 0.16,
      map: textures.clubFloorMap,
      roughnessMap: textures.clubFloorRoughnessMap,
      normalMap: textures.clubFloorNormalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      envMapIntensity: 1.28,
    })
  );

  const girderSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x26282e,
      roughness: 0.54,
      metalness: 0.80,
      roughnessMap: textures.gunMetalRoughnessMap,
      normalMap: textures.gunMetalNormalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
    })
  );

  const darkWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3a261e,
      roughness: 0.78,
      metalness: 0.08,
      map: textures.tableMap,
      roughnessMap: textures.tableRoughnessMap,
      normalMap: textures.tableNormalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
    })
  );

  const heavyDoorSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x30343c,
      roughness: 0.46,
      metalness: 0.84,
      roughnessMap: textures.gunMetalRoughnessMap,
      normalMap: textures.gunMetalNormalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
    })
  );

  const blackCensorMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x010102,
    })
  );

  const invisibleHitMat = trackMat(
    new THREE.MeshBasicMaterial({
      visible: false,
    })
  );

  // --- FLOOR & CEILING DIMENSIONS ---
  const FLOOR_Y = -0.9;
  const WALL_H = 7.0;
  const WALL_Y = FLOOR_Y + WALL_H * 0.5; // 2.60
  const CEIL_Y = FLOOR_Y + WALL_H; // 6.10

  // Existing floor in Arena3D covers x: [-17.5, +17.5], z: [-17.5, +17.5].
  // Extend club floor cleanly from z = +17.5 to z = +44.5 without overlapping y=-0.9!
  const clubFloorMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(27, 27)), clubFloorMat);
  clubFloorMesh.rotation.x = -Math.PI / 2;
  clubFloorMesh.position.set(2.0, FLOOR_Y, 31.0); // x: [-11.5, +15.5], z: [17.5, 44.5]
  clubFloorMesh.receiveShadow = false;
  rootGroup.add(clubFloorMesh);

  // Ceilings across Hidden Room, Shop Alcove, Corridor, and Club
  const addCeilingSlab = (minX: number, maxX: number, minZ: number, maxZ: number) => {
    const w = maxX - minX;
    const d = maxZ - minZ;
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.25, d)), ceilingMat);
    mesh.position.set((minX + maxX) * 0.5, CEIL_Y + 0.125, (minZ + maxZ) * 0.5);
    rootGroup.add(mesh);
  };
  addCeilingSlab(-7.7, 7.7, -7.2, 8.7); // Hidden room ceiling
  addCeilingSlab(-16.8, -7.5, -3.4, 3.4); // Shop booth alcove ceiling
  addCeilingSlab(7.5, 12.4, 1.8, 16.2); // Corridor ceiling
  addCeilingSlab(-11.2, 15.2, 16.0, 44.2); // Main warehouse club ceiling

  const colliders: WallCollider[] = [];

  const addWallSegment = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    mat: THREE.Material = darkConcreteWallMat,
    minY = FLOOR_Y,
    maxY = CEIL_Y,
    withCollision = true,
    blocksBullets = withCollision
  ) => {
    const w = Math.max(0.1, maxX - minX);
    const d = Math.max(0.1, maxZ - minZ);
    const h = Math.max(0.1, maxY - minY);
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    rootGroup.add(mesh);
    if (withCollision) {
      colliders.push({ minX, maxX, minZ, maxZ, blocksBullets });
    }
    return mesh;
  };

  // --- 1. HIDDEN INTERROGATION ROOM (x: [-7.5, +7.5], z: [-7.0, +8.5] + West Shop Alcove) ---
  // North Wall behind Dealer
  addWallSegment(-7.7, 7.7, -7.2, -6.8, brickTintMat);
  // South Wall behind Player
  addWallSegment(-7.7, 7.7, 8.3, 8.7, brickTintMat);
  // West Wall leaving Shop Alcove open (z: -3.2 .. +3.2)
  addWallSegment(-7.7, -7.3, -7.0, -3.2, darkConcreteWallMat);
  addWallSegment(-7.7, -7.3, 3.2, 8.5, darkConcreteWallMat);
  // West Shop Alcove enclosure behind shopGroup at (-15, 0.4, 0)
  addWallSegment(-16.8, -7.5, -3.4, -3.0, darkConcreteWallMat);
  addWallSegment(-16.8, -7.5, 3.0, 3.4, darkConcreteWallMat);
  addWallSegment(-16.8, -16.4, -3.4, 3.4, darkConcreteWallMat);

  // East Wall with Heavy Steel Doorway at z: [+2.0, +5.2]
  addWallSegment(7.3, 7.7, -7.0, 2.0, brickTintMat);
  addWallSegment(7.3, 7.7, 5.2, 8.5, brickTintMat);
  // Header above doorway (y = 3.7 to 6.1)
  addWallSegment(7.3, 7.7, 2.0, 5.2, darkConcreteWallMat, 3.7, CEIL_Y, false);

  // Steel Door Frame & Interactive Heavy Steel Door
  const doorFrameLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 4.6, 0.16)), girderSteelMat);
  doorFrameLeft.position.set(7.5, FLOOR_Y + 2.3, 2.0);
  rootGroup.add(doorFrameLeft);
  const doorFrameRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 4.6, 0.16)), girderSteelMat);
  doorFrameRight.position.set(7.5, FLOOR_Y + 2.3, 5.2);
  rootGroup.add(doorFrameRight);
  const doorFrameTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.2, 3.4)), girderSteelMat);
  doorFrameTop.position.set(7.5, 3.7, 3.6);
  rootGroup.add(doorFrameTop);

  // Door swings inward around hinge at (7.5, FLOOR_Y, 2.0)
  const doorPivot = new THREE.Group();
  doorPivot.position.set(7.5, FLOOR_Y, 2.0);
  rootGroup.add(doorPivot);

  const doorSlab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 4.5, 3.12)), heavyDoorSteelMat);
  doorSlab.position.set(0, 2.25, 1.56);
  doorPivot.add(doorSlab);

  // Rivet/reinforcement crossbars on steel door
  const barMat = girderSteelMat;
  [1.2, 3.1].forEach((by) => {
    const brace = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.14, 2.9)), barMat);
    brace.position.set(0, by, 1.56);
    doorPivot.add(brace);
  });
  // Steel lever handle (both sides)
  const handleBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.08, 0.42)), trackMat(new THREE.MeshStandardMaterial({ color: 0x7a7f8a, metalness: 0.9, roughness: 0.3 })));
  handleBar.position.set(0, 2.05, 2.72);
  doorPivot.add(handleBar);

  // Small stencil plaque on corridor side of door ("PRIVATE")
  const doorSignTex = createClubSignTexture('BACK ROOM', 'AUTHORIZED ONLY', '#dc2626');
  disposableTextures.push(doorSignTex);
  const doorSign = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.3, 0.48)),
    trackMat(new THREE.MeshBasicMaterial({ map: doorSignTex }))
  );
  doorSign.rotation.y = Math.PI / 2;
  doorSign.position.set(0.125, 3.05, 1.56);
  doorPivot.add(doorSign);

  // Door raycast hitbox
  const doorHitMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.9, 4.5, 3.2)), invisibleHitMat);
  doorHitMesh.position.set(0, 2.25, 1.56);
  doorHitMesh.userData = { interactType: 'STEEL_DOOR' };
  doorPivot.add(doorHitMesh);

  // Closed-door collision blocker
  colliders.push({
    minX: 7.2,
    maxX: 7.8,
    minZ: 2.0,
    maxZ: 5.2,
    requiresClosedDoor: true,
    blocksBullets: true,
  });

  // --- PLAYER'S FOLDING CHAIR & INTERACTIVE TABLE SIT TRIGGER ---
  const playerChairGroup = new THREE.Group();
  playerChairGroup.position.set(0, FLOOR_Y, 5.2);
  rootGroup.add(playerChairGroup);

  const chairLegGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.85, 0.08));
  [
    [-0.42, -0.32],
    [0.42, -0.32],
    [-0.42, 0.32],
    [0.42, 0.32],
  ].forEach(([cx, cz]) => {
    const leg = new THREE.Mesh(chairLegGeo, girderSteelMat);
    leg.position.set(cx, 0.425, cz);
    playerChairGroup.add(leg);
  });
  const chairSeat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.02, 0.1, 0.82)), darkWoodMat);
  chairSeat.position.set(0, 0.88, 0);
  playerChairGroup.add(chairSeat);
  const chairBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.02, 0.95, 0.1)), darkWoodMat);
  chairBack.position.set(0, 1.38, 0.36);
  playerChairGroup.add(chairBack);

  const tableSitHitMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 2.4, 2.8)), invisibleHitMat);
  tableSitHitMesh.position.set(0, 0.7, 4.4);
  tableSitHitMesh.userData = { interactType: 'SIT_TABLE' };
  rootGroup.add(tableSitHitMesh);

  // Table collision box (prevent walking through the interrogation table!)
  colliders.push({ minX: -3.35, maxX: 3.35, minZ: -3.05, maxZ: 1.75 });
  // Dealer chair collision
  colliders.push({ minX: -1.1, maxX: 1.1, minZ: -4.2, maxZ: -2.4 });
  // Shop booth collision
  colliders.push({ minX: -16.4, maxX: -13.8, minZ: -3.0, maxZ: 3.0 });

  // --- CRIMINAL LORE PROPS: OPEN METAL-CLASPED CASH SUITCASE IN HIDDEN ROOM ---
  // Wooden pallet crate under cash suitcase
  const stashCrate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.6, 0.75, 1.1)), darkWoodMat);
  stashCrate.position.set(3.85, FLOOR_Y + 0.375, -2.25);
  stashCrate.rotation.y = -0.45;
  rootGroup.add(stashCrate);
  colliders.push({ minX: 2.95, maxX: 4.75, minZ: -3.05, maxZ: -1.45 });

  // Suitcase sits on top of crate in world space so it can be cleanly picked up and carried
  const suitcaseGroup = new THREE.Group();
  const SUITCASE_REST_POS = new THREE.Vector3(3.85, FLOOR_Y + 0.75, -2.25);
  const SUITCASE_REST_ROT = -0.45;
  suitcaseGroup.position.copy(SUITCASE_REST_POS);
  suitcaseGroup.rotation.y = SUITCASE_REST_ROT;
  rootGroup.add(suitcaseGroup);

  const suitcaseMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.65, metalness: 0.22 }));
  const claspChromeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.28, metalness: 0.9 }));
  const suitcaseLinerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1a0c0e, roughness: 0.9 }));

  const caseBottom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.16, 0.20, 0.74)), suitcaseMat);
  caseBottom.position.set(0, 0.10, 0);
  suitcaseGroup.add(caseBottom);

  const caseInner = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.08, 0.04, 0.66)), suitcaseLinerMat);
  caseInner.position.set(0, 0.19, 0);
  suitcaseGroup.add(caseInner);

  // Brushed chrome corner guards & front handle + clasps
  const caseHandle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.05, 0.08)), claspChromeMat);
  caseHandle.position.set(0, 0.11, 0.40);
  suitcaseGroup.add(caseHandle);
  [-0.32, 0.32].forEach((cx) => {
    const clasp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.09, 0.08, 0.04)), claspChromeMat);
    clasp.position.set(cx, 0.14, 0.375);
    suitcaseGroup.add(clasp);
  });

  // Hinged Suitcase Lid (pivots along back edge z = -0.37, y = 0.20)
  const suitcaseLidPivot = new THREE.Group();
  suitcaseLidPivot.position.set(0, 0.20, -0.37);
  suitcaseLidPivot.rotation.x = -1.28; // Open wide revealing stacked cash
  suitcaseGroup.add(suitcaseLidPivot);

  const caseLid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.16, 0.09, 0.74)), suitcaseMat);
  caseLid.position.set(0, 0.045, 0.37);
  suitcaseLidPivot.add(caseLid);

  // Bundled currency stacks packed inside the suitcase
  const billMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f4d2d, roughness: 0.84 }));
  const strapBandMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd8c792, roughness: 0.68 }));
  const billGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.075, 0.12));
  const bandGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.078, 0.124));
  const stackOffsets = [
    [-0.36, 0.23, -0.15, 0.04],
    [-0.10, 0.23, -0.15, -0.02],
    [0.16, 0.23, -0.15, 0.03],
    [0.39, 0.23, -0.13, -0.12],
    [-0.35, 0.23, 0.08, -0.05],
    [-0.08, 0.23, 0.09, 0.02],
    [0.18, 0.23, 0.08, -0.04],
    [0.38, 0.23, 0.11, 0.09],
    [-0.22, 0.30, -0.03, 0.24],
    [0.08, 0.30, 0.01, -0.18],
    [0.30, 0.29, -0.02, 0.14],
  ];
  stackOffsets.forEach(([sx, sy, sz, rotY]) => {
    const bundle = new THREE.Group();
    bundle.position.set(sx, sy, sz);
    bundle.rotation.y = rotY;
    bundle.add(new THREE.Mesh(billGeo, billMat));
    bundle.add(new THREE.Mesh(bandGeo, strapBandMat));
    suitcaseGroup.add(bundle);
  });

  const suitcaseHitMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.65, 1.35, 1.35)), invisibleHitMat);
  suitcaseHitMesh.position.set(0, 0.45, 0);
  suitcaseHitMesh.userData = { interactType: 'SUITCASE' };
  suitcaseGroup.add(suitcaseHitMesh);

  // --- 1B. DEALER'S HIDDEN BACK-ROOM GROUNDING & DRUG ARCHETYPE PROPS ---
  const matteSteelRackMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.56, metalness: 0.72 }));
  const oxidizedSteelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x31343a, roughness: 0.62, metalness: 0.65 }));
  const kiloPlasticMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd6d3cb, roughness: 0.42, metalness: 0.04 }));
  const parcelTapeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9b7444, roughness: 0.52, metalness: 0.05 }));
  const cardboardMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6e5338, roughness: 0.9, metalness: 0.02 }));
  const drumBlueMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x163856, roughness: 0.55, metalness: 0.42 }));
  const acousticFoamMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x121216, roughness: 0.98, metalness: 0.02 }));
  const oliveCabinetMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2d332c, roughness: 0.68, metalness: 0.45 }));
  const safeBodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.58, metalness: 0.62 }));
  const whitePowderMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.96, metalness: 0.0 }));
  const stainlessMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb2b8c0, roughness: 0.28, metalness: 0.88 }));
  const wornLeatherMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x241714, roughness: 0.78, metalness: 0.05 }));
  const glassBottleAmberMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b3210, roughness: 0.16, metalness: 0.12 }));

  // 1) Worn Dark Woven Rug beneath the interrogation table & chairs (y = FLOOR_Y + 0.012)
  const roomRugTex = createDealerRoomRugTexture();
  disposableTextures.push(roomRugTex);
  const roomRugMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(7.8, 7.6)),
    trackMat(new THREE.MeshStandardMaterial({ map: roomRugTex, roughness: 0.95, metalness: 0.02 }))
  );
  roomRugMesh.rotation.x = -Math.PI / 2;
  roomRugMesh.position.set(0, FLOOR_Y + 0.012, 0.8);
  rootGroup.add(roomRugMesh);

  // 2) Architectural Wall Baseboards, Steel Pilasters, Overhead I-Beams, & Soundproofing Panels
  const addBaseboard = (minX: number, maxX: number, minZ: number, maxZ: number) => {
    const w = maxX - minX;
    const d = maxZ - minZ;
    const b = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.24, d)), girderSteelMat);
    b.position.set((minX + maxX) * 0.5, FLOOR_Y + 0.12, (minZ + maxZ) * 0.5);
    rootGroup.add(b);
  };
  addBaseboard(-7.3, 7.3, -6.82, -6.72); // North
  addBaseboard(-7.3, 7.3, 8.22, 8.32); // South
  addBaseboard(-7.32, -7.22, -6.8, -3.2); // West north half
  addBaseboard(-7.32, -7.22, 3.2, 8.3); // West south half
  addBaseboard(7.22, 7.32, -6.8, 2.0); // East north of door
  addBaseboard(7.22, 7.32, 5.2, 8.3); // East south of door

  // Vertical Steel I-Beam Wall Columns framing the room
  const wallColumnGeo = trackGeo(new THREE.BoxGeometry(0.36, WALL_H, 0.36));
  [
    [-7.18, -6.68],
    [7.18, -6.68],
    [-7.18, 8.18],
    [7.18, 8.18],
    [-3.75, -6.68],
    [3.95, -6.68],
    [-3.75, 8.18],
    [3.95, 8.18],
  ].forEach(([cx, cz]) => {
    const col = new THREE.Mesh(wallColumnGeo, girderSteelMat);
    col.position.set(cx, WALL_Y, cz);
    rootGroup.add(col);
  });

  // Ceiling Cross-Girders & Galvanized Overhead Pipework / Ducting
  const roomGirderGeo = trackGeo(new THREE.BoxGeometry(14.6, 0.34, 0.32));
  [-4.4, 0.1, 4.6].forEach((gz) => {
    const girder = new THREE.Mesh(roomGirderGeo, girderSteelMat);
    girder.position.set(0, CEIL_Y - 0.17, gz);
    rootGroup.add(girder);
  });
  const ceilDuct = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(13.8, 0.48, 0.65)), oxidizedSteelMat);
  ceilDuct.position.set(0, CEIL_Y - 0.42, -5.85);
  rootGroup.add(ceilDuct);
  const ceilConduitLong = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 14.2, 8)), oxidizedSteelMat);
  ceilConduitLong.rotation.z = Math.PI / 2;
  ceilConduitLong.position.set(0, 5.45, -6.52);
  rootGroup.add(ceilConduitLong);

  // Soundproofing Acoustic Panel Bays on East & South Walls
  const acousticBayGeo = trackGeo(new THREE.BoxGeometry(0.10, 2.5, 4.6));
  const acousticEast = new THREE.Mesh(acousticBayGeo, acousticFoamMat);
  acousticEast.position.set(7.24, 1.35, -2.1);
  rootGroup.add(acousticEast);
  const acousticRibGeo = trackGeo(new THREE.BoxGeometry(0.04, 2.35, 0.16));
  for (let rz = -4.15; rz <= -0.05; rz += 0.34) {
    const rib = new THREE.Mesh(acousticRibGeo, acousticFoamMat);
    rib.position.set(7.17, 1.35, rz);
    rootGroup.add(rib);
  }

  // Industrial Breaker Box, Conduit, & Spinning Wall Exhaust Fan (North-East Wall)
  const hazardWarnTex = createHazardPlacardTexture('HIGH VOLTAGE', '480V // LOCKED');
  disposableTextures.push(hazardWarnTex);
  const breakerGroup = new THREE.Group();
  breakerGroup.position.set(5.45, 1.45, -6.72);
  rootGroup.add(breakerGroup);
  const breakerBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.86, 1.18, 0.22)), oxidizedSteelMat);
  breakerGroup.add(breakerBox);
  const breakerSign = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.42, 0.21)),
    trackMat(new THREE.MeshBasicMaterial({ map: hazardWarnTex }))
  );
  breakerSign.position.set(0, 0.25, 0.115);
  breakerGroup.add(breakerSign);
  const breakerLed = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.025, 6, 6)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b }))
  );
  breakerLed.position.set(0.28, -0.35, 0.115);
  breakerGroup.add(breakerLed);
  // Vertical conduit pipes from breaker up into ceiling duct
  [-0.22, 0.18].forEach((ox) => {
    const pipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 3.6, 8)), oxidizedSteelMat);
    pipe.position.set(ox, 2.25, 0.02);
    breakerGroup.add(pipe);
  });

  // Spinning Exhaust Fan high on North-East Wall
  const exhaustFanGroup = new THREE.Group();
  exhaustFanGroup.position.set(5.45, 3.95, -6.72);
  rootGroup.add(exhaustFanGroup);
  const fanHousing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.62, 0.62, 0.2, 16)), girderSteelMat);
  fanHousing.rotation.x = Math.PI / 2;
  exhaustFanGroup.add(fanHousing);
  const fanVoid = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.52, 16)), blackCensorMat);
  fanVoid.position.z = 0.095;
  exhaustFanGroup.add(fanVoid);
  const exhaustFanRotor = new THREE.Group();
  exhaustFanRotor.position.z = 0.108;
  exhaustFanGroup.add(exhaustFanRotor);
  const bladeGeo = trackGeo(new THREE.BoxGeometry(0.92, 0.14, 0.02));
  for (let bi = 0; bi < 3; bi++) {
    const blade = new THREE.Mesh(bladeGeo, oxidizedSteelMat);
    blade.rotation.z = (bi * Math.PI) / 3;
    exhaustFanRotor.add(blade);
  }
  const grilleBarGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.022, 0.022));
  [-0.32, -0.16, 0, 0.16, 0.32].forEach((gy) => {
    const bar = new THREE.Mesh(grilleBarGeo, girderSteelMat);
    bar.position.set(0, gy, 0.125);
    exhaustFanGroup.add(bar);
  });

  // CCTV Dome Camera & Electronic Keypad beside Steel Exit Door
  const cctvDomeGroup = new THREE.Group();
  cctvDomeGroup.position.set(7.14, 4.18, 3.6);
  rootGroup.add(cctvDomeGroup);
  cctvDomeGroup.add(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.21, 0.1, 12)), oxidizedSteelMat));
  const domeBubble = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x050508, roughness: 0.15, metalness: 0.7 }))
  );
  domeBubble.position.y = -0.04;
  cctvDomeGroup.add(domeBubble);
  const cctvRecLed = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.022, 6, 6)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }))
  );
  cctvRecLed.position.set(-0.14, -0.06, 0.06);
  cctvDomeGroup.add(cctvRecLed);

  const keypadBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.34, 0.22)), oxidizedSteelMat);
  keypadBox.position.set(7.24, 1.05, 1.55);
  rootGroup.add(keypadBox);
  const keypadLed = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.02, 0.04, 0.04)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e }))
  );
  keypadLed.position.set(7.18, 1.15, 1.55);
  rootGroup.add(keypadLed);

  // Helper to create a realistic wrapped drug kilo brick (white plastic + tan parcel tape bands)
  const kiloBrickGeo = trackGeo(new THREE.BoxGeometry(0.38, 0.14, 0.24));
  const kiloTapeBandGeo = trackGeo(new THREE.BoxGeometry(0.085, 0.146, 0.246));
  const kiloTapeCrossGeo = trackGeo(new THREE.BoxGeometry(0.386, 0.146, 0.07));
  const createKiloBrick = (scale = 1.0) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(kiloBrickGeo, kiloPlasticMat));
    const b1 = new THREE.Mesh(kiloTapeBandGeo, parcelTapeMat);
    b1.position.x = -0.09;
    g.add(b1);
    const b2 = new THREE.Mesh(kiloTapeBandGeo, parcelTapeMat);
    b2.position.x = 0.09;
    g.add(b2);
    g.add(new THREE.Mesh(kiloTapeCrossGeo, parcelTapeMat));
    g.scale.setScalar(scale);
    return g;
  };

  // 3) NORTH-WEST HEAVY STEEL STASH RACK (x: [-6.4, -4.1], z: [-6.6, -5.6])
  const stashRackGroup = new THREE.Group();
  stashRackGroup.position.set(-5.3, FLOOR_Y, -6.12);
  rootGroup.add(stashRackGroup);

  const rackPostGeo = trackGeo(new THREE.BoxGeometry(0.07, 3.0, 0.07));
  [
    [-1.08, -0.42],
    [1.08, -0.42],
    [-1.08, 0.42],
    [1.08, 0.42],
  ].forEach(([px, pz]) => {
    const post = new THREE.Mesh(rackPostGeo, matteSteelRackMat);
    post.position.set(px, 1.5, pz);
    stashRackGroup.add(post);
  });
  const rackShelfGeo = trackGeo(new THREE.BoxGeometry(2.24, 0.055, 0.92));
  [0.18, 0.96, 1.78, 2.62].forEach((sy) => {
    const shelf = new THREE.Mesh(rackShelfGeo, matteSteelRackMat);
    shelf.position.set(0, sy, 0);
    stashRackGroup.add(shelf);
  });

  // Shelf 1 (bottom): Taped shipping cartons + solvent gallon jugs
  const cartonGeo = trackGeo(new THREE.BoxGeometry(0.76, 0.56, 0.64));
  const carton1 = new THREE.Mesh(cartonGeo, cardboardMat);
  carton1.position.set(-0.58, 0.49, 0.02);
  carton1.rotation.y = 0.06;
  stashRackGroup.add(carton1);
  const cartonTape = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.77, 0.04, 0.14)), parcelTapeMat);
  cartonTape.position.set(-0.58, 0.76, 0.02);
  cartonTape.rotation.y = 0.06;
  stashRackGroup.add(cartonTape);

  // Plastic solvent/cutting-agent jugs with red caps
  const jugGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.42, 0.22));
  const jugMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.48 }));
  const redCapMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 }));
  [0.24, 0.56, 0.82].forEach((jx, idx) => {
    const jug = new THREE.Mesh(jugGeo, jugMat);
    jug.position.set(jx, 0.42, idx === 1 ? -0.12 : 0.12);
    jug.rotation.y = (idx - 1) * 0.25;
    stashRackGroup.add(jug);
    const cap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.038, 0.04, 0.06, 8)), redCapMat);
    cap.position.set(jx, 0.65, idx === 1 ? -0.12 : 0.12);
    stashRackGroup.add(cap);
  });

  // Shelf 2: Stacked Kilo Bricks + rolls of packing tape
  const brickShelfPositions = [
    [-0.78, 1.06, 0.1, 0.05],
    [-0.36, 1.06, 0.08, -0.06],
    [-0.58, 1.20, 0.09, 0.14],
    [0.08, 1.06, -0.04, 0.03],
    [0.50, 1.06, 0.02, -0.08],
    [0.28, 1.20, -0.02, -0.16],
    [0.30, 1.34, 0.0, 0.09],
  ];
  brickShelfPositions.forEach(([bx, by, bz, rotY]) => {
    const b = createKiloBrick(0.96);
    b.position.set(bx, by, bz);
    b.rotation.y = rotY;
    stashRackGroup.add(b);
  });
  const tapeRollGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14));
  [0.86, 0.86].forEach((tx, idx) => {
    const tr = new THREE.Mesh(tapeRollGeo, parcelTapeMat);
    tr.position.set(tx, 1.03 + idx * 0.082, 0.18);
    stashRackGroup.add(tr);
  });

  // Shelf 3 & 4: Clear/dark storage bins & vacuum-bagged bricks
  const binGeo = trackGeo(new THREE.BoxGeometry(0.84, 0.46, 0.68));
  const binMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.45, metalness: 0.1 }));
  [-0.56, 0.48].forEach((bx, idx) => {
    const bin = new THREE.Mesh(binGeo, binMat);
    bin.position.set(bx, 2.04, 0);
    bin.rotation.y = idx === 0 ? 0.03 : -0.05;
    stashRackGroup.add(bin);
  });
  const topBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.44, 0.66)), cardboardMat);
  topBox.position.set(-0.32, 2.87, 0);
  stashRackGroup.add(topBox);
  colliders.push({ minX: -6.55, maxX: -4.05, minZ: -6.72, maxZ: -5.52, blocksBullets: true });

  // 4) LEFT-REAR SECURITY & ACCOUNTING FILING STATION (x: [-3.15, -1.85], z: [-6.6, -5.7])
  const filingGroup = new THREE.Group();
  filingGroup.position.set(-2.55, FLOOR_Y, -6.18);
  rootGroup.add(filingGroup);

  const cabinetBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 1.32, 0.78)), oliveCabinetMat);
  cabinetBody.position.set(0, 0.66, 0);
  filingGroup.add(cabinetBody);
  // Two drawer faces (upper closed, lower slightly cracked open with folders)
  const drawerFaceGeo = trackGeo(new THREE.BoxGeometry(0.82, 0.52, 0.05));
  const upperDrawer = new THREE.Mesh(drawerFaceGeo, oliveCabinetMat);
  upperDrawer.position.set(0, 0.96, 0.40);
  filingGroup.add(upperDrawer);
  const lowerDrawer = new THREE.Mesh(drawerFaceGeo, oliveCabinetMat);
  lowerDrawer.position.set(0, 0.36, 0.56);
  filingGroup.add(lowerDrawer);
  const handleSmallGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.04, 0.04));
  [upperDrawer, lowerDrawer].forEach((d) => {
    const h = new THREE.Mesh(handleSmallGeo, stainlessMat);
    h.position.set(0, 0.04, 0.035);
    d.add(h);
  });
  // Manila folders sticking out of open lower drawer
  const manilaMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc9b07a, roughness: 0.85 }));
  for (let fi = 0; fi < 4; fi++) {
    const f = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.34, 0.025)), manilaMat);
    f.position.set(0, 0.44, 0.42 + fi * 0.035);
    f.rotation.x = 0.08 * (fi + 1);
    filingGroup.add(f);
  }

  // CCTV Quad Monitor sitting on top of filing cabinet
  const cctvTex = createCctvQuadTexture();
  disposableTextures.push(cctvTex);
  const monitorCase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.54, 0.46)), safeBodyMat);
  monitorCase.position.set(-0.04, 1.59, 0.02);
  monitorCase.rotation.y = 0.24;
  filingGroup.add(monitorCase);
  const monitorScreen = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.58, 0.44)),
    trackMat(new THREE.MeshBasicMaterial({ map: cctvTex }))
  );
  monitorScreen.position.set(0, 0.01, 0.234);
  monitorCase.add(monitorScreen);

  // Walkie-Talkie Police Scanner beside monitor
  const scannerBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.24, 0.12)), safeBodyMat);
  scannerBody.position.set(0.34, 1.44, 0.12);
  filingGroup.add(scannerBody);
  const scannerAnt = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.014, 0.28, 6)), safeBodyMat);
  scannerAnt.position.set(0.37, 1.66, 0.12);
  filingGroup.add(scannerAnt);

  // Wall-mounted Evidence / Debt Corkboard above filing station
  const corkTex = createCorkboardTexture();
  disposableTextures.push(corkTex);
  const corkFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.72, 1.08, 0.06)), darkWoodMat);
  corkFrame.position.set(-2.45, 2.08, -6.76);
  rootGroup.add(corkFrame);
  const corkFace = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.58, 0.94)),
    trackMat(new THREE.MeshStandardMaterial({ map: corkTex, roughness: 0.92 }))
  );
  corkFace.position.set(0, 0, 0.032);
  corkFrame.add(corkFace);
  colliders.push({ minX: -3.15, maxX: -1.95, minZ: -6.72, maxZ: -5.58 });

  // 5) RIGHT-REAR DRUG PACKAGING & BILL-COUNTING WORKBENCH (x: [+1.65, +3.75], z: [-6.65, -5.6])
  const benchGroup = new THREE.Group();
  benchGroup.position.set(2.72, FLOOR_Y, -6.12);
  rootGroup.add(benchGroup);

  const benchTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.1, 0.96)), darkWoodMat);
  benchTop.position.set(0, 1.15, 0);
  benchGroup.add(benchTop);
  const benchLegGeo = trackGeo(new THREE.BoxGeometry(0.08, 1.12, 0.08));
  [
    [-0.98, -0.4],
    [0.98, -0.4],
    [-0.98, 0.4],
    [0.98, 0.4],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(benchLegGeo, girderSteelMat);
    leg.position.set(lx, 0.56, lz);
    benchGroup.add(leg);
  });

  // Friction Bill-Counting Machine (left side of bench)
  const billCounterGroup = new THREE.Group();
  billCounterGroup.position.set(-0.62, 1.20, 0.04);
  billCounterGroup.rotation.y = -0.18;
  benchGroup.add(billCounterGroup);
  const bcBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.24, 0.36)), safeBodyMat);
  bcBase.position.y = 0.12;
  billCounterGroup.add(bcBase);
  const bcHopper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.16, 0.06)), oxidizedSteelMat);
  bcHopper.position.set(0, 0.28, -0.12);
  bcHopper.rotation.x = -0.35;
  billCounterGroup.add(bcHopper);
  // Crisp cash stack inside hopper & front catcher tray
  const bcBillsIn = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.12, 0.09)), billMat);
  bcBillsIn.position.set(0, 0.29, -0.06);
  bcBillsIn.rotation.x = -0.35;
  billCounterGroup.add(bcBillsIn);
  const bcBillsOut = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.07, 0.12)), billMat);
  bcBillsOut.position.set(0, 0.09, 0.18);
  billCounterGroup.add(bcBillsOut);
  const bcDisplay = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.14, 0.06)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e }))
  );
  bcDisplay.position.set(0.1, 0.18, 0.184);
  billCounterGroup.add(bcDisplay);

  // Stainless Mixing Bowl, Sieve & Unpacked Kilo Brick (center of bench)
  const bowlOuter = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.22, 0.13, 0.14, 16)),
    stainlessMat
  );
  bowlOuter.position.set(-0.02, 1.27, -0.08);
  benchGroup.add(bowlOuter);
  const powderBed = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.19, 0.19, 0.03, 14)),
    whitePowderMat
  );
  powderBed.position.set(-0.02, 1.335, -0.08);
  benchGroup.add(powderBed);
  const benchBrick = createKiloBrick(0.88);
  benchBrick.position.set(0.08, 1.26, 0.22);
  benchBrick.rotation.y = 0.34;
  benchGroup.add(benchBrick);

  // Heat Vacuum Sealer + Clear Pouch Sleeve (right side of bench)
  const sealerBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.11, 0.26)), oxidizedSteelMat);
  sealerBody.position.set(0.62, 1.255, -0.14);
  sealerBody.rotation.y = 0.12;
  benchGroup.add(sealerBody);
  const sealerBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.04, 0.08)), safeBodyMat);
  sealerBar.position.set(0.62, 1.32, -0.08);
  sealerBar.rotation.y = 0.12;
  benchGroup.add(sealerBar);
  const pouchStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.02, 0.28)), kiloPlasticMat);
  pouchStrip.position.set(0.58, 1.21, 0.14);
  pouchStrip.rotation.y = 0.12;
  benchGroup.add(pouchStrip);

  // Articulated Clamp Work Lamp on bench casting warm localized pool
  const clampBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.12, 0.12)), girderSteelMat);
  clampBase.position.set(0.95, 1.24, -0.38);
  benchGroup.add(clampBase);
  const lampArm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.65, 8)), stainlessMat);
  lampArm.position.set(0.88, 1.54, -0.32);
  lampArm.rotation.z = 0.28;
  lampArm.rotation.x = 0.22;
  benchGroup.add(lampArm);
  const lampShade = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.16, 0.18, 12, 1, true)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x1e3f2a, roughness: 0.45, metalness: 0.4, side: THREE.DoubleSide }))
  );
  lampShade.position.set(0.76, 1.82, -0.22);
  lampShade.rotation.x = 0.45;
  benchGroup.add(lampShade);
  const benchBulb = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.055, 8, 8)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xffd28a }))
  );
  benchBulb.position.set(0.76, 1.78, -0.19);
  benchGroup.add(benchBulb);

  const benchLampLight = new THREE.PointLight(0xffb45c, 5.2, 7.5, 1.6);
  benchLampLight.position.set(3.35, FLOOR_Y + 1.65, -6.15);
  benchLampLight.castShadow = false;
  benchLampLight.userData = { noShadow: true };
  rootGroup.add(benchLampLight);

  // Battered metal work stool tucked near bench
  const stoolGroup = new THREE.Group();
  stoolGroup.position.set(2.65, FLOOR_Y, -5.22);
  rootGroup.add(stoolGroup);
  const stoolSeat = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 14)), oxidizedSteelMat);
  stoolSeat.position.y = 0.72;
  stoolGroup.add(stoolSeat);
  const stoolLegGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.02, 0.74, 6));
  [
    [-0.16, -0.16],
    [0.16, -0.16],
    [-0.16, 0.16],
    [0.16, 0.16],
  ].forEach(([sx, sz]) => {
    const sl = new THREE.Mesh(stoolLegGeo, girderSteelMat);
    sl.position.set(sx, 0.36, sz);
    stoolGroup.add(sl);
  });
  colliders.push({ minX: 1.58, maxX: 3.85, minZ: -6.72, maxZ: -5.42 });

  // 6) NORTH-EAST HEAVY COMBINATION SAFE & 55-GAL CHEMICAL DRUM (x: [4.8, 7.0], z: [-6.6, -4.0])
  const safeGroup = new THREE.Group();
  safeGroup.position.set(5.65, FLOOR_Y, -5.95);
  rootGroup.add(safeGroup);
  const safeBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.32, 1.92, 1.08)), safeBodyMat);
  safeBody.position.y = 0.96;
  safeGroup.add(safeBody);
  const safeDoor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.16, 1.74, 0.08)), oxidizedSteelMat);
  safeDoor.position.set(0, 0.96, 0.55);
  safeGroup.add(safeDoor);
  const safeDial = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 14)), stainlessMat);
  safeDial.rotation.x = Math.PI / 2;
  safeDial.position.set(-0.22, 1.12, 0.60);
  safeGroup.add(safeDial);
  const safeSpokeGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.03, 0.03));
  for (let si = 0; si < 3; si++) {
    const sp = new THREE.Mesh(safeSpokeGeo, stainlessMat);
    sp.position.set(0.18, 0.96, 0.62);
    sp.rotation.z = (si * Math.PI) / 3;
    safeGroup.add(sp);
  }
  // Olive Drab Ammo Tin & Black Tactical Duffle sitting atop Safe
  const ammoTin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.24, 0.24)), oliveCabinetMat);
  ammoTin.position.set(-0.28, 2.04, 0.05);
  ammoTin.rotation.y = 0.22;
  safeGroup.add(ammoTin);
  const duffleBag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.64, 0.30, 0.38)), wornLeatherMat);
  duffleBag.position.set(0.26, 2.07, -0.05);
  duffleBag.rotation.y = -0.18;
  safeGroup.add(duffleBag);

  // 55-Gallon Chemical Drum beside Safe
  const chemDrum = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 1.32, 16)), drumBlueMat);
  chemDrum.position.set(6.72, FLOOR_Y + 0.66, -4.45);
  rootGroup.add(chemDrum);
  const drumRibGeo = trackGeo(new THREE.TorusGeometry(0.425, 0.02, 6, 16));
  [FLOOR_Y + 0.42, FLOOR_Y + 0.90].forEach((ry) => {
    const rib = new THREE.Mesh(drumRibGeo, girderSteelMat);
    rib.rotation.x = Math.PI / 2;
    rib.position.set(6.72, ry, -4.45);
    rootGroup.add(rib);
  });
  colliders.push({ minX: 4.85, maxX: 7.25, minZ: -6.72, maxZ: -3.95, blocksBullets: true });

  // 7) SOUTH-WEST ENFORCER LOUNGE & LOCKER (x: [-7.0, -4.0], z: [3.8, 8.1])
  const sofaGroup = new THREE.Group();
  sofaGroup.position.set(-5.6, FLOOR_Y, 6.95);
  sofaGroup.rotation.y = 0.42;
  rootGroup.add(sofaGroup);
  const sofaBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.35, 0.46, 0.98)), wornLeatherMat);
  sofaBase.position.set(0, 0.28, 0);
  sofaGroup.add(sofaBase);
  const sofaBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.35, 0.68, 0.24)), wornLeatherMat);
  sofaBack.position.set(0, 0.72, 0.38);
  sofaGroup.add(sofaBack);
  [-1.08, 1.08].forEach((ax) => {
    const arm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.56, 0.98)), wornLeatherMat);
    arm.position.set(ax, 0.52, 0);
    sofaGroup.add(arm);
  });
  // Low Crate Coffee Table in front of sofa with whiskey bottle & cash
  const coffeeCrate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.38, 0.72)), darkWoodMat);
  coffeeCrate.position.set(0, 0.19, -1.05);
  sofaGroup.add(coffeeCrate);
  const loungeBottle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.075, 0.34, 10)), glassBottleAmberMat);
  loungeBottle.position.set(-0.22, 0.55, -1.02);
  sofaGroup.add(loungeBottle);
  const loungeCash = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.04, 0.11)), billMat);
  loungeCash.position.set(0.24, 0.40, -1.08);
  loungeCash.rotation.y = 0.4;
  sofaGroup.add(loungeCash);
  colliders.push({ minX: -7.1, maxX: -4.05, minZ: 5.25, maxZ: 8.25 });

  // Steel Locker + Aluminum Bat south of Shop Alcove
  const lockerMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 2.45, 0.85)), oliveCabinetMat);
  lockerMesh.position.set(-6.85, FLOOR_Y + 1.225, 4.35);
  rootGroup.add(lockerMesh);
  const batMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.018, 1.05, 8)), stainlessMat);
  batMesh.position.set(-6.38, FLOOR_Y + 0.52, 4.78);
  batMesh.rotation.z = 0.22;
  batMesh.rotation.x = -0.1;
  rootGroup.add(batMesh);
  colliders.push({ minX: -7.3, maxX: -6.25, minZ: 3.8, maxZ: 4.95 });

  // 8) SOUTH-EAST STAGING CORNER: HAND-TRUCK DOLLY, PALLETS & TRASH BIN (x: [3.2, 6.8], z: [6.4, 8.1])
  const dollyGroup = new THREE.Group();
  dollyGroup.position.set(5.45, FLOOR_Y, 7.25);
  dollyGroup.rotation.y = -0.52;
  rootGroup.add(dollyGroup);
  const dollyPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.04, 0.46)), oxidizedSteelMat);
  dollyPlate.position.set(0, 0.12, -0.14);
  dollyGroup.add(dollyPlate);
  const dollyFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 1.45, 0.06)), redCapMat);
  dollyFrame.position.set(0, 0.82, 0.12);
  dollyFrame.rotation.x = 0.14;
  dollyGroup.add(dollyFrame);
  const dollyBox1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.58, 0.52, 0.48)), cardboardMat);
  dollyBox1.position.set(0, 0.40, -0.10);
  dollyGroup.add(dollyBox1);
  const dollyBox2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.44, 0.44)), cardboardMat);
  dollyBox2.position.set(0, 0.88, -0.05);
  dollyGroup.add(dollyBox2);

  // Wooden Pallet Stack & Black Trash Bin
  const palletA = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.45, 0.16, 1.15)), darkWoodMat);
  palletA.position.set(3.55, FLOOR_Y + 0.08, 7.35);
  rootGroup.add(palletA);
  const palletCrate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.64, 0.82)), cardboardMat);
  palletCrate.position.set(3.48, FLOOR_Y + 0.48, 7.32);
  palletCrate.rotation.y = 0.12;
  rootGroup.add(palletCrate);
  const trashBin = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.26, 0.86, 12)), safeBodyMat);
  trashBin.position.set(6.55, FLOOR_Y + 0.43, 7.45);
  rootGroup.add(trashBin);
  colliders.push({ minX: 2.75, maxX: 6.95, minZ: 6.45, maxZ: 8.25 });

  // --- 2. SERVICE CORRIDOR (x: [7.5, 12.2], z: [2.0, 16.0]) ---
  addWallSegment(7.5, 12.4, 1.8, 2.2, darkConcreteWallMat); // North corridor cap
  addWallSegment(12.0, 12.4, 2.0, 16.2, darkConcreteWallMat); // East corridor outer wall
  addWallSegment(7.5, 9.0, 5.0, 5.4, darkConcreteWallMat); // Short return at steel door south side
  addWallSegment(8.6, 9.0, 5.2, 16.0, darkConcreteWallMat); // West corridor wall

  // Overhead industrial steam pipe running along corridor ceiling
  const pipeMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 13.6, 10)), girderSteelMat);
  pipeMesh.rotation.x = Math.PI / 2;
  pipeMesh.position.set(11.4, 5.1, 9.0);
  rootGroup.add(pipeMesh);

  // Corridor red emergency bulkhead fixture + light (non-shadowed)
  const bulkheadEmissive = trackMat(new THREE.MeshBasicMaterial({ color: 0xff2218 }));
  const bulkheadLamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.16, 0.55)), bulkheadEmissive);
  bulkheadLamp.position.set(11.88, 3.8, 8.8);
  rootGroup.add(bulkheadLamp);

  const corridorRedLight = new THREE.PointLight(0xff281c, 9.0, 14.5, 1.5);
  corridorRedLight.position.set(10.5, 3.6, 8.8);
  corridorRedLight.castShadow = false;
  corridorRedLight.userData = { noShadow: true };
  rootGroup.add(corridorRedLight);

  // --- 3. UNDERGROUND PARTY / WAREHOUSE CLUB (x: [-11.0, +15.0], z: [16.0, 44.0]) ---
  // North Club Wall with Corridor Entry Gap at x: [8.8, 12.2]
  addWallSegment(-11.2, 8.8, 15.8, 16.2, brickTintMat);
  addWallSegment(12.2, 15.2, 15.8, 16.2, brickTintMat);
  // Header above corridor doorway
  addWallSegment(8.8, 12.2, 15.8, 16.2, darkConcreteWallMat, 3.7, CEIL_Y, false);

  // Subtle neon sign near corridor entry ("STAFF ONLY")
  const staffSignTex = createClubSignTexture('VIP / STAFF', 'KEEP OUT', '#ef4444');
  disposableTextures.push(staffSignTex);
  const staffSign = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.1, 0.72)),
    trackMat(new THREE.MeshBasicMaterial({ map: staffSignTex }))
  );
  staffSign.position.set(10.5, 4.35, 16.25);
  rootGroup.add(staffSign);

  // West, East, South Club Outer Walls (South wall opens at x: [-1.9, +1.9] to street exit)
  addWallSegment(-11.2, -10.8, 16.0, 44.2, brickTintMat);
  addWallSegment(14.8, 15.2, 16.0, 44.2, brickTintMat);
  addWallSegment(-11.2, -1.9, 43.8, 44.2, darkConcreteWallMat);
  addWallSegment(1.9, 15.2, 43.8, 44.2, darkConcreteWallMat);
  addWallSegment(-1.9, 1.9, 43.8, 44.2, darkConcreteWallMat, 3.4, CEIL_Y, false);

  // Operable Double Steel Exit Doors leading out to the dark warehouse alley/street
  const exitDoorLeftPivot = new THREE.Group();
  exitDoorLeftPivot.position.set(-1.9, FLOOR_Y, 44.0);
  rootGroup.add(exitDoorLeftPivot);
  const exitDoorLeftMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.88, 4.3, 0.22)), heavyDoorSteelMat);
  exitDoorLeftMesh.position.set(0.94, 2.15, 0);
  exitDoorLeftPivot.add(exitDoorLeftMesh);

  const exitDoorRightPivot = new THREE.Group();
  exitDoorRightPivot.position.set(1.9, FLOOR_Y, 44.0);
  rootGroup.add(exitDoorRightPivot);
  const exitDoorRightMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.88, 4.3, 0.22)), heavyDoorSteelMat);
  exitDoorRightMesh.position.set(-0.94, 2.15, 0);
  exitDoorRightPivot.add(exitDoorRightMesh);

  // Keep street doors solid until pushed open during escape
  colliders.push({ minX: -2.0, maxX: 2.0, minZ: 43.6, maxZ: 44.4, requiresClosedExitDoor: true, blocksBullets: true });

  const exitDoorHitMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.0, 4.3, 1.2)), invisibleHitMat);
  exitDoorHitMesh.position.set(0, FLOOR_Y + 2.15, 43.9);
  exitDoorHitMesh.userData = { interactType: 'EXIT_DOORS' };
  rootGroup.add(exitDoorHitMesh);

  const exitSignTex = createClubSignTexture('EXIT', 'LOADING ALLEY', '#b91c1c');
  disposableTextures.push(exitSignTex);
  const exitSign = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.4, 0.8)),
    trackMat(new THREE.MeshBasicMaterial({ map: exitSignTex }))
  );
  exitSign.rotation.y = Math.PI;
  exitSign.position.set(0, 3.9, 43.75);
  rootGroup.add(exitSign);

  // --- EXTERIOR DARK WET CITY NIGHT STREET, ALLEY CLUTTER, TENEMENTS & GETAWAY CAR ---
  const streetExteriorGroup = new THREE.Group();
  streetExteriorGroup.name = 'streetExteriorGroup';
  rootGroup.add(streetExteriorGroup);

  const alleyAsphaltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x353944,
      roughness: 0.36,
      metalness: 0.22,
      map: textures.asphaltMap,
      roughnessMap: textures.asphaltRoughnessMap,
      normalMap: textures.asphaltNormalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      envMapIntensity: 1.55,
    })
  );
  // Tile UVs directly on the road geometry so shared asphalt textures keep sharp grain across 162m
  const alleyGroundGeo = trackGeo(new THREE.PlaneGeometry(162, 26));
  const alleyUv = alleyGroundGeo.attributes.uv;
  for (let ui = 0; ui < alleyUv.count; ui++) {
    alleyUv.setXY(ui, alleyUv.getX(ui) * 5.2, alleyUv.getY(ui) * 1.45);
  }
  const alleyGround = new THREE.Mesh(alleyGroundGeo, alleyAsphaltMat);
  alleyGround.rotation.x = -Math.PI / 2;
  alleyGround.position.set(41.0, FLOOR_Y - 0.02, 55.2); // x: [-40, +122], z: [42.2, 68.2]
  streetExteriorGroup.add(alleyGround);

  // Glossy rain-puddle mirror patches scattered along gutters & crosswalks
  const puddleAlphaTex = createRoadPuddleAlphaTexture();
  disposableTextures.push(puddleAlphaTex);
  const puddleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0b0e14,
      roughness: 0.04,
      metalness: 0.34,
      alphaMap: puddleAlphaTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      envMapIntensity: 2.1,
    })
  );
  [
    [-9.5, 48.2, 5.2, 2.8, 0.2],
    [4.5, 48.8, 4.4, 2.4, -0.35],
    [13.8, 53.5, 5.8, 3.1, 0.15],
    [25.5, 60.2, 6.2, 2.9, -0.2],
    [42.0, 49.0, 5.5, 2.7, 0.3],
    [61.5, 58.6, 6.5, 3.2, -0.15],
    [84.0, 50.2, 5.8, 2.8, 0.25],
  ].forEach(([px, pz, pw, pd, rot]) => {
    const puddle = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(pw, pd)), puddleMat);
    puddle.rotation.x = -Math.PI / 2;
    puddle.rotation.z = rot;
    puddle.position.set(px, FLOOR_Y - 0.013, pz);
    streetExteriorGroup.add(puddle);
  });

  // Raised Concrete Sidewalks, Curbs & Flush Exit Threshold Apron
  const sidewalkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2c2e34,
      roughness: 0.84,
      metalness: 0.06,
      map: textures.wallMap,
      roughnessMap: textures.wallRoughnessMap,
      normalMap: textures.wallNormalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
    })
  );
  const curbMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b3d45, roughness: 0.88, metalness: 0.05 }));
  const roadYellowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9b741c, roughness: 0.68, metalness: 0.05 }));
  const roadWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8e939b, roughness: 0.72, metalness: 0.04 }));
  const corrugatedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x383d46,
      roughness: 0.56,
      metalness: 0.72,
      map: textures.corrugatedMap,
      normalMap: textures.corrugatedNormalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
    })
  );
  const facadeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.06,
      map: textures.facadeWindowMap,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: textures.facadeWindowEmissiveMap,
      emissiveIntensity: 1.25,
    })
  );
  const flyerWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8d2c6,
      roughness: 0.88,
      metalness: 0.02,
      map: textures.flyerCollageMap,
    })
  );
  const dumpsterGreenMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1d2d22, roughness: 0.76, metalness: 0.35 }));
  const rustedSteelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x33241d, roughness: 0.74, metalness: 0.52 }));
  const hazardBollardMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb38214, roughness: 0.48, metalness: 0.25 }));

  // North Sidewalk flanking club exit apron (keeps x: [-2.2, +2.2] flush for smooth walking)
  const northSidewalkW = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(36.0, 0.14, 3.4)), sidewalkMat);
  northSidewalkW.position.set(-20.2, FLOOR_Y + 0.05, 45.7);
  streetExteriorGroup.add(northSidewalkW);
  const northSidewalkE = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(118.0, 0.14, 3.4)), sidewalkMat);
  northSidewalkE.position.set(61.2, FLOOR_Y + 0.05, 45.7);
  streetExteriorGroup.add(northSidewalkE);
  const exitApron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 0.03, 3.4)), sidewalkMat);
  exitApron.position.set(0, FLOOR_Y - 0.005, 45.7);
  streetExteriorGroup.add(exitApron);

  // North & South Curbs + South Sidewalk
  const southSidewalk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(160.0, 0.14, 4.6)), sidewalkMat);
  southSidewalk.position.set(40.0, FLOOR_Y + 0.05, 63.9);
  streetExteriorGroup.add(southSidewalk);
  const southCurb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(160.0, 0.16, 0.28)), curbMat);
  southCurb.position.set(40.0, FLOOR_Y + 0.06, 61.65);
  streetExteriorGroup.add(southCurb);

  // Double yellow road centerlines & zebra crosswalks
  [-0.16, 0.16].forEach((czOff) => {
    const line = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(156, 0.14)), roadYellowMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(40, FLOOR_Y - 0.011, 54.5 + czOff);
    streetExteriorGroup.add(line);
  });
  [-14.5, 24.0].forEach((cx) => {
    for (let zi = 0; zi < 6; zi++) {
      const bar = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.3, 0.58)), roadWhiteMat);
      bar.rotation.x = -Math.PI / 2;
      bar.position.set(cx, FLOOR_Y - 0.01, 48.8 + zi * 2.15);
      streetExteriorGroup.add(bar);
    }
  });
  // Cast-iron gutter storm drain grates
  [-9.0, 10.5, 34.0, 62.0].forEach((gx) => {
    const grate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 0.04, 0.65)), girderSteelMat);
    grate.position.set(gx, FLOOR_Y - 0.005, 47.65);
    streetExteriorGroup.add(grate);
  });

  // Club Rear Exterior Warehouse Wall Trim: Loading Bay Shutter, Flyers, Bollards & Armored Red Exit Cage Lamp
  const rearShutter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.6, 4.2, 0.22)), corrugatedMat);
  rearShutter.position.set(-7.2, FLOOR_Y + 2.1, 44.22);
  streetExteriorGroup.add(rearShutter);
  const rearDockBumper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.2, 0.42, 0.45)), curbMat);
  rearDockBumper.position.set(-7.2, FLOOR_Y + 0.25, 44.38);
  streetExteriorGroup.add(rearDockBumper);

  const exitBulkheadCage = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.26, 0.24)), girderSteelMat);
  exitBulkheadCage.position.set(0, 3.65, 44.24);
  streetExteriorGroup.add(exitBulkheadCage);
  const exitBulkheadBulb = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.52, 0.16, 0.18)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xff3b28 }))
  );
  exitBulkheadBulb.position.set(0, 3.65, 44.31);
  streetExteriorGroup.add(exitBulkheadBulb);

  [-2.55, 2.55].forEach((bx) => {
    const bollard = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.12, 1.05, 10)), hazardBollardMat);
    bollard.position.set(bx, FLOOR_Y + 0.62, 45.25);
    streetExteriorGroup.add(bollard);
  });

  // Wheatpaste flyers & graffiti on club exterior brick wall
  [
    [5.0, 1.15, 44.23, 2.2, 1.35],
    [11.2, 1.25, 44.23, 2.5, 1.45],
    [-4.0, 1.15, 44.23, 1.6, 1.15],
  ].forEach(([fx, fy, fz, fw, fh]) => {
    const poster = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(fw, fh)), flyerWallMat);
    poster.position.set(fx, fy, fz);
    streetExteriorGroup.add(poster);
  });

  // Two Gritty Alley Dumpsters + Trash Bags + Wooden Pallets + Kegs
  const buildDumpster = (dx: number, dz: number, yaw: number, mat: THREE.Material) => {
    const dg = new THREE.Group();
    dg.position.set(dx, FLOOR_Y + 0.12, dz);
    dg.rotation.y = yaw;
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.35, 1.28, 1.45)), mat);
    body.position.y = 0.64;
    dg.add(body);
    const lidMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x101114, roughness: 0.72 }));
    const lid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.42, 0.08, 1.52)), lidMat);
    lid.position.set(0, 1.32, -0.05);
    lid.rotation.x = -0.14;
    dg.add(lid);
    streetExteriorGroup.add(dg);
  };
  buildDumpster(-12.4, 45.35, 0.06, dumpsterGreenMat);
  buildDumpster(7.8, 45.3, -0.04, rustedSteelMat);

  const trashBagMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.24, metalness: 0.18, envMapIntensity: 1.2 }));
  [
    [-10.8, 45.2, 0.34],
    [-10.3, 45.55, 0.28],
    [9.4, 45.15, 0.36],
    [9.9, 45.45, 0.26],
  ].forEach(([tx, tz, tr]) => {
    const bag = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(tr, 0)), trashBagMat);
    bag.scale.set(1.15, 0.78, 1.0);
    bag.position.set(tx, FLOOR_Y + 0.12 + tr * 0.62, tz);
    streetExteriorGroup.add(bag);
  });
  const extPallet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 0.16, 1.1)), darkWoodMat);
  extPallet.position.set(5.2, FLOOR_Y + 0.72, 44.36);
  extPallet.rotation.x = 1.32;
  streetExteriorGroup.add(extPallet);

  // Exterior escape boundary colliders (keeps player in alley around the car while car drives east unimpeded)
  colliders.push({ minX: -16.5, maxX: -15.5, minZ: 43.8, maxZ: 62.0, escapeOnly: true });
  colliders.push({ minX: 22.0, maxX: 23.0, minZ: 43.8, maxZ: 62.0, escapeOnly: true });
  colliders.push({ minX: -16.5, maxX: 23.0, minZ: 58.0, maxZ: 59.0, escapeOnly: true });
  // Car body perimeter collider so player walks cleanly beside the driver door
  colliders.push({ minX: -4.72, maxX: 0.32, minZ: 48.42, maxZ: 50.82, escapeOnly: true });

  // Multi-Story Urban Tenement & Warehouse Streetscapes along South (z=66..75) & North Continuation
  const blockMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x101218, roughness: 0.94 }));
  const fireEscapeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.68, metalness: 0.65 }));
  const addFireEscape = (fx: number, fz: number, floors: number, facingNorth: boolean) => {
    const dir = facingNorth ? -1 : 1;
    for (let fl = 0; fl < floors; fl++) {
      const fy = FLOOR_Y + 3.6 + fl * 3.1;
      const plat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 0.1, 1.15)), fireEscapeMat);
      plat.position.set(fx, fy, fz + dir * 0.58);
      streetExteriorGroup.add(plat);
      const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 0.85, 0.06)), fireEscapeMat);
      rail.position.set(fx, fy + 0.45, fz + dir * 1.12);
      streetExteriorGroup.add(rail);
      if (fl < floors - 1) {
        const ladder = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 3.2, 0.08)), fireEscapeMat);
        ladder.position.set(fx + (fl % 2 === 0 ? 0.9 : -0.9), fy + 1.55, fz + dir * 0.7);
        ladder.rotation.z = fl % 2 === 0 ? 0.32 : -0.32;
        streetExteriorGroup.add(ladder);
      }
    }
  };

  // South street tenements & shuttered shops (facing North toward the street)
  [
    { x: -30, z: 70.2, w: 19, h: 14.5, d: 8.4, fireEsc: false },
    { x: -10, z: 70.0, w: 19.5, h: 16.0, d: 8.2, fireEsc: true, floors: 4 },
    { x: 11, z: 70.4, w: 20.5, h: 13.5, d: 8.6, fireEsc: false },
    { x: 33, z: 70.0, w: 21.0, h: 16.8, d: 8.2, fireEsc: true, floors: 4 },
    { x: 55, z: 70.3, w: 20.0, h: 12.8, d: 8.4, fireEsc: false },
    { x: 77, z: 70.0, w: 21.5, h: 15.5, d: 8.2, fireEsc: true, floors: 4 },
    { x: 100, z: 70.2, w: 22.0, h: 14.0, d: 8.4, fireEsc: false },
  ].forEach((b, idx) => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(b.w, b.h, b.d)), facadeMat);
    mesh.position.set(b.x, FLOOR_Y + b.h * 0.5, b.z);
    streetExteriorGroup.add(mesh);
    const parapet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(b.w + 0.4, 0.55, b.d + 0.4)), blockMat);
    parapet.position.set(b.x, FLOOR_Y + b.h + 0.25, b.z);
    streetExteriorGroup.add(parapet);
    // Ground-floor corrugated steel storefront shutter
    const shutter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(b.w * 0.62, 3.1, 0.25)), corrugatedMat);
    shutter.position.set(b.x, FLOOR_Y + 1.65, b.z - b.d * 0.5 - 0.05);
    streetExteriorGroup.add(shutter);
    if (b.fireEsc) {
      addFireEscape(b.x + (idx % 2 === 0 ? -3.0 : 3.0), b.z - b.d * 0.5, b.floors ?? 3, true);
    }
  });

  // Rooftop Wooden Water Tower & AC Units on South Tenements
  const waterTowerGroup = new THREE.Group();
  waterTowerGroup.position.set(11.0, FLOOR_Y + 13.5, 69.0);
  streetExteriorGroup.add(waterTowerGroup);
  [[-0.85, -0.85], [0.85, -0.85], [-0.85, 0.85], [0.85, 0.85]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 2.6, 0.16)), girderSteelMat);
    leg.position.set(lx, 1.3, lz);
    waterTowerGroup.add(leg);
  });
  const tankBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.45, 1.45, 2.7, 14)), darkWoodMat);
  tankBody.position.y = 3.85;
  waterTowerGroup.add(tankBody);
  const tankRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.65, 1.05, 14)), blockMat);
  tankRoof.position.y = 5.65;
  waterTowerGroup.add(tankRoof);

  // Gritty Neon Storefront Signs along South Street (visible exiting club & driving off!)
  [
    { x: 6.5, y: FLOOR_Y + 3.9, z: 65.8, main: '24H LIQUOR', sub: 'COLD BEER // LOTTO', col: '#ff2a4d', w: 4.8, h: 1.45 },
    { x: 31.0, y: FLOOR_Y + 4.1, z: 65.7, main: 'PAWN SHOP', sub: 'GOLD // GUNS // CASH', col: '#f59e0b', w: 5.0, h: 1.45 },
    { x: 74.0, y: FLOOR_Y + 4.4, z: 65.7, main: 'STAR MOTEL', sub: 'VACANCY // HOURLY', col: '#22d3ee', w: 5.2, h: 1.5 },
  ].forEach((sn) => {
    const stex = createClubSignTexture(sn.main, sn.sub, sn.col);
    disposableTextures.push(stex);
    const smesh = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(sn.w, sn.h)),
      trackMat(new THREE.MeshBasicMaterial({ map: stex }))
    );
    smesh.rotation.y = Math.PI;
    smesh.position.set(sn.x, sn.y, sn.z);
    streetExteriorGroup.add(smesh);
  });

  // North Side Extensions West & East of the Club (fenced scrap yard + neighboring brick factories)
  const westNeighbor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(24, 11.5, 9)), facadeMat);
  westNeighbor.position.set(-24.0, FLOOR_Y + 5.75, 39.5);
  streetExteriorGroup.add(westNeighbor);

  // Chain-link fenced scrap yard immediately east of club (x: 15.2..28.5, z = 44.0)
  const yardChainTex = createChainLinkTexture();
  disposableTextures.push(yardChainTex);
  const yardFenceMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x707884,
      map: yardChainTex,
      alphaTest: 0.35,
      roughness: 0.45,
      metalness: 0.85,
      side: THREE.DoubleSide,
    })
  );
  const yardFence = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(13.2, 2.85)), yardFenceMat);
  yardFence.position.set(21.8, FLOOR_Y + 1.45, 44.0);
  streetExteriorGroup.add(yardFence);
  for (let fx = 15.4; fx <= 28.4; fx += 3.25) {
    const fpost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 3.05, 6)), girderSteelMat);
    fpost.position.set(fx, FLOOR_Y + 1.52, 44.0);
    streetExteriorGroup.add(fpost);
  }
  const yardContainer = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 2.9, 2.7)), rustedSteelMat);
  yardContainer.position.set(22.2, FLOOR_Y + 1.45, 39.6);
  yardContainer.rotation.y = 0.08;
  streetExteriorGroup.add(yardContainer);

  // Continuous East North-side urban warehouses (x: 38..112)
  [
    { x: 40, z: 39.6, w: 22, h: 12.2, d: 8.6 },
    { x: 64, z: 39.4, w: 22, h: 14.8, d: 8.8 },
    { x: 88, z: 39.6, w: 22, h: 11.8, d: 8.6 },
    { x: 110, z: 39.5, w: 20, h: 15.0, d: 8.8 },
  ].forEach((nb) => {
    const nbMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(nb.w, nb.h, nb.d)), facadeMat);
    nbMesh.position.set(nb.x, FLOOR_Y + nb.h * 0.5, nb.z);
    streetExteriorGroup.add(nbMesh);
    const nbShut = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.0, 3.6, 0.24)), corrugatedMat);
    nbShut.position.set(nb.x - 3.5, FLOOR_Y + 1.8, nb.z + nb.d * 0.5 + 0.04);
    streetExteriorGroup.add(nbShut);
  });

  // Distant City Night Skyline Silhouette Backdrop (seals deep street horizon during drive-off)
  const skylineMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x07090e, roughness: 0.96 }));
  [
    [-18, 92, 22, 34, 14],
    [16, 96, 26, 42, 16],
    [54, 94, 24, 38, 15],
    [94, 95, 28, 46, 16],
    [134, 56, 14, 36, 48],
  ].forEach(([sx, sz, sw, sh, sd]) => {
    const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sw, sh, sd)), skylineMat);
    tower.position.set(sx, FLOOR_Y + sh * 0.5, sz);
    streetExteriorGroup.add(tower);
  });

  // 6 Gooseneck Sodium Streetlamps + Subtle Volumetric Lamp Haze Cones along Drive-Off Street
  const lampConeGeo = trackGeo(new THREE.ConeGeometry(4.2, 6.4, 14, 1, true));
  const lampConeMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffa63a,
      transparent: true,
      opacity: 0.045,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  const lampBulbMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffbe55 }));
  [
    { x: -9.5, z: 46.4, armDir: 1 },
    { x: 14.0, z: 62.2, armDir: -1 },
    { x: 32.0, z: 46.4, armDir: 1 },
    { x: 56.0, z: 62.2, armDir: -1 },
    { x: 78.0, z: 46.4, armDir: 1 },
    { x: 102.0, z: 62.2, armDir: -1 },
  ].forEach((sl) => {
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.13, 6.4, 8)), girderSteelMat);
    pole.position.set(sl.x, FLOOR_Y + 3.2, sl.z);
    streetExteriorGroup.add(pole);

    const arm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.12, 1.85)), girderSteelMat);
    arm.position.set(sl.x, FLOOR_Y + 6.32, sl.z + sl.armDir * 0.85);
    arm.rotation.x = sl.armDir * 0.12;
    streetExteriorGroup.add(arm);

    const head = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.14, 0.54)), girderSteelMat);
    head.position.set(sl.x, FLOOR_Y + 6.38, sl.z + sl.armDir * 1.65);
    streetExteriorGroup.add(head);

    const bulb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.08, 0.42)), lampBulbMat);
    bulb.position.set(sl.x, FLOOR_Y + 6.29, sl.z + sl.armDir * 1.65);
    streetExteriorGroup.add(bulb);

    const haze = new THREE.Mesh(lampConeGeo, lampConeMat);
    haze.position.set(sl.x, FLOOR_Y + 3.1, sl.z + sl.armDir * 1.65);
    streetExteriorGroup.add(haze);
  });

  // Wooden Utility Poles + Sagging Overhead Catenary Power Cables along South Curb
  const utilPolePositions = [-22, 2, 26, 50, 74, 98];
  const cableMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x090a0d }));
  utilPolePositions.forEach((ux, ui) => {
    const upole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.15, 7.6, 8)), darkWoodMat);
    upole.position.set(ux, FLOOR_Y + 3.8, 62.7);
    streetExteriorGroup.add(upole);
    const crossarm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.14, 2.2)), darkWoodMat);
    crossarm.position.set(ux, FLOOR_Y + 7.1, 62.7);
    streetExteriorGroup.add(crossarm);
    if (ui % 2 === 1) {
      const xfmr = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.72, 10)), girderSteelMat);
      xfmr.position.set(ux, FLOOR_Y + 5.8, 62.38);
      streetExteriorGroup.add(xfmr);
    }
    if (ui < utilPolePositions.length - 1) {
      const nextX = utilPolePositions[ui + 1];
      [-0.85, 0.85].forEach((cz) => {
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(ux, FLOOR_Y + 7.05, 62.7 + cz),
          new THREE.Vector3((ux + nextX) * 0.5, FLOOR_Y + 5.85, 62.7 + cz),
          new THREE.Vector3(nextX, FLOOR_Y + 7.05, 62.7 + cz)
        );
        const wireGeo = trackGeo(new THREE.TubeGeometry(curve, 10, 0.022, 4, false));
        streetExteriorGroup.add(new THREE.Mesh(wireGeo, cableMat));
      });
    }
  });

  // Parked Beat-Up Sedan Curbside Across the Street (x = 18.5, z = 59.8)
  const beaterGroup = new THREE.Group();
  beaterGroup.position.set(18.5, FLOOR_Y, 59.8);
  beaterGroup.rotation.y = Math.PI + 0.03;
  streetExteriorGroup.add(beaterGroup);
  const beaterPaintMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1a222b, roughness: 0.58, metalness: 0.42 }));
  const beaterGlassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x080a0f, roughness: 0.14, metalness: 0.6 }));
  const beaterTireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0a0a0d, roughness: 0.9 }));
  const bHull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.45, 0.72, 1.85)), beaterPaintMat);
  bHull.position.y = 0.62;
  beaterGroup.add(bHull);
  const bCabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.58, 1.58)), beaterGlassMat);
  bCabin.position.set(-0.22, 1.24, 0);
  beaterGroup.add(bCabin);
  [[-1.38, -0.88], [-1.38, 0.88], [1.38, -0.88], [1.38, 0.88]].forEach(([wx, wz]) => {
    const bw = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.35, 0.35, 0.24, 12)), beaterTireMat);
    bw.rotation.x = Math.PI / 2;
    bw.position.set(wx, 0.35, wz);
    beaterGroup.add(bw);
  });

  // Manhole Covers & Rising Translucent Street Steam Wisps
  const steamTex = createSteamWispTexture();
  disposableTextures.push(steamTex);
  const steamMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: steamTex,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const streetSteamWisps: { mesh: THREE.Mesh; baseY: number; phase: number }[] = [];
  [
    [10.2, 51.2, 0.0],
    [35.8, 55.4, 2.1],
  ].forEach(([mx, mz, ph]) => {
    const manhole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.45, 0.03, 14)), girderSteelMat);
    manhole.position.set(mx, FLOOR_Y - 0.008, mz);
    streetExteriorGroup.add(manhole);

    [0, Math.PI * 0.5].forEach((rotY, ri) => {
      const wisp = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.75, 2.9)), steamMat);
      wisp.position.set(mx, FLOOR_Y + 1.35, mz);
      wisp.rotation.y = rotY + ri * 0.3;
      streetExteriorGroup.add(wisp);
      streetSteamWisps.push({ mesh: wisp, baseY: FLOOR_Y + 1.35, phase: ph + ri * 1.4 });
    });
  });

  // Persistent Non-Shadowed Exterior Lights (intensity=0 when seated inside sealed room)
  const alleyStreetLight = new THREE.PointLight(0xffa438, 18.5, 34, 1.35);
  alleyStreetLight.position.set(-7.5, 4.9, 48.2);
  alleyStreetLight.castShadow = false;
  alleyStreetLight.userData = { noShadow: true };
  rootGroup.add(alleyStreetLight);

  const alleyEastStreetLight = new THREE.PointLight(0xff9b32, 0, 38, 1.28);
  alleyEastStreetLight.position.set(28.0, 5.2, 51.5);
  alleyEastStreetLight.castShadow = false;
  alleyEastStreetLight.userData = { noShadow: true };
  rootGroup.add(alleyEastStreetLight);

  const alleyStorefrontLight = new THREE.PointLight(0xff384d, 0, 24, 1.35);
  alleyStorefrontLight.position.set(7.5, 3.2, 60.5);
  alleyStorefrontLight.castShadow = false;
  alleyStorefrontLight.userData = { noShadow: true };
  rootGroup.add(alleyStorefrontLight);

  // Detailed Multi-Part Matte-Black Sport/Muscle Getaway Sedan parked curbside facing +X (East)
  const getawayCarGroup = new THREE.Group();
  const CAR_PARK_POS = new THREE.Vector3(-2.2, FLOOR_Y - 0.02, 49.6);
  getawayCarGroup.position.copy(CAR_PARK_POS);
  rootGroup.add(getawayCarGroup);

  // Soft Grounded Contact Shadow directly beneath chassis
  const carShadowCanvas = document.createElement('canvas');
  carShadowCanvas.width = 256;
  carShadowCanvas.height = 128;
  const sctx = carShadowCanvas.getContext('2d')!;
  const sGrad = sctx.createRadialGradient(128, 64, 18, 128, 64, 122);
  sGrad.addColorStop(0, 'rgba(0,0,0,0.82)');
  sGrad.addColorStop(0.65, 'rgba(0,0,0,0.46)');
  sGrad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = sGrad;
  sctx.fillRect(0, 0, 256, 128);
  const carShadowTex = new THREE.CanvasTexture(carShadowCanvas);
  carShadowTex.colorSpace = THREE.SRGBColorSpace;
  disposableTextures.push(carShadowTex);
  const carContactShadow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(5.6, 2.75)),
    trackMat(new THREE.MeshBasicMaterial({ map: carShadowTex, transparent: true, depthWrite: false, opacity: 0.72 }))
  );
  carContactShadow.rotation.x = -Math.PI / 2;
  carContactShadow.position.set(0, 0.02, 0);
  getawayCarGroup.add(carContactShadow);

  const carBodyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x101218,
      roughness: 0.24,
      metalness: 0.78,
      clearcoat: 0.94,
      clearcoatRoughness: 0.14,
      normalMap: textures.gunMetalNormalMap,
      normalScale: new THREE.Vector2(0.14, 0.14),
      envMapIntensity: 1.35,
    })
  );
  const carTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16181e,
      roughness: 0.72,
      metalness: 0.28,
      normalMap: textures.gunMetalNormalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
    })
  );
  const carInteriorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x121216,
      roughness: 0.86,
      metalness: 0.10,
      normalMap: textures.cloakNormalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
    })
  );
  const carSeatLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c1719,
      roughness: 0.70,
      metalness: 0.08,
      normalMap: textures.cloakNormalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
    })
  );
  const carChromeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa8b0bc, roughness: 0.18, metalness: 0.95 }));
  const carGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x070a0f,
      roughness: 0.06,
      metalness: 0.12,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x09090c, roughness: 0.92, metalness: 0.04 }));
  const rimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c626d, roughness: 0.28, metalness: 0.9 }));
  const rotorMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x767c85, roughness: 0.42, metalness: 0.86 }));
  const caliperMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.4, metalness: 0.35 }));
  const headlightOffMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9aa2aa, roughness: 0.18, metalness: 0.65, emissive: new THREE.Color(0x000000), emissiveIntensity: 0 }));
  const headlightOnMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfff3d4 }));
  const amberMarkerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: new THREE.Color(0x78350f), emissiveIntensity: 0.35, roughness: 0.25 }));
  const taillightMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: new THREE.Color(0xdc2626), emissiveIntensity: 0.75, roughness: 0.2 }));

  // 1. Sculpted Exterior Hood, Nose & Rear Quarter Shells (leaves cockpit interior open!)
  const hoodShape = new THREE.Shape();
  hoodShape.moveTo(0.68, 0.34);
  hoodShape.lineTo(2.38, 0.34);
  hoodShape.lineTo(2.44, 0.56);
  hoodShape.lineTo(2.36, 0.80);
  hoodShape.lineTo(1.88, 0.89);
  hoodShape.lineTo(0.84, 0.95);
  hoodShape.lineTo(0.68, 0.94);
  hoodShape.closePath();
  const hoodGeo = trackGeo(new THREE.ExtrudeGeometry(hoodShape, { depth: 1.92, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 2 }));
  hoodGeo.translate(0, 0, -0.96);
  const hoodMesh = new THREE.Mesh(hoodGeo, carBodyMat);
  getawayCarGroup.add(hoodMesh);

  // Subtle aggressive hood power bulge
  const hoodBulge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.18, 0.07, 0.86)), carBodyMat);
  hoodBulge.position.set(1.48, 0.93, 0);
  hoodBulge.rotation.z = -0.055;
  getawayCarGroup.add(hoodBulge);

  // Rear trunk & quarter deck (-2.40 .. -0.98)
  const trunkShape = new THREE.Shape();
  trunkShape.moveTo(-2.40, 0.36);
  trunkShape.lineTo(-0.98, 0.36);
  trunkShape.lineTo(-0.98, 0.98);
  trunkShape.lineTo(-1.38, 1.00);
  trunkShape.lineTo(-2.28, 0.94);
  trunkShape.lineTo(-2.42, 0.72);
  trunkShape.closePath();
  const trunkGeo = trackGeo(new THREE.ExtrudeGeometry(trunkShape, { depth: 1.92, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 2 }));
  trunkGeo.translate(0, 0, -0.96);
  const trunkMesh = new THREE.Mesh(trunkGeo, carBodyMat);
  getawayCarGroup.add(trunkMesh);

  // Trunk lip spoiler
  const lipSpoiler = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.06, 1.84)), carTrimMat);
  lipSpoiler.position.set(-2.30, 0.99, 0);
  lipSpoiler.rotation.z = 0.25;
  getawayCarGroup.add(lipSpoiler);

  // Cabin floorpan, firewall, rear bulkhead & lower rocker sills (open cockpit center!)
  const floorPan = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.76, 0.14, 1.92)), carInteriorMat);
  floorPan.position.set(-0.14, 0.38, 0);
  getawayCarGroup.add(floorPan);

  const passengerRocker = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.80, 0.56, 0.14)), carBodyMat);
  passengerRocker.position.set(-0.15, 0.67, 0.91);
  getawayCarGroup.add(passengerRocker);

  const driverSideSkirt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.86, 0.14, 0.16)), carTrimMat);
  driverSideSkirt.position.set(-0.15, 0.34, -0.94);
  getawayCarGroup.add(driverSideSkirt);
  const passengerSideSkirt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.86, 0.14, 0.16)), carTrimMat);
  passengerSideSkirt.position.set(-0.15, 0.34, 0.94);
  getawayCarGroup.add(passengerSideSkirt);

  // Matte-carbon front chin splitter, side air dam & rear diffuser
  const frontSplitter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.06, 2.02)), carTrimMat);
  frontSplitter.position.set(2.38, 0.33, 0);
  getawayCarGroup.add(frontSplitter);

  const rearDiffuser = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.14, 1.86)), carTrimMat);
  rearDiffuser.position.set(-2.38, 0.36, 0);
  getawayCarGroup.add(rearDiffuser);

  // Recessed Front Mesh Grille + Horizontal Gunmetal Slats
  const grilleRecess = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.26, 1.12)), blockMat);
  grilleRecess.position.set(2.41, 0.62, 0);
  getawayCarGroup.add(grilleRecess);
  [-0.06, 0.02, 0.09].forEach((gy) => {
    const slat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.022, 1.06)), carChromeMat);
    slat.position.set(2.44, 0.62 + gy, 0);
    getawayCarGroup.add(slat);
  });

  // Twin Chrome Exhaust Pipes under Rear Diffuser
  const exhaustGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.056, 0.22, 12));
  exhaustGeo.rotateZ(Math.PI / 2);
  [-0.64, 0.64].forEach((ez) => {
    const pipe = new THREE.Mesh(exhaustGeo, carChromeMat);
    pipe.position.set(-2.45, 0.36, ez);
    getawayCarGroup.add(pipe);
  });

  // Rear Plate ("NO TRACE")
  const plateCanvas = document.createElement('canvas');
  plateCanvas.width = 192;
  plateCanvas.height = 96;
  const pctx = plateCanvas.getContext('2d')!;
  pctx.fillStyle = '#14151a';
  pctx.fillRect(0, 0, 192, 96);
  pctx.strokeStyle = '#52525b';
  pctx.lineWidth = 6;
  pctx.strokeRect(5, 5, 182, 86);
  pctx.fillStyle = '#d4d4d8';
  pctx.font = 'bold 28px monospace';
  pctx.textAlign = 'center';
  pctx.textBaseline = 'middle';
  pctx.fillText('7X4-901', 96, 50);
  const plateTex = new THREE.CanvasTexture(plateCanvas);
  plateTex.colorSpace = THREE.SRGBColorSpace;
  disposableTextures.push(plateTex);
  const rearPlate = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.42, 0.20)),
    trackMat(new THREE.MeshBasicMaterial({ map: plateTex }))
  );
  rearPlate.rotation.y = -Math.PI / 2;
  rearPlate.position.set(-2.445, 0.63, 0);
  getawayCarGroup.add(rearPlate);

  // 2. Sculpted Roofline, A/B/C Pillars & Clear/Tinted Glass Greenhouse
  const roofShell = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.62, 0.08, 1.56)), carBodyMat);
  roofShell.position.set(-0.24, 1.53, 0);
  getawayCarGroup.add(roofShell);

  const headliner = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.56, 0.03, 1.48)), carInteriorMat);
  headliner.position.set(-0.24, 1.49, 0);
  getawayCarGroup.add(headliner);

  // A-Pillars (raked windshield posts) & C-Pillars (fastback rear buttresses) + B-pillars
  [-0.77, 0.77].forEach((pz) => {
    const aPillar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.72, 0.08)), carBodyMat);
    aPillar.position.set(0.69, 1.24, pz);
    aPillar.rotation.z = 0.54;
    getawayCarGroup.add(aPillar);

    const cPillar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.76, 0.12)), carBodyMat);
    cPillar.position.set(-1.18, 1.24, pz);
    cPillar.rotation.z = -0.62;
    getawayCarGroup.add(cPillar);

    const bPillar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.56, 0.07)), carTrimMat);
    bPillar.position.set(-0.32, 1.24, pz * 1.06);
    getawayCarGroup.add(bPillar);
  });

  const windshield = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.68, 1.48)), carGlassMat);
  windshield.position.set(0.71, 1.24, 0);
  windshield.rotation.z = 0.54;
  getawayCarGroup.add(windshield);

  const rearGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.72, 1.46)), carGlassMat);
  rearGlass.position.set(-1.20, 1.24, 0);
  rearGlass.rotation.z = -0.62;
  getawayCarGroup.add(rearGlass);

  const passengerWindowGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.55, 0.48, 0.03)), carGlassMat);
  passengerWindowGlass.position.set(-0.24, 1.23, 0.82);
  getawayCarGroup.add(passengerWindowGlass);

  // Wing side mirrors (passenger + driver mirror attached near A-pillar)
  [0.98, -0.98].forEach((mz) => {
    const mirrorHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.11, 0.22)), carBodyMat);
    mirrorHousing.position.set(0.55, 1.03, mz + (mz > 0 ? 0.10 : -0.10));
    getawayCarGroup.add(mirrorHousing);
  });

  // 3. Detailed Cockpit Interior (Seats, Center Console, Gear Shifter, Dashboard + Live Gauge Texture, Steering Wheel, Ignition Key)
  // Driver & Passenger Contoured Sport Bucket Seats
  [-0.44, 0.44].forEach((sz) => {
    const seatBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.14, 0.50)), carSeatLeatherMat);
    seatBase.position.set(-0.22, 0.56, sz);
    getawayCarGroup.add(seatBase);

    const seatBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.64, 0.48)), carSeatLeatherMat);
    seatBack.position.set(-0.46, 0.89, sz);
    seatBack.rotation.z = 0.22;
    getawayCarGroup.add(seatBack);

    const headrest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.20, 0.24)), carSeatLeatherMat);
    headrest.position.set(-0.54, 1.28, sz);
    getawayCarGroup.add(headrest);
  });

  // Center Console + Shifter Boot + Tactile Gear Lever
  const centerConsole = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.26, 0.34, 0.30)), carInteriorMat);
  centerConsole.position.set(0.05, 0.62, 0);
  getawayCarGroup.add(centerConsole);

  const shifterGate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.03, 0.16)), carChromeMat);
  shifterGate.position.set(0.32, 0.80, 0);
  getawayCarGroup.add(shifterGate);

  const carShifterPivot = new THREE.Group();
  carShifterPivot.position.set(0.32, 0.80, 0);
  getawayCarGroup.add(carShifterPivot);
  const shifterStalk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.018, 0.19, 8)), carChromeMat);
  shifterStalk.position.set(0, 0.095, 0);
  carShifterPivot.add(shifterStalk);
  const shifterKnob = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.038, 12, 10)), carSeatLeatherMat);
  shifterKnob.position.set(0, 0.19, 0);
  carShifterPivot.add(shifterKnob);

  // Sculpted Dashboard Cowl + Steering Column + Canvas Instrument Cluster
  const dashBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.50, 0.38, 1.66)), carInteriorMat);
  dashBody.position.set(0.66, 0.86, 0);
  getawayCarGroup.add(dashBody);

  const dashHood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.14, 0.56)), carInteriorMat);
  dashHood.position.set(0.54, 1.07, -0.44);
  getawayCarGroup.add(dashHood);

  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 512;
  dashCanvas.height = 192;
  const dashCtx = dashCanvas.getContext('2d')!;
  const dashTex = new THREE.CanvasTexture(dashCanvas);
  dashTex.colorSpace = THREE.SRGBColorSpace;
  disposableTextures.push(dashTex);

  const setCarDashboardState = (ignitionOn: boolean, rpmFrac = 0, speedMph = 0) => {
    dashCtx.fillStyle = '#06070a';
    dashCtx.fillRect(0, 0, 512, 192);

    const drawDial = (cx: number, cy: number, r: number, frac: number, label: string, redZoneStart: number) => {
      dashCtx.strokeStyle = ignitionOn ? '#404552' : '#1b1d24';
      dashCtx.lineWidth = 4;
      dashCtx.beginPath();
      dashCtx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * 2.22);
      dashCtx.stroke();

      for (let t = 0; t <= 10; t++) {
        const a = Math.PI * 0.78 + (t / 10) * Math.PI * 1.44;
        const isRed = t / 10 >= redZoneStart;
        dashCtx.strokeStyle = ignitionOn ? (isRed ? '#ef4444' : '#e5e7eb') : '#2a2d36';
        dashCtx.lineWidth = t % 2 === 0 ? 3 : 1.5;
        dashCtx.beginPath();
        dashCtx.moveTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14));
        dashCtx.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
        dashCtx.stroke();
      }

      dashCtx.fillStyle = ignitionOn ? '#9ca3af' : '#262932';
      dashCtx.font = 'bold 14px monospace';
      dashCtx.textAlign = 'center';
      dashCtx.fillText(label, cx, cy + 36);

      const needleA = Math.PI * 0.78 + THREE.MathUtils.clamp(frac, 0, 1) * Math.PI * 1.44;
      dashCtx.strokeStyle = ignitionOn ? '#ef4444' : '#3a1c1c';
      dashCtx.lineWidth = 4;
      dashCtx.beginPath();
      dashCtx.moveTo(cx, cy);
      dashCtx.lineTo(cx + Math.cos(needleA) * (r - 12), cy + Math.sin(needleA) * (r - 12));
      dashCtx.stroke();

      dashCtx.fillStyle = ignitionOn ? '#d4d4d8' : '#22242c';
      dashCtx.beginPath();
      dashCtx.arc(cx, cy, 8, 0, Math.PI * 2);
      dashCtx.fill();
    };

    drawDial(150, 100, 68, rpmFrac, 'RPM x1000', 0.8);
    drawDial(362, 100, 68, Math.min(1, speedMph / 120), 'MPH', 1.1);

    if (ignitionOn) {
      dashCtx.fillStyle = rpmFrac > 0.08 ? '#22c55e' : '#f59e0b';
      dashCtx.font = 'bold 15px monospace';
      dashCtx.textAlign = 'center';
      dashCtx.fillText(rpmFrac > 0.08 ? 'RUN' : 'ACC', 256, 76);

      if (rpmFrac < 0.08) {
        dashCtx.fillStyle = '#ef4444';
        dashCtx.fillText('BAT', 256, 114);
        dashCtx.fillStyle = '#f59e0b';
        dashCtx.fillText('CHK', 256, 136);
      } else {
        dashCtx.fillStyle = '#9ca3af';
        dashCtx.fillText(`${Math.round(speedMph)}`, 256, 122);
      }
    }
    dashTex.needsUpdate = true;
  };
  setCarDashboardState(false, 0, 0);

  const dashClusterScreen = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.46, 0.17)),
    trackMat(new THREE.MeshBasicMaterial({ map: dashTex }))
  );
  dashClusterScreen.rotation.y = -Math.PI / 2;
  dashClusterScreen.position.set(0.415, 1.03, -0.44);
  getawayCarGroup.add(dashClusterScreen);

  // Steering Column + 3-Spoke Steering Wheel + Ignition Cylinder & Rotating Metal Key
  const steeringColumn = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.068, 0.30, 12)), carTrimMat);
  steeringColumn.rotation.z = Math.PI / 2 - 0.25;
  steeringColumn.position.set(0.39, 0.99, -0.44);
  getawayCarGroup.add(steeringColumn);

  const carSteeringWheelPivot = new THREE.Group();
  carSteeringWheelPivot.position.set(0.28, 1.03, -0.44);
  carSteeringWheelPivot.rotation.z = 0.25;
  getawayCarGroup.add(carSteeringWheelPivot);

  const wheelRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.17, 0.022, 8, 22)), carSeatLeatherMat);
  wheelRim.rotation.y = Math.PI / 2;
  carSteeringWheelPivot.add(wheelRim);
  const wheelHub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.04, 12)), carTrimMat);
  wheelHub.rotation.z = Math.PI / 2;
  carSteeringWheelPivot.add(wheelHub);
  [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].forEach((sa) => {
    const spoke = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.14, 0.028)), carChromeMat);
    spoke.position.set(0, Math.cos(sa) * 0.085, Math.sin(sa) * 0.085);
    spoke.rotation.x = sa;
    carSteeringWheelPivot.add(spoke);
  });

  // Tactile Ignition Cylinder & Turnable Key Fob on right side of steering column
  const ignBezel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.03, 12)), carChromeMat);
  ignBezel.rotation.x = Math.PI / 2;
  ignBezel.position.set(0.39, 0.97, -0.37);
  getawayCarGroup.add(ignBezel);

  const carIgnitionKeyPivot = new THREE.Group();
  carIgnitionKeyPivot.position.set(0.39, 0.97, -0.355);
  getawayCarGroup.add(carIgnitionKeyPivot);
  const keyBlade = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.016, 0.04)), carChromeMat);
  keyBlade.position.set(0, 0, 0.02);
  carIgnitionKeyPivot.add(keyBlade);
  const keyFobHead = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.036, 0.042)), carTrimMat);
  keyFobHead.position.set(0, 0, 0.052);
  carIgnitionKeyPivot.add(keyFobHead);

  // Interactive cockpit raycast targets
  const carIgnitionHitMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.38, 0.45)), invisibleHitMat);
  carIgnitionHitMesh.position.set(0.38, 0.98, -0.36);
  carIgnitionHitMesh.userData = { interactType: 'CAR_IGNITION' };
  getawayCarGroup.add(carIgnitionHitMesh);

  const carShifterHitMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.44, 0.42)), invisibleHitMat);
  carShifterHitMesh.position.set(0.32, 0.88, 0);
  carShifterHitMesh.userData = { interactType: 'CAR_SHIFTER' };
  getawayCarGroup.add(carShifterHitMesh);

  // 4. Hinged Sculpted Driver Door facing warehouse (-Z side)
  const carDriverDoorPivot = new THREE.Group();
  carDriverDoorPivot.position.set(0.68, 0.67, -0.91);
  getawayCarGroup.add(carDriverDoorPivot);
  const driverDoorPanel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.48, 0.56, 0.11)), carBodyMat);
  driverDoorPanel.position.set(-0.74, 0.0, 0);
  carDriverDoorPivot.add(driverDoorPanel);
  const driverDoorArmrest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.10, 0.09)), carSeatLeatherMat);
  driverDoorArmrest.position.set(-0.74, 0.06, 0.08);
  carDriverDoorPivot.add(driverDoorArmrest);
  const driverDoorHandle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.038, 0.04)), carChromeMat);
  driverDoorHandle.position.set(-1.18, 0.14, -0.065);
  carDriverDoorPivot.add(driverDoorHandle);
  const driverDoorWindow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.26, 0.44, 0.03)), carGlassMat);
  driverDoorWindow.position.set(-0.76, 0.50, 0.03);
  carDriverDoorPivot.add(driverDoorWindow);

  const carDoorHitMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 1.5, 1.1)), invisibleHitMat);
  carDoorHitMesh.position.set(-0.15, 0.88, -1.12);
  carDoorHitMesh.userData = { interactType: 'CAR_DOOR' };
  getawayCarGroup.add(carDoorHitMesh);

  // 5. Realistic Multi-Spoke Wheels, Wide Beveled Tires & Ventilated Brake Assemblies
  const carWheels: THREE.Group[] = [];
  const tireProfilePts = [
    new THREE.Vector2(0.24, -0.14),
    new THREE.Vector2(0.36, -0.14),
    new THREE.Vector2(0.385, -0.10),
    new THREE.Vector2(0.385, 0.10),
    new THREE.Vector2(0.36, 0.14),
    new THREE.Vector2(0.24, 0.14),
  ];
  const tireLatheGeo = trackGeo(new THREE.LatheGeometry(tireProfilePts, 24));
  tireLatheGeo.rotateX(Math.PI / 2);
  const rimBarrelGeo = trackGeo(new THREE.CylinderGeometry(0.245, 0.245, 0.24, 20, 1, true));
  rimBarrelGeo.rotateX(Math.PI / 2);
  const rimCapGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.26, 12));
  rimCapGeo.rotateX(Math.PI / 2);
  const spokeGeo = trackGeo(new THREE.BoxGeometry(0.044, 0.42, 0.045));
  const rotorGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 16));
  rotorGeo.rotateX(Math.PI / 2);
  const wheelArchGeo = trackGeo(new THREE.TorusGeometry(0.44, 0.055, 8, 18, Math.PI));

  [
    [1.46, -0.95],
    [1.46, 0.95],
    [-1.44, -0.95],
    [-1.44, 0.95],
  ].forEach(([wx, wz]) => {
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(wx, 0.385, wz);
    const tire = new THREE.Mesh(tireLatheGeo, tireMat);
    wheelGroup.add(tire);

    const barrel = new THREE.Mesh(rimBarrelGeo, rimMat);
    wheelGroup.add(barrel);
    const cap = new THREE.Mesh(rimCapGeo, carChromeMat);
    wheelGroup.add(cap);

    const sideSign = wz < 0 ? -1 : 1;
    for (let sp = 0; sp < 5; sp++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.rotation.z = (sp * Math.PI) / 5;
      spoke.position.z = sideSign * 0.085;
      wheelGroup.add(spoke);
    }

    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.z = -sideSign * 0.03;
    wheelGroup.add(rotor);

    getawayCarGroup.add(wheelGroup);
    carWheels.push(wheelGroup);

    // Fixed brake caliper + fender wheel arch
    const caliper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.10, 0.16, 0.07)), caliperMat);
    caliper.position.set(wx - 0.11, 0.42, wz - sideSign * 0.05);
    getawayCarGroup.add(caliper);

    const arch = new THREE.Mesh(wheelArchGeo, carTrimMat);
    arch.position.set(wx, 0.40, wz > 0 ? 0.96 : -0.96);
    getawayCarGroup.add(arch);
  });

  // 6. Dual Projector Headlights (+X), Amber Markers, Smoked LED Taillights (-X) & Light Cones
  const headlightLenses: THREE.Mesh[] = [];
  const headlightCones: THREE.Mesh[] = [];
  const beamConeGeo = trackGeo(new THREE.ConeGeometry(1.15, 7.5, 16, 1, true));
  beamConeGeo.rotateZ(Math.PI / 2);
  const beamConeMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffe8b5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  [-0.66, 0.66].forEach((lz) => {
    const hlHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.16, 0.36)), blockMat);
    hlHousing.position.set(2.39, 0.68, lz);
    getawayCarGroup.add(hlHousing);

    const hlLens = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.11, 0.30)), headlightOffMat);
    hlLens.position.set(2.42, 0.68, lz);
    getawayCarGroup.add(hlLens);
    headlightLenses.push(hlLens);

    const marker = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.08, 0.08)), amberMarkerMat);
    marker.position.set(2.35, 0.68, lz + (lz > 0 ? 0.22 : -0.22));
    getawayCarGroup.add(marker);

    const cone = new THREE.Mesh(beamConeGeo, beamConeMat);
    cone.position.set(6.15, 0.65, lz);
    getawayCarGroup.add(cone);
    headlightCones.push(cone);

    const tl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.14, 0.44)), taillightMat);
    tl.position.set(-2.42, 0.78, lz);
    getawayCarGroup.add(tl);
  });

  // Center rear crimson light bar connecting taillights
  const centerTailBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.06, 0.92)), taillightMat);
  centerTailBar.position.set(-2.42, 0.78, 0);
  getawayCarGroup.add(centerTailBar);

  const carHeadlightLight = new THREE.PointLight(0xffe6b3, 0, 34, 1.25);
  carHeadlightLight.position.set(CAR_PARK_POS.x + 5.8, CAR_PARK_POS.y + 1.35, CAR_PARK_POS.z);
  carHeadlightLight.castShadow = false;
  carHeadlightLight.userData = { noShadow: true };
  // Parent to rootGroup (not getawayCarGroup) so culling getawayCarGroup never changes active light count / triggers shader recompiles
  rootGroup.add(carHeadlightLight);

  // Structural Concrete Warehouse Columns
  const clubInteriorGroup = new THREE.Group();
  clubInteriorGroup.name = 'clubInteriorGroup';
  rootGroup.add(clubInteriorGroup);

  const pillarGeo = trackGeo(new THREE.BoxGeometry(1.1, WALL_H, 1.1));
  const hazardTapeTex = createHazardTapeTexture();
  disposableTextures.push(hazardTapeTex);
  const hazardTapeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: hazardTapeTex,
      roughness: 0.65,
      metalness: 0.08,
    })
  );
  const pillarTapeGeo = trackGeo(new THREE.BoxGeometry(1.13, 0.22, 1.13));
  [
    [-3.5, 25.0],
    [5.5, 25.0],
    [-3.5, 34.5],
    [5.5, 34.5],
  ].forEach(([px, pz], idx) => {
    const col = new THREE.Mesh(pillarGeo, darkConcreteWallMat);
    col.position.set(px, WALL_Y, pz);
    rootGroup.add(col);
    colliders.push({ minX: px - 0.55, maxX: px + 0.55, minZ: pz - 0.55, maxZ: pz + 0.55, blocksBullets: true });

    // Hazard caution band + steel electrical conduit + wheatpaste flyers
    const tape = new THREE.Mesh(pillarTapeGeo, hazardTapeMat);
    tape.position.set(px, FLOOR_Y + 1.08, pz);
    clubInteriorGroup.add(tape);

    const conduit = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.032, WALL_H - 0.3, 6)), oxidizedSteelMat);
    conduit.position.set(px + (idx % 2 === 0 ? 0.56 : -0.56), WALL_Y, pz + 0.22);
    clubInteriorGroup.add(conduit);

    const flyer = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.86, 1.05)), flyerWallMat);
    flyer.position.set(px, FLOOR_Y + 1.95, pz + (idx < 2 ? 0.565 : -0.565));
    if (idx >= 2) flyer.rotation.y = Math.PI;
    clubInteriorGroup.add(flyer);
  });

  // Overhead Lighting Trusses, Exposed HVAC Ducts, Glowing Neon Bars & Sweeping Spot Cones
  const neonRedMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff2244 }));
  const neonCyanMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
  const trussGeo = trackGeo(new THREE.BoxGeometry(24.0, 0.25, 0.35));
  const neonStripGeo = trackGeo(new THREE.BoxGeometry(8.5, 0.1, 0.14));
  const clubNeonStrips: THREE.Mesh[] = [];
  const clubSpotCones: THREE.Mesh[] = [];
  [21.5, 29.5, 37.5].forEach((tz, idx) => {
    const truss = new THREE.Mesh(trussGeo, girderSteelMat);
    truss.position.set(2.0, 5.55, tz);
    rootGroup.add(truss);

    const stripA = new THREE.Mesh(neonStripGeo, idx % 2 === 0 ? neonRedMat : neonCyanMat);
    stripA.position.set(-2.5, 5.38, tz);
    rootGroup.add(stripA);
    clubNeonStrips.push(stripA);

    const stripB = new THREE.Mesh(neonStripGeo, idx % 2 === 0 ? neonCyanMat : neonRedMat);
    stripB.position.set(6.8, 5.38, tz);
    rootGroup.add(stripB);
    clubNeonStrips.push(stripB);
  });

  // Exposed silver galvanized HVAC ducts + sprinkler piping across club ceiling
  [-7.6, 11.4].forEach((dx) => {
    const hvac = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 0.62, 26.8)), oxidizedSteelMat);
    hvac.position.set(dx, 5.65, 30.0);
    clubInteriorGroup.add(hvac);
    for (let cz = 19.0; cz <= 41.0; cz += 5.5) {
      const collar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.24, 0.70, 0.12)), girderSteelMat);
      collar.position.set(dx, 5.65, cz);
      clubInteriorGroup.add(collar);
    }
  });
  const overheadSprinklerPipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 27.0, 8)), rustedSteelMat);
  overheadSprinklerPipe.rotation.x = Math.PI / 2;
  overheadSprinklerPipe.position.set(1.9, 5.82, 30.0);
  clubInteriorGroup.add(overheadSprinklerPipe);

  // Sweeping Translucent Volumetric Club Spotlights hanging from trusses
  const clubSpotConeGeo = trackGeo(new THREE.ConeGeometry(2.15, 6.2, 16, 1, true));
  clubSpotConeGeo.translate(0, -3.1, 0);
  [
    { x: -1.8, z: 21.5, col: 0xff2255, rz: 0.24 },
    { x: 2.8, z: 29.5, col: 0x22d3ee, rz: -0.22 },
    { x: -0.6, z: 37.5, col: 0xff2a48, rz: 0.18 },
  ].forEach((sp) => {
    const can = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 0.42, 10)), safeBodyMat);
    can.position.set(sp.x, 5.32, sp.z);
    clubInteriorGroup.add(can);

    const coneMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: sp.col,
        transparent: true,
        opacity: 0.055,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );
    const cone = new THREE.Mesh(clubSpotConeGeo, coneMat);
    cone.position.set(sp.x, 5.25, sp.z);
    cone.rotation.z = sp.rz;
    clubInteriorGroup.add(cone);
    clubSpotCones.push(cone);
  });

  // --- DJ BOOTH & BEAT-PULSING SUBWOOFERS (North-West Dancefloor) ---
  const djGroup = new THREE.Group();
  djGroup.position.set(-2.2, FLOOR_Y, 18.8);
  rootGroup.add(djGroup);

  const djStage = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.2, 0.55, 3.6)), girderSteelMat);
  djStage.position.set(0, 0.275, 0);
  djGroup.add(djStage);

  const djTable = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 1.25, 1.15)), darkWoodMat);
  djTable.position.set(0, 1.175, 0.85);
  djGroup.add(djTable);

  const mixerDeck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.6, 0.12, 0.72)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x111216, metalness: 0.7, roughness: 0.35 }))
  );
  mixerDeck.position.set(0, 1.86, 0.85);
  djGroup.add(mixerDeck);

  // Twin Direct-Drive Turntables + Vinyl Records + Laptop Sampler Screen + Vinyl Crates
  const vinylMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x090a0d, roughness: 0.22, metalness: 0.3 }));
  [-0.86, 0.86].forEach((tx, idx) => {
    const ttBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.07, 0.46)), oxidizedSteelMat);
    ttBase.position.set(tx, 1.94, 0.85);
    djGroup.add(ttBase);
    const platter = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.02, 16)), vinylMat);
    platter.position.set(tx - 0.04, 1.985, 0.85);
    djGroup.add(platter);
    const label = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.024, 12)),
      idx === 0 ? neonRedMat : neonCyanMat
    );
    label.position.set(tx - 0.04, 1.988, 0.85);
    djGroup.add(label);
    const tonearm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.02, 0.24)), stainlessMat);
    tonearm.position.set(tx + 0.17, 2.005, 0.82);
    tonearm.rotation.y = 0.28;
    djGroup.add(tonearm);
  });

  // Angled DJ Laptop displaying live waveform screen
  const djScreenTex = createDjDeckScreenTexture();
  disposableTextures.push(djScreenTex);
  const laptopStand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.22, 0.26)), girderSteelMat);
  laptopStand.position.set(0, 2.02, 0.56);
  djGroup.add(laptopStand);
  const laptopLid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.30, 0.025)), safeBodyMat);
  laptopLid.position.set(0, 2.24, 0.52);
  laptopLid.rotation.x = 0.24;
  djGroup.add(laptopLid);
  const laptopScreen = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.41, 0.25)),
    trackMat(new THREE.MeshBasicMaterial({ map: djScreenTex }))
  );
  laptopScreen.position.set(0, 2.24, 0.506);
  laptopScreen.rotation.y = Math.PI;
  laptopScreen.rotation.x = -0.24;
  djGroup.add(laptopScreen);

  // Milk Crates of Vinyl Records beside DJ Booth
  [-1.65, 1.65].forEach((mx) => {
    const crate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.38, 0.42)), safeBodyMat);
    crate.position.set(mx, 0.74, 0.88);
    djGroup.add(crate);
    const records = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 0.32, 0.34)), cardboardMat);
    records.position.set(mx, 0.86, 0.88);
    records.rotation.z = 0.08;
    djGroup.add(records);
  });

  // Glowing EQ LEDs on DJ table front
  const djLedBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 0.12, 0.05)), neonRedMat);
  djLedBar.position.set(0, 1.55, 1.44);
  djGroup.add(djLedBar);

  // Twin Subwoofer Cabinets flanking DJ Booth with animated woofer cones
  const wooferCones: THREE.Mesh[] = [];
  const cabinetGeo = trackGeo(new THREE.BoxGeometry(1.5, 2.4, 1.3));
  const speakerConeGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.22, 0.14, 14));
  speakerConeGeo.rotateX(Math.PI / 2);
  const coneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.6, metalness: 0.2 }));
  [-3.2, 3.2].forEach((sx) => {
    const cab = new THREE.Mesh(cabinetGeo, girderSteelMat);
    cab.position.set(sx, 1.75, 0.3);
    djGroup.add(cab);

    [1.15, 2.25].forEach((cy) => {
      const cone = new THREE.Mesh(speakerConeGeo, coneMat);
      cone.position.set(sx, cy, 0.96);
      djGroup.add(cone);
      wooferCones.push(cone);
    });
  });
  colliders.push({ minX: -6.4, maxX: 2.0, minZ: 16.8, maxZ: 20.8 });

  // --- EXPANDED UNDERGROUND DIVE BAR ALONG WEST WALL ---
  const barGroup = new THREE.Group();
  barGroup.position.set(-8.3, FLOOR_Y, 30.5);
  rootGroup.add(barGroup);

  const barCounter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.2, 1.55, 8.8)), darkWoodMat);
  barCounter.position.set(0.6, 0.775, 0);
  barGroup.add(barCounter);

  const barTop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.45, 0.14, 9.0)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x1e1816, roughness: 0.22, metalness: 0.24, envMapIntensity: 1.25 }))
  );
  barTop.position.set(0.65, 1.62, 0);
  barGroup.add(barTop);

  // Grimy Tinted Mirror Backsplash & Glowing "CASH ONLY" Bar Sign
  const barMirror = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.08, 1.65, 6.8)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x2a2d34, roughness: 0.14, metalness: 0.92, envMapIntensity: 1.6 }))
  );
  barMirror.position.set(-2.38, 2.55, 0);
  barGroup.add(barMirror);

  const cashSignTex = createClubSignTexture('CASH ONLY', 'NO PHOTOS', '#ef4444');
  disposableTextures.push(cashSignTex);
  const cashSignMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.85, 0.62)),
    trackMat(new THREE.MeshBasicMaterial({ map: cashSignTex }))
  );
  cashSignMesh.rotation.y = Math.PI / 2;
  cashSignMesh.position.set(-2.32, 3.68, 0);
  barGroup.add(cashSignMesh);

  // Backlit Bottle Shelf behind bar
  const barShelf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 2.8, 7.6)), girderSteelMat);
  barShelf.position.set(-2.25, 1.4, 0);
  barGroup.add(barShelf);

  const bottleGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.075, 0.36, 8));
  const bottleMatA = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b2f10, roughness: 0.16, metalness: 0.15 }));
  const bottleMatB = trackMat(new THREE.MeshStandardMaterial({ color: 0x164e38, roughness: 0.16, metalness: 0.15 }));
  for (let b = 0; b < 14; b++) {
    const bottle = new THREE.Mesh(bottleGeo, b % 2 === 0 ? bottleMatA : bottleMatB);
    bottle.position.set(-2.02, b < 7 ? 1.85 : 2.55, -2.6 + (b % 7) * 0.85);
    barGroup.add(bottle);
  }

  // Chrome 4-Faucet Draft Beer Tap Tower + Drip Tray + Red Party Cups & Bottles on Bar Top
  const tapColumn = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.46, 0.44)), stainlessMat);
  tapColumn.position.set(0.38, 1.92, -0.6);
  barGroup.add(tapColumn);
  for (let ti = 0; ti < 4; ti++) {
    const spout = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.014, 0.16, 6)), safeBodyMat);
    spout.position.set(0.49, 2.18, -0.75 + ti * 0.1);
    spout.rotation.z = -0.35;
    barGroup.add(spout);
  }
  const cupMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42 }));
  [-2.6, -1.9, 1.2, 2.5, 3.1].forEach((cz, idx) => {
    const cup = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.042, 0.15, 8)), cupMat);
    cup.position.set(0.92 - (idx % 2) * 0.18, 1.76, cz);
    barGroup.add(cup);
    if (idx % 2 === 0) {
      const topBtl = new THREE.Mesh(bottleGeo, idx === 0 ? bottleMatA : bottleMatB);
      topBtl.position.set(0.65, 1.87, cz + 0.25);
      barGroup.add(topBtl);
    }
  });

  // Chrome Footrest Rail + 4 Tucked Battered Barstools along Bar Front
  const footRail = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 8.6, 8)), stainlessMat);
  footRail.rotation.x = Math.PI / 2;
  footRail.position.set(1.30, 0.22, 0);
  barGroup.add(footRail);
  [-3.1, -1.35, 0.95, 2.85].forEach((sz) => {
    const sPed = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.045, 0.14, 1.05, 8)), girderSteelMat);
    sPed.position.set(1.52, 0.525, sz);
    barGroup.add(sPed);
    const sCush = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.11, 12)), wornLeatherMat);
    sCush.position.set(1.52, 1.08, sz);
    barGroup.add(sCush);
  });

  const barNeonUnder = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.08, 8.2)), neonCyanMat);
  barNeonUnder.position.set(1.36, 1.48, 0);
  barGroup.add(barNeonUnder);
  colliders.push({ minX: -11.0, maxX: -6.75, minZ: 25.8, maxZ: 35.2 });

  // Stacked Aluminum Beer Kegs North of Bar + Empty Bottle Crates South of Bar + Chained "BASEMENT" Steel Door
  [
    [-9.8, FLOOR_Y + 0.45, 24.4],
    [-9.1, FLOOR_Y + 0.45, 24.4],
    [-9.45, FLOOR_Y + 1.35, 24.4],
  ].forEach(([kx, ky, kz]) => {
    const keg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.9, 12)), stainlessMat);
    keg.position.set(kx, ky, kz);
    clubInteriorGroup.add(keg);
  });
  colliders.push({ minX: -10.4, maxX: -8.6, minZ: 23.8, maxZ: 25.0 });

  const basementDoor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 3.6, 1.95)), heavyDoorSteelMat);
  basementDoor.position.set(-10.76, FLOOR_Y + 1.8, 20.6);
  clubInteriorGroup.add(basementDoor);
  const basementSignTex = createHazardPlacardTexture('BASEMENT', 'CHAINED // KEEP OUT');
  disposableTextures.push(basementSignTex);
  const basementSign = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.95, 0.46)),
    trackMat(new THREE.MeshBasicMaterial({ map: basementSignTex }))
  );
  basementSign.rotation.y = Math.PI / 2;
  basementSign.position.set(-10.65, FLOOR_Y + 2.35, 20.6);
  clubInteriorGroup.add(basementSign);

  // Industrial Crates & Kegs flanking hallway entrance
  const crateGeo = trackGeo(new THREE.BoxGeometry(1.35, 1.35, 1.35));
  const crateSpots = [
    [7.0, 17.0],
    [13.4, 17.6],
    [13.4, 19.3],
    [13.6, 29.0],
  ];
  crateSpots.forEach(([cx, cz]) => {
    const crate = new THREE.Mesh(crateGeo, darkWoodMat);
    crate.position.set(cx, FLOOR_Y + 0.675, cz);
    rootGroup.add(crate);
    colliders.push({ minX: cx - 0.72, maxX: cx + 0.72, minZ: cz - 0.72, maxZ: cz + 0.72 });
  });

  // Bouncer Check-In Podium near Corridor Doorway + Mounted Wall Fire Extinguisher
  const podium = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 1.38, 0.62)), girderSteelMat);
  podium.position.set(5.2, FLOOR_Y + 0.69, 17.1);
  clubInteriorGroup.add(podium);
  const cashBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.14, 0.24)), safeBodyMat);
  cashBox.position.set(5.2, FLOOR_Y + 1.45, 17.1);
  clubInteriorGroup.add(cashBox);
  colliders.push({ minX: 4.75, maxX: 5.65, minZ: 16.65, maxZ: 17.55 });

  const fireExt = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.68, 10)), redCapMat);
  fireExt.position.set(13.8, FLOOR_Y + 1.45, 16.36);
  clubInteriorGroup.add(fireExt);

  // --- SKETCHY EAST-WALL CHAIN-LINK VIP / STASH CAGE (x: 11.2..14.8, z: 22.0..28.4) ---
  const vipChainTex = createChainLinkTexture();
  disposableTextures.push(vipChainTex);
  const vipChainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7a8290,
      map: vipChainTex,
      alphaTest: 0.35,
      roughness: 0.42,
      metalness: 0.85,
      side: THREE.DoubleSide,
    })
  );
  const addChainPanel = (x1: number, z1: number, x2: number, z2: number, collide = true) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const panel = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(len, 3.15)), vipChainMat);
    panel.position.set((x1 + x2) * 0.5, FLOOR_Y + 1.58, (z1 + z2) * 0.5);
    panel.rotation.y = Math.atan2(x2 - x1, z2 - z1) - Math.PI / 2;
    clubInteriorGroup.add(panel);
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, 0.06, 0.06)), girderSteelMat);
    rail.position.set((x1 + x2) * 0.5, FLOOR_Y + 3.16, (z1 + z2) * 0.5);
    rail.rotation.y = panel.rotation.y;
    clubInteriorGroup.add(rail);
    if (collide) {
      colliders.push({
        minX: Math.min(x1, x2) - 0.15,
        maxX: Math.max(x1, x2) + 0.15,
        minZ: Math.min(z1, z2) - 0.15,
        maxZ: Math.max(z1, z2) + 0.15,
      });
    }
  };
  // Cage perimeter with open entry doorway at z: [24.0..26.5]
  addChainPanel(11.3, 22.0, 14.8, 22.0, true);
  addChainPanel(11.3, 28.4, 14.8, 28.4, true);
  addChainPanel(11.3, 22.0, 11.3, 24.0, true);
  addChainPanel(11.3, 26.5, 11.3, 28.4, true);
  // Overhead doorway header bar + "VIP // COVER $50" neon placard
  const vipHeader = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.08, 2.6)), girderSteelMat);
  vipHeader.position.set(11.3, FLOOR_Y + 3.16, 25.25);
  clubInteriorGroup.add(vipHeader);
  const vipSignTex = createClubSignTexture('VIP CAGE', 'COVER $50 // CASH', '#f59e0b');
  disposableTextures.push(vipSignTex);
  const vipSign = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.55, 0.52)),
    trackMat(new THREE.MeshBasicMaterial({ map: vipSignTex }))
  );
  vipSign.rotation.y = -Math.PI / 2;
  vipSign.position.set(11.24, FLOOR_Y + 2.86, 25.25);
  clubInteriorGroup.add(vipSign);

  // Torn burgundy vinyl booth & stash table inside VIP Cage
  const burgundyVinylMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3a1216,
      roughness: 0.62,
      metalness: 0.08,
      normalMap: textures.cloakNormalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
    })
  );
  const vipSeat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.52, 5.2)), burgundyVinylMat);
  vipSeat.position.set(14.3, FLOOR_Y + 0.26, 25.2);
  clubInteriorGroup.add(vipSeat);
  const vipBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.85, 5.2)), burgundyVinylMat);
  vipBack.position.set(14.66, FLOOR_Y + 0.78, 25.2);
  clubInteriorGroup.add(vipBack);
  const vipTable = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.05, 0.78, 2.25)), darkWoodMat);
  vipTable.position.set(12.95, FLOOR_Y + 0.39, 25.2);
  clubInteriorGroup.add(vipTable);
  const vipBottle = new THREE.Mesh(bottleGeo, bottleMatA);
  vipBottle.position.set(12.85, FLOOR_Y + 0.96, 24.75);
  clubInteriorGroup.add(vipBottle);
  const vipCash = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 0.05, 0.14)), billMat);
  vipCash.position.set(13.1, FLOOR_Y + 0.81, 25.35);
  vipCash.rotation.y = 0.45;
  clubInteriorGroup.add(vipCash);
  const vipBulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.08, 8, 8)), neonRedMat);
  vipBulb.position.set(13.1, FLOOR_Y + 2.95, 25.2);
  clubInteriorGroup.add(vipBulb);
  colliders.push({ minX: 12.35, maxX: 13.55, minZ: 24.0, maxZ: 26.4 });

  // SE & SW Corner Lounge Booths, High-Top Drum Tables, Trash Drum & Floor Drains
  const seBoothSeat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.0, 0.52, 6.4)), burgundyVinylMat);
  seBoothSeat.position.set(14.2, FLOOR_Y + 0.26, 37.8);
  clubInteriorGroup.add(seBoothSeat);
  const seBoothBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.85, 6.4)), burgundyVinylMat);
  seBoothBack.position.set(14.62, FLOOR_Y + 0.78, 37.8);
  clubInteriorGroup.add(seBoothBack);

  [
    [12.3, 36.2],
    [12.3, 39.6],
    [-9.4, 21.8],
  ].forEach(([tx, tz]) => {
    const drumBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.34, 0.34, 1.05, 12)), oxidizedSteelMat);
    drumBase.position.set(tx, FLOOR_Y + 0.525, tz);
    clubInteriorGroup.add(drumBase);
    const tblTop = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.56, 0.56, 0.06, 14)), darkWoodMat);
    tblTop.position.set(tx, FLOOR_Y + 1.08, tz);
    clubInteriorGroup.add(tblTop);
    const btl = new THREE.Mesh(bottleGeo, bottleMatB);
    btl.position.set(tx + 0.14, FLOOR_Y + 1.29, tz - 0.1);
    clubInteriorGroup.add(btl);
    colliders.push({ minX: tx - 0.58, maxX: tx + 0.58, minZ: tz - 0.58, maxZ: tz + 0.58 });
  });

  // SW Corner Cracked Vinyl Couch + Overflowing Trash Drum + Floor Drain Grates
  const swCouch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.8, 0.52, 0.95)), burgundyVinylMat);
  swCouch.position.set(-8.6, FLOOR_Y + 0.26, 43.2);
  clubInteriorGroup.add(swCouch);
  const swTrash = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.36, 0.30, 0.95, 12)), safeBodyMat);
  swTrash.position.set(-5.8, FLOOR_Y + 0.475, 43.1);
  clubInteriorGroup.add(swTrash);
  colliders.push({ minX: -10.2, maxX: -5.3, minZ: 42.5, maxZ: 43.8 });

  [
    [-1.4, 29.2],
    [3.8, 31.4],
  ].forEach(([dx, dz]) => {
    const drain = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.015, 0.95)), girderSteelMat);
    drain.position.set(dx, FLOOR_Y + 0.006, dz);
    clubInteriorGroup.add(drain);
  });

  // --- CLUB LIGHTING (All noShadow for rock-solid WebGPU/WebGL FPS) ---
  const clubDjLight = new THREE.PointLight(0xff1e4d, 26.0, 26, 1.35);
  clubDjLight.position.set(-1.5, 4.4, 22.5);
  clubDjLight.castShadow = false;
  clubDjLight.userData = { noShadow: true };
  rootGroup.add(clubDjLight);

  const clubFloorLight = new THREE.PointLight(0x28c8ff, 22.0, 26, 1.35);
  clubFloorLight.position.set(4.5, 4.5, 31.0);
  clubFloorLight.castShadow = false;
  clubFloorLight.userData = { noShadow: true };
  rootGroup.add(clubFloorLight);

  const clubBarLight = new THREE.PointLight(0xff8c32, 16.0, 20, 1.4);
  clubBarLight.position.set(-7.4, 3.9, 30.5);
  clubBarLight.castShadow = false;
  clubBarLight.userData = { noShadow: true };
  rootGroup.add(clubBarLight);

  const clubEntryLight = new THREE.PointLight(0xa8325a, 14.0, 20, 1.4);
  clubEntryLight.position.set(0.5, 4.2, 39.5);
  clubEntryLight.castShadow = false;
  clubEntryLight.userData = { noShadow: true };
  rootGroup.add(clubEntryLight);

  // Emergency Ambush Red Lights + Backup Warehouse Sodium Work Lights (pre-placed with intensity=0 so shaders compile upfront)
  const ambushLights: THREE.PointLight[] = [];
  [
    [10.5, 4.4, 14.2],
    [-1.2, 4.7, 23.2],
    [4.4, 4.7, 31.8],
    [0.0, 4.6, 39.8],
  ].forEach(([lx, ly, lz]) => {
    const al = new THREE.PointLight(0xe63232, 0, 36, 1.25);
    al.position.set(lx, ly, lz);
    al.castShadow = false;
    al.userData = { noShadow: true };
    rootGroup.add(al);
    ambushLights.push(al);
  });

  const ambushFillLights: THREE.PointLight[] = [];
  const ambushEmergencyBars: THREE.Mesh[] = [];
  const emergencyBarGeo = trackGeo(new THREE.BoxGeometry(1.45, 0.08, 0.14));
  const emergencyBarMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xffe4bd })
  );
  [
    [7.2, 5.1, 19.0],
    [-2.5, 5.1, 28.5],
    [2.6, 5.1, 36.2],
  ].forEach(([lx, ly, lz]) => {
    const fl = new THREE.PointLight(0xffdfb4, 0, 34, 1.22);
    fl.position.set(lx, ly, lz);
    fl.castShadow = false;
    fl.userData = { noShadow: true };
    rootGroup.add(fl);
    ambushFillLights.push(fl);

    const barMesh = new THREE.Mesh(emergencyBarGeo, emergencyBarMat);
    barMesh.position.set(lx, ly + 0.18, lz);
    barMesh.visible = false;
    rootGroup.add(barMesh);
    ambushEmergencyBars.push(barMesh);
  });

  // Dynamic shared muzzle flash light for enemy revolver shots (pre-allocated, non-shadowed)
  const enemyMuzzleLight = new THREE.PointLight(0xffb84d, 0, 24, 1.25);
  enemyMuzzleLight.position.set(0, 2.0, 24.0);
  enemyMuzzleLight.castShadow = false;
  enemyMuzzleLight.userData = { noShadow: true };
  rootGroup.add(enemyMuzzleLight);
  let enemyMuzzleLightTimer = 0;

  let isAmbushMode = false;

  // --- ATMOSPHERIC FLOATING DUST & SMOKE HAZE MOTES (INTERROGATION ROOM + CLUB + ALLEY) ---
  const dustRand = makeSeededRand(77411);
  const dustCount = 260;
  const dustDataArray = new Float32Array(dustCount * 4); // x, baseY, z, phase
  for (let i = 0; i < dustCount; i++) {
    let dx = 0;
    let dy = 0;
    let dz = 0;
    if (i < 75) {
      // Interrogation room & shop dust motes catching overhead lamp
      dx = (dustRand() - 0.5) * 14.0;
      dy = FLOOR_Y + 0.5 + dustRand() * 4.5;
      dz = (dustRand() - 0.5) * 14.0;
    } else if (i < 210) {
      // Underground warehouse club haze motes
      dx = -9.5 + dustRand() * 21.0;
      dy = FLOOR_Y + 0.6 + dustRand() * 4.8;
      dz = 14.5 + dustRand() * 29.0;
    } else {
      // Night alley mist motes around sodium lamp & getaway car
      dx = -11.0 + dustRand() * 28.0;
      dy = FLOOR_Y + 0.4 + dustRand() * 4.2;
      dz = 44.5 + dustRand() * 12.5;
    }
    dustDataArray[i * 4 + 0] = dx;
    dustDataArray[i * 4 + 1] = dy;
    dustDataArray[i * 4 + 2] = dz;
    dustDataArray[i * 4 + 3] = dustRand() * Math.PI * 2;
  }
  const dustBaseAttr = new THREE.InstancedBufferAttribute(dustDataArray, 4);
  const uDustTime = uniform(0.0);
  const dustQuadGeo = trackGeo(new THREE.PlaneGeometry(0.046, 0.046));
  const dustDataNode: any = instancedBufferAttribute(dustBaseAttr, 'vec4');
  const dustPhase = dustDataNode.w;
  const dustDriftX = cos(uDustTime.mul(0.31).add(dustPhase)).mul(0.06);
  const dustDriftY = sin(uDustTime.mul(0.45).add(dustPhase)).mul(0.22);
  const dustDriftZ = sin(uDustTime.mul(0.27).add(dustPhase.mul(1.3))).mul(0.06);
  const dustWorldCenter = vec3(
    dustDataNode.x.add(dustDriftX),
    dustDataNode.y.add(dustDriftY),
    dustDataNode.z.add(dustDriftZ)
  );
  const dustBillboardOffset = cameraWorldMatrix.mul(vec4(positionLocal.x, positionLocal.y, 0.0, 0.0)).xyz;

  const dustUvs = uv();
  const dustDist = length(dustUvs.sub(0.5));
  const dustGaussian = exp(dustDist.mul(dustDist).mul(-18.0));
  const dustEdge = float(1.0).sub(smoothstep(0.12, 0.47, dustDist));
  const dustShimmer = float(0.75).add(sin(uDustTime.mul(0.9).add(dustPhase.mul(2.0))).mul(0.25));
  const dustAlpha = dustGaussian.mul(dustEdge).mul(dustShimmer).mul(0.16);

  const dustMat = trackMat(
    new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      alphaTest: 0.001,
      blending: THREE.NormalBlending,
    })
  );
  dustMat.positionNode = dustWorldCenter.add(dustBillboardOffset);
  dustMat.colorNode = color(0xd8cfc4);
  dustMat.opacityNode = dustAlpha;

  const atmosphericDustPoints = new InstancedMesh(dustQuadGeo, dustMat, dustCount);
  atmosphericDustPoints.frustumCulled = false;
  atmosphericDustPoints.castShadow = false;
  atmosphericDustPoints.receiveShadow = false;
  rootGroup.add(atmosphericDustPoints);

  // --- 4. ARTICULATED NPCS WITH BLACKED-OUT FACES (REALISTIC PLAYER-LEVEL SCALE) ---
  // Player STANDING_EYE_Y = 2.60 above FLOOR_Y = -0.9 => 3.50 world units eye height (~3.76 full human height).
  // Base unscaled rig stands ~2.45 units tall, so ~1.52 Y / ~1.37 XZ matches real adult human stature.
  const HUMAN_BASE_SCALE_Y = 1.52;
  const HUMAN_BASE_SCALE_XZ = 1.37;

  const rand = makeSeededRand(90210);
  const npcHeadGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.46, 0.42));
  const npcTorsoGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.92, 0.36));
  const npcShouldersGeo = trackGeo(new THREE.BoxGeometry(0.84, 0.22, 0.38));
  const npcHairGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.16, 0.46));
  const censorPlaneGeo = trackGeo(new THREE.PlaneGeometry(0.56, 0.56));
  const censorBoxGeo = trackGeo(new THREE.BoxGeometry(0.48, 0.48, 0.48));
  const npcHitGeo = trackGeo(new THREE.CylinderGeometry(0.56, 0.56, 2.55, 8));

  // Shared articulated limb & footwear geometries used by both club NPCs and ambush hostiles
  const hostileThighGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.48, 0.26));
  const hostileShinGeo = trackGeo(new THREE.BoxGeometry(0.21, 0.42, 0.23));
  const hostileBootGeo = trackGeo(new THREE.BoxGeometry(0.23, 0.14, 0.33));
  const hostileUpperArmGeo = trackGeo(new THREE.BoxGeometry(0.20, 0.38, 0.20));
  const hostileForearmGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.36, 0.18));
  const hostileHandGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.12, 0.14));

  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b2c26, roughness: 0.85 }));
  const hairDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.95 }));
  const pantsDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x111216, roughness: 0.9 }));
  const hostileBootMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x151518, roughness: 0.58, metalness: 0.14 }));

  const jacketPalette = [
    0x18181c,
    0x271519,
    0x152028,
    0x262118,
    0x1b1526,
    0x311414,
  ].map((hex) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.78,
        metalness: 0.12,
      })
    )
  );

  const npcs: ClubNpcRecord[] = [];
  const npcHitMeshes: THREE.Mesh[] = [];

  const spawnNpc = (opts: {
    id: string;
    role: NpcRole;
    label: string;
    x: number;
    z: number;
    yaw: number;
    isDancer: boolean;
    danceStyle?: number;
    jacketIdx?: number;
    scaleY?: number;
    walkPath?: Array<{ x: number; z: number }>;
    walkSpeed?: number;
  }) => {
    const heightVar = opts.scaleY ?? 1.0;
    const scaleY = HUMAN_BASE_SCALE_Y * heightVar;
    const scaleXZ = HUMAN_BASE_SCALE_XZ * (0.96 + (heightVar - 1.0) * 0.45);

    const group = new THREE.Group();
    group.position.set(opts.x, FLOOR_Y, opts.z);
    group.rotation.y = opts.yaw;
    group.scale.set(scaleXZ, scaleY, scaleXZ);
    rootGroup.add(group);

    const jacketMat = jacketPalette[opts.jacketIdx ?? Math.floor(rand() * jacketPalette.length)];

    // Articulated Pelvis Root so knees can bend naturally while boots stay planted on concrete
    const pelvisGroup = new THREE.Group();
    pelvisGroup.position.set(0, 1.0, 0);
    group.add(pelvisGroup);

    // Articulated Left Leg (Hip -> Thigh -> Knee -> Shin + Boot)
    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(-0.17, 0, 0);
    const leftThigh = new THREE.Mesh(hostileThighGeo, pantsDarkMat);
    leftThigh.position.y = -0.24;
    leftLegPivot.add(leftThigh);
    const leftKneePivot = new THREE.Group();
    leftKneePivot.position.set(0, -0.48, 0);
    const leftShin = new THREE.Mesh(hostileShinGeo, pantsDarkMat);
    leftShin.position.y = -0.21;
    leftKneePivot.add(leftShin);
    const leftBoot = new THREE.Mesh(hostileBootGeo, hostileBootMat);
    leftBoot.position.set(0, -0.45, 0.04);
    leftKneePivot.add(leftBoot);
    leftLegPivot.add(leftKneePivot);
    pelvisGroup.add(leftLegPivot);

    // Articulated Right Leg (Hip -> Thigh -> Knee -> Shin + Boot)
    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(0.17, 0, 0);
    const rightThigh = new THREE.Mesh(hostileThighGeo, pantsDarkMat);
    rightThigh.position.y = -0.24;
    rightLegPivot.add(rightThigh);
    const rightKneePivot = new THREE.Group();
    rightKneePivot.position.set(0, -0.48, 0);
    const rightShin = new THREE.Mesh(hostileShinGeo, pantsDarkMat);
    rightShin.position.y = -0.21;
    rightKneePivot.add(rightShin);
    const rightBoot = new THREE.Mesh(hostileBootGeo, hostileBootMat);
    rightBoot.position.set(0, -0.45, 0.04);
    rightKneePivot.add(rightBoot);
    rightLegPivot.add(rightKneePivot);
    pelvisGroup.add(rightLegPivot);

    // Torso pivoted at waist (relative to pelvisGroup)
    const torsoGroup = new THREE.Group();
    torsoGroup.position.set(0, 0, 0);
    pelvisGroup.add(torsoGroup);

    const torsoMesh = new THREE.Mesh(npcTorsoGeo, jacketMat);
    torsoMesh.position.y = 0.46;
    torsoGroup.add(torsoMesh);

    const shouldersMesh = new THREE.Mesh(npcShouldersGeo, jacketMat);
    shouldersMesh.position.y = 0.84;
    torsoGroup.add(shouldersMesh);

    // Articulated Left Arm (Shoulder -> Upper Arm -> Elbow -> Forearm + Hand)
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.46, 0.86, 0);
    const leftUpperArm = new THREE.Mesh(hostileUpperArmGeo, jacketMat);
    leftUpperArm.position.y = -0.19;
    leftArmPivot.add(leftUpperArm);
    const leftElbowPivot = new THREE.Group();
    leftElbowPivot.position.set(0, -0.38, 0);
    const leftForearm = new THREE.Mesh(hostileForearmGeo, jacketMat);
    leftForearm.position.y = -0.18;
    leftElbowPivot.add(leftForearm);
    const leftHand = new THREE.Mesh(hostileHandGeo, skinMat);
    leftHand.position.y = -0.38;
    leftElbowPivot.add(leftHand);
    leftArmPivot.add(leftElbowPivot);
    torsoGroup.add(leftArmPivot);

    // Articulated Right Arm (Shoulder -> Upper Arm -> Elbow -> Forearm + Hand)
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.46, 0.86, 0);
    const rightUpperArm = new THREE.Mesh(hostileUpperArmGeo, jacketMat);
    rightUpperArm.position.y = -0.19;
    rightArmPivot.add(rightUpperArm);
    const rightElbowPivot = new THREE.Group();
    rightElbowPivot.position.set(0, -0.38, 0);
    const rightForearm = new THREE.Mesh(hostileForearmGeo, jacketMat);
    rightForearm.position.y = -0.18;
    rightElbowPivot.add(rightForearm);
    const rightHand = new THREE.Mesh(hostileHandGeo, skinMat);
    rightHand.position.y = -0.38;
    rightElbowPivot.add(rightHand);
    rightArmPivot.add(rightElbowPivot);
    torsoGroup.add(rightArmPivot);

    // Head + Pure Black Square Face Redaction
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.15, 0);
    torsoGroup.add(headGroup);

    const headMesh = new THREE.Mesh(npcHeadGeo, skinMat);
    headGroup.add(headMesh);

    const hairMesh = new THREE.Mesh(npcHairGeo, hairDarkMat);
    hairMesh.position.set(0, 0.22, 0);
    headGroup.add(hairMesh);

    // Matte pure black censor block + camera-facing square over face
    const innerCensor = new THREE.Mesh(censorBoxGeo, blackCensorMat);
    innerCensor.position.set(0, 0, 0.04);
    headGroup.add(innerCensor);

    const censorSquare = new THREE.Mesh(censorPlaneGeo, blackCensorMat);
    censorSquare.position.set(0, 0.01, 0);
    headGroup.add(censorSquare);

    // Interaction Hit Cylinder
    const hitMesh = new THREE.Mesh(npcHitGeo, invisibleHitMat);
    hitMesh.position.set(0, 1.28, 0);
    hitMesh.userData = {
      interactType: 'NPC',
      npcId: opts.id,
      npcRole: opts.role,
      npcLabel: opts.label,
    };
    group.add(hitMesh);
    npcHitMeshes.push(hitMesh);

    const walkSpd = opts.walkSpeed ?? 1.4;
    npcs.push({
      id: opts.id,
      role: opts.role,
      label: opts.label,
      group,
      pelvisGroup,
      hitMesh,
      censorSquare,
      headGroup,
      torsoGroup,
      leftArmPivot,
      leftElbowPivot,
      rightArmPivot,
      rightElbowPivot,
      leftLegPivot,
      leftKneePivot,
      rightLegPivot,
      rightKneePivot,
      basePos: new THREE.Vector3(opts.x, FLOOR_Y, opts.z),
      baseYaw: opts.yaw,
      radius: 0.68,
      isDancer: opts.isDancer,
      danceStyle: opts.danceStyle ?? Math.floor(rand() * 5),
      phaseOffset: rand() * Math.PI * 2,
      gaitPhase: rand() * Math.PI * 2,
      gaitBlend: opts.walkPath && opts.walkPath.length >= 2 ? 1 : 0,
      smoothSpeed: opts.walkPath && opts.walkPath.length >= 2 ? walkSpd : 0,
      scaleXZ,
      scaleY,
      lineCursor: 0,
      walkPath: opts.walkPath,
      walkSpeed: opts.walkSpeed,
      waypointIdx: 0,
      stepAccum: rand() * 0.45,
      currentPos: new THREE.Vector3(opts.x, FLOOR_Y, opts.z),
      currentYaw: opts.yaw,
    });
  };

  // Named Criminal / Story NPCs
  spawnNpc({
    id: 'npc_lookout',
    role: 'LOOKOUT',
    label: 'DOOR LOOKOUT',
    x: -3.2,
    z: 38.6,
    yaw: 0.65,
    isDancer: false,
    jacketIdx: 0,
    scaleY: 1.03,
  });

  spawnNpc({
    id: 'npc_bartender',
    role: 'BARTENDER',
    label: 'BARTENDER',
    x: -9.5,
    z: 30.5,
    yaw: Math.PI / 2,
    isDancer: false,
    jacketIdx: 3,
    scaleY: 1.0,
  });

  spawnNpc({
    id: 'npc_hustler',
    role: 'HUSTLER',
    label: 'HUSTLER',
    x: 6.4,
    z: 24.4,
    yaw: -0.95,
    isDancer: false,
    jacketIdx: 1,
    scaleY: 1.02,
    walkSpeed: 1.35,
    walkPath: [
      { x: 6.4, z: 24.4 },
      { x: 6.8, z: 30.2 },
      { x: 3.4, z: 34.4 },
      { x: 6.2, z: 29.2 },
    ],
  });

  spawnNpc({
    id: 'npc_enforcer',
    role: 'ENFORCER',
    label: 'HALLWAY ENFORCER',
    x: 7.45,
    z: 17.35,
    yaw: 0.35,
    isDancer: false,
    jacketIdx: 5,
    scaleY: 1.08,
    walkSpeed: 1.2,
    walkPath: [
      { x: 7.45, z: 17.35 },
      { x: 9.8, z: 18.6 },
      { x: 8.4, z: 21.8 },
      { x: 7.45, z: 18.5 },
    ],
  });

  // Walking club patrons strolling between entrance, bar, and dancefloor (emit live footsteps!)
  spawnNpc({
    id: 'npc_walker_bar',
    role: 'PATRON',
    label: 'CLUB PATRON',
    x: -5.4,
    z: 36.4,
    yaw: Math.PI,
    isDancer: false,
    jacketIdx: 2,
    scaleY: 0.99,
    walkSpeed: 1.45,
    walkPath: [
      { x: -5.4, z: 36.4 },
      { x: -5.2, z: 29.8 },
      { x: -2.4, z: 25.0 },
      { x: -5.8, z: 31.5 },
    ],
  });
  spawnNpc({
    id: 'npc_walker_floor',
    role: 'PATRON',
    label: 'CLUB PATRON',
    x: 3.6,
    z: 37.8,
    yaw: -2.6,
    isDancer: false,
    jacketIdx: 4,
    scaleY: 1.01,
    walkSpeed: 1.55,
    walkPath: [
      { x: 3.6, z: 37.8 },
      { x: -0.6, z: 34.6 },
      { x: 2.2, z: 28.8 },
      { x: 5.0, z: 33.4 },
    ],
  });
  spawnNpc({
    id: 'npc_walker_entry',
    role: 'PATRON',
    label: 'CLUB PATRON',
    x: 0.4,
    z: 40.6,
    yaw: Math.PI,
    isDancer: false,
    jacketIdx: 0,
    scaleY: 0.97,
    walkSpeed: 1.4,
    walkPath: [
      { x: 0.4, z: 40.6 },
      { x: 4.4, z: 39.2 },
      { x: 1.8, z: 35.4 },
      { x: -2.8, z: 37.6 },
    ],
  });

  // 14 Dancing Club Patrons across the warehouse dancefloor + 1 DJ behind decks
  spawnNpc({
    id: 'npc_dj',
    role: 'PATRON',
    label: 'RESIDENT DJ',
    x: -2.2,
    z: 17.5,
    yaw: 0,
    isDancer: true,
    danceStyle: 4,
    jacketIdx: 4,
    scaleY: 1.02,
  });

  const dancerSpots: [number, number, number][] = [
    [-4.8, 22.8, 2.9],
    [-1.4, 22.4, 3.1],
    [1.8, 23.0, -2.8],
    [4.1, 22.1, 3.0],
    [-5.8, 26.8, 2.5],
    [-2.0, 27.6, -3.0],
    [0.8, 26.4, 3.14],
    [3.8, 28.2, -2.4],
    [8.2, 26.5, -2.2],
    [-4.6, 31.8, 2.2],
    [-0.5, 31.2, 3.05],
    [2.6, 32.4, -2.9],
    [7.4, 32.0, -1.9],
    [1.2, 36.2, 2.8],
  ];

  dancerSpots.forEach(([dx, dz, dyaw], i) => {
    spawnNpc({
      id: `npc_patron_${i}`,
      role: 'PATRON',
      label: 'CLUB PATRON',
      x: dx,
      z: dz,
      yaw: dyaw,
      isDancer: true,
      danceStyle: i % 4,
      jacketIdx: i % jacketPalette.length,
      scaleY: 0.95 + (i % 5) * 0.03,
    });
  });

  // --- 5. ARMED SMUGGLERS & RIVAL DEALERS (POST-WIN AMBUSH WITH LOCATIONAL GORE) ---
  const hostileRootGroup = new THREE.Group();
  hostileRootGroup.name = 'clubAmbushHostilesRoot';
  hostileRootGroup.visible = false;
  rootGroup.add(hostileRootGroup);

  const smugglerCoatMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x76705f, roughness: 0.74, metalness: 0.12 }));
  const smugglerShirtMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd0c9ba, roughness: 0.82, metalness: 0.04 }));
  const smugglerPantsMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x353840, roughness: 0.84, metalness: 0.06 }));
  const rivalDealerCoatMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x861f27, roughness: 0.62, metalness: 0.18 }));
  const rivalShirtMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xddd6c8, roughness: 0.76, metalness: 0.05 }));
  const rivalTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb83038, roughness: 0.55, metalness: 0.22 }));
  const pistolSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7e8795,
      roughness: 0.28,
      metalness: 0.88,
      normalMap: textures.gunMetalNormalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
    })
  );
  const pistolDarkSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4048,
      roughness: 0.36,
      metalness: 0.84,
      normalMap: textures.gunMetalNormalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
    })
  );
  const pistolGripWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4c2c18,
      roughness: 0.64,
      metalness: 0.08,
      normalMap: textures.woodGripNormalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
    })
  );
  const muzzleFlashEmissiveMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfff0b2 }));
  const muzzleFlashOuterMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff8a24 }));

  const goreFreshMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x450303,
      roughness: 0.08,
      metalness: 0.16,
      flatShading: true,
      emissive: 0x140000,
    })
  );
  const goreClotMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e0101,
      roughness: 0.22,
      metalness: 0.06,
      flatShading: true,
    })
  );
  const boneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd6cfc2,
      roughness: 0.52,
      metalness: 0.06,
      flatShading: true,
    })
  );

  const hostileHeadHitGeo = trackGeo(new THREE.BoxGeometry(0.76, 0.76, 0.76));
  const hostileBodyHitGeo = trackGeo(new THREE.CylinderGeometry(0.62, 0.56, 1.92, 8));
  const hostileShirtFrontGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.78, 0.39));
  const woundCraterGeo = trackGeo(new THREE.OctahedronGeometry(0.18, 0));
  const woundShredGeo = trackGeo(new THREE.TetrahedronGeometry(0.12, 0));
  const ribShardGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.032, 0.035));
  const pistolBarrelGeo = trackGeo(new THREE.BoxGeometry(0.044, 0.056, 0.34));
  const pistolEjectorGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.22, 6));
  const pistolFrameGeo = trackGeo(new THREE.BoxGeometry(0.046, 0.095, 0.15));
  const pistolCylinderGeo = trackGeo(new THREE.CylinderGeometry(0.046, 0.046, 0.095, 10));
  const pistolGuardGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.048, 0.075));
  const pistolSightGeo = trackGeo(new THREE.BoxGeometry(0.014, 0.024, 0.026));
  const pistolGripGeo = trackGeo(new THREE.BoxGeometry(0.048, 0.145, 0.072));
  const droppedRevolverHitGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.45, 0.68));
  const muzzleFlashGeo = trackGeo(new THREE.OctahedronGeometry(0.24, 0));
  const muzzleFlashSpikeGeo = trackGeo(new THREE.ConeGeometry(0.12, 0.42, 5));

  const buildHostileRevolverMesh = () => {
    const rev = new THREE.Group();
    const barrel = new THREE.Mesh(pistolBarrelGeo, pistolSteelMat);
    barrel.position.set(0, 0.064, 0.11);
    rev.add(barrel);

    const sight = new THREE.Mesh(pistolSightGeo, pistolDarkSteelMat);
    sight.position.set(0, 0.098, 0.255);
    rev.add(sight);

    const ejector = new THREE.Mesh(pistolEjectorGeo, pistolDarkSteelMat);
    ejector.rotation.x = Math.PI * 0.5;
    ejector.position.set(0, 0.026, 0.145);
    rev.add(ejector);

    const frame = new THREE.Mesh(pistolFrameGeo, pistolDarkSteelMat);
    frame.position.set(0, 0.036, -0.02);
    rev.add(frame);

    const cylinder = new THREE.Mesh(pistolCylinderGeo, pistolSteelMat);
    cylinder.rotation.x = Math.PI * 0.5;
    cylinder.position.set(0, 0.048, 0.01);
    rev.add(cylinder);

    const guard = new THREE.Mesh(pistolGuardGeo, pistolDarkSteelMat);
    guard.position.set(0, -0.018, 0.015);
    rev.add(guard);

    const grip = new THREE.Mesh(pistolGripGeo, pistolGripWoodMat);
    grip.position.set(0, -0.056, -0.064);
    grip.rotation.x = 0.28;
    rev.add(grip);
    return rev;
  };

  const makeInitialRagdollState = (x: number, z: number): HostileRagdollState => ({
    active: false,
    settled: false,
    elapsed: 0,
    pelvisPos: new THREE.Vector3(x, FLOOR_Y + 1.0, z),
    pelvisVel: new THREE.Vector3(),
    pelvisPitch: 0,
    pelvisRoll: 0,
    pelvisPitchVel: 0,
    pelvisRollVel: 0,
    targetPitch: -1.52,
    targetRoll: 0,
    torsoPitch: 0,
    torsoRoll: 0,
    torsoPitchVel: 0,
    torsoRollVel: 0,
    headPitch: 0,
    headRoll: 0,
    headPitchVel: 0,
    headRollVel: 0,
    lArmX: -0.35,
    lArmZ: 0.16,
    lArmXVel: 0,
    lArmZVel: 0,
    lElbow: 0,
    lElbowVel: 0,
    rArmX: -1.46,
    rArmZ: -0.08,
    rArmXVel: 0,
    rArmZVel: 0,
    rElbow: 0,
    rElbowVel: 0,
    lHipX: 0,
    lHipZ: 0,
    lHipXVel: 0,
    lKnee: 0,
    lKneeVel: 0,
    rHipX: 0,
    rHipZ: 0,
    rHipXVel: 0,
    rKnee: 0,
    rKneeVel: 0,
    groundHits: 0,
    bleedPulsesLeft: 0,
    nextBleedPulseAt: 0,
    deathPoolSpawned: false,
    hitZone: 'BODY',
  });

  const hostiles: HostileNpcRecord[] = [];
  const hostileHitMeshes: THREE.Mesh[] = [];
  const droppedRevolvers: DroppedRevolverRecord[] = [];
  const droppedRevolverHitMeshes: THREE.Mesh[] = [];
  const droppedRevolversRoot = new THREE.Group();
  droppedRevolversRoot.name = 'droppedHostileRevolversRoot';
  hostileRootGroup.add(droppedRevolversRoot);

  const spawnHostile = (opts: {
    id: string;
    role: HostileRole;
    name: string;
    x: number;
    z: number;
    yaw: number;
    hp: number;
    scaleY: number;
  }) => {
    const scaleY = HUMAN_BASE_SCALE_Y * opts.scaleY;
    const scaleXZ = HUMAN_BASE_SCALE_XZ * (0.97 + (opts.scaleY - 1.0) * 0.45);
    const group = new THREE.Group();
    group.position.set(opts.x, FLOOR_Y, opts.z);
    group.rotation.y = opts.yaw;
    group.scale.set(scaleXZ, scaleY, scaleXZ);
    hostileRootGroup.add(group);

    const coatMat = opts.role === 'RIVAL_DEALER' ? rivalDealerCoatMat : smugglerCoatMat;

    // Articulated Pelvis Root (allows authentic ragdoll collapse around hips without floor clipping)
    const pelvisGroup = new THREE.Group();
    pelvisGroup.position.set(0, 1.0, 0);
    group.add(pelvisGroup);

    // Articulated Left Leg (Hip -> Thigh -> Knee -> Shin + Boot)
    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(-0.17, 0, 0);
    const leftThigh = new THREE.Mesh(hostileThighGeo, smugglerPantsMat);
    leftThigh.position.y = -0.24;
    leftLegPivot.add(leftThigh);
    const leftKneePivot = new THREE.Group();
    leftKneePivot.position.set(0, -0.48, 0);
    const leftShin = new THREE.Mesh(hostileShinGeo, smugglerPantsMat);
    leftShin.position.y = -0.21;
    leftKneePivot.add(leftShin);
    const leftBoot = new THREE.Mesh(hostileBootGeo, hostileBootMat);
    leftBoot.position.set(0, -0.45, 0.04);
    leftKneePivot.add(leftBoot);
    leftLegPivot.add(leftKneePivot);
    pelvisGroup.add(leftLegPivot);

    // Articulated Right Leg (Hip -> Thigh -> Knee -> Shin + Boot)
    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(0.17, 0, 0);
    const rightThigh = new THREE.Mesh(hostileThighGeo, smugglerPantsMat);
    rightThigh.position.y = -0.24;
    rightLegPivot.add(rightThigh);
    const rightKneePivot = new THREE.Group();
    rightKneePivot.position.set(0, -0.48, 0);
    const rightShin = new THREE.Mesh(hostileShinGeo, smugglerPantsMat);
    rightShin.position.y = -0.21;
    rightKneePivot.add(rightShin);
    const rightBoot = new THREE.Mesh(hostileBootGeo, hostileBootMat);
    rightBoot.position.set(0, -0.45, 0.04);
    rightKneePivot.add(rightBoot);
    rightLegPivot.add(rightKneePivot);
    pelvisGroup.add(rightLegPivot);

    // Torso (child of pelvisGroup so spine flexes independently in ragdoll)
    const torsoGroup = new THREE.Group();
    torsoGroup.position.set(0, 0, 0);
    pelvisGroup.add(torsoGroup);

    const torsoMesh = new THREE.Mesh(npcTorsoGeo, coatMat);
    torsoMesh.position.y = 0.46;
    torsoGroup.add(torsoMesh);

    // Lighter collared shirt front / undershirt panel for unmistakable human silhouette contrast in emergency light
    const shirtFrontMesh = new THREE.Mesh(
      hostileShirtFrontGeo,
      opts.role === 'RIVAL_DEALER' ? rivalShirtMat : smugglerShirtMat
    );
    shirtFrontMesh.position.set(0, 0.49, 0.02);
    torsoGroup.add(shirtFrontMesh);

    const shouldersMesh = new THREE.Mesh(npcShouldersGeo, coatMat);
    shouldersMesh.position.y = 0.84;
    torsoGroup.add(shouldersMesh);

    if (opts.role === 'RIVAL_DEALER') {
      const collarTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.74, 0.15, 0.41)), rivalTrimMat);
      collarTrim.position.set(0, 0.92, 0.01);
      torsoGroup.add(collarTrim);
    }

    // Articulated Left Arm (Shoulder -> Upper Arm -> Elbow -> Forearm + Hand)
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.46, 0.86, 0);
    const leftUpperArm = new THREE.Mesh(hostileUpperArmGeo, coatMat);
    leftUpperArm.position.y = -0.19;
    leftArmPivot.add(leftUpperArm);
    const leftElbowPivot = new THREE.Group();
    leftElbowPivot.position.set(0, -0.38, 0);
    const leftForearm = new THREE.Mesh(hostileForearmGeo, coatMat);
    leftForearm.position.y = -0.18;
    leftElbowPivot.add(leftForearm);
    const leftHand = new THREE.Mesh(hostileHandGeo, skinMat);
    leftHand.position.y = -0.38;
    leftElbowPivot.add(leftHand);
    leftArmPivot.add(leftElbowPivot);
    torsoGroup.add(leftArmPivot);

    // Articulated Right Aiming Arm + Detailed Brushed Steel Revolver
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.46, 0.86, 0);
    rightArmPivot.rotation.x = -1.35;
    const rightUpperArm = new THREE.Mesh(hostileUpperArmGeo, coatMat);
    rightUpperArm.position.y = -0.19;
    rightArmPivot.add(rightUpperArm);
    const rightElbowPivot = new THREE.Group();
    rightElbowPivot.position.set(0, -0.38, 0);
    const rightForearm = new THREE.Mesh(hostileForearmGeo, coatMat);
    rightForearm.position.y = -0.18;
    rightElbowPivot.add(rightForearm);
    const rightHand = new THREE.Mesh(hostileHandGeo, skinMat);
    rightHand.position.y = -0.38;
    rightElbowPivot.add(rightHand);

    const pistolGroup = buildHostileRevolverMesh();
    pistolGroup.position.set(0, -0.39, 0.10);
    pistolGroup.rotation.x = Math.PI * 0.5;

    const muzzleFlashMesh = new THREE.Mesh(muzzleFlashGeo, muzzleFlashEmissiveMat);
    muzzleFlashMesh.position.set(0, 0.064, 0.31);
    const muzzleSpike = new THREE.Mesh(muzzleFlashSpikeGeo, muzzleFlashOuterMat);
    muzzleSpike.rotation.x = Math.PI * 0.5;
    muzzleSpike.position.set(0, 0, 0.22);
    muzzleFlashMesh.add(muzzleSpike);
    muzzleFlashMesh.visible = false;
    pistolGroup.add(muzzleFlashMesh);

    rightElbowPivot.add(pistolGroup);
    rightArmPivot.add(rightElbowPivot);
    torsoGroup.add(rightArmPivot);

    // Pre-allocated World-Space Dropped Revolver (detaches on kill & clatters onto floor)
    const droppedGroup = buildHostileRevolverMesh();
    droppedGroup.visible = false;
    droppedGroup.scale.setScalar(1.18);
    droppedRevolversRoot.add(droppedGroup);

    const droppedHitMesh = new THREE.Mesh(droppedRevolverHitGeo, invisibleHitMat);
    droppedHitMesh.visible = false;
    droppedHitMesh.userData = { interactType: 'DROPPED_REVOLVER', droppedId: `drop_${opts.id}` };
    droppedRevolversRoot.add(droppedHitMesh);
    droppedRevolverHitMeshes.push(droppedHitMesh);

    droppedRevolvers.push({
      id: `drop_${opts.id}`,
      hostileId: opts.id,
      group: droppedGroup,
      hitMesh: droppedHitMesh,
      active: false,
      settled: false,
      looted: false,
      ammoRemaining: 3,
      pos: new THREE.Vector3(opts.x, FLOOR_Y + 0.05, opts.z),
      vel: new THREE.Vector3(),
      angVel: new THREE.Vector3(),
      bounces: 0,
      flatSideSign: rand() > 0.5 ? 1 : -1,
    });

    // Head + Censor Square
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.15, 0);
    torsoGroup.add(headGroup);

    const headMesh = new THREE.Mesh(npcHeadGeo, skinMat);
    headGroup.add(headMesh);

    const hairMesh = new THREE.Mesh(npcHairGeo, hairDarkMat);
    hairMesh.position.set(0, 0.22, 0);
    headGroup.add(hairMesh);

    const innerCensor = new THREE.Mesh(censorBoxGeo, blackCensorMat);
    innerCensor.position.set(0, 0, 0.04);
    headGroup.add(innerCensor);

    const censorSquare = new THREE.Mesh(censorPlaneGeo, blackCensorMat);
    censorSquare.position.set(0, 0.01, 0);
    headGroup.add(censorSquare);

    // 3D Low-Poly Gore Rig (hidden until damaged / headshot)
    const chestWoundGroup = new THREE.Group();
    chestWoundGroup.visible = false;
    torsoGroup.add(chestWoundGroup);
    const chestCrater = new THREE.Mesh(woundCraterGeo, goreFreshMat);
    chestCrater.position.set(-0.08, 0.62, 0.18);
    chestCrater.scale.set(1.25, 1.15, 0.55);
    chestWoundGroup.add(chestCrater);
    const chestClot = new THREE.Mesh(woundShredGeo, goreClotMat);
    chestClot.position.set(-0.08, 0.52, 0.21);
    chestClot.scale.set(1.3, 2.2, 0.5);
    chestWoundGroup.add(chestClot);
    [-0.04, 0.05].forEach((rx, idx) => {
      const rib = new THREE.Mesh(ribShardGeo, boneMat);
      rib.position.set(-0.07 + rx, 0.63 - idx * 0.06, 0.20);
      rib.rotation.z = idx === 0 ? 0.22 : -0.18;
      chestWoundGroup.add(rib);
    });

    const bellyWoundGroup = new THREE.Group();
    bellyWoundGroup.visible = false;
    torsoGroup.add(bellyWoundGroup);
    const bellyCrater = new THREE.Mesh(woundCraterGeo, goreFreshMat);
    bellyCrater.position.set(0.11, 0.34, 0.18);
    bellyCrater.scale.set(1.35, 1.35, 0.6);
    bellyWoundGroup.add(bellyCrater);
    const bellyShred = new THREE.Mesh(woundShredGeo, goreClotMat);
    bellyShred.position.set(0.08, 0.22, 0.21);
    bellyShred.scale.set(1.4, 2.5, 0.6);
    bellyWoundGroup.add(bellyShred);

    const headGoreGroup = new THREE.Group();
    headGoreGroup.visible = false;
    headGroup.add(headGoreGroup);
    const craniumCavity = new THREE.Mesh(woundCraterGeo, goreFreshMat);
    craniumCavity.position.set(0, 0.06, 0.04);
    craniumCavity.scale.set(1.5, 1.3, 1.4);
    headGoreGroup.add(craniumCavity);
    const jawStump = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.16, 0.28)), goreClotMat);
    jawStump.position.set(0, -0.14, 0.03);
    headGoreGroup.add(jawStump);
    [
      [-0.14, 0.12, 0.12, 0.4],
      [0.15, 0.08, 0.11, -0.5],
      [0.02, 0.19, -0.10, 0.2],
    ].forEach(([bx, by, bz, rz]) => {
      const skullShard = new THREE.Mesh(ribShardGeo, boneMat);
      skullShard.position.set(bx, by, bz);
      skullShard.rotation.set(0.3, 0.2, rz);
      headGoreGroup.add(skullShard);
    });
    const arterialShred = new THREE.Mesh(woundShredGeo, goreFreshMat);
    arterialShred.position.set(-0.04, -0.02, 0.18);
    arterialShred.scale.set(1.2, 1.9, 0.8);
    headGoreGroup.add(arterialShred);

    // Hitboxes (generous full-body + head coverage so club gunfire connects crisply)
    const headHitMesh = new THREE.Mesh(hostileHeadHitGeo, invisibleHitMat);
    headHitMesh.position.set(0, 0.06, 0);
    headHitMesh.userData = { hostileId: opts.id, hitZone: 'HEAD' };
    headGroup.add(headHitMesh);
    hostileHitMeshes.push(headHitMesh);

    const bodyHitMesh = new THREE.Mesh(hostileBodyHitGeo, invisibleHitMat);
    bodyHitMesh.position.set(0, 0.12, 0);
    bodyHitMesh.userData = { hostileId: opts.id, hitZone: 'BODY' };
    torsoGroup.add(bodyHitMesh);
    hostileHitMeshes.push(bodyHitMesh);

    hostiles.push({
      id: opts.id,
      role: opts.role,
      name: opts.name,
      group,
      pelvisGroup,
      headHitMesh,
      bodyHitMesh,
      censorSquare,
      innerCensor,
      headMesh,
      headGroup,
      torsoGroup,
      leftArmPivot,
      leftElbowPivot,
      rightArmPivot,
      rightElbowPivot,
      leftLegPivot,
      leftKneePivot,
      rightLegPivot,
      rightKneePivot,
      pistolGroup,
      muzzleFlashMesh,
      chestWoundGroup,
      bellyWoundGroup,
      headGoreGroup,
      health: opts.hp,
      maxHealth: opts.hp,
      alive: true,
      pos: new THREE.Vector3(opts.x, FLOOR_Y, opts.z),
      homePos: new THREE.Vector3(opts.x, FLOOR_Y, opts.z),
      yaw: opts.yaw,
      shootCooldown: 0.7 + rand() * 0.9,
      flinchTimer: 0,
      muzzleFlashTimer: 0,
      deathProgress: 0,
      fallDir: new THREE.Vector3(0, 0, -1),
      headshotKilled: false,
      isMoving: false,
      moveSpeed: 0,
      gaitPhase: rand() * Math.PI * 2,
      gaitBlend: 0,
      velX: 0,
      velZ: 0,
      aimPitch: 0,
      scaleXZ,
      scaleY,
      phaseOffset: rand() * Math.PI * 2,
      radius: 0.66,
      stepAccum: rand() * 0.45,
      strafeDir: rand() > 0.5 ? 1 : -1,
      strafeTimer: 1.2 + rand() * 1.8,
      ragdoll: makeInitialRagdollState(opts.x, opts.z),
    });
  };

  spawnHostile({
    id: 'h_corridor_smuggler',
    role: 'SMUGGLER',
    name: 'SMUGGLER',
    x: 10.2,
    z: 16.4,
    yaw: Math.PI,
    hp: 75,
    scaleY: 1.0,
  });
  spawnHostile({
    id: 'h_dj_dealer',
    role: 'RIVAL_DEALER',
    name: 'RIVAL DEALER',
    x: -1.6,
    z: 22.8,
    yaw: -0.6,
    hp: 105,
    scaleY: 1.04,
  });
  spawnHostile({
    id: 'h_east_smuggler',
    role: 'SMUGGLER',
    name: 'SMUGGLER',
    x: 6.4,
    z: 24.4,
    yaw: 0.85,
    hp: 80,
    scaleY: 0.98,
  });
  spawnHostile({
    id: 'h_bar_smuggler',
    role: 'SMUGGLER',
    name: 'SMUGGLER',
    x: -5.6,
    z: 30.0,
    yaw: 1.2,
    hp: 80,
    scaleY: 1.01,
  });
  spawnHostile({
    id: 'h_pillar_dealer',
    role: 'RIVAL_DEALER',
    name: 'RIVAL DEALER',
    x: 3.2,
    z: 33.0,
    yaw: -2.6,
    hp: 110,
    scaleY: 1.05,
  });
  spawnHostile({
    id: 'h_exit_enforcer',
    role: 'RIVAL_DEALER',
    name: 'CARTEL ENFORCER',
    x: 0.0,
    z: 39.2,
    yaw: Math.PI,
    hp: 125,
    scaleY: 1.07,
  });

  // --- HELPERS FOR COLLISION, LOS & ANIMATION ---
  const setCorridorDoorVisualState = (openProgress: number) => {
    const clamped = Math.max(0, Math.min(1, openProgress));
    const eased = 1 - Math.pow(1 - clamped, 3);
    doorPivot.rotation.y = -eased * Math.PI * 0.56;
  };

  const triggerEnemyMuzzleFlash = (worldPos: THREE.Vector3) => {
    enemyMuzzleLight.position.copy(worldPos);
    enemyMuzzleLight.intensity = 30.0;
    enemyMuzzleLightTimer = 0.12;
  };

  const setClubAmbushMode = (active: boolean) => {
    isAmbushMode = active;
    hostileRootGroup.visible = active;
    for (let i = 0; i < npcs.length; i++) {
      npcs[i].group.visible = !active;
    }
    for (let i = 0; i < clubNeonStrips.length; i++) {
      clubNeonStrips[i].visible = !active;
    }
    for (let i = 0; i < clubSpotCones.length; i++) {
      clubSpotCones[i].visible = !active;
    }
    for (let i = 0; i < ambushEmergencyBars.length; i++) {
      ambushEmergencyBars[i].visible = active;
    }
    djLedBar.visible = !active;
    barNeonUnder.visible = !active;

    if (active) {
      clubDjLight.intensity = 0;
      clubFloorLight.intensity = 0;
      clubBarLight.intensity = 0;
      clubEntryLight.intensity = 0;
      corridorRedLight.intensity = 15.0;
      for (let i = 0; i < ambushLights.length; i++) {
        ambushLights[i].intensity = 17.5;
      }
      for (let i = 0; i < ambushFillLights.length; i++) {
        ambushFillLights[i].intensity = 16.5;
      }
    } else {
      enemyMuzzleLight.intensity = 0;
      enemyMuzzleLightTimer = 0;
      for (let i = 0; i < ambushLights.length; i++) {
        ambushLights[i].intensity = 0;
      }
      for (let i = 0; i < ambushFillLights.length; i++) {
        ambushFillLights[i].intensity = 0;
      }
    }
  };

  const segmentBlockedByWall = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    doorOpenProgress: number,
    exitDoorOpenProgress = 0
  ): boolean => {
    const isDoorOpen = doorOpenProgress > 0.65;
    const isExitDoorOpen = exitDoorOpenProgress > 0.65;
    const dx = bx - ax;
    const dz = bz - az;

    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (!c.blocksBullets) continue;
      if (c.requiresClosedDoor && isDoorOpen) continue;
      if (c.requiresClosedExitDoor && isExitDoorOpen) continue;

      let tMin = 0.0;
      let tMax = 1.0;

      if (Math.abs(dx) < 1e-6) {
        if (ax < c.minX || ax > c.maxX) continue;
      } else {
        const inv = 1.0 / dx;
        let t1 = (c.minX - ax) * inv;
        let t2 = (c.maxX - ax) * inv;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      if (Math.abs(dz) < 1e-6) {
        if (az < c.minZ || az > c.maxZ) continue;
      } else {
        const inv = 1.0 / dz;
        let t1 = (c.minZ - az) * inv;
        let t2 = (c.maxZ - az) * inv;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      if (tMin <= tMax && tMax > 0.005 && tMin < 0.995) {
        return true;
      }
    }
    return false;
  };

  const resolvePlayerCollision = (
    pos: THREE.Vector3,
    playerRadius: number,
    doorOpenProgress: number,
    exitDoorOpenProgress = 0,
    allowEscapeExterior = false,
    skipClubCrowd = false
  ) => {
    const isDoorOpen = doorOpenProgress > 0.65;
    const isExitDoorOpen = exitDoorOpenProgress > 0.65;

    // 2 passes for clean corner sliding
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (c.requiresClosedDoor && isDoorOpen) continue;
        if (c.requiresClosedExitDoor && isExitDoorOpen) continue;
        if (c.escapeOnly && !allowEscapeExterior) continue;

        const closestX = Math.max(c.minX, Math.min(pos.x, c.maxX));
        const closestZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
        const dx = pos.x - closestX;
        const dz = pos.z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < playerRadius * playerRadius) {
          if (distSq > 0.00001) {
            const dist = Math.sqrt(distSq);
            const push = playerRadius - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
          } else {
            // Inside box center fallback: push along shallowest axis
            const penLeft = Math.abs(pos.x - c.minX);
            const penRight = Math.abs(c.maxX - pos.x);
            const penTop = Math.abs(pos.z - c.minZ);
            const penBottom = Math.abs(c.maxZ - pos.z);
            const minPen = Math.min(penLeft, penRight, penTop, penBottom);
            if (minPen === penLeft) pos.x = c.minX - playerRadius;
            else if (minPen === penRight) pos.x = c.maxX + playerRadius;
            else if (minPen === penTop) pos.z = c.minZ - playerRadius;
            else pos.z = c.maxZ + playerRadius;
          }
        }
      }

      // Soft separation against NPCs (club patrons) when not in ambush mode
      if (!skipClubCrowd && !isAmbushMode) {
        for (let i = 0; i < npcs.length; i++) {
          const npc = npcs[i];
          const minDist = playerRadius + npc.radius;
          const dx = pos.x - npc.currentPos.x;
          const dz = pos.z - npc.currentPos.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < minDist * minDist && dSq > 0.0001) {
            const d = Math.sqrt(dSq);
            const push = minDist - d;
            pos.x += (dx / d) * push;
            pos.z += (dz / d) * push;
          }
        }
      }

      // Soft separation against living armed hostiles during ambush
      if (isAmbushMode) {
        for (let i = 0; i < hostiles.length; i++) {
          const h = hostiles[i];
          if (!h.alive) continue;
          const minDist = playerRadius + h.radius;
          const dx = pos.x - h.pos.x;
          const dz = pos.z - h.pos.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < minDist * minDist && dSq > 0.0001) {
            const d = Math.sqrt(dSq);
            const push = minDist - d;
            pos.x += (dx / d) * push;
            pos.z += (dz / d) * push;
          }
        }
      }
    }
  };

  const tempWorldHead = new THREE.Vector3();

  const tempDropPos = new THREE.Vector3();
  const tempDropQuat = new THREE.Quaternion();
  const tempWoundPos = new THREE.Vector3();
  const tempSpurtDir = new THREE.Vector3();
  const tempGunPrevPos = new THREE.Vector3();
  const tempQuatDelta = new THREE.Quaternion();
  const tempEulerDelta = new THREE.Euler();
  const tempTargetQuat = new THREE.Quaternion();
  const tempTargetEuler = new THREE.Euler();

  const killHostile = (
    hostile: HostileNpcRecord,
    impactDir: THREE.Vector3,
    hitZone: 'HEAD' | 'BODY',
    _hitWorldPos: THREE.Vector3
  ) => {
    if (!hostile.alive) return;
    hostile.alive = false;
    hostile.headshotKilled = hitZone === 'HEAD';
    hostile.fallDir.set(impactDir.x, 0, impactDir.z);
    if (hostile.fallDir.lengthSq() < 0.0001) hostile.fallDir.set(0, 0, -1);
    hostile.fallDir.normalize();
    hostile.headHitMesh.visible = false;
    hostile.bodyHitMesh.visible = false;
    hostile.muzzleFlashTimer = 0;
    hostile.muzzleFlashMesh.visible = false;

    // 1) Detach & launch enemy's revolver from live hand transform into world-space clatter physics
    hostile.group.updateMatrixWorld(true);
    const dropped = droppedRevolvers.find((d) => d.hostileId === hostile.id);
    if (dropped) {
      hostile.pistolGroup.getWorldPosition(tempDropPos);
      hostile.pistolGroup.getWorldQuaternion(tempDropQuat);
      hostile.pistolGroup.visible = false;

      dropped.active = true;
      dropped.settled = false;
      dropped.looted = false;
      dropped.bounces = 0;
      dropped.ammoRemaining = 2 + Math.floor(Math.random() * 3); // 2 to 4 scavengable .38 rounds
      dropped.flatSideSign = Math.random() > 0.5 ? 1 : -1;
      dropped.pos.copy(tempDropPos);
      dropped.group.position.copy(tempDropPos);
      dropped.group.quaternion.copy(tempDropQuat);
      dropped.group.visible = true;
      dropped.hitMesh.position.copy(tempDropPos);
      dropped.hitMesh.visible = true;

      // Natural outward hand-release momentum + slight toss away from collapsing body
      const sideX = -hostile.fallDir.z;
      const sideZ = hostile.fallDir.x;
      const tossSide = (Math.random() > 0.35 ? 1 : -1) * (0.95 + Math.random() * 1.15);
      const tossFwd = 0.75 + Math.random() * 1.1;
      dropped.vel.set(
        hostile.fallDir.x * tossFwd + sideX * tossSide,
        0.95 + Math.random() * 1.05,
        hostile.fallDir.z * tossFwd + sideZ * tossSide
      );
      dropped.angVel.set(
        (Math.random() - 0.5) * 14.0,
        (Math.random() - 0.5) * 12.0,
        (Math.random() > 0.5 ? 1 : -1) * (8.0 + Math.random() * 7.5)
      );
    }

    // 2) Initialize physics-driven multi-joint ragdoll collapse around pelvis center-of-mass
    const r = hostile.ragdoll;
    r.active = true;
    r.settled = false;
    r.elapsed = 0;
    r.groundHits = 0;
    r.deathPoolSpawned = false;
    r.hitZone = hitZone;
    r.bleedPulsesLeft = hitZone === 'HEAD' ? 5 : 4;
    r.nextBleedPulseAt = 0.12;

    // Project horizontal impact direction into hostile's local space (+Z forward, +X left)
    const sinY = Math.sin(hostile.yaw);
    const cosY = Math.cos(hostile.yaw);
    const localImpZ = hostile.fallDir.x * sinY + hostile.fallDir.z * cosY;
    const localImpX = hostile.fallDir.x * cosY - hostile.fallDir.z * sinY;
    const impLen = Math.hypot(localImpX, localImpZ) || 1;
    const nx = localImpX / impLen;
    const nz = localImpZ / impLen;

    // Slight organic twist so no two ragdolls fall identically
    const twistAngle = (Math.random() - 0.5) * 0.42;
    const cT = Math.cos(twistAngle);
    const sT = Math.sin(twistAngle);
    const rx = nx * cT - nz * sT;
    const rz = nx * sT + nz * cT;

    r.pelvisPos.set(hostile.pos.x, FLOOR_Y + 1.0 * hostile.scaleY, hostile.pos.z);
    const knockSpeed = hitZone === 'HEAD' ? 1.85 + Math.random() * 0.65 : 2.65 + Math.random() * 0.95;
    r.pelvisVel.set(
      hostile.fallDir.x * knockSpeed,
      hitZone === 'HEAD' ? 0.15 : 0.65,
      hostile.fallDir.z * knockSpeed
    );

    r.pelvisPitch = 0;
    r.pelvisRoll = 0;
    r.targetPitch = rz * 1.52;
    r.targetRoll = -rx * 1.52;
    r.pelvisPitchVel = rz * (hitZone === 'HEAD' ? 3.8 : 5.6);
    r.pelvisRollVel = -rx * (hitZone === 'HEAD' ? 3.4 : 4.8);

    // Upper torso whiplash (headshot goes limp immediately; torso shot snaps back hard)
    r.torsoPitch = 0;
    r.torsoRoll = 0;
    r.torsoPitchVel = rz * (hitZone === 'HEAD' ? 2.4 : 6.4);
    r.torsoRollVel = -rx * 2.8 + (Math.random() - 0.5) * 2.2;

    // Head snaps back violently on impact
    r.headPitch = 0;
    r.headRoll = 0;
    r.headPitchVel = rz * (hitZone === 'HEAD' ? 12.5 : 6.5);
    r.headRollVel = (Math.random() - 0.5) * 7.5;

    // Arms fling outward & release gun grip
    r.lArmX = hostile.leftArmPivot.rotation.x;
    r.lArmZ = hostile.leftArmPivot.rotation.z;
    r.lArmXVel = -2.8 - Math.random() * 3.4;
    r.lArmZVel = 3.6 + Math.random() * 3.2;
    r.lElbow = hostile.leftElbowPivot.rotation.x;
    r.lElbowVel = -2.2 - Math.random() * 2.4;

    r.rArmX = hostile.rightArmPivot.rotation.x;
    r.rArmZ = hostile.rightArmPivot.rotation.z;
    r.rArmXVel = 3.2 + Math.random() * 3.5;
    r.rArmZVel = -3.8 - Math.random() * 3.4;
    r.rElbow = hostile.rightElbowPivot.rotation.x;
    r.rElbowVel = -2.5 - Math.random() * 2.5;

    // Knees buckle under dead weight
    r.lHipX = hostile.leftLegPivot.rotation.x;
    r.lHipZ = 0;
    r.lHipXVel = -1.8 + (Math.random() - 0.5) * 2.2;
    r.lKnee = hostile.leftKneePivot.rotation.x;
    r.lKneeVel = 5.5 + Math.random() * 4.5;

    r.rHipX = hostile.rightLegPivot.rotation.x;
    r.rHipZ = 0;
    r.rHipXVel = 1.6 + (Math.random() - 0.5) * 2.2;
    r.rKnee = hostile.rightKneePivot.rotation.x;
    r.rKneeVel = 4.2 + Math.random() * 4.5;

    // Shift pelvis pivot to local origin while group moves in world space
    hostile.pelvisGroup.position.set(0, 0, 0);
    hostile.group.position.copy(r.pelvisPos);
  };

  const updateHostilesVisuals = (
    timeSec: number,
    rawDt: number,
    cameraPos: THREE.Vector3,
    isAmbushActive: boolean,
    callbacks?: {
      onBodyImpact?: (x: number, z: number, intensity: number, isSecondary: boolean) => void;
      onRevolverClatter?: (x: number, z: number, intensity: number, bounceIndex: number) => void;
      onRagdollBloodSpurt?: (worldPos: THREE.Vector3, dir: THREE.Vector3, isPool: boolean) => void;
    }
  ) => {
    if (!isAmbushActive) return;

    const clampedDt = Math.min(rawDt, 0.035);
    const subSteps = 2;
    const dt = clampedDt / subSteps;

    // 1) Update Physics-Driven Dropped Revolvers Clattering Across Concrete
    for (let i = 0; i < droppedRevolvers.length; i++) {
      const d = droppedRevolvers[i];
      if (!d.active || d.settled) continue;

      for (let step = 0; step < subSteps; step++) {
        d.vel.y -= 17.5 * dt;
        d.vel.x *= Math.exp(-0.75 * dt);
        d.vel.z *= Math.exp(-0.75 * dt);

        tempGunPrevPos.copy(d.pos);
        d.pos.x += d.vel.x * dt;
        d.pos.y += d.vel.y * dt;
        d.pos.z += d.vel.z * dt;

        // Keep dropped revolver inside club walls / bounce off pillars
        const preColX = d.pos.x;
        const preColZ = d.pos.z;
        resolvePlayerCollision(d.pos, 0.24, 1.0, 0, false, true);
        if (Math.abs(d.pos.x - preColX) > 0.002) {
          d.vel.x = -d.vel.x * 0.48;
          d.angVel.y += (Math.random() - 0.5) * 6.0;
        }
        if (Math.abs(d.pos.z - preColZ) > 0.002) {
          d.vel.z = -d.vel.z * 0.48;
          d.angVel.x += (Math.random() - 0.5) * 6.0;
        }

        const gunFloorY = FLOOR_Y + 0.048;
        if (d.pos.y <= gunFloorY) {
          d.pos.y = gunFloorY;
          const impactVy = Math.abs(d.vel.y);
          if (impactVy > 0.52 && d.bounces < 4) {
            d.vel.y = impactVy * (d.bounces === 0 ? 0.36 : 0.26);
            d.vel.x *= 0.66;
            d.vel.z *= 0.66;
            d.angVel.x = (d.angVel.x + (Math.random() - 0.5) * 5.0) * 0.62;
            d.angVel.y = (d.angVel.y + (Math.random() - 0.5) * 4.0) * 0.72;
            d.angVel.z = (d.angVel.z + d.flatSideSign * 3.5) * 0.62;
            const bounceIdx = d.bounces;
            d.bounces++;
            callbacks?.onRevolverClatter?.(
              d.pos.x,
              d.pos.z,
              Math.min(1.2, impactVy / 4.8),
              bounceIdx
            );
          } else {
            if (d.bounces === 0 && impactVy > 0.2) {
              d.bounces++;
              callbacks?.onRevolverClatter?.(d.pos.x, d.pos.z, 0.55, 0);
            }
            d.vel.y = 0;
            d.vel.x *= Math.exp(-8.5 * dt);
            d.vel.z *= Math.exp(-8.5 * dt);
            d.angVel.multiplyScalar(Math.exp(-9.5 * dt));

            // Smoothly settle revolver flat on its steel side on the concrete floor
            tempTargetEuler.setFromQuaternion(d.group.quaternion, 'YXZ');
            tempTargetEuler.x = THREE.MathUtils.damp(tempTargetEuler.x, 0, 12, dt);
            tempTargetEuler.z = THREE.MathUtils.damp(tempTargetEuler.z, d.flatSideSign * Math.PI * 0.5, 12, dt);
            tempTargetQuat.setFromEuler(tempTargetEuler);
            d.group.quaternion.slerp(tempTargetQuat, Math.min(1, dt * 14));

            if (Math.hypot(d.vel.x, d.vel.z) < 0.04 && d.angVel.lengthSq() < 0.08) {
              d.settled = true;
              d.vel.set(0, 0, 0);
              d.angVel.set(0, 0, 0);
              break;
            }
          }
        }

        // Integrate 3D tumble rotation while airborne/bouncing
        if (d.pos.y > gunFloorY + 0.004 || d.angVel.lengthSq() > 0.15) {
          tempEulerDelta.set(d.angVel.x * dt, d.angVel.y * dt, d.angVel.z * dt, 'XYZ');
          tempQuatDelta.setFromEuler(tempEulerDelta);
          d.group.quaternion.premultiply(tempQuatDelta).normalize();
        }
      }

      d.group.position.copy(d.pos);
      d.hitMesh.position.copy(d.pos);
    }

    // 2) Update Living Hostiles & Ragdoll Physics Collapse for Killed Hostiles
    for (let i = 0; i < hostiles.length; i++) {
      const h = hostiles[i];
      if (!h.alive) {
        h.muzzleFlashTimer = 0;
        h.muzzleFlashMesh.visible = false;
        const r = h.ragdoll;

        if (r.active) {
          r.elapsed += clampedDt;
          h.deathProgress = Math.min(1, r.elapsed / 0.85);

          if (!r.settled) {
            const floorPelvisY = FLOOR_Y + 0.21 * h.scaleXZ;
            for (let step = 0; step < subSteps; step++) {
              // Gravity & horizontal ballistic momentum
              r.pelvisVel.y -= 18.2 * dt;
              const drag = r.pelvisPos.y <= floorPelvisY + 0.03 ? 7.8 : 1.15;
              r.pelvisVel.x *= Math.exp(-drag * dt);
              r.pelvisVel.z *= Math.exp(-drag * dt);

              const prevX = r.pelvisPos.x;
              const prevZ = r.pelvisPos.z;
              r.pelvisPos.x += r.pelvisVel.x * dt;
              r.pelvisPos.y += r.pelvisVel.y * dt;
              r.pelvisPos.z += r.pelvisVel.z * dt;

              // Resolve concrete walls & pillars so corpses slump against walls instead of clipping through
              resolvePlayerCollision(r.pelvisPos, 0.52, 1.0, 0, false, true);
              if (r.pelvisPos.x < 8.1 && r.pelvisPos.z < 15.8) {
                r.pelvisPos.x = 8.1;
              }
              if (Math.abs(r.pelvisPos.x - prevX) < Math.abs(r.pelvisVel.x * dt) * 0.4) {
                r.pelvisVel.x *= -0.18;
              }
              if (Math.abs(r.pelvisPos.z - prevZ) < Math.abs(r.pelvisVel.z * dt) * 0.4) {
                r.pelvisVel.z *= -0.18;
              }

              // Concrete floor slam + damped body bounce
              let justHitGround = false;
              let impactIntensity = 0;
              if (r.pelvisPos.y <= floorPelvisY) {
                r.pelvisPos.y = floorPelvisY;
                const vy = Math.abs(r.pelvisVel.y);
                if (vy > 1.25 && r.groundHits < 2) {
                  justHitGround = true;
                  impactIntensity = Math.min(1.2, vy / 5.2);
                  r.pelvisVel.y = vy * 0.21;
                  r.pelvisVel.x *= 0.54;
                  r.pelvisVel.z *= 0.54;
                  // Limbs jolt realistically on concrete impact
                  r.torsoPitchVel *= -0.25;
                  r.headPitchVel += (Math.random() - 0.5) * 4.0;
                  r.lArmZVel += 2.2;
                  r.rArmZVel -= 2.2;
                  r.lElbowVel -= 1.6;
                  r.rElbowVel -= 1.8;
                  r.groundHits++;
                } else {
                  if (r.groundHits === 0) {
                    justHitGround = true;
                    impactIntensity = 0.72;
                    r.groundHits++;
                  }
                  r.pelvisVel.y = 0;
                }
              }

              // Gravitational toppling torque pulling pelvis flat onto floor orientation
              const gravK = r.pelvisPos.y <= floorPelvisY + 0.08 ? 26.0 : 12.5;
              const dampK = r.pelvisPos.y <= floorPelvisY + 0.08 ? 7.4 : 2.6;
              r.pelvisPitchVel += ((r.targetPitch - r.pelvisPitch) * gravK - r.pelvisPitchVel * dampK) * dt;
              r.pelvisRollVel += ((r.targetRoll - r.pelvisRoll) * gravK - r.pelvisRollVel * dampK) * dt;
              r.pelvisPitch += r.pelvisPitchVel * dt;
              r.pelvisRoll += r.pelvisRollVel * dt;

              // Spine flexes with spring damping & floor limit
              r.torsoPitchVel += ((-0.08 - r.torsoPitch) * 16.0 - r.torsoPitchVel * 6.2) * dt;
              r.torsoRollVel += ((0 - r.torsoRoll) * 14.0 - r.torsoRollVel * 5.8) * dt;
              r.torsoPitch = THREE.MathUtils.clamp(r.torsoPitch + r.torsoPitchVel * dt, -0.45, 0.55);
              r.torsoRoll = THREE.MathUtils.clamp(r.torsoRoll + r.torsoRollVel * dt, -0.42, 0.42);

              // Head loll & settle on concrete
              const headTargetP = h.headshotKilled ? -0.42 : 0.16;
              r.headPitchVel += ((headTargetP - r.headPitch) * 18.0 - r.headPitchVel * 5.6) * dt;
              r.headRollVel += ((0.22 * Math.sin(h.phaseOffset) - r.headRoll) * 14.0 - r.headRollVel * 5.2) * dt;
              r.headPitch = THREE.MathUtils.clamp(r.headPitch + r.headPitchVel * dt, -0.68, 0.55);
              r.headRoll = THREE.MathUtils.clamp(r.headRoll + r.headRollVel * dt, -0.65, 0.65);

              // Arms & elbows sprawl limply onto floor
              const lArmTargetX = -0.35 + Math.sin(h.phaseOffset) * 0.35;
              const lArmTargetZ = 1.05 + Math.cos(h.phaseOffset) * 0.28;
              r.lArmXVel += ((lArmTargetX - r.lArmX) * 12.0 - r.lArmXVel * 5.4) * dt;
              r.lArmZVel += ((lArmTargetZ - r.lArmZ) * 12.0 - r.lArmZVel * 5.4) * dt;
              r.lArmX = THREE.MathUtils.clamp(r.lArmX + r.lArmXVel * dt, -2.4, 0.9);
              r.lArmZ = THREE.MathUtils.clamp(r.lArmZ + r.lArmZVel * dt, -0.2, 2.2);
              r.lElbowVel += ((-0.65 - r.lElbow) * 14.0 - r.lElbowVel * 6.0) * dt;
              r.lElbow = THREE.MathUtils.clamp(r.lElbow + r.lElbowVel * dt, -1.75, 0.05);

              const rArmTargetX = -0.52 + Math.cos(h.phaseOffset) * 0.4;
              const rArmTargetZ = -1.12 - Math.sin(h.phaseOffset) * 0.32;
              r.rArmXVel += ((rArmTargetX - r.rArmX) * 12.0 - r.rArmXVel * 5.4) * dt;
              r.rArmZVel += ((rArmTargetZ - r.rArmZ) * 12.0 - r.rArmZVel * 5.4) * dt;
              r.rArmX = THREE.MathUtils.clamp(r.rArmX + r.rArmXVel * dt, -2.4, 0.9);
              r.rArmZ = THREE.MathUtils.clamp(r.rArmZ + r.rArmZVel * dt, -2.2, 0.2);
              r.rElbowVel += ((-0.82 - r.rElbow) * 14.0 - r.rElbowVel * 6.0) * dt;
              r.rElbow = THREE.MathUtils.clamp(r.rElbow + r.rElbowVel * dt, -1.75, 0.05);

              // Legs & knees buckle then relax naturally on concrete (never poking straight up or down)
              const lHipTarget = -0.18 + Math.sin(h.phaseOffset) * 0.22;
              const rHipTarget = 0.22 - Math.cos(h.phaseOffset) * 0.22;
              r.lHipXVel += ((lHipTarget - r.lHipX) * 12.0 - r.lHipXVel * 5.5) * dt;
              r.rHipXVel += ((rHipTarget - r.rHipX) * 12.0 - r.rHipXVel * 5.5) * dt;
              r.lHipX = THREE.MathUtils.clamp(r.lHipX + r.lHipXVel * dt, -1.15, 0.85);
              r.rHipX = THREE.MathUtils.clamp(r.rHipX + r.rHipXVel * dt, -1.15, 0.85);
              r.lHipZ = THREE.MathUtils.damp(r.lHipZ, 0.18, 5.0, dt);
              r.rHipZ = THREE.MathUtils.damp(r.rHipZ, -0.22, 5.0, dt);

              const lKneeTarget = r.pelvisPos.y <= floorPelvisY + 0.06 ? 0.36 : 1.05;
              const rKneeTarget = r.pelvisPos.y <= floorPelvisY + 0.06 ? 0.58 : 0.92;
              r.lKneeVel += ((lKneeTarget - r.lKnee) * 14.0 - r.lKneeVel * 5.2) * dt;
              r.rKneeVel += ((rKneeTarget - r.rKnee) * 14.0 - r.rKneeVel * 5.2) * dt;
              r.lKnee = THREE.MathUtils.clamp(r.lKnee + r.lKneeVel * dt, 0, 1.85);
              r.rKnee = THREE.MathUtils.clamp(r.rKnee + r.rKneeVel * dt, 0, 1.85);

              if (justHitGround) {
                callbacks?.onBodyImpact?.(r.pelvisPos.x, r.pelvisPos.z, impactIntensity, r.groundHits > 1);
                if (!r.deathPoolSpawned) {
                  r.deathPoolSpawned = true;
                  h.torsoGroup.updateMatrixWorld(true);
                  (h.headshotKilled ? h.headGroup : h.torsoGroup).getWorldPosition(tempWoundPos);
                  tempSpurtDir.set(h.fallDir.x, 0.18, h.fallDir.z).normalize();
                  callbacks?.onRagdollBloodSpurt?.(tempWoundPos.clone(), tempSpurtDir.clone(), true);
                }
              }
            }

            // Apply live ragdoll joint transforms
            h.pos.set(r.pelvisPos.x, FLOOR_Y, r.pelvisPos.z);
            h.group.position.copy(r.pelvisPos);
            h.group.rotation.order = 'YXZ';
            h.group.rotation.set(0, h.yaw, 0);
            h.pelvisGroup.position.set(0, 0, 0);
            h.pelvisGroup.rotation.order = 'XZY';
            h.pelvisGroup.rotation.set(r.pelvisPitch, 0, r.pelvisRoll);
            h.torsoGroup.rotation.set(r.torsoPitch, 0, r.torsoRoll);
            h.headGroup.rotation.set(r.headPitch, 0, r.headRoll);
            h.leftArmPivot.rotation.set(r.lArmX, 0, r.lArmZ);
            h.leftElbowPivot.rotation.set(r.lElbow, 0, 0);
            h.rightArmPivot.rotation.set(r.rArmX, 0, r.rArmZ);
            h.rightElbowPivot.rotation.set(r.rElbow, 0, 0);
            h.leftLegPivot.rotation.set(r.lHipX, 0, r.lHipZ);
            h.leftKneePivot.rotation.set(r.lKnee, 0, 0);
            h.rightLegPivot.rotation.set(r.rHipX, 0, r.rHipZ);
            h.rightKneePivot.rotation.set(r.rKnee, 0, 0);

            // Settle once body rests on concrete and angular energy dissipates
            if (
              r.elapsed > 1.85 &&
              r.pelvisPos.y <= FLOOR_Y + 0.23 * h.scaleXZ &&
              r.pelvisVel.lengthSq() < 0.015 &&
              Math.abs(r.pelvisPitchVel) < 0.08 &&
              Math.abs(r.pelvisRollVel) < 0.08
            ) {
              r.settled = true;
            }
          }

          // Post-mortem arterial blood spurts pulsing from the actual wound position as the ragdoll falls & settles
          if (r.bleedPulsesLeft > 0 && r.elapsed >= r.nextBleedPulseAt) {
            r.bleedPulsesLeft--;
            r.nextBleedPulseAt = r.elapsed + 0.16 + Math.random() * 0.18;
            h.group.updateMatrixWorld(true);
            (r.hitZone === 'HEAD' ? h.headGroup : h.torsoGroup).getWorldPosition(tempWoundPos);
            tempSpurtDir.set(
              h.fallDir.x * 0.65 + (Math.random() - 0.5) * 0.55,
              0.42 + Math.random() * 0.45,
              h.fallDir.z * 0.65 + (Math.random() - 0.5) * 0.55
            ).normalize();
            callbacks?.onRagdollBloodSpurt?.(tempWoundPos.clone(), tempSpurtDir.clone(), false);
          }
        }
        continue;
      }

      if (h.flinchTimer > 0) h.flinchTimer = Math.max(0, h.flinchTimer - rawDt);
      if (h.muzzleFlashTimer > 0) {
        h.muzzleFlashTimer = Math.max(0, h.muzzleFlashTimer - rawDt);
        h.muzzleFlashMesh.visible = true;
        h.muzzleFlashMesh.rotation.z += rawDt * 35;
      } else {
        h.muzzleFlashMesh.visible = false;
      }

      // Smooth phase-continuous combat locomotion + tactical shooting stance
      if (h.isMoving) {
        h.gaitPhase += Math.max(1.2, h.moveSpeed) * clampedDt * 2.95;
      }
      h.gaitBlend = THREE.MathUtils.damp(h.gaitBlend, h.isMoving ? 1 : 0, 8.5, clampedDt);
      const gb = h.gaitBlend;
      const gp = h.gaitPhase;
      const flinchKick = h.flinchTimer > 0 ? Math.sin((h.flinchTimer / 0.24) * Math.PI) * 0.42 : 0;
      const breathe = Math.sin(timeSec * 2.4 + h.phaseOffset);

      // Walk stride angles blended against grounded staggered combat stance
      const stride = Math.sin(gp);
      const lKneeSwing = Math.max(0, -Math.sin(gp + 0.42)) * 0.78 + Math.max(0, stride) * 0.14;
      const rKneeSwing = Math.max(0, Math.sin(gp + 0.42)) * 0.78 + Math.max(0, -stride) * 0.14;
      const idleStanceKnee = 0.18 + breathe * 0.015;
      const pelvisDrop = (1 - gb) * 0.04 + gb * Math.abs(Math.cos(gp)) * 0.038;

      h.group.position.set(h.pos.x, FLOOR_Y, h.pos.z);
      h.group.rotation.order = 'YXZ';
      h.group.rotation.set(0, h.yaw, 0);
      h.pelvisGroup.position.set(0, 1.0 - pelvisDrop, 0);
      h.pelvisGroup.rotation.set(
        gb * 0.03,
        (1 - gb) * -0.18 + gb * Math.cos(gp) * 0.08,
        gb * stride * 0.05
      );

      const lHipIdle = -0.14;
      const rHipIdle = 0.06;
      h.leftLegPivot.rotation.set(THREE.MathUtils.lerp(lHipIdle, stride * 0.46, gb), 0, -0.04);
      h.leftKneePivot.rotation.set(THREE.MathUtils.lerp(idleStanceKnee, lKneeSwing, gb), 0, 0);
      h.rightLegPivot.rotation.set(THREE.MathUtils.lerp(rHipIdle, -stride * 0.46, gb), 0, 0.04);
      h.rightKneePivot.rotation.set(THREE.MathUtils.lerp(idleStanceKnee * 0.9, rKneeSwing, gb), 0, 0);

      h.torsoGroup.rotation.set(
        0.06 - flinchKick + breathe * 0.025,
        (1 - gb) * 0.16 - gb * Math.cos(gp) * 0.09,
        THREE.MathUtils.lerp(breathe * 0.02, -stride * 0.04, gb)
      );
      h.leftArmPivot.rotation.set(
        -0.44 - gb * stride * 0.24 + breathe * 0.03,
        0,
        0.18 + gb * 0.04
      );
      h.leftElbowPivot.rotation.set(-0.62 - gb * Math.max(0, -stride) * 0.22, 0, 0);

      const recoilArm = h.muzzleFlashTimer > 0 ? -0.32 * (h.muzzleFlashTimer / 0.12) : 0;
      h.rightArmPivot.rotation.set(
        -1.36 + h.aimPitch + recoilArm - flinchKick * 0.6 + breathe * 0.02,
        0,
        -0.08
      );
      h.rightElbowPivot.rotation.set(-0.18 + recoilArm * 0.35, 0, 0);
      h.headGroup.rotation.set(
        0.04 + h.aimPitch * 0.35 - flinchKick * 0.5 + breathe * 0.02,
        (1 - gb) * -0.06,
        gb * stride * 0.025
      );

      // Billboard pure black censor square cleanly toward player camera
      if (h.censorSquare.visible) {
        h.headGroup.updateMatrixWorld(true);
        h.headGroup.getWorldPosition(tempWorldHead);
        h.censorSquare.lookAt(cameraPos.x, tempWorldHead.y, cameraPos.z);
        const dirX = cameraPos.x - tempWorldHead.x;
        const dirZ = cameraPos.z - tempWorldHead.z;
        const len = Math.hypot(dirX, dirZ) || 1;
        const parentYaw = h.group.rotation.y + h.torsoGroup.rotation.y + h.headGroup.rotation.y;
        const cosY = Math.cos(-parentYaw);
        const sinY = Math.sin(-parentYaw);
        const nx = dirX / len;
        const nz = dirZ / len;
        const lx = nx * cosY + nz * sinY;
        const lz = -nx * sinY + nz * cosY;
        h.censorSquare.position.set(lx * 0.27, 0.01, lz * 0.27);
      }
    }
  };

  let clubZonesHidden = false;

  const setClubZonesVisibility = (visible: boolean) => {
    djGroup.visible = visible;
    barGroup.visible = visible;
    clubInteriorGroup.visible = visible;
    streetExteriorGroup.visible = visible;
    getawayCarGroup.visible = visible;
    for (let i = 0; i < npcs.length; i++) {
      npcs[i].group.visible = visible && !isAmbushMode;
    }
    clubZonesHidden = !visible;
  };

  const updateClubAnimation = (
    timeSec: number,
    rawDt: number,
    beat: ClubBeatInput,
    cameraPos: THREE.Vector3,
    playerPos: THREE.Vector3,
    isExploring: boolean,
    doorOpenProgress: number,
    onNpcFootstep?: (worldX: number, worldZ: number, heavy: boolean) => void,
    lowPerfMode = false
  ) => {
    setCorridorDoorVisualState(doorOpenProgress);
    // Steadily spin the back-room wall exhaust fan & subtly breathe the work clamp lamp
    exhaustFanRotor.rotation.z -= rawDt * 4.8;
    benchLampLight.intensity = isAmbushMode
      ? 2.2
      : 5.0 + Math.sin(timeSec * 23.0) * 0.14 + (Math.sin(timeSec * 37.0) > 0.96 ? -1.4 : 0);

    const isSealedTableView = !isExploring && doorOpenProgress < 0.02;

    // GPU-driven soft dust drift (scoped to visible room when seated; throttled in Low mode via uniform)
    uDustTime.value = lowPerfMode ? Math.floor(timeSec * 30) / 30 : timeSec;
    atmosphericDustPoints.count = isSealedTableView ? 75 : dustCount;

    // When seated inside the sealed concrete Dealer's room, cull off-room nightclub/alley geometry & skip 20+ NPC updates (zero shader recompile)
    if (isSealedTableView) {
      if (!clubZonesHidden) {
        setClubZonesVisibility(false);
      }
      clubDjLight.intensity = 0;
      clubFloorLight.intensity = 0;
      clubBarLight.intensity = 0;
      clubEntryLight.intensity = 0;
      corridorRedLight.intensity = 0;
      alleyStreetLight.intensity = 0;
      alleyEastStreetLight.intensity = 0;
      alleyStorefrontLight.intensity = 0;
      return;
    } else if (clubZonesHidden) {
      setClubZonesVisibility(true);
    }

    // Restore night street lighting & gently drift manhole steam wisps
    alleyStreetLight.intensity = 18.5;
    alleyEastStreetLight.intensity = 16.0;
    alleyStorefrontLight.intensity = 10.5;
    for (let si = 0; si < streetSteamWisps.length; si++) {
      const sw = streetSteamWisps[si];
      sw.mesh.position.y = sw.baseY + Math.sin(timeSec * 1.15 + sw.phase) * 0.16;
      const pulse = 0.94 + Math.sin(timeSec * 0.85 + sw.phase) * 0.10;
      sw.mesh.scale.set(pulse, 1.0 + Math.cos(timeSec * 0.9 + sw.phase) * 0.08, 1);
    }

    if (isAmbushMode) {
      for (let i = 0; i < wooferCones.length; i++) {
        wooferCones[i].scale.set(1, 1, 1);
      }
      clubDjLight.intensity = 0;
      clubFloorLight.intensity = 0;
      clubBarLight.intensity = 0;
      clubEntryLight.intensity = 0;
      corridorRedLight.intensity = 13.5 + 3.0 * Math.sin(timeSec * 3.5);
      for (let i = 0; i < ambushLights.length; i++) {
        const flicker = Math.sin(timeSec * 17.0 + i * 3.1) > 0.94 ? -2.2 : 0;
        ambushLights[i].intensity = 17.5 + Math.sin(timeSec * 2.8 + i * 1.4) * 2.6 + flicker;
      }
      for (let i = 0; i < ambushFillLights.length; i++) {
        const hum = Math.sin(timeSec * 19.0 + i * 2.3) > 0.95 ? -1.8 : 0;
        ambushFillLights[i].intensity = 16.5 + Math.sin(timeSec * 1.9 + i * 1.1) * 1.2 + hum;
      }
      if (enemyMuzzleLightTimer > 0) {
        enemyMuzzleLightTimer = Math.max(0, enemyMuzzleLightTimer - rawDt);
        enemyMuzzleLight.intensity = 30.0 * (enemyMuzzleLightTimer / 0.12);
      } else {
        enemyMuzzleLight.intensity = 0;
      }
      return;
    }

    const kick = beat.isPlaying ? beat.kickEnergy : 0.15 * (0.5 + 0.5 * Math.sin(timeSec * 4.0));
    const beatRad = beat.isPlaying ? beat.beatPhase * Math.PI * 2 : timeSec * 4.2;
    const barRad = beat.isPlaying ? beat.barPhase * Math.PI * 2 : timeSec * 1.05;

    // Pulsing Subwoofer Cones, Sweeping Volumetric Spots & Club Lighting
    const conePump = 1.0 + kick * 0.24;
    for (let i = 0; i < wooferCones.length; i++) {
      wooferCones[i].scale.set(conePump, 1, conePump);
    }
    for (let i = 0; i < clubSpotCones.length; i++) {
      clubSpotCones[i].rotation.x = Math.sin(barRad + i * 2.1) * 0.26;
      clubSpotCones[i].rotation.z = Math.cos(barRad * 0.5 + i * 1.7) * 0.28;
    }

    if (isExploring) {
      clubDjLight.intensity = 18 + kick * 28;
      clubFloorLight.intensity = 16 + (0.5 + 0.5 * Math.sin(barRad)) * 18;
      clubBarLight.intensity = 15 + kick * 6;
      clubEntryLight.intensity = 12 + kick * 8;
      corridorRedLight.intensity = 7.5 + 2.5 * Math.sin(timeSec * 3.1) + (Math.sin(timeSec * 19.0) > 0.94 ? -4.5 : 0);
    } else {
      // Dim club lights when door is cracked open from interrogation room
      clubDjLight.intensity = 8;
      clubFloorLight.intensity = 6;
      clubBarLight.intensity = 5;
      clubEntryLight.intensity = 4;
      corridorRedLight.intensity = 4.5;
    }

    // Animate NPCs with fluid articulated joints + Billboard Black Face Censor Squares toward camera
    const dtAnim = Math.min(rawDt, 0.05);
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];

      if (npc.isDancer) {
        const ph = npc.phaseOffset;
        const groove = Math.sin(beatRad + ph * 0.35);
        const grooveLag = Math.sin(beatRad + ph * 0.35 - 0.55);
        const halfBeat = Math.sin(beatRad * 0.5 + ph);
        const step = Math.sin(barRad + ph);

        // Grounded knee flexion + hip bounce on the kick (feet stay planted on concrete, zero floor sinking)
        const bounceSquat =
          0.16 +
          Math.pow(kick, 1.25) * 0.24 +
          (0.5 + 0.5 * Math.cos(beatRad * 2.0 + ph * 0.7)) * 0.07;
        const weightShift = halfBeat;
        const lKneeFlex = bounceSquat + Math.max(0, weightShift) * 0.22;
        const rKneeFlex = bounceSquat + Math.max(0, -weightShift) * 0.22;

        npc.group.position.x = npc.basePos.x + step * (npc.danceStyle === 2 ? 0.24 : 0.11);
        npc.group.position.y = npc.basePos.y;
        npc.group.rotation.y = npc.baseYaw + halfBeat * 0.26;

        npc.pelvisGroup.position.set(
          weightShift * 0.045,
          1.0 - bounceSquat * 0.28,
          0
        );
        npc.pelvisGroup.rotation.set(
          0.03 + kick * 0.04,
          Math.sin(beatRad * 0.5 + ph) * 0.16,
          weightShift * 0.08
        );

        npc.leftLegPivot.rotation.set(-lKneeFlex * 0.52, 0, -0.05 + weightShift * 0.04);
        npc.leftKneePivot.rotation.set(lKneeFlex * 1.05, 0, 0);
        npc.rightLegPivot.rotation.set(-rKneeFlex * 0.52, 0, 0.05 + weightShift * 0.04);
        npc.rightKneePivot.rotation.set(rKneeFlex * 1.05, 0, 0);

        npc.torsoGroup.rotation.set(
          0.06 + kick * 0.11,
          Math.cos(beatRad * 0.5 + ph) * 0.18,
          -weightShift * 0.07
        );

        // Style-varied articulated arms (shoulders + delayed elbow follow-through)
        if (npc.danceStyle === 0) {
          // Loose rhythmic groove with bent elbows
          npc.leftArmPivot.rotation.set(-0.62 + groove * 0.34, 0.12, 0.22 + kick * 0.14);
          npc.leftElbowPivot.rotation.set(-0.95 - grooveLag * 0.38, 0, 0);
          npc.rightArmPivot.rotation.set(-0.68 - groove * 0.34, -0.12, -0.22 - kick * 0.14);
          npc.rightElbowPivot.rotation.set(-0.95 + grooveLag * 0.38, 0, 0);
        } else if (npc.danceStyle === 1) {
          // One arm raised swaying in the haze, other elbow grooving near waist
          npc.leftArmPivot.rotation.set(-0.38 + groove * 0.18, 0.1, 0.18);
          npc.leftElbowPivot.rotation.set(-0.82 - grooveLag * 0.28, 0, 0);
          npc.rightArmPivot.rotation.set(-1.95 + Math.sin(beatRad + ph) * 0.28, -0.15, -0.34 + halfBeat * 0.12);
          npc.rightElbowPivot.rotation.set(-0.68 + grooveLag * 0.32, 0, 0);
        } else if (npc.danceStyle === 2) {
          // Two-step side sway with fluid elbow pendulum
          npc.leftArmPivot.rotation.set(-0.52 + halfBeat * 0.28, 0.14, 0.32);
          npc.leftElbowPivot.rotation.set(-0.88 - grooveLag * 0.24, 0, 0);
          npc.rightArmPivot.rotation.set(-0.52 - halfBeat * 0.28, -0.14, -0.32);
          npc.rightElbowPivot.rotation.set(-0.88 + grooveLag * 0.24, 0, 0);
        } else if (npc.danceStyle === 4) {
          // Resident DJ cueing headphones & working crossfader/knobs
          const fader = Math.sin(timeSec * 3.8 + ph);
          npc.leftArmPivot.rotation.set(-0.98 + fader * 0.14, 0.25, 0.22);
          npc.leftElbowPivot.rotation.set(-1.28 + Math.sin(timeSec * 7.2) * 0.18, 0, 0);
          npc.rightArmPivot.rotation.set(-0.92 - fader * 0.12, -0.28, -0.18);
          npc.rightElbowPivot.rotation.set(-1.12 + Math.cos(timeSec * 5.6) * 0.24, 0, 0);
        } else {
          // Heavy pocket nod & chest pump
          npc.leftArmPivot.rotation.set(-0.74 + groove * 0.24, 0.16, 0.20);
          npc.leftElbowPivot.rotation.set(-1.08 + grooveLag * 0.25, 0, 0);
          npc.rightArmPivot.rotation.set(-0.74 - groove * 0.24, -0.16, -0.20);
          npc.rightElbowPivot.rotation.set(-1.08 - grooveLag * 0.25, 0, 0);
        }

        npc.headGroup.rotation.set(
          0.08 + kick * 0.20 + Math.sin(beatRad + ph) * 0.05,
          Math.sin(barRad * 0.5 + ph) * 0.20,
          halfBeat * 0.07
        );
      } else if (npc.walkPath && npc.walkPath.length >= 2) {
        // Walking / patrolling club NPCs with corner-blended steering, phase-continuous gait & zero snapping
        const distToPlayer = Math.hypot(playerPos.x - npc.currentPos.x, playerPos.z - npc.currentPos.z);
        const yieldForPlayer = isExploring && distToPlayer < 1.95;

        const wp = npc.walkPath[npc.waypointIdx % npc.walkPath.length];
        const nextWp = npc.walkPath[(npc.waypointIdx + 1) % npc.walkPath.length];
        let wdx = wp.x - npc.currentPos.x;
        let wdz = wp.z - npc.currentPos.z;
        let wDist = Math.hypot(wdx, wdz);
        if (wDist < 0.55) {
          npc.waypointIdx = (npc.waypointIdx + 1) % npc.walkPath.length;
          const nextTarget = npc.walkPath[npc.waypointIdx];
          wdx = nextTarget.x - npc.currentPos.x;
          wdz = nextTarget.z - npc.currentPos.z;
          wDist = Math.hypot(wdx, wdz);
        }

        // Smooth corner lookahead blend as NPC approaches waypoint
        let steerX = wdx / (wDist || 1);
        let steerZ = wdz / (wDist || 1);
        if (wDist < 1.25) {
          const nDx = nextWp.x - wp.x;
          const nDz = nextWp.z - wp.z;
          const nLen = Math.hypot(nDx, nDz) || 1;
          const cornerBlend = Math.max(0, (1.25 - wDist) / 0.7) * 0.45;
          steerX = THREE.MathUtils.lerp(steerX, nDx / nLen, cornerBlend);
          steerZ = THREE.MathUtils.lerp(steerZ, nDz / nLen, cornerBlend);
          const sLen = Math.hypot(steerX, steerZ) || 1;
          steerX /= sLen;
          steerZ /= sLen;
        }

        const baseWalkSpeed = npc.walkSpeed ?? 1.4;
        const targetSpeed = yieldForPlayer ? 0 : baseWalkSpeed;
        npc.smoothSpeed = THREE.MathUtils.damp(npc.smoothSpeed, targetSpeed, 5.8, dtAnim);

        if (npc.smoothSpeed > 0.04 && wDist > 0.01) {
          const step = Math.min(npc.smoothSpeed * dtAnim, wDist + 0.2);
          npc.currentPos.x += steerX * step;
          npc.currentPos.z += steerZ * step;

          const targetYaw = Math.atan2(steerX, steerZ);
          let yDiff = targetYaw - npc.currentYaw;
          while (yDiff > Math.PI) yDiff -= Math.PI * 2;
          while (yDiff < -Math.PI) yDiff += Math.PI * 2;
          npc.currentYaw += yDiff * (1 - Math.exp(-5.5 * dtAnim));

          npc.gaitPhase += npc.smoothSpeed * dtAnim * 3.15;
          npc.stepAccum += step;
          if (npc.stepAccum >= 0.92 && npc.smoothSpeed > 0.45) {
            npc.stepAccum -= 0.92;
            if (isExploring && onNpcFootstep) {
              onNpcFootstep(npc.currentPos.x, npc.currentPos.z, npc.role === 'ENFORCER');
            }
          }
        }

        npc.gaitBlend = THREE.MathUtils.damp(
          npc.gaitBlend,
          THREE.MathUtils.clamp(npc.smoothSpeed / Math.max(0.6, baseWalkSpeed * 0.7), 0, 1),
          7.0,
          dtAnim
        );

        const gb = npc.gaitBlend;
        const gp = npc.gaitPhase;
        const stride = Math.sin(gp);
        const breathe = Math.sin(timeSec * 1.8 + npc.phaseOffset);
        const idleShift = Math.sin(timeSec * 0.75 + npc.phaseOffset);

        // Articulated stride + relaxed standing idle blend (zero snapping on stop)
        const lKnee = Math.max(0, -Math.sin(gp + 0.48)) * 0.82 + Math.max(0, stride) * 0.12;
        const rKnee = Math.max(0, Math.sin(gp + 0.48)) * 0.82 + Math.max(0, -stride) * 0.12;
        const idleLKnee = 0.08 + Math.max(0, idleShift) * 0.09;
        const idleRKnee = 0.08 + Math.max(0, -idleShift) * 0.09;

        const pelvisBob = gb * (Math.abs(Math.cos(gp)) * 0.042);
        npc.group.position.set(npc.currentPos.x, FLOOR_Y, npc.currentPos.z);
        npc.group.rotation.y = npc.currentYaw;
        npc.pelvisGroup.position.set(
          (1 - gb) * idleShift * 0.03,
          1.0 - pelvisBob - (1 - gb) * 0.025,
          0
        );
        npc.pelvisGroup.rotation.set(
          0,
          gb * Math.cos(gp) * 0.075,
          gb * stride * 0.048 + (1 - gb) * idleShift * 0.03
        );

        npc.leftLegPivot.rotation.set(THREE.MathUtils.lerp(-0.04, stride * 0.48, gb), 0, -0.03);
        npc.leftKneePivot.rotation.set(THREE.MathUtils.lerp(idleLKnee, lKnee, gb), 0, 0);
        npc.rightLegPivot.rotation.set(THREE.MathUtils.lerp(-0.04, -stride * 0.48, gb), 0, 0.03);
        npc.rightKneePivot.rotation.set(THREE.MathUtils.lerp(idleRKnee, rKnee, gb), 0, 0);

        npc.torsoGroup.rotation.set(
          THREE.MathUtils.lerp(breathe * 0.025, 0.055, gb),
          -gb * Math.cos(gp) * 0.09,
          THREE.MathUtils.lerp(-idleShift * 0.025, -stride * 0.038, gb)
        );

        const lArmFwd = -0.10 - gb * stride * 0.36 + (1 - gb) * breathe * 0.03;
        const rArmFwd = -0.10 + gb * stride * 0.36 - (1 - gb) * breathe * 0.03;
        npc.leftArmPivot.rotation.set(lArmFwd, 0, 0.08 + gb * 0.03);
        npc.leftElbowPivot.rotation.set(
          THREE.MathUtils.lerp(-0.34, -0.26 - Math.max(0, -stride) * 0.42, gb),
          0,
          0
        );
        npc.rightArmPivot.rotation.set(rArmFwd, 0, -0.08 - gb * 0.03);
        npc.rightElbowPivot.rotation.set(
          THREE.MathUtils.lerp(-0.34, -0.26 - Math.max(0, stride) * 0.42, gb),
          0,
          0
        );

        let desiredHeadYaw = Math.sin(timeSec * 0.55 + npc.phaseOffset) * 0.14;
        if (isExploring && distToPlayer < 7.5) {
          const worldAngle = Math.atan2(playerPos.x - npc.currentPos.x, playerPos.z - npc.currentPos.z);
          let rel = worldAngle - npc.currentYaw;
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          desiredHeadYaw = Math.max(-0.82, Math.min(0.82, rel));
        }
        npc.headGroup.rotation.y = THREE.MathUtils.damp(npc.headGroup.rotation.y, desiredHeadYaw, 5.2, dtAnim);
        npc.headGroup.rotation.x = THREE.MathUtils.damp(
          npc.headGroup.rotation.x,
          0.02 + kick * 0.03 + breathe * 0.02,
          6.0,
          dtAnim
        );
        npc.headGroup.rotation.z = gb * stride * 0.02;
      } else {
        // Non-dancer grounded living idle: organic weight shift, bent elbows, role-specific motion & smooth gaze tracking
        const ph = npc.phaseOffset;
        const breathe = Math.sin(timeSec * 1.85 + ph);
        const shift = Math.sin(timeSec * 0.72 + ph);
        const lRelaxKnee = 0.06 + Math.max(0, shift) * 0.14;
        const rRelaxKnee = 0.06 + Math.max(0, -shift) * 0.14;

        npc.pelvisGroup.position.set(shift * 0.04, 1.0 - 0.03 - Math.abs(shift) * 0.015, 0);
        npc.pelvisGroup.rotation.set(0, shift * 0.04, shift * 0.042);

        npc.leftLegPivot.rotation.set(-lRelaxKnee * 0.45, 0, -0.05);
        npc.leftKneePivot.rotation.set(lRelaxKnee, 0, 0);
        npc.rightLegPivot.rotation.set(-rRelaxKnee * 0.45, 0, 0.05);
        npc.rightKneePivot.rotation.set(rRelaxKnee, 0, 0);

        npc.torsoGroup.rotation.set(
          breathe * 0.025 + kick * 0.025,
          -shift * 0.05,
          -shift * 0.03
        );

        if (npc.role === 'BARTENDER') {
          // Bartender wipes counter / tends glasses behind the bar
          const wipe = Math.sin(timeSec * 2.8 + ph);
          npc.leftArmPivot.rotation.set(-0.42 + breathe * 0.04, 0.14, 0.12);
          npc.leftElbowPivot.rotation.set(-0.85, 0, 0);
          npc.rightArmPivot.rotation.set(-0.66 + wipe * 0.12, -0.22 + Math.cos(timeSec * 2.8 + ph) * 0.16, -0.12);
          npc.rightElbowPivot.rotation.set(-0.98 + wipe * 0.14, 0, 0);
        } else if (npc.role === 'LOOKOUT') {
          // Door lookout stands with arms casually crossed / ready
          npc.leftArmPivot.rotation.set(-0.46 + breathe * 0.02, 0.34, 0.10);
          npc.leftElbowPivot.rotation.set(-1.22, 0, 0);
          npc.rightArmPivot.rotation.set(-0.44 - breathe * 0.02, -0.32, -0.10);
          npc.rightElbowPivot.rotation.set(-1.18, 0, 0);
        } else {
          npc.leftArmPivot.rotation.set(-0.14 + breathe * 0.04, 0.06, 0.09);
          npc.leftElbowPivot.rotation.set(-0.42 + breathe * 0.05, 0, 0);
          npc.rightArmPivot.rotation.set(-0.14 - breathe * 0.04, -0.06, -0.09);
          npc.rightElbowPivot.rotation.set(-0.44 - breathe * 0.05, 0, 0);
        }

        const distSq = npc.basePos.distanceToSquared(playerPos);
        let desiredHeadYaw = Math.sin(timeSec * 0.48 + ph) * (npc.role === 'LOOKOUT' ? 0.36 : 0.18);
        if (isExploring && distSq < 64) {
          const worldAngle = Math.atan2(playerPos.x - npc.basePos.x, playerPos.z - npc.basePos.z);
          let rel = worldAngle - npc.baseYaw;
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          desiredHeadYaw = Math.max(-0.88, Math.min(0.88, rel));
        }
        npc.headGroup.rotation.y = THREE.MathUtils.damp(npc.headGroup.rotation.y, desiredHeadYaw, 4.8, dtAnim);
        npc.headGroup.rotation.x = THREE.MathUtils.damp(
          npc.headGroup.rotation.x,
          (npc.role === 'BARTENDER' ? 0.09 : 0.02) + kick * 0.035 + breathe * 0.02,
          5.5,
          dtAnim
        );
        npc.headGroup.rotation.z = shift * 0.03;
      }

      // Keep the pure black face censor square facing the player's camera cleanly (skip far NPCs in Low perf mode)
      if (lowPerfMode) {
        const dxCam = cameraPos.x - npc.group.position.x;
        const dzCam = cameraPos.z - npc.group.position.z;
        if (dxCam * dxCam + dzCam * dzCam > 324) continue;
      }
      npc.headGroup.updateMatrixWorld(true);
      npc.headGroup.getWorldPosition(tempWorldHead);
      npc.censorSquare.lookAt(cameraPos.x, tempWorldHead.y, cameraPos.z);
      // Push censor slightly toward camera along local Z after lookAt so head skin never clips through
      npc.censorSquare.position.set(0, 0.01, 0);
      const dirX = cameraPos.x - tempWorldHead.x;
      const dirZ = cameraPos.z - tempWorldHead.z;
      const len = Math.hypot(dirX, dirZ) || 1;
      // Offset in parent(headGroup) local coordinates by transforming world vector inverse yaw
      const parentYaw = npc.group.rotation.y + npc.torsoGroup.rotation.y + npc.headGroup.rotation.y;
      const cosY = Math.cos(-parentYaw);
      const sinY = Math.sin(-parentYaw);
      const nx = dirX / len;
      const nz = dirZ / len;
      const lx = nx * cosY + nz * sinY;
      const lz = -nx * sinY + nz * cosY;
      npc.censorSquare.position.set(lx * 0.27, 0.01, lz * 0.27);
    }
  };

  const setExitDoorsVisualState = (openProgress: number) => {
    const c = Math.max(0, Math.min(1, openProgress));
    const eased = 1 - Math.pow(1 - c, 3);
    exitDoorLeftPivot.rotation.y = -eased * 1.45;
    exitDoorRightPivot.rotation.y = eased * 1.45;
  };

  const resetEscapeEnvironment = () => {
    setClubAmbushMode(false);
    suitcaseGroup.position.copy(SUITCASE_REST_POS);
    suitcaseGroup.rotation.set(0, SUITCASE_REST_ROT, 0);
    suitcaseLidPivot.rotation.set(-1.28, 0, 0);
    setExitDoorsVisualState(0);
    getawayCarGroup.position.copy(CAR_PARK_POS);
    getawayCarGroup.rotation.set(0, 0, 0);
    carDriverDoorPivot.rotation.set(0, 0, 0);
    carSteeringWheelPivot.rotation.set(0, 0, 0.25);
    carIgnitionKeyPivot.rotation.set(0, 0, 0);
    carShifterPivot.rotation.set(0, 0, 0);
    carHeadlightLight.position.set(CAR_PARK_POS.x + 5.8, CAR_PARK_POS.y + 1.35, CAR_PARK_POS.z);
    carHeadlightLight.intensity = 0;
    beamConeMat.opacity = 0;
    headlightLenses.forEach((m) => {
      m.material = headlightOffMat;
    });
    setCarDashboardState(false, 0, 0);

    for (let i = 0; i < hostiles.length; i++) {
      const h = hostiles[i];
      h.alive = true;
      h.health = h.maxHealth;
      h.pos.copy(h.homePos);
      h.yaw = h.role === 'RIVAL_DEALER' ? 0 : Math.PI;
      h.shootCooldown = 0.65 + (i % 3) * 0.3;
      h.flinchTimer = 0;
      h.muzzleFlashTimer = 0;
      h.deathProgress = 0;
      h.headshotKilled = false;
      h.isMoving = false;
      h.moveSpeed = 0;
      h.gaitBlend = 0;
      h.velX = 0;
      h.velZ = 0;
      h.aimPitch = 0;
      h.stepAccum = 0;
      h.strafeDir = i % 2 === 0 ? 1 : -1;
      h.strafeTimer = 1.0 + (i % 3) * 0.6;
      h.ragdoll = makeInitialRagdollState(h.homePos.x, h.homePos.z);
      h.group.position.copy(h.homePos);
      h.group.rotation.set(0, h.yaw, 0);
      h.pelvisGroup.position.set(0, 1.0, 0);
      h.pelvisGroup.rotation.set(0, 0, 0);
      h.torsoGroup.rotation.set(0, 0, 0);
      h.headGroup.rotation.set(0, 0, 0);
      h.leftArmPivot.rotation.set(-0.35, 0, 0.16);
      h.leftElbowPivot.rotation.set(-0.42, 0, 0);
      h.rightArmPivot.rotation.set(-1.38, 0, -0.08);
      h.rightElbowPivot.rotation.set(-0.12, 0, 0);
      h.leftLegPivot.rotation.set(0, 0, 0);
      h.leftKneePivot.rotation.set(0, 0, 0);
      h.rightLegPivot.rotation.set(0, 0, 0);
      h.rightKneePivot.rotation.set(0, 0, 0);
      h.pistolGroup.visible = true;
      h.muzzleFlashMesh.visible = false;
      h.chestWoundGroup.visible = false;
      h.bellyWoundGroup.visible = false;
      h.headGoreGroup.visible = false;
      h.headMesh.visible = true;
      h.censorSquare.visible = true;
      h.innerCensor.visible = true;
      h.headHitMesh.visible = true;
      h.bodyHitMesh.visible = true;
    }

    for (let i = 0; i < droppedRevolvers.length; i++) {
      const d = droppedRevolvers[i];
      d.active = false;
      d.settled = false;
      d.looted = false;
      d.bounces = 0;
      d.ammoRemaining = 3;
      d.vel.set(0, 0, 0);
      d.angVel.set(0, 0, 0);
      d.group.visible = false;
      d.hitMesh.visible = false;
    }
  };

  const setCarLightsAndDash = (ignitionOn: boolean, rpmFrac = 0, speedMph = 0) => {
    setCarDashboardState(ignitionOn, rpmFrac, speedMph);
    carHeadlightLight.position.set(
      getawayCarGroup.position.x + 5.8,
      getawayCarGroup.position.y + 1.35,
      getawayCarGroup.position.z
    );
    beamConeMat.opacity = ignitionOn ? 0.08 : 0;
    headlightLenses.forEach((m) => {
      m.material = ignitionOn ? headlightOnMat : headlightOffMat;
    });
  };

  const dispose = () => {
    if (rootGroup.parent) rootGroup.parent.remove(rootGroup);
    disposableGeometries.forEach((g) => g.dispose());
    disposableMaterials.forEach((m) => m.dispose());
    disposableTextures.forEach((t) => t.dispose());
  };

  return {
    rootGroup,
    doorPivot,
    doorHitMesh,
    tableSitHitMesh,
    suitcaseGroup,
    suitcaseLidPivot,
    suitcaseHitMesh,
    exitDoorLeftPivot,
    exitDoorRightPivot,
    exitDoorHitMesh,
    getawayCarGroup,
    carDriverDoorPivot,
    carSteeringWheelPivot,
    carIgnitionKeyPivot,
    carShifterPivot,
    carDoorHitMesh,
    carIgnitionHitMesh,
    carShifterHitMesh,
    carWheels,
    carHeadlightLight,
    alleyStreetLight,
    setCarDashboardState: setCarLightsAndDash,
    npcHitMeshes,
    npcs,
    hostileRootGroup,
    hostiles,
    hostileHitMeshes,
    droppedRevolvers,
    droppedRevolverHitMeshes,
    colliders,
    setCorridorDoorVisualState,
    setExitDoorsVisualState,
    setClubAmbushMode,
    triggerEnemyMuzzleFlash,
    killHostile,
    resetEscapeEnvironment,
    segmentBlockedByWall,
    resolvePlayerCollision,
    updateHostilesVisuals,
    updateClubAnimation,
    dispose,
  };
}
