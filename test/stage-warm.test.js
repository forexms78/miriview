// 새 구장을 미리 짓고 그려 두는 동안(stage.js setVenue 의 데우기) 끼어드는 일들 — 가짜 WebGL 위에서 진짜 무대와 장면을 돌린다. 그림이 맞는지는 여기서 가리지 못한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';
import { buildVenueModel } from '../src/model/index.js';
import { BALLPARKS } from '../src/data/ballparks.js';
import { FESTIVALS } from '../src/data/festivals.js';

const any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : any), apply: () => any, construct: () => any, set: () => true });
const gl2 = WebGLFake();
// opt.slow: 셰이더 하나를 짓는 시간(ms). 차례로 지어지고 그리기 신호도 그 뒤에 온다. st.stall 은 덜 지어진 셰이더로 그린 횟수 — 진짜 기기는 그때 굳는다
function WebGLFake() {
  // 상수는 이름마다 다른 번호. 만든 것 · 지운 것을 센다
  const codes = new Map(), code = (k) => codes.get(k) ?? codes.set(k, 1000 + codes.size).get(k);
  return (opt) => {
    const live = {}, st = { live, lost: false, draws: 0, fences: 0, linked: 0, used: new Map(), ids: new Map() }; // used: 그려 본 [셰이더 × 대상(화면 · 색 · 그림자) × 섞기]
    let prog = null, to = null, blend = false, rb = null;
    const made = (kind) => () => { if (st.lost && opt.nullWhenLost) return null; const o = { kind }; (live[kind] ??= new Set()).add(o); return o; };
    const gone = (kind) => (o) => { live[kind]?.delete(o); };
    const fn = {
      getContextAttributes: () => ({ alpha: false, antialias: false }), isContextLost: () => st.lost,
      getExtension: (n) => (n === 'WEBGL_lose_context' ? { loseContext() { st.lost = true; } } : n === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: code('LINK_STATUS') } : null),
      getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
      getParameter: (p) => (p === code('VERSION') ? 'WebGL 2.0' : p === code('SCISSOR_BOX') || p === code('VIEWPORT') ? new Int32Array(4) : 16384),
      getProgramParameter: (o, p) => (p === 0x91B1 && (o.at > performance.now() || opt.building?.(o, st)) ? false : p === code('ACTIVE_UNIFORMS') || p === code('ACTIVE_ATTRIBUTES') ? 0 : true), getShaderParameter: () => true,
      getProgramInfoLog: () => '', getShaderInfoLog: () => '', getInternalformatParameter: () => new Int32Array([4]), checkFramebufferStatus: () => code('FRAMEBUFFER_COMPLETE'), getError: () => 0,
      attachShader: (p, s) => { if (!p || !s) throw new TypeError('attachShader null'); p.name ??= s.name; }, linkProgram: (p) => { st.linked++; st.last = p; if (opt.slow) p.at = st.gpu = Math.max(performance.now(), st.gpu ?? 0) + opt.slow; },
      shaderSource: (s, t) => { s.name = t.match(/#define SHADER_NAME (.*)/)?.[1] || t.match(/#define SHADER_TYPE (.*)/)?.[1]; }, useProgram: (p) => { prog = p; },
      bindFramebuffer: (t, f) => { if (t !== code('READ_FRAMEBUFFER')) to = f; }, bindRenderbuffer: (t, r) => { rb = r; }, renderbufferStorageMultisample: () => { rb.many = true; },
      framebufferTexture2D: (t, a) => { if (to) (to.has ??= new Set()).add(a); }, framebufferRenderbuffer: (t, a) => { if (to) (to.has ??= new Set()).add(a + (rb?.many ? '여럿' : '')); },
      enable: (c) => { if (c === code('BLEND')) blend = true; }, disable: (c) => { if (c === code('BLEND')) blend = false; },
      clientWaitSync: () => { opt.onWait?.(st); return code(st.lost ? 'TIMEOUT_EXPIRED' : 'CONDITION_SATISFIED'); }, // 끊긴 뒤의 읽기는 끝나지 않는다
      fenceSync: () => { st.fences++; return opt.fence === 'none' || st.lost ? null : { kind: 'sync', at: st.gpu }; },
      getSyncParameter: (s) => { if (!s) throw new TypeError('getSyncParameter null'); return opt.fence === 'never' || s.at > performance.now() ? 0 : code('SIGNALED'); },
    };
    for (const k of ['Program', 'Shader', 'Buffer', 'Texture', 'Framebuffer', 'Renderbuffer', 'VertexArray']) { fn['create' + k] = made(k); fn['delete' + k] = gone(k); }
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) fn[k] = () => { st.draws++; if (prog?.at > performance.now()) st.stall = (st.stall ?? 0) + 1; st.used.set([st.ids.get(prog) ?? (st.ids.set(prog, st.ids.size), st.ids.size - 1), to ? [...(to.has ?? [])].sort() : '화면', blend].join(), prog?.name); opt.onDraw?.(st); };
    return [new Proxy(fn, { get: (o, k) => (k in o ? o[k] : typeof k === 'string' && /^[A-Z]/.test(k) ? code(k) : () => {}), set: () => true }), st];
  };
}
const listeners = () => { const h = {}; return { addEventListener: (t, f) => (h[t] ??= new Set()).add(f), removeEventListener: (t, f) => h[t]?.delete(f), fire: (t, e = { preventDefault() {} }) => { for (const f of [...(h[t] ?? [])]) f(e); } }; };
const element = () => {
  const c = { width: 1, height: 1, style: {}, ...listeners() }, x = new Proxy({}, { get: (_, k) => (k === 'canvas' ? c : k === 'getImageData' ? (a, b, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : any), set: () => true });
  c.getContext = () => x;
  return c;
};
const win = listeners();
Object.assign(globalThis, { DOMMatrix: any, window: { devicePixelRatio: 1 }, addEventListener: win.addEventListener, removeEventListener: win.removeEventListener, ResizeObserver: class { constructor(f) { this.f = f; } observe(el) { el.resized = this.f; } disconnect() {} }, matchMedia: () => listeners(),
  document: { ...listeners(), hidden: false, createElement: element, createElementNS: element }, requestAnimationFrame: (f) => setTimeout(() => f(performance.now()), 4).unref(), cancelAnimationFrame: (id) => clearTimeout(id) });
const [kitFile, playersFile] = ['kit', 'players'].map((n) => readFileSync(new URL(`../src/three/${n}.bin`, import.meta.url)));
globalThis.fetch = async (url) => new Response(String(url).endsWith('players.bin') ? playersFile : kitFile);
const { createStage } = await import('../src/three/stage.js');

const model = (id) => buildVenueModel(BALLPARKS.find((p) => p.id === id));
const jamsil = model('jamsil'), gocheok = model('gocheok');
function open(opt = {}) {
  const [W, H] = opt.size ?? [1440, 900], [gl, st] = gl2(opt), canvas = Object.assign(element(), { getContext: () => gl, clientWidth: W, clientHeight: H, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) });
  const stage = createStage(canvas, { quality: opt.quality ?? 'high', reducedMotion: opt.reducedMotion });
  opened.push(stage);
  return { stage, st, canvas };
}
// 떨어진 시험이 무대를 못 치우면 그 무대가 계속 돌아, 손으로 돌리는 시계를 쓰는 뒤 시험까지 떨어뜨린다
const opened = [];
test.afterEach(() => { for (const s of opened.splice(0)) s.dispose(); });
const size = (st) => Object.fromEntries(Object.entries(st.live).map(([k, s]) => [k, s.size]));

