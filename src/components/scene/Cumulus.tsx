"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { THERMALS } from "@/lib/soar/constants";
import { hash2 } from "@/lib/soar/noise";
import { clamp } from "@/lib/soar/quat";
import { sunColor } from "@/lib/soar/sun";
import { thermalDrift, thermalTimeScale, type Thermal } from "@/lib/soar/thermals";
import { useSimStore } from "@/store";
import { cloudShadowUniform } from "./cloudShadow";

/**
 * Three stacked cumulus decks (BRIEF.md section 4). Each deck holds one
 * puff per thermal, so the clouds literally mark the lift columns: drift
 * them with the same 0.4x wind vector the columns use and they stay
 * overhead all run.
 */
interface CloudLayer {
  widthM: number;
  heightM: number;
  altitudeM: number;
  opacity: number;
}

const LAYERS: readonly CloudLayer[] = [
  { widthM: 560, heightM: 300, altitudeM: 2520, opacity: 0.5 },
  { widthM: 380, heightM: 210, altitudeM: 2590, opacity: 0.62 },
  { widthM: 250, heightM: 140, altitudeM: 2650, opacity: 0.72 },
];

const VERTEX_SHADER = /* glsl */ `
  #include <fog_pars_vertex>
  attribute vec2 aCorner;
  attribute vec2 aSize;
  attribute float aSeed;
  attribute float aOpacity;
  uniform vec3 uDrift;
  uniform vec3 uSunDirection;
  varying vec2 vUv;
  varying float vSeed;
  varying float vOpacity;
  varying vec2 vSunUv;

  void main() {
    vec3 center = position + uDrift;
    // Billboard: expand the quad along the camera's right and up axes.
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 world = center + right * aCorner.x * aSize.x + up * aCorner.y * aSize.y;

    vUv = aCorner + 0.5;
    vSeed = aSeed;
    vOpacity = aOpacity;
    vSunUv = vec2(dot(uSunDirection, right), dot(uSunDirection, up));

    vec4 mvPosition = viewMatrix * vec4(world, 1.0);
    #ifdef USE_FOG
      vFogDepth = -mvPosition.z;
    #endif
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  #include <fog_pars_fragment>
  varying vec2 vUv;
  varying float vSeed;
  varying float vOpacity;
  varying vec2 vSunUv;
  uniform vec3 uLit;
  uniform vec3 uShade;
  uniform float uOpacity;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    return 0.55 * valueNoise(p) + 0.3 * valueNoise(p * 2.1) + 0.15 * valueNoise(p * 4.3);
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float radius = length(p);

    // Lumpy silhouette: a radial falloff broken up by seeded value noise.
    float lump = fbm(vUv * 3.0 + vSeed * 17.0);
    float edge = 0.62 + 0.38 * lump;
    float alpha = smoothstep(edge, edge - 0.5, radius);
    if (alpha <= 0.003) discard;

    // Cumulus have flatter bases: fade the bottom edge harder.
    alpha *= 0.4 + 0.6 * smoothstep(-1.0, -0.4, p.y);

    vec2 sunUv = length(vSunUv) > 0.01 ? normalize(vSunUv) : vec2(0.0, 1.0);
    float sunward = clamp(0.5 + 0.45 * dot(p, sunUv), 0.0, 1.0);
    vec3 colour = mix(uShade, uLit, sunward);
    colour += vec3(0.05) * smoothstep(-0.2, 1.0, p.y);

    gl_FragColor = vec4(colour, alpha * vOpacity * uOpacity);
    #include <fog_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function buildLayerGeometry(
  thermals: Thermal[],
  seed: number,
  layer: CloudLayer,
): THREE.BufferGeometry {
  const count = thermals.length;
  const positions = new Float32Array(count * 4 * 3);
  const corners = new Float32Array(count * 4 * 2);
  const sizes = new Float32Array(count * 4 * 2);
  const seeds = new Float32Array(count * 4);
  const opacities = new Float32Array(count * 4);
  const indices = new Uint32Array(count * 6);

  const cornerPattern = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [-0.5, 0.5],
    [0.5, 0.5],
  ];

  for (let i = 0; i < count; i += 1) {
    const thermal = thermals[i];
    const jitterX = (hash2(i, 55, seed + 19) - 0.5) * 90;
    const jitterZ = (hash2(i, 66, seed + 23) - 0.5) * 90;
    const jitterY = (hash2(i, 77, seed + 29) - 0.5) * 50;
    const spread = 0.75 + hash2(i, 88, seed + 31) * 0.5;
    const width = layer.widthM * spread;
    const height = layer.heightM * spread;
    const puffSeed = hash2(i, 99, seed + 37);

    for (let corner = 0; corner < 4; corner += 1) {
      const vertex = i * 4 + corner;
      positions[vertex * 3] = thermal.x + jitterX;
      positions[vertex * 3 + 1] = layer.altitudeM + jitterY;
      positions[vertex * 3 + 2] = thermal.z + jitterZ;
      corners[vertex * 2] = cornerPattern[corner][0];
      corners[vertex * 2 + 1] = cornerPattern[corner][1];
      sizes[vertex * 2] = width;
      sizes[vertex * 2 + 1] = height;
      seeds[vertex] = puffSeed;
      opacities[vertex] = layer.opacity;
    }

    const base = i * 4;
    indices[i * 6] = base;
    indices[i * 6 + 1] = base + 1;
    indices[i * 6 + 2] = base + 2;
    indices[i * 6 + 3] = base + 2;
    indices[i * 6 + 4] = base + 1;
    indices[i * 6 + 5] = base + 3;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aCorner", new THREE.BufferAttribute(corners, 2));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 2));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute("aOpacity", new THREE.BufferAttribute(opacities, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return geometry;
}

/**
 * The cumulus deck: three render-ordered billboard layers over the seeded
 * thermals, drifting with them, plus the per-frame cloud-shadow write the
 * terrain shader consumes. Opacity and light follow the time of day, so
 * the time slider moves clouds with the sun and thermals.
 */
export default function Cumulus() {
  const thermals = useSimStore((state) => state.thermals);
  const seed = useSimStore((state) => state.seed);
  const hourRef = useRef(-1);

  const material = useMemo(() => {
    const merged = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uDrift: { value: new THREE.Vector3() },
        uSunDirection: { value: new THREE.Vector3(0, 0.3, -1) },
        uLit: { value: new THREE.Color(1, 0.93, 0.82) },
        uShade: { value: new THREE.Color(0.5, 0.53, 0.66) },
        uOpacity: { value: 0.8 },
      },
    ]);
    return new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: merged,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
  }, []);

  const geometries = useMemo(
    () => LAYERS.map((layer) => buildLayerGeometry(thermals, seed, layer)),
    [thermals, seed],
  );

  useEffect(
    () => () => {
      material.dispose();
      for (const geometry of geometries) geometry.dispose();
    },
    [material, geometries],
  );

  useFrame(() => {
    const { windSurfaceMs, hourOfDay, simTimeS } = useSimStore.getState();
    const drift = thermalDrift(windSurfaceMs, simTimeS);
    const uniforms = material.uniforms;
    const driftUniform = uniforms.uDrift;
    if (driftUniform) driftUniform.value.set(drift.x, 0, drift.z);

    const scale = thermalTimeScale(hourOfDay);
    const opacityScale = 0.55 + 0.45 * scale;

    if (hourRef.current !== hourOfDay) {
      hourRef.current = hourOfDay;
      const key = sunColor(hourOfDay);
      const litUniform = uniforms.uLit;
      const shadeUniform = uniforms.uShade;
      const opacityUniform = uniforms.uOpacity;
      if (litUniform) {
        // Warm cream under the low key, near-white once the sun climbs.
        litUniform.value.setRGB(
          key.r * 0.72 + 0.28,
          key.g * 0.72 + 0.26,
          key.b * 0.72 + 0.24,
          THREE.SRGBColorSpace,
        );
      }
      if (shadeUniform) shadeUniform.value.setRGB(0.5, 0.53, 0.66, THREE.SRGBColorSpace);
      if (opacityUniform) opacityUniform.value = opacityScale;
    }

    // Cloud shadows ride the same drift so shade stays under each puff.
    const shadows = cloudShadowUniform.value;
    for (let i = 0; i < thermals.length && i * 4 + 3 < shadows.length; i += 1) {
      const thermal = thermals[i];
      shadows[i * 4] = thermal.x + drift.x;
      shadows[i * 4 + 1] = thermal.z + drift.z;
      shadows[i * 4 + 2] = Math.max(thermal.radiusM * 1.6, 90);
      shadows[i * 4 + 3] =
        clamp(thermal.strengthMs / THERMALS.maxStrengthMs, 0, 1) * opacityScale;
    }
  });

  return (
    <>
      {geometries.map((geometry, index) => (
        <mesh
          key={index}
          geometry={geometry}
          material={material}
          renderOrder={index + 1}
          frustumCulled={false}
        />
      ))}
    </>
  );
}
