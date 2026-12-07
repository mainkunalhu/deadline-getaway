interface Direction { x: number; z: number }

/** Map a direction on screen onto the ground while preserving joystick strength. */
export function screenToDrive(screenX: number, screenY: number, cameraOffset: Direction & { y: number }): Direction {
  const strength = Math.min(1, Math.hypot(screenX, screenY));
  if (strength === 0) return { x: 0, z: 0 };
  const horizontal = Math.hypot(cameraOffset.x, cameraOffset.z);
  const elevation = cameraOffset.y / Math.hypot(horizontal, cameraOffset.y);
  const downX = cameraOffset.x / horizontal;
  const downZ = cameraOffset.z / horizontal;
  const x = screenX * downZ + screenY * downX / elevation;
  const z = -screenX * downX + screenY * downZ / elevation;
  const scale = strength / Math.hypot(x, z);
  return { x: x * scale, z: z * scale };
}
