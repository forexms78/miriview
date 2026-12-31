// 좌석 시야의 빛과 모형 — 가림이 등 반복문에 끼워지는지, 세 보기의 빛 색이 같은지, 드나드는 비행이 끊기지 않는지.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { PEN, CLOCK, drawScoreboard } from '../src/three/ballpark-paint.js';
import { buildVenueModel } from '../src/model/index.js';
import { BALLPARKS } from '../src/data/ballparks.js';
import { surfaces } from '../src/three/surface.js';
import { vomitoryRow, readKit, lineup } from '../src/three/kit.js';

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
const kitFile = readFileSync(new URL('../src/three/kit.bin', import.meta.url));
globalThis.fetch = async () => new Response(kitFile); // 장면이 읽는 것은 모형 묶음뿐이다
const { buildScene } = await import('../src/three/ballpark-scene.js');

test('짓다가 어느 단계에서 그만둬도 오류 없이 지금까지 만든 것을 다 버린다', async () => {
  const m = buildVenueModel(BALLPARKS.find((p) => p.id === 'jamsil')), P = THREE.Object3D.prototype, add = P.add, gone = new Set(), put = new Set(), was = [];
  P.add = function (...a) { put.add(this); return add.apply(this, a); };
  for (const C of [THREE.BufferGeometry, THREE.Material]) { const f = C.prototype.dispose; was.push([C, f]); C.prototype.dispose = function () { gone.add(this); return f.call(this); }; }
  try {
    for (let stop = 1, done = false; !done; stop++) {
      let n = 0;
      put.clear(); gone.clear();
      const sc = await buildScene(m, { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => ++n < stop });
      if (sc) { sc.dispose(); done = true; }
      const root = [...put].filter((o) => !o.parent).sort((a, b) => b.children.length - a.children.length)[0], left = [];
      root?.traverse((o) => { if (o.geometry) for (const x of [o.geometry, o.material].flat()) if (!gone.has(x)) left.push(`${o.name || o.type} ${x.type}`); });
      assert.deepEqual(left, [], `${stop}번째에서 그만둠`);
      assert.ok(!done || stop > 5, `단계 ${stop}`);
    }
  } finally { P.add = add; for (const [C, f] of was) C.prototype.dispose = f; }
});

test('담장 거리 숫자는 글꼴이 늦게 실리면 다시 그린다', async () => {
  let came;
  document.fonts = { status: 'loading', ready: new Promise((res) => { came = res; }) };
  try {
    const sc = await buildScene(buildVenueModel(BALLPARKS.find((p) => p.id === 'jamsil')), { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true }), maps = [];
    sc.group.traverse((o) => { if (o.name === 'fenceMark') maps.push(o.material.map); });
    const was = maps.map((m) => m.version);
    came();
    await new Promise((res) => setTimeout(res, 20));
    assert.ok(maps.length > 2 && maps.every((m, i) => m.version > was[i]), `${was} → ${maps.map((m) => m.version)}`);
    sc.dispose();
  } finally { delete document.fonts; }
});

test('구역 보기에서는 탑 램프가 번짐 문턱 밑으로 내려가고, 좌석과 전체 보기에서는 전과 같다', async () => {
  for (const id of ['jamsil', 'gwangju']) {
    const m = buildVenueModel(BALLPARKS.find((p) => p.id === id)), sc = await buildScene(m, { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true }), top = {};
    let lamp;
    sc.group.traverse((o) => { if (/^floodlight_far\.lamp$|^lamp_panel$/.test(o.name)) lamp = o.material; });
    for (const mode of ['overview', 'section', 'seat']) {
      const s = m.sections.find((x) => x.kind === 'seats');
      if (mode !== 'overview') sc.view(mode, { sectionId: s.id, row: 1, seat: 1 }, 1.6);
      const { bloom } = sc.look(mode, true);
      for (let k = 0; k < 200; k++) sc.update(0.016, k * 0.016, true);
      top[mode] = [Math.max(...lamp.color.toArray()), bloom[2]];
    }
    assert.ok(top.section[0] < top.section[1] && top.section[0] > 1, `${id} ${top.section}`);
    assert.deepEqual([top.overview[0], top.seat[0]].map((v) => +v.toFixed(2)), [6.48, 12.96], id);
    sc.dispose();
  }
});

