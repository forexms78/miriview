import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/router.js';
import { VENUES, venueById, won, dayGroups, byDate, longDate, hasLight, lightOf } from '../src/ui/common.js';
import { state, set, cleanOrders, loadOrders, eventFor } from '../src/store.js';
import { words } from '../src/ui/loading.js';

test('주소 해석 — 깨진 % 는 던지지 않고, 객체 기본 이름은 경기장이 아니다', () => {
  assert.deepEqual(parse('#/v/%'), { name: 'venue', venueId: '%', sectionId: null, row: null, seat: null });
  assert.equal(parse('#/v/jamsil/%E0%A4%A').sectionId, '%E0%A4%A');
  assert.deepEqual(parse('#/v/jamsil/101/3-5'), { name: 'venue', venueId: 'jamsil', sectionId: '101', row: 2, seat: 4 });
  for (const id of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) assert.equal(venueById[id], undefined, id);
  assert.ok(venueById.jamsil);
});

test('저장값 거르기 — 온전한 주문만 남고, 숫자가 아닌 금액은 화면에 그대로 나가지 않는다', () => {
  const seat = { type: 'seat', venueId: 'jamsil', eventId: 'g1', sectionId: '101', row: 0, seat: 1, zoneId: 'z', price: 1000 };
  const pass = { type: 'pass', venueId: 'f', ticketId: 't', dayIds: ['d1'], qty: 2, unitPrice: 500 };
  const ok = { id: 'MR-1', createdAt: 1, total: 2000, items: [seat, pass] };
  assert.deepEqual(cleanOrders([ok]), [ok]);
  const bad = [
    null,
    {},
    { ...ok, id: 1 },
    { ...ok, total: '<img src=x onerror=alert(1)>' },
    { ...ok, createdAt: 'x' },
    { ...ok, items: [] },
    { ...ok, items: [null] },
    { ...ok, items: [{ ...seat, type: 'x' }] },
    { ...ok, items: [{ ...seat, row: '1' }] },
    { ...ok, items: [{ ...pass, qty: '<b>' }] },
  ];
  assert.deepEqual(cleanOrders([...bad, ok]), [ok]);
  assert.deepEqual(cleanOrders({}), []);
  assert.equal(won('<b>'), '0원');
});

test('저장 판 — 구역 번호가 바뀌기 전 예매는 페스티벌 표만 옮기고, 새 판이 있으면 새 판만 읽는다', (t) => {
  const seat = { type: 'seat', venueId: 'jamsil', eventId: 'g1', sectionId: '120', row: 4, seat: 11, zoneId: 'red', price: 1000 };
  const pass = { type: 'pass', venueId: 'pentaport', ticketId: 't', dayIds: ['d1'], qty: 2, unitPrice: 500 };
  const park = { id: 'MR-1', createdAt: 1, total: 1000, items: [seat] }, fest = { id: 'MR-2', createdAt: 2, total: 1000, items: [pass] };
  const box = { 'miriview.orders': JSON.stringify([park, fest]) };
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => box[k] ?? null } });
  t.after(() => (before ? Object.defineProperty(globalThis, 'localStorage', before) : delete globalThis.localStorage));
  assert.deepEqual(loadOrders(), [fest]);
  const outfield = { ...park, id: 'MR-3', items: [{ ...seat, sectionId: '401' }] };
  box['miriview.orders.v2'] = JSON.stringify([park, fest, outfield]); // 잠실 외야만 자리가 바뀌었다
  assert.deepEqual(loadOrders(), [park, fest]);
  box['miriview.orders.v3'] = JSON.stringify([outfield]);
  assert.deepEqual(loadOrders(), [outfield]);
  box['miriview.orders.v3'] = '[]'; // 새 판에서 다 취소했으면 옛 예매가 되살아나지 않는다
  assert.deepEqual(loadOrders(), []);
});

