// 주소와 누름 → 스토어. 화면(ui)과 무대(link.js)는 스토어만 본다
import { buildVenueModel } from './model/index.js';
import { state, set, setOrders, heldCount, passCount, itemsAt, total, eventFor } from './store.js';
import { format, go, up } from './router.js';
import { getSeatStates, getSectionSummary, priceOf, seatIndex } from './inventory.js';
import { venueById, seatText, listed, dayGroups, lightOf } from './ui/common.js';

const models = new Map();
export function modelOf(id) {
  if (!models.has(id)) models.set(id, buildVenueModel(venueById[id]));
  return models.get(id);
}

// ---- 알림: 눈으로 보이지 않는 일만 띄우고(toast), 단추가 바뀌어 보이는 일은 화면 읽기 프로그램에만 알린다(say) ----
let toastTimer = 0;
export function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.textContent = ''; }, 2600);
}
export const say = (text) => { document.getElementById('say').textContent = text; };

// ---- 읽기 ----
export const summary = (id) => getSectionSummary(state.model, state.eventId, id, state.orders, state.cart);
export const seatStates = (id) => getSeatStates(state.model, state.eventId, id, state.orders, state.cart);
export const cartHere = () => itemsAt(state.cart, state.venue?.id);
export const qtyOf = (items) => items.reduce((n, it) => n + (it.qty ?? 1), 0);
export const isFest = () => state.venue?.kind === 'festival';
export const orderNow = () => state.orders.find((o) => o.id === state.orderSel) ?? state.orders[0];
export const hereSeat = () => ({ venueId: state.venue.id, eventId: state.eventId, sectionId: state.route.sectionId, row: state.route.row, seat: state.route.seat });
const same = (a, b) => a.venueId === b.venueId && a.eventId === b.eventId && a.sectionId === b.sectionId && a.row === b.row && a.seat === b.seat;
export const inCart = (r) => state.cart.some((it) => same(it, r));
export const others = () => state.seen.filter((x) => !same(x, hereSeat()));
export const homeDist = (r) => {
  const [x, y, z] = modelOf(r.venueId).seatPosition(r.sectionId, r.row, r.seat);
  return Math.round(Math.hypot(x, y + 1.15, z));
};

// ---- 주소 ----
export const goVenue = (extra) => go({ name: 'venue', venueId: state.venue.id, sectionId: null, row: null, seat: null, ...extra });

export function onRoute(r) {
  const rest = { route: r, hover: null, panel: null, checkout: null, confirm: null, cmp: null };
  if (r.name !== 'venue') {
    document.title = r.name === 'orders' ? '내 예매 — 미리뷰' : '미리뷰';
    return set({ ...rest, phase: r.name, zone: null, zoneFilter: null, cmpNext: false });
  }
  const v = venueById[r.venueId];
  const back = (text, to) => { toast(text); go(to, { replace: true }); };
  if (!v) return back('없는 경기장이에요', { name: 'home' });
  const model = modelOf(v.id), sec = r.sectionId != null ? model.sectionById[r.sectionId] : null;
  if (r.sectionId != null && !(sec && listed(sec))) return back('없는 구역이에요', { ...r, sectionId: null, row: null, seat: null });
  if (r.row != null && (sec.kind !== 'seats' || seatIndex(sec, r.row, r.seat) < 0)) return back('없는 좌석이에요', { ...r, row: null, seat: null });
  const changed = state.venue?.id !== v.id, eventId = changed ? eventFor(v) : state.eventId;
  const here = r.row != null ? { venueId: v.id, eventId, sectionId: r.sectionId, row: r.row, seat: r.seat } : null;
  const seen = (changed ? [] : state.seen).filter((x) => !here || !same(x, here)), zone = changed ? null : state.zone;
  document.title = `${v.name}${sec ? ` ${sec.label}${sec.kind === 'seats' ? '구역' : ''}` : ''}${here ? ` ${seatText(r.row, r.seat)}` : ''} — 미리뷰`;
  set({
    ...rest, venue: v, model, eventId, previewId: v.id, zone, zoneFilter: sec ? null : zone, // 구역 · 좌석에서는 다른 등급을 어둡게 하지 않는다
    phase: here ? 'seat' : sec ? 'section' : 'overview',
    seen: here ? [here, ...seen] : seen,
    cmp: here && state.cmpNext && seen.length ? 0 : null, // '다른 자리 고르기'로 나갔다가 고르면 곧장 비교로 돌아온다
    cmpNext: here || changed ? false : state.cmpNext,
    light: changed ? lightOf(v, eventId) : state.light,
    lastOpened: r.sectionId ?? (changed ? null : state.lastOpened),
    lastSeat: here ?? (changed ? null : state.lastSeat),
    pick: changed ? (v.kind === 'festival' ? { ticketId: v.tickets[0].id, start: 0, qty: 1 } : null) : state.pick,
  });
}

