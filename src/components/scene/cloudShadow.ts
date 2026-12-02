import { THERMALS } from "@/lib/soar/constants";

/**
 * One vec4 per thermal: cloud centre x, z, soft radius, shadow strength.
 * Cumulus is the only writer (it owns cloud placement and drift); the
 * terrain material reads it in its fragment shader to darken the ground
 * beneath each puff. Initialised safe: radius 1, strength 0, so no cloud
 * darkens anything before the first write and no smoothstep divides by
 * zero.
 */
export const CLOUD_SHADOW_COUNT = THERMALS.count;

export const cloudShadowUniform = {
  value: new Float32Array(CLOUD_SHADOW_COUNT * 4).map((_, i) => (i % 4 === 2 ? 1 : 0)),
};
