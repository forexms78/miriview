import test from 'node:test';
import assert from 'node:assert/strict';
import { buildVenueModel } from '../src/model/index.js';
import { BALLPARKS } from '../src/data/ballparks.js';
import { getSeatStates, getSectionSummary, seatIndex } from '../src/inventory.js';

test('재고는 결정적이고, 내 예매는 판매됨·장바구니는 2로 덮인다', () => {
  const model = buildVenueModel(BALLPARKS[0]);
  const sec = model.sections[10];
  const a = getSeatStates(model, 'g1', sec.id, [], []);
  assert.deepEqual(a, getSeatStates(model, 'g1', sec.id, [], []));
  assert.equal(a.length, sec.seatCount);
  assert.notDeepEqual(a, getSeatStates(model, 'g2', sec.id, [], []));

  // 전체 판매율이 등급 범위 안
  let sold = 0, all = 0;
  for (const s of model.sections) for (const v of getSeatStates(model, 'g1', s.id, [], [])) { sold += v; all++; }
  assert.ok(sold / all > 0.5 && sold / all < 0.95, `판매율 ${sold / all}`);

  // 빈 좌석 둘을 골라 하나는 예매, 하나는 장바구니에
  const free = [];
  for (let r = 0; r < sec.rows.length && free.length < 2; r++)
    for (let s = 0; s < sec.rows[r] && free.length < 2; s++) if (a[seatIndex(sec, r, s)] === 0) free.push([r, s]);
  const item = ([row, seat]) => ({ type: 'seat', venueId: model.id, eventId: 'g1', sectionId: sec.id, row, seat });
  const orders = [{ items: [item(free[0])] }];
  const cart = [item(free[1])];
  const b = getSeatStates(model, 'g1', sec.id, orders, cart);
  assert.equal(b[seatIndex(sec, ...free[0])], 1);
  assert.equal(b[seatIndex(sec, ...free[1])], 2);
  // 다른 경기에는 덮이지 않는다
  assert.deepEqual(getSeatStates(model, 'g2', sec.id, orders, cart), getSeatStates(model, 'g2', sec.id, [], []));
  // 남은 좌석은 둘 줄어든다
  const left0 = getSectionSummary(model, 'g1', sec.id, [], []).left;
  assert.equal(getSectionSummary(model, 'g1', sec.id, orders, cart).left, left0 - 2);
});

test('페스티벌 매수는 한 번 주문(장바구니) 기준 — 표 종류·날짜가 달라도 합치고, 다른 곳·지난 예매는 세지 않는다', async () => {
  const { state, set, passCount, itemsAt } = await import('../src/store.js');
  const pass = (venueId, ticketId, dayIds, qty) => ({ type: 'pass', venueId, ticketId, dayIds, qty, unitPrice: 1000 });
  set({
    cart: [pass('a', '1day', ['d1'], 2), pass('a', '3day', ['d1', 'd2', 'd3'], 1), pass('b', '1day', ['d1'], 3)],
    orders: [{ items: [pass('a', '1day', ['d2'], 4)] }],
  });
  assert.equal(passCount('a'), 3);
  assert.equal(passCount('b'), 3);
  assert.equal(itemsAt(state.cart, 'a').length, 2);
});
