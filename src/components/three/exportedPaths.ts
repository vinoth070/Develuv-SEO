import * as THREE from 'three';

export interface SceneCameraPath {
  camCurve: THREE.CatmullRomCurve3;
  tgtCurve: THREE.CatmullRomCurve3;
  fovStart: number;
  fovEnd: number;
}

export function buildScene1Path(): SceneCameraPath {
  const camPts = [
    new THREE.Vector3(0, 62, 165),
    new THREE.Vector3(-42, 48, 128),
    new THREE.Vector3(-84, 30, 62),
    new THREE.Vector3(-60, 12, -26),
    new THREE.Vector3(14, -10, -76),
    new THREE.Vector3(58, -32, -28),
    new THREE.Vector3(28, -56, 36),
  ];
  const tgtPts = [
    new THREE.Vector3(0, 8, -10),
    new THREE.Vector3(-6, 4, -8),
    new THREE.Vector3(-8, -2, -4),
    new THREE.Vector3(0, -10, 0),
    new THREE.Vector3(8, -18, 4),
    new THREE.Vector3(4, -26, 2),
    new THREE.Vector3(0, -34, 0),
  ];
  return {
    camCurve: new THREE.CatmullRomCurve3(camPts, false, 'centripetal'),
    tgtCurve: new THREE.CatmullRomCurve3(tgtPts, false, 'centripetal'),
    fovStart: 50,
    fovEnd: 46,
  };
}

export function buildScene2Path(): SceneCameraPath {
  const camPts = [
    new THREE.Vector3(120, -18, 220),
    new THREE.Vector3(70, 8, 165),
    new THREE.Vector3(24, 24, 110),
    new THREE.Vector3(-28, 36, 55),
    new THREE.Vector3(-76, 42, -10),
    new THREE.Vector3(-124, 52, -70),
    new THREE.Vector3(-185, 68, -150),
  ];
  const tgtPts = [
    new THREE.Vector3(60, 18, -120),
    new THREE.Vector3(80, 26, -180),
    new THREE.Vector3(110, 42, -240),
    new THREE.Vector3(140, 56, -320),
    new THREE.Vector3(180, 72, -420),
    new THREE.Vector3(240, 92, -560),
    new THREE.Vector3(320, 118, -760),
  ];
  return {
    camCurve: new THREE.CatmullRomCurve3(camPts, false, 'centripetal'),
    tgtCurve: new THREE.CatmullRomCurve3(tgtPts, false, 'centripetal'),
    fovStart: 52,
    fovEnd: 44,
  };
}

export function buildScene3Path(): SceneCameraPath {
  const camPts = [
    new THREE.Vector3(-180, 145, 220),
    new THREE.Vector3(-125, 102, 160),
    new THREE.Vector3(-60, 58, 105),
    new THREE.Vector3(-8, 22, 65),
    new THREE.Vector3(16, 4, 28),
    new THREE.Vector3(22, -4, 4),
    new THREE.Vector3(28, -9, -18),
  ];
  const tgtPts = [
    new THREE.Vector3(0, 14, -40),
    new THREE.Vector3(12, 12, -55),
    new THREE.Vector3(24, 10, -70),
    new THREE.Vector3(32, 8, -90),
    new THREE.Vector3(20, 6, -110),
    new THREE.Vector3(8, 4, -135),
    new THREE.Vector3(0, 2, -170),
  ];
  return {
    camCurve: new THREE.CatmullRomCurve3(camPts, false, 'centripetal'),
    tgtCurve: new THREE.CatmullRomCurve3(tgtPts, false, 'centripetal'),
    fovStart: 50,
    fovEnd: 46,
  };
}

export function buildScene4Path(): SceneCameraPath {
  const camPts = [
    new THREE.Vector3(0, 6, 42),
    new THREE.Vector3(18, 10, 22),
    new THREE.Vector3(6, 14, -6),
    new THREE.Vector3(-16, 12, -38),
    new THREE.Vector3(-4, 18, -72),
    new THREE.Vector3(18, 24, -108),
    new THREE.Vector3(6, 30, -148),
  ];
  const tgtPts = [
    new THREE.Vector3(0, 6, -24),
    new THREE.Vector3(8, 10, -45),
    new THREE.Vector3(2, 14, -75),
    new THREE.Vector3(-10, 14, -108),
    new THREE.Vector3(0, 18, -142),
    new THREE.Vector3(12, 24, -180),
    new THREE.Vector3(4, 30, -230),
  ];
  return {
    camCurve: new THREE.CatmullRomCurve3(camPts, false, 'centripetal'),
    tgtCurve: new THREE.CatmullRomCurve3(tgtPts, false, 'centripetal'),
    fovStart: 48,
    fovEnd: 42,
  };
}

