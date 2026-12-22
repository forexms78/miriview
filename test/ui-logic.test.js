import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/router.js';
import { venueById, won } from '../src/ui/common.js';
import { state, set, cleanOrders, loadOrders, eventFor } from '../src/store.js';
import { dayGroups, topView, nameInWay } from '../src/ui/hud.js';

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

test('경기 고르기 목록 — 날짜순으로 보이고, 고른 경기 표시와 처음 여는 경기는 그대로', () => {
  const v = venueById.gwangju; // 자료 순서는 4.10 · 4.4 · 5.5
  for (const [eventId, now] of [['g1', '4월 10일'], ['g2', '4월 4일'], ['none', '4월 10일']]) {
    const [head, menu] = topView({ venue: v, model: { kind: 'ballpark' }, eventId, gameMenu: true }).split('id="game-menu"');
    const rows = [...menu.matchAll(/aria-checked="(\w+)"[^>]*data-id="(\w+)".*?(\d+월 \d+일)/gs)].map((m) => m.slice(1));
    assert.deepEqual(rows.map((r) => r[1] + ' ' + r[2]), ['g2 4월 4일', 'g1 4월 10일', 'g3 5월 5일']);
    assert.deepEqual(rows.filter((r) => r[0] === 'true').map((r) => r[2]), [now]);
    assert.ok(head.includes(now));
  }
  set({ eventByVenue: {} });
  assert.equal(eventFor(v), 'g1');
});

test('표의 날짜 묶음 — 이어진 날 묶음, 요일이 정해진 표는 그 날 하나', () => {
  const v = { days: [{ id: 'd1' }, { id: 'd2' }, { id: 'd3' }] };
  const ids = (t) => dayGroups(v, t).map((g) => g.map((d) => d.id).join());
  assert.deepEqual(ids({ dayCount: 1 }), ['d1', 'd2', 'd3']);
  assert.deepEqual(ids({ dayCount: 2 }), ['d1,d2', 'd2,d3']);
  assert.deepEqual(ids({ dayCount: 3 }), ['d1,d2,d3']);
  assert.deepEqual(ids({ dayCount: 1, dayIds: ['d2'] }), ['d2']);
});

test('이름을 피해 구역을 옮기는 것은 눕힌 휴대폰의 구역 보기뿐이다', () => {
  const s = { phase: 'section', panel: null, route: { sectionId: 'a' }, model: { sectionById: { a: { kind: 'seats' }, b: { kind: 'area' } } } };
  for (const h of [375, 390, 430, 520]) assert.equal(nameInWay(s, h, false), true, `높이 ${h}`);
  for (const h of [521, 768, 900]) assert.equal(nameInWay(s, h, false), false, `높이 ${h}`);
  assert.equal(nameInWay(s, 390, true), false, '세로 화면');
  for (const p of [{ phase: 'overview' }, { phase: 'seat' }, { phase: 'home' }, { panel: 'cart' }, { route: { sectionId: 'b' } }]) assert.ok(!nameInWay({ ...s, ...p }, 390, false), JSON.stringify(p));
});
