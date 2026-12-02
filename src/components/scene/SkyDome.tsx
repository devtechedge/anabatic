"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { sunColor, sunDirection } from "@/lib/soar/sun";
import { useSimStore } from "@/store";

/** Radius keeps the dome outside every terrain chunk from any viewpoint. */
const SKY_RADIUS = 9000;

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vDirection;

  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Zenith-to-horizon gradient with a warm sun disk and halo. Colours arrive
 * as linear THREE.Color uniforms, the ACES pass runs, then the output is
 * converted to sRGB, so the dome matches the tone-mapped terrain exactly.
 */
const FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vDirection;
  uniform vec3 uSunDirection;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSunColor;

  void main() {
    vec3 direction = normalize(vDirection);
    float height = direction.y;

    vec3 sky = mix(uHorizon, uZenith, smoothstep(0.0, 0.45, height));

    float alignment = dot(direction, uSunDirection);
    float halo = pow(max(alignment, 0.0), 220.0) * 0.55
      + pow(max(alignment, 0.0), 8.0) * 0.16;
    sky += uSunColor * halo;

    float disk = smoothstep(0.9993, 0.99965, alignment);
    sky = mix(sky, uSunColor * 1.7, disk);

    // Below the horizon line the dome sinks into deep amber ground haze.
    sky = mix(sky, uHorizon * 0.8, smoothstep(0.0, -0.1, height));

    gl_FragColor = vec4(sky, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Shader sky dome (BRIEF.md sections 2 and 4): follows the camera so the
 * range always sits inside it, and re-aims its sun whenever the time of
 * day changes.
 */
export default function SkyDome() {
  const meshRef = useRef<THREE.Mesh>(null);
  const camera = useThree((state) => state.camera);
  const hourRef = useRef(-1);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        uniforms: {
          uSunDirection: { value: new THREE.Vector3(0, 0.3, -1) },
          uZenith: { value: new THREE.Color("#17395e") },
          uHorizon: { value: new THREE.Color("#f2a65a") },
          uSunColor: { value: new THREE.Color("#ffc98a") },
        },
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [],
  );

  useEffect(
    () => () => {
      material.dispose();
    },
    [material],
  );

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.position.copy(camera.position);

    const hour = useSimStore.getState().hourOfDay;
    if (hour !== hourRef.current) {
      hourRef.current = hour;
      const direction = sunDirection(hour);
      const colour = sunColor(hour);
      const sunUniform = material.uniforms.uSunDirection;
      const colourUniform = material.uniforms.uSunColor;
      if (sunUniform) sunUniform.value.set(direction.x, direction.y, direction.z);
      if (colourUniform) colourUniform.value.set(colour.r, colour.g, colour.b);
    }
  });

  return (
    <mesh ref={meshRef} material={material} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[SKY_RADIUS, 32, 16]} />
    </mesh>
  );
}