// 데우기에 걸린 장면을 붙잡아, 걸기 전 값(보이기 · 거르기 · 개수 · 재질)을 적어 둔다
const taken = [], add = THREE.Scene.prototype.add;
const values = (g) => { const a = []; g.traverse((o) => a.push([o.visible, o.frustumCulled, o.count, o.material])); return a; };
THREE.Scene.prototype.add = function (...a) { for (const g of a) if (g.isGroup && !taken.some((t) => t.g === g)) taken.push({ g, was: values(g) }); return add.apply(this, a); };

test('미리 그리는 도중에 구장을 또 바꾸면 앞의 것은 제값으로 되돌아가고 GPU 자원이 쌓이지 않는다', async () => {
  let arm = 0, next = null, cut = 0;
  const { stage, st } = open({ onDraw: (s) => { if (arm && s.fences >= arm) { arm = 0; cut++; setTimeout(() => { next = stage.setVenue(jamsil, {}); }, 0); } } });
  await stage.setVenue(jamsil, {});
  const sizes = [];
  for (let k = 0; k < 3; k++) {
    taken.length = 0;
    arm = st.fences + 2 + k * 3; // 둘째 · 다섯째 · 여덟째 묶음을 그리는 때
    await stage.setVenue(gocheok, {});
    await next;
    assert.deepEqual(values(taken[0].g), taken[0].was);
    assert.equal(stage.state.venue, 'jamsil');
    sizes.push(size(st));
  }
  assert.equal(cut, 3);
  assert.deepEqual(sizes[2], sizes[1]);
  stage.dispose();
});

test('낮은 품질(그늘 패스 없음)에서도 짓고 바꾼다', async () => {
  const { stage } = open({ quality: 'low' });
  await stage.setVenue(jamsil, {});
  await stage.setVenue(gocheok, {});
  assert.equal(stage.state.venue, 'gocheok');
  stage.dispose();
});

// 시계를 손으로 돌린다 — 걸린 일이 다 끝난 뒤에만 1ms 씩 가므로 맥이 붐벼도 같은 때가 나온다(장면을 짓는 셈은 0ms 로 친다)
test('다 그렸다는 신호가 없거나 끝내 안 와도 멈춰 서지 않는다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  t.mock.method(performance, 'now', () => Date.now());
  for (const fence of ['none', 'never']) {
    const { stage } = open({ fence });
    for (const m of [jamsil, gocheok]) {
      const t0 = Date.now();
      let done = false;
      const set = stage.setVenue(m, {}).finally(() => { done = true; });
      for (; !done && Date.now() - t0 < 7000; await new Promise((res) => setImmediate(res))) t.mock.timers.tick(1);
      assert.ok(done, `${fence} ${m.id}`);
      await set;
      if (m !== jamsil) continue;
      const t1 = Date.now();
      let lit = false;
      stage.setTime('day').finally(() => { lit = true; });
      for (; !lit && Date.now() - t1 < 9000; await new Promise((res) => setImmediate(res))) t.mock.timers.tick(1);
      assert.ok(lit, `${fence} 낮`);
    }
    stage.dispose();
  }
});

test('셰이더 짓기가 5초를 넘는 느린 기기에서도 낮을 덜 지어진 셰이더로 그리지 않는다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  t.mock.method(performance, 'now', () => Date.now());
  const opt = { quality: 'low' }, { stage, st } = open(opt), run = async (p) => { let done = false; p.finally(() => { done = true; }); while (!done) { t.mock.timers.tick(1); await new Promise((res) => setImmediate(res)); } };
  await run(stage.setVenue(jamsil, {}));
  stage.setShown(false);
  opt.slow = 220;
  const t0 = Date.now(), n0 = st.linked;
  await run(stage.setTime('day'));
  assert.ok((st.linked - n0) * opt.slow > 5000, `셰이더 ${st.linked - n0}`);
  assert.equal(st.stall ?? 0, 0, `${Date.now() - t0}ms`);
});

test('첫 구장은 셰이더가 다 지어지기 전에 지어진 것부터 그려 둔다', async () => {
  let from = 0, to = 0; // 마지막 셰이더를 기다리기 시작한 때 · 다 지어진 때(두 묶음을 그려야 지어진 것으로 친다)
  const { stage } = open({ building: (p, s) => { if (p !== s.last || s.linked < 30 || to) return false; from ||= performance.now(); if (s.fences < 2) return true; to = performance.now(); return false; } });
  await stage.setVenue(jamsil, {});
  assert.ok(to && to - from < 2500, `기다리는 동안 그리지 않았다(${Math.round(to - from)}ms)`);
});

test('미리 그리는 도중에 그래픽 연결이 끊기면 조용히 끝난다', async () => {
  let ready = 0, told = 0;
  const o = open({ nullWhenLost: true, onDraw: (s) => { if (s.fences === 1 && !s.lost) setTimeout(() => { s.lost = true; o.canvas.fire('webglcontextlost'); }, 0); } });
  o.stage.on('ready', () => ready++);
  o.stage.on('contextlost', () => { told++; o.stage.dispose(); }); // 앱도 이렇게 무대를 버리고 평면 그림으로 바꾼다
  await o.stage.setVenue(jamsil, {});
  assert.deepEqual([told, ready], [1, 0]);
});

test('처음 여는 곳이 페스티벌이어도 첫 장부터 조명이 켜져 있다', async () => {
  for (const quality of ['high', 'low']) {
    const { stage } = open({ quality }), lights = (g) => { const a = []; g.traverse((o) => { if (o.isLight) a.push(o.intensity); }); return a; };
    taken.length = 0;
    let was, now; // 데우기에 걸 때 · 무대에 올릴 때(첫 장을 그리면 장면이 카메라 높이에 맞춰 스스로 바꾼다)
    THREE.Scene.prototype.add = ((prev) => function (...a) { if (a[0]?.isGroup) { now = lights(a[0]); was ??= now; } return prev.apply(this, a); })(THREE.Scene.prototype.add);
    await stage.setVenue(buildVenueModel(FESTIVALS.find((f) => f.id === 'seouljazz')), {});
    assert.ok(was.some((v) => v > 100), quality);
    assert.deepEqual(now, was, quality);
    stage.dispose();
  }
});

