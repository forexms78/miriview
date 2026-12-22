// 좌석 시야의 색 · 빛(좌석 몫 uSeatV · cur.seat)이 전체 보기 · 구역 보기를 건드리지 않는지 — 몫이 0 일 때 좌석 시야 색을 넣기 전의 식과 값이 같아야 한다.
// 몫으로 섞지 않고 바꾼 것(재질 값 · 지운 빛)은 여기서 가리지 못한다. 그것은 같은 자리 화면을 견준다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildVenueModel } from '../src/model/index.js';
import { BALLPARKS } from '../src/data/ballparks.js';

const any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : any), apply: () => any, construct: () => any, set: () => true });
const pixels = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
globalThis.DOMMatrix = any;
globalThis.window = { devicePixelRatio: 1 };
globalThis.document = {
  createElement: () => {
    const c = { width: 1, height: 1, style: {} };
    const x = new Proxy({}, { get: (_, k) => (k === 'canvas' ? c : k === 'getImageData' ? (x0, y0, w, h) => pixels(w, h) : k === 'createImageData' ? pixels : any), set: () => true });
    c.getContext = () => x;
    return c;
  },
};
const kitFile = readFileSync(new URL('../public/kit/kit.bin', import.meta.url));
globalThis.fetch = async () => new Response(kitFile); // 장면이 읽는 것은 모형 묶음뿐이다
const { buildScene } = await import('../src/three/ballpark-scene.js');

// 셰이더 식을 색 한 칸(i)씩 숫자로 셈한다
const smoothstep = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const run = (expr, i, vars) => {
  const scope = {
    vec3: (...a) => a[a.length > 1 ? i : 0], mix: (a, b, t) => (t === 0 ? a : a * (1 - t) + b * t), clamp: (x, a, b) => Math.min(Math.max(x, a), b), step: (e, x) => (x < e ? 0 : 1),
    max: Math.max, min: Math.min, sqrt: Math.sqrt, length: Math.abs, distance: (a, b) => Math.abs(a - b), dot: (a, b) => a * b, smoothstep, mat3: (a) => a, normalize: (a) => a, inverseTransformDirection: () => ({ y: 0.9 }),
    position: { y: 0.4 }, aLit: { x: 0.3 }, color: { r: 0.5 }, ...vars, uSeatV: 0,
  };
  return new Function('s', `with (s) return (${expr});`)(new Proxy(scope, { has: (_, k) => k !== 's', get: (o, k) => (k in o ? o[k] : k === Symbol.unscopables ? undefined : 0.37) }));
};
// 좌석 몫이 든 문장마다: 왼쪽 이름 · 알아보는 말 · 좌석 시야 색을 넣기 전의 값
const BEFORE = [
  ['vRow', '', (i) => [0.4, 0, 1][i], { uFocus: 0 }],
  ['shirt', '', () => 0.21, { shirt: 0.21 }],
  ['c', 'mix(c', () => 0.21, { c: 0.21 }],
  ['c', 'bank', (i) => (0.21 + [0.13, 0.36, 1.08][i] * 0.6) * 0.8, { c: 0.21, bank: 0.6, uSky: 0.8 }],
  ['diffuseColor.rgb', 'mix(g0', () => 0.21, { g0: 0.21 }],
  ['diffuseColor.rgb', 'mix(c0', () => 0.21, { c0: 0.21 }],
  ['openK', '', () => 1, {}],
  ['metalnessFactor *', '', () => 1, {}],
  ['vThick', '', () => 1, {}],
  ['lit', 'open', () => 0.5 * 0.3 + 0.2 * (1 + 1.9 * 0.6 * (1 - 0.7 * (1 - 0.4))), { towerKey: () => 0.5, aLit: { x: 0.3, y: 0.2 }, uFocus: 0.6, open: 0.7, sold: 0.4 }],
  ['lit', '', () => 0.5 * 0.3 + 0.2 * (1 + 1.9 * 0.6), { towerKey: () => 0.5, aLit: { x: 0.3, y: 0.2 }, uFocus: 0.6 }],
  ['gloss', '', () => 0.35, { vRow: { x: 0.9 } }],
];

