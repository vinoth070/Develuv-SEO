import * as THREE from 'three';

const FULLSCREEN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export class FluidCursorPass {
  private simWidth: number;
  private simHeight: number;
  private quadScene: THREE.Scene;
  private quadCam: THREE.OrthographicCamera;
  private quadMesh: THREE.Mesh;

  private velA: THREE.WebGLRenderTarget;
  private velB: THREE.WebGLRenderTarget;
  private divergenceRT: THREE.WebGLRenderTarget;
  private pressureA: THREE.WebGLRenderTarget;
  private pressureB: THREE.WebGLRenderTarget;

  private splatMat: THREE.ShaderMaterial;
  private advectMat: THREE.ShaderMaterial;
  private divMat: THREE.ShaderMaterial;
  private jacobiMat: THREE.ShaderMaterial;
  private gradMat: THREE.ShaderMaterial;
  public compositeMat: THREE.ShaderMaterial;

  constructor(width: number, height: number) {
    const short = 256;
    const aspect = width / Math.max(1, height);
    if (aspect >= 1) {
      this.simHeight = short;
      this.simWidth = Math.max(short, Math.round(short * aspect));
    } else {
      this.simWidth = short;
      this.simHeight = Math.max(short, Math.round(short / Math.max(0.25, aspect)));
    }

    const rtOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };

    this.velA = new THREE.WebGLRenderTarget(this.simWidth, this.simHeight, rtOpts);
    this.velB = new THREE.WebGLRenderTarget(this.simWidth, this.simHeight, rtOpts);
    this.divergenceRT = new THREE.WebGLRenderTarget(this.simWidth, this.simHeight, rtOpts);
    this.pressureA = new THREE.WebGLRenderTarget(this.simWidth, this.simHeight, rtOpts);
    this.pressureB = new THREE.WebGLRenderTarget(this.simWidth, this.simHeight, rtOpts);

    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geo = new THREE.PlaneGeometry(2, 2);

    this.splatMat = new THREE.ShaderMaterial({
      uniforms: {
        uTarget: { value: null },
        uPoint: { value: new THREE.Vector2(0.5, 0.5) },
        uForce: { value: new THREE.Vector2(0, 0) },
        uRadius: { value: 0.049 },
        uAspect: { value: aspect },
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTarget;
        uniform vec2 uPoint;
        uniform vec2 uForce;
        uniform float uRadius;
        uniform float uAspect;
        varying vec2 vUv;
        void main() {
          vec4 base = texture2D(uTarget, vUv);
          vec2 p = (vUv - uPoint) * vec2(uAspect, 1.0);
          float splat = exp(-dot(p, p) / max(0.00001, uRadius * uRadius));
          gl_FragColor = vec4(base.xy + uForce * splat, 0.0, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.advectMat = new THREE.ShaderMaterial({
      uniforms: {
        uVelocity: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / this.simWidth, 1 / this.simHeight) },
        uDt: { value: 0.016 },
        uDecay: { value: 0.991 },
        uDissipation: { value: 0.969 },
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: /* glsl */ `
        uniform sampler2D uVelocity;
        uniform vec2 uTexelSize;
        uniform float uDt;
        uniform float uDecay;
        uniform float uDissipation;
        varying vec2 vUv;
        void main() {
          vec2 vel = texture2D(uVelocity, vUv).xy;
          vec2 coord = clamp(vUv - vel * uDt * uTexelSize * 32.0, 0.0, 1.0);
          vec2 adv = texture2D(uVelocity, coord).xy * uDecay * uDissipation;
          gl_FragColor = vec4(adv, 0.0, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.divMat = new THREE.ShaderMaterial({
      uniforms: {
        uVelocity: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / this.simWidth, 1 / this.simHeight) },
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: /* glsl */ `
        uniform sampler2D uVelocity;
        uniform vec2 uTexelSize;
        varying vec2 vUv;
        void main() {
          float L = texture2D(uVelocity, vUv - vec2(uTexelSize.x, 0.0)).x;
          float R = texture2D(uVelocity, vUv + vec2(uTexelSize.x, 0.0)).x;
          float B = texture2D(uVelocity, vUv - vec2(0.0, uTexelSize.y)).y;
          float T = texture2D(uVelocity, vUv + vec2(0.0, uTexelSize.y)).y;
          float div = 0.5 * (R - L + T - B);
          gl_FragColor = vec4(div, 0.0, 0.0, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.jacobiMat = new THREE.ShaderMaterial({
      uniforms: {
        uPressure: { value: null },
        uDivergence: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / this.simWidth, 1 / this.simHeight) },
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: /* glsl */ `
        uniform sampler2D uPressure;
        uniform sampler2D uDivergence;
        uniform vec2 uTexelSize;
        varying vec2 vUv;
        void main() {
          float L = texture2D(uPressure, vUv - vec2(uTexelSize.x, 0.0)).x;
          float R = texture2D(uPressure, vUv + vec2(uTexelSize.x, 0.0)).x;
          float B = texture2D(uPressure, vUv - vec2(0.0, uTexelSize.y)).x;
          float T = texture2D(uPressure, vUv + vec2(0.0, uTexelSize.y)).x;
          float div = texture2D(uDivergence, vUv).x;
          gl_FragColor = vec4((L + R + B + T - div) * 0.25, 0.0, 0.0, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.gradMat = new THREE.ShaderMaterial({
      uniforms: {
        uPressure: { value: null },
        uVelocity: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / this.simWidth, 1 / this.simHeight) },
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: /* glsl */ `
        uniform sampler2D uPressure;
        uniform sampler2D uVelocity;
        uniform vec2 uTexelSize;
        varying vec2 vUv;
        void main() {
          float L = texture2D(uPressure, vUv - vec2(uTexelSize.x, 0.0)).x;
          float R = texture2D(uPressure, vUv + vec2(uTexelSize.x, 0.0)).x;
          float B = texture2D(uPressure, vUv - vec2(0.0, uTexelSize.y)).x;
          float T = texture2D(uPressure, vUv + vec2(0.0, uTexelSize.y)).x;
          vec2 vel = texture2D(uVelocity, vUv).xy - 0.5 * vec2(R - L, T - B);
          gl_FragColor = vec4(vel, 0.0, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        uDiffuse: { value: null },
        uVelocity: { value: this.velA.texture },
        uVignette: { value: 0.1 },
        uTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(width, height) },
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDiffuse;
        uniform sampler2D uVelocity;
        uniform float uVignette;
        uniform float uTime;
        uniform vec2 uResolution;
        varying vec2 vUv;

        float grainHash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        void main() {
          vec2 vel = texture2D(uVelocity, vUv).xy;
          vec2 dispUv = clamp(vUv + vel * 0.032, 0.0, 1.0);

          // 5-tap chromatic aberration (0.002)
          vec2 caOffset = (dispUv - 0.5) * 0.002;
          float r = texture2D(uDiffuse, clamp(dispUv + caOffset * 1.4, 0.0, 1.0)).r;
          float g1 = texture2D(uDiffuse, dispUv).g;
          float g2 = texture2D(uDiffuse, clamp(dispUv + caOffset * 0.5, 0.0, 1.0)).g;
          float b = texture2D(uDiffuse, clamp(dispUv - caOffset * 1.4, 0.0, 1.0)).b;
          vec3 col = vec3(r, mix(g1, g2, 0.5), b);

          // Subtle fluid highlight
          float speed = clamp(length(vel) * 0.14, 0.0, 0.12);
          col += vec3(0.84, 0.85, 0.88) * speed;

          // Gamma correction (1 / 2.2)
          col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));

          // Neutral charcoal vignette toward #0e0d0f
          float d = length((vUv - 0.5) * vec2(uResolution.x / max(1.0, uResolution.y), 1.0));
          float vig = smoothstep(0.32, 0.98, d) * uVignette;
          col = mix(col, vec3(0.055, 0.051, 0.059), clamp(vig, 0.0, 0.85));

          // Soft-light film grain (amount = 0.152)
          float n = grainHash(gl_FragCoord.xy + fract(uTime * 17.3) * 193.0) - 0.5;
          vec3 softLight = col + (2.0 * col - 1.0) * (n * 0.152);
          col = clamp(mix(col, softLight, 0.85), 0.0, 1.0);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.quadMesh = new THREE.Mesh(geo, this.compositeMat);
    this.quadScene.add(this.quadMesh);
  }

  public resize(width: number, height: number): void {
    this.compositeMat.uniforms['uResolution'].value.set(width, height);
    this.splatMat.uniforms['uAspect'].value = width / Math.max(1, height);
  }

  private renderPass(
    renderer: THREE.WebGLRenderer,
    material: THREE.ShaderMaterial,
    target: THREE.WebGLRenderTarget | null,
  ): void {
    this.quadMesh.material = material;
    renderer.setRenderTarget(target);
    renderer.render(this.quadScene, this.quadCam);
  }

  public stepAndComposite(
    renderer: THREE.WebGLRenderer,
    diffuseTexture: THREE.Texture,
    pointerUv: THREE.Vector2,
    pointerDelta: THREE.Vector2,
    dt: number,
    time: number,
    vignetteStrength: number,
  ): void {
    // 1. Splat pointer velocity if moving
    if (pointerDelta.lengthSq() > 1e-8) {
      this.splatMat.uniforms['uTarget'].value = this.velA.texture;
      this.splatMat.uniforms['uPoint'].value.copy(pointerUv);
      this.splatMat.uniforms['uForce'].value.set(pointerDelta.x * 500, pointerDelta.y * 500);
      this.renderPass(renderer, this.splatMat, this.velB);
      [this.velA, this.velB] = [this.velB, this.velA];
    }

    // 2. Advect velocity
    this.advectMat.uniforms['uVelocity'].value = this.velA.texture;
    this.advectMat.uniforms['uDt'].value = Math.min(0.033, Math.max(0.004, dt));
    this.renderPass(renderer, this.advectMat, this.velB);
    [this.velA, this.velB] = [this.velB, this.velA];

    // 3. Divergence
    this.divMat.uniforms['uVelocity'].value = this.velA.texture;
    this.renderPass(renderer, this.divMat, this.divergenceRT);

    // 4. Jacobi pressure x12
    for (let i = 0; i < 12; i++) {
      this.jacobiMat.uniforms['uPressure'].value = this.pressureA.texture;
      this.jacobiMat.uniforms['uDivergence'].value = this.divergenceRT.texture;
      this.renderPass(renderer, this.jacobiMat, this.pressureB);
      [this.pressureA, this.pressureB] = [this.pressureB, this.pressureA];
    }

    // 5. Gradient subtract
    this.gradMat.uniforms['uPressure'].value = this.pressureA.texture;
    this.gradMat.uniforms['uVelocity'].value = this.velA.texture;
    this.renderPass(renderer, this.gradMat, this.velB);
    [this.velA, this.velB] = [this.velB, this.velA];

    // 6. Final screen composite (uDiffuse -> null screen buffer)
    this.compositeMat.uniforms['uDiffuse'].value = diffuseTexture;
    this.compositeMat.uniforms['uVelocity'].value = this.velA.texture;
    this.compositeMat.uniforms['uTime'].value = time;
    this.compositeMat.uniforms['uVignette'].value = vignetteStrength;
    this.renderPass(renderer, this.compositeMat, null);
  }

  public dispose(): void {
    this.velA.dispose();
    this.velB.dispose();
    this.divergenceRT.dispose();
    this.pressureA.dispose();
    this.pressureB.dispose();
    this.splatMat.dispose();
    this.advectMat.dispose();
    this.divMat.dispose();
    this.jacobiMat.dispose();
    this.gradMat.dispose();
    this.compositeMat.dispose();
    this.quadMesh.geometry.dispose();
  }
}
