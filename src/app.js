// 앱 접착 — 주소 → 스토어 → 화면(HUD)과 무대(3D 또는 2D 대체 화면)
// 3D 무대(src/three/stage.js)는 동적으로 불러온다. 없거나 WebGL 이 안 되거나 ?2d=1 이면 2D 대체 화면으로 돈다.
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './styles/app.css';
import { buildVenueModel } from './model/index.js';
import { state, set, subscribe, setOrders, heldCount, passCount, itemsAt, total, eventFor } from './store.js';
import { start, go, up } from './router.js';
import { getSeatStates, priceOf, seatIndex } from './inventory.js';
import { createStage2d } from './ui/stage2d.js';
import { venueById, patch, toast, gameOf, dayRange, seatText, won, icon } from './ui/common.js';
import { homeView } from './ui/home.js';
import { topView, infoView, nameInWay, actionsView, labelView, labelTarget, panelView, listed, dayGroups } from './ui/hud.js';
import { checkoutView, confirmView } from './ui/checkout.js';
import { ordersView } from './ui/orders.js';

const $ = (id) => document.getElementById(id);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const narrow = matchMedia('(max-width: 640px), (max-width: 899px) and (min-height: 521px), (orientation: portrait)'); // 패널이 아래 시트인 화면(app.css 와 같은 조건)
const stacked = matchMedia('(max-width: 640px), (max-height: 520px)'); // 홈을 위에서 아래로 읽는 화면(app.css 와 같은 조건)

const models = new Map();
function modelOf(id) {
  if (!models.has(id)) models.set(id, buildVenueModel(venueById[id]));
  return models.get(id);
}

// ---- 무대 ----

const threeLoaders = import.meta.glob('./three/stage.js'); // 파일이 없으면 빈 객체
let stage = null;
let insetKey = ''; // 마지막으로 3D 에 알린 덮인 폭(applyInsets)
let ptrHover = null; // 3D 에서 포인터가 가리키는 목록 구역(stage 가 마지막으로 알린 것)
const INFO_H = 52; // 좁은 화면 전체 보기의 빈 안내(#info) 높이 — 구도를 잡을 때 정보 줄 자리로 쓴다
let stage3d = false; // 3D 무대면 전 구역 좌석 상태를 보낸다(2D 평면은 연 구역만)
let seatsKey = ''; // 전 구역 좌석 상태를 마지막으로 보낸 '구장|경기'
let seatsRun = 0;
let stageVenue = null;
let signEvent = null; // 무대 전광판에 지어 둔 경기(야구장)
let venueReq = 0; // 기다리는 setVenue 번호(0 = 없음). 진행 막대는 가장 최근 요청에만 보이고, 그 요청이 끝나면 반드시 사라진다
let offs = [];
let stageRun = 0; // makeStage 를 겹쳐 부르면(다시 시도 두 번) 마지막 것만 무대를 만든다