// 한 걸음 뒤로 — 왼쪽 위 단추와 Esc 가 같이 쓴다
export function back() {
  if (state.cmp != null) return set({ cmp: null });
  if (state.checkout === 'paying') return;
  if (state.checkout?.order) return go({ name: 'home' });
  if (state.checkout) return set({ checkout: null });
  if (state.panel) return set({ panel: null });
  if (state.route.name !== 'home') up(state.route);
}

// ---- 좌석 ----
export function pickSeat(sectionId, row, seat) {
  const r = state.route, again = state.phase === 'seat' && r.sectionId === sectionId && r.row === row && r.seat === seat;
  if (again) return toggleSeat();
  if (seatStates(sectionId)[seatIndex(state.model.sectionById[sectionId], row, seat)] === 1) return toast('이미 팔린 좌석이에요');
  go({ name: 'venue', venueId: state.venue.id, sectionId, row, seat }, { replace: state.phase === 'seat' });
}

export function neighbor(d) {
  const r = state.route, seat = r.seat + d;
  if (seat < 0 || seat >= state.model.sectionById[r.sectionId].rows[r.row]) return;
  state.seen = state.seen.slice(1); // 한 칸 옆은 새로 본 자리로 치지 않는다
  go({ ...r, seat }, { replace: true });
}

export function toggleSeat(r = hereSeat()) {
  if (inCart(r)) {
    set({ cart: state.cart.filter((it) => !same(it, r)) });
    return say('내 좌석에서 뺐어요');
  }
  const sec = state.model.sectionById[r.sectionId], max = state.venue.maxTickets;
  if (seatStates(sec.id)[seatIndex(sec, r.row, r.seat)] === 1) return toast('이미 팔린 좌석이에요');
  if (heldCount(state.venue.id, state.eventId) >= max) return toast(`한 경기에 ${max}장까지 살 수 있어요`);
  set({ cart: [...state.cart, { type: 'seat', ...r, zoneId: sec.zoneId, price: priceOf(state.model, sec.zoneId, state.eventId) }] });
  say('내 좌석에 담았어요');
}

export const removeItem = (it) => set({ cart: state.cart.filter((x) => x !== it) });

export function addPass() {
  const v = state.venue, p = state.pick, t = v.tickets.find((x) => x.id === p.ticketId);
  if (p.qty + passCount(v.id) > v.maxTickets) return toast(`한 번에 ${v.maxTickets}장까지 살 수 있어요`);
  const dayIds = dayGroups(v, t)[p.start].map((d) => d.id);
  const old = state.cart.find((it) => it.type === 'pass' && it.venueId === v.id && it.ticketId === t.id && it.dayIds.join() === dayIds.join());
  set({
    cart: old ? state.cart.map((it) => (it === old ? { ...it, qty: it.qty + p.qty } : it)) : [...state.cart, { type: 'pass', venueId: v.id, ticketId: t.id, dayIds, qty: p.qty, unitPrice: t.price }],
    pick: { ...p, qty: 1 },
    panel: 'cart',
  });
  say('내 표에 담았어요');
}

// ---- 경기 · 결제 · 취소 ----
export function changeEvent(id) {
  if (id === state.eventId) return;
  const mine = cartHere();
  const run = () => set({ confirm: null, eventId: id, light: lightOf(state.venue, id), seen: [], eventByVenue: { ...state.eventByVenue, [state.venue.id]: id }, cart: state.cart.filter((it) => !mine.includes(it)) });
  if (!mine.length) return run();
  set({ confirm: { title: '경기를 바꿀까요?', text: `담은 좌석 ${mine.length}석이 비워져요`, ok: '바꾸기', run } });
}

// 가상 결제는 지금 보는 곳에 담은 것만 한 주문으로 낸다(다른 곳 것은 장바구니에 남는다)
export async function pay() {
  const items = cartHere();
  if (state.checkout !== 'review' || !items.length) return;
  set({ checkout: 'paying' });
  await new Promise((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : 900));
  if (state.checkout !== 'paying') return toast('결제를 멈췄어요'); // 결제하는 중에 뒤로 가기로 떠났다
  const id = `MR-${Date.now().toString(36).slice(-5).toUpperCase()}${Math.floor(Math.random() * 36 ** 2).toString(36).toUpperCase().padStart(2, '0')}`;
  const order = { id, createdAt: Date.now(), items, total: total(items) };
  const saved = setOrders([order, ...state.orders]);
  set({ cart: state.cart.filter((it) => !items.includes(it)), checkout: { order, saved }, orderSel: id });
}

export const cancelOrder = (id) => set({
  confirm: {
    title: '이 예매를 취소할까요?', text: '취소한 좌석은 다시 빈 좌석이 돼요', ok: '예매 취소', danger: true,
    run: () => {
      set({ confirm: null });
      toast(setOrders(state.orders.filter((o) => o.id !== id)) ? '예매를 취소했어요' : '이 기기에 저장하지 못해 새로 고치면 다시 보여요');
    },
  },
});

export const hrefTo = (venueId) => format({ name: 'venue', venueId });