test('구장별 경기 기억 — 다른 곳에 갔다 와도 마지막에 고른 경기로', () => {
  const v = { id: 'jamsil', games: [{ id: 'g1' }, { id: 'g2' }] };
  set({ eventByVenue: {} });
  assert.equal(eventFor(v), 'g1');
  set({ eventByVenue: { ...state.eventByVenue, jamsil: 'g2' } });
  assert.equal(eventFor(v), 'g2');
  assert.equal(eventFor({ id: 'gocheok', games: [{ id: 'g1' }] }), 'g1');
  set({ eventByVenue: { jamsil: 'gone' } }); // 데이터에서 사라진 경기면 첫 경기
  assert.equal(eventFor(v), 'g1');
  assert.equal(eventFor({ id: 'f' }), null); // 페스티벌
});

test('경기 고르기 목록 — 날짜순으로 보이고, 처음 여는 경기는 자료의 첫 경기 그대로', () => {
  const v = venueById.gwangju; // 자료 순서는 4.10 · 4.4 · 5.5
  assert.deepEqual(byDate(v.games).map((g) => `${g.id} ${longDate(g.dateLabel).slice(0, -4)}`), ['g2 4월 4일', 'g1 4월 10일', 'g3 5월 5일']);
  set({ eventByVenue: {} });
  assert.equal(eventFor(v), 'g1');
});

test('낮 · 밤 — 14시 경기는 낮, 17시부터 밤, 돔과 페스티벌에는 없다', () => {
  for (const v of VENUES) for (const g of v.games ?? [null]) {
    const day = hasLight(v) && g.time < '17:00';
    assert.equal(lightOf(v, g?.id), day ? 'day' : 'night', `${v.id} ${g?.time}`);
  }
  assert.equal(hasLight(venueById.gocheok), false);
  assert.equal(hasLight(venueById.pentaport), false);
  assert.ok(VENUES.some((v) => v.games?.some((g) => lightOf(v, g.id) === 'day')));
});

test('기다리는 말 — 모든 곳에 세 단계가 있고, 지하철역이 없으면 버스로', () => {
  for (const v of VENUES) {
    const w = words(v);
    assert.equal(w.now.length, 3, v.id);
    assert.equal(w.stops.length, 3, v.id);
    assert.ok(![...w.now, ...w.stops].join().includes('undefined'), v.id);
  }
  assert.equal(words(venueById.jamsil).now[1], '종합운동장역에서 나와 걸어가는 중');
  assert.equal(words(venueById.edck).stops[1], '셔틀버스 정류장');
});

test('표의 날짜 묶음 — 이어진 날 묶음, 요일이 정해진 표는 그 날 하나', () => {
  const v = { days: [{ id: 'd1' }, { id: 'd2' }, { id: 'd3' }] };
  const ids = (t) => dayGroups(v, t).map((g) => g.map((d) => d.id).join());
  assert.deepEqual(ids({ dayCount: 1 }), ['d1', 'd2', 'd3']);
  assert.deepEqual(ids({ dayCount: 2 }), ['d1,d2', 'd2,d3']);
  assert.deepEqual(ids({ dayCount: 3 }), ['d1,d2,d3']);
  assert.deepEqual(ids({ dayCount: 1, dayIds: ['d2'] }), ['d2']);
});