function hasWebGL() {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

function freshCanvas() {
  const c = document.createElement('canvas');
  c.id = 'stage';
  c.setAttribute('role', 'img');
  $('stage').replaceWith(c);
  return c;
}

// want3d 가 거짓이면 2D. 3D 를 바랐는데 못 띄우면 2D 로 돌고 '다시 시도'를 보인다
async function makeStage(want3d, lost = false) {
  const run = ++stageRun;
  syncToken++; // 옛 무대에 짓던 장면은 끝나도 무시한다
  offs.forEach((f) => f());
  offs = [];
  try {
    stage?.dispose(); // 잃은 컨텍스트에서는 정리가 실패할 수 있다 — 새 캔버스로 갈아 끼우니 넘어간다
  } catch (e) {
    console.warn(e);
  }
  stage = null;
  stageVenue = null;
  venueReq = 0;
  let failed = lost;
  if (want3d) {
    try {
      const load = threeLoaders['./three/stage.js'];
      if (!load || !hasWebGL()) throw new Error('3D 무대를 쓸 수 없다');
      const { createStage } = await load();
      if (run !== stageRun) return;
      stage = createStage(freshCanvas(), { quality: matchMedia('(max-width: 640px)').matches ? 'low' : 'high', reducedMotion });
    } catch (e) {
      if (run !== stageRun) return;
      console.warn(e);
      failed = true;
    }
  }
  stage3d = !!stage;
  seatsKey = '';
  stage ??= createStage2d(freshCanvas(), { reducedMotion });
  insetKey = ''; // 새 무대에는 덮인 폭을 다시 알린다
  ptrHover = null;
  document.body.classList.remove('flying'); // 날던 중에 무대가 바뀌면 도착 알림이 오지 않는다
  const on = (t, f) => offs.push(stage.on(t, f));
  on('progress', (r) => venueReq && set({ stage: { ...state.stage, loading: r < 1 ? r : null } }));
  on('sectionhover', (e) => {
    const sec = e && state.model.sectionById[e.sectionId];
    ptrHover = sec && listed(sec) ? { sectionId: sec.id } : null;
    if (state.phase === 'overview') set({ hover: ptrHover });
  });
  on('sectionclick', (e) => openSection(e.sectionId));
  on('seathover', (e) => {
    if (state.phase === 'section' || state.phase === 'seat') set({ hover: e });
  });
  on('seatclick', (e) => pickSeat(e.sectionId, e.row, e.seat));
  on('groundclick', (e) => stage.setMode('section', { sectionId: e.sectionId, point: e.point }));
  on('frame', placeLabel);
  // 카메라가 나는 동안은 떠 있는 이름표를 숨긴다(지나는 길의 엉뚱한 자리에 비친다) — 도착하면 부드럽게 다시 보인다
  on('modechange', (e) => {
    const landed = e.settled && document.body.classList.contains('flying');
    document.body.classList.toggle('flying', !e.settled);
    if (landed && !reducedMotion) replay(labelEl, 'in');
  });
  on('contextlost', () => makeStage(false, true));
  set({ stage: { ...state.stage, loading: null, flat: !(want3d && !failed), failed } });
  syncStage();
}

function signageFor(v, eventId) {
  if (v.kind === 'festival') return { title: v.name, lines: [dayRange(v.days), v.venueName] };
  const g = gameOf(v, eventId) ?? v.games[0];
  return { title: `${g.home} vs ${g.away}`, lines: [`${g.dateLabel} ${g.time}`, v.name] };
}

const sendSeats = (id) => stage?.setSeatStates(id, getSeatStates(state.model, state.eventId, id, state.orders, state.cart));

function pushSeats() {
  const sec = state.route.name === 'venue' && state.model?.sectionById[state.route.sectionId];
  if (stage && sec?.kind === 'seats') sendSeats(sec.id);
}

// 3D 는 멀리서도 관중석에 빈·팔림 무늬를 그리므로 구장·경기가 정해지면 전 구역을 보낸다.
// 잠실 2만 3천 석 계산이 한 프레임을 넘지 않게 8ms 씩 끊어 보낸다
function pushAllSeats() {
  if (!stage3d || !stage || state.route.name !== 'venue' || state.venue.kind === 'festival') return;
  const key = `${state.venue.id}|${state.eventId}`;
  if (key === seatsKey) return;
  seatsKey = key;
  const run = ++seatsRun;
  const ids = state.model.sections.filter((x) => x.kind === 'seats').map((x) => x.id);
  let i = 0;
  const step = () => {
    if (run !== seatsRun || `${state.venue?.id}|${state.eventId}` !== key) return;
    const t0 = performance.now();
    while (i < ids.length && performance.now() - t0 < 8) sendSeats(ids[i++]);
    if (i < ids.length) setTimeout(step);
  };
  step();
}

// 담기·빼기·결제·취소로 바뀐 좌석의 구역만 다시 보낸다(결제는 같은 좌석이 장바구니에서 예매로 옮겨 가므로 둘을 따로 비교한다)
function pushChangedSeats(before, now) {
  const diff = (a = [], b = []) => [...a.filter((x) => !b.includes(x)), ...b.filter((x) => !a.includes(x))];
  const items = (orders = []) => orders.flatMap((o) => o.items);
  const ids = new Set(
    [...diff(before.cart, now.cart), ...diff(items(before.orders), items(now.orders))]
      .filter((it) => it.type === 'seat' && it.venueId === state.venue?.id)
      .map((it) => it.sectionId),
  );
  ids.forEach(sendSeats);
}

// 아무것도 안 가리킬 때 무대의 강조 — 전체로 돌아오면 마지막으로 연 구역을 밝혀 둔다
const restHover = () => stage?.setHover(state.phase === 'overview' && state.lastOpened ? { sectionId: state.lastOpened } : null);

// 스토어 → 무대. 짓는 중에 다른 요청이 오면 앞의 것은 모드를 바꾸지 않는다
let syncToken = 0;
let routed = false; // 첫 주소 처리가 끝났는가(처음 열 때는 포커스를 옮기지 않는다)
async function syncStage() {
  if (!stage) return;
  const token = ++syncToken;
  const id = state.route.name === 'home' ? state.previewId : state.route.name === 'venue' ? state.venue.id : null;
  if (!id) return;
  const st = stage;
  if (stageVenue !== id) {
    stageVenue = id;
    seatsKey = ''; // setVenue 가 무대의 좌석 상태를 비운다
    const v = venueById[id];
    $('stage').setAttribute('aria-label', `${v.name} 그림`);
    venueReq = token;
    // 홈 미리보기도 그 구장에서 기억한 경기로 짓는다 — 들어가면 그 경기가 된다
    const built = state.route.name === 'venue' ? state.eventId : eventFor(v);
    // 이 무대에서 가장 최근에 지은 요청인가로 판단한다 — 같은 구장을 다시 부른 요청은 이 블록을 건너뛰어 venueReq 를 건드리지 않고(토큰으로 보면 막이 안 걷힌다),
    // 구장이 갔다가 돌아와도(A→B→A) 밀려난 첫 요청은 걸러진다
    const current = () => stage === st && venueReq === token;
    let done = false;
    try {
      await stage.setVenue(modelOf(id), { signage: signageFor(v, built) });
      done = current(); // finally 가 venueReq 를 비우기 전에 본다
    } catch (e) {
      console.warn(e);
      if (current()) makeStage(false, true);
      return;
    } finally {
      // 밀려난 setVenue 는 ready 없이 끝나므로 막대는 여기서 끈다
      if (venueReq === token) {
        venueReq = 0;
        set({ stage: { ...state.stage, loading: null } });
      }
    }
    if (done) {
      signEvent = built;
      if (state.stage.boot) set({ stage: { ...state.stage, boot: false } }); // 첫 장면이 준비됐다
    }
  }
  // 짓는 중(venueReq)에는 화면의 장면이 아직 앞 구장이라 맞추지 않는다 — 다 지은 요청이 여기까지 와서 맞춘다(그래서 토큰 확인보다 앞)
  if (stage === st && !venueReq && state.route.name === 'venue' && signEvent !== state.eventId) {
    signEvent = state.eventId;
    stage.setSignage(signageFor(state.venue, signEvent));
  }
  if (token !== syncToken) return;
  pushAllSeats();
  const r = state.route;
  restHover();
  stage.setZoneFilter(state.zoneFilter);
  if (state.phase === 'home') stage.setMode('preview');
  else if (state.phase === 'overview') stage.setMode('overview');
  else {
    pushSeats();
    stage.setMode(state.phase, state.phase === 'seat' ? { sectionId: r.sectionId, row: r.row, seat: r.seat } : { sectionId: r.sectionId });
  }
}

// ---- 주소 ----

const defaultPick = (v) => (v.kind === 'festival' ? { ticketId: v.tickets[0].id, start: 0, qty: 1 } : null);

function onRoute(r) {
  if (state.checkout && $('dialog').open) set({ checkout: null });
  if ($('confirm').open) $('confirm').close(); // 뒤로 가기로 떠나면 묻던 것은 '그대로 두기'로 본다
  if (r.name === 'venue') {
    const v = venueById[r.venueId];
    if (!v) {
      toast('없는 경기장이에요');
      return go({ name: 'home' }, { replace: true });
    }
    const model = modelOf(v.id);
    const sec = r.sectionId != null ? model.sectionById[r.sectionId] : null;
    if (r.sectionId != null && !(sec && listed(sec))) {
      toast('없는 구역이에요');
      return go({ ...r, sectionId: null, row: null, seat: null }, { replace: true });
    }
    if (r.row != null && (sec.kind !== 'seats' || seatIndex(sec, r.row, r.seat) < 0)) {
      toast('없는 좌석이에요');
      return go({ ...r, row: null, seat: null }, { replace: true });
    }
    const changed = state.venue?.id !== v.id;
    const entering = routed && (state.route.name !== 'venue' || changed);
    const phase = r.row != null ? 'seat' : r.sectionId != null ? 'section' : 'overview';
    set({
      route: r,
      venue: v,
      model,
      phase,
      previewId: v.id,
      hover: null,
      eventId: changed ? eventFor(v) : state.eventId,
      lastOpened: r.sectionId ?? (changed ? null : state.lastOpened),
      lastSeat: r.row != null ? { sectionId: r.sectionId, row: r.row, seat: r.seat } : changed ? null : state.lastSeat,
      gameMenu: false,
      zoneFilter: null,
      panel: changed ? null : state.panel,
      pick: changed ? defaultPick(v) : state.pick,
      gridCursor: r.row != null ? { sectionId: r.sectionId, row: r.row, seat: r.seat } : state.gridCursor,
    });
    // 홈·내 예매·다른 구장에서 들어오면 누른 단추가 지워지므로 첫 조작 자리('구역 목록')로 포커스를 옮긴다
    if (entering) queueMicrotask(() => document.activeElement === document.body && $('actions').querySelector('[data-key="p-sections"]')?.focus());
    document.title = `${v.name}${sec ? ` ${sec.label}${sec.kind === 'seats' ? '구역' : ''}` : ''}${r.row != null ? ` ${seatText(r.row, r.seat)}` : ''} — 미리뷰`;
  } else {
    set({ route: r, phase: r.name === 'orders' ? 'orders' : 'home', panel: null, hover: null, zoneFilter: null, gameMenu: false });
    document.title = r.name === 'orders' ? '내 예매 — 미리뷰' : '미리뷰';
  }
  syncStage();
  routed = true;
}

// ---- 동작 ----

function openSection(id) {
  const sec = state.model?.sectionById[id];
  if (!sec || !listed(sec)) return;
  go({ name: 'venue', venueId: state.venue.id, sectionId: id });
}

function seatState(sectionId, row, seat) {
  const sec = state.model.sectionById[sectionId];
  return getSeatStates(state.model, state.eventId, sectionId, state.orders, state.cart)[seatIndex(sec, row, seat)];
}

function pickSeat(sectionId, row, seat, fromGrid = false) {
  const r = state.route;
  if (state.phase === 'seat' && r.sectionId === sectionId && r.row === row && r.seat === seat) return toggleSeat();
  if (seatState(sectionId, row, seat) === 1) return toast('이미 팔린 좌석이에요');
  if (fromGrid && narrow.matches) {
    // 좁은 화면은 격자 패널을 닫고 좌석 시야로 — 포커스는 '이 좌석 담기'로
    set({ panel: null });
    queueMicrotask(() => $('actions').querySelector('[data-key="toggle"]')?.focus());
  }
  go({ name: 'venue', venueId: state.venue.id, sectionId, row, seat }, { replace: state.phase === 'seat' });
}

function neighbor(d) {
  const r = state.route;
  const sec = state.model.sectionById[r.sectionId];
  const seat = r.seat + d;
  if (seat < 0 || seat >= sec.rows[r.row]) return;
  go({ ...r, seat }, { replace: true });
}

const sameSeat = (it, r, eventId) =>
  it.type === 'seat' && it.venueId === r.venueId && it.eventId === eventId && it.sectionId === r.sectionId && it.row === r.row && it.seat === r.seat;

function toggleSeat() {
  const r = state.route;
  const i = state.cart.findIndex((it) => sameSeat(it, r, state.eventId));
  if (i >= 0) {
    removeItem(i);
    return toast('내 좌석에서 뺐어요');
  }
  if (seatState(r.sectionId, r.row, r.seat) === 1) return toast('이미 팔린 좌석이에요');
  const max = state.venue.maxTickets;
  if (heldCount(state.venue.id, state.eventId) >= max) return toast(`한 경기에 ${max}장까지 살 수 있어요`);
  const zoneId = state.model.sectionById[r.sectionId].zoneId;
  set({
    cart: [...state.cart, { type: 'seat', venueId: r.venueId, eventId: state.eventId, sectionId: r.sectionId, row: r.row, seat: r.seat, zoneId, price: priceOf(state.model, zoneId, state.eventId) }],
  });
  toast('내 좌석에 담았어요');
}

function removeItem(i) {
  set({ cart: state.cart.filter((_, k) => k !== i) });
}

function addPass() {
  const v = state.venue, p = state.pick;
  const t = v.tickets.find((x) => x.id === p.ticketId);
  if (p.qty + passCount(v.id) > v.maxTickets) return toast(`한 번에 ${v.maxTickets}장까지 살 수 있어요`);
  const dayIds = dayGroups(v, t)[p.start].map((d) => d.id);
  const key = (it) => it.type === 'pass' && it.venueId === v.id && it.ticketId === t.id && it.dayIds.join() === dayIds.join();
  const old = state.cart.find(key);
  const cart = old
    ? state.cart.map((it) => (it === old ? { ...it, qty: it.qty + p.qty } : it))
    : [...state.cart, { type: 'pass', venueId: v.id, ticketId: t.id, dayIds, qty: p.qty, unitPrice: t.price }];
  set({ cart, pick: { ...p, qty: 1 } });
  if (narrow.matches) closePanel(); // 아래 시트가 '내 표' 단추를 덮는다
  toast('내 표에 담았어요');
}

function confirmBox(text, no, ok) {
  const d = $('confirm');
  d.innerHTML = confirmView(text, no, ok);
  d.returnValue = '';
  d.showModal();
  return new Promise((res) => d.addEventListener('close', () => res(d.returnValue === 'ok'), { once: true }));
}

// 경기 목록 — 위 오른쪽 대진 글자를 누르면 열린다
const gameBtn = () => $('top').querySelector('[data-key="game"]');
function closeGameMenu(refocus) {
  set({ gameMenu: false });
  if (refocus) queueMicrotask(() => gameBtn()?.focus());
}

async function changeEvent(id) {
  closeGameMenu(true);
  if (id === state.eventId) return;
  const mine = state.cart.filter((it) => it.type === 'seat' && it.venueId === state.venue.id && it.eventId === state.eventId);
  await null; // 목록이 닫히고 포커스가 대진 단추로 간 뒤에 묻는다 — 대화상자가 닫히면 그 단추로 돌아온다
  if (mine.length && !(await confirmBox(`담은 좌석 ${mine.length}석을 비우고 경기를 바꿀까요?`, '그대로 두기', '바꾸기'))) return;
  set({ eventId: id, eventByVenue: { ...state.eventByVenue, [state.venue.id]: id }, cart: state.cart.filter((it) => !mine.includes(it)) });
  signEvent = state.eventId;
  stage?.setSignage(signageFor(state.venue, signEvent));
}

// 가상 결제는 지금 보는 곳에 담은 것만 한 주문으로 낸다(다른 곳 것은 장바구니에 남는다)
async function pay() {
  const items = itemsAt(state.cart, state.venue?.id);
  if (state.checkout !== 'review' || !items.length) return;
  set({ checkout: 'paying' });
  await new Promise((r) => setTimeout(r, reducedMotion ? 300 : 900));
  if (state.checkout !== 'paying') return toast('결제를 멈췄어요'); // 결제하는 중에 뒤로 가기로 떠났다
  const id = `MR-${Date.now().toString(36).slice(-5).toUpperCase()}${Math.floor(Math.random() * 36 ** 2).toString(36).toUpperCase().padStart(2, '0')}`;
  const order = { id, createdAt: Date.now(), items, total: total(items) };
  const saved = setOrders([order, ...state.orders]);
  set({ cart: state.cart.filter((it) => !items.includes(it)), checkout: { order, saved }, orderSel: id, panel: null });
}

async function cancelOrder(id) {
  if (!(await confirmBox('이 예매를 취소할까요?', '그대로 두기', '취소하기'))) return;
  toast(setOrders(state.orders.filter((o) => o.id !== id)) ? '예매를 취소했어요' : '이 기기에 저장하지 못해 새로 고치면 다시 보여요');
}

function togglePanel(name) {
  if (state.panel === name) return closePanel();
  set({ panel: name });
  queueMicrotask(() => $('panel-title')?.focus());
}
// 닫으면 그 패널을 연 단추로 포커스를 돌려준다(단추는 다시 그려지므로 이름으로 찾는다)
function closePanel() {
  const name = state.panel;
  const hadFocus = panelEl.contains(document.activeElement);
  // 줄에 둔 초점이 밝혀 둔 구역은 풀고, 포인터가 3D 구역 위에 있으면 그것으로 돌린다
  set({ panel: null, zoneFilter: null, hover: state.phase === 'overview' ? ptrHover : null });
  restHover();
  stage?.setZoneFilter(null);
  if (hadFocus) queueMicrotask(() => $('actions').querySelector(`[data-panel="${name}"]`)?.focus());
}

let previewTimer = 0;
function previewVenue(id, now) {
  clearTimeout(previewTimer);
  const run = () => {
    if (state.route.name !== 'home' || state.previewId === id) return;
    set({ previewId: id });
    syncStage();
  };
  if (now) run();
  else previewTimer = setTimeout(run, 160);
}

const acts = {
  preview: (el) => {
    previewVenue(el.dataset.id, true);
    // 위에서 아래로 읽는 홈은 '예매 시작'이 위에 있다 — 포커스도 옮겨야 다시 그릴 때 누른 줄로 도로 내려가지 않는다
    if (stacked.matches) {
      homeEl.scrollTop = 0;
      homeEl.querySelector('[data-key="start"]')?.focus({ preventScroll: true });
    }
  },
  start: () => go({ name: 'venue', venueId: state.previewId }),
  up: () => up(state.route),
  'up-to-overview': () => go({ name: 'venue', venueId: state.venue.id, sectionId: null, row: null, seat: null }),
  panel: (el) => togglePanel(el.dataset.panel),
  'close-panel': closePanel,
  'open-section': (el) => openSection(el.dataset.id),
  'grid-seat': (el) => pickSeat(state.route.sectionId, +el.dataset.r, +el.dataset.s, true),
  neighbor: (el) => neighbor(+el.dataset.d),
  'reset-look': () => stage?.resetLook(),
  'toggle-seat': toggleSeat,
  'see-seat': () => go({ name: 'venue', venueId: state.venue.id, ...state.lastSeat }),
  'game-menu': () => {
    if (state.gameMenu) return closeGameMenu(true);
    set({ gameMenu: true });
    queueMicrotask(() => $('top').querySelector('[aria-checked="true"]')?.focus());
  },
  'pick-game': (el) => changeEvent(el.dataset.id),
  pay,
  fullscreen: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}),
  remove: (el) => removeItem(+el.dataset.i),
  checkout: () => set({ checkout: 'review' }),
  'close-dialog': () => set({ checkout: null }),
  'to-orders': () => {
    set({ checkout: null });
    go({ name: 'orders' });
  },
  'pick-order': (el) => set({ orderSel: el.dataset.id }),
  'cancel-order': (el) => cancelOrder(el.dataset.id),
  qty: (el) => {
    const qty = Math.max(1, state.pick.qty + +el.dataset.d);
    if (qty + passCount(state.venue.id) > state.venue.maxTickets) return toast(`한 번에 ${state.venue.maxTickets}장까지 살 수 있어요`);
    set({ pick: { ...state.pick, qty } });
  },
  'add-pass': addPass,
  'retry-3d': (el) => {
    // 이 단추는 곧 사라진다 — 키보드 자리를 '구역 목록'(홈이면 '예매 시작', 좁은 화면에서 시트가 그것을 덮으면 시트의 닫기)으로 옮겨 둔다
    if (el === document.activeElement)
      ['[data-key="p-sections"]', '[data-key="start"]', '#panel [data-key="close"]']
        .map((q) => document.querySelector(q))
        .find((b) => b && (b.checkVisibility?.({ visibilityProperty: true }) ?? true))
        ?.focus();
    makeStage(true);
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
  acts[el.dataset.act]?.(el, e);
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.act === 'pick-ticket') set({ pick: { ...state.pick, ticketId: el.value, start: 0 } });
  if (el.dataset.act === 'pick-days') set({ pick: { ...state.pick, start: +el.value } });
  if (el.dataset.act === 'pay-method') set({ payMethod: +el.value });
});

