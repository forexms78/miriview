// 새 구장을 미리 짓고 그려 두는 동안(stage.js setVenue 의 데우기) 끼어드는 일들 — 가짜 WebGL 위에서 진짜 무대와 장면을 돌린다. 그림이 맞는지는 여기서 가리지 못한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildVenueModel } from '../src/model/index.js';
import { BALLPARKS } from '../src/data/ballparks.js';
import { FESTIVALS } from '../src/data/festivals.js';

const any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : any), apply: () => any, construct: () => any, set: () => true });
const gl2 = WebGLFake();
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
      getProgramParameter: (_, p) => (p === code('ACTIVE_UNIFORMS') || p === code('ACTIVE_ATTRIBUTES') ? 0 : true), getShaderParameter: () => true,
      getProgramInfoLog: () => '', getShaderInfoLog: () => '', getInternalformatParameter: () => new Int32Array([4]), checkFramebufferStatus: () => code('FRAMEBUFFER_COMPLETE'), getError: () => 0,
      attachShader: (p, s) => { if (!p || !s) throw new TypeError('attachShader null'); p.name ??= s.name; }, linkProgram: () => { st.linked++; },
      shaderSource: (s, t) => { s.name = t.match(/#define SHADER_NAME (.*)/)?.[1] || t.match(/#define SHADER_TYPE (.*)/)?.[1]; }, useProgram: (p) => { prog = p; },
      bindFramebuffer: (t, f) => { if (t !== code('READ_FRAMEBUFFER')) to = f; }, bindRenderbuffer: (t, r) => { rb = r; }, renderbufferStorageMultisample: () => { rb.many = true; },
      framebufferTexture2D: (t, a) => { if (to) (to.has ??= new Set()).add(a); }, framebufferRenderbuffer: (t, a) => { if (to) (to.has ??= new Set()).add(a + (rb?.many ? '여럿' : '')); },
      enable: (c) => { if (c === code('BLEND')) blend = true; }, disable: (c) => { if (c === code('BLEND')) blend = false; },
      fenceSync: () => { st.fences++; return opt.fence === 'none' || st.lost ? null : { kind: 'sync' }; },
      getSyncParameter: (s) => { if (!s) throw new TypeError('getSyncParameter null'); return opt.fence === 'never' ? 0 : code('SIGNALED'); },
    };
    for (const k of ['Program', 'Shader', 'Buffer', 'Texture', 'Framebuffer', 'Renderbuffer', 'VertexArray']) { fn['create' + k] = made(k); fn['delete' + k] = gone(k); }
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) fn[k] = () => { st.draws++; st.used.set([st.ids.get(prog) ?? (st.ids.set(prog, st.ids.size), st.ids.size - 1), to ? [...(to.has ?? [])].sort() : '화면', blend].join(), prog?.name); opt.onDraw?.(st); };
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
const kitFile = readFileSync(new URL('../src/three/kit.bin', import.meta.url));
globalThis.fetch = async () => new Response(kitFile);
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
    }
    stage.dispose();
  }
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

test('같은 구역이라도 12m 넘게 옮기는 비행은 짧게 하지 않는다 — 관중을 새 자리에 맞추기 전에 사람들 속을 뚫고 간다', async () => {
  const { stage } = open();
  const ends = (s) => { const last = s.rows.length - 1, k = s.rows[last] - 1, a = jamsil.seatPosition(s.id, 0, 0), b = jamsil.seatPosition(s.id, last, k); return [{ sectionId: s.id, row: 0, seat: 0 }, { sectionId: s.id, row: last, seat: k }, Math.hypot(...a.map((v, i) => v - b[i]))]; };
  const [A, B] = jamsil.sections.filter((s) => s.kind === 'seats').map(ends).find(([, , d]) => d > 14 && d < 28);
  await stage.setVenue(jamsil, { signage: { title: 'LG 트윈스 vs 두산 베어스' } });
  const go = (p) => new Promise((res) => { const t0 = performance.now(), off = stage.on('modechange', (e) => { if (e.settled) { off(); res(performance.now() - t0); } }); stage.setMode('seat', p); });
  await go(A);
  assert.ok(await go(B) > 750);
  stage.dispose();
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
        await wait(1300);
        assert.deepEqual([...st.used].filter(([k]) => !was.has(k)).map(([, name]) => name), [], `${m.data.name} ${mode}`);
      }
      assert.equal(st.linked, linked);
    } finally { globalThis.requestAnimationFrame = raf; stage.dispose(); }
  }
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

