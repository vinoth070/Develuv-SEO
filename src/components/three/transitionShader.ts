import * as THREE from 'three';

const FULLSCREEN_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export function createScene1To2TransitionMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tSceneA: { value: null },
      tSceneB: { value: null },
      uProgress: { value: 0 },
      uResolution: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader: FULLSCREEN_VERTEX_SHADER,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSceneA;
      uniform sampler2D tSceneB;
      uniform float uProgress;
      uniform vec2 uResolution;
      varying vec2 vUv;

      void main() {
        float aspect = uResolution.x / max(1.0, uResolution.y);
        vec2 center = vec2(0.5);
        vec2 delta = (vUv - center) * vec2(aspect, 1.0);
        float dist = length(delta);

        float p = clamp(uProgress, 0.0, 1.0);
        float zoom = mix(1.0, 0.86, sin(p * 3.14159265) * 0.6);
        vec2 uvA = (vUv - center) * (1.0 + p * 0.16) + center;
        vec2 uvB = (vUv - center) * zoom + center;

        vec4 colA = texture2D(tSceneA, clamp(uvA, 0.0, 1.0));
        vec4 colB = texture2D(tSceneB, clamp(uvB, 0.0, 1.0));

        float lum = dot(colB.rgb, vec3(0.299, 0.587, 0.114));
        float softness = 0.08 + lum * 0.14;
        float radius = p * (0.9 * max(aspect, 1.0) + softness);
        float mask = 1.0 - smoothstep(radius - softness, radius + softness, dist);

        gl_FragColor = mix(colA, colB, mask);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
}

export function createScene2To3TransitionMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tSceneA: { value: null },
      tSceneB: { value: null },
      uProgress: { value: 0 },
      uResolution: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader: FULLSCREEN_VERTEX_SHADER,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSceneA;
      uniform sampler2D tSceneB;
      uniform float uProgress;
      uniform vec2 uResolution;
      varying vec2 vUv;

      vec2 mirrorUV(vec2 uv) {
        vec2 m = mod(uv, 2.0);
        return mix(m, 2.0 - m, step(1.0, m));
      }

      void main() {
        float p = clamp(uProgress, 0.0, 1.0);
        float tilt = 0.23 * (1.0 - p);
        float edge = 1.0 - p;
        float line = vUv.y + (vUv.x - 0.5) * tilt;
        float mask = smoothstep(edge - 0.035, edge + 0.035, line);

        vec2 uvA = mirrorUV(vUv - vec2(0.0, p * 0.08));
        vec2 uvB = mirrorUV(vUv + vec2(0.0, (1.0 - p) * 0.08));
        vec4 colA = texture2D(tSceneA, uvA);
        vec4 colB = texture2D(tSceneB, uvB);

        gl_FragColor = mix(colA, colB, mask);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
}

export function createScene3To4TransitionMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tSceneA: { value: null },
      tSceneB: { value: null },
      uProgress: { value: 0 },
      uCenter: { value: new THREE.Vector2(0.5, 0.5) },
      uRadius: { value: 0.14 },
      uResolution: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader: FULLSCREEN_VERTEX_SHADER,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSceneA;
      uniform sampler2D tSceneB;
      uniform float uProgress;
      uniform vec2 uCenter;
      uniform float uRadius;
      uniform vec2 uResolution;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        float aspect = uResolution.x / max(1.0, uResolution.y);
        float p = clamp(uProgress, 0.0, 1.0);
        vec2 delta = (vUv - uCenter) * vec2(aspect, 1.0);
        float dist = length(delta);

        float expandR = mix(uRadius, max(aspect, 1.0) * 1.18, pow(p, 1.45));
        float n = (valueNoise(vUv * 12.0 + p * 3.0) - 0.5) * 0.03 * (1.0 - p);
        float ripple = sin(dist * 36.0 - p * 14.0) * 0.008 * sin(p * 3.14159);
        float pinch = exp(-dist * 4.5) * 0.18 * (1.0 - p * 0.65);

        vec2 dir = dist > 0.0001 ? delta / dist : vec2(0.0);
        vec2 uvLens = vUv - dir * (pinch * 0.25 + ripple) / vec2(aspect, 1.0);
        vec2 uvZoomA = (vUv - uCenter) * (1.0 - p * 0.28) + uCenter;

        vec4 colA = texture2D(tSceneA, clamp(uvZoomA, 0.0, 1.0));
        vec4 colB = texture2D(tSceneB, clamp(uvLens, 0.0, 1.0));

        float softness = 0.025 + 0.03 * (1.0 - p);
        float mask = 1.0 - smoothstep(expandR - softness, expandR + softness, dist + n);
        float rim = smoothstep(softness * 1.4, 0.0, abs(dist - expandR)) * 0.22 * (1.0 - p * 0.7);

        vec4 outCol = mix(colA, colB, mask);
        outCol.rgb += vec3(0.84, 0.85, 0.88) * rim;
        gl_FragColor = outCol;
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
}