test('같은 구역이라도 12m 넘게 옮기는 비행은 짧게 하지 않는다 — 둘레의 의자를 새 자리로 옮기기 전에 옛 둘레를 벗어난다', async () => {
  const { stage } = open();
  const ends = (s) => { const last = s.rows.length - 1, k = s.rows[last] - 1, a = jamsil.seatPosition(s.id, 0, 0), b = jamsil.seatPosition(s.id, last, k); return [{ sectionId: s.id, row: 0, seat: 0 }, { sectionId: s.id, row: last, seat: k }, Math.hypot(...a.map((v, i) => v - b[i]))]; };
  const [A, B] = jamsil.sections.filter((s) => s.kind === 'seats').map(ends).find(([, , d]) => d > 14 && d < 28);
  await stage.setVenue(jamsil, { signage: { title: 'LG 트윈스 vs 두산 베어스' } });
  const go = (p) => new Promise((res) => { const t0 = performance.now(), off = stage.on('modechange', (e) => { if (e.settled) { off(); res(performance.now() - t0); } }); stage.setMode('seat', p); });
  await go(A);
  assert.ok(await go(B) > 750);
  stage.dispose();
});

// 시계를 손으로 돌려 비행을 장마다 잰다. 회전은 이웃한 두 장의 자세 사이 각(도/초) — 시선만 재면 발밑을 보며 화면이 뒤집히는 것을 놓친다
test('비행은 도는 만큼 시간을 들이고, 장면의 의자와 그림자가 카메라와 같이 간다', async (t) => {
  for (const [m, id, row, seat] of [[jamsil, '110', 4, 4], [jamsil, '313', 5, 7], [jamsil, '317', 5, 7], [gocheok, '217', 5, 7]]) {
    const { stage } = open(), cam = stage.camera, dir = () => cam.quaternion.clone(), P = { sectionId: id, row, seat };
    await stage.setVenue(m, { signage: { title: 'LG 트윈스 vs 두산 베어스' } });
    let now = performance.now(), next = null, told = 0;
    const clock = t.mock.method(performance, 'now', () => now), raf = t.mock.method(globalThis, 'requestAnimationFrame', (f) => { next = f; return 1; });
    // 1000/60 으로 걸으면 2초 비행이 꼭 120장이라, 더하는 오차로 120장과 121장이 갈린다
    const pump = () => { now += 16.7; const f = next; next = null; f?.(now); };
    stage.setShown(false); stage.setShown(true); // 걸려 있던 진짜 프레임을 걷고 손으로 돌리는 순환으로 바꾼다
    stage.on('modechange', (e) => { told += e.settled; });
    const chairs = [], lamps = [];
    stage.scene.traverse((o) => { if (/^seat_/.test(o.name)) chairs.push(o); if (o.isSpotLight && o.userData.p) lamps.push(o); });
    const placed = () => chairs.map((o) => [o.count, o.instanceMatrix.array[12]]).join();
    const fly = (mode, p, during) => {
      const t0 = now, out = { top: 0, swap: [], path: [], off: 0 };
      told = 0;
      stage.setMode(mode, p);
      for (let was = dir(), at = placed(), n = 0; !stage.state.settled; n++) {
        assert.ok(n < 300, '끝나지 않는다');
        if (n === 90) during?.();
        pump();
        out.top = Math.max(out.top, was.angleTo(dir()) * 60 * 180 / Math.PI);
        if (placed() !== at) out.swap.push(now - t0);
        out.path.push(cam.position.clone());
        cam.updateMatrixWorld();
        const c = new THREE.Vector3(...m.sectionById[id].center).project(cam);
        if (Math.abs(c.x) > 1 || Math.abs(c.y) > 1 || c.z > 1) out.off++;
        was = dir(); at = placed();
      }
      assert.equal(told, 1, '도착 알림은 한 번');
      out.ms = now - t0;
      out.shade = lamps[0].shadow.intensity;
      for (let n = 0; n < 60; n++) pump();
      return out;
    };
    const ok = (o, name, [lo, hi], top) => assert.ok(o.ms >= lo && o.ms <= hi && o.top < top, `${id} ${name}: ${o.ms.toFixed(0)}ms · 초당 ${o.top.toFixed(0)}도`);
    const swapped = (o, name) => { assert.ok(o.swap.length === 1 && o.swap[0] > 0.3 * o.ms && o.swap[0] < 0.5 * o.ms, `${id} ${name}: 의자가 바뀐 때 ${o.swap} / ${o.ms}`); assert.equal(o.shade, 1, `${id} ${name}: 내릴 때 그림자가 덜 걸렸다`); };
    fly('overview');
    let o = fly('section', { sectionId: id }); ok(o, '전체→구역', [1200, 1400], 450); assert.equal(o.off, 0, `${id} 들어가는 동안 누른 구역이 화면을 벗어난다`);
    o = fly('overview'); ok(o, '구역→전체', [1200, 1400], 450); assert.equal(o.off, 0, `${id} 나오는 동안 구역이 화면을 벗어난다`);
    // 도는 도중에 끊겨도(들어가다 0.75초 · 나오다 0.5초) 그 기울기에서 이어지고, 이어 가는 동안 한 장에 7도 넘게 돌지 않고, 내리면 똑바로 선다
    for (const [from, mid, cut] of [['overview', 'section', 45], ['section', 'overview', 30]]) for (const [mode, p] of [['overview'], ['section', { sectionId: id }], ['seat', P]]) {
      fly(from, from === 'section' ? { sectionId: id } : undefined);
      stage.setMode(mid, mid === 'section' ? { sectionId: id } : undefined);
      for (let i = 0; i < cut; i++) pump();
      let was = dir(), first = null, top = 0;
      stage.setMode(mode, p);
      while (!stage.state.settled) { pump(); const v = was.angleTo(dir()) * 180 / Math.PI; first ??= v; top = Math.max(top, v); was = dir(); }
      const name = `${id} ${mid} 로 가다 ${mode} 로 이을 때`;
      assert.ok(first < 1.15 && top < 7, `${name}: 첫 장 ${first.toFixed(1)}도 · 한 장 최대 ${top.toFixed(1)}도`);
      assert.ok(Math.abs(new THREE.Vector3(1, 0, 0).applyQuaternion(dir()).y) < 1e-6, `${name}: 내린 화면이 기울었다`);
    }
    // 좌석을 오가던 비행끼리 끊으면 가는 내내 똑바로 서 있다
    for (const [from, p, mid, q, mode, r] of [['seat', P, 'overview', , 'seat', P], ['section', { sectionId: id }, 'seat', P, 'overview']]) {
      fly(from, p); stage.setMode(mid, q);
      for (let i = 0; i < 70; i++) pump();
      stage.setMode(mode, r);
      while (!stage.state.settled) { pump(); assert.ok(Math.abs(new THREE.Vector3(1, 0, 0).applyQuaternion(dir()).y) < 1e-6, `${id} ${mid} 로 가다 ${mode} 로 이을 때 화면이 기운다`); }
    }
    fly('section', { sectionId: id });
    o = fly('seat', P); ok(o, '구역→좌석', [1800, 2200], 180); swapped(o, '구역→좌석');
    ok(fly('seat', { ...P, seat: seat + 1 }), '옆 좌석', [800, 950], 180);
    o = fly('section', { sectionId: id }); ok(o, '좌석→구역', [1300, 1600], 240); swapped(o, '좌석→구역');
    fly('seat', P);
    ok(fly('overview'), '좌석→전체', [1300, 1600], 520);
    o = fly('seat', P); ok(o, '전체→좌석', [1800, 2200], 400);
    // 거의 다 온 때(1.5초)에 '원위치'를 눌러도 가던 길 그대로 내린다
    fly('overview');
    const pressed = fly('seat', P, () => stage.resetLook());
    assert.ok(pressed.path.length === o.path.length && pressed.path.every((p, i) => p.distanceTo(o.path[i]) < 0.01), `${id} 나는 도중의 시야 원위치가 길을 바꾼다`);
    clock.mock.restore(); raf.mock.restore();
    stage.dispose();
  }
});

