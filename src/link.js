// 스토어 ↔ 무대. 무대(3D src/three/stage.js, 못 쓰면 2D ui/stage2d.js)가 보일 것을 스토어에서 정해 바뀐 것만 알린다
import { state, set, eventFor } from './store.js';
import { go } from './router.js';
import { getSeatStates } from './inventory.js';
import { modelOf, pickSeat, orderNow, cartHere, say, toast } from './actions.js';
import { venueById, gameOf, dayRange, listed, hasLight, lightOf } from './ui/common.js';
import { loader } from './ui/loading.js';
import { createStage2d } from './ui/stage2d.js';
import { createSkin } from './ui/glass.js';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
export let stage = null;
const skin = createSkin(still);
let run = 0, offs = []; // makeStage 를 겹쳐 부르면(다시 시도 두 번) 마지막 것만 무대를 만든다
let at = {}; // 무대에 마지막으로 알린 것
let building = 0, builds = 0; // 기다리는 setVenue 번호(0 = 없음). 밀려난 setVenue 는 ready 없이 끝난다
let ride = null; // 노선도 {id, go} — 가는 곳과 움직이는 함수. 가는 곳이 바뀌면 그곳 역 이름으로 다시 쓴다
const rideTo = (v) => { if (ride?.id !== v.id) ride = { id: v.id, go: loader(v) }; return ride.go; };
// 뒤의 구장을 누르거나 가리킬 수 있는 때 — 구장 화면에서, 다 지었고, 담은 것 · 결제 · 비교가 덮지 않았을 때
const open = () => !building && state.route.name === 'venue' && !state.panel && !state.checkout && state.cmp == null;

const freshCanvas = () => {
  const c = Object.assign(document.createElement('canvas'), { id: 'stage' });
  c.setAttribute('role', 'img');
  document.getElementById('stage').replaceWith(c);
  return c;
};

// want3d 가 거짓이면 2D. 3D 를 바랐는데 못 띄우면 2D 로 돌고 '다시 시도'를 보인다
export async function makeStage(want3d, lost = false) {
  const me = ++run;
  offs.forEach((f) => f());
  offs = [];
  try {
    stage?.dispose(); // 잃은 컨텍스트에서는 정리가 실패할 수 있다 — 새 캔버스로 갈아 끼우니 넘어간다
  } catch (e) {
    console.warn(e);
  }
  stage = null;
  at = {};
  building = 0;
  let made = null;
  if (want3d) {
    set({ load: true, flat: false, failed: false });
    try {
      const { createStage } = await import('./three/stage.js');
      if (me !== run) return;
      made = createStage(freshCanvas(), { quality: matchMedia('(max-width: 640px)').matches ? 'low' : 'high', reducedMotion: still });
    } catch (e) {
      if (me !== run) return;
      console.warn(e);
    }
  }
  const flat = !made;
  stage = made ?? createStage2d(freshCanvas(), { reducedMotion: still });
  document.body.classList.remove('flying'); // 날던 중에 무대가 바뀌면 도착 알림이 오지 않는다
  const on = (t, f) => offs.push(stage.on(t, f));
  // 구장 짓기의 마지막 알림이 0.85 다 — 그 뒤는 셰이더 준비와 첫 장
  on('progress', (r) => building && (r < 0.85 ? ride.go(2, r / 0.85) : ride.go(3)));
  on('sectionhover', (e) => {
    const sec = e && open() && state.model.sectionById[e.sectionId];
    if (state.phase === 'overview') set({ hover: sec && listed(sec) ? { sectionId: sec.id } : null });
  });
  on('sectionclick', (e) => {
    const sec = open() && state.model.sectionById[e.sectionId];
    if (sec && listed(sec)) go({ name: 'venue', venueId: state.venue.id, sectionId: sec.id });
  });
  on('seathover', (e) => open() && (state.phase === 'section' || state.phase === 'seat') && set({ hover: e }));
  on('seatclick', (e) => open() && pickSeat(e.sectionId, e.row, e.seat));
  on('groundclick', (e) => open() && stage.setMode('section', { sectionId: e.sectionId, point: e.point }));
  on('frame', placeLabel);
  // 카메라가 나는 동안은 떠 있는 이름표를 숨긴다 — 지나는 길의 엉뚱한 자리에 비친다
  on('modechange', (e) => document.body.classList.toggle('flying', !e.settled));
  on('contextlost', () => makeStage(false, true));
  insets();
  set({ flat, failed: flat && (want3d || lost), cmp: flat ? null : state.cmp }); // 평면에는 비교 그림이 없다
}

