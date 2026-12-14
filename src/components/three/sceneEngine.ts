import * as THREE from 'three';
import { createBirdFlapMaterial, orientBasisFromDirection, type BirdFlapUniforms } from './birdShader';
import {
  buildFrozenVFlockPaths,
  buildMoonShoalPaths,
  buildScene1Path,
  buildScene2Path,
  buildScene3Path,
  buildScene4Path,
  buildSection4Creatures,
  buildVortexLoopCurve,
  type InstancePose,
  type SceneCameraPath,
} from './exportedPaths';
import { FluidCursorPass } from './fluidPass';
import type { LoadedReferenceAssets } from './referenceAssets';
import {
  createScene1To2TransitionMaterial,
  createScene2To3TransitionMaterial,
  createScene3To4TransitionMaterial,
} from './transitionShader';

export interface ScrollFrameState {
  /** Normalized progress within each scene [0..1] */
  s1: number;
  s2: number;
  s3: number;
  s4: number;
  /** Transition blends between adjacent scenes [0..1] */
  t12: number;
  t23: number;
  t34: number;
  /** Active scene index 0..3 */
  activeScene: number;
  /** Intro z push (3 -> 0) */
  introOffsetZ: number;
  /** Screen UV [0..1] of DOM magnifier ring center */
  magnifierUv: { x: number; y: number; radius: number };
}

function makeSoftCircleSpriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0, 'rgba(238,239,242,1)');
  g.addColorStop(0.45, 'rgba(211,213,219,0.45)');
  g.addColorStop(1, 'rgba(211,213,219,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makeDiamondCrystalTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.translate(48, 48);
  const grad = ctx.createLinearGradient(-22, -32, 22, 32);
  grad.addColorStop(0, 'rgba(238,239,242,0.92)');
  grad.addColorStop(0.5, 'rgba(154,155,167,0.55)');
  grad.addColorStop(1, 'rgba(211,213,219,0.22)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.lineTo(20, 0);
  ctx.lineTo(0, 34);
  ctx.lineTo(-20, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(238,239,242,0.75)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makePointsCloud(
  count: number,
  spread: [number, number, number],
  offset: [number, number, number],
  size: number,
  color: number,
  opacity: number,
  map: THREE.Texture,
  minY = -9999,
): THREE.Points {
  const positions = new Float32Array(count * 3);
  let seed = 918273;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    positions[i * 3] = offset[0] + (next() - 0.5) * spread[0];
    positions[i * 3 + 1] = Math.max(minY, offset[1] + (next() - 0.5) * spread[1]);
    positions[i * 3 + 2] = offset[2] + (next() - 0.5) * spread[2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    size,
    color,
    map,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  return new THREE.Points(geo, mat);
}

function makeInstancedBirds(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  count: number,
): THREE.InstancedMesh {
  const geo = geometry.clone();
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    phases[i] = ((i * 1.6180339) % 1) * Math.PI * 2;
  }
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  const mesh = new THREE.InstancedMesh(geo, material, count);
  mesh.frustumCulled = false;
  return mesh;
}

export class ReferenceSceneEngine {
  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl = false;
  private width: number;
  private height: number;
  private isPhone: boolean;

  private rtA: THREE.WebGLRenderTarget;
  private rtB: THREE.WebGLRenderTarget;
  private rtComposite: THREE.WebGLRenderTarget;
  private transitionScene: THREE.Scene;
  private transitionCam: THREE.OrthographicCamera;
  private transitionQuad: THREE.Mesh;

  private mat12: THREE.ShaderMaterial;
  private mat23: THREE.ShaderMaterial;
  private mat34: THREE.ShaderMaterial;
  private fluidPass: FluidCursorPass;

  private spriteTex: THREE.CanvasTexture;
  private crystalTex: THREE.CanvasTexture;

  // Pointer & interaction state
  private pointerNdc = new THREE.Vector2(0, 0);
  private pointerUv = new THREE.Vector2(0.5, 0.5);
  private prevPointerUv = new THREE.Vector2(0.5, 0.5);
  private pointerDelta = new THREE.Vector2(0, 0);
  private smoothPointer = new THREE.Vector2(0, 0);
  private isDraggingMoon = false;
  private dragLastX = 0;
  private moonSpinVel = 0;

  // Shared helpers
  private dummyObj = new THREE.Object3D();
  private tmpPos = new THREE.Vector3();
  private tmpTan = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();
  private tmpTarget = new THREE.Vector3();

  // Scene 1: Vortex
  private scene1 = new THREE.Scene();
  private cam1: THREE.PerspectiveCamera;
  private path1: SceneCameraPath;
  private vortexCurve: THREE.CatmullRomCurve3;
  private vortexMesh: THREE.InstancedMesh;
  private vortexFlap: BirdFlapUniforms;
  private vortexOffsets: Array<{ t0: number; radial: number; yOff: number; speed: number; scale: number }>;
  private snow1: THREE.Points;
  private skyMat1: THREE.ShaderMaterial;

  // Scene 2: Moon
  private scene2 = new THREE.Scene();
  private cam2: THREE.PerspectiveCamera;
  private path2: SceneCameraPath;
  private moonMesh: THREE.Mesh;
  private moonHalo: THREE.Sprite;
  private shaftMat: THREE.ShaderMaterial;
  private shoals: Array<{ mesh: THREE.InstancedMesh; curve: THREE.CatmullRomCurve3; offsets: number[] }> = [];
  private shoalFlap: BirdFlapUniforms;
  private dust2: THREE.Points;
  private bokeh2: THREE.Points;

  // Scene 3: Frozen Dawn
  private scene3 = new THREE.Scene();
  private cam3: THREE.PerspectiveCamera;
  private path3: SceneCameraPath;
  private dawnSkyMat: THREE.ShaderMaterial;
  private iceLakeMat: THREE.ShaderMaterial;
  private sunRaySprite: THREE.Sprite;
  private vFlocks: Array<{ mesh: THREE.InstancedMesh; curve: THREE.CatmullRomCurve3; phaseOff: number }> = [];
  private flockFlap: BirdFlapUniforms;
  private snow3: THREE.Points;
  private iceCrystals3: THREE.Points;

  // Scene 4: Creature Pass
  private scene4 = new THREE.Scene();
  private cam4: THREE.PerspectiveCamera;
  private path4: SceneCameraPath;
  private cloudMat4: THREE.MeshBasicMaterial;
  private buntingsMesh: THREE.InstancedMesh;
  private geeseMesh4: THREE.InstancedMesh;
  private owlsMesh4: THREE.InstancedMesh;
  private buntingsFlap: BirdFlapUniforms;
  private geese4Flap: BirdFlapUniforms;
  private owlsFlap: BirdFlapUniforms;
  private buntingsMat: THREE.MeshLambertMaterial;
  private geese4Mat: THREE.MeshLambertMaterial;
  private owlsMat: THREE.MeshLambertMaterial;
  private s4Poses: { buntings: InstancePose[]; geese: InstancePose[]; owls: InstancePose[] };
  private motes4: THREE.Points;
  private motes4Mat: THREE.PointsMaterial;
  private windLines4: THREE.LineSegments;
  private windLines4Mat: THREE.LineBasicMaterial;
  private windData: Array<{ x: number; y: number; z: number; len: number; speed: number }>;
  private lensCrystal: THREE.Sprite;
  private crystals4Group = new THREE.Group();

  private startTime = performance.now();
  private lastTime = performance.now();
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, assets: LoadedReferenceAssets) {
    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);
    this.isPhone = this.width <= 744;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isPhone,
      powerPreference: 'high-performance',
      alpha: false,
    });

    const gl = this.renderer.getContext();
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = debugExt ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '') : '';
    this.isSoftwareGl = /swiftshader|llvmpipe|softpipe|software/i.test(rendererName);

    const dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, this.isPhone ? 1.5 : 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(0x1f1d1f, 1);

    const rtW = Math.max(2, Math.round(this.width * dpr));
    const rtH = Math.max(2, Math.round(this.height * dpr));
    const rtOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    };
    this.rtA = new THREE.WebGLRenderTarget(rtW, rtH, rtOpts);
    this.rtB = new THREE.WebGLRenderTarget(rtW, rtH, rtOpts);
    this.rtComposite = new THREE.WebGLRenderTarget(rtW, rtH, { ...rtOpts, depthBuffer: false });

    this.transitionScene = new THREE.Scene();
    this.transitionCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mat12 = createScene1To2TransitionMaterial();
    this.mat23 = createScene2To3TransitionMaterial();
    this.mat34 = createScene3To4TransitionMaterial();
    this.mat12.uniforms['uResolution'].value.set(rtW, rtH);
    this.mat23.uniforms['uResolution'].value.set(rtW, rtH);
    this.mat34.uniforms['uResolution'].value.set(rtW, rtH);
    this.transitionQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat12);
    this.transitionScene.add(this.transitionQuad);

    this.fluidPass = new FluidCursorPass(rtW, rtH);
    this.spriteTex = makeSoftCircleSpriteTexture();
    this.crystalTex = makeDiamondCrystalTexture();

    // ================= SCENE 1: VORTEX =================
    this.path1 = buildScene1Path();
    this.cam1 = new THREE.PerspectiveCamera(50, this.width / this.height, 0.5, 2200);
    this.scene1.background = new THREE.Color(0x1f1d1f);
    this.scene1.fog = new THREE.FogExp2(0x1f1d1f, 0.0022);
    this.scene1.add(new THREE.AmbientLight(0xd3d5db, 0.85));
    const dir1 = new THREE.DirectionalLight(0xeeeff2, 1.35);
    dir1.position.set(120, 180, 90);
    this.scene1.add(dir1);

    this.skyMat1 = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          float pulse = sin(uTime * 0.25) * 0.03;
          vec3 core = vec3(0.45, 0.44, 0.47);
          vec3 mid = vec3(0.24, 0.23, 0.25);
          vec3 edge = vec3(0.122, 0.114, 0.122);
          vec3 col = mix(core, mid, smoothstep(0.0, 0.55 + pulse, d));
          col = mix(col, edge, smoothstep(0.45, 1.05, d));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const skyDisc1 = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), this.skyMat1);
    skyDisc1.position.set(0, 0, -450);
    this.scene1.add(skyDisc1);

    this.vortexCurve = buildVortexLoopCurve();
    const vortexCount = this.isPhone ? 1000 : 2000;
    const flap1 = createBirdFlapMaterial({
      color: 0xd3d5db,
      emissive: 0x3a373a,
      emissiveIntensity: 0.4,
      speed: 12.0,
      wingPower: 2.2,
    });
    this.vortexFlap = flap1.uniforms;
    this.vortexMesh = makeInstancedBirds(assets.gooseVortex, flap1.material, vortexCount);
    this.vortexOffsets = [];
    for (let i = 0; i < vortexCount; i++) {
      const r1 = ((i * 0.754877666) % 1) - 0.5;
      const r2 = ((i * 0.56984029) % 1) - 0.5;
      this.vortexOffsets.push({
        t0: i / vortexCount,
        radial: r1 * 28,
        yOff: r2 * 22,
        speed: 0.035 + ((i * 0.317) % 1) * 0.025,
        scale: 1.45 + ((i * 0.618) % 1) * 1.15,
      });
    }
    this.scene1.add(this.vortexMesh);
    this.snow1 = makePointsCloud(
      this.isPhone ? 1500 : 3000,
      [340, 220, 340],
      [0, 0, 0],
      1.6,
      0xeeeff2,
      0.55,
      this.spriteTex,
    );
    this.scene1.add(this.snow1);

    // ================= SCENE 2: MOON =================
    this.path2 = buildScene2Path();
    this.cam2 = new THREE.PerspectiveCamera(52, this.width / this.height, 1, 5500);
    this.scene2.background = new THREE.Color(0x1b191c);
    this.scene2.fog = new THREE.FogExp2(0x1b191c, 0.00038);
    this.scene2.add(new THREE.AmbientLight(0x9a9ba7, 0.75));
    const moonLight = new THREE.DirectionalLight(0xeeeff2, 1.55);
    moonLight.position.set(1000, 220, -1800);
    this.scene2.add(moonLight);

    const skyDome2 = new THREE.Mesh(
      new THREE.SphereGeometry(3800, 32, 24),
      new THREE.ShaderMaterial({
        vertexShader: `varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec3 vPos;
          void main() {
            float h = normalize(vPos).y * 0.5 + 0.5;
            vec3 bot = vec3(0.11, 0.102, 0.114);
            vec3 top = vec3(0.22, 0.21, 0.23);
            gl_FragColor = vec4(mix(bot, top, smoothstep(0.2, 0.9, h)), 1.0);
          }
        `,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    this.scene2.add(skyDome2);

    this.moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(700, 48, 36),
      new THREE.MeshStandardMaterial({
        map: assets.moonTexture,
        roughness: 0.9,
        metalness: 0.05,
        emissive: 0x3b383b,
        emissiveIntensity: 0.35,
      }),
    );
    this.moonMesh.position.set(1000, 120, -2400);
    this.scene2.add(this.moonMesh);

    this.moonHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.spriteTex,
        color: 0xd3d5db,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.moonHalo.position.set(1000, 120, -2450);
    this.moonHalo.scale.set(2700, 2700, 1);
    this.scene2.add(this.moonHalo);

    this.shaftMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float beams = pow(max(0.0, sin((vUv.x * 9.0 + vUv.y * 2.5) + uTime * 0.25)), 4.0);
          float fade = smoothstep(0.0, 0.4, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
          float edge = smoothstep(0.0, 0.25, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x));
          float alpha = beams * fade * edge * 0.16;
          gl_FragColor = vec4(vec3(0.84, 0.85, 0.88), alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const shaftPlane = new THREE.Mesh(new THREE.PlaneGeometry(2400, 1800), this.shaftMat);
    shaftPlane.position.set(600, 220, -1600);
    shaftPlane.rotation.z = -0.35;
    this.scene2.add(shaftPlane);

    const flap2 = createBirdFlapMaterial({
      color: 0xd3d5db,
      emissive: 0x2f2c2f,
      emissiveIntensity: 0.35,
      speed: 10.5,
      wingPower: 0.65,
    });
    this.shoalFlap = flap2.uniforms;
    buildMoonShoalPaths().forEach((curve, idx) => {
      const count = 50;
      const mesh = makeInstancedBirds(assets.goose, flap2.material, count);
      const offsets: number[] = [];
      for (let i = 0; i < count; i++) {
        offsets.push((i / count) * 0.45 + idx * 0.11);
      }
      this.scene2.add(mesh);
      this.shoals.push({ mesh, curve, offsets });
    });

    this.bokeh2 = makePointsCloud(100, [850, 480, 900], [0, 20, -180], 14, 0xeeeff2, 0.22, this.spriteTex);
    this.dust2 = makePointsCloud(
      this.isPhone ? 600 : 1200,
      [900, 500, 1100],
      [0, 20, -180],
      2.2,
      0xd3d5db,
      0.38,
      this.spriteTex,
    );
    this.scene2.add(this.bokeh2, this.dust2);

    // ================= SCENE 3: FROZEN DAWN =================
    this.path3 = buildScene3Path();
    this.cam3 = new THREE.PerspectiveCamera(50, this.width / this.height, 0.5, 4500);
    this.scene3.background = new THREE.Color(0x232124);
    this.scene3.fog = new THREE.FogExp2(0x282629, 0.00055);
    this.scene3.add(new THREE.AmbientLight(0xd3d5db, 0.85));
    const dawnLight = new THREE.DirectionalLight(0xeeeff2, 1.5);
    dawnLight.position.set(40, 120, -500);
    this.scene3.add(dawnLight);

    this.dawnSkyMat = new THREE.ShaderMaterial({
      uniforms: { uSun: { value: 0.25 } },
      vertexShader: `varying vec3 vWorld; void main() { vWorld = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uSun;
        varying vec3 vWorld;
        void main() {
          vec3 dir = normalize(vWorld);
          float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 zenith = vec3(0.125, 0.12, 0.13);
          vec3 horizon = mix(vec3(0.28, 0.27, 0.29), vec3(0.56, 0.55, 0.57), uSun);
          vec3 sunDir = normalize(vec3(0.05, mix(-0.04, 0.22, uSun), -1.0));
          float sunDot = max(0.0, dot(dir, sunDir));
          float sunDisc = smoothstep(0.996, 0.9992, sunDot);
          float sunHalo = pow(sunDot, 16.0) * (0.35 + uSun * 0.45);
          vec3 col = mix(horizon, zenith, smoothstep(0.45, 0.92, h));
          col += vec3(0.93, 0.935, 0.95) * (sunHalo + sunDisc * 1.1);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.scene3.add(new THREE.Mesh(new THREE.SphereGeometry(3200, 32, 24), this.dawnSkyMat));

    this.iceLakeMat = new THREE.ShaderMaterial({
      uniforms: {
        tIce: { value: assets.iceTexture },
        uTime: { value: 0 },
        uSun: { value: 0.25 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D tIce;
        uniform float uTime;
        uniform float uSun;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vec2 uv1 = vUv * 18.0;
          vec2 uv2 = vUv * 11.0 + vec2(0.13, -0.09);
          vec3 iceTop = texture2D(tIce, uv1).rgb;
          vec3 iceDeep = texture2D(tIce, uv2).rgb * 0.52;
          float crack = smoothstep(0.45, 0.85, iceTop.r);
          vec3 base = mix(vec3(0.15, 0.145, 0.16), vec3(0.55, 0.56, 0.59), crack * 0.55);
          base = mix(base, iceDeep, 0.35);

          // Specular sun shimmer across the ice
          float viewAngle = clamp(1.0 - abs(vWorldPos.x) / 900.0, 0.0, 1.0);
          float shimmer = pow(viewAngle, 5.0) * (0.18 + uSun * 0.45) * (0.7 + 0.3 * sin(vWorldPos.z * 0.08 + uTime));
          base += vec3(0.92, 0.93, 0.95) * shimmer;

          float distFade = smoothstep(220.0, 1850.0, length(vWorldPos.xz));
          base = mix(base, vec3(0.16, 0.155, 0.17), distFade * 0.82);
          gl_FragColor = vec4(base, 0.94);
        }
      `,
      transparent: true,
    });
    const lake = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), this.iceLakeMat);
    lake.rotation.x = -Math.PI / 2;
    lake.position.y = -12;
    this.scene3.add(lake);

    const underIce = new THREE.Mesh(
      new THREE.BoxGeometry(4000, 120, 4000),
      new THREE.MeshBasicMaterial({ color: 0x0e0d0f }),
    );
    underIce.position.y = -76;
    this.scene3.add(underIce);

    this.sunRaySprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.spriteTex,
        color: 0xeeeff2,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.sunRaySprite.position.set(20, 95, -900);
    this.sunRaySprite.scale.set(950, 950, 1);
    this.scene3.add(this.sunRaySprite);

    const flap3 = createBirdFlapMaterial({
      color: 0xeeeff2,
      emissive: 0x3b383b,
      emissiveIntensity: 0.35,
      speed: 9.5,
      wingPower: 0.55,
    });
    this.flockFlap = flap3.uniforms;
    buildFrozenVFlockPaths().forEach((curve, idx) => {
      const mesh = makeInstancedBirds(assets.goose, flap3.material, 11);
      this.scene3.add(mesh);
      this.vFlocks.push({ mesh, curve, phaseOff: idx * 0.43 });
    });

    this.iceCrystals3 = makePointsCloud(
      this.isPhone ? 2500 : 5000,
      [1400, 8, 1400],
      [0, -10.5, -180],
      1.8,
      0xeeeff2,
      0.55,
      this.spriteTex,
      -11.5,
    );
    this.snow3 = makePointsCloud(
      this.isPhone ? 1250 : 2500,
      [750, 260, 850],
      [0, 120, -120],
      1.6,
      0xd3d5db,
      0.5,
      this.spriteTex,
      -2,
    );
    this.scene3.add(this.iceCrystals3, this.snow3);

    // ================= SCENE 4: CREATURE PASS =================
    this.path4 = buildScene4Path();
    this.cam4 = new THREE.PerspectiveCamera(48, this.width / this.height, 0.5, 4000);
    this.scene4.background = new THREE.Color(0x1d1b1e);
    this.scene4.fog = new THREE.FogExp2(0x1d1b1e, 0.0018);
    this.scene4.add(new THREE.AmbientLight(0xd3d5db, 0.95));
    const key4 = new THREE.DirectionalLight(0xeeeff2, 1.55);
    key4.position.set(80, 160, 120);
    this.scene4.add(key4);

    const skyDome4 = new THREE.Mesh(
      new THREE.SphereGeometry(2800, 32, 24),
      new THREE.ShaderMaterial({
        vertexShader: `varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec3 vP;
          void main() {
            float h = clamp(normalize(vP).y * 0.5 + 0.5, 0.0, 1.0);
            vec3 c1 = vec3(0.115, 0.11, 0.125);
            vec3 c2 = vec3(0.28, 0.275, 0.295);
            gl_FragColor = vec4(mix(c1, c2, smoothstep(0.25, 0.95, h)), 1.0);
          }
        `,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    this.scene4.add(skyDome4);

    this.cloudMat4 = new THREE.MeshBasicMaterial({
      map: assets.cloudTexture,
      color: 0x9a9ba7,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const cloudPlane = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800), this.cloudMat4);
    cloudPlane.rotation.x = -Math.PI / 2.6;
    cloudPlane.position.set(0, -18, -160);
    this.scene4.add(cloudPlane);

    this.s4Poses = buildSection4Creatures();

    const bMat = createBirdFlapMaterial({
      color: 0xeeeff2,
      emissive: 0x3b383b,
      emissiveIntensity: 0.35,
      speed: 14.0,
      wingPower: 0.62,
      transparent: true,
      opacity: 0,
    });
    this.buntingsFlap = bMat.uniforms;
    this.buntingsMat = bMat.material;
    this.buntingsMesh = makeInstancedBirds(assets.snowBunting, this.buntingsMat, this.s4Poses.buntings.length);

    const gMat = createBirdFlapMaterial({
      color: 0xd3d5db,
      emissive: 0x2f2d30,
      emissiveIntensity: 0.35,
      speed: 10.5,
      wingPower: 0.55,
      transparent: true,
      opacity: 0,
    });
    this.geese4Flap = gMat.uniforms;
    this.geese4Mat = gMat.material;
    this.geeseMesh4 = makeInstancedBirds(assets.goose, this.geese4Mat, this.s4Poses.geese.length);

    const oMat = createBirdFlapMaterial({
      color: 0xeeeff2,
      emissive: 0x454246,
      emissiveIntensity: 0.4,
      speed: 6.5,
      wingPower: 0.45,
      transparent: true,
      opacity: 0,
    });
    this.owlsFlap = oMat.uniforms;
    this.owlsMat = oMat.material;
    this.owlsMesh4 = makeInstancedBirds(assets.owl, this.owlsMat, this.s4Poses.owls.length);

    this.scene4.add(this.buntingsMesh, this.geeseMesh4, this.owlsMesh4);

    // Motes & Wind lines revealed >= 0.37
    this.motes4 = makePointsCloud(
      this.isPhone ? 1500 : 3000,
      [340, 200, 420],
      [0, 18, -110],
      1.9,
      0xeeeff2,
      0,
      this.spriteTex,
    );
    this.motes4Mat = this.motes4.material as THREE.PointsMaterial;
    this.scene4.add(this.motes4);

    const windCount = 130;
    const windPos = new Float32Array(windCount * 6);
    this.windData = [];
    for (let i = 0; i < windCount; i++) {
      const x = (((i * 73) % 160) - 80);
      const y = (((i * 41) % 70) - 10);
      const z = -((i * 19) % 240);
      const len = 6 + (i % 10);
      const speed = 18 + (i % 24);
      this.windData.push({ x, y, z, len, speed });
      windPos[i * 6] = x;
      windPos[i * 6 + 1] = y;
      windPos[i * 6 + 2] = z;
      windPos[i * 6 + 3] = x;
      windPos[i * 6 + 4] = y;
      windPos[i * 6 + 5] = z + len;
    }
    const windGeo = new THREE.BufferGeometry();
    windGeo.setAttribute('position', new THREE.BufferAttribute(windPos, 3));
    this.windLines4Mat = new THREE.LineBasicMaterial({
      color: 0xd3d5db,
      transparent: true,
      opacity: 0,
    });
    this.windLines4 = new THREE.LineSegments(windGeo, this.windLines4Mat);
    this.scene4.add(this.windLines4);

    // 48 drifting crystal sprites + magnifier lens crystal
    for (let i = 0; i < 48; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.crystalTex,
          color: 0xeeeff2,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        }),
      );
      sp.position.set(
        ((i * 37) % 90) - 45,
        ((i * 23) % 36) - 2,
        -10 - ((i * 17) % 190),
      );
      const sc = 1.4 + (i % 4) * 0.65;
      sp.scale.set(sc, sc, 1);
      this.crystals4Group.add(sp);
    }
    this.scene4.add(this.crystals4Group);

    this.lensCrystal = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.crystalTex,
        color: 0xeeeff2,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      }),
    );
    this.lensCrystal.scale.set(4.8, 4.8, 1);
    this.scene4.add(this.lensCrystal);
  }

  public isSoftwareRenderer(): boolean {
    return this.isSoftwareGl;
  }

  public onPointerMove(clientX: number, clientY: number): void {
    const nx = clientX / Math.max(1, this.width);
    const ny = 1 - clientY / Math.max(1, this.height);
    this.pointerNdc.set(nx * 2 - 1, -(ny * 2 - 1));
    this.prevPointerUv.copy(this.pointerUv);
    this.pointerUv.set(nx, ny);
    this.pointerDelta.subVectors(this.pointerUv, this.prevPointerUv);

    if (this.isDraggingMoon) {
      const dx = clientX - this.dragLastX;
      this.moonSpinVel += dx * 0.0025;
      this.dragLastX = clientX;
    }
  }

  public onPointerDown(clientX: number): void {
    this.isDraggingMoon = true;
    this.dragLastX = clientX;
  }

  public onPointerUp(): void {
    this.isDraggingMoon = false;
  }

  public resize(): void {
    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);
    this.isPhone = this.width <= 744;
    const dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, this.isPhone ? 1.5 : 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);

    const rtW = Math.max(2, Math.round(this.width * dpr));
    const rtH = Math.max(2, Math.round(this.height * dpr));
    this.rtA.setSize(rtW, rtH);
    this.rtB.setSize(rtW, rtH);
    this.rtComposite.setSize(rtW, rtH);

    this.mat12.uniforms['uResolution'].value.set(rtW, rtH);
    this.mat23.uniforms['uResolution'].value.set(rtW, rtH);
    this.mat34.uniforms['uResolution'].value.set(rtW, rtH);
    this.fluidPass.resize(rtW, rtH);

    const aspect = this.width / this.height;
    [this.cam1, this.cam2, this.cam3, this.cam4].forEach((cam) => {
      cam.aspect = aspect;
      cam.updateProjectionMatrix();
    });
  }

  private applyCameraFromPath(
    cam: THREE.PerspectiveCamera,
    path: SceneCameraPath,
    u: number,
    brownianTime: number,
    brownianAmp: number,
    introZ = 0,
  ): void {
    const t = Math.max(0, Math.min(1, u));
    path.camCurve.getPointAt(t, this.tmpPos);
    path.tgtCurve.getPointAt(t, this.tmpTarget);

    this.tmpPos.x += this.smoothPointer.x * 8.0;
    this.tmpPos.y += this.smoothPointer.y * 5.0;
    this.tmpPos.z += introZ;

    if (brownianAmp > 0) {
      this.tmpPos.x += Math.sin(brownianTime * 0.7) * brownianAmp + Math.cos(brownianTime * 1.1) * brownianAmp * 0.4;
      this.tmpPos.y += Math.cos(brownianTime * 0.83) * brownianAmp * 0.7;
    }

    cam.fov = THREE.MathUtils.lerp(path.fovStart, path.fovEnd, t);
    cam.updateProjectionMatrix();
    cam.position.copy(this.tmpPos);
    cam.lookAt(this.tmpTarget);
  }

  private updateScene1(elapsed: number, s1: number, introZ: number): void {
    this.applyCameraFromPath(this.cam1, this.path1, s1, elapsed, 0.35, introZ);
    this.skyMat1.uniforms['uTime'].value = elapsed;
    this.vortexFlap.uTime.value = elapsed;

    const count = this.vortexOffsets.length;
    for (let i = 0; i < count; i++) {
      const o = this.vortexOffsets[i];
      const u = (o.t0 + elapsed * o.speed) % 1;
      this.vortexCurve.getPointAt(u, this.tmpPos);
      this.vortexCurve.getTangentAt(u, this.tmpTan);

      this.tmpPos.x += Math.cos(elapsed * 0.5 + i) * o.radial * 0.25 + o.radial * 0.65;
      this.tmpPos.y += o.yOff;
      this.tmpPos.z += Math.sin(elapsed * 0.5 + i) * o.radial * 0.25;

      orientBasisFromDirection(this.tmpTan, this.tmpQuat, Math.sin(u * Math.PI * 2) * 0.28);
      this.dummyObj.position.copy(this.tmpPos);
      this.dummyObj.quaternion.copy(this.tmpQuat);
      this.dummyObj.scale.setScalar(o.scale);
      this.dummyObj.updateMatrix();
      this.vortexMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.vortexMesh.instanceMatrix.needsUpdate = true;
    this.snow1.rotation.y = elapsed * 0.03;
  }

  private updateScene2(elapsed: number, s2: number): void {
    this.applyCameraFromPath(this.cam2, this.path2, s2, elapsed, 0.5);
    this.shaftMat.uniforms['uTime'].value = elapsed;
    this.shoalFlap.uTime.value = elapsed;

    this.moonMesh.rotation.y += 0.0008 + this.moonSpinVel;
    this.moonSpinVel *= 0.92;

    this.shoals.forEach((shoal, sIdx) => {
      const n = shoal.offsets.length;
      for (let i = 0; i < n; i++) {
        const u = (shoal.offsets[i] + elapsed * 0.035 + s2 * 0.35) % 0.99;
        shoal.curve.getPointAt(u, this.tmpPos);
        shoal.curve.getTangentAt(u, this.tmpTan);
        const lateral = Math.sin(i * 1.9 + sIdx) * 14;
        const vert = Math.cos(i * 2.3) * 8;
        this.tmpPos.x += lateral;
        this.tmpPos.y += vert;
        orientBasisFromDirection(this.tmpTan, this.tmpQuat, 0.12 * Math.sin(elapsed + i));
        this.dummyObj.position.copy(this.tmpPos);
        this.dummyObj.quaternion.copy(this.tmpQuat);
        this.dummyObj.scale.setScalar(2.4 + (i % 3) * 0.45);
        this.dummyObj.updateMatrix();
        shoal.mesh.setMatrixAt(i, this.dummyObj.matrix);
      }
      shoal.mesh.instanceMatrix.needsUpdate = true;
    });

    this.dust2.rotation.y = elapsed * 0.015;
    this.bokeh2.rotation.y = -elapsed * 0.01;
  }

  private updateScene3(elapsed: number, s3: number): void {
    this.applyCameraFromPath(this.cam3, this.path3, s3, elapsed, 0.65);
    const sunRise = THREE.MathUtils.clamp(s3 * 1.15, 0.08, 1);
    this.dawnSkyMat.uniforms['uSun'].value = sunRise;
    this.iceLakeMat.uniforms['uSun'].value = sunRise;
    this.iceLakeMat.uniforms['uTime'].value = elapsed;
    this.sunRaySprite.position.y = THREE.MathUtils.lerp(40, 175, sunRise);
    (this.sunRaySprite.material as THREE.SpriteMaterial).opacity = 0.2 + sunRise * 0.25;

    this.flockFlap.uTime.value = elapsed;
    this.vFlocks.forEach((flock) => {
      const leadU = (flock.phaseOff + elapsed * 0.045 + s3 * 0.25) % 1;
      flock.curve.getPointAt(leadU, this.tmpTarget);
      flock.curve.getTangentAt(leadU, this.tmpTan);
      const right = new THREE.Vector3().crossVectors(this.tmpTan, new THREE.Vector3(0, 1, 0)).normalize();
      for (let i = 0; i < 11; i++) {
        const rank = Math.ceil(i / 2);
        const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
        this.tmpPos
          .copy(this.tmpTarget)
          .addScaledVector(this.tmpTan, -rank * 6.5)
          .addScaledVector(right, side * rank * 5.2);
        this.tmpPos.y += Math.sin(elapsed * 1.4 + i) * 0.4;
        orientBasisFromDirection(this.tmpTan, this.tmpQuat, side * 0.1);
        this.dummyObj.position.copy(this.tmpPos);
        this.dummyObj.quaternion.copy(this.tmpQuat);
        this.dummyObj.scale.setScalar(2.8);
        this.dummyObj.updateMatrix();
        flock.mesh.setMatrixAt(i, this.dummyObj.matrix);
      }
      flock.mesh.instanceMatrix.needsUpdate = true;
    });

    this.snow3.rotation.y = elapsed * 0.02;
  }

  private updateScene4(elapsed: number, s4: number, magUv: { x: number; y: number }): void {
    this.applyCameraFromPath(this.cam4, this.path4, s4, elapsed, 0.8);

    if (this.cloudMat4.map) {
      this.cloudMat4.map.offset.y = (elapsed * 0.012) % 1;
      this.cloudMat4.map.offset.x = (elapsed * 0.005) % 1;
    }

    const revealMotes = THREE.MathUtils.smoothstep(s4, 0.34, 0.46);
    const revealBuntings = THREE.MathUtils.smoothstep(s4, 0.4, 0.54);
    const revealGeese = THREE.MathUtils.smoothstep(s4, 0.6, 0.72);
    const revealOwls = THREE.MathUtils.smoothstep(s4, 0.76, 0.88);

    this.motes4Mat.opacity = 0.58 * revealMotes;
    this.windLines4Mat.opacity = 0.36 * revealMotes;

    // Advance wind streaks cleanly
    const windAttr = this.windLines4.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = windAttr.array as Float32Array;
    for (let i = 0; i < this.windData.length; i++) {
      const w = this.windData[i];
      const z = ((w.z + elapsed * w.speed) % 240) - 220;
      arr[i * 6] = w.x;
      arr[i * 6 + 1] = w.y;
      arr[i * 6 + 2] = z;
      arr[i * 6 + 3] = w.x;
      arr[i * 6 + 4] = w.y;
      arr[i * 6 + 5] = z + w.len;
    }
    windAttr.needsUpdate = true;

    this.buntingsMat.opacity = revealBuntings;
    this.geese4Mat.opacity = revealGeese;
    this.owlsMat.opacity = revealOwls;

    this.buntingsFlap.uTime.value = elapsed;
    this.geese4Flap.uTime.value = elapsed;
    this.owlsFlap.uTime.value = elapsed;

    const applyPoses = (
      mesh: THREE.InstancedMesh,
      poses: InstancePose[],
      driftScale: number,
      fadeScale: number,
    ) => {
      for (let i = 0; i < poses.length; i++) {
        const p = poses[i];
        this.tmpPos.copy(p.pos);
        this.tmpPos.y += Math.sin(elapsed * 1.1 + p.phase) * driftScale;
        this.tmpPos.x += Math.cos(elapsed * 0.7 + p.phase) * driftScale * 0.6;
        this.dummyObj.position.copy(this.tmpPos);
        this.dummyObj.quaternion.copy(p.quat);
        this.dummyObj.scale.setScalar(p.scale * (0.35 + 0.65 * fadeScale));
        this.dummyObj.updateMatrix();
        mesh.setMatrixAt(i, this.dummyObj.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };

    applyPoses(this.buntingsMesh, this.s4Poses.buntings, 0.9, revealBuntings);
    applyPoses(this.geeseMesh4, this.s4Poses.geese, 0.65, revealGeese);
    applyPoses(this.owlsMesh4, this.s4Poses.owls, 0.55, revealOwls);

    // Anchor lens crystal in front of camera toward DOM magnifier UV
    const ndcX = magUv.x * 2 - 1;
    const ndcY = magUv.y * 2 - 1;
    const lookDir = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(this.cam4).sub(this.cam4.position).normalize();
    this.lensCrystal.position.copy(this.cam4.position).addScaledVector(lookDir, 38);
    this.lensCrystal.material.rotation = elapsed * 0.2;
    this.crystals4Group.rotation.z = Math.sin(elapsed * 0.15) * 0.04;
  }

  public render(frame: ScrollFrameState): void {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const elapsed = (now - this.startTime) / 1000;

    this.smoothPointer.lerp(this.pointerNdc, Math.min(1, dt * 6.5));

    // Determine vignette strength per scene progression
    const vignettes = [0.1, 0.2, 0.45, 0.55];
    let vignetteStrength = vignettes[frame.activeScene] ?? 0.2;
    if (frame.t12 > 0 && frame.t12 < 1) {
      vignetteStrength = THREE.MathUtils.lerp(0.1, 0.2, frame.t12);
    } else if (frame.t23 > 0 && frame.t23 < 1) {
      vignetteStrength = THREE.MathUtils.lerp(0.2, 0.45, frame.t23);
    } else if (frame.t34 > 0 && frame.t34 < 1) {
      vignetteStrength = THREE.MathUtils.lerp(0.45, 0.55, frame.t34);
    }

    let finalDiffuse: THREE.Texture;

    if (frame.t12 > 0 && frame.t12 < 1) {
      this.updateScene1(elapsed, frame.s1, frame.introOffsetZ);
      this.updateScene2(elapsed, frame.s2);
      this.renderer.setRenderTarget(this.rtA);
      this.renderer.render(this.scene1, this.cam1);
      this.renderer.setRenderTarget(this.rtB);
      this.renderer.render(this.scene2, this.cam2);

      this.mat12.uniforms['tSceneA'].value = this.rtA.texture;
      this.mat12.uniforms['tSceneB'].value = this.rtB.texture;
      this.mat12.uniforms['uProgress'].value = frame.t12;
      this.transitionQuad.material = this.mat12;
      this.renderer.setRenderTarget(this.rtComposite);
      this.renderer.render(this.transitionScene, this.transitionCam);
      finalDiffuse = this.rtComposite.texture;
    } else if (frame.t23 > 0 && frame.t23 < 1) {
      this.updateScene2(elapsed, frame.s2);
      this.updateScene3(elapsed, frame.s3);
      this.renderer.setRenderTarget(this.rtA);
      this.renderer.render(this.scene2, this.cam2);
      this.renderer.setRenderTarget(this.rtB);
      this.renderer.render(this.scene3, this.cam3);

      this.mat23.uniforms['tSceneA'].value = this.rtA.texture;
      this.mat23.uniforms['tSceneB'].value = this.rtB.texture;
      this.mat23.uniforms['uProgress'].value = frame.t23;
      this.transitionQuad.material = this.mat23;
      this.renderer.setRenderTarget(this.rtComposite);
      this.renderer.render(this.transitionScene, this.transitionCam);
      finalDiffuse = this.rtComposite.texture;
    } else if (frame.t34 > 0 && frame.t34 < 1) {
      this.updateScene3(elapsed, frame.s3);
      this.updateScene4(elapsed, frame.s4, frame.magnifierUv);
      this.renderer.setRenderTarget(this.rtA);
      this.renderer.render(this.scene3, this.cam3);
      this.renderer.setRenderTarget(this.rtB);
      this.renderer.render(this.scene4, this.cam4);

      this.mat34.uniforms['tSceneA'].value = this.rtA.texture;
      this.mat34.uniforms['tSceneB'].value = this.rtB.texture;
      this.mat34.uniforms['uProgress'].value = frame.t34;
      this.mat34.uniforms['uCenter'].value.set(frame.magnifierUv.x, frame.magnifierUv.y);
      this.mat34.uniforms['uRadius'].value = frame.magnifierUv.radius;
      this.transitionQuad.material = this.mat34;
      this.renderer.setRenderTarget(this.rtComposite);
      this.renderer.render(this.transitionScene, this.transitionCam);
      finalDiffuse = this.rtComposite.texture;
    } else {
      let targetScene: THREE.Scene;
      let targetCam: THREE.PerspectiveCamera;
      if (frame.activeScene === 0) {
        this.updateScene1(elapsed, frame.s1, frame.introOffsetZ);
        targetScene = this.scene1;
        targetCam = this.cam1;
      } else if (frame.activeScene === 1) {
        this.updateScene2(elapsed, frame.s2);
        targetScene = this.scene2;
        targetCam = this.cam2;
      } else if (frame.activeScene === 2) {
        this.updateScene3(elapsed, frame.s3);
        targetScene = this.scene3;
        targetCam = this.cam3;
      } else {
        this.updateScene4(elapsed, frame.s4, frame.magnifierUv);
        targetScene = this.scene4;
        targetCam = this.cam4;
      }
      this.renderer.setRenderTarget(this.rtA);
      this.renderer.render(targetScene, targetCam);
      finalDiffuse = this.rtA.texture;
    }

    this.fluidPass.stepAndComposite(
      this.renderer,
      finalDiffuse,
      this.pointerUv,
      this.pointerDelta,
      dt,
      elapsed,
      vignetteStrength,
    );
    this.pointerDelta.set(0, 0);
  }

  public dispose(): void {
    this.disposed = true;
    this.fluidPass.dispose();
    this.rtA.dispose();
    this.rtB.dispose();
    this.rtComposite.dispose();
    this.mat12.dispose();
    this.mat23.dispose();
    this.mat34.dispose();
    this.transitionQuad.geometry.dispose();
    this.spriteTex.dispose();
    this.crystalTex.dispose();
    [this.scene1, this.scene2, this.scene3, this.scene4].forEach((scene) => {
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m.dispose());
        }
      });
    });
    this.renderer.dispose();
  }
}