// rest: 전체 보기에서 멈춰 다듬기까지 돈 뒤 / false 는 첫 장을 보자마자 날아간다. 뒤엣것은 장마다 깨워 다듬기를 막는다 — 도착해 멈춘 뒤의 다듬기는 비행을 멈칫하게 하지 않는다
for (const rest of [true, false]) test(`전체 보기에서 ${rest ? '멈췄다가' : '멈추지 않고 바로'} 구역 · 좌석으로 처음 날아가는 동안 처음 그려지는 셰이더가 없다`, async () => {
  for (const [m, id] of [[jamsil, '120'], [gocheok, '119']]) { // 외야 — 전체 보기의 그림자 범위 밖에 있던 것이 드러나는 자리
    const { stage, st } = open(), wait = (ms) => new Promise((res) => setTimeout(res, ms)), raf = globalThis.requestAnimationFrame;
    if (!rest) globalThis.requestAnimationFrame = (f) => raf((now) => { stage.wake(); f(now); });
    try {
      await stage.setVenue(m, { signage: { title: 'LG 트윈스 vs 두산 베어스', lines: [] } });
      for (const s of m.sections) if (s.kind === 'seats') stage.setSeatStates(s.id, new Uint8Array(s.seatCount).map((_, k) => k % 3));
      const first = st.linked, end = performance.now() + 20000;
      stage.setMode('overview');
      if (rest) for (let n = -1; n !== st.draws;) { assert.ok(performance.now() < end, '멈추지 않는다'); n = st.draws; await wait(600); }
      else await new Promise((res) => { const off = stage.on('frame', () => { off(); res(); }); });
      assert.equal(st.linked, first, '다듬기가 셰이더를 새로 짓는다');
      const was = new Set(st.used.keys()), linked = st.linked;
      for (const [mode, p] of [['section', { sectionId: id }], ['seat', { sectionId: id, row: 4, seat: 5 }]]) {
        stage.setMode(mode, p);
        await wait(2300);
        assert.deepEqual([...st.used].filter(([k]) => !was.has(k)).map(([, name]) => name), [], `${m.data.name} ${mode}`);
      }
      assert.equal(st.linked, linked);
    } finally { globalThis.requestAnimationFrame = raf; stage.dispose(); }
  }
});

test('물 축제의 젖은 바닥 반사: 눈높이로 처음 내려갈 때 켜지고, 데우기가 준비한 것과 다른 꼴의 대상에 그리지 않고, 구장을 바꾸면 대상도 버린다', async () => {
  const { stage, st } = open(), wait = (ms) => new Promise((res) => setTimeout(res, ms)), m = buildVenueModel(FESTIVALS.find((f) => f.id === 's2o'));
  await stage.setVenue(m, {});
  stage.setMode('overview');
  await wait(1500);
  const kinds = () => [...new Set([...st.used.keys()].map((k) => k.replace(/^\d+,/, '')))].sort(), was = kinds(), linked = st.linked, targets = st.live.Framebuffer.size, held = st.live.Renderbuffer.size;
  stage.setMode('section', { sectionId: 'GB' });
  await wait(2500);
  assert.ok(st.live.Framebuffer.size > targets, '반사 대상이 생기지 않았다');
  assert.deepEqual(kinds(), was);
  assert.equal(st.linked, linked);
  await stage.setVenue(buildVenueModel(FESTIVALS.find((f) => f.id === 'pentaport')), {});
  assert.equal(st.live.Renderbuffer.size, held); // 반사 대상의 다중표본 색과 깊이
  stage.dispose();
});

test('첫 구장은 첫 장이 다 그려진 뒤에 알린다', async () => {
  const { stage, st } = open(), log = [];
  let at = 0;
  stage.on('frame', () => { if (stage.state.venue && !at) { at = st.fences; log.push('frame'); } });
  stage.on('ready', () => log.push(st.fences > at ? 'ready' : '신호를 안 봤다'));
  await stage.setVenue(jamsil, {});
  assert.deepEqual(log, ['frame', 'ready']);
  stage.dispose();
});