test('구역과 좌석을 오가는 비행 도중에 카메라 가까운 사람이 한 장에 나타나거나 사라지지 않는다', async () => {
  const real = [performance.now, globalThis.requestAnimationFrame], sajik = model('sajik');
  let v = performance.now();
  performance.now = () => v;
  globalThis.requestAnimationFrame = (f) => setTimeout(() => f((v += 1000 / 60)), 0).unref(); // 한 장에 1/60 초씩
  try {
    for (const [m, id] of [[jamsil, '208'], [jamsil, '120'], [sajik, '129']]) {
      const { stage } = open(), s = m.sectionById[id], sold = (k) => k % 5 > 0;
      taken.length = 0;
      await stage.setVenue(m, { signage: { title: 'LG 트윈스 vs 두산 베어스', lines: [] } });
      for (const x of m.sections) if (x.kind === 'seats') stage.setSeatStates(x.id, new Uint8Array(x.seatCount).map((_, k) => +sold(k)));
      let body;
      taken[0].g.traverse((o) => { if (!body && o.userData.noAO && o.isInstancedMesh && o.geometry.attributes.aSkin) body = o; });
      // 셰이더의 접는 식을 그대로 셈한다
      const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
      body.material.onBeforeCompile(sh);
      const grow = new Function('aLit', 'wp', 'uMe', 'uAll', 'mix', 'step', 'distance', `return ${sh.vertexShader.match(/\bfold = (.*);/)[1]}`), at = new THREE.Vector3();
      const size = (k) => grow({ z: sent.lit[k * 3 + 2] }, at.fromArray(sent.a, k * 16 + 12), sh.uniforms.uMe.value, sh.uniforms.uAll.value, (x, y, t) => x + (y - x) * t, (e, x) => +(x >= e), (p, q) => p.distanceTo(q));
      let sent = null, was = null, name = '', frames = 0, worst = [0], kept = 0;
      body.frustumCulled = false;
      body.onBeforeRender = (r, sc, cam) => {
        const { instanceMatrix: im, geometry: { attributes: { aLit } } } = body;
        if (sent?.v !== im.version) sent = { v: im.version, a: im.array.slice(), lit: aLit.array.slice() }; // 셈해 두기만 하고 아직 올리지 않은 것은 화면에 없다
        const now = new Map();
        for (let k = 0; k < body.count; k++) {
          if (at.fromArray(sent.a, k * 16 + 12).distanceTo(cam.position) < 20) now.set([at.x, at.y, at.z].join(), size(k));
        }
        // 앞 장에도 20m 안이던 자리만: 멀리서 다가온 것은 나타난 것이 아니다. 목록에 없던 사람은 크기 0
        const eye = cam.position.clone();
        if (was) for (const key of new Set([...now.keys(), ...was.now.keys()])) {
          at.fromArray(key.split(',').map(Number));
          if (at.distanceTo(was.eye) >= 20 || at.distanceTo(eye) >= 20) continue;
          const d = Math.abs((now.get(key) ?? 0) - (was.now.get(key) ?? 0));
          kept++;
          if (d > worst[0]) worst = [d, `${m.data.name} ${id} ${name} ${frames}번째 장`];
        }
        was = { now, eye };
        frames++;
      };
      const fly = (mode, p) => new Promise((res) => { frames = 0; name = mode; const off = stage.on('modechange', (e) => { if (e.settled) { off(); res(); } }); stage.setMode(mode, p); });
      const seat = { sectionId: id, row: s.rows.length >> 1, seat: s.rows[s.rows.length >> 1] >> 1 };
      await fly('section', { sectionId: id });
      worst = [0]; // 전체 보기에서 들어올 때는 본다고 약속하지 않는다
      await fly('seat', seat);
      while (sh.uniforms.uAll.value < 1) await new Promise((res) => { const off = stage.on('frame', () => { off(); res(); }); });
      const full = Array.from({ length: body.count }, (_, k) => size(k)), all = body.count;
      body.onBeforeShadow();
      assert.ok(body.count < all && full.every((x, k) => x === +(k < body.count)), `${id}: 그늘을 드리우는 사람과 보이는 사람이 다르다`);
      body.onAfterShadow();
      assert.equal(body.count, all);
      await fly('section', { sectionId: id });
      assert.ok(kept > 1000, `${id}: 가까운 사람을 거의 못 봤다(${kept})`);
      assert.ok(worst[0] < 0.07, worst.join(' ')); // 비행의 가장 빠른 걸음이 한 장에 0.056
      stage.dispose();
    }
  } finally {
    [performance.now, globalThis.requestAnimationFrame] = real;
  }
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

test('눕힌 휴대폰: 글자 자리(avoid)를 알리면 구역 보기만 옆으로 비키고, 좌석 시야 · 전체 보기의 구도는 그대로다', async () => {
  const { stage } = open({ size: [900, 390] }), m = model('munhak'), rest = (ms) => new Promise((res) => setTimeout(res, ms)), off = () => -(stage.camera.view?.enabled ? stage.camera.view.offsetX : 0);
  const avoid = { name: [142, 192, 441, 246], game: [647, 22, 872, 78], acts: [0, 0, 0, 0] }, tight = { ...avoid, acts: [649, 322, 872, 362] }, seat = { sectionId: '401B', row: 3, seat: 4 };
  let last = 0;
  stage.on('frame', () => (last = performance.now()));
  const still = async () => { last = performance.now(); while (!stage.state.settled || performance.now() - last < 600) await rest(50); }; // 다 옮기고 나면 그리기를 멈춘다
  await stage.setVenue(m, { signage: { title: 'LG 트윈스 vs 두산 베어스' } });
  const go = async (mode, at, ins) => { stage.setInsets(ins); stage.setMode(mode, at); await still(); return [off(), ...stage.camera.position.toArray(), ...stage.camera.quaternion.toArray()].map((v) => Math.round(v * 100) / 100); };
  const plain = {};
  for (const [mode, at] of [['overview'], ['section', seat], ['seat', seat]]) plain[mode] = await go(mode, at, {});
  for (const v of [plain.section[0], plain.seat[0]]) assert.ok(Math.abs(v) < 1); // 멈춘 화면을 여러 번 겹쳐 그리며 반 화소씩 흔든다
  const near = (a, b, msg) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.6, `${msg} ${a} / ${b}`));
  for (const [mode, at] of [['overview'], ['seat', seat]]) near(await go(mode, at, { avoid }), plain[mode], mode);
  const [px, ...pose] = await go('section', seat, { avoid });
  near(pose, plain.section.slice(1), '카메라 자리');
  assert.ok(px > 40 && px < 120, `옮긴 양 ${px}`);
  const s = m.sectionById['401B'];
  s.rows.forEach((n, row) => { for (const q of [0, n - 1]) { const [x, y, z] = m.seatPosition(s.id, row, q), p = stage.project([x, y + 0.5, z]); assert.ok(p.x < 892 && !(p.x < 441 && p.y > 192 && p.y < 246) && !(p.x > 647 && p.y < 78), `${row}열 ${p.x} ${p.y}`); } });
  // 끝까지 밀면 아래 줄이 오른쪽 아래 단추 줄 밑으로 들어가는 구역: 단추에 걸리기 전에 멈춘다
  const low = { sectionId: '418B' }, t = m.sectionById['418B'], [full] = await go('section', low, { avoid }), [part] = await go('section', low, { avoid: tight });
  assert.ok(part > 20 && part < full - 1, `단추 줄 앞에서 멈춘 양 ${part} / ${full}`);
  t.rows.forEach((n, row) => { for (let q = 0; q < n; q++) { const [x, y, z] = m.seatPosition(t.id, row, q); for (const h of [0, 0.88]) { const p = stage.project([x, y + h, z]); assert.ok(!(p.x > 649 && p.x < 872 && p.y > 322 && p.y < 362), `${row}열 ${q} ${p.x} ${p.y}`); } } });
  // 글자 자리를 걷으면(패널을 열면) 제자리로 돌아온다
  stage.setInsets({});
  await still();
  assert.ok(Math.abs(off()) < 1, `걷은 뒤 ${off()}`);
  stage.dispose();
});

