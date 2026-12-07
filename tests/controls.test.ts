import assert from 'node:assert/strict';
import test from 'node:test';
import { screenToDrive } from '../src/game/controls';

const camera = { x: 46, y: 64, z: 46 };

test('screen direction stays aligned with the isometric camera in all eight directions', () => {
  const horizontal = Math.hypot(camera.x, camera.z);
  const elevation = camera.y / Math.hypot(horizontal, camera.y);
  for (const [x, y] of [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]]) {
    const drive = screenToDrive(x, y, camera);
    const projectedX = (drive.x * camera.z - drive.z * camera.x) / horizontal;
    const projectedY = (drive.x * camera.x + drive.z * camera.z) / horizontal * elevation;
    const length = Math.hypot(projectedX, projectedY);
    assert.ok(Math.abs(projectedX / length - x / Math.hypot(x, y)) < 1e-10);
    assert.ok(Math.abs(projectedY / length - y / Math.hypot(x, y)) < 1e-10);
    assert.ok(Math.abs(Math.hypot(drive.x, drive.z) - 1) < 1e-10);
  }
});

test('camera mapping preserves joystick strength and released input', () => {
  assert.deepEqual(screenToDrive(0, 0, camera), { x: 0, z: 0 });
  const drive = screenToDrive(0.3, -0.4, camera);
  assert.ok(Math.abs(Math.hypot(drive.x, drive.z) - 0.5) < 1e-10);
});