// 목록·격자에서 가리킨 것을 무대에도 표시
function hoverFrom(el) {
  const c = el.closest?.('.cell');
  if (c) {
    const h = { sectionId: state.route.sectionId, row: +c.dataset.r, seat: +c.dataset.s };
    stage?.setHover(h);
    set({ hover: h });
    const st = seatState(h.sectionId, h.row, h.seat);
    const price = priceOf(state.model, state.model.sectionById[h.sectionId].zoneId, state.eventId);
    $('grid-status').textContent = `${seatText(h.row, h.seat)} · ${st === 1 ? '판매됨' : st === 2 ? '내 좌석' : won(price)}`;
    return;
  }
  const s = el.closest?.('[data-hover-section]');
  if (s) {
    const h = { sectionId: s.dataset.hoverSection };
    stage?.setHover(h);
    // 줄에 초점을 두면 그 등급 구역도 경기장에서 밝힌다
    const zoneId = s.closest('[data-zone]')?.dataset.zone ?? null;
    stage?.setZoneFilter(zoneId);
    set({ hover: h, zoneFilter: zoneId });
    return;
  }
  const z = el.closest?.('.zone-head');
  if (z) {
    const zoneId = z.parentElement.dataset.zone;
    stage?.setZoneFilter(zoneId);
    set({ zoneFilter: zoneId });
  }
}
const panelEl = $('panel');
panelEl.addEventListener('mouseover', (e) => hoverFrom(e.target));
panelEl.addEventListener('focusin', (e) => hoverFrom(e.target));
panelEl.addEventListener('scroll', scrollHints, true);
panelEl.addEventListener('mouseleave', () => {
  if (panelEl.contains(document.activeElement)) return;
  restHover();
  stage?.setZoneFilter(null);
  set({ hover: null, zoneFilter: null });
});

