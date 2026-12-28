// 앱 상태 하나와 구독. 내 예매는 localStorage 'miriview.orders.v3' 에 둔다(장바구니는 새로 고치면 비워진다).
//
// route  {name:'home'|'venue'|'orders', venueId, sectionId, row, seat}
// venue(데이터) · model(VenueModel) · eventId(경기, 페스티벌은 null) · previewId(홈에서 고른 곳)
// phase  'home'|'overview'|'section'|'seat'|'orders'
// hover  {sectionId,row,seat}|null · zone 펼친 등급 · zoneFilter 3D 에서 밝힐 등급
// lastOpened 마지막으로 연 구역 · lastSeat 마지막으로 본 좌석 {sectionId,row,seat}
// cart   [] SeatItem | PassItem (src/contracts.js)
// orders [] {id, createdAt, items, total} · orderSel 내 예매에서 고른 것
// eventByVenue {venueId: eventId} 구장마다 마지막에 고른 경기
// pick   {ticketId, start, qty} 페스티벌에서 고르는 표
// panel  null|'cart' · checkout null|'review'|'paying'|{order, saved} 완료
// confirm {title, text, ok, danger, run}|null 되묻는 창
// light  고른 낮·밤 'day'|'night' · lit 3D 가 지금 보이는 것(낮은 처음 한 번 준비가 걸린다)
// seen   이 경기에서 본 좌석(최근 것부터) · cmp 비교 중인 순번|null · cmpNext 다음에 고르는 좌석을 비교로 연다
// load   3D 를 기다리는 중 · flat 평면 화면 · failed 3D 를 못 띄웠다

const KEY = 'miriview.orders.v3';
// 옛 판(새것부터)과 옮겨 올 항목 — 구역 번호가 다른 자리를 가리키게 된 예매는 버린다
const OLD = [
  ['miriview.orders.v2', (it) => !(it.venueId === 'jamsil' && it.sectionId.startsWith('4'))], // 잠실 외야 구역을 16개에서 22개로 나누기 전
  ['miriview.orders', (it) => it.type === 'pass'], // 야구장 구역 번호를 실제 배치도로 바꾸기 전 — 표(페스티벌)만
];

// 저장값은 손댈 수 있으므로 모양이 온전한 주문만 남긴다(깨진 항목 하나가 화면 전체를 멈추지 않게)
const isStr = (x) => typeof x === 'string';
const isItem = (it) =>
  it?.type === 'seat'
    ? isStr(it.venueId) && isStr(it.eventId) && isStr(it.sectionId) && Number.isInteger(it.row) && Number.isInteger(it.seat) && Number.isFinite(it.price)
    : it?.type === 'pass' && isStr(it.venueId) && isStr(it.ticketId) && Array.isArray(it.dayIds) && Number.isInteger(it.qty) && it.qty > 0 && Number.isFinite(it.unitPrice);
export const cleanOrders = (v) =>
  Array.isArray(v)
    ? v.filter((o) => isStr(o?.id) && Number.isFinite(o.total) && Number.isFinite(o.createdAt) && Array.isArray(o.items) && o.items.length && o.items.every(isItem))
    : [];

export function loadOrders() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved != null) return cleanOrders(JSON.parse(saved));
    const [key, keep] = OLD.find(([k]) => localStorage.getItem(k) != null) ?? OLD[0];
    return cleanOrders(JSON.parse(localStorage.getItem(key) ?? '[]')).filter((o) => o.items.every(keep));
  } catch {
    return [];
  }
}

export const state = {
  route: { name: 'home' },
  previewId: 'jamsil',
  venue: null,
  model: null,
  eventId: null,
  phase: 'home',
  hover: null,
  lastOpened: null,
  lastSeat: null,
  zone: null,
  zoneFilter: null,
  cart: [],
  orders: loadOrders(),
  orderSel: null,
  eventByVenue: {},
  pick: null,
  panel: null,
  checkout: null,
  confirm: null,
  payMethod: 0, // 결제 수단(모양만)
  light: 'night',
  lit: 'night',
  seen: [],
  cmp: null,
  cmpNext: false,
  load: true,
  flat: false,
  failed: false,
};

const subs = new Set();

export function set(patch) {
  Object.assign(state, patch);
  for (const f of subs) f(state);
}

export function subscribe(f) {
  subs.add(f);
  return () => subs.delete(f);
}

// 다른 탭에서 예매·취소하면 이 탭도 맞춘다(그 뒤 이 탭이 쓸 때 덮어쓰지 않게)
globalThis.addEventListener?.('storage', (e) => {
  if (e.key === KEY) set({ orders: loadOrders() });
});

// 구장에 들어올 때의 경기 — 다른 곳에 갔다 와도 마지막에 고른 경기로 돌아온다(담아 둔 좌석과 경기가 어긋나지 않게)
export const eventFor = (v) => (v.games ? (v.games.find((g) => g.id === state.eventByVenue[v.id]) ?? v.games[0]).id : null);

// 저장에 실패하면(사생활 보호 모드·용량) false — 화면에서 알린다
export function setOrders(orders) {
  set({ orders });
  try {
    localStorage.setItem(KEY, JSON.stringify(orders));
    return true;
  } catch {
    return false;
  }
}

// 지금 보는 곳에 담은 항목만 — 숫자·내 좌석 패널·가상 결제가 이것을 쓴다
export const itemsAt = (cart, venueId) => cart.filter((it) => it.venueId === venueId);

// 페스티벌 한 번 주문에 담은 표 매수(표 종류·날짜가 달라도 합친다). 지난 예매는 세지 않는다
export const passCount = (venueId) => itemsAt(state.cart, venueId).reduce((n, it) => n + (it.qty ?? 0), 0);

// 야구장: 이 경기에 이미 담거나 예매한 매수
export function heldCount(venueId, eventId) {
  const n = (it) => (it.type === 'seat' && it.venueId === venueId && it.eventId === eventId ? 1 : 0);
  let c = 0;
  for (const it of state.cart) c += n(it);
  for (const o of state.orders) for (const it of o.items) c += n(it);
  return c;
}

export const itemPrice = (it) => (it.type === 'pass' ? it.unitPrice * it.qty : it.price);
export const total = (items) => items.reduce((s, it) => s + itemPrice(it), 0);
