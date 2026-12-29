// 유리 메뉴의 움직임 셈
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Drop, createSkin } from '../src/ui/glass.js';

test('유리 조각의 스프링 — 1.3초 안에 끝자리에 딱 서고, 장이 듬성해도 튀지 않는다', () => {
  for (const [w, z] of [[14, 0.74], [15, 0.8], [27, 0.86]]) for (const dt of [0.004, 0.0167, 0.05]) {
    const d = new Drop(w, z), to = [900, 500, 190, 120];
    d.step([100, 40, 50, 22], dt);
    assert.equal(d.off, 0); // 처음에는 제자리에서 시작한다
    let far = 0, t = 0;
    for (; d.off || !t; t += dt) { d.step(to, dt); far = Math.max(far, ...d.x.map((x, i) => (x - to[i]) / (to[i] - [100, 40, 50, 22][i]))); assert.ok(t < 1.3, `${w} ${dt}`); }
    assert.deepEqual(d.x, to);
    assert.ok(far < 0.06, `넘침 ${far}`);
  }
});

const el = (x, y, w, h) => ({ offsetWidth: w, style: {}, children: [], className: 'screen', matches: () => false, getBoundingClientRect: () => ({ x, y, width: w, height: h, top: y, bottom: y + h }) });

test('유리 단추는 제자리에서 커지고 오므라든다 — 가운데가 화면을 가로지르지 않고, 움직임 줄이기에서는 바로 선다', (t) => {
  const panel = el(1000, 300, 384, 560), pill = el(1290, 20, 120, 44), back = el(24, 20, 130, 44);
  let on = false;
  globalThis.innerHeight = 900;
  globalThis.document = { querySelector: (s) => (s === '.panel' ? panel : s === '.screen' ? el(0, 0, 1, 1) : s === '.top > button.glass' && on ? back : null), querySelectorAll: (s) => (s === '.top-right > *' ? [pill] : []) };
  t.after(() => { delete globalThis.document; delete globalThis.innerHeight; });
  for (const calm of [false, true]) {
    const skin = createSkin(calm), at = 4, wide = () => skin.box[at + 2]; // 뒤로 단추는 판 다음 조각이다
    on = false;
    skin.step(0.016);
    assert.equal(wide(), 0);
    on = true;
    skin.step(0.016);
    assert.ok(calm ? wide() === 65 : wide() < 20, `처음 폭 ${wide()}`);
    for (const show of [true, false]) {
      on = show;
      for (let i = 0; i < 90; i++) { skin.step(0.016); if (wide()) assert.ok(Math.hypot(skin.box[at] - 89, skin.box[at + 1] - 42) < 0.5, '가운데가 옮겨 갔다'); }
      assert.equal(wide(), show ? 65 : 0);
      assert.equal(skin.moving, false);
    }
  }
});

test('자리 비교 — 둘째 상자는 판에서 갈라져 나와 판으로 돌아가 붙고, 전체 화면 단추는 제자리에서 오므라든다', (t) => {
  const panel = el(1000, 620, 384, 256), corner = el(24, 832, 44, 44), boxes = [el(24, 780, 420, 96), el(746, 780, 420, 96)];
  let open = false;
  globalThis.innerHeight = 900;
  globalThis.document = { querySelector: (s) => (s === '.panel' ? panel : s === '.screen' ? el(0, 0, 1, 1) : null), querySelectorAll: (s) => (s === '.corner button' ? [corner] : s === '.split .half-info' && open ? boxes : []) };
  t.after(() => { delete globalThis.document; delete globalThis.innerHeight; });
  const skin = createSkin(false), at = (i) => [...skin.box.slice(i * 4, i * 4 + 4)], run = () => { for (let i = 0; i < 90; i++) { skin.step(0.016); const f = at(4); if (f[2]) assert.ok(Math.hypot(f[0] - 46, f[1] - 854) < 0.5, '전체 화면 단추가 옮겨 갔다'); } assert.equal(skin.moving, false); };
  run();
  assert.deepEqual([at(4)[2], at(6)[2]], [22, 0]);
  open = true;
  skin.step(0.001);
  assert.ok(Math.abs(at(6)[0] - 1192) < 5, '판에서 나오지 않는다');
  run();
  assert.deepEqual([at(0), at(4)[2], at(6)], [[956, 828, 210, 48], 0, [234, 828, 210, 48]]);
  open = false;
  run();
  assert.deepEqual([at(0), at(4)[2], at(6)[2]], [[1192, 748, 192, 128], 22, 0]);
});

test('body 에 붙이는 상태 이름은 부품의 배치에 쓰는 이름과 겹치지 않는다 — 겹치면 알림까지 그 배치를 따른다', () => {
  const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), css = read('styles/app.css').replace(/\/\*.*?\*\//gs, '');
  const names = ['link.js', 'ui/View.jsx'].flatMap((f) => [...read(f).matchAll(/body\.classList\.toggle\('([^']+)'/g)].map((m) => m[1]));
  assert.ok(names.includes('split'));
  for (const n of names) assert.doesNotMatch(css, new RegExp(`(^|[\\s},])\\.${n}\\s*[{>,]`), n);
});
