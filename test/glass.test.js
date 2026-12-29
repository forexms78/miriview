// 유리 메뉴의 움직임 셈
import test from 'node:test';
import assert from 'node:assert/strict';
import { Drop } from '../src/ui/glass.js';

test('유리 조각의 스프링 — 1.3초 안에 끝자리에 딱 서고, 장이 듬성해도 튀지 않는다', () => {
  for (const [w, z] of [[8.5, 0.9], [14, 0.74], [15, 0.8], [27, 0.86]]) for (const dt of [0.004, 0.0167, 0.05]) {
    const d = new Drop(w, z), to = [900, 500, 190, 120];
    d.step([100, 40, 50, 22], dt);
    assert.equal(d.off, 0); // 처음에는 제자리에서 시작한다
    let far = 0, t = 0;
    for (; d.off || !t; t += dt) { d.step(to, dt); far = Math.max(far, ...d.x.map((x, i) => (x - to[i]) / (to[i] - [100, 40, 50, 22][i]))); assert.ok(t < 1.3, `${w} ${dt}`); }
    assert.deepEqual(d.x, to);
    assert.ok(far < 0.06, `넘침 ${far}`);
  }
});