test('멈추면 카메라를 화소 하나 안에서 고르게 옮긴 열 장을 겹치고 끈다 — 도중에 깨우면 버리고 다시 멈춘 뒤 처음부터', async () => {
  const { stage, st, canvas } = open(), P = THREE.PerspectiveCamera.prototype, { setViewOffset, clearViewOffset } = P;
  const offs = []; // 겹치는 장의 옮긴 양. 평소 프레임으로 돌아오면 null
  P.setViewOffset = function (w, h, x, y, ...a) { offs.push([x, y]); return setViewOffset.call(this, w, h, x, y, ...a); };
  P.clearViewOffset = function () { if (offs.at(-1)) offs.push(null); return clearViewOffset.call(this); };
  const until = async (ok) => { const t0 = performance.now(); while (!ok()) { assert.ok(performance.now() - t0 < 8000, '기다리다 끝남'); await new Promise((res) => setTimeout(res, 2)); } };
  try {
    taken.length = 0;
    await stage.setVenue(jamsil, { signage: { title: 'LG 트윈스 vs 두산 베어스' } });
    stage.setMode('overview');
    let frames = 0;
    stage.on('frame', () => frames++);
    await until(() => offs.length === 4);
    const live = frames;
    stage.wake();
    await until(() => offs.includes(null));
    const cut = offs.indexOf(null);
    assert.ok(cut < 10, '다 모으기 전에 버린다');
    await until(() => offs.length === cut + 11);
    const shots = offs.slice(cut + 1);
    for (const i of [0, 1]) {
      assert.deepEqual(shots.map((s) => Math.round(s[i] * 100)).sort((a, b) => a - b), [-45, -35, -25, -15, -5, 5, 15, 25, 35, 45]);
    }
    assert.ok(frames > live);
    const [draws, seen] = [st.draws, frames];
    await new Promise((res) => setTimeout(res, 100));
    assert.deepEqual([st.draws, frames, offs.length], [draws, seen, cut + 11]); // 다 모으면 아무것도 그리지 않는다
    // 다듬은 그림은 마우스가 지나가는 것만으로 버리지 않고, 가리킨 것이 바뀔 때만 새로 그린다
    const move = (x, y) => canvas.fire('pointermove', { pointerType: 'mouse', pointerId: 1, clientX: x, clientY: y }), told = [];
    stage.on('sectionhover', (e) => told.push(e?.sectionId));
    move(3, 3); move(6, 3);
    await new Promise((res) => setTimeout(res, 50));
    assert.deepEqual([st.draws, told], [draws, []]);
    const at = stage.project(jamsil.sections.find((s) => s.kind === 'seats').center);
    move(at.x, at.y);
    await until(() => st.draws > draws);
    assert.equal(told.length, 1);
    // 다듬은 화면에서 휠을 굴리고 같은 프레임에 마우스가 움직이면 옮겨진 카메라로 집는다 — 옛 카메라로 집으면 밑에 없는 구역이 강조된 채 남는다
    const calm = async () => { offs.length = 0; await until(() => offs.length === 10); };
    await calm();
    canvas.fire('wheel', { deltaY: -600, deltaMode: 0, preventDefault() {} });
    move(at.x + 1, at.y);
    await calm();
    const kept = told.length;
    move(at.x + 1, at.y);
    assert.equal(told.length, kept, `옛 구역이 남아 있었다 ${told}`);
    assert.ok(kept > 1, '휠을 굴리면 밑에 놓인 구역이 바뀌는 자리여야 한다');
    // 구역으로 날아간 뒤에는 섞던 빛이 다 가라앉고 나서 겹친다
    const sum = () => { const a = []; taken[0].g.traverse((o) => { if (o.isLight) a.push(o.intensity); }); return a; };
    let landed = false;
    stage.on('modechange', (e) => { landed = e.settled; });
    stage.setMode('section', { sectionId: jamsil.sections[5].id });
    await until(() => landed);
    offs.length = 0;
    const early = sum();
    await until(() => offs.at(-1)); // 덮인 자리가 없으니 옮긴 양이 있으면 겹치는 장이다
    const first = sum(), t0 = performance.now();
    while (performance.now() - t0 < 1000) { stage.wake(); await new Promise((res) => setTimeout(res, 20)); }
    const late = sum(), far = (a) => Math.max(...a.map((v, i) => Math.abs(v - late[i]) / Math.max(late[i], 1)));
    assert.ok(far(early) > 0.01 && far(first) < 0.004, `${far(early)} ${far(first)}`);
  } finally { Object.assign(P, { setViewOffset, clearViewOffset }); stage.dispose(); }
});

test('안 보이는 동안(setShown false)은 무엇을 해도 그리지 않고, 돌아오면 첫 프레임에 새 구장 · 새 자리를 그린다', async () => {
  const { stage, st } = open(), rest = (ms) => new Promise((res) => setTimeout(res, ms));
  let frames = 0;
  stage.on('frame', () => frames++);
  await stage.setVenue(gocheok, {});
  stage.setMode('preview'); // 저절로 도는 화면
  await rest(60);
  assert.ok(frames > 2);
  stage.setShown(false);
  const seen = frames;
  let draws = st.draws;
  stage.wake(); stage.setInsets({ left: 200 }); stage.setHover(null);
  await rest(60);
  assert.deepEqual([st.draws, frames], [draws, seen]);
  await stage.setVenue(jamsil, { signage: { title: 'LG 트윈스 vs 두산 베어스' } });
  stage.setMode('overview');
  await rest(60);
  assert.equal(frames, seen);
  draws = st.draws; // 구장을 짓는 동안 미리 그려 두는 것(데우기)은 센 뒤
  const first = new Promise((res) => { const off = stage.on('frame', () => { off(); res({ drawn: st.draws - draws, ...stage.state, at: stage.scene.children.includes(taken.at(-1).g) }); }); });
  stage.setShown(true);
  const { drawn, venue, mode, at } = await first;
  assert.ok(drawn > 50, `첫 프레임이 그린 것 ${drawn}`);
  assert.deepEqual([venue, mode, at], ['jamsil', 'overview', true]);
  stage.dispose();
});

test('구역 판을 연 채 휴대폰을 눕혔다 세워도 확대값이 새 높이에 바로 맞는다', async () => {
  const { stage, canvas } = open({ size: [390, 844], quality: 'low' }), rest = (ms) => new Promise((res) => setTimeout(res, ms)), zooms = [];
  await stage.setVenue(jamsil, {});
  stage.setMode('section', { sectionId: '120' });
  stage.setInsets({ bottom: 557 });
  while (!stage.state.settled) await rest(20);
  await rest(1500);
  const tall = stage.camera.zoom;
  assert.ok(tall > 0.3 && tall < 0.4, `세로 ${tall}`);
  stage.on('frame', () => zooms.push(stage.camera.zoom));
  for (const [clientWidth, clientHeight, want] of [[844, 390, 1], [390, 844, tall]]) {
    zooms.length = 0;
    Object.assign(canvas, { clientWidth, clientHeight });
    canvas.resized();
    await rest(300);
    assert.ok(zooms.length && zooms.every((z) => Math.abs(z - want) < 0.01), `${clientWidth}x${clientHeight} ${zooms.slice(0, 5)}`);
  }
});

test('짓기 시작하자마자 구장을 또 바꿔도 앞의 짓기가 오류 없이 정리된다', async () => {
  const { stage } = open({ quality: 'low' });
  let next = null;
  const off = stage.on('progress', () => { off(); next = stage.setVenue(gocheok, {}); });
  await stage.setVenue(jamsil, {});
  await next;
  assert.equal(stage.state.venue, 'gocheok');
});

test('낮으로 짓는 사이에 구장을 또 바꾸면 밀려난 구장의 낮은 거기서 그만둔다', async () => {
  const { stage } = open({ quality: 'low' }), map = stage.renderer.shadowMap; // 낮은 품질에서 그림자는 낮에만 켠다 — 켤 때마다 낮 재료를 한 묶음 짓는 것이다
  await stage.setVenue(jamsil, {});
  await stage.setTime('day');
  let on = map.enabled, days = 0, next = null;
  Object.defineProperty(map, 'enabled', { get: () => on, set: (v) => { on = v; if (v && stage.state.venue === 'jamsil' && ++days === 2) next = stage.setVenue(gocheok, {}); } });
  await stage.setVenue(model('munhak'), {});
  const left = days;
  await next;
  assert.deepEqual([left, days, stage.state.venue], [2, 2, 'gocheok']);
});