const homeEl = $('home');
const homeHover = (e) => {
  // 위에서 아래로 읽는 홈은 누르면 맨 위로 올라가 멈춘 포인터 밑에 다른 줄이 오고, 그 mouseover 가 고른 곳을 바꿔 버린다 — 여기선 누를 때만 고른다
  if (e.type === 'mouseover' && stacked.matches) return;
  const b = e.target.closest?.('[data-act="preview"]');
  if (b) previewVenue(b.dataset.id, false);
};
homeEl.addEventListener('mouseover', homeHover);
homeEl.addEventListener('focusin', homeHover);
homeEl.addEventListener('scroll', scrollHints, { capture: true, passive: true }); // #home 과 안의 목록 칸 둘 다

function gridKey(e) {
  const c = e.target;
  const sec = state.model.sectionById[state.route.sectionId];
  let r = +c.dataset.r, k = +c.dataset.s;
  const keys = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
  if (keys[e.key]) [r, k] = [r + keys[e.key][0], k + keys[e.key][1]];
  else if (e.key === 'Home') k = 0;
  else if (e.key === 'End') k = sec.rows[r] - 1;
  else return;
  e.preventDefault();
  if (r < 0 || r >= sec.rows.length) return;
  k = Math.max(0, Math.min(k, sec.rows[r] - 1));
  const n = c.closest('.seat-grid').querySelector(`[data-r="${r}"][data-s="${k}"]`);
  if (!n) return;
  c.tabIndex = -1;
  n.tabIndex = 0;
  state.gridCursor = { sectionId: sec.id, row: r, seat: k };
  n.focus();
}

