// Minimal dependency-free vector and quaternion maths. Keeping this module free
// of three.js lets the whole flight model run under Vitest without a WebGL
// context, which is exactly what BRIEF.md section 10 asks for.

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export function v3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

export function vAdd(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function vSub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function vScale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function vDot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function vCross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function vLength(a: Vec3): number {
  return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
}

export function vNormalize(a: Vec3, fallback: Vec3 = v3(0, 0, -1)): Vec3 {
  const len = vLength(a);
  if (len < 1e-9) return { x: fallback.x, y: fallback.y, z: fallback.z };
  return vScale(a, 1 / len);
}

export function vLerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-9), 0, 1);
  return t * t * (3 - 2 * t);
}

export function qIdentity(): Quat {
  return { x: 0, y: 0, z: 0, w: 1 };
}

export function qFromAxisAngle(axis: Vec3, angle: number): Quat {
  const half = angle * 0.5;
  const s = Math.sin(half);
  const n = vNormalize(axis, v3(1, 0, 0));
  return { x: n.x * s, y: n.y * s, z: n.z * s, w: Math.cos(half) };
}

export function qMul(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function qNormalize(q: Quat): Quat {
  const len = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
  if (len < 1e-9) return qIdentity();
  return { x: q.x / len, y: q.y / len, z: q.z / len, w: q.w / len };
}

/** Rotates v by q (q * v * q^-1). */
export function qRotate(q: Quat, v: Vec3): Vec3 {
  const { x, y, z, w } = q;
  // Optimised: t = 2 * cross(q.xyz, v); v' = v + w * t + cross(q.xyz, t)
  const tx = 2 * (y * v.z - z * v.y);
  const ty = 2 * (z * v.x - x * v.z);
  const tz = 2 * (x * v.y - y * v.x);
  return {
    x: v.x + w * tx + (y * tz - z * ty),
    y: v.y + w * ty + (z * tx - x * tz),
    z: v.z + w * tz + (x * ty - y * tx),
  };
}

/** Rotates v by the conjugate of q (body frame -> world frame inverse). */
export function qInvRotate(q: Quat, v: Vec3): Vec3 {
  return qRotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, v);
}

/** Rodrigues rotation of v about a fixed axis by angle radians. */
export function rotateAxisAngle(v: Vec3, axis: Vec3, angle: number): Vec3 {
  if (Math.abs(angle) < 1e-12) return { x: v.x, y: v.y, z: v.z };
  return qRotate(qFromAxisAngle(axis, angle), v);
}

export interface BodyAxes {
  forward: Vec3; // local -Z
  up: Vec3; // local +Y
  right: Vec3; // local +X
}

export function qAxes(q: Quat): BodyAxes {
  return {
    forward: qRotate(q, v3(0, 0, -1)),
    up: qRotate(q, v3(0, 1, 0)),
    right: qRotate(q, v3(1, 0, 0)),
  };
}