for (const id of ['jamsil', 'gocheok']) {
  test(`좌석 몫 0 이면 예전 값 ${id}`, async () => {
    const m = buildVenueModel(BALLPARKS.find((p) => p.id === id));
    const sc = await buildScene(m, { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });

    const seen = new Set(), done = new Set(), frags = [];
    sc.group.traverse((o) => {
      for (const mat of [o.material ?? []].flat()) {
        const lib = mat.isMeshStandardMaterial ? THREE.ShaderLib.physical : THREE.ShaderLib.basic;
        const sh = mat.isShaderMaterial ? mat : { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
        if (sh !== mat) mat.onBeforeCompile(sh);
        frags.push([o, sh.fragmentShader]);
        for (const src of [sh.vertexShader, sh.fragmentShader]) {
          for (const s of src.replace(/\/\/.*|^\s*#.*/gm, '').split(/[;{}]/)) if (/\buSeatV\b/.test(s) && !/\buniform\b/.test(s)) seen.add(s.replace(/\s+/g, ' ').trim());
        }
      }
    });
    // 모형 재질: 재질 색에 곱한 값이 지금 철골 색(탑 · 난간) 가운데 하나여야 한다
    const iron = ['#4a5670', '#4a546c'].map((c) => new THREE.Color(c).toArray());
    for (const [o, src] of frags) {
      const [s] = src.match(/mix\(vec3\([^)]*\), vec3\(1\.0\), uSeatV\)/) ?? [];
      if (!s) continue;
      seen.delete(`diffuseColor.rgb *= ${s}`);
      const rgb = o.material.color.toArray().map((v, i) => v * run(s, i, {}));
      assert.ok(iron.some((c) => c.every((v, i) => Math.abs(v - rgb[i]) < 1e-3)), `모형 재질의 전체 보기 색 ${rgb}`);
    }
    for (const s of seen) {
      const [, left, right] = s.match(/^(?:float |vec3 )?([\w.]+(?: \*)?) ?= (.*)$/) ?? [];
      const k = BEFORE.findIndex(([l, word]) => l === left && (!word || word.split('|').some((w) => right.includes(w))));
      assert.ok(k >= 0, `예전 값을 적지 않은 식: ${s}`);
      for (let i = 0; i < 3; i++) assert.ok(Math.abs(run(right, i, BEFORE[k][3]) - BEFORE[k][2](i)) < 1e-9, `${s} [${i}] = ${run(right, i, BEFORE[k][3])}`);
      done.add(k);
    }
    assert.equal(done.size, BEFORE.length, `찾지 못한 식: ${BEFORE.filter((_, k) => !done.has(k)).map((b) => b[0])}`);

    // 가림(그림자 없는 탑)은 three 셰이더의 글자를 찾아 끼운다 — three 판이 바뀌어 그 글자가 없어지면 소리 없이 빠지므로, 끼워졌는지 본다
    const shut = frags.filter(([, s]) => s.includes('float openK')), roofed = frags.filter(([, s]) => /varying vec3 vRow/.test(s));
    assert.ok(shut.length >= 2 && roofed.length >= 3, `가림을 쓰는 재질을 찾지 못했다(${shut.length} · ${roofed.length})`);
    for (const [, s] of shut) assert.equal(s.split('directLight.color *= openK;').length, 2, '줄 사이 바닥 가림이 등 반복문에 끼워지지 않았다');
    for (const [, s] of roofed) assert.equal(s.split('directLight.color *= mix(1.0, vRow.z').length, 2, '지붕 그늘이 등 반복문에 끼워지지 않았다');
    // 디딤판은 색 밝기로 고른다: 위를 보는 콘크리트 꼭짓점이 문턱 아래에 넉넉히 있고, 문턱에 걸친 색은 없다
    const [conc, src] = shut.find(([o]) => o.geometry.attributes.color), [, lo, hi] = src.match(/float openK = .*?smoothstep\(([\d.]+), ([\d.]+), cl\)/).map(Number);
    const { color, normal } = conc.geometry.attributes, up = [];
    for (let i = 0; i < normal.count; i++) if (normal.getY(i) > 0.7) up.push(0.2126 * color.getX(i) + 0.7152 * color.getY(i) + 0.0722 * color.getZ(i));
    const floor = up.filter((v) => v <= lo).length / up.length;
    assert.ok(floor > 0.2 && floor < 1, `디딤판으로 고른 바닥 몫 ${floor}`);
    assert.equal(up.filter((v) => v > lo && v < hi).length, 0, '문턱에 걸친 바닥 색이 있다');

    // 등 · 하늘빛: 앉았다가 나오면 전체 보기 · 구역 보기의 값이 예전 상수로 되돌아온다
    const lights = [];
    sc.group.traverse((o) => { if ((o.isSpotLight && o.userData.w !== undefined) || o.isHemisphereLight) lights.push(o); });
    const settle = (mode, payload) => { if (payload) sc.view(mode, payload, 1.6); sc.look(mode); for (let i = 0; i < 300; i++) sc.update(1 / 60, i / 60); };
    const look = () => lights.map((l) => (l.isSpotLight ? [l.angle, l.penumbra, l.decay, ...l.color] : [...l.color, ...l.groundColor]));
    const old = lights.map((l) => (l.isSpotLight ? [((id === 'gocheok' ? 33 : 27) * Math.PI) / 180, 1, id === 'gocheok' ? 0 : 0.7, 0.86, 0.93, 1] : [0.1, 0.19, 0.4, 0.1, 0.2, 0.2]));
    const near = (a, b) => a.flat().every((v, i) => Math.abs(v - b.flat()[i]) < 1e-9);
    const s = m.sections.find((x) => x.kind === 'seats');
    assert.equal(lights.length, 7);
    settle('overview'); assert.ok(near(look(), old), '처음 전체 보기');
    settle('seat', { sectionId: s.id, row: 0, seat: 0 }); assert.ok(!near(look(), old), '좌석 시야에서는 달라야 한다');
    settle('section', { sectionId: s.id }); assert.ok(near(look(), old), '나온 뒤 구역 보기');
    settle('overview'); assert.ok(near(look(), old), '나온 뒤 전체 보기');
    for (const l of lights.filter((x) => x.isSpotLight)) assert.ok(Math.abs(l.intensity - 5 * l.userData.w * 100 ** old[0][2]) < 1e-3, '전체 보기의 등 세기');
  });
}

test('좌석 시야를 드나드는 비행은 끊기지 않는다', async () => {
  const m = buildVenueModel(BALLPARKS.find((p) => p.id === 'jamsil'));
  const sc = await buildScene(m, { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
  const towers = [];
  sc.group.traverse((o) => { if (o.isSpotLight && o.userData.p) towers.push(o); });
  const bright = () => new Map(towers.map((l) => [l.userData.p, l.intensity / 100 ** l.decay])); // 거리 감쇠를 뺀 탑별 세기
  const seats = m.sections.filter((s) => s.kind === 'seats').sort((a, b) => a.center[0] - b.center[0]), left = seats[0], right = seats.at(-1);
  let swaps = 0;
  const go = (mode, payload, name, step = false) => { // step: 앞뒤 줄 한 칸 — 탑이 그대로면 걸린 채 다시 구워도 된다(그늘이 거의 같다)
    if (payload) sc.view(mode, payload, 1.6);
    sc.look(mode);
    sc.shadowDirty = false;
    let before = bright();
    for (let i = 0; i < 120; i++) {
      const posts = towers.map((l) => l.userData.p);
      sc.update(1 / 60, i / 60);
      const now = bright();
      for (const [p, v] of now) assert.ok(Math.abs(v / before.get(p) - 1) < 0.15, `${name} ${i}프레임: 탑 밝기 ${(v / before.get(p)).toFixed(2)}배`);
      const swapped = towers.some((l, k) => l.userData.p !== posts[k]);
      if (swapped) swaps++;
      if (sc.shadowDirty && (swapped || !step)) assert.ok(towers[0].shadow.intensity <= 0.1, `${name} ${i}프레임: 그림자가 걸린 채 다시 구웠다(${towers[0].shadow.intensity})`);
      sc.shadowDirty = false;
      before = now;
    }
    assert.equal(towers[0].shadow.intensity, 1);
  };
  sc.look('overview', true);
  sc.update(1 / 60, 0);
  go('seat', { sectionId: left.id, row: 0, seat: 0 }, '전체→좌석');
  go('seat', { sectionId: right.id, row: 0, seat: 0 }, '좌석→맞은편 좌석');
  go('section', { sectionId: right.id }, '좌석→구역');
  go('seat', { sectionId: left.id, row: 0, seat: 0 }, '구역→좌석');
  // 앞뒤 줄로 옮길 때 첫 두 탑이 순서만 뒤바뀌는 자리 — 좁힌 그림자 지도는 첫째 등에만 있어 이때도 풀었다 다시 건다
  const near = m.sections.find((s) => s.id === '120');
  near.rows.forEach((n, row) => go('seat', { sectionId: near.id, row, seat: Math.floor(n / 2) }, `120구역 ${row}번째 줄`, true));
  const arr = new Uint8Array(left.seatCount);
  sc.setSeatStates(left.id, arr); // 모두 빈자리
  sc.update(1 / 60, 0); sc.shadowDirty = false;
  arr[0] = 2; sc.setSeatStates(left.id, arr); sc.update(1 / 60, 0);
  assert.equal(sc.shadowDirty, false, '담기만 했는데 그림자를 다시 구웠다');
  arr[1] = 1; sc.setSeatStates(left.id, arr); sc.update(1 / 60, 0);
  assert.equal(sc.shadowDirty, true, '사람이 앉으면 다시 굽는다');
  // 앉은 채 맞은편 좌석으로 날 때: 떠나온 자리의 의자는 첫 프레임에 그대로 있고, 다 가면 새 자리에 있다
  const kitAtX = () => { let x; sc.group.traverse((o) => { if (x === undefined && /^seat_.*seat_plastic$/.test(o.name) && o.count) x = o.instanceMatrix.array[12]; }); return x; };
  const from = kitAtX(), other = Math.abs(from - left.center[0]) < Math.abs(from - right.center[0]) ? right : left;
  sc.view('seat', { sectionId: other.id, row: 0, seat: 0 }, 1.6); sc.look('seat'); sc.update(1 / 60, 0);
  assert.equal(kitAtX(), from, '떠나는 첫 프레임에 의자 모형이 옮겨 갔다');
  for (let i = 0; i < 90; i++) sc.update(1 / 60, 0);
  assert.ok(Math.abs(kitAtX() - other.center[0]) < 25, `새 자리에 의자 모형이 없다(${kitAtX()})`);
  // 내 자리 둘레의 의자 모형: 앉으면 놓이고, 나오는 동안은 그대로였다가 다 나오면 치운다
  const kitSeats = () => { let n = 0; sc.group.traverse((o) => { if (/^seat_.*seat_plastic$/.test(o.name)) n += o.count; }); return n; };
  assert.ok(kitSeats() > 100, `모형 의자 ${kitSeats()}`);
  sc.look('overview'); sc.update(1 / 60, 0);
  assert.ok(kitSeats() > 100, '나오는 첫 프레임에 의자가 바뀐다');
  sc.look('seat'); for (let i = 0; i < 90; i++) sc.update(1 / 60, 0);
  go('overview', null, '좌석→전체');
  assert.equal(kitSeats(), 0, '전체 보기에 모형 의자가 남았다');
  assert.ok(swaps >= 2, `탑을 바꿔 꽂은 비행이 없다(${swaps})`);

  // 움직임 줄이기: 날지 않고 옮겨지면 첫 프레임부터 다 바뀌어 있다
  const angle = () => towers[0].angle;
  sc.update(1, 0);
  const far = angle();
  sc.view('seat', { sectionId: left.id, row: 0, seat: 0 }, 1.6); sc.look('seat', true); sc.update(1 / 60, 0);
  const seat = bright();
  sc.update(1, 0);
  assert.ok(Math.abs(angle() - (62 * Math.PI) / 180) < 1e-9);
  for (const [p, v] of bright()) assert.ok(Math.abs(v / seat.get(p) - 1) < 0.02, '바로 옮긴 뒤 밝기가 더 바뀐다');
  sc.look('overview', true); sc.update(1 / 60, 0);
  assert.ok(Math.abs(angle() - far) < 1e-9);
});

test('셰이더에 구장마다 다른 값을 글자로 박지 않는다', async () => {
  // 구장을 바꿀 때 새 구장의 셰이더를 앞 구장이 살아 있는 동안 짓는다. three 는 열쇠가 같으면 앞 것을 그대로 물려주는데, 열쇠에는 끼운 값이 안 들어간다
  const lib = { MeshStandardMaterial: 'standard', MeshPhysicalMaterial: 'physical', MeshLambertMaterial: 'lambert', MeshPhongMaterial: 'phong', MeshBasicMaterial: 'basic', PointsMaterial: 'points', LineBasicMaterial: 'basic', MeshDepthMaterial: 'depth', MeshDistanceMaterial: 'distance' };
  const seen = new Map();
  let shared = 0;
  for (const [n, p] of BALLPARKS.entries()) {
    globalThis.window.devicePixelRatio = 1 + n % 2; // 화소 비율이 다른 화면으로 옮긴 뒤 구장을 바꾸는 경우까지
    const sc = await buildScene(buildVenueModel(p), { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    const mats = new Set();
    sc.group.traverse((o) => { for (const m of [o.material, o.customDepthMaterial].flat()) if (m && Object.hasOwn(m, 'onBeforeCompile')) mats.add(m); });
    for (const m of mats) {
      const { vertexShader = m.vertexShader, fragmentShader = m.fragmentShader } = THREE.ShaderLib[lib[m.type]] ?? {};
      const sh = { uniforms: {}, vertexShader, fragmentShader };
      m.onBeforeCompile(sh, any);
      const key = `${m.type} ${JSON.stringify(m.defines ?? {})} ${m.customProgramCacheKey()}`, text = sh.vertexShader + sh.fragmentShader, was = seen.get(key);
      if (was) { shared++; const i = [...text].findIndex((c, k) => c !== was.text[k]); assert.ok(text === was.text, `${was.id} → ${p.id}: ${was.text.slice(i - 60, i + 40)} | ${text.slice(i - 60, i + 40)}`); } else seen.set(key, { id: p.id, text });
    }
  }
  globalThis.window.devicePixelRatio = 1;
  assert.ok(shared > 50, `견준 재질이 너무 적다(${shared})`);
});