// 경기 목록 안: 위·아래 화살표로 옮기고, Esc·Tab 은 닫고 대진 글자로 돌아간다
function gameMenuKey(e) {
  const opts = [...$('top').querySelectorAll('.game-opt')];
  const i = opts.indexOf(e.target);
  if (e.key === 'Escape' || e.key === 'Tab') {
    e.preventDefault();
    return closeGameMenu(true);
  }
  const k = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: opts.length - 1 }[e.key];
  if (k == null) return;
  e.preventDefault();
  opts[(k + opts.length) % opts.length].focus();
}
document.addEventListener('pointerdown', (e) => {
  $('hint').hidden = true; // 끌기 시작하면 조작 안내는 바로 치운다
  if (state.gameMenu && !e.target.closest?.('.game')) closeGameMenu(false);
});

document.addEventListener('keydown', (e) => {
  if (e.target.classList?.contains('cell') && /^(Arrow|Home$|End$)/.test(e.key)) return gridKey(e);
  if (document.querySelector('dialog[open]')) return; // 대화상자는 브라우저가 Esc 를 처리한다
  if (state.gameMenu && e.target.closest?.('.game')) return gameMenuKey(e);
  if (e.key === 'Escape') {
    if (state.gameMenu) return closeGameMenu(true);
    if (state.panel) return closePanel();
    if (state.route.name !== 'home') up(state.route);
    return;
  }
  const field = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
  if (state.phase === 'seat' && !field && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    e.preventDefault();
    neighbor(e.key === 'ArrowLeft' ? -1 : 1);
  }
});