for (const id of ['jamsil', 'gocheok']) {
  test(`가림이 끼워지고 세 보기의 빛 색이 같다 ${id}`, async () => {
    const m = buildVenueModel(BALLPARKS.find((p) => p.id === id));
    const sc = await buildScene(m, { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });

    const frags = [];
    let net, matte;
    sc.group.traverse((o) => {
      for (const mat of [o.material ?? []].flat()) {
        const lib = mat.isMeshStandardMaterial ? THREE.ShaderLib.physical : THREE.ShaderLib.basic;
        const sh = mat.isShaderMaterial ? mat : { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
        if (sh !== mat) mat.onBeforeCompile(sh);
        frags.push([o, sh.fragmentShader]);
        net ??= sh.uniforms.uEven;
        if (/roughnessFactor = max\([^\n]*uMatte[^\n]*\n#include <lights_physical_fragment>/.test(sh.fragmentShader)) matte = sh.uniforms.uMatte;
      }
    });
    assert.equal(matte?.value, +(id === 'jamsil'), '지붕 밑면의 거칠기는 잠실에만');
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

    // 탑 그늘(aBowl): 지붕 밑 홈 뒤 1층은 깊고 지붕 없는 외야는 거의 없다. 빛의 45% 는 어디서나 남는다
    let far;
    sc.group.traverse((o) => { if (o.name === 'chairs') far = o; });
    const dark = far.geometry.attributes.aBowl.array, at = far.instanceMatrix.array, mean = (f) => { const v = [...dark].filter((_, i) => f(at[i * 16 + 13], at[i * 16 + 14])); return v.reduce((x, y) => x + y, 0) / v.length; };
    assert.ok(dark.every((v) => v >= 0 && v <= 0.5501), '탑 그늘이 0~0.55 밖이다');
    if (id === 'jamsil') assert.ok(mean((y, z) => z > 15 && y < 8) > 0.35 && mean((y, z) => z < -105) < 0.1, `홈 뒤 ${mean((y, z) => z > 15 && y < 8)} · 외야 ${mean((y, z) => z < -105)}`);

    // 등 · 하늘빛의 색은 세 보기가 같다(한 경기장). 전체 보기에 도착하면 탑마다 세기가 고르다
    const lights = [];
    sc.group.traverse((o) => { if ((o.isSpotLight && o.userData.w !== undefined) || o.isHemisphereLight) lights.push(o); });
    const settle = (mode, payload) => { if (payload) sc.view(mode, payload, 1.6); sc.look(mode); for (let i = 0; i < 300; i++) sc.update(1 / 60, i / 60); };
    if (id !== 'jamsil') { sc.view('seat', { sectionId: m.sections.find((s) => s.kind === 'seats').id, row: 0, seat: 0 }, 1.6); sc.look('seat', true); assert.deepEqual([...groundShade(sc.group).value], [1, 1], '다른 구장의 그라운드는 그대로다'); sc.look('overview', true); }
    const look = () => lights.map((l) => (l.isSpotLight ? [l.angle, l.penumbra, l.decay, ...l.color] : [...l.color, ...l.groundColor]));
    const s = m.sections.find((x) => x.kind === 'seats');
    assert.equal(lights.length, 7);
    settle('overview'); const all = look();
    settle('seat', { sectionId: s.id, row: 0, seat: 0 }); assert.deepEqual(look(), all);
    assert.equal(net.value, +(id === 'jamsil'), '잠실 홈 뒤 그물은 탑 빛의 방향을 타지 않는다');
    assert.ok(frags.some(([, s]) => /even = max\(uEven, uAll\); reflectedLight\.directDiffuse = /.test(s)));
    const eye = sc.view('seat', { sectionId: s.id, row: 0, seat: 0 }, 1.6); assert.ok(eye.target[1] < eye.position[1], '앞줄 시선은 수평보다 아래다 — 들리면 화면 절반이 빈 하늘이 된다');
    settle('section', { sectionId: s.id }); assert.deepEqual(look(), all);
    settle('overview');
    for (const l of lights.filter((x) => x.isSpotLight)) assert.ok(Math.abs(l.intensity - 5 * 0.75 * l.userData.w * 100 ** l.decay) < 1e-3, '전체 보기의 등 세기');
  });
}

test('표면 결은 그림이 다 온 뒤 좌석 시야에서만 드러나고, 못 받으면 결 없이 그린다', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const S = surfaces();
  await S.load(); // Node 에는 createImageBitmap 이 없다 — 받기에 실패한 것과 같다
  for (let i = 0; i < 60; i++) S.step(0.1, 1, true);
  assert.equal(S.u.uSurf.value, 0, '못 받았는데 결이 켜졌다');
  globalThis.createImageBitmap = async () => ({ close() {} });
  t.after(() => { delete globalThis.createImageBitmap; });
  await S.load();
  const blank = S.u.tSeat.value, left = () => Object.values(S.u).filter((x) => x.value === blank).length, n = left();
  S.step(0.1, 1, false);
  assert.equal(left(), n, '날아가는 도중에 그림을 올렸다');
  S.step(0.1, 1, true);
  assert.equal(left(), n - 1, '한 프레임에 한 장씩 올린다');
  assert.equal(S.u.uSurf.value, 0, '다 오기 전에 드러났다');
  assert.equal(S.busy, true, '올리는 중인데 쉬는 줄 안다 — 그리기가 꺼져 결이 안 나타난다');
  for (let i = 0; i < 60; i++) S.step(0.1, 1, true);
  assert.equal(left(), 0); assert.equal(S.u.uSurf.value, 1);
  assert.equal(S.busy, false, '다 드러났는데 아직 바쁘다 — 그리기가 꺼지지 않는다');
  S.step(0.1, 0); assert.equal(S.u.uSurf.value, 0, '전체 보기에 결이 남았다');
  S.dispose();

  // 받는 도중 장면을 버리거나 한 장만 못 받아도 푼 그림은 모두 놓아준다
  let made = 0, closed = 0;
  globalThis.createImageBitmap = async () => { made++; return { close() { closed++; } }; };
  const late = surfaces(), wait = late.load(); late.dispose(); await wait;
  assert.ok(made > 0); assert.equal(closed, made, '버린 뒤 온 그림이 남았다');
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = async (u) => (String(u).includes('conc') ? { ok: false, status: 404 } : { ok: true, blob: async () => null });
  made = closed = 0; await surfaces().load();
  assert.ok(made > 0); assert.equal(closed, made, '한 장을 못 받았을 때 나머지가 남았다');
});

// 그라운드가 그림자 등 둘의 그늘을 받는가(uShadeOn). 등 반복문의 글자를 찾아 끼우므로 끼워졌는지도 본다
const groundShade = (group) => {
  let u;
  group.traverse((o) => {
    if (!o.material?.isMeshLambertMaterial) return;
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    o.material.onBeforeCompile(sh);
    if (!sh.uniforms.uShadeOn) return;
    u = sh.uniforms.uShadeOn;
    assert.equal(sh.fragmentShader.split('receiveShadow && uShadeOn[ i ] > 0.5 ) ? getShadow( spotShadowMap').length, 2);
  });
  return u;
};

test('좌석 시야를 드나드는 비행은 끊기지 않는다', async (t) => {
  const m = buildVenueModel(BALLPARKS.find((p) => p.id === 'jamsil'));
  const sc = await buildScene(m, { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
  const towers = [];
  sc.group.traverse((o) => { if (o.isSpotLight && o.userData.p) towers.push(o); });
  const bright = () => new Map(towers.map((l) => [l.userData.p, l.intensity / 100 ** l.decay])); // 거리 감쇠를 뺀 탑별 세기
  const seats = m.sections.filter((s) => s.kind === 'seats').sort((a, b) => a.center[0] - b.center[0]), left = seats[0], right = seats.at(-1);
  const ground = groundShade(sc.group);
  let wall; // 앞벽과 콘코스 바닥: 구역 보기에서만 먼 지붕 끝의 그늘 선을 받지 않는다
  sc.group.traverse((o) => {
    if (o.name !== 'conc') return;
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
    o.material.onBeforeCompile(sh);
    wall = sh.uniforms.uWallShade;
    assert.equal(sh.fragmentShader.split('openWall').length, 3);
  });
  let contact = false;
  // 더그아웃 앞에는 접지 그늘이 있다: 앞 끝에서 0.3m 는 2.5m 보다 뚜렷이 어둡다
  sc.group.traverse((o) => {
    const side = o.geometry?.parameters?.width;
    if (!o.material?.isMeshLambertMaterial || !(side > 100) || o.geometry.type !== 'PlaneGeometry') return;
    const sh = { uniforms: {}, vertexShader: '', fragmentShader: '' }; o.material.onBeforeCompile(sh);
    const { data, width: N } = sh.uniforms.uShade.value.image, at = (u, d) => { const q = m.geo.pointAt('infield', u, d); return data[Math.floor((0.5 - (q.z - o.position.z) / side) * N) * N + Math.floor(((q.x - o.position.x) / side + 0.5) * N)]; };
    for (const { t: [a, b] } of m.geo.dugouts) assert.ok(at((a + b) / 2, -2.2) < 0.55 * at((a + b) / 2, -4.4), `더그아웃 접지 ${at((a + b) / 2, -2.2)} · ${at((a + b) / 2, -4.4)}`);
    contact = true;
  });
  assert.ok(contact, '그라운드를 찾지 못했다');
  let swaps = 0, flips = 0;
  const go = (mode, payload, name, step = false) => { // step: 앞뒤 줄 한 칸 — 탑이 그대로면 걸린 채 다시 구워도 된다(그늘이 거의 같다)
    if (payload) sc.view(mode, payload, 1.6);
    sc.look(mode);
    sc.shadowDirty = false;
    let before = bright();
    for (let i = 0; i < 120; i++) {
      const posts = towers.map((l) => l.userData.p), was = [...ground.value, ...wall.value].join();
      sc.update(1 / 60, i / 60);
      if ([...ground.value, ...wall.value].join() !== was) { flips++; assert.ok(towers[0].shadow.intensity <= 0.1, `${name} ${i}프레임: 그림자가 걸린 채 그라운드 · 앞벽의 그늘을 켜고 껐다(${towers[0].shadow.intensity})`); }
      const now = bright();
      for (const [p, v] of now) assert.ok(Math.abs(v / before.get(p) - 1) < 0.15, `${name} ${i}프레임: 탑 밝기 ${(v / before.get(p)).toFixed(2)}배`);
      const swapped = towers.some((l, k) => l.castShadow && l.userData.p !== posts[k]); // 그늘을 드리우는 두 등만 — 나머지는 순서가 바뀌어도 탑마다의 빛이 같다
      if (swapped) swaps++;
      if (sc.shadowDirty && (swapped || !step)) assert.ok(towers[0].shadow.intensity <= 0.1, `${name} ${i}프레임: 그림자가 걸린 채 다시 구웠다(${towers[0].shadow.intensity})`);
      sc.shadowDirty = false;
      before = now;
    }
    assert.equal(towers[0].shadow.intensity, 1);
    assert.deepEqual([...ground.value], mode === 'overview' ? [1, 1] : [0, +(towers[1].position.y > 40)], `${name}: 지붕 위 탑의 그늘은 그라운드에 없다`);
    assert.deepEqual([...wall.value], mode === 'section' ? [...ground.value] : [1, 1], `${name}: 앞벽의 그늘`);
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
  go('overview', null, '좌석→전체');
  assert.ok(swaps >= 2, `탑을 바꿔 꽂은 비행이 없다(${swaps})`);
  assert.ok(flips >= 2, `그라운드의 그늘을 켜고 끈 비행이 없다(${flips})`);

  // 한 구역을 보고 전체 보기로 나갔다가 맞은편 구역으로 들어가도 의자의 빛 웅덩이(셰이더의 POOLED 와 같은 식)가 한 프레임에 튀지 않는다
  let pool = null;
  sc.group.traverse((o) => {
    if (pool || !o.isInstancedMesh || !Object.hasOwn(o.material, 'onBeforeCompile')) return;
    const sh = { uniforms: {}, vertexShader: '', fragmentShader: '' }; o.material.onBeforeCompile(sh);
    if (sh.uniforms.uPool) pool = sh.uniforms;
  });
  const lights = () => [left, right].map((s) => { const p = pool.uPool.value, d = Math.hypot(p.x - s.center[0], p.y - s.center[1], p.z - s.center[2]); return 1 + pool.uFocus.value * (THREE.MathUtils.clamp(1.4 * (p.w / Math.max(d, 1)) ** 2.2, 0.7, 1.4) - 1); });
  for (const [mode, s] of [['section', left], ['overview'], ['section', right], ['overview'], ['section', left]]) {
    if (s) sc.view(mode, { sectionId: s.id }, 1.6);
    sc.look(mode);
    for (let i = 0, was = lights(); i < 120; i++) {
      sc.update(1 / 60, i / 60);
      const now = lights();
      now.forEach((v, k) => assert.ok(Math.abs(v - was[k]) < 0.1, `${mode} ${s?.id ?? ''} ${i}프레임: 의자 밝기 ${was[k].toFixed(2)} → ${v.toFixed(2)}배`));
      was = now;
    }
  }
  sc.look('overview');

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

  // 표면 결 그림은 섞는 값이 다 자리잡아도 카메라가 내리기 전에는 올리지 않는다
  globalThis.createImageBitmap = async () => ({ close() {} });
  t.after(() => { delete globalThis.createImageBitmap; });
  sc.view('section', { sectionId: left.id }, 1.6); sc.look('section');
  await new Promise((r) => setTimeout(r, 50));
  const grain = pool.tSeat.value;
  for (let i = 0; i < 180; i++) sc.update(1 / 60, 0, false);
  assert.equal(pool.tSeat.value, grain, '나는 도중에 결 그림을 올렸다');
  for (let i = 0; i < 10; i++) sc.update(1 / 60, 0, true);
  assert.notEqual(pool.tSeat.value, grain, '내린 뒤에도 결 그림이 없다');
});

test('담장 거리 숫자는 꺾이는 모서리나 폴에 잘리지 않는다 — 그라운드에서 보면 숫자판 다섯 곳이 모두 맨 앞이다', async () => {
  for (const p of BALLPARKS.filter((b) => b.id !== 'jamsil')) {
    const sc = await buildScene(buildVenueModel(p), { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    sc.group.updateMatrixWorld(true);
    const solid = [], marks = [], v = new THREE.Vector3();
    let ads;
    sc.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) solid.push(o); if (o.name === 'fenceMark') marks.push(o); if (o.material?.polygonOffsetFactor === -1 && o.material.polygonOffsetUnits === -2) ads = o.geometry.attributes.position; });
    assert.equal(marks.length, 5, p.id);
    for (const m of marks) for (let i = 0; i < ads.count; i++) {
      const { width, height } = m.geometry.parameters;
      m.worldToLocal(v.fromBufferAttribute(ads, i));
      assert.ok(Math.abs(v.x) > width / 2 || Math.abs(v.y) > height / 2 || Math.abs(v.z) > 0.5, `${p.id} 숫자판이 광고를 덮는다`);
    }
    for (const [i, m] of marks.entries()) for (const [x, y] of [[0, 0], [-0.9, -0.8], [0.9, -0.8], [-0.9, 0.8], [0.9, 0.8]]) {
      const { width, height } = m.geometry.parameters, at = m.localToWorld(new THREE.Vector3((x * width) / 2, (y * height) / 2, 0)), n = new THREE.Vector3(0, 0, 1).transformDirection(m.matrixWorld);
      const hit = new THREE.Raycaster(at.clone().addScaledVector(n, 2.5), n.negate(), 0, 2.6).intersectObjects(solid, false)[0];
      assert.equal(hit?.object.name, 'fenceMark', `${p.id} ${i}번째 숫자의 (${x}, ${y})`);
    }
  }
});

test('폴 옆을 잇는 의자는 고를 수 없다 — 좌석표에 없고, 가리켜도 구역이 집히지 않고, 구역 보기의 상태 색이 켜지지 않는다', async () => {
  for (const [id, sides] of [['munhak', 2], ['suwon', 1], ['sajik', 2]]) {
    const m = buildVenueModel(BALLPARKS.find((p) => p.id === id)), sc = await buildScene(m, { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    const fill = m.geo.corners.flatMap((c) => c.fill ?? []), n = fill.reduce((k, f) => k + f.seats.length / 4, 0), chairs = sc.group.getObjectByName('chairs'), { aSeat } = chairs.geometry.attributes;
    assert.equal(m.geo.corners.filter((c) => c.fill).length, sides, id);
    assert.equal(chairs.count, m.seatCount + n, id);
    assert.equal(m.sections.reduce((k, s) => k + s.seatCount, 0), m.seatCount, id);
    // 위에서 곧게, 그리고 홈 뒤 높은 데서 비스듬히 — 어느 쪽에서도 구역이 집히지 않는다
    const rc = new THREE.Raycaster(), ends = m.sections.filter((s) => s.kind === 'seats').map((s) => s.id);
    for (const f of fill) for (let i = 0; i < f.seats.length; i += 4 * 7) {
      const p = new THREE.Vector3(f.seats[i], f.seats[i + 1] + 0.5, f.seats[i + 2]);
      for (const eye of [p.clone().add(new THREE.Vector3(0, 60, 0.01)), new THREE.Vector3(0, 90, 60)]) {
        rc.set(eye, p.clone().sub(eye).normalize());
        assert.equal(sc.pickSection(rc), null, `${id} ${f.tier.id}`);
      }
    }
    // 어느 구역을 열거나 가리켜도 이 의자의 칸(구역 수 번째)은 가리킴 · 열림이 0
    let tex;
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
    chairs.material.onBeforeCompile(sh); tex = sh.uniforms.uSecTex.value.image;
    assert.equal(tex.width, m.sections.length + 1);
    sc.setHighlight({ hover: ends[0], open: ends.at(-1) });
    for (let k = 0; k < 30; k++) sc.update(1 / 60, k / 60);
    assert.deepEqual([...tex.data.slice(-4, -2)], [0, 0], id);
    for (let i = m.seatCount; i < chairs.count; i++) assert.deepEqual([aSeat.getX(i), aSeat.getY(i)], [m.sections.length, 0], id);
  }
});

test('셰이더에 구장마다 다른 값을 글자로 박지 않는다', async () => {
  // 구장을 바꿀 때 새 구장의 셰이더를 앞 구장이 살아 있는 동안 짓는다. three 는 열쇠가 같으면 앞 것을 그대로 물려주는데, 열쇠에는 끼운 값이 안 들어간다
  const lib = { MeshStandardMaterial: 'standard', MeshPhysicalMaterial: 'physical', MeshLambertMaterial: 'lambert', MeshPhongMaterial: 'phong', MeshBasicMaterial: 'basic', PointsMaterial: 'points', LineBasicMaterial: 'basic', MeshDepthMaterial: 'depth', MeshDistanceMaterial: 'distance' };
  const seen = new Map();
  let shared = 0;
  for (const [n, p] of BALLPARKS.entries()) {
    globalThis.window.devicePixelRatio = 1 + n % 2; // 화소 비율이 다른 화면으로 옮긴 뒤 구장을 바꾸는 경우까지
    const sc = await buildScene(buildVenueModel(p), { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    // 공기에 번지는 등(stage 의 grade)은 여덟 칸이고 좌석 시야에서만 켠다
    assert.ok(sc.air.length && sc.air.length <= 8 && sc.air.flat().every(Number.isFinite), `${p.id}: 공기의 등 ${sc.air.length}`);
    sc.view('seat', { sectionId: buildVenueModel(p).sections.find((s) => s.kind === 'seats').id, row: 0, seat: 0 }, 1.6);
    assert.deepEqual(['overview', 'section', 'seat'].map((mode) => sc.look(mode, true).air > 0), [false, false, true]);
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

const jamsil = async () => {
  const m = buildVenueModel(BALLPARKS.find((p) => p.id === 'jamsil'));
  const sc = await buildScene(m, { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
  const all = (re) => { const list = []; sc.group.traverse((o) => { if (re.test(o.name)) list.push(o); }); return list; };
  return { m, sc, all };
};
const spots = (mesh, m4 = new THREE.Matrix4()) => Array.from({ length: mesh.count }, (_, k) => (mesh.getMatrixAt(k, m4), m4.elements[0] || m4.elements[2] ? new THREE.Vector3().setFromMatrixPosition(m4) : null)).filter(Boolean); // 크기 0 으로 숨긴 것은 뺀다

test('전광판의 볼 · 스트라이크 · 아웃 등은 어느 구장의 화면 비율에서도 서로 붙지 않는다', () => {
  for (const p of BALLPARKS) {
    const { width, height } = buildVenueModel(p).geo.scoreboard, dots = [], W = 1536, H = Math.round((W * height) / width) + CLOCK;
    const ctx = new Proxy({ arc: (x, y, r) => dots.push([x, y, r]), measureText: () => ({ width: 100 }) }, { get: (o, k) => o[k] ?? (() => {}), set: () => true });
    drawScoreboard(ctx, W, H, { title: 'LG 트윈스 vs 두산 베어스', lines: ['4.4(토) 17:00'] }, () => '#1b2c52');
    assert.ok(dots.length >= 7, `${p.id} 등 ${dots.length}`);
    dots.forEach((a, i) => dots.slice(0, i).forEach((b) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > a[2] + b[2] + 2, p.id)));
  }
});

test('잠실 밖 여덟 구장도 앞 난간 · 그물 기둥 · 더그아웃 · 지붕보 · 전광판 틀을 함께 쓰고, 끝 두 줄의 시야를 막지 않는다', async () => {
  for (const p of BALLPARKS.filter((b) => b.id !== 'jamsil')) {
    const m = buildVenueModel(p), g = m.geo, list = [], ray = new THREE.Raycaster(), roofs = g.tiers.filter((t) => t.canopy);
    const sc = await buildScene(m, { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    sc.group.updateMatrixWorld(true);
    sc.group.traverse((o) => { if (o.name) list.push(o); });
    const all = (re) => list.filter((o) => re.test(o.name));
    for (const n of [/^rail_front_low/, /^dugout_edge/, /^dugout_rail/, /^dugout_bench/, /^board_frame$/, ...(roofs.length ? [/^roof_girder/] : [])]) assert.ok(all(n).length, `${p.id} ${n}`);
    assert.equal(all(/^net_mast/).length, 0, `${p.id} 의 굵은 그물 기둥`); // 사진으로 확인한 잠실에만
    const wood = all(/^(roof_|truss$)/);
    for (const s of m.sections.filter((x) => roofs.some((t) => t.id === g.sections[x.id]?.tier))) for (const row of [s.rows.length - 2, s.rows.length - 1]) for (const seat of [0, s.rows[row] - 1]) {
      const eye = new THREE.Vector3(...m.seatPosition(s.id, row, seat)); eye.y += 1.15;
      for (const to of [[0, 1, 0], [0, 1.5, -18.4], [-70, 2, -70], [0, 4, -115], [70, 2, -70], [g.scoreboard.x, g.scoreboard.y + g.scoreboard.height / 2, g.scoreboard.z]]) {
        const v = new THREE.Vector3(...to).sub(eye);
        ray.set(eye, v.clone().normalize()); ray.far = Math.min(v.length(), 30);
        const hit = ray.intersectObjects(wood, false)[0];
        assert.ok(!hit, `${p.id} ${s.id} ${row + 1}열에서 ${to} 가 ${hit?.object.name} 에 가린다(${hit?.distance.toFixed(1)}m)`);
      }
    }
  }
});

test('둘레의 의자 모형은 날아가는 도중에 놓고 치운다', async () => {
  const { m, sc, all } = await jamsil();
  const plastic = all(/^seat_.*seat_plastic$/), near = all(/^near$/)[0];
  const count = () => plastic.reduce((n, o) => n + spots(o).length, 0), where = () => plastic.map((o) => o.count && o.instanceMatrix.array[12] + o.instanceMatrix.array[14] * 1e3).join();
  const seats = m.sections.filter((s) => s.kind === 'seats').sort((a, b) => a.center[0] - b.center[0]), A = { sectionId: seats[0].id, row: 0, seat: 0 }, B = { sectionId: seats.at(-1).id, row: 0, seat: 0 };
  const arr = new Uint8Array(seats[0].seatCount).map((_, k) => k % 2);
  for (const s of [seats[0], seats.at(-1)]) sc.setSeatStates(s.id, new Uint8Array(s.seatCount).map((_, k) => +(k % 2 === 0)));
  // 비행 한 번: 의자가 바뀐 프레임과 그림자를 구운 프레임. stop 이면 그 프레임까지만
  const fly = (mode, p, stop = 60, during) => {
    const out = { chairs: [], bake: [] };
    if (p) sc.view(mode, p, 1.6);
    sc.look(mode);
    sc.shadowDirty = false;
    for (let i = 0; i < stop; i++) {
      const c = where();
      if (i === 6) during?.();
      sc.update(1 / 60, 0);
      if (where() !== c) out.chairs.push(i);
      if (sc.shadowDirty) out.bake.push(i);
      sc.shadowDirty = false;
    }
    return out;
  };
  const midway = (o, name) => { // 의자가 먼저, 그림자는 그 뒤 프레임 — 도착(0.62초 = 37프레임)보다 앞
    assert.equal(o.chairs.length, 1, `${name}: 의자가 바뀐 프레임 ${o.chairs}`);
    assert.ok(o.chairs[0] >= 14 && o.chairs[0] < o.bake[0], `${name}: 의자 ${o.chairs} · 그림자 ${o.bake}`);
    assert.equal(o.bake.length, 1, `${name}: 그림자 ${o.bake}`);
    assert.ok(o.bake[0] < 35, `${name}: 그림자 ${o.bake}`);
  };
  sc.look('overview', true); sc.update(1 / 60, 0);
  assert.ok(all(/^seat_/).some((o) => !o.instanceColor && o.count === 1 && o.visible && o.castShadow), '색 없는 부품의 그림자가 첫 좌석 비행 도중에 처음 그려진다');
  fly('section', { sectionId: A.sectionId });
  assert.equal(count(), 0);
  midway(fly('seat', A), '구역→좌석');
  assert.ok(count() > 100);
  for (const o of [near.parent.getObjectByName('chairs'), near, ...plastic]) { const a = o.geometry.attributes.aShade.array; assert.ok(Math.min(...a) < -0.5 && Math.max(...a) > 0.5, `${o.name}: 의자 메시마다 같은 골의 그늘과 테의 빛이 있어야 금이 서지 않는다`); }
  midway(fly('seat', B), '좌석→맞은편');
  midway(fly('section', { sectionId: B.sectionId }), '좌석→구역');
  assert.equal(count(), 0, '구역 보기에 모형 의자가 남았다');
  fly('seat', A);
  fly('section', { sectionId: A.sectionId }, 8); // 나오는 도중에 다른 좌석을 고른다
  midway(fly('seat', B), '나오다가 다른 좌석');
  midway(fly('overview'), '좌석→전체');
  assert.equal(count(), 0, '전체 보기에 모형 의자가 남았다');
  sc.update(1, 0);
  assert.equal(fly('seat', A).chairs[0], 0, '전체 보기에서 떠날 때는 아직 멀어 바로 놓는다');

  // 모형이 놓인 12m 안에는 가까운 의자(near)를 숨기고, 그 밖에는 그대로 둔다
  const me = new THREE.Vector3(...m.seatPosition(A.sectionId, 0, 0)), far = (p) => p.distanceTo(me);
  assert.ok(spots(near).length > 0 && spots(near).length < near.count);
  assert.ok(Math.min(...spots(near).map(far)) >= 12, '모형 자리에 옛 의자가 겹쳐 있다');
  assert.ok(Math.max(...plastic.flatMap((o) => spots(o)).map(far)) < 12);

  // 좌석 상태가 바뀌면 그 자리에서 펼치고, 펼친 의자의 그림자까지 다시 굽는다. 담기만 하면 의자만 바뀐다
  const open = () => plastic.filter((o) => /open/.test(o.name)).reduce((n, o) => n + o.count, 0);
  const set = () => { sc.setSeatStates(A.sectionId, arr); sc.update(1 / 60, 0); const d = sc.shadowDirty; sc.shadowDirty = false; return d; };
  arr.fill(0); set();
  const none = open();
  arr[0] = 2; assert.equal(set(), false, '담기만 했는데 그림자를 다시 구웠다');
  arr[1] = 1; assert.equal(set(), true, '의자가 펼쳐지면 다시 굽는다');
  assert.equal(open(), none + 1);
  arr[1] = 0; assert.equal(set(), true, '자리가 풀려도 다시 굽는다');
  arr[2] = 2; assert.equal(set(), true, '함께 담은 옆자리는 의자가 펼쳐진다');
  arr[2] = 0; set();
  assert.equal(open(), none);
  fly('section', { sectionId: A.sectionId });
  // 구역 보기: 고른 구역은 모두 가까운 의자고, 먼 의자는 그 자리에서만 숨는다. 전체 보기에 나가면 먼 의자가 다 돌아온다
  const chairs = near.parent.getObjectByName('chairs');
  const shown = new Set(spots(near).map((p) => p.toArray().map(Math.fround).join())), sec = m.sectionById[A.sectionId];
  sec.rows.forEach((n, row) => { for (let k = 0; k < n; k++) assert.ok(shown.has(m.seatPosition(sec.id, row, k).map(Math.fround).join()), `${row}열 ${k}번이 가까운 의자가 아니다`); });
  assert.equal(spots(near).length, near.count);
  assert.equal(spots(chairs).length, chairs.count - near.count, '한 자리에 의자가 둘이거나 없다');
  fly('overview');
  assert.equal(near.count, 0, '전체 보기에 가까운 의자가 남았다');
  assert.equal(spots(chairs).length, chairs.count, '나온 뒤에 숨은 의자가 남았다');

  // 날아가는 도중에 자리가 팔려도 그림자는 aim 이 한 번만 굽는다
  fly('seat', A);
  arr[1] = 1;
  assert.equal(fly('section', { sectionId: A.sectionId }, 60, () => sc.setSeatStates(A.sectionId, arr)).bake.length, 1);

  // 움직임 줄이기: 첫 프레임에 다 놓여 있다
  sc.view('seat', A, 1.6); sc.look('seat', true); sc.update(1 / 60, 0);
  assert.ok(count() > 100);
});

test('구역 보기에서 고른 구역의 좌석은 그림자 지도 안에 든다', async () => {
  for (const [venue, ids] of [['jamsil', ['214', '112', '116']], ['munhak', ['11B', '213B']]]) {
    const m = buildVenueModel(BALLPARKS.find((b) => b.id === venue));
    const sc = await buildScene(m, { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    const all = []; sc.group.traverse((o) => { if (o.isSpotLight && o.userData.p) all.push(o); });
    const keys = all.filter((l) => l.castShadow);
    const enter = (mode, payload) => { if (payload) sc.view(mode, payload, 1.6); sc.look(mode, true); sc.update(1 / 60, 0); sc.group.updateMatrixWorld(true); for (const l of keys) l.shadow.updateMatrices(l); };
    for (const sectionId of ids) {
      enter('section', { sectionId });
      const s = m.sectionById[sectionId];
      // 빛이 닿는 좌석(원뿔 · 거리 안)은 두 지도에 다 든다. 첫째 지도는 의자 그늘이 읽히게 한 칸이 5cm 안쪽이다
      const lost = keys.map((l) => {
        const cam = l.shadow.camera, axis = l.target.position.clone().sub(l.position);
        let n = 0;
        s.rows.forEach((count, row) => { for (let k = 0; k < count; k++) {
          const p = new THREE.Vector3(...m.seatPosition(sectionId, row, k)), d = p.clone().sub(l.position);
          if (d.length() < l.distance && axis.angleTo(d) < l.angle && p.project(cam).toArray().some((v) => Math.abs(v) > 1)) n++;
        } });
        return n;
      });
      assert.deepEqual(lost, [0, 0], `${venue} ${sectionId}: 지도 밖 좌석`);
      // 첫째 탑은 여섯 가운데 그 구역에 실제로 가장 센 빛이다(그늘 탑 1.5배 · 나머지 0.6배는 빼고 견준다) — 약한 탑이 뽑히면 구역이 어두워진다. 잠실은 더 센 탑이 제 쪽 지붕에 가려 밀려나므로 뺀다
      const power = (l) => { const d = new THREE.Vector3(...s.center).sub(l.position), D = d.length(), cone = Math.cos(l.target.position.clone().sub(l.position).angleTo(d)); return (l.intensity / (l.castShadow ? 1.5 : 0.6)) * D ** -l.decay * Math.max(0, 1 - (D / l.distance) ** 4) ** 2 * THREE.MathUtils.smoothstep(cone, Math.cos(l.angle), Math.cos(l.angle * (1 - l.penumbra))); };
      if (venue === 'munhak') assert.ok(power(keys[0]) >= Math.max(...all.map(power)) * 0.999, `${venue} ${sectionId}: 더 센 탑이 있다`);
      // 같은 구역의 좌석으로 들어가도 그늘을 드리우는 탑이 그대로다
      const at = () => keys.map((l) => l.position.toArray().map(Math.round).join()), before = at();
      const [l] = keys, cell = (2 * Math.tan(l.shadow.camera.fov * Math.PI / 360) * l.position.distanceTo(new THREE.Vector3(...s.center))) / l.shadow.mapSize.x;
      assert.ok(cell < 0.05, `${venue} ${sectionId}: 지도 한 칸 ${cell}m`);
      enter('seat', { sectionId, row: s.rows.length >> 1, seat: s.rows[s.rows.length >> 1] >> 1 });
      assert.deepEqual(at(), before, `${venue} ${sectionId}: 좌석으로 들어가면 탑이 바뀐다`);
    }
    if (venue === 'jamsil') { // 지붕 위 탑이 코앞인 자리: 그 탑이 그늘 탑(1.5배)이 되면 의자가 하얗게 탄다
      for (const id of ['328', '407', '409', '411', '414', '415']) { // 외야는 뒤의 탑이 앞 잔디까지 바랜다
        enter('seat', { sectionId: id, row: 4, seat: 5 });
        for (const l of keys) assert.ok(l.position.distanceTo(new THREE.Vector3(...m.seatPosition(id, 4, 5))) > 60, `${id}: 코앞의 탑이 그늘 탑이다`);
      }
    }
    enter('overview');
    for (const l of keys) assert.ok(Math.abs(l.shadow.camera.fov - 54) < 0.01, '전체 보기의 지도는 좁은 원뿔 그대로다');
  }
});

test('잠실 좌석 시야: 제 지붕에 가린 탑의 빛은 막히고, 트인 탑의 빛은 그대로 온다', async () => {
  const m = buildVenueModel(BALLPARKS.find((p) => p.id === 'jamsil')), sc = await buildScene(m, { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
  const roof = [], lamps = [];
  let eave;
  sc.group.traverse((o) => {
    if (o.isSpotLight && o.userData.p) lamps.push(o);
    if (o.name !== 'steel') return;
    roof.push(o);
    const sh = { uniforms: {}, vertexShader: '', fragmentShader: '' };
    o.material.onBeforeCompile(sh);
    eave = sh.uniforms;
  });
  for (const o of roof) o.material.side = THREE.DoubleSide; // 밑면은 아래를 본다 — 한쪽 면으로만 재면 위에서 오는 빛이 뚫고 지나간다
  const enter = (mode, payload) => { if (payload) sc.view(mode, payload, 1.6); sc.look(mode, true); sc.update(1 / 60, 0); sc.group.updateMatrixWorld(true); };
  let wrong = 0, shut = 0, all = 0;
  for (const id of ['101', '104', '110', '118', '120', '205', '212', '317', '411']) {
    enter('seat', { sectionId: id, row: 4, seat: 9 });
    assert.equal(eave.uEaveOn.value, 1);
    const p = new THREE.Vector3(...m.seatPosition(id, 4, 9)).setY(m.seatPosition(id, 4, 9)[1] + 0.8);
    lamps.forEach((l, i) => {
      const e = eave.uEave.value[i], w = l.position.clone().sub(p), past = (-(w.x * e.x + w.z * e.y) * e.w) / Math.max(w.y, 0.01) - e.z;
      const hit = new THREE.Raycaster(l.position, w.clone().negate().normalize(), 2, w.length() - 0.5).intersectObjects(roof).length > 0;
      all++; shut += hit; wrong += hit !== past < 0;
    });
  }
  assert.ok(all > 8 && shut > 6, `가린 탑 ${shut} / ${all}`);
  assert.equal(wrong, 0, '지붕 모형과 식이 다르게 막는다');
  for (const mode of ['section', 'overview']) { enter(mode, mode === 'section' && { sectionId: '101' }); assert.equal(eave.uEaveOn.value, 0, `${mode} 는 그대로다`); }
  sc.dispose();
});

test('건너편 내야를 낮추고 외야를 올리는 몫은 잠실 좌석 시야(high)에만 걸리고, 의자 · 통로가 함께 바뀐다', async () => {
  for (const [id, quality, want] of [['jamsil', 'high', 1], ['jamsil', 'low', 0], ['gocheok', 'high', 0]]) {
    const m = buildVenueModel(BALLPARKS.find((p) => p.id === id)), sc = await buildScene(m, { quality, signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    const deep = new Set(), lib = THREE.ShaderLib.physical, first = m.sections.find((s) => s.kind === 'seats').id;
    let used = 0;
    sc.group.traverse((o) => {
      if (!o.material?.onBeforeCompile || o.material.isShaderMaterial) return;
      const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
      o.material.onBeforeCompile(sh);
      if (sh.uniforms.uDeep) { deep.add(sh.uniforms.uDeep); used += sh.vertexShader.includes('uDeep * smoothstep(40.0'); }
    });
    assert.ok(used >= 2 && deep.size === 1, `${id}: 식을 쓰는 재질 ${used} · 값 ${deep.size}`);
    for (const [mode, payload] of [['seat', { sectionId: first, row: 0, seat: 0 }], ['section', { sectionId: first }], ['overview', null]]) {
      if (payload) sc.view(mode, payload, 1.6);
      sc.look(mode, true); sc.update(1 / 60, 0);
      assert.equal([...deep][0].value, mode === 'seat' ? want : 0, `${id} ${quality} ${mode}`);
    }
    let boosted = 0, dulled = 0;
    sc.group.traverse((o) => {
      if (!o.material?.onBeforeCompile || o.material.isShaderMaterial) return;
      const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
      o.material.onBeforeCompile(sh);
      const on = sh.fragmentShader.includes('uKey[ i ]');
      boosted += on;
      if (/outgoingLight \/= [^;]*uEaveOn[^;]*;\n#include <opaque_fragment>/.test(sh.fragmentShader)) { dulled++; assert.equal(sh.uniforms.uEaveOn.value, 0, '구역 · 전체 보기의 반사는 그대로다'); }
      if (on) assert.match(sh.fragmentShader, /if \( directLight\.visible && dot\( geometryNormal[\s\S]*keyK = [^;]*uKey\[ i \] \*[^;]*;\s*keySpec = reflectedLight[\s\S]*RE_Direct\([^;]*;[^;]*if \( keyK > 1\.0 \) reflectedLight\.directSpecular = keySpec[^;]*;\n#endif\n\}/, '주광은 좌석 시야에만 올리고 반사광은 그대로다');
      if (sh.uniforms.uShadeOn) assert.ok(!on, '그라운드의 빛은 올리지 않는다');
    });
    assert.ok(boosted >= 3 && dulled >= 2, `주광 ${boosted} · 반사 ${dulled}`);
    if (id === 'jamsil') for (const s of m.sections.filter((x) => x.kind === 'seats')) assert.equal(m.seatPosition(s.id, 0, 0)[2] > -70, m.geo.sections[s.id].curve === 'infield', `${s.id}: z -70 이 내야와 외야를 가른다`);
    sc.dispose();
  }
});

test('잠실에서 먼 좌석으로 나는 동안 탑마다 주광 몫이 이어진다 — 그림자를 풀었다 거는 0.45초에 앞 의자와 벽이 번쩍이지 않는다', async () => {
  const m = buildVenueModel(BALLPARKS.find((p) => p.id === 'jamsil')), sc = await buildScene(m, { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
  const lib = THREE.ShaderLib.physical, lamps = [], keys = new Set();
  let steel = 0;
  assert.match(THREE.ShaderChunk.lights_fragment_begin, /getSpotLightInfo\([^;]*;\nif \( directLight\.visible && dot\( geometryNormal, directLight\.direction \) > 0\.0 \) \{[^}]*RE_Direct\([^;]*;\n\}/, '빛이 닿지 않는 등을 건너뛰는 조건이 three 의 조각에 끼워지지 않았다');
  sc.group.traverse((o) => {
    if (o.isSpotLight && o.userData.p) lamps.push(o);
    if (!o.material?.onBeforeCompile || o.material.isShaderMaterial) return;
    const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    o.material.onBeforeCompile(sh);
    if (!sh.uniforms.uKey) return;
    keys.add(sh.uniforms.uKey);
    if (o.material.customProgramCacheKey() === 'steel') { steel++; assert.ok(!sh.fragmentShader.includes('mix(1.0, 0.25,') && sh.fragmentShader.includes('outgoingLight /='), '난간 강철은 제 빛을 다 받고 번짐 문턱 아래로 묶인다'); }
    assert.doesNotMatch(sh.fragmentShader.match(/keyK = [^;]*uKey[^;]*;/)[0], /shadowIntensity/, '그림자 세기를 따르면 번쩍인다');
  });
  assert.ok(keys.size === 1 && steel);
  const [key] = keys, seat = (id) => ({ sectionId: id, row: 4, seat: 9 }), of = () => new Map(lamps.map((l, i) => [l.userData.p, key.value[i]]));
  let swaps = 0;
  for (const [from, to] of [['101', '120'], ['120', '411'], ['411', '104'], ['118', '101']]) {
    sc.view('seat', seat(from), 1.6); sc.look('seat', true); sc.update(1 / 60, 0);
    assert.deepEqual(key.value.map((v) => +v.toFixed(3)), lamps.map((l) => +l.castShadow), '자리에서는 그림자 탑 둘만 1');
    sc.view('seat', seat(to), 1.6); sc.look('seat');
    let was = of(), low = 1;
    const first = lamps.filter((l) => l.castShadow).map((l) => l.userData.p);
    for (let i = 0; i < 150; i++) {
      sc.update(1 / 60, 0);
      const now = of();
      for (const [p, v] of now) assert.ok(Math.abs(v - was.get(p)) < 0.06, `${from} → ${to} ${i}번째 장: ${was.get(p)} → ${v}`);
      was = now; low = Math.min(low, lamps[0].shadow.intensity);
    }
    assert.ok(low < 0.2, '그림자를 풀었다 거는 비행이다');
    swaps += lamps.some((l) => l.castShadow && !first.includes(l.userData.p));
    assert.deepEqual(key.value.map((v) => +v.toFixed(3)), lamps.map((l) => +l.castShadow));
  }
  assert.ok(swaps >= 2, `탑이 바뀐 비행 ${swaps}`);
  sc.dispose();
});

test('가로 화면 구역 보기: 내야 구역은 맨 앞줄이 화면 68% 에 온다 — 위층이 들어오고 아래 구역 이름과 겹치지 않는다', async () => {
  for (const venue of BALLPARKS) {
    const m = buildVenueModel(venue), sc = await buildScene(m, { quality: 'low', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    for (const s of m.sections.filter((x) => x.kind === 'seats' && m.geo.sections[x.id].curve === 'infield')) for (const aspect of [1.33, 1.6, 2.33]) {
      const v = sc.view('section', { sectionId: s.id }, aspect), cam = new THREE.PerspectiveCamera(v.fov, aspect, 0.1, 2000);
      cam.position.set(...v.position); cam.lookAt(...v.target); cam.updateMatrixWorld(true);
      const y = (row) => 0.5 - new THREE.Vector3(...m.seatPosition(s.id, row, Math.floor(s.rows[row] / 2))).project(cam).y / 2, low = y(0), top = y(s.rows.length - 1);
      assert.ok(low > 0.62 && low < (top < 0.2 ? 0.9 : 0.72) && top > 0.12, `${venue.id} ${s.id} 비율 ${aspect}: 앞줄 ${low.toFixed(2)} · 뒷줄 ${top.toFixed(2)}`);
    }
    sc.dispose();
  }
});

test('가로 화면 구역 보기: 내야 끝 구역도 모든 좌석이 의자 폭까지 화면 안에 있다 — 옆 패널이 열려도', async () => {
  const venue = BALLPARKS.find((v) => v.id === 'jamsil'), m = buildVenueModel(venue), sc = await buildScene(m, { quality: 'low', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
  for (const id of ['101', '120', '201', '224']) for (const [w, h, panel] of [[1440, 900, 0], [844, 390, 0], [1440, 900, 380], [1100, 800, 380]]) {
    const s = m.sectionById[id], clear = 1 - panel / w, v = sc.view('section', { sectionId: id }, w / h, clear), cam = new THREE.PerspectiveCamera(v.fov, w / h, 0.1, 2000);
    cam.position.set(...v.position); cam.lookAt(...v.target); cam.updateMatrixWorld(true);
    let far = 0;
    s.rows.forEach((n, r) => { for (const q of [0, n - 1]) { const [x, y, z] = m.seatPosition(id, r, q); for (const dx of [-0.25, 0.25]) for (const dz of [-0.25, 0.25]) for (const dy of [0, 0.88]) far = Math.max(far, Math.abs(new THREE.Vector3(x + dx, y + dy, z + dz).project(cam).x)); } });
    assert.ok(far < 0.985 * clear, `${id} ${w}x${h} 패널 ${panel}: 가장 바깥 의자 ${far.toFixed(3)} / ${clear.toFixed(3)}`);
  }
  sc.dispose();
});

test('구역 보기에서 파울 폴대가 고른 구역을 가르지 않는다', async () => {
  for (const venue of BALLPARKS) {
    const m = buildVenueModel(venue), sc = await buildScene(m, { quality: 'low', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    for (const s of m.sections.filter((x) => x.kind === 'seats')) for (const aspect of [1.33, 1.6, 1.78, 2.33, 0.5]) {
      const [px, py, pz] = sc.view('section', { sectionId: s.id }, aspect).position;
      let hid = 0;
      s.rows.forEach((count, row) => { for (let k = 0; k < count; k++) {
        const [x, y, z] = m.seatPosition(s.id, row, k);
        // 카메라에서 좌석(폭 0.5)까지의 줄이 폴대(반지름 0.14)와 겹치는가
        if (m.geo.foulPoles.some((f) => {
          const u = ((f.x - px) * (x - px) + (f.z - pz) * (z - pz)) / ((x - px) ** 2 + (z - pz) ** 2);
          return u > 0 && u < 1 && Math.hypot(px + u * (x - px) - f.x, pz + u * (z - pz) - f.z) < 0.14 + 0.25 * u && py + u * (y + 0.7 - py) < f.height;
        })) hid++;
      } });
      assert.ok(hid / s.seatCount <= 0.05, `${venue.id} ${s.id} 화면비 ${aspect}: 좌석의 ${Math.round((100 * hid) / s.seatCount)}% 가 폴대에 가린다`);
    }
  }
});

test('잠실 지붕 앞 테와 광고 띠는 폴을 지나 외야까지 끊기지 않고 낮아진다', async () => {
  const { m, sc, all } = await jamsil(), g = m.geo, U = g.tiers.find((x) => x.canopy), O = g.tiers.find((x) => x.curve === 'outfield'), y0 = O.back.y + 1.1;
  const pos = all(/^rim_ribbon$/)[0].geometry.attributes.position, uv = all(/^rim_ribbon$/)[0].geometry.attributes.uv, V = (i) => new THREE.Vector3().fromBufferAttribute(pos, i), sides = [[], []];
  for (let i = 0; i < pos.count; i += 6) {
    const P = [0, 1, 2, 3, 4, 5].map((k) => V(i + k)), lo = P.map((p, k) => [p, uv.getX(i + k), uv.getY(i + k)]).filter(([p]) => P.some((q) => q.distanceTo(p) > 1.5 && q.distanceTo(p) < 1.7 && q.y > p.y)).sort((a, b) => a[1] - b[1]);
    const [a, b] = [lo[0], lo.at(-1)], eye = new THREE.Vector3(0, 0, -60).sub(a[0]), right = new THREE.Vector3(eye.z, 0, -eye.x);
    assert.ok(right.dot(b[0].clone().sub(a[0])) > 0, '그라운드에서 보면 글자가 뒤집힌다');
    sides[+(a[0].x > 0)].push([a[0], b[0]]);
  }
  assert.equal(sides[0].length, sides[1].length);
  sc.group.updateMatrixWorld(true);
  const skin = all(/^(conc|steel|glow|face)$/).concat(all(/^rim_ribbon$/)), ray = new THREE.Raycaster(); let glow; sc.group.traverse((o) => { if (o.material?.customProgramCacheKey?.() === 'lens') glow = o; });
  for (const side of sides) {
    const ends = side.map(([a, b]) => (a.z > b.z ? [a, b] : [b, a])); // 폴 쪽은 z 가 줄어드는 차례로 놓인다
    ends.forEach(([, b], k) => { if (k + 1 < ends.length) { const near = Math.min(...ends[k + 1].map((p) => p.distanceTo(b)), ...ends[k + 1].map((p) => p.distanceTo(ends[k][0]))); assert.ok(near < 0.1, `띠가 ${k} 번째 뒤에서 ${near.toFixed(2)}m 끊긴다`); } });
    const ys = ends.map(([a]) => a.y); // 위층 뒷벽보다 높은 데서 외야 뒷벽 꼭대기까지, 되오르지 않고 한 칸에 0.5m 넘게 꺾이지 않는다
    assert.ok(ys[0] > U.back.y && Math.abs(ys.at(-1) - y0) < 0.01, `${ys[0]} ~ ${ys.at(-1)}`);
    ys.forEach((y, k) => { if (k) assert.ok(ys[k - 1] - y > -0.01 && ys[k - 1] - y < 0.6, `${k}: ${ys[k - 1]} → ${y}`); });
  }
  // 띠 위 0.8m 를 그라운드에서 보면 틈 안쪽의 벽이나 테에 막힌다 — 하늘이 비치면 테가 떠 보인다
  for (const side of sides) for (const [a, b] of side.slice(0, 48)) {
    const p = a.clone().lerp(b, 0.5), eye = new THREE.Vector3(0, 4, -20), v = p.clone().setY(p.y + 1.6 + (p.y > y0 + 0.05 ? 0.8 : 0.1)).sub(eye);
    ray.set(eye, v.clone().normalize()); ray.far = v.length() + 6;
    assert.ok(ray.intersectObjects([...skin, glow], false).length, `띠 위로 하늘이 비친다 ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
  }
});

test('잠실에는 실물 모형이 놓이고 옛 모양은 없다', async (t) => {
  const real = await jamsil();
  t.mock.method(console, 'warn', () => {});
  t.mock.method(TextDecoder.prototype, 'decode', () => { throw new Error('깨진 파일'); }); // 모형을 못 읽은 장면 = 옛 모양
  const old = await jamsil();
  t.mock.restoreAll();
  const names = ['rail_aisle.steel_dark', 'rail_front_low.steel_dark', 'bullpen_fence.steel_dark', 'net_mast.steel_dark', 'roof_girder.steel', 'roof_purlin.steel', 'roof_deck.steel', 'tower_head.steel', 'tower_head_outfield.steel', 'floodlight_far.lamp'];
  const g = real.m.geo, L = g.tiers.find((x) => x.id === 'L'), fw = L.bands[0].d[0] - 0.3, top = L.bands[0].y[0] + 0.75, [b] = L.bands, q = g.pointAt(L.curve, b.aisles[1], b.d[0] + 1.5 * L.rowDepth), l = g.lights.at(-1);
  const ring = (d) => { const P = Array.from({ length: 6001 }, (_, k) => g.pointAt('infield', k / 6000, d)); return (x, z) => P.some((p) => Math.hypot(p.x - x, p.z - z) < 0.08); };
  // 옛 모양의 꼭짓점이 놓이던 자리 [메시, 높이, 자리]
  const before = {
    '앞 난간': ['conc', top + 0.04, ring(fw + 0.15)],
    '통로 손잡이': ['steel', b.y[0] + L.rise + 0.95, (x, z) => Math.hypot(x - q.x, z - q.z) < 0.1],
    '그물 기둥': ['steel', top + 5.6, ring(fw - 0.1)],
    '불펜 난간': ['steel', 1.6, (x, z) => Math.hypot(Math.abs(x) - 40.3 * Math.SQRT1_2, z + 21.7 * Math.SQRT1_2) < 0.1],
    '조명탑 다리': ['steel', 0, (x, z) => Math.hypot(x - l.x, z - l.z) < 2],
  };
  const has = (sc, [name, y, near]) => { const p = sc.all(new RegExp(`^${name}$`))[0].geometry.attributes.position; for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - y) < 0.1 && near(p.getX(i), p.getZ(i))) return true; return false; };
  for (const [name, spot] of Object.entries(before)) {
    assert.ok(has(old, spot), `${name}: 옛 모양을 찾는 자리가 틀렸다`);
    assert.ok(!has(real, spot), `${name}: 옛 모양이 남았다`);
  }
  for (const n of names) {
    const re = new RegExp(`^${n.replace('.', '\\.')}$`);
    assert.ok(real.all(re).some((o) => o.count > 0), `${n} 이 없다`);
    assert.equal(old.all(re).length, 0);
  }
  // 그물 끝 기둥 둘은 통로 앞에 선다 — 좌석 앞에 서면 그 앞줄의 화면을 40% 까지 덮는다
  const ends = spots(real.all(/^net_mast\.steel_dark$/)[0]);
  assert.equal(ends.length, 2);
  for (const v of ends) assert.ok(b.aisles.some((a) => { const p = g.pointAt(L.curve, a, b.d[0] - 0.15); return Math.hypot(p.x - v.x, p.z - v.z) < 0.05; }), `기둥 ${v.x}, ${v.z}`);
  assert.deepEqual([real, old].map((x) => x.all(/^lamp_panel$/).length), [0, 1]);
  // 격자 탑의 머리를 뒤에서 보면 등갓 사이가 비친다(통짜 판이면 전체 보기에서 새까만 판이 좌석을 가린다)
  const [rack] = old.all(/^lamp_rack$/), dir = new THREE.Vector3(Math.sin(l.yaw), -Math.tan(0.36), Math.cos(l.yaw)).normalize();
  let hit = 0;
  for (let i = 0; i < 400; i++) {
    const u = ((i % 20) - 9.5) * 0.5, v = (Math.floor(i / 20) - 9.5) * 0.29;
    const from = new THREE.Vector3(l.x + u * Math.cos(l.yaw), l.height + v, l.z - u * Math.sin(l.yaw)).addScaledVector(dir, -8);
    hit += new THREE.Raycaster(from, dir, 0, 16).intersectObject(rack).length > 0;
  }
  assert.ok(hit > 100 && hit < 300, `탑 머리가 가리는 몫 ${hit / 400}`);
  // 조명탑 여섯: 지붕 위 넷, 외야 기둥 탑 둘과 그 광고판 넷. 전체 보기의 그늘은 외야 탑이 맡는다(지붕 위 탑이 맡으면 제 지붕 그늘이 내야를 가른다)
  assert.deepEqual([/^tower_head\.steel$/, /^tower_head_outfield\.steel$/].map((re) => real.all(re)[0].count), [4, 2]);
  assert.equal(real.all(/^tower_board$/)[0].geometry.attributes.position.count, 4 * 4);
  real.sc.look('overview', true); real.sc.update(1 / 60, 0);
  const keys = []; real.sc.group.traverse((o) => { if (o.isSpotLight && o.castShadow && o.userData.p) keys.push(o.position); });
  assert.equal(keys.length, 2);
  for (const p of keys) assert.ok(g.lights.slice(4).some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 0.1), `그늘 등 ${p.x} ${p.z}`);
  // 의자: 스치는 각의 반사도 함께 줄인다(빼면 맞은편 탑 빛이 등판을 하얗게 덮는다)
  const lib = THREE.ShaderLib.physical, sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  real.all(/^seat_folded\.seat_plastic$/)[0].material.onBeforeCompile(sh);
  assert.match(sh.fragmentShader, /specularF90 \*= gloss/);
  // 번짐(빛무리)은 모형 램프 높이에서 난다
  const lamps = spots(real.all(/^floodlight_far\.lamp$/)[0]);
  const halos = [];
  real.sc.group.traverse((o) => { if (o.isPoints && o.geometry.attributes.facing) halos.push(...Array.from({ length: g.lights.length }, (_, i) => new THREE.Vector3().fromBufferAttribute(o.geometry.attributes.position, i))); });
  assert.equal(halos.length, g.lights.length * 2); // 작은 것 · 큰 것
  for (const h of halos) {
    const ys = lamps.filter((p) => Math.hypot(p.x - h.x, p.z - h.z) < 12).map((p) => p.y), mid = (Math.min(...ys) + Math.max(...ys)) / 2;
    assert.ok(Math.abs(h.y - mid) < 0.6, `램프 ${mid} · 빛무리 ${h.y}`);
  }
  // 1층 윗단(201~224) · 2층(301~330) 끝 두 줄에서 홈 · 마운드 · 담장 · 전광판까지 보 · 도리 · 골판 · 기구 · 기둥이 하나도 걸리지 않는다
  const U = g.tiers.find((x) => x.canopy), wood = [...real.all(/^roof_/), ...real.all(/^(truss|conc|steel)$/)], ray = new THREE.Raycaster();
  assert.equal(wood.length, 6);
  real.sc.group.updateMatrixWorld(true);
  const upper = real.m.sections.filter((s) => /^[23]\d\d$/.test(s.id));
  assert.equal(upper.length, 54);
  // 끝 열 뒤 1.6m 높이(3루 쪽 곧은 98m): 8m 마다 기둥이 서고 그 사이는 0.9m 들어간 어두운 틈이다
  const depth = Array.from({ length: 300 }, (_, k) => {
    const [a, b] = [-2, 2].map((d) => { const p = g.pointAt('infield', 0.07 + k * 0.00125, U.back.d + d); return new THREE.Vector3(p.x, U.back.y + 1.6, p.z); });
    ray.set(a, b.sub(a).normalize()); ray.far = 4;
    return ray.intersectObjects(wood, false)[0]?.distance - 2;
  });
  const post = depth.map((d) => Math.abs(d + 0.04) < 0.02), n = post.filter((x, k) => x && !post[k - 1]).length;
  assert.ok(n >= 11 && n <= 13, `기둥 ${n}`);
  assert.ok(depth.filter((d) => Math.abs(d - 0.9) < 0.05).length > 240, '기둥 사이가 틈이 아니다');
  // 기둥 줄에서 바닥부터 밑면(3.3m)까지 빈 높이가 없다 — 보 모형이 있으면 보가 기둥에 꽂히고, 없으면 기둥이 밑면에 닿는다
  const mid = post.indexOf(true, 60) + 1;
  for (const [name, sc] of [['모형', real], ['옛 모양', old]]) {
    const solid = [...sc.all(/^roof_/), ...sc.all(/^(truss|conc|steel)$/)];
    sc.sc.group.updateMatrixWorld(true);
    for (let y = 1.2; y < 3.3; y += 0.1) {
      const [a, b] = [-2, 0.8].map((d) => { const p = g.pointAt('infield', 0.07 + mid * 0.00125, U.back.d + d); return new THREE.Vector3(p.x, U.back.y + y, p.z); });
      ray.set(a, b.clone().sub(a).normalize()); ray.far = a.distanceTo(b);
      assert.ok(ray.intersectObjects(solid, false).length, `${name}: 기둥 자리 ${y.toFixed(1)}m 높이가 비었다`);
    }
  }
  for (const s of upper) for (const row of [s.rows.length - 2, s.rows.length - 1]) for (const seat of [0, s.rows[row] - 1]) {
    const eye = new THREE.Vector3(...real.m.seatPosition(s.id, row, seat));
    eye.y += 1.15;
    for (const to of [[0, 1, 0], [0, 1.5, -18.4], [-70, 2, -70], [0, 4, -120], [70, 2, -70], [0, 20, -130]]) {
      const v = new THREE.Vector3(...to).sub(eye);
      ray.set(eye, v.clone().normalize()); ray.far = Math.min(v.length(), 30); // 지붕 앞 끝까지는 11m. 2층 바닥보다 낮은 것은 지붕이 아니다(폴 옆 끝자리는 외야 벽이 가린다)
      const hit = ray.intersectObjects(wood, false)[0];
      assert.ok(!hit || hit.point.y < U.back.y, `${s.id} ${row + 1}열에서 ${to} 가 ${hit?.object.name} 에 가린다(${hit?.distance.toFixed(1)}m)`);
    }
  }
  // 지붕 밑 것들의 셰이더는 스포트마다 빛을 더하기 전에 지붕 위에서 오는 몫을 뺀다(잠실의 탑은 지붕 바로 위다)
  for (const o of [real.all(/^roof_deck\.steel$/)[0], real.all(/^truss$/)[0], old.all(/^truss$/)[0]]) {
    const lib = THREE.ShaderLib.physical, sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    o.material.onBeforeCompile(sh);
    assert.match(sh.fragmentShader, /getSpotLightInfo[^}]*directLight\.color \*= [^;]*(vUnder|viewMatrix\)\.y)[^}]*RE_Direct\(/, o.name);
    assert.ok(!/roof_/.test(o.name) || /vUnder = /.test(sh.vertexShader));
  }
  // 관람석 쪽 재질은 모두 탑의 가까움을 60m 에서 멈춘다 — 하나라도 빠지면 코앞의 탑에 그것만 하얗게 탄다. 빠져도 되는 것은 그라운드 · 외벽 · 광고판 · 폴 · 전광판 · 그물뿐이다
  {
    const lib = THREE.ShaderLib.physical, bare = [], shine = [];
    real.sc.group.traverse((o) => { for (const mat of [o.material ?? []].flat()) if (mat.isMeshStandardMaterial) {
      const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
      mat.onBeforeCompile(sh);
      if (/material\.specularF90 \*= uGloss;/.test(sh.fragmentShader) && sh.uniforms.uGloss.value === 0.05) shine.push(o.name);
      if (!/directLight\.color \*= pow\( min\( 1\.0, length\( spotLight\.position - geometryPosition \) \/ 60\.0 \), spotLight\.decay \);[^}]*RE_Direct\(/.test(sh.fragmentShader)) bare.push(o.name === 'block_plate' ? o.name : mat.map ? 'map' : mat.color.getHexString());
    } });
    assert.deepEqual([...new Set(bare)].sort(), ['d3d3d3', 'map']); // 폴도 흰 그림을 쓴다
    assert.ok(shine.includes('dugout_edge.steel'), '더그아웃 지붕 앞 테는 번지지 않는 칠');
    assert.ok(shine.includes('board_frame'), '짙은 칠의 반사를 끈다 — 켜 두면 백스크린과 더그아웃 지붕이 회색으로 뜬다');
  }
  // 1 · 2 · 3루 베이스와 홈플레이트는 번짐 문턱을 넘지 않는 흰색(0.26)으로 짙은 칠 메시에 있다
  {
    const { position: p, color: c } = real.sc.group.getObjectByName('board_frame').geometry.attributes;
    for (const [x, z] of [[19.397, -19.397], [0, -38.795], [-19.397, -19.397], [0, 0]]) {
      const v = []; for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i) - x, p.getZ(i) - z) < 0.31 && p.getY(i) < 0.1) v.push(c.getX(i));
      assert.ok(v.length > 5 && v.every((r) => Math.abs(r - 0.26) < 1e-3), `${x}, ${z}: ${v.length} · ${Math.max(...v)}`);
    }
  }
  // 지붕 위 탑의 다리: 모형의 기둥은 틀 밑에서 끊기고, 스스로 밝은 격자가 틀 밑에서 지붕 속(윗면 0.5m 안)까지 내려가 등이 떠 보이지 않는다
  const heads = real.all(/^tower_head\.steel$/)[0], stand = new THREE.Matrix4(), foot = new THREE.Vector3(), hp = heads.geometry.attributes.position;
  let lens; real.sc.group.traverse((o) => { if (o.material?.customProgramCacheKey?.() === 'lens') lens = o; });
  for (let i = 0; i < hp.count; i++) if (Math.abs(hp.getX(i)) < 0.19) assert.ok(hp.getY(i) > -5.2, '가운데 기둥이 남았다');
  for (let k = 0; k < heads.count; k++) {
    heads.getMatrixAt(k, stand); stand.invert();
    for (const x of [-6.82, 0, 6.82]) {
      let lo = 0, hi = -9, dim = 9; const { position: q, color: c } = lens.geometry.attributes;
      for (let i = 0; i < q.count; i++) { foot.fromBufferAttribute(q, i).applyMatrix4(stand); if (Math.hypot(foot.x - x, foot.z + 0.45) < 0.9 && foot.y < 0 && foot.y > -9) { lo = Math.min(lo, foot.y); hi = Math.max(hi, foot.y); dim = Math.min(dim, c.getY(i)); } }
      assert.ok(hi > -1.55 && lo < -7.2 && lo > -7.45, `탑 ${k} 다리 ${x}: ${hi} ~ ${lo}`); // 지붕 윗면은 -7.2
      assert.ok(dim >= 0.28, `탑 ${k} 다리 ${x} 밝기 ${dim}`);
    }
  }
  // 탑의 빛 원뿔은 지붕 윗면보다 아래로 내려오지 않는다
  let cone, on; real.sc.group.traverse((o) => { if (o.material?.isShaderMaterial && o.material.uniforms.uLid) { cone = o.material; on = o.geometry.attributes; } });
  assert.ok(Math.abs(cone.uniforms.uLid.value - (U.canopy.y + 2.8)) < 1e-6);
  for (let i = 0; i < on.uv.count; i++) assert.equal(on.uv.getX(i), +(on.position.getZ(i) > -90), '지붕 위 탑 넷의 원뿔만 끊는다');
  // 지붕보는 지붕 밑 뼈대처럼 가까이 볼 때만
  const girder = real.all(/^roof_girder\.steel$/)[0], seen = () => { let o = girder; while (o) { if (!o.visible) return false; o = o.parent; } return true; };
  real.sc.look('overview', true); assert.equal(seen(), false);
  real.sc.view('section', { sectionId: '120' }, 1.6); real.sc.look('section', true); assert.equal(seen(), true);
});

test('잠실 내야 구역마다 번호판이 하나씩 벽과 난간 높이 안에 붙고, 글자가 바로 읽힌다', async () => {
  const { m, sc } = await jamsil(), g = m.geo, plate = sc.group.getObjectByName('block_plate'), p = plate.geometry.attributes.position, n = plate.geometry.attributes.normal, uv = plate.geometry.attributes.uv;
  const list = m.sections.filter((s) => s.kind === 'seats' && g.sections[s.id].curve === 'infield');
  assert.equal(p.count, list.length * 12);
  const V = (a, i) => new THREE.Vector3().fromBufferAttribute(a, i);
  list.forEach((s, k) => {
    const sh = g.sections[s.id], b = g.tiers.find((t) => t.id === sh.tier).bands[sh.band], P = Array.from({ length: 12 }, (_, i) => V(p, k * 12 + i)), box = new THREE.Box3().setFromPoints(P), c = box.getCenter(new THREE.Vector3());
    assert.ok(box.min.y > b.y[0] && box.max.y < b.y[0] + (sh.band ? 0.95 : 0.76), `${s.id} 높이 ${box.min.y - b.y[0]}~${box.max.y - b.y[0]}`);
    // 이 구역의 첫 줄 옆이고 다른 구역 좌석보다 가깝다. 어느 좌석과도 겹치지 않는다
    const near = (id) => Math.min(...Array.from({ length: m.sectionById[id].rows[0] }, (_, q) => { const [x, , z] = m.seatPosition(id, 0, q); return Math.hypot(x - c.x, z - c.z); }));
    const mine = near(s.id);
    assert.ok(mine > 0.45 && mine < 1.6, `${s.id} 첫 줄에서 ${mine}m`);
    for (const o of list) if (o !== s && g.sections[o.id].tier === sh.tier && g.sections[o.id].band === sh.band) assert.ok(near(o.id) > mine, `${s.id} 판이 ${o.id} 에 더 가깝다`);
    // 유리에 붙는 판은 통로 자리(유리가 없는 칸)를 피한다
    if (sh.band) for (const a of b.aisles) { const q = g.pointAt(sh.curve, a, b.d[0]); assert.ok(Math.hypot(q.x - c.x, q.z - c.z) > 1.4, `${s.id} 통로에서 ${Math.hypot(q.x - c.x, q.z - c.z)}`); }
    // 앞면: 1층 앞 · 2층은 좌석을 보고, 유리는 그라운드 쪽을 본다. 보는 이의 오른쪽으로 u 가 커진다
    const N = V(n, k * 12), q = g.pointAt(sh.curve, sh.t[+(sh.t[0] + sh.t[1] < 1)], 0), right = new THREE.Vector3(N.z, 0, -N.x);
    assert.ok((N.x * q.nx + N.z * q.nz) * (sh.band ? -1 : 1) > 0.9, `${s.id} 보는 쪽 ${(N.x * q.nx + N.z * q.nz).toFixed(2)}`);
    for (let i = 1; i < 6; i++) { const du = uv.getX(k * 12 + i) - uv.getX(k * 12), dr = V(p, k * 12 + i).sub(P[0]).dot(right); assert.ok(du * dr >= 0 && (Math.abs(dr) < 0.1) === (Math.abs(du) < 0.01), `${s.id} 글자가 뒤집혔다`); }
  });
});

test('잠실 불펜은 더그아웃과 앞벽 사이에 꼭 맞고, 1층 어느 자리에서도 울타리가 내야와 파울선에 선 선수를 가리지 않는다', async () => {
  const { m, sc } = await jamsil(), g = m.geo, h = Math.SQRT1_2;
  const uv = (x, z) => [(Math.abs(x) - z) * h, (Math.abs(x) + z) * h];
  // 불펜 안(파울선에서 10m)에서 바깥으로 쏘아 처음 닿는 면까지 — 1m 높이는 앞벽 완충재, 0.44m 는 긴 의자
  const solids = []; sc.group.updateMatrixWorld(true); sc.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && ![o.material].flat()[0].transparent) solids.push(o); });
  const face = (k, a, y) => 10 + new THREE.Raycaster(new THREE.Vector3(k * h * (a + 10), y, h * (10 - a)), new THREE.Vector3(k * h, 0, h), 0, 9).intersectObjects(solids, false)[0]?.distance;
  for (const k of [-1, 1]) {
    const wall = (a) => PEN.wall[0] + ((a - PEN.a[0]) / (PEN.a[1] - PEN.a[0])) * (PEN.wall[1] - PEN.wall[0]);
    for (const a of [PEN.a[0] + 0.3, 35, PEN.a[1] - 0.3]) { const o = face(k, a, 1); assert.ok(Math.abs(o - wall(a)) < 0.05, `along ${a} 앞벽 ${o}, 불펜 끝 ${wall(a)}`); }
    const back = wall(35) - face(k, 35, 0.44) - 0.36; // 의자 깊이 0.36
    assert.ok(back > -0.02 && back < 0.06, `긴 의자가 앞벽에서 ${back}m`);
    for (const d of g.dugouts) for (const t of d.t) { const p = g.pointAt('infield', t, -1.9); if (p.x * k > 0) assert.ok(uv(p.x, p.z)[0] < PEN.a[0] - 0.8, `더그아웃 끝 ${uv(p.x, p.z)[0]}`); }
  }
  // 투수판에서 홈플레이트까지 18.44m, 모두 울타리와 벽 사이
  PEN.rubber.forEach((r, i) => assert.ok(Math.abs(Math.hypot(PEN.plate[i][0] - r[0], PEN.plate[i][1] - r[1]) - 18.44) < 0.1));
  for (const [a, o] of [...PEN.rubber, ...PEN.plate]) { const w = PEN.wall[0] + ((a - PEN.a[0]) / (PEN.a[1] - PEN.a[0])) * (PEN.wall[1] - PEN.wall[0]); assert.ok(a > PEN.a[0] + 2 && a < PEN.a[1] - 2 && o > PEN.off + 0.5 && o < w - 0.5, `${a}, ${o}`); }
  // 눈(1.2m)에서 선수의 가슴(1m)을 보는 시선은 울타리(1.62m) 위로 지난다. 먼 파울선의 바닥은 홈 뒤 앞줄에서 덮개에 조금 걸린다
  const T = [[0, 0], [19.4, -19.4], [0, -38.8], [-19.4, -19.4], [0, -18.44], ...[10, 30, 50, 70, 90].flatMap((r) => [[r * h, -r * h], [-r * h, -r * h]])];
  let low = Infinity;
  for (const s of m.sections) { if (g.sections[s.id].tier !== 'L') continue; for (let r = 0; r < s.rows.length; r++) for (let q = 0; q < s.rows[r]; q += 3) {
    const e = m.seatPosition(s.id, r, q), [ea, eo] = uv(e[0], e[2]), k = Math.sign(e[0]);
    for (const [x, z] of T) {
      const ta = (k * x - z) * h, to = (k * x + z) * h;
      if (to >= PEN.off || eo <= PEN.off) continue;
      const f = (eo - PEN.off) / (eo - to), a = ea + (ta - ea) * f;
      if (a > PEN.a[0] && a < PEN.a[1]) low = Math.min(low, e[1] + 1.2 + (1 - e[1] - 1.2) * f);
    }
  } }
  assert.ok(low > 1.62, `울타리 자리에서 시선 높이 ${low}`);
});

test('잠실 앞벽 광고는 더그아웃과 불펜에 걸치지 않고, 그라운드에서 바로 읽힌다', async () => {
  const { m, sc } = await jamsil(), g = m.geo;
  let ad; sc.group.traverse((o) => { if (o.material?.polygonOffsetUnits === -2 && o.material.roughness === 0.5) ad = o; });
  const { position: p, uv } = ad.geometry.attributes, near = Array.from({ length: 4001 }, (_, i) => ({ t: i / 4000, ...g.pointAt('infield', i / 4000, g.tiers.find((x) => x.id === 'L').bands[0].d[0] - 0.34) }));
  // 비우는 자리: 불펜 끝 벽부터 더그아웃의 홈 쪽 끝까지
  const pole = (k) => near.reduce((a, b) => { const e = (q) => Math.hypot(q.x - k * Math.SQRT1_2 * (PEN.a[1] + PEN.wall[1]), q.z - Math.SQRT1_2 * (PEN.wall[1] - PEN.a[1])); return e(b) < e(a) ? b : a; }), [d0, d1] = g.dugouts;
  const shut = [[pole(-1), d0.t[1]], [d1.t[0], pole(1)]].map((r) => r.map((q) => q.t ?? q));
  let quads = 0;
  for (let i = 0; i < p.count; i += 6) {
    const on = [0, 1, 2, 3, 4, 5].map((k) => near.find((q) => Math.hypot(q.x - p.getX(i + k), q.z - p.getZ(i + k)) < 0.05));
    if (on.includes(undefined)) continue; // 외야 담장의 판
    quads++;
    for (const { t } of on) for (const [a, b] of shut) assert.ok(t < a || t > b, `가리는 자리에 걸친 판 ${t}`);
    const [a, b] = [0, 1, 2, 3, 4, 5].sort((x, y) => uv.getX(i + x) - uv.getX(i + y)).filter((_, k) => k === 0 || k === 5).map((k) => on[k]); // 그림의 왼쪽 끝 · 오른쪽 끝
    assert.ok((b.x - a.x) * -a.nz + (b.z - a.z) * a.nx > 0, '글자가 뒤집혔다');
  }
  assert.equal(quads, 14 * 5);
});

test('잠실 전광판은 외야 조명탑 광고판과 겹쳐 보이지 않고, 어느 외야 좌석의 머리에도 닿지 않는다', async () => {
  const { m, sc } = await jamsil();
  sc.group.updateMatrixWorld(true);
  const pts = (o) => { const p = o.geometry.attributes.position; return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)); };
  const s = m.geo.scoreboard, frame = pts(sc.group.getObjectByName('board_frame')).filter((p) => p.z < s.z + 1 && p.y > s.y - 2), ads = pts(sc.group.getObjectByName('tower_board'));
  // 홈 뒤 · 두 폴 쪽 자리에서 본 방위각: 광고판 넷이 모두 전광판의 왼쪽이거나 오른쪽
  for (const id of ['110', '111', '101', '120', '201', '224', '315']) {
    const [x, , z] = m.seatPosition(id, 4, 11), mid = Math.atan2(s.x - x, z - s.z), az = (p) => Math.atan2(Math.sin(Math.atan2(p.x - x, z - p.z) - mid), Math.cos(Math.atan2(p.x - x, z - p.z) - mid));
    const f = frame.map(az), lo = Math.min(...f), hi = Math.max(...f);
    for (let i = 0; i < ads.length; i += 4) { const a = ads.slice(i, i + 4).map(az); assert.ok(Math.max(...a) < lo - 0.03 || Math.min(...a) > hi + 0.03, `${id}: 광고판 ${i / 4} 이 전광판에 겹친다`); }
  }
  // 백스크린의 검은 면은 마지막 열 뒤에서야 선다 — 비탈 중간에 서면 411 · 412 구역 뒷줄의 옆을 막는다
  const b = m.geo.backscreen, black = sc.group.getObjectByName('board_frame');
  for (const t of [b.t[0] + 0.002, 0.5, b.t[1] - 0.002]) {
    const p = m.geo.pointAt('outfield', t, 0.7), hit = new THREE.Raycaster(new THREE.Vector3(p.x, b.y + 0.7, p.z), new THREE.Vector3(p.nx, 0, p.nz).normalize()).intersectObject(black)[0];
    assert.ok(hit && Math.abs(hit.distance + 0.7 - b.d[1]) < 0.1, `t ${t}: 검은 면까지 ${hit?.distance + 0.7}m`);
  }
  // 홈 뒤 · 두 폴 쪽 자리의 눈에서 화면 아래 모서리의 세 점까지, 백스크린의 검은 벽과 외야 뒷벽 어느 것도 앞을 막지 않는다
  const solid = []; sc.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !o.material.transparent && o.geometry.attributes.position.count > 3000) solid.push(o); });
  for (const id of ['110', '101', '120', '215']) for (const e of [-0.48, 0, 0.48]) {
    const q = m.seatPosition(id, 0, 5), eye = new THREE.Vector3(q[0], q[1] + 1.15, q[2]), at = new THREE.Vector3(s.x + e * s.width * Math.cos(s.yaw), s.y + 0.1, s.z - e * s.width * Math.sin(s.yaw)), far = eye.distanceTo(at);
    const hit = new THREE.Raycaster(eye, at.sub(eye).normalize(), 60, far - 1.5).intersectObjects(solid)[0];
    assert.ok(!hit, `${id}: 전광판 화면 아래쪽이 가린다(${hit?.object.name} y ${hit?.point.y.toFixed(1)})`);
  }
  const box = new THREE.Box3().setFromPoints(frame).expandByScalar(0.3);
  for (const o of m.sections) if (m.geo.sections[o.id].curve === 'outfield') o.rows.forEach((n, r) => { for (let q = 0; q < n; q++) { const [x, y, z] = m.seatPosition(o.id, r, q); assert.ok(!box.containsPoint(new THREE.Vector3(x, y + 1.7, z)), `${o.id} ${r + 1}열`); } });
});

test('잠실 외야는 폴 쪽으로 갈수록 끝 줄이 높고, 좌석 · 통로 계단이 단에 붙어 있다. 다른 구장은 줄마다 높이가 같다', async () => {
  for (const p of BALLPARKS.filter((x) => x.id !== 'jamsil')) {
    const m = buildVenueModel(p);
    for (const s of m.sections) if (s.rows) { const { y } = m.geo.sections[s.id]; assert.equal(m.seatPosition(s.id, 0, 0)[1], Math.fround(y[0])); s.rows.forEach((n, r) => { if (n) assert.equal(m.seatPosition(s.id, r, 0)[1], m.seatPosition(s.id, r, n - 1)[1], `${p.id} ${s.id} ${r}`); }); }
    assert.equal(m.geo.lift('outfield', 0, 30, 30), 0);
  }
  const { m, sc } = await jamsil(), of = m.geo.tiers.find((t) => t.id === 'OF'), last = (id) => m.seatPosition(id, 16, 0)[1], ids = m.sections.filter((s) => m.geo.sections[s.id].tier === 'OF').map((s) => s.id);
  assert.deepEqual([ids.length, ids.reduce((n, id) => n + m.sectionById[id].seatCount, 0)], [22, 5668]);
  assert.ok(last('401') > 12.2 && last('422') > 12.2, `폴 옆 끝 줄 ${last('401')} ${last('422')}`);
  for (const id of ['408', '411', '412', '415']) assert.ok(Math.abs(last(id) - of.back.y) < 1e-4, `${id}: 가운데는 그대로`);
  for (const id of ids) assert.ok(Math.abs(m.seatPosition(id, 0, 0)[1] - of.bands[0].y[0]) < 1e-4, `${id}: 첫 줄은 그대로`);
  // 좌석마다 바로 밑 바닥까지
  sc.group.updateMatrixWorld(true);
  const solid = []; sc.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.visible && o.geometry.attributes.position.count > 3000 && o.material.side !== undefined && !o.material.transparent) solid.push(o); });
  const down = new THREE.Vector3(0, -1, 0);
  for (const id of ['401', '404', '411', '419', '422']) for (const r of [0, 5, 11, 16]) for (const q of [0, m.sectionById[id].rows[r] - 1]) {
    const [x, y, z] = m.seatPosition(id, r, q), hit = new THREE.Raycaster(new THREE.Vector3(x, y + 0.3, z), down, 0, 3).intersectObjects(solid)[0];
    assert.ok(hit && Math.abs(hit.point.y - y) < 0.04, `${id} ${r + 1}열 ${q + 1}번: 바닥까지 ${hit && y - hit.point.y}`);
  }
  // 출입구 머리는 어느 통로에서나 셋째 줄 바닥 위 0.9m
  const b = of.bands[0]; let heads = 0;
  b.aisles.forEach((t, ai) => {
    const r0 = vomitoryRow(of.rows, of.rise, ai); if (r0 < 0) return;
    const d = b.d[0] + (r0 + 3) * of.rowDepth - 0.3, y = b.y[0] + (r0 + 2) * of.rise, p = m.geo.pointAt('outfield', t, d), floor = y + m.geo.lift('outfield', t, d, y);
    const hit = new THREE.Raycaster(new THREE.Vector3(p.x, floor + 2.5, p.z), down, 0, 3).intersectObjects(solid)[0];
    assert.ok(hit && Math.abs(hit.point.y - floor - 0.9) < 0.02, `${ai}번 통로 출입구 머리: 바닥 위 ${hit && hit.point.y - floor}m`); heads++;
  });
  assert.ok(heads > 8, `출입구 ${heads}`);
});

test('잠실 둘레: 나무 · 가로등은 묶음 두셋이고 구장과 올림픽로 차로에 서지 않는다. 다른 구장은 나무만 한두 묶음이다', async () => {
  for (const [id, quality, n] of [['jamsil', 'high', 3], ['jamsil', 'low', 2], ['suwon', 'high', 2], ['suwon', 'low', 1]]) {
    const sc = await buildScene(buildVenueModel(BALLPARKS.find((p) => p.id === id)), { quality, signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    const found = []; sc.group.traverse((o) => { if (['trees', 'lamp_posts'].includes(o.name)) found.push(o); });
    assert.equal(found.length, n, id);
    for (const o of found) assert.ok(o.geometry.attributes.normal, `${o.name} 법선이 없으면 맞닿는 곳의 어둠이 통째로 까맣게 칠한다`);
    const tris = found.reduce((a, o) => a + ((o.geometry.index ?? o.geometry.attributes.position).count / 3) * o.count, 0);
    assert.ok(tris < (quality === 'high' ? 1e5 : 4e4), `${id} ${quality} 둘레 삼각형 ${tris}`);
    if (id !== 'jamsil') continue; // 자리는 지어낸 거리 시험이 본다
    const m = new THREE.Matrix4(), p = new THREE.Vector3();
    for (const o of found) for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m); p.setFromMatrixPosition(m);
      assert.ok(Math.hypot(p.x - 1, p.z + 45) > 85, `${o.name} ${i} 구장 안 ${p.x} ${p.z}`);
      const across = (p.x + 137) * 0.4650 + (p.z + 130) * 0.8853; // 올림픽로 상행 차로 가운데에서 비낀 거리(x −137~−19)
      if (p.x > -137 && p.x < -19) assert.ok(Math.abs(across) > 8, `${o.name} ${i} 차로 위 ${p.x} ${p.z}`);
    }
  }
});

test('도시 건물: 잠실은 바닥이 길에 걸치지 않고, 다른 구장의 건물과 창 불빛은 제자리다', async () => {
  const { jamsilRoad, jamsilBlocks } = await import('../src/three/jamsil-around.js');
  const city = async (id, quality) => {
    const sc = await buildScene(buildVenueModel(BALLPARKS.find((p) => p.id === id)), { quality, signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    let blocks, dots; sc.group.traverse((o) => { if (o.name === 'city_blocks') blocks = o; else if (o.isPoints && o.geometry.attributes.aux?.count > (dots?.count ?? 0)) dots = o.geometry.attributes.position; });
    // 덧댄 토막(단차 · 옥상 계단실)은 바닥보다 위(y > 0)에 두고 원래 상자 뒤에 몰아 둔다 — 자리를 지키는 것은 원래 상자다
    const at = [...blocks.instanceMatrix.array], n = Array.from({ length: blocks.count }, (_, i) => at[i * 16 + 13]).filter((y) => y === 0).length;
    assert.ok(at.slice(0, n * 16).every((y, i) => i % 16 !== 13 || y === 0));
    return { blocks, dots, base: at.slice(0, n * 16) };
  };
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  for (const quality of ['high', 'low']) {
    const { blocks, dots, base } = await city('jamsil', quality), n = base.length / 16 - jamsilBlocks.length; // 끝의 이웃 건물은 단지 안 제자리에 선다
    assert.ok(n > (quality === 'high' ? 3200 : 20), `${quality} 도시 건물 ${n}`);
    for (let i = 0; i < n; i++) {
      blocks.getMatrixAt(i, m);
      for (const u of [-0.5, 0.5]) for (const v of [-0.5, 0.5]) { p.set(u, 0, v).applyMatrix4(m); assert.ok(!jamsilRoad(p.x, p.z), `${quality} ${i} 가 길에 걸친다 ${p.x} ${p.z}`); }
    }
    for (let i = 0; i < dots.count; i += 7) assert.ok(!jamsilRoad(dots.getX(i), dots.getZ(i)), `${quality} 길 위의 창 불빛 ${i}`);
    // 구역 → 좌석 비행에서 창이 한 장에 툭 바뀌지 않는다: uSeat 는 섞는 몫으로만 쓰고 문턱(step · 비교)에 넣지 않는다
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; blocks.material.onBeforeCompile(sh);
    const body = sh.fragmentShader.replace(/\/\/.*|uniform float [^;]*uSeat;/g, ''), blends = body.match(/, uSeat\);|\+= uSeat \*/g);
    assert.ok(blends?.length >= 3); assert.equal(body.split(/\buSeat\b/).length - 1, blends.length);
  }
  // 판상형 아파트의 창 없는 옆면은 원래 건물의 긴 쪽을 따른다(덧댄 높은 토막은 정면이 옆면보다 좁아 제 크기로 정하면 뒤바뀐다). 항공 장애등은 어느 상자의 꼭대기 바로 위에 선다
  for (const id of ['sajik', 'daejeon']) {
    const { blocks, dots } = await city(id, 'high'), kind = blocks.geometry.attributes.aKind, long = new Map(), tops = [], q = new THREE.Quaternion(), s = new THREE.Vector3();
    let slabs = 0, red;
    for (let i = 0; i < blocks.count; i++) {
      blocks.getMatrixAt(i, m); m.decompose(p, q, s); tops.push([p.x, p.y + s.y, p.z]);
      if (p.y === 0) long.set(kind.getX(i), s.x >= s.z ? 0 : 0.25);
      if (kind.getY(i) < 0.5) { slabs++; assert.equal(kind.getY(i), long.get(kind.getX(i)), `${id} 토막 ${i}`); }
    }
    assert.ok(slabs > long.size * 0.02, `${id} 판상형 ${slabs} / ${long.size}`);
    blocks.parent.traverse((o) => { if (o.isPoints && o.geometry.attributes.aux && o.geometry.attributes.position !== dots && o.geometry.attributes.position.count < 400) red = o.geometry.attributes.position; });
    for (let i = 0; i < red.count; i++) assert.ok(tops.some(([x, y, z]) => Math.hypot(x - red.getX(i), z - red.getZ(i)) < 0.01 && Math.abs(y + 1.2 - red.getY(i)) < 0.01), `${id} 허공의 장애등 ${i}`);
  }
  const hash = createHash('md5'), cm = (a) => Buffer.from(Int32Array.from(a, (v) => Math.round(v * 100)).buffer);
  for (const { id } of BALLPARKS) if (id !== 'jamsil') for (const quality of ['high', 'low']) { const { dots, base } = await city(id, quality); hash.update(cm(base)).update(cm(dots.array)); }
  assert.equal(hash.digest('hex'), 'da13dfa1d316cfdd7c43c18ba34c079d'); // 여덟 구장 배치 전부(1cm 까지) — 큰길이 두른 블록을 비우고, 건물은 구장 벽에서 154m 밖. 일부러 바꿀 때만 고친다
});

test('지어낸 거리(잠실 밖 여덟 구장): 배치가 서로 다르고, 나무와 세워 둔 차는 길 위에도 구장 벽에도 서지 않고, 도시는 블록 안을 비운다', async () => {
  const { townPlan, townAround } = await import('../src/three/town-around.js'), { random } = await import('../src/three/util.js');
  const center = [3, 0, -50], round = (u, o) => { const a = (u / 120) * Math.PI * 2; return [center[0] + Math.sin(a) * (130 + o), center[2] + Math.cos(a) * (130 + o)]; }, beyond = (x, z) => Math.hypot(x - center[0], z - center[2]) - 130;
  const c = new Proxy({}, { get: (t, k) => t[k] ?? (() => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
  assert.equal(townPlan('jamsil', random, center, round, 120), null);
  const orders = new Set(); // 네 변의 차례
  for (const { id } of BALLPARKS) if (id !== 'jamsil') {
    const town = townPlan(id, random, center, round, 120), { lamps, cars, lights, trees } = townAround({ town, c, low: false, R: 380, center, pool() {}, beyond, round, NA: 120 });
    orders.add(town.sides.map((s) => s.at).join());
    const still = cars.slice(0, cars.length - lights.length); // 달리는 차는 뒤에 붙는다
    assert.ok(trees.length > 200 && still.length > 300 && lamps.length > 80, `${id} ${trees.length} ${still.length} ${lamps.length}`);
    for (const [x, z] of [...trees, ...still]) { assert.ok(!town.street(x, z), `${id} 길 위 ${x} ${z}`); assert.ok(beyond(x, z) > 20, `${id} 구장 벽에서 ${beyond(x, z)}`); }
    for (let i = 0; i < 120; i++) assert.ok(town.open(...round(i, 30)));
  }
  assert.equal(orders.size, 8);
});

test('구역 보기: 고른 구역은 모두 가까운 의자다 — 먼 의자는 앉는 판이 펼쳐져 있어 섞이면 구역 안에 금이 간다', async () => {
  for (const [id, big] of [['jamsil'], ['munhak', 504]]) { // 문학에 가장 큰 구역이 있다
    const m = buildVenueModel(BALLPARKS.find((p) => p.id === id)), sc = await buildScene(m, { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    const near = sc.group.getObjectByName('near'), chairs = sc.group.getObjectByName('chairs'), seats = m.sections.filter((s) => s.kind === 'seats'), most = seats.reduce((a, s) => (s.seatCount > a.seatCount ? s : a)), mat = new THREE.Matrix4();
    if (big) assert.equal(most.seatCount, big);
    for (const s of [seats[0], most]) {
      sc.view('section', { sectionId: s.id }, 1.6); sc.look('section', true); sc.update(1 / 60, 0);
      let hidden = 0;
      for (let i = s.firstSeatIndex; i < s.firstSeatIndex + s.seatCount; i++) { chairs.getMatrixAt(i, mat); hidden += mat.determinant() === 0; }
      assert.equal(hidden, s.seatCount, `${id} ${s.id}`);
      assert.ok(near.count <= 768, `${id} ${s.id} 가까운 의자 ${near.count}개`); // 하나에 128삼각형 — 구역 보기의 한 장이 느려진다
    }
  }
});

test('아홉 구장 내야의 어느 줄에 앉아도 홈플레이트가 화면 높이의 77% 위에 보인다(아래 글자는 79% 부터)', async () => {
  for (const { id } of BALLPARKS) {
    const m = buildVenueModel(BALLPARKS.find((p) => p.id === id)), sc = await buildScene(m, { quality: 'low', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    const cam = new THREE.PerspectiveCamera(58, 1.6, 0.1, 5000), low = [];
    for (const s of m.sections) if (s.kind === 'seats' && /내야/.test(s.area ?? '')) for (let row = 0; row < s.rows.length; row++) for (const seat of [0, s.rows[row] - 1]) {
      const v = sc.view('seat', { sectionId: s.id, row, seat }, 1.6), home = new THREE.Vector3();
      cam.position.set(...v.position); cam.lookAt(...v.target); cam.updateMatrixWorld();
      if (home.applyMatrix4(cam.matrixWorldInverse).z < 0) { const y = 0.5 - home.applyMatrix4(cam.projectionMatrix).y / 2; if (y > 0.77 && Math.abs(home.x) < 1) low.push(`${s.id} ${row + 1}열 ${y.toFixed(2)}`); }
    }
    assert.deepEqual(low, [], id);
    // 세로 휴대폰: 외야까지 모든 구역의 양 끝자리에서 홈이 화면 안(반폭의 85%)에 있다. 아래 판(220px)이 열리면 그 위에 남은 네모 안에
    for (const h of [844, 844 - 220]) {
      const tall = new THREE.PerspectiveCamera(58, 390 / h, 0.1, 5000), out = [];
      for (const s of m.sections) if (s.kind === 'seats') for (const row of [0, s.rows.length - 1]) for (const seat of [0, s.rows[row] - 1]) {
        const v = sc.view('seat', { sectionId: s.id, row, seat }, 390 / h);
        tall.fov = v.fov; tall.updateProjectionMatrix(); tall.position.set(...v.position); tall.lookAt(...v.target); tall.updateMatrixWorld();
        const home = new THREE.Vector3().project(tall); if (home.z > 1 || Math.abs(home.x) > 0.85 || home.y < -0.6) out.push(`${s.id} ${row + 1}열 ${home.x.toFixed(2)} ${home.y.toFixed(2)}`);
      }
      assert.deepEqual(out, [], `${id} ${h}`);
    }
    sc.dispose();
  }
});

test('좌석 시야의 먼 의자: 접힌 판은 앞을 보고, 가까운 의자 모형은 접지 않는다. 앞 의자의 그늘은 먼 의자로 바뀌기 전에 풀린다', async () => {
  for (const quality of ['high', 'low']) {
    const sc = await buildScene(buildVenueModel(BALLPARKS.find((p) => p.id === 'jamsil')), { quality, signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    let chairs; const others = []; sc.group.traverse((o) => { if (o.name === 'chairs') chairs = o; else if (o.name === 'near' || /^seat_.*seat_plastic$/.test(o.name)) others.push(o); });
    const lib = THREE.ShaderLib.physical, sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }; chairs.material.onBeforeCompile(sh);
    const [front, back] = sh.vertexShader.match(/position\.z > 0\.0 \? vec2\(([^)]*)\) : vec2\(([^)]*)\)/).slice(1).map((v) => v.split(',').map(Number));
    const lid = (P, k) => Math.abs(P.getY(k) - 0.45) <= 0.0005 && Math.abs(Math.abs(P.getX(k)) - 0.21) <= 0.0005 && Math.abs(Math.abs(P.getZ(k) - 0.045) - 0.195) <= 0.0005;
    const P = chairs.geometry.attributes.position, N = chairs.geometry.attributes.normal, at = (k) => (lid(P, k) ? new THREE.Vector3(P.getX(k), ...(P.getZ(k) > 0 ? front : back)) : new THREE.Vector3().fromBufferAttribute(P, k));
    let faces = 0;
    for (let i = 0; i < P.count; i += 3) {
      const t = [i, i + 1, i + 2];
      if (!t.every((k) => N.getY(k) > 0.99 && lid(P, k))) continue;
      const [a, b, c] = t.map(at), n = b.sub(a).cross(c.sub(a)).normalize();
      assert.ok(n.z > 0.9, `${quality} 접힌 판의 앞면 ${n.toArray()}`); faces++;
    }
    assert.equal(faces, 2);
    for (const o of others) for (let k = 0; k < o.geometry.attributes.position.count; k++) assert.ok(!lid(o.geometry.attributes.position, k), `${o.name} ${k}`);
    assert.ok(sh.vertexShader.includes(`aShade * uAll * (1.0 - smoothstep(6.0, ${quality === 'low' ? '10.0' : '16.0'}, dist))`)); // low 는 10m 에서 메시가 바뀐다(fillNear)
    sc.dispose();
  }
});

test('좌석 시야: 모형 의자가 놓이는 12m 안에는 먼 의자도 가까운 의자도 남지 않는다', async () => {
  for (const [id, ...sections] of [['jamsil', '203', '316'], ['daegu', '1-14']]) { // 10열 가운데는 둘레가 빽빽해 등 뒤 자리가 가까운 의자의 몫(1536석) 밖으로 밀리기 쉽다
    const m = buildVenueModel(BALLPARKS.find((p) => p.id === id)), sc = await buildScene(m, { quality: 'high', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    const near = sc.group.getObjectByName('near'), plastic = [];
    let chairs; sc.group.traverse((o) => { if (o.name === 'chairs') chairs = o; if (/^seat_.*seat_plastic$/.test(o.name)) plastic.push(o); });
    for (const sectionId of sections) {
      const at = { sectionId, row: 9, seat: m.sectionById[sectionId].rows[9] >> 1 }, me = new THREE.Vector3(...m.seatPosition(sectionId, at.row, at.seat)), inside = (o) => spots(o).filter((p) => p.distanceTo(me) < 12).length;
      sc.view('seat', at, 1.6); sc.look('seat', true); sc.update(1 / 60, 0);
      assert.ok(plastic.reduce((n, o) => n + inside(o), 0) > 500, `${id} ${sectionId}`);
      assert.deepEqual([inside(near), inside(chairs)], [0, 0], `${id} ${sectionId}: 모형 자리에 옛 의자가 겹쳐 있다`);
    }
    sc.dispose();
  }
});

test('휴대폰 좌석 시야: 바로 앞 몇 줄만(구역 보기는 고른 구역만) 두께 있는 의자로 바꾸고, 나오면 되돌린다', async () => {
  const m = buildVenueModel(BALLPARKS.find((p) => p.id === 'jamsil')), sc = await buildScene(m, { quality: 'low', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
  const near = sc.group.getObjectByName('near'), at = { sectionId: '101', row: 4, seat: 11 }, all = m.sections.reduce((a, s) => a + s.rows.reduce((x, n) => x + n, 0), 0), mat = new THREE.Matrix4();
  let chairs; sc.group.traverse((o) => { if (o.isInstancedMesh && o.count === all) chairs = o; });
  const hidden = () => { let n = 0; for (let i = 0; i < all; i++) { chairs.getMatrixAt(i, mat); n += mat.determinant() === 0; } return n; }; // 납작한 의자 가운데 숨긴 것
  assert.equal(hidden(), 0);
  sc.view('seat', at, 0.46); sc.look('seat', true); sc.update(1 / 60, 0);
  assert.ok(near.visible && near.count > 100 && near.count < 800, `가까운 의자 ${near.count}개`); // 하나에 128삼각형 — 휴대폰에서는 몇 줄을 넘기지 않는다
  assert.equal(hidden(), near.count, '두께 있는 의자가 선 자리의 납작한 의자는 숨는다');
  sc.view('section', { sectionId: '101' }, 0.46); sc.look('section', true); sc.update(1 / 60, 0);
  assert.equal(near.count, m.sectionById['101'].seatCount, '구역 보기에서는 고른 구역만');
  assert.equal(hidden(), near.count);
  // 집기도 보이는 의자와 같이 등받이의 위 모서리가 깎여 있다: 다섯째 줄 등받이 가운데를 앞에서 누르면 그 줄, 깎인 모서리를 누르면 그 틈으로 보이는 뒷줄이 잡힌다(뒷의자끼리의 틈에 걸리는 자리도 있다)
  const s = m.sectionById['101'], from = s.firstSeatIndex + s.rows.slice(0, 4).reduce((a, n) => a + n, 0);
  const rows = (side) => Array.from({ length: s.rows[4] }, (_, i) => {
    const [x, y, z, yaw] = m.seatBuffer.subarray((from + i) * 4, (from + i) * 4 + 4), c = Math.cos(yaw), sn = Math.sin(yaw);
    return sc.pickSeat(new THREE.Raycaster(new THREE.Vector3(x + side * c + 0.3 * sn, y + 0.87, z - side * sn + 0.3 * c), new THREE.Vector3(-sn, -0.05, -c).normalize()), '101')?.row;
  });
  assert.ok(rows(0).every((r) => r === 4));
  const behind = [...rows(-0.2), ...rows(0.2)].filter((r) => r === 5).length;
  assert.ok(behind > s.rows[4], `깎인 모서리를 눌렀는데 뒷줄이 잡힌 자리 ${behind} / ${2 * s.rows[4]}`);
  sc.look('overview', true); sc.update(1 / 60, 0);
  assert.equal(near.count, 0);
  assert.equal(hidden(), 0, '나오면 다 되돌아온다');
  sc.dispose();
});

test('잠실 그라운드의 사람들: 좌석에 들어갈 때 한 번 받아 메시 하나로, 발이 잔디 · 흙 · 마운드에 닿는다. 못 받아도 그린다', async (t) => {
  const bin = readFileSync(new URL('../src/three/players.bin', import.meta.url)), kit = readKit(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length));
  for (const [name, part] of Object.entries(kit)) { // 가까이 서는 넷은 옷 주름이 모양에 있고, 난간에 기댄 사람 말고는 제 몸에 가린 탑의 빛을 꼭짓점에 담는다
    const near = ['batter', 'deck', 'catcher', 'umpire'].includes(name), open = part.cloth.attributes.open;
    assert.ok(part.cloth.index.count / 3 <= (near ? 7500 : name === 'pitcher' ? 4000 : 2500) && !!open === (name !== 'lean'), name);
    if (open) {
      // 옆 위의 탑에서 오는 빛: 트인 곳(등 · 어깨 · 모자)은 다 받고 팔 밑 · 다리 사이는 거의 못 받는다
      const N = part.cloth.attributes.normal, v = new THREE.Vector3(), lit = Array.from({ length: open.count }, (_, k) => { v.fromBufferAttribute(N, k).setY(0.35).normalize(); return open.getW(k) + open.getX(k) * v.x + open.getY(k) * v.y + open.getZ(k) * v.z; }).sort((a, b) => a - b), at = (f) => lit[Math.floor(f * lit.length)];
      assert.ok(at(0.75) > 0.9 && at(0.1) < 0.3, `${name} 제 그늘 ${at(0.1)} ${at(0.75)}`);
    }
  }
  t.mock.method(console, 'warn', () => {});
  let ok = false;
  const asked = t.mock.method(globalThis, 'fetch', async (u) => (!/players/.test(u) ? new Response(kitFile) : ok ? new Response(bin) : new Response('', { status: 404 }))), times = () => asked.mock.calls.filter((c) => /players/.test(c.arguments[0])).length;
  const m = buildVenueModel(BALLPARKS.find((p) => p.id === 'jamsil')), men = lineup(m.geo.curves);
  const sc = await buildScene(m, { quality: 'low', signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true }), all = [];
  sc.group.traverse((o) => { if (o.name === 'players') all.push(o); });
  assert.equal(all.length, 1);
  const [team] = all, seat = { sectionId: m.sections.find((s) => s.label === '101').id, row: 4, seat: 11 };
  const go = async (mode) => { sc.view(mode, seat, 1.6); sc.look(mode, true); await new Promise((r) => setTimeout(r, 30)); for (let k = 0; k < 60; k++) sc.update(1 / 30); };
  sc.look('overview', true); sc.update(1 / 30);
  assert.ok(!team.visible && times() === 0, '전체 보기에서는 받지도 보이지도 않는다');
  await go('seat');
  assert.ok(!team.visible && !sc.busy && times() === 1, '못 받으면 빈 그라운드');
  ok = true;
  const step = (n) => { for (let k = 0; k < n; k++) sc.update(1 / 30); };
  sc.view('seat', seat, 1.6); sc.look('seat', true); step(60);
  assert.ok(sc.busy && !team.visible, '받는 중인데 쉬는 줄 안다 — 그리기가 꺼져 선수가 안 나타난다');
  await new Promise((r) => setTimeout(r, 30)); step(1);
  assert.ok(sc.busy && team.material.opacity > 0 && team.material.opacity < 1, '나타나는 중인데 쉬는 줄 안다 — 반쯤 비친 채 멈춘다');
  step(60);
  assert.equal(sc.busy, false, '다 나타났는데 아직 바쁘다 — 그리기가 꺼지지 않는다');
  assert.ok(team.visible && team.material.opacity === 1 && !team.castShadow);
  await go('seat');
  assert.equal(times(), 2, '받은 뒤에는 다시 받지 않는다');
  // 좌석 시야에만 있다: 구역 · 전체 보기로 나가면 서서히 사라지고 돌아오면 서서히 나타난다. 그리기는 다 바뀐 뒤에 멈춘다(반쯤 비친 채 남지 않는다)
  for (const [mode, end] of [['section', 0], ['seat', 1], ['overview', 0]]) {
    sc.look(mode);
    const seen = [];
    do { sc.update(1 / 30); seen.push(team.material.opacity); } while (sc.busy && seen.length < 300);
    assert.ok(seen.length < 300, `${mode}: 그리기가 멈춘다`);
    assert.ok(seen.at(-1) === end && team.visible === !!end, `${mode} ${seen.at(-1)}`);
    assert.ok(seen.filter((o) => o > 0 && o < 1).length > 15 && seen.every((o, i) => !i || Math.abs(o - seen[i - 1]) < 0.15), `${mode}: 서서히`);
  }

  const { position: P, normal: N, color: C } = team.geometry.attributes, I = team.geometry.index.array, ray = new THREE.Raycaster(), floors = [];
  sc.group.updateMatrixWorld(true);
  sc.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o !== team && o.visible) floors.push(o); });
  for (let k = 0; k < N.count; k++) assert.ok(Math.abs(Math.hypot(N.getX(k), N.getY(k), N.getZ(k)) - 1) < 1e-3, '법선');
  let d;
  for (const [name, x, z] of men) {
    const own = Array.from({ length: P.count }, (_, k) => k).filter((k) => C.getW(k) === 1 && (d = (q) => Math.hypot(P.getX(k) - q[1], P.getZ(k) - q[2]), men.every((q) => d(q) >= d([name, x, z])))), ys = own.map((k) => P.getY(k)), lo = Math.min(...ys), foot = own[ys.indexOf(lo)];
    ray.set(new THREE.Vector3(P.getX(foot), lo + 0.5, P.getZ(foot)), new THREE.Vector3(0, -1, 0));
    const floor = ray.intersectObjects(floors, false)[0].point.y;
    assert.ok(lo - floor < 0.01 && lo - floor > -0.06, `${name} 발 ${lo.toFixed(3)} · 바닥 ${floor.toFixed(3)}`);
    const tall = Math.max(...ys) - lo, [a, b] = { batter: [1.7, 2.15], deck: [1.75, 1.95], pitcher: [1.7, 1.95], stand: [1.65, 1.85], ready: [1.55, 1.75] }[name] ?? { catcher: [0.95, 1.2] }[name] ?? [1.25, 1.5];
    assert.ok(tall > a && tall < b, `${name} 키 ${tall}`);
  }
  // 뒤집은 사람도 겉이 바깥을 본다(면의 방향과 법선이 맞는다). 경기를 바꾸면 옷이 두 팀의 색으로 바뀐다
  const face = [0, 1, 2].map(() => new THREE.Vector3()), nor = new THREE.Vector3(); let same = 0, all3 = 0;
  for (let k = 0; k < I.length; k += 3) if (C.getW(I[k]) === 1) { face.forEach((v, j) => v.fromBufferAttribute(P, I[k + j])); nor.fromBufferAttribute(N, I[k]); same += face[1].sub(face[0]).cross(face[2].sub(face[0])).dot(nor) > 0; all3++; }
  assert.ok(same / all3 > 0.9, `겉면 ${same / all3}`);
  const hats = () => { const c = team.geometry.attributes.color, s = new Set(); for (let k = 0; k < c.count; k++) if (c.getX(k) > c.getZ(k) * 6 && c.getX(k) > 0.15) s.add('KIA'); else if (c.getZ(k) > c.getX(k) * 6 && c.getZ(k) > 0.15) s.add('삼성'); return [...s].sort().join(); };
  sc.setSignage({ title: '삼성 라이온즈 vs KIA 타이거즈' }); await new Promise((r) => setTimeout(r, 30));
  assert.equal(hats(), 'KIA,삼성'); assert.equal(times(), 2, '옷을 바꾸려고 다시 받지 않는다');
  // 야수는 담장 안에 서고, 발밑 얼룩은 위를 본다
  for (const [name, x, z] of men.slice(4)) assert.ok(Math.min(...Array.from(m.geo.curves.outfield.x, (fx, i) => Math.hypot(fx - x, m.geo.curves.outfield.z[i] - z))) > 15, name);
  const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
  for (let k = 0; k < I.length; k += 3) if (C.getW(I[k]) < 1) {
    [a, b, c].forEach((v, j) => v.fromBufferAttribute(P, I[k + j]));
    assert.ok(b.sub(a).cross(c.sub(a)).y > -1e-7, '얼룩이 아래를 본다');
  }
  sc.dispose();
});

test('나머지 여덟 구장의 사람들: 한 메시로 스물셋 가운데 더그아웃을 뺀 열일곱이 앞벽과 담장 안에 서고, 대기 타자는 홈 팀 더그아웃 쪽이다', async (t) => {
  const bin = readFileSync(new URL('../src/three/players.bin', import.meta.url));
  t.mock.method(globalThis, 'fetch', async (u) => new Response(/players/.test(u) ? bin : kitFile));
  for (const p of BALLPARKS) if (p.id !== 'jamsil') {
    const m = buildVenueModel(p), g = m.geo, side = g.dugouts.find((d) => d.home).base === '3B' ? -1 : 1, men = lineup(g.curves, [], side), wall = [g.curves.infield, g.curves.outfield];
    assert.equal(men.length, 17); assert.equal(Math.sign(men.at(-1)[1]), side);
    // 발밑 그늘의 높이는 차례를 4 로 나눈 나머지로 엇갈린다 — 그림자가 닿는 거리의 두 사람이 같은 높이면 깜빡인다
    men.forEach((a, i) => men.forEach((b, j) => assert.ok(j <= i || (j - i) % 4 || Math.hypot(a[1] - b[1], a[2] - b[2]) > 8, `${p.id} ${i} ${j}`)));
    for (const [name, x, z] of men) for (const c of wall) assert.ok(Math.min(...Array.from(c.x, (fx, i) => Math.hypot(fx - x, c.z[i] - z))) > 2, `${p.id} ${name} ${x} ${z}`);
    // 사직은 경기를 고르지 않았을 때처럼 제목이 구장 이름뿐이다
    const sc = await buildScene(m, { quality: 'low', signage: { title: p.id === 'sajik' ? p.name : `${p.games[0].home} vs ${p.games[0].away}` }, step: async () => true }), s = m.sections.find((q) => q.kind === 'seats'), team = sc.group.getObjectByName('players');
    sc.view('seat', { sectionId: s.id, row: 0, seat: 0 }, 1.6); sc.look('seat', true); await new Promise((r) => setTimeout(r, 40)); for (let k = 0; k < 60; k++) sc.update(1 / 30);
    assert.ok(team.visible && team.geometry.index.count > 60000, p.id);
    assert.ok(team.geometry.attributes.position.array.every(Number.isFinite) && team.geometry.attributes.color.array.every(Number.isFinite), p.id);
    sc.dispose();
  }
});

test('잠실 모형의 꼭짓점 값은 모두 수다 — 색 하나가 비어도 번짐이 화면 전체를 까맣게 만든다', async () => {
  for (const quality of ['high', 'low']) {
    const sc = await buildScene(buildVenueModel(BALLPARKS.find((p) => p.id === 'jamsil')), { quality, signage: { title: 'LG 트윈스 vs 두산 베어스' }, step: async () => true });
    sc.group.traverse((o) => { for (const [k, a] of Object.entries(o.geometry?.attributes ?? {})) assert.ok(a.array.every(Number.isFinite), `${quality} ${o.name} ${k}`); });
  }
});