export function buildVortexLoopCurve(): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [];
  const count = 24;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const radius = 56 + Math.sin(a * 2) * 14;
    const y = Math.cos(a) * 18 + Math.sin(a * 3) * 8;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius));
  }
  return new THREE.CatmullRomCurve3(pts, true, 'centripetal');
}

export function buildMoonShoalPaths(): THREE.CatmullRomCurve3[] {
  return [
    new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-220, -25, 160),
        new THREE.Vector3(-75, 18, 70),
        new THREE.Vector3(45, 34, -25),
        new THREE.Vector3(180, 56, -150),
        new THREE.Vector3(340, 88, -320),
      ],
      false,
      'centripetal',
    ),
    new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(210, -40, 150),
        new THREE.Vector3(90, 4, 55),
        new THREE.Vector3(-10, 28, -40),
        new THREE.Vector3(-125, 52, -165),
        new THREE.Vector3(-260, 78, -310),
      ],
      false,
      'centripetal',
    ),
    new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-110, 62, 130),
        new THREE.Vector3(-20, 48, 35),
        new THREE.Vector3(95, 52, -85),
        new THREE.Vector3(240, 74, -240),
      ],
      false,
      'centripetal',
    ),
  ];
}

export function buildFrozenVFlockPaths(): THREE.CatmullRomCurve3[] {
  return [
    new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-210, 58, 90),
        new THREE.Vector3(-75, 42, 20),
        new THREE.Vector3(65, 30, -55),
        new THREE.Vector3(220, 48, -150),
        new THREE.Vector3(90, 78, -230),
        new THREE.Vector3(-110, 72, -100),
      ],
      true,
      'centripetal',
    ),
    new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(170, 64, 110),
        new THREE.Vector3(40, 44, 30),
        new THREE.Vector3(-90, 34, -65),
        new THREE.Vector3(-220, 56, -160),
        new THREE.Vector3(-70, 84, -220),
        new THREE.Vector3(120, 76, -80),
      ],
      true,
      'centripetal',
    ),
  ];
}

export interface InstancePose {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  scale: number;
  phase: number;
}

function deterministicRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildSection4Creatures() {
  const rng = deterministicRng(20260401);
  const up = new THREE.Vector3(0, 1, 0);

  const buntings: InstancePose[] = [];
  for (let i = 0; i < 48; i++) {
    const t = i / 48;
    const pos = new THREE.Vector3(
      (rng() - 0.45) * 44,
      6 + rng() * 20,
      -8 - t * 92 + (rng() - 0.5) * 14,
    );
    const dir = new THREE.Vector3(0.4 + rng() * 0.4, 0.08 * (rng() - 0.3), -1).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(-1, 0, 0), dir);
    const bank = new THREE.Quaternion().setFromAxisAngle(up, (rng() - 0.5) * 0.35);
    quat.multiply(bank);
    buntings.push({ pos, quat, scale: 1.5 + rng() * 0.9, phase: rng() * Math.PI * 2 });
  }

  const geese: InstancePose[] = [];
  for (let i = 0; i < 56; i++) {
    const t = i / 56;
    const pos = new THREE.Vector3(
      (rng() - 0.5) * 62,
      8 + rng() * 26,
      -26 - t * 116 + (rng() - 0.5) * 18,
    );
    const dir = new THREE.Vector3(-0.35 + rng() * 0.7, 0.05, -1).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(-1, 0, 0), dir);
    geese.push({ pos, quat, scale: 2.3 + rng() * 1.1, phase: rng() * Math.PI * 2 });
  }

  const owls: InstancePose[] = [];
  for (let i = 0; i < 11; i++) {
    const t = i / 11;
    const pos = new THREE.Vector3(
      (i % 2 === 0 ? -1 : 1) * (6 + rng() * 18),
      14 + t * 16 + rng() * 6,
      -65 - t * 95,
    );
    const dir = new THREE.Vector3((i % 2 === 0 ? 0.25 : -0.25), 0.06, -1).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(-1, 0, 0), dir);
    owls.push({ pos, quat, scale: 5.2 + rng() * 2.2, phase: rng() * Math.PI * 2 });
  }

  return { buntings, geese, owls };
}