// ---- 스토어 ↔ 무대 — 평면 무대를 가짜 화면에 올려 실제로 누른다 ----
test('무대 이어 붙이기 — 덮인 구장은 안 눌리고, 짓는 동안 가리킴이 남지 않고, 노선도는 가는 곳을 말한다', async (t) => {
  const byId = {}, hash = [];
  const el = () => {
    const on = {}, kids = [];
    return {
      on, style: { setProperty() {} }, dataset: {}, classList: { toggle() {}, remove() {} }, clientWidth: 800, clientHeight: 600, offsetTop: 0, firstChild: { offsetWidth: 0 },
      setAttribute() {}, removeEventListener() {}, replaceWith(x) { byId.stage = x; }, addEventListener: (k, f) => { on[k] = f; }, getBoundingClientRect: () => ({ left: 0, top: 0 }),
      querySelector: () => (kids[9] ??= el()), querySelectorAll: () => [0, 1, 2].map((i) => (kids[i] ??= el())), getContext: () => new Proxy({}, { get: () => () => ({}), set: () => true }),
    };
  };
  const fake = {
    document: { getElementById: (id) => (byId[id] ??= el()), createElement: el, querySelector: () => null, body: el() }, matchMedia: () => ({ matches: true }), innerWidth: 800, innerHeight: 600, devicePixelRatio: 1,
    ResizeObserver: class { constructor(f) { this.f = f; } observe() { this.f(); } disconnect() {} }, requestAnimationFrame: (f) => setTimeout(f), cancelAnimationFrame: clearTimeout,
    location: { hash: '' }, history: { pushState: (_, __, h) => { hash.push(h); } },
  };
  const was = Object.keys(fake).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const k in fake) Object.defineProperty(globalThis, k, { configurable: true, writable: true, value: fake[k] });
  const link = await import('../src/link.js'), { onRoute, modelOf } = await import('../src/actions.js'), { subscribe } = await import('../src/store.js');
  const off = subscribe(link.sync), rest = () => new Promise((r) => setTimeout(r, 30));
  t.after(() => { off(); link.stage.dispose(); for (const [k, d] of was) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k]; });
  const tap = ([x, y, z]) => { const q = link.stage.project([x, y, z]), e = { clientX: q.x, clientY: q.y, pointerId: 1, pointerType: 'mouse' }; for (const k of ['pointermove', 'pointerdown', 'pointerup']) byId.stage.on[k](e); };
  const stop = () => byId.boot.querySelectorAll()[1].textContent, sec = (id) => modelOf(id).sectionById['116'];

  // 3D 를 받는 동안(무대 없음) 고른 곳이 바뀌면 역 이름도 바뀐다
  set({ load: true, previewId: 'jamsil' });
  assert.equal(stop(), '종합운동장역');
  set({ previewId: 'sajik' });
  assert.equal(stop(), '사직역');

  onRoute(parse('#/v/jamsil'));
  await link.makeStage(false);
  await rest();
  assert.equal(state.load, false);

  // 등급을 펼치고 들어가도 구역 · 좌석에서는 다른 등급이 어두워지지 않는다. 목록은 펼친 채 남는다
  set({ zone: sec('jamsil').zoneId, zoneFilter: sec('jamsil').zoneId });
  onRoute(parse('#/v/jamsil/116'));
  assert.deepEqual([state.zoneFilter, state.zone], [null, sec('jamsil').zoneId]);
  onRoute(parse('#/v/jamsil'));
  assert.equal(state.zoneFilter, sec('jamsil').zoneId);
  await rest();

  // 구장 화면에서는 눌리고, 결제 · 담은 것 · 내 예매에서는 안 눌린다
  tap(sec('jamsil').center);
  assert.equal(hash.pop(), '#/v/jamsil/116');
  for (const cover of [{ checkout: 'review' }, { checkout: 'paying' }, { panel: 'cart' }]) {
    set(cover);
    tap(sec('jamsil').center);
    set({ checkout: null, panel: null });
    assert.deepEqual(hash, [], JSON.stringify(cover));
  }
  set({ orders: [{ id: 'MR-1', createdAt: 1, total: 1, items: [{ type: 'seat', venueId: 'jamsil', eventId: 'g1', sectionId: '116', row: 0, seat: 0, zoneId: 'z', price: 1 }] }] });
  onRoute(parse('#/orders'));
  await rest();
  set({ model: null }); // 내 예매로 바로 들어온 때
  tap(modelOf('jamsil').seatPosition('116', 0, 0));
  assert.deepEqual(hash, []);

  // 짓는 동안의 누름은 버리고, 앞 구장의 가리킴은 남지 않으며, 없는 자리를 가리켜도 던지지 않는다
  onRoute(parse('#/v/jamsil'));
  await rest();
  set({ hover: { sectionId: '116' } });
  set({ venue: venueById.gocheok, model: modelOf('gocheok'), route: parse('#/v/gocheok'), eventId: 'g1' });
  assert.deepEqual([state.load, state.hover, stop()], [true, null, '구일역']);
  tap(sec('gocheok').center);
  assert.deepEqual(hash, []);
  await rest();
  assert.equal(state.load, false);
  assert.equal(modelOf('gocheok').seatPosition('116', 8, 0), null);
  set({ hover: { sectionId: '116', row: 8, seat: 0 } });
  link.placeLabel();
  set({ hover: null, orders: [] });
});