test('나는 도중에 낮 · 밤이 바뀌면 안개가 도착값으로 튀지 않고 비행과 같이 간다', async () => {
  const { stage } = open(), rest = (ms) => new Promise((res) => setTimeout(res, ms)), at = () => stage.scene.fog.density, seat = { sectionId: '317', row: 5, seat: 7 };
  const fly = async (mode, p) => { stage.setMode(mode, p); while (!stage.state.settled) await rest(10); await rest(1500); return at(); }; // 맥이 붐벼 마지막 장이 늦으면 남은 톤은 내린 뒤에 마저 온다
  await stage.setVenue(jamsil, {});
  await stage.setTime('day');
  for (const time of ['night', 'day']) {
    await stage.setTime(time);
    const far = await fly('overview'), near = await fly('seat', seat);
    await stage.setTime(time === 'day' ? 'night' : 'day');
    await fly('overview');
    stage.setMode('seat', seat);
    await rest(850);
    const seen = [];
    const off = stage.on('frame', () => seen.push(at()));
    await stage.setTime(time);
    while (!stage.state.settled) await rest(10);
    await rest(1500);
    off();
    const went = seen.map((v) => (v - far) / (near - far)); // 떠난 값 0 · 도착값 1
    assert.ok(went[0] < 0.95 && went.every((v, i) => v > -0.01 && v < 1.01 && (!i || v >= went[i - 1] - 1e-6)) && went.at(-1) > 0.99, `${time} ${went.map((v) => v.toFixed(2))}`);
  }
});

test('날다가 되돌아온 뒤 낮 · 밤이 바뀌어도 안개가 앞 목적지의 값으로 튀지 않는다', async () => {
  const { stage } = open(), rest = (ms) => new Promise((res) => setTimeout(res, ms)), seat = { sectionId: '317', row: 5, seat: 7 }, still = async () => { while (!stage.state.settled) await rest(10); await rest(1500); }, color = () => stage.scene.fog.color.getHex();
  await stage.setVenue(jamsil, {});
  await stage.setTime('day');
  await stage.setTime('night');
  stage.setMode('overview');
  await still();
  const home = color();
  await stage.setTime('day');
  stage.setMode('seat', seat);
  await rest(420);
  stage.setMode('overview');
  await rest(50);
  const seen = [], off = stage.on('frame', () => seen.push(color()));
  await stage.setTime('night');
  await still();
  off();
  assert.ok(seen.length > 5 && seen.every((c) => c === home), `${home.toString(16)} / ${[...new Set(seen)].map((c) => c.toString(16))}`);
});

test('낮 · 밤은 앞 그림을 유리보다 아래에서 걷는다 — 화면에는 섞인 그림 한 장만 나간다', async () => {
  for (const reducedMotion of [false, true]) {
    const { stage } = open({ reducedMotion }), rest = (ms) => new Promise((res) => setTimeout(res, ms)), r = stage.renderer, draw = r.render, laid = [], shown = [];
    let blit = null; // 화면에 내는 재질
    const built = () => r.info.programs.filter((p) => p.name === 'CopyShader').length;
    await stage.setVenue(jamsil, {});
    stage.setMode('overview');
    while (!stage.state.settled) await rest(20);
    const ready = built();
    await stage.setTime('day');
    await rest(1000);
    assert.equal(built(), ready); // 처음 섞을 때 셰이더를 새로 짓지 않는다
    r.render = (what, cam) => {
      if (!r.getRenderTarget() && what.material?.uniforms?.opacity) blit = what.material;
      if (blit && what.material === blit) (r.getRenderTarget() ? laid : shown).push(blit.uniforms.opacity.value);
      return draw.call(r, what, cam);
    };
    stage.wake();
    await rest(100);
    await stage.setTime('night');
    await rest(1500);
    const mixed = laid.slice(1); // 첫 장은 앞 그림을 뜨는 것
    assert.ok(shown.length && shown.every((v) => v === 1), `화면 ${shown.slice(0, 5)}`);
    if (reducedMotion) assert.deepEqual(laid, []);
    else assert.ok(mixed.length > 5 && mixed[0] === 1 && mixed.at(-1) < 0.2 && mixed.every((v, i) => !i || v <= mixed[i - 1]), `${mixed.map((v) => v.toFixed(2))}`);
    stage.dispose();
  }
});

test('낮 · 밤을 넘기다 만 채 구장이 바뀌면 앞 구장 그림이 새 구장 위에 남지 않는다', async () => {
  const { stage } = open(), rest = (ms) => new Promise((res) => setTimeout(res, ms)), r = stage.renderer, draw = r.render, laid = [], tab = (hidden) => { document.hidden = hidden; document.fire('visibilitychange'); };
  await stage.setVenue(jamsil, {});
  await stage.setTime('day');
  await rest(1000);
  try {
    tab(true); // 가려진 탭에서는 넘기기가 시작만 되고 멈춰 있다
    await stage.setTime('night');
    await stage.setVenue(model('munhak'), {});
  } finally { tab(false); }
  r.render = (what, cam) => { if (what.material?.name === 'CopyShader' && what.material.blending === THREE.CustomBlending) laid.push(what.material.uniforms.opacity.value); return draw.call(r, what, cam); };
  await rest(300);
  assert.deepEqual(laid, []);
});

test('창 크기가 바뀌면 빈 캔버스가 나가지 않게 그 자리에서 한 장 그린다. 그리는 중이면 두 번 그리지 않는다', async () => {
  const { stage, st, canvas } = open(), rest = (ms) => new Promise((res) => setTimeout(res, ms)), draws = (f) => { const was = st.draws; f(); return st.draws - was; };
  let frames = 0;
  await stage.setVenue(jamsil, {});
  stage.setMode('overview');
  while (!stage.state.settled) await rest(20);
  await rest(1500);
  stage.on('frame', () => frames++);
  await rest(100);
  assert.equal(frames, 0); // 멈춰 있다
  canvas.clientWidth = 1200;
  assert.ok(draws(canvas.resized) > 0);
  assert.equal(frames, 1);
  canvas.clientWidth = 1100;
  await rest(60);
  assert.equal(canvas.width, 1100); // 다음 장이 먼저 맞췄다
  assert.equal(draws(canvas.resized), 0);
  await rest(1500);
  frames = 0;
  await rest(100);
  assert.equal(frames, 0); // 다 다듬고 다시 쉰다
});

test('화소가 촘촘한 화면: 캔버스는 화면 화소 그대로(2 까지, 6백만 화소까지), 장면은 1.5 까지. 휴대폰은 캔버스도 장면과 같다', (t) => {
  t.after(() => { window.devicePixelRatio = 1; });
  window.devicePixelRatio = 2;
  const size = (opt) => { const { stage, canvas } = open(opt); return [canvas.width, canvas.height, +stage.renderer.getPixelRatio().toFixed(2)]; };
  assert.deepEqual(size(), [2880, 1800, 1.5]);
  assert.deepEqual(size({ size: [390, 844], quality: 'low' }), [585, 1266, 1.5]);
  const [w, h, pr] = size({ size: [2560, 1440] });
  assert.ok(w * h <= 6e6 && w / 2560 > pr);
});