const dlg = $('dialog');
dlg.addEventListener('cancel', (e) => {
  if (state.checkout === 'paying') e.preventDefault();
});
dlg.addEventListener('close', () => {
  if (state.checkout) set({ checkout: null });
  // 결제가 끝나 연 단추(예매하기)가 사라졌으면 포커스를 '내 좌석' 단추로, 내 예매로 왔으면 고른 예매로 돌린다(다시 그린 뒤)
  setTimeout(() => {
    if (document.activeElement === document.body) ($('actions').querySelector('[data-panel="cart"]') ?? $('orders').querySelector('[aria-current="true"]'))?.focus();
  });
});
document.addEventListener('fullscreenchange', () => set({}));
addEventListener('resize', () => {
  applyInsets();
  placeLabel();
  scrollHints();
});

// ---- 그리기 ----

// 좌석 격자가 패널보다 넓으면 밀 수 있는 쪽 가장자리를 흐리게 한다. 홈 목록도 칸보다 길면 아래 가장자리를 흐리게 한다
function scrollHints() {
  const g = panelEl.querySelector('.grid-body');
  if (g) {
    g.dataset.l = g.scrollLeft > 2 ? '1' : '';
    g.dataset.r = g.scrollLeft + g.clientWidth < g.scrollWidth - 2 ? '1' : '';
  }
  const h = homeEl.querySelector('.home-scroll');
  if (h) h.dataset.b = h.scrollTop + h.clientHeight < h.scrollHeight - 2 ? '1' : '';
  // 위에서 아래로 읽는 홈은 이름이 위 글자 줄 밑으로 올라가면 글자 줄 바탕을 채운다(밑을 지나는 글자와 겹쳐 읽히지 않게)
  const pick = homeEl.querySelector('.home-pick'), top = homeEl.querySelector('.home-top');
  homeEl.dataset.solid = pick && top && pick.getBoundingClientRect().top < top.getBoundingClientRect().bottom ? '1' : '';
  showStage();
}