test('움직임 줄이기: 구역 보기에서 휴대폰을 돌리면 새 크기의 자리로 한 번에 간다 — 옛 크기로 옮긴 데서 미끄러지지 않는다', async () => {
  const { stage, canvas } = open({ size: [667, 375], reducedMotion: true }), off = () => -(stage.camera.view?.enabled ? stage.camera.view.offsetX : 0), frames = (n) => new Promise((res) => { const end = stage.on('frame', () => { if (!--n) { end(); res(); } }); stage.wake(); });
  await stage.setVenue(model('munhak'), { signage: { title: 'LG 트윈스 vs 두산 베어스' } });
  stage.setInsets({ avoid: { name: [142, 177, 441, 231], game: [414, 22, 639, 78], acts: [416, 307, 639, 347] } });
  stage.setMode('section', { sectionId: '401B' });
  await frames(3);
  // 브라우저의 차례 그대로: 앱의 resize(글자 자리) → 한 프레임 → 캔버스 크기
  stage.setInsets({ avoid: { name: [142, 192, 441, 246], game: [647, 22, 872, 78], acts: [649, 322, 872, 362] } });
  await frames(1);
  const old = off();
  Object.assign(canvas, { clientWidth: 900, clientHeight: 390 });
  canvas.resized();
  await frames(1);
  const first = off();
  await new Promise((res) => setTimeout(res, 1500)); // 미끄러지는 중이었으면 다 가라앉을 만큼
  assert.ok(Math.abs(old - off()) > 5, `옛 크기의 자리가 달라야 가려진다 ${old} ${off()}`);
  assert.ok(Math.abs(first - off()) < 1.5, `첫 프레임 ${first} · 가라앉은 뒤 ${off()}`);
  stage.dispose();
});
