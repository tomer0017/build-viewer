export interface Measurement { distance: number; horizontal: number; vertical: number }

/** Between two points in 3D space, in metres. Height is the y axis. */
export function measure(a: readonly number[], b: readonly number[]): Measurement {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  return { distance: Math.hypot(dx, dy, dz), horizontal: Math.hypot(dx, dz), vertical: Math.abs(dy) };
}