// 3D 가 한 점도 안 보이는 동안에는 그리기를 쉰다 — 내 예매, 그리고 위에서 아래로 읽는 홈에서 목록이 위 글자 줄까지 올라와 미리보기를 다 덮었을 때.
// 대화상자 뒤(비친다)와 패널 옆(남는 자리가 있다)은 계속 그린다. 3D 를 덮는 화면이 새로 생기면 여기에 넣는다. 다시 그릴 때 · 홈을 밀 때 · 창 크기가 바뀔 때 불린다
function showStage() {
  const list = stacked.matches && homeEl.querySelector('.home-go'), top = homeEl.querySelector('.home-top');
  stage?.setShown?.(state.phase !== 'orders' && !(list && list.getBoundingClientRect().top <= top.getBoundingClientRect().bottom));
}

function placeLabel() {
  const el = $('label');
  const h = labelTarget(state);
  const sec = h && state.model?.sectionById[h.sectionId];
  const p = sec && (h.row != null ? state.model.seatPosition(sec.id, h.row, h.seat) : sec.center);
  const q = p && stage?.project([p[0], p[1] + (h.row != null ? 1 : 0), p[2]]);
  if (!q?.visible || !el._html) {
    el.hidden = true;
    return;
  }
  const rect = $('stage').getBoundingClientRect();
  el.hidden = false;
  el.style.transform = `translate(${Math.round(rect.left + q.x)}px, ${Math.round(rect.top + q.y)}px)`;
}

// 라벨은 부드럽게 나타나고, 다른 것으로 바뀌면 앞의 것이 제자리에서 흐려지며 사라진다
const labelEl = $('label');
const ghostEl = $('label-ghost');
let labelKey = '';
const replay = (el, cls) => {
  el.classList.remove(cls);
  void el.offsetWidth; // 애니메이션을 처음부터 다시
  el.classList.add(cls);
};
function drawLabel(s, inVenue) {
  const t = inVenue ? labelTarget(s) : null;
  const key = t ? `${t.sectionId}|${t.row}|${t.seat}` : '';
  if (key !== labelKey) {
    if (labelKey && !labelEl.hidden && labelEl._html) {
      ghostEl.innerHTML = labelEl._html;
      ghostEl.dataset.kind = labelEl.dataset.kind;
      ghostEl.style.transform = labelEl.style.transform;
      replay(ghostEl, 'out');
    }
    labelKey = key;
    stage?.wake?.(); // 라벨 자리는 프레임마다 놓는다 — 그리기가 멈춰 있으면 깨운다
    labelEl.dataset.kind = t?.row != null ? 'seat' : 'section';
    if (key && !reducedMotion) replay(labelEl, 'in');
  }
  patch(labelEl, inVenue ? labelView(s) : '');
  placeLabel();
}

// 3D 눈높이 시야에 처음 들어가면 '끌어서 둘러보기'를 한 번 잠깐 띄운다(아래 가운데, 어두운 알약 바탕)
let hinted = false;
function dragHint() {
  hinted = true;
  const el = $('hint');
  el.innerHTML = `${icon('drag')}끌어서 둘러보기`;
  // 정보 줄 바로 위(좁은 화면에서 목록 시트가 열려 있으면 시트 위) — 화면 가운데의 밝은 전광판을 피한다
  const under = !panelEl.hidden && narrow.matches ? panelEl : $('info');
  el.style.bottom = `${innerHeight - under.getBoundingClientRect().top + 14}px`;
  el.hidden = false;
  setTimeout(() => (el.hidden = true), 2300);
}