// 지금 무대가 보일 것. 담은 것 · 결제 · 표 화면은 그 첫 자리를 보인다
function aim() {
  const s = state, it = s.route.name === 'orders' ? orderNow()?.items[0] : s.checkout?.order ? s.checkout.order.items[0] : s.checkout || s.panel ? cartHere()[0] : null;
  if (it && venueById[it.venueId]) return it.type === 'seat' ? { ...it, mode: 'seat' } : { venueId: it.venueId, eventId: null, mode: 'overview' };
  if (s.route.name === 'venue') return { ...s.route, eventId: s.eventId, mode: s.phase, live: true };
  return { venueId: s.previewId, eventId: eventFor(venueById[s.previewId]), mode: 'preview' };
}

function signageFor(v, eventId) {
  if (v.kind === 'festival') return { title: v.name, lines: [dayRange(v.days), v.venueName] };
  const g = gameOf(v, eventId) ?? v.games[0];
  return { title: `${g.home} vs ${g.away}`, lines: [`${g.dateLabel} ${g.time}`, v.name] };
}

// 스토어가 바뀔 때마다 부른다. 구장이 다르면 짓고, 같으면 바뀐 것만 알린다
export function sync() {
  const a = aim(), v = venueById[a.venueId];
  if (!stage) return state.load && rideTo(v)(1); // 3D 를 받는 중
  if (at.venue !== v.id) return build(a, v);
  tell(a, v);
}

async function build(a, v) {
  const st = stage, me = (building = ++builds), day = dayWanted(a, v);
  at = { venue: v.id, event: a.eventId, day };
  document.getElementById('stage').setAttribute('aria-label', `${v.name} 그림`);
  rideTo(v)(2);
  try {
    const built = st.setVenue(modelOf(v.id), { signage: signageFor(v, a.eventId) });
    st.setTime?.(day ? 'day' : 'night'); // 짓는 중에는 기억만 한다 — 낮 경기는 첫 장부터 낮이다
    tell(a, v); // 자리와 좌석 색도 첫 장부터 맞게
    set({ load: true, lit: 'night', hover: null });
    await built;
  } catch (e) {
    console.warn(e);
    if (stage === st && building === me && !state.flat) makeStage(false, true); // 평면도 못 그리면 거기서 멈춘다(끝없이 다시 만들지 않는다)
    return;
  }
  if (stage !== st || building !== me) return; // 새 구장이 와서 밀려났다
  building = 0;
  at.light = null; // 짓는 사이에 낮·밤을 바꿨을 수 있다
  set({ load: false }); // 다시 sync 로 온다
}

function tell(a, v) {
  if (at.event !== a.eventId) {
    at.event = a.eventId;
    stage.setSignage(signageFor(v, a.eventId));
  }
  sendSeats(a);
  const mode = [a.mode, a.sectionId, a.row, a.seat].join();
  if (at.mode !== mode) {
    at.mode = mode;
    stage.setMode(a.mode, a.mode === 'seat' ? { sectionId: a.sectionId, row: a.row, seat: a.seat } : { sectionId: a.sectionId });
  }
  // 아무것도 안 가리킬 때는 마지막으로 연 구역을 밝혀 둔다
  const hover = !a.live ? null : state.hover ?? (a.mode === 'overview' && !state.zoneFilter && state.lastOpened ? { sectionId: state.lastOpened } : null), h = JSON.stringify(hover);
  if (at.hover !== h) {
    at.hover = h;
    stage.setHover(hover);
  }
  const zone = a.live ? state.zoneFilter : null;
  if (at.zone !== zone) stage.setZoneFilter((at.zone = zone));
  stage.setShown?.(state.cmp == null); // 비교 화면이 다 덮으면 그리기를 쉰다
  if (!building) light(dayWanted(a, v));
}