test('낮에 경기를 바꿔도 밤의 선수 모양이 쌓이지 않는다', async () => {
  const { stage } = open(), rest = (ms) => new Promise((res) => setTimeout(res, ms)), counts = [];
  await stage.setVenue(jamsil, { signage: { title: 'LG 트윈스 vs 두산 베어스' } });
  stage.setMode('seat', { sectionId: '317', row: 5, seat: 7 });
  for (let k = 0; k < 4; k++) {
    await stage.setTime('night');
    await rest(k ? 100 : 3500);
    await stage.setTime('day');
    await rest(300);
    stage.setSignage({ title: k % 2 ? 'LG 트윈스 vs 두산 베어스' : 'LG 트윈스 vs KT 위즈' });
    await rest(1200);
    counts.push(stage.renderer.info.memory.geometries);
  }
  assert.deepEqual(counts.slice(1), [counts[0], counts[0], counts[0]]);
});

test('자리 비교(still): 담은 화소가 메모리에 쌓이지 않는다', async () => {
  globalThis.ImageData ??= class { constructor(w, h) { this.data = new Uint8ClampedArray(w * h * 4); } };
  setFlagsFromString('--expose_gc');
  const gc = runInNewContext('gc'), rest = (ms) => new Promise((res) => setTimeout(res, ms)), { stage } = open(), el = () => ({ clientWidth: 720, clientHeight: 900, getContext: () => ({ putImageData() {} }) });
  const held = async () => { await rest(50); gc(); await rest(50); gc(); return process.memoryUsage().arrayBuffers / 1e6; };
  await stage.setVenue(jamsil, {});
  stage.setMode('overview');
  while (!stage.state.settled) await rest(20);
  await stage.still({ sectionId: '120', row: 4, seat: 1 }, el());
  stage.setShown(false);
  const was = await held();
  for (let k = 2; k < 12; k++) assert.equal(await stage.still({ sectionId: '120', row: 4, seat: k }, el()), true);
  const now = await held();
  assert.ok(now - was < 8, `${was.toFixed(0)} → ${now.toFixed(0)}MB`); // 한 장이 2.6MB
});

test('자리 비교(setPair): 장면은 쉰 채 유리만 그리다 다 움직이면 멈추고, 닫으면 가려진 무대는 그리지 않는다', async (t) => {
  const media = [], ask = globalThis.matchMedia;
  globalThis.matchMedia = () => (media.push(ask()), media.at(-1));
  t.after(() => { globalThis.matchMedia = ask; });
  const { stage, st, canvas } = open(), rest = (ms) => new Promise((res) => setTimeout(res, ms));
  let left = 0, frames = 0, asked = 0;
  const pic = () => Object.assign(element(), { getBoundingClientRect: () => { asked++; return { x: 0, y: 0, width: 720, height: 900 }; } });
  const skin = { box: new Float32Array(32), how: new Float32Array(24), mark: new Float32Array(16), markHow: new Float32Array(8), get moving() { return left > 0; }, step() { left--; } };
  await stage.setVenue(jamsil, {});
  stage.setGlass(skin);
  while (!stage.state.settled) await rest(20);
  stage.setShown(false);
  stage.on('frame', () => frames++);
  const put = async (n) => { left = 5; stage.setPair(Number.isInteger(n) ? Array.from({ length: n }, pic) : n); await rest(80); };
  canvas.getBoundingClientRect = pic().getBoundingClientRect;
  await put(false);
  assert.deepEqual([left, frames], [0, 0]); // 두 그림을 담는 동안에도 유리는 지금 장면 위에서 움직인다
  assert.ok(asked); // 붙든 장면을 캔버스 자리에 깐다
  asked = 0;
  await put(0);
  assert.deepEqual([left, asked], [0, 0]); // 둘 다 못 담았으면 붙든 장면도 걷는다(어두운 바탕)
  await put(2);
  const draws = st.draws;
  assert.equal(left, 0); // 다 움직일 때까지 그렸다
  await rest(60);
  assert.deepEqual([st.draws, frames], [draws, 0]); // 그 뒤로는 쉰다. 장면은 한 번도 그리지 않았다
  // 창 크기나 화소 비율을 바꾸면 캔버스가 지워진다 — 그 자리에서, 새로 잰 자리에 있던 그림을 다시 깐다
  for (const change of [() => { canvas.clientWidth -= 100; canvas.resized(); }, () => media.at(-1).fire('change')]) {
    const was = st.draws;
    asked = 0;
    change();
    assert.ok(st.draws > was && asked === 2 && !frames);
  }
  await put(null);
  assert.equal(left, 5);
});

test('자리 비교(still): 읽기 직전이나 읽는 도중에 그래픽 연결이 끊겨도 줄 선 것까지 false 로 풀린다', async () => {
  globalThis.ImageData ??= class { constructor(w, h) { this.data = new Uint8ClampedArray(w * h * 4); } };
  const el = () => ({ clientWidth: 72, clientHeight: 90, getContext: () => ({ putImageData() {} }) });
  for (const when of ['onDraw', 'onWait']) {
    let arm = false;
    const o = open({ [when]: (s) => { if (arm && !s.lost) { s.lost = true; setTimeout(() => o.canvas.fire('webglcontextlost'), 10); } } }); // 알림은 늦게 온다
    await o.stage.setVenue(jamsil, {});
    o.stage.setMode('overview');
    while (!o.stage.state.settled) await new Promise((res) => setTimeout(res, 20));
    await o.stage.still({ sectionId: '120', row: 4, seat: 11 }, el());
    o.stage.setShown(false); // 화면을 그리다 끊기지 않게
    arm = true;
    const cut = Promise.all([o.stage.still({ sectionId: '120', row: 4, seat: 12 }, el()), o.stage.still({ sectionId: '120', row: 4, seat: 13 }, el())]);
    assert.deepEqual(await Promise.race([cut, new Promise((res) => setTimeout(() => res('안 풀림'), 3000))]), [false, false], when);
    o.st.lost = arm = false; // three 는 끊긴 동안 끝없이 되묻는다 — 치우기 전에 놓아준다
    await new Promise((res) => setTimeout(res, 50));
  }
});

