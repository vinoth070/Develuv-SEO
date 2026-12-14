import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export interface LoadedReferenceAssets {
  moonTexture: THREE.Texture;
  cloudTexture: THREE.Texture;
  gradientTexture: THREE.Texture;
  iceTexture: THREE.Texture;
  snowBunting: THREE.BufferGeometry;
  goose: THREE.BufferGeometry;
  gooseVortex: THREE.BufferGeometry;
  owl: THREE.BufferGeometry;
}

const TEXTURE_URLS = {
  moon: 'https://assets.higgs.studio/71e5078f-6bc7-46c6-b1ed-63cb616e1189.webp',
  cloud: 'https://assets.higgs.studio/33a884d8-3031-41e4-9ee7-e18bd890c146.webp',
  gradient: 'https://assets.higgs.studio/5a5ef03d-f33c-4f92-9bd6-61c00018a067.webp',
  ice: 'https://assets.higgs.studio/bf23df97-e841-4090-a7d5-a55200201f66.webp',
} as const;

const MODEL_BASE = 'https://cdn.jsdelivr.net/gh/MahumSamar/sky-creatures-models@v1/';
const MODEL_URLS = {
  snowBunting: `${MODEL_BASE}SnowBunting.glb`,
  goose: `${MODEL_BASE}GooseLowPoly.glb`,
  gooseVortex: `${MODEL_BASE}GooseVortex.glb`,
  owl: `${MODEL_BASE}Owl.glb`,
} as const;

function makeProceduralCanvasTexture(
  kind: 'moon' | 'cloud' | 'gradient' | 'ice',
  repeat = false,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  if (kind === 'moon') {
    const grad = ctx.createRadialGradient(210, 210, 30, 256, 256, 256);
    grad.addColorStop(0, '#eeeff2');
    grad.addColorStop(0.55, '#b8bac4');
    grad.addColorStop(1, '#5d585b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 90; i++) {
      const x = ((i * 73) % 480) + 16;
      const y = ((i * 137) % 480) + 16;
      const r = 4 + ((i * 19) % 28);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(31,29,31,0.12)' : 'rgba(238,239,242,0.08)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'cloud') {
    ctx.fillStyle = '#1f1d1f';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 65; i++) {
      const x = (i * 97) % 512;
      const y = (i * 61) % 512;
      const rad = 48 + ((i * 23) % 90);
      const g = ctx.createRadialGradient(x, y, 4, x, y, rad);
      g.addColorStop(0, 'rgba(211,213,219,0.16)');
      g.addColorStop(1, 'rgba(31,29,31,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 512);
    }
  } else if (kind === 'gradient') {
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#1f1d1f');
    g.addColorStop(0.5, '#5d585b');
    g.addColorStop(1, '#d3d5db');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  } else {
    ctx.fillStyle = '#2d2b2e';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(238,239,242,0.22)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 55; i++) {
      ctx.beginPath();
      const sx = (i * 89) % 512;
      const sy = (i * 43) % 512;
      ctx.moveTo(sx, sy);
      ctx.lineTo((sx + 90 + (i % 70)) % 512, (sy + 50 + (i % 80)) % 512);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = THREE.MirroredRepeatWrapping;
    tex.wrapT = THREE.MirroredRepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function makeProceduralBirdGeometry(wingSpanScale = 1): THREE.BufferGeometry {
  // Sculpted stylized soaring bird silhouette oriented with nose -X, up +Y, wings +/-Z
  const positions = new Float32Array([
    // Body central diamond
    -0.36, 0.02, 0.0, 0.16, 0.06, -0.05, 0.16, 0.06, 0.05,
    -0.36, 0.02, 0.0, 0.16, -0.04, 0.04, 0.16, -0.04, -0.04,
    // Left wing (positive Z)
    -0.14, 0.03, 0.02, 0.05, 0.04, 0.25, -0.06, 0.01, 0.5 * wingSpanScale,
    -0.14, 0.03, 0.02, -0.06, 0.01, 0.5 * wingSpanScale, 0.14, 0.02, 0.03,
    // Right wing (negative Z)
    -0.14, 0.03, -0.02, -0.06, 0.01, -0.5 * wingSpanScale, 0.05, 0.04, -0.25,
    -0.14, 0.03, -0.02, 0.14, 0.02, -0.03, -0.06, 0.01, -0.5 * wingSpanScale,
    // Tail fan
    0.14, 0.03, 0.0, 0.34, 0.04, 0.11, 0.34, 0.04, -0.11,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function dequantizeAndMerge(root: THREE.Object3D, isOwl: boolean): THREE.BufferGeometry {
  root.updateMatrixWorld(true);
  const posList: number[] = [];

  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const raw = mesh.geometry;
    const nonIndexed = raw.index ? raw.toNonIndexed() : raw;
    const posAttr = nonIndexed.getAttribute('position');
    if (!posAttr) return;

    const v = new THREE.Vector3();
    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
      posList.push(v.x, v.y, v.z);
    }
  });

  if (posList.length === 0) {
    return makeProceduralBirdGeometry(1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(posList), 3));

  if (isOwl) {
    geo.rotateX(Math.PI / 2);
    geo.rotateY(Math.PI / 2);
  }

  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);
  geo.translate(-center.x, -center.y, -center.z);

  const zSpan = Math.max(0.0001, size.z);
  const inv = 1 / zSpan;
  geo.scale(inv, inv, inv);
  geo.computeVertexNormals();
  return geo;
}

function loadTextureWithTimeout(
  loader: THREE.TextureLoader,
  url: string,
  kind: 'moon' | 'cloud' | 'gradient' | 'ice',
  repeat: boolean,
  onStep: () => void,
): Promise<THREE.Texture> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      onStep();
      resolve(makeProceduralCanvasTexture(kind, repeat));
    }, 6500);

    loader.load(
      url,
      (tex) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        if (repeat) {
          tex.wrapS = THREE.MirroredRepeatWrapping;
          tex.wrapT = THREE.MirroredRepeatWrapping;
        }
        onStep();
        resolve(tex);
      },
      undefined,
      () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        onStep();
        resolve(makeProceduralCanvasTexture(kind, repeat));
      },
    );
  });
}