// 3D 는 멀리서도 관중석에 빈·팔림 무늬를 그리므로 구장·경기가 정해지면 전 구역을 보낸다(2D 평면은 연 구역만).
// 잠실 2만 3천 석 계산이 한 프레임을 넘지 않게 8ms 씩 끊는다. 그 뒤로는 담기·빼기·결제·취소로 바뀐 구역만 보낸다
let seatRun = 0;
function sendSeats(a) {
  if (!a.eventId || a.mode === 'preview') return;
  const model = modelOf(a.venueId), send = (id) => stage.setSeatStates(id, getSeatStates(model, a.eventId, id, state.orders, state.cart));
  const all = `${a.eventId}`, was = at.seats;
  at.seats = { all, cart: state.cart, orders: state.orders, open: a.sectionId };
  if (was?.all !== all) {
    const ids = state.flat ? [] : model.sections.map((x) => x.id), me = ++seatRun, st = stage;
    if (a.sectionId) send(a.sectionId);
    const step = () => {
      const t0 = performance.now();
      while (ids.length && performance.now() - t0 < 8) send(ids.shift());
      if (ids.length) setTimeout(() => me === seatRun && st === stage && step());
    };
    return step();
  }
  const items = (s) => [...s.cart, ...s.orders.flatMap((o) => o.items)], ids = new Set();
  if (was.cart !== state.cart || was.orders !== state.orders) {
    // 결제는 같은 좌석이 장바구니에서 예매로 옮겨 간다 — 항목이 아니라 자리까지 비교한다
    const where = (s) => new Map([...s.cart.map((it) => [it, 1]), ...s.orders.flatMap((o) => o.items).map((it) => [it, 2])]), x = where(was), y = where(state);
    for (const it of [...items(was), ...items(state)]) if (x.get(it) !== y.get(it) && it.venueId === a.venueId && it.type === 'seat') ids.add(it.sectionId);
  }
  if (state.flat && a.sectionId && a.sectionId !== was.open) ids.add(a.sectionId);
  ids.forEach(send);
}

// ---- 낮 · 밤 ----
// 구장 화면은 고른 것, 표 화면은 그 경기 시각, 첫 화면은 늘 밤
const dayWanted = (a, v) => hasLight(v) && (a.live ? state.light : a.mode === 'preview' ? 'night' : a.eventId === state.eventId && state.route.name === 'venue' ? state.light : lightOf(v, a.eventId)) === 'day';

// 낮은 처음 한 번 준비가 걸린다. 그동안 밤 그대로 두고, 다 되면 0.6초에 넘어간다. 기다리는 중에 밤을 고르면 취소된다
async function light(day) {
  if (at.light?.day === day || !stage.setTime) return;
  const me = (at.light = { day }), st = stage, ok = () => stage === st && at.light === me;
  if (day && state.lit !== 'day') say('낮 화면 준비 중');
  if (!day) {
    if (state.lit === 'day') await fade(() => ok() && st.setTime('night'));
    else st.setTime('night');
    return ok() && state.lit !== 'night' && set({ lit: 'night' });
  }
  try {
    await st.setTime('day');
  } catch (e) { // 낮 파일을 못 받았다 — 무대는 밤에 머문다. 다시 누르면 다시 받는다
    console.warn(e);
    if (!ok()) return;
    toast('낮 화면을 불러오지 못했어요');
    return set({ light: 'night' });
  }
  if (!ok() || state.lit === 'day') return;
  // 준비가 끝난 순간 이미 낮으로 바뀌어 있다 — 다음 장이 그려지기 전에 밤으로 돌려놓고 겹쳐 넘긴다
  if (!at.day) {
    st.setTime('night');
    await fade(() => ok() && st.setTime('day'));
  }
  at.day = false;
  if (!ok()) return;
  set({ lit: 'day' });
  say('낮');
}
// 앞 그림을 한 장 떠서 위에 얹고 0.6초에 걷는다. 화면 전환 기능(startViewTransition)은 그동안 단추까지 안 눌려서 쓰지 않는다
async function fade(change) {
  const st = stage, next = () => new Promise((res) => { const off = st.on('frame', () => { off(); res(true); }); st.wake(); setTimeout(res, 1000); });
  if (still || state.cmp != null || !(await next())) return change();
  const from = document.getElementById('stage'), top = document.createElement('canvas');
  Object.assign(top, { id: 'before', width: from.width, height: from.height }).getContext('2d').drawImage(from, 0, 0);
  unpill(top);
  from.after(top);
  await change();
  await next();
  top.animate({ opacity: [1, 0] }, { duration: 600, easing: 'ease-in-out' }).finished.then(() => top.remove());
}