// 3D 위를 글자·목록·패널이 덮는 폭을 알려 3D 가 남은 자리 가운데로 구도를 잡게 한다
function applyInsets() {
  const box = (sel) => document.querySelector(sel)?.getBoundingClientRect();
  const ins = { left: 0, right: 0, top: 0, bottom: 0 };
  const panelOpen = !panelEl.hidden;
  if (state.phase === 'home') {
    if (stacked.matches) {
      const st = box('#stage');
      ins.top = box('.home-top')?.bottom ?? 0;
      const pick = box('.home-pick'); // 목록을 내린 동안 재도 구도가 흔들리지 않게 스크롤 0 일 때 자리로 잰다
      ins.bottom = pick ? Math.max(0, st.bottom - pick.top - homeEl.scrollTop) : 0;
    } else ins.left = box('.home-list')?.right ?? 0;
  } else if (state.route.name === 'venue') {
    if (narrow.matches) {
      ins.top = box('#top')?.bottom ?? 0;
      // #info 높이는 가리킨 구역 이름 따라 바뀐다 — 그대로 따르면 가리킬 때마다 구도가 움직여 그 구역이 손 밑에서 빠진다.
      // 아래에 붙은 #info 는 '구역을 고르세요' 두 줄 높이만큼으로 자리를 고정해 잡는다
      const info = box('#info');
      const tops = ['#actions', ...(panelOpen ? ['#panel'] : [])].map((s) => box(s)).filter((r) => r?.height).map((r) => r.top);
      if (info?.height) tops.push(info.bottom - INFO_H);
      ins.bottom = tops.length ? Math.max(0, innerHeight - Math.min(...tops)) : 0;
    } else if (panelOpen) ins.right = box('#panel').width;
  }
  for (const k in ins) ins[k] = Math.round(ins[k]);
  if (nameInWay(state, innerHeight, narrow.matches)) {
    const at = (sel) => { const b = box(sel); return b && [b.left, b.top, b.right, b.bottom].map(Math.round); };
    const name = at('#info .info-block'), game = at('#top .game-btn'), acts = at('#actions'), first = at('#actions button');
    if (name && game && first) ins.avoid = { name, game, acts: [first[0], ...acts.slice(1)] }; // 단추 줄은 첫 단추부터 — 그 왼쪽 안내 글은 누름이 지나간다
  }
  document.body.style.setProperty('--top-h', `${ins.top}px`); // 좁은 화면의 #notice 는 날짜·장소 줄 아래에 둔다
  document.body.style.setProperty('--acts-w', `${Math.ceil(box('#actions')?.width ?? 0)}px`); // 좌석 시야의 한 줄: 정보는 단추 줄이 남긴 폭까지만 쓴다
  const key = JSON.stringify(ins);
  if (key === insetKey) return;
  insetKey = key;
  stage?.setInsets?.(ins);
}

let seen = {};
function render() {
  queued = false;
  const s = state;
  const view = s.phase;
  const inVenue = s.route.name === 'venue';
  document.body.dataset.phase = view;
  document.body.dataset.panel = inVenue && s.panel ? s.panel : '';
  patch($('home'), view === 'home' ? homeView(s) : '');
  patch($('top'), inVenue ? topView(s) : '');
  patch($('info'), inVenue ? infoView(s, !!document.fullscreenElement) : '');
  patch($('actions'), inVenue ? actionsView(s) : '');
  patch(panelEl, inVenue ? panelView(s) : '');
  panelEl.hidden = !inVenue || !s.panel;
  scrollHints();
  patch($('orders'), view === 'orders' ? ordersView(s) : '');
  drawLabel(s, inVenue);
  // 끌기는 3D 눈높이 시야에서만 — 좌석 시야, 그리고 페스티벌 구역(좌석 없는 구역은 구역 보기가 곧 눈높이다)
  const eyeLevel = view === 'seat' || (view === 'section' && s.model?.sectionById[s.route.sectionId]?.kind === 'area');
  if (!hinted && eyeLevel && stage3d) dragHint();
  applyInsets();

  $('boot').hidden = !s.stage.boot || view === 'orders';
  const bar = $('loading');
  bar.hidden = s.stage.loading == null;
  bar.style.setProperty('--p', s.stage.loading ?? 0);
  bar.setAttribute('aria-valuenow', Math.round((s.stage.loading ?? 0) * 100));
  patch($('notice'), s.stage.failed && view !== 'orders'
    ? `<p>3D 화면을 띄우지 못해 평면으로 보여요</p><button type="button" class="btn outline small" data-act="retry-3d">다시 시도</button>`
    : '');

  if (s.checkout) {
    patch(dlg, checkoutView(s));
    if (!dlg.open) dlg.showModal();
  } else if (dlg.open) dlg.close();

  // 경기가 바뀌면 전 구역(3D), 장바구니·예매가 바뀌면 바뀐 구역과 열린 구역의 좌석 색을 다시 보낸다
  const seatsChanged = seen.cart !== s.cart || seen.orders !== s.orders;
  if (seen.eventId !== s.eventId) pushAllSeats();
  else if (seatsChanged && stage3d) {
    if (inVenue) pushChangedSeats(seen, s);
    else seatsKey = ''; // 내 예매에서 취소하면 구장에 돌아올 때 전 구역을 다시 보낸다
  }
  if (seatsChanged || seen.eventId !== s.eventId) pushSeats();
  seen = { cart: s.cart, orders: s.orders, eventId: s.eventId };
}

let queued = false;
subscribe(() => {
  if (!queued) {
    queued = true;
    queueMicrotask(render);
  }
});

// 글자 화면을 먼저 그리고 3D 는 받는 대로 붙인다(그동안 무대 자리에는 '불러오는 중'). 무대는 주소가 가리키는 곳만 짓는다
start(onRoute);
makeStage(new URLSearchParams(location.search).get('2d') !== '1');
// 뒤로 가기로 보관된 화면에 돌아오면 떠날 때 놓은 3D 무대만 다시 짓는다 — 담은 것·열린 패널·결제창은 그대로 둔다
addEventListener('pageshow', (e) => e.persisted && stage3d && makeStage(true));
