import * as THREE from 'three';

export interface BirdFlapUniforms {
  uTime: { value: number };
  uSpeed: { value: number };
  uWingPower: { value: number };
}

export function createBirdFlapMaterial(params: {
  color: THREE.ColorRepresentation;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  speed?: number;
  wingPower?: number;
  transparent?: boolean;
  opacity?: number;
}): { material: THREE.MeshLambertMaterial; uniforms: BirdFlapUniforms } {
  const uniforms: BirdFlapUniforms = {
    uTime: { value: 0 },
    uSpeed: { value: params.speed ?? 12.0 },
    uWingPower: { value: params.wingPower ?? 0.5 },
  };

  const material = new THREE.MeshLambertMaterial({
    color: params.color,
    emissive: params.emissive ?? 0x000000,
    emissiveIntensity: params.emissiveIntensity ?? 0,
    side: THREE.DoubleSide,
    transparent: params.transparent ?? false,
    opacity: params.opacity ?? 1,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms['uTime'] = uniforms.uTime;
    shader.uniforms['uSpeed'] = uniforms.uSpeed;
    shader.uniforms['uWingPower'] = uniforms.uWingPower;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aPhase;
uniform float uTime;
uniform float uSpeed;
uniform float uWingPower;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float wingDist = abs(position.z);
float flapMask = smoothstep(0.05, 0.5, wingDist);
float flap = sin(uTime * uSpeed + aPhase + wingDist * 2.0) * flapMask * uWingPower;
transformed.y += flap * wingDist;`,
      );
  };

  return { material, uniforms };
}

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _altUp = new THREE.Vector3(0, 0, 1);

/**
 * Aligns local -X axis toward `dir` and local +Y axis upward without flipping upside-down.
 */
export function orientBasisFromDirection(
  dir: THREE.Vector3,
  targetQuat: THREE.Quaternion,
  bankAngle = 0,
): THREE.Quaternion {
  _fwd.copy(dir).normalize();
  const negX = _fwd.clone().negate();
  const refUp = Math.abs(_fwd.y) > 0.96 ? _altUp : _worldUp;
  _right.crossVectors(refUp, negX).normalize();
  _up.crossVectors(negX, _right).normalize();
  // Basis columns: X = -dir, Y = up, Z = right
  _mat4.makeBasis(negX, _up, _right);
  targetQuat.setFromRotationMatrix(_mat4);
  if (bankAngle !== 0) {
    const bank = new THREE.Quaternion().setFromAxisAngle(negX, bankAngle);
    targetQuat.premultiply(bank);
  }
  return targetQuat;
}