function loadGlbWithTimeout(
  loader: GLTFLoader,
  url: string,
  isOwl: boolean,
  onStep: () => void,
): Promise<THREE.BufferGeometry> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      onStep();
      resolve(makeProceduralBirdGeometry(isOwl ? 1.15 : 1));
    }, 6500);

    loader.load(
      url,
      (gltf) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        onStep();
        resolve(dequantizeAndMerge(gltf.scene, isOwl));
      },
      undefined,
      () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        onStep();
        resolve(makeProceduralBirdGeometry(isOwl ? 1.15 : 1));
      },
    );
  });
}

export async function loadReferenceAssets(
  onProgress: (percent: number) => void,
): Promise<LoadedReferenceAssets> {
  const total = 8;
  let completed = 0;
  const tick = () => {
    completed += 1;
    onProgress(Math.min(100, Math.round((completed / total) * 100)));
  };

  const texLoader = new THREE.TextureLoader();
  texLoader.setCrossOrigin('anonymous');

  const gltfLoader = new GLTFLoader();
  gltfLoader.setCrossOrigin('anonymous');
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);

  const [
    moonTexture,
    cloudTexture,
    gradientTexture,
    iceTexture,
    snowBunting,
    goose,
    gooseVortex,
    owl,
  ] = await Promise.all([
    loadTextureWithTimeout(texLoader, TEXTURE_URLS.moon, 'moon', false, tick),
    loadTextureWithTimeout(texLoader, TEXTURE_URLS.cloud, 'cloud', true, tick),
    loadTextureWithTimeout(texLoader, TEXTURE_URLS.gradient, 'gradient', false, tick),
    loadTextureWithTimeout(texLoader, TEXTURE_URLS.ice, 'ice', true, tick),
    loadGlbWithTimeout(gltfLoader, MODEL_URLS.snowBunting, false, tick),
    loadGlbWithTimeout(gltfLoader, MODEL_URLS.goose, false, tick),
    loadGlbWithTimeout(gltfLoader, MODEL_URLS.gooseVortex, false, tick),
    loadGlbWithTimeout(gltfLoader, MODEL_URLS.owl, true, tick),
  ]);

  return {
    moonTexture,
    cloudTexture,
    gradientTexture,
    iceTexture,
    snowBunting,
    goose,
    gooseVortex,
    owl,
  };
}
