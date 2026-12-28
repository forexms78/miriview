// 낮의 해 — 장면 좌표(-z 가 가운데 담장, +x 가 그 오른쪽)로 옮긴 방향이 실제 해와 맞는지.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sunOf } from '../src/three/ballpark-day.js';

test('해 방향 — 잠실 4월 15일 14:00 의 고도와 방위가 천문 계산(NOAA 식 55.9도 · 221.3도)과 1도 안에서 같다', () => {
  const [x, y, z] = sunOf([37.5123, 127.072, 196]), deg = 180 / Math.PI;
  assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-9);
  assert.ok(Math.abs(Math.asin(y) * deg - 55.9) < 1);
  assert.ok(Math.abs(((Math.atan2(x, -z) * deg + 196 + 360) % 360) - 221.3) < 1);
});