test('자리 비교(still): 부른 차례로 담고 화면은 그대로다 — 거두거나 구장을 바꾸면 남은 것은 오류 없이 버린다', async () => {
  globalThis.ImageData ??= class { constructor(w, h) { this.data = new Uint8ClampedArray(w * h * 4); } };
  const seat = { sectionId: '120', row: 4, seat: 11 }, log = [], el = (name) => ({ clientWidth: 72, clientHeight: 90, getContext: () => ({ putImageData: () => log.push(name) }) });
  for (const quality of ['high', 'low']) {
    const { stage } = open({ quality });
    await stage.setVenue(jamsil, { signage: { title: 'LG 트윈스 vs 두산 베어스' } });
    stage.setMode('section', { sectionId: '317' });
    while (!stage.state.settled) await new Promise((res) => setTimeout(res, 20));
    const size = new THREE.Vector2(), look = () => { stage.renderer.getSize(size); return [...size, ...stage.camera.position, ...stage.camera.quaternion, ...stage.camera.projectionMatrix.elements, stage.state.mode, stage.state.payload.sectionId]; };
    await new Promise((res) => setTimeout(res, 1500)); // 섞던 값과 옮김이 다 가라앉게
    const was = look(), a = el('a');
    let told = 0;
    stage.on('modechange', () => told++);
    log.length = 0;
    assert.deepEqual(await Promise.all([stage.still(seat, a), stage.still({ sectionId: '317', row: 5, seat: 7 }, el('b')), stage.still({ sectionId: '없음', row: 0, seat: 0 }, el('c'))]), [true, true, false]);
    assert.deepEqual([log, a.width, a.height, told], [['a', 'b'], 72, 90, 0]);
    look().forEach((v, i) => assert.ok(v === was[i] || Math.abs(v - was[i]) < 1e-3, `${i} ${was[i]} → ${v}`));
    const cut = [stage.still(seat, el('d')), stage.still(seat, el('e'))];
    stage.still(null);
    assert.deepEqual(await Promise.all(cut), [false, false]);
    const gone = [stage.still(seat, el('f')), stage.still(seat, el('g'))], next = stage.setVenue(gocheok, {});
    assert.deepEqual(await Promise.all(gone), [false, false]);
    await next;
    const left = stage.still({ sectionId: '119', row: 4, seat: 5 }, el('h'));
    stage.dispose();
    assert.equal(await left, false);
    assert.deepEqual(log, ['a', 'b']);
  }
});

test('자리 비교(still): 좌석으로 나는 도중에 화면이 가려져도 끝까지 담고, 다시 보이면 그 좌석에 도착해 있다', async () => {
  globalThis.ImageData ??= class { constructor(w, h) { this.data = new Uint8ClampedArray(w * h * 4); } };
  const { stage } = open(), rest = (ms) => new Promise((res) => setTimeout(res, ms)), el = () => ({ clientWidth: 72, clientHeight: 90, getContext: () => ({ putImageData() {} }) }), told = [];
  await stage.setVenue(jamsil, { signage: { title: 'LG 트윈스 vs 두산 베어스' } });
  stage.setMode('overview');
  while (!stage.state.settled) await rest(20);
  const seat = { sectionId: '317', row: 5, seat: 0 };
  stage.on('modechange', (e) => told.push(e.settled));
  stage.setMode('seat', seat);
  await rest(50);
  stage.setShown(false);
  await rest(60);
  assert.equal(stage.state.settled, false);
  const shots = Promise.all([stage.still(seat, el()), stage.still({ sectionId: '120', row: 4, seat: 13 }, el())]);
  assert.deepEqual(await Promise.race([shots, rest(8000).then(() => '끝나지 않음')]), [true, true]);
  await rest(2200); // 비행 시간이 다 지난 뒤 돌아온다
  assert.deepEqual([told, stage.state.payload.sectionId], [[false], '317']);
  const first = new Promise((res) => { const off = stage.on('frame', () => { off(); res(stage.state.settled); }); });
  stage.setShown(true);
  assert.equal(await first, true);
  const [x, y, z] = jamsil.seatPosition('317', 5, 0);
  assert.ok(stage.camera.position.distanceTo(new THREE.Vector3(x, y, z)) < 3);
  assert.deepEqual(told, [false, true]);
  stage.dispose();
});

test('세로 화면의 아래 판(bottom): 홈플레이트와 고른 구역이 판 위에 남고, 판을 여닫아도 둘러본 각도가 남고, 옮긴 화면에서 바로 집힌다', async () => {
  const { stage, canvas } = open({ size: [390, 844], quality: 'low' }), cam = stage.camera, turn = () => cam.getWorldDirection(new THREE.Vector3());
  let last = 0;
  stage.on('frame', () => (last = performance.now()));
  const still = async () => { last = performance.now(); while (!stage.state.settled || performance.now() - last < 600) await new Promise((res) => setTimeout(res, 50)); };
  await stage.setVenue(jamsil, { signage: { title: 'LG 트윈스 vs 두산 베어스' } });
  const seat = { sectionId: '317', row: 5, seat: 7 };
  stage.setMode('seat', seat);
  await still();
  const flat = [...cam.projectionMatrix.elements];
  stage.setInsets({ bottom: 220 });
  await still();
  const home = stage.project([0, 0, 0]);
  assert.ok(home.visible && home.y < 624 * 0.8 && home.x > 0 && home.x < 390, `홈 ${home.x} ${home.y}`);
  // 끌어서 둘러본 뒤 판을 닫았다 열면 그 시선으로 돌아온다
  const drag = { pointerType: 'touch', pointerId: 1, button: 0, clientY: 300 };
  canvas.fire('pointerdown', { ...drag, clientX: 100 }); canvas.fire('pointermove', { ...drag, clientX: 200 }); canvas.fire('pointerup', { ...drag, clientX: 200 });
  await still();
  const at = turn();
  stage.setInsets({});
  await still();
  assert.ok(turn().angleTo(at) < 0.3 && cam.zoom === 1, `${turn().angleTo(at)} ${cam.zoom}`);
  assert.ok(cam.projectionMatrix.elements.every((v, i) => Math.abs(v - flat[i]) < 0.01));
  stage.setInsets({ bottom: 220 });
  await still();
  assert.ok(turn().angleTo(at) < 1e-3, `둘러본 각도 ${turn().angleTo(at)}`);
  // 구역 판
  stage.setMode('section', { sectionId: '120' });
  stage.setInsets({ bottom: 557 });
  await still();
  const s = jamsil.sectionById['120'], got = [];
  stage.on('seatclick', (e) => got.push([e.row, e.seat]));
  s.rows.forEach((n, row) => { for (const q of [0, n - 1]) { const [x, y, z] = jamsil.seatPosition('120', row, q), p = stage.project([x, y + 0.45, z]); assert.ok(p.visible && p.y > 0 && p.y < 287, `${row}열 ${p.x} ${p.y}`); } });
  const [x, y, z] = jamsil.seatPosition('120', 4, 11), p = stage.project([x, y + 0.6, z]), tap = { pointerType: 'touch', pointerId: 1, button: 0, clientX: p.x, clientY: p.y };
  canvas.fire('pointerdown', tap); canvas.fire('pointerup', tap);
  assert.deepEqual(got, [[4, 11]]);
  // 옆에 보이는 다른 구역을 누르면 그 구역이 잡힌다
  const hit = [];
  let picked = null;
  stage.on('sectionclick', (e) => (picked = e.sectionId));
  for (const o of jamsil.sections) {
    const row = o.rows.length >> 1, [x, y, z] = jamsil.seatPosition(o.id, row, o.rows[row] >> 1), p = stage.project([x, y + 0.45, z]);
    if (o.id === '120' || !p.visible || p.y > 280) continue;
    picked = null;
    canvas.fire('pointerdown', { ...tap, clientX: p.x, clientY: p.y }); canvas.fire('pointerup', { ...tap, clientX: p.x, clientY: p.y });
    hit.push([o.id, picked]);
  }
  assert.ok(hit.length > 5 && hit.every(([want, id]) => want === id), JSON.stringify(hit));
  stage.dispose();
});