// 앞 그림에는 유리도 찍혀 있다 — 낮·밤 단추 자리는 비워, 옮겨 가는 고른 표시가 옛것과 겹쳐 보이지 않게 한다
function unpill(top) {
  const r = lens && document.querySelector('.light')?.getBoundingClientRect(), k = top.width / innerWidth, c = top.getContext('2d');
  if (!r) return;
  c.globalCompositeOperation = 'destination-out';
  c.beginPath();
  c.roundRect(r.x * k, r.y * k, r.width * k, r.height * k, (r.height / 2) * k);
  c.fill();
}

// 메뉴를 유리로(on) 또는 짙은 카드로. 무대가 못 그리면(평면) 늘 카드다
let lens = false;
export function setLens(on) {
  lens = on && !!stage?.setGlass;
  document.body.classList.toggle('lens', lens);
  if (!lens) skin.clear();
  stage?.setGlass?.(lens ? skin : null);
  showPair();
}

// 자리 비교의 두 그림을 무대에 깐다(body.pair) — 처음에는 다 담길 때까지 앞 화면을 그대로 두고, 판이 두 상자로 갈라지며 함께 바뀐다
export function showPair(open = true) {
  const els = lens && open ? [...document.querySelectorAll('.half canvas')] : [], on = els.length > 0 && !els.some((e) => e.matches('[data-wait]:not([data-on])'));
  document.body.classList.toggle('pair', on);
  stage?.setPair?.(on ? els.filter((e) => e.matches('[data-on]')).map((el) => { const r = el.getBoundingClientRect(); return { el, x: r.x, y: r.y, w: r.width, h: r.height }; }) : null);
}

// ---- 덮인 자리 ----
// 판과 위 단추가 덮는 폭을 알려 3D 가 남은 자리 가운데로 구도를 잡게 한다. 노선도도 그 자리에 놓인다
let last = '';
export function insets() {
  stage?.glaze?.();
  const p = document.querySelector('.panel')?.getBoundingClientRect();
  if (!p?.height) return;
  const side = p.top > 0 && p.left > 0 && p.right < innerWidth;
  const ins = side ? { left: 0, right: Math.round(innerWidth - p.left), top: 0, bottom: 0 } : { left: 0, right: 0, top: Math.round(document.querySelector('.top').getBoundingClientRect().bottom), bottom: Math.round(innerHeight - p.top) };
  document.body.style.setProperty('--right', `${ins.right}px`);
  document.body.style.setProperty('--bottom', `${ins.bottom}px`);
  const key = run + JSON.stringify(ins); // 새 무대에는 다시 알린다
  if (key === last || !stage) return;
  last = key;
  stage.setInsets?.(ins);
}

// 떠 있는 이름표를 3D 의 그 자리로 옮긴다(무대가 장마다 부른다)
export function placeLabel() {
  const el = document.getElementById('label'), h = state.hover, sec = h && state.model?.sectionById[h.sectionId];
  if (!el || !sec || !stage) return;
  const p = h.row != null ? state.model.seatPosition(sec.id, h.row, h.seat) : sec.center;
  if (!p) return;
  const [x, y, z] = p, q = stage.project([x, y + (h.row != null ? 1 : 0), z]);
  el.style.visibility = q.visible ? '' : 'hidden';
  const half = el.firstChild.offsetWidth / 2 + 8; // 화면 가장자리에서 잘리지 않게
  el.style.transform = `translate(${Math.round(Math.max(half, Math.min(innerWidth - half, q.x)))}px, ${Math.round(q.y + document.getElementById('stage').offsetTop)}px)`;
}
