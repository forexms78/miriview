// 화면 — 3D 가 가득 차고, 왼쪽 위는 늘 '돌아가기', 오른쪽 위는 내 좌석과 낮·밤, 고르고 정하는 일은 판 하나에서 한다.
// 첫 화면과 구역·좌석 고르기만 여기 있고 메뉴·담은 것·결제·표·비교는 나눠 받는다(later.jsx)
import { Component, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Item } from '@astryxdesign/core/Item';
import { Spinner } from '@astryxdesign/core/Spinner';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { ChevronDown, ChevronLeft, ChevronRight, Columns2, Maximize, Minimize, Moon, MoveHorizontal, RotateCcw, Sun, Ticket as TicketIcon, TriangleAlert, X } from 'lucide-react';
import { state, set, subscribe, total } from '../store.js';
import { go } from '../router.js';
import { VENUES, venueById, won, num, dayRange, seatText, whereText, listed, hasLight, eventText } from './common.js';
import { back, summary, seatStates, cartHere, qtyOf, isFest, orderNow, hereSeat, inCart, homeDist, goVenue, neighbor, toggleSeat, pickSeat, pay, cancelOrder, say } from '../actions.js';
import { stage, makeStage, insets, placeLabel, setLens } from '../link.js';

// 나눠 받는 조각 — 첫 장이 뜨면 미리 받아 둔다. 그 조각만 쓰는 스타일(later.css)은 빌드가 index.html 에 걸어 둔 줄에 있다
let got = null, mod = null, lost = false;
const more = () => {
  if (mod || got) return;
  lost = false;
  got = Promise.all([import('./later.jsx'), new Promise((res, rej) => {
    const old = document.getElementById('later-css'), l = old?.cloneNode(); // 같은 줄을 다시 쓰면 두 번째에는 load 가 오지 않는다
    if (!l) return res();
    l.onload = res;
    l.onerror = rej;
    l.href = l.dataset.href;
    old.replaceWith(l);
  })]).then(([m]) => { mod = m; }, (e) => { console.warn(e); got = null; lost = true; }).then(() => set({}));
};
// 못 받으면 그 자리에만 알리고 판과 단추는 남긴다. 그 조각이 필요한 화면을 열 때마다 다시 받는다(quiet 는 알림을 옆 조각에 맡긴다)
const later = (name, quiet) => (p) => {
  useEffect(more, []);
  const C = mod?.[name];
  return C ? <Safe><C {...p} /></Safe> : lost && !quiet ? <Oops text="화면을 다 받지 못했어요" onClick={() => { more(); set({}); }} /> : p.fallback ?? null;
};
const GameMenu = later('GameMenu'), SoldOut = later('SoldOut'), CartBody = later('CartBody'), PayBody = later('PayBody'), Ticket = later('Ticket'), SaveFail = later('SaveFail', true), OrderRows = later('OrderRows', true),
  NoOrder = later('NoOrder'), TicketForm = later('TicketForm'), TicketFoot = later('TicketFoot', true), Compare = later('Compare'), Layers = later('Layers');

const Oops = ({ text, label = '다시 시도', onClick }) => <div className="notice"><div role="alert"><TriangleAlert size={20} strokeWidth={2} aria-hidden="true" /><p>{text}</p><Button label={label} size="sm" onClick={onClick} /></div></div>;
// 그리다 난 오류가 화면을 통째로 내리지 않게 — 나눠 받은 조각마다 하나, 맨 바깥(main.jsx)에 하나
export class Safe extends Component {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  render() {
    const { home, children } = this.props;
    return this.state.bad ? <Oops text="화면을 그리지 못했어요" label={home ? '처음으로' : undefined} onClick={() => { if (home) go({ name: 'home' }); this.setState({ bad: false }); }} /> : children;
  }
}

// 스토어는 상태 객체를 그 자리에서 고치므로 바뀐 횟수를 스냅샷으로 쓴다
let ver = 0;
subscribe(() => { ver++; });
export const useApp = () => { useSyncExternalStore(subscribe, () => ver); return state; };

// 판이 아래에 붙는 화면(app.css 와 같은 조건) — 눕힌 휴대폰은 옆에 둔다
const media = (q) => { const m = matchMedia(q), sub = (f) => { m.addEventListener('change', f); return () => m.removeEventListener('change', f); }; return () => useSyncExternalStore(sub, () => m.matches); };
const useNarrow = media('(max-width: 640px), (max-width: 900px) and (min-height: 521px)');
const useSolid = media('(forced-colors: active), (prefers-reduced-transparency: reduce)'); // 유리 대신 짙은 카드를 바라는 사람
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export const Lucide = (I, size = 20) => <I size={size} strokeWidth={2} aria-hidden="true" />;
export const Est = ({ on }) => (on ? <small className="est">예상</small> : null);
const Title = ({ children }) => <h2 className="title" tabIndex={-1}>{children}</h2>;

export function View() {
  const s = useApp(), narrow = useNarrow(), solid = useSolid(), v = panelView(s);
  const panel = useRef(null), body = useRef(null), held = useRef(null), turned = useRef({ at: -1e9 }); // held: 판에서 마지막으로 초점을 가졌던 것 · turned: 바뀐 때와, 아래 단추만 바뀌었는지(foot)
  const [looked, setLooked] = useState(false); // 끌어서 둘러본 뒤 — '원위치'가 보인다
  const home = s.route.name === 'home', venue = s.route.name === 'venue' ? s.venue : null, n = venue ? qtyOf(cartHere()) : 0;
  const comparing = s.cmp != null && s.phase === 'seat';
  const plain = venue && !s.panel && !s.checkout && !comparing; // 담은 것·결제·비교가 아닌 구장 화면
  const eye = plain && !s.flat && (s.phase === 'seat' || (s.phase === 'section' && isFest())); // 눈높이 시야

  useLayoutEffect(() => {
    const p = panel.current, ro = new ResizeObserver(() => requestAnimationFrame(insets)), timers = new Map(), hold = (e) => { held.current = e.target; };
    ro.observe(p);
    p.addEventListener('focusin', hold);
    // 스크롤 막대는 움직이는 동안만 보인다(scroll 은 위로 퍼지지 않아 잡는 단계에서 듣는다)
    const f = (e) => { const el = e.target; stage?.glaze?.(); el.classList.add('scrolling'); clearTimeout(timers.get(el)); timers.set(el, setTimeout(() => el.classList.remove('scrolling'), 700)); };
    const size = () => { cut(); insets(); };
    p.addEventListener('scroll', f, true);
    addEventListener('resize', size);
    return () => { ro.disconnect(); p.removeEventListener('focusin', hold); p.removeEventListener('scroll', f, true); removeEventListener('resize', size); };
  }, []);

  // 아래로 더 있으면 마지막 줄이 반쯤 잘려 보이게 판 높이를 맞춘다
  const cut = () => {
    const el = body.current, top = el.scrollTop;
    el.style.maxHeight = '';
    if (el.scrollHeight > el.clientHeight + 4) {
      const y0 = el.getBoundingClientRect().top - top, h = el.clientHeight;
      const mids = [...el.querySelectorAll('.zone-btn, .chip, .venues li')].map((x) => { const r = x.getBoundingClientRect(); return r.top - y0 + r.height / 2; }).filter((m) => m <= h);
      if (mids.length) el.style.maxHeight = `${Math.max(...mids)}px`;
    }
    el.scrollTop = top;
  };
  useLayoutEffect(cut, [v.key, s.zone, s.previewId, narrow]);

  // 화면이 바뀌어 누른 단추가 사라지면 초점을 새 판으로, 같은 판에서 단추만 바뀌었으면(담기 → 빼기) 그 자리의 새 단추로 옮긴다(처음 열 때는 그대로)
  const was = useRef({ key: v.key, mine: v.mine, sel: v.sel, comparing });
  useLayoutEffect(() => {
    const old = was.current, moved = old.key !== v.key;
    const p = panel.current, el = body.current, gone = held.current && !held.current.isConnected, swap = !moved && old.sel !== v.sel; // swap: 내 예매에서 다른 예매를 골랐다
    if (moved || old.mine !== v.mine) turned.current = { at: performance.now(), foot: !moved };
    if (moved || swap) el.scrollTop = 0;
    if (moved) setLooked(false);
    if (moved || !old.done) {
      const li = el.querySelector('.venues li[data-selected]'), show = () => li?.scrollIntoView({ block: 'nearest' }), box = li?.closest('.field');
      show(); // 고른 곳이 목록 아래에 숨지 않게
      if (box && el.scrollTop > 0) { el.scrollTop = box.offsetTop - 16; show(); } // 내려야 보이면 위 칸이 어중간하게 잘리지 않게 묶음 제목부터
    }
    if (((moved || gone || swap || old.comparing !== comparing) && !comparing && (!document.activeElement || document.activeElement === document.body)) || (moved && v.key === 'done'))
      ((old.comparing && p.querySelector('.cmp-open')) || (v.key === 'done' && p.querySelector('.title')) || (swap && p.querySelector('.ticket .strong')) || (!moved && p.querySelector('.panel-foot button:last-of-type')) || p).focus({ preventScroll: true });
    if (gone) held.current = null;
    was.current = { key: v.key, mine: v.mine, sel: v.sel, comparing, done: true };
    insets();
  });

  useEffect(() => { document.getElementById('boot').hidden = !s.load; if (!s.load) { say(''); more(); } }, [s.load]);
  useLayoutEffect(() => { document.body.classList.toggle('flat', s.flat); }, [s.flat]);
  useLayoutEffect(() => setLens(!s.load && !s.flat && !solid), [s.load, s.flat, solid]);
  useEffect(() => {
    const key = (e) => {
      if (e.defaultPrevented || [...document.querySelectorAll('dialog[open], [role="menu"]')].some((x) => x.getClientRects().length)) return;
      if (e.key === 'Escape') back();
      const el = e.target, d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (d && state.phase === 'seat' && state.cmp == null && !state.panel && !state.checkout && !/^(INPUT|TEXTAREA)$/.test(el.tagName) && el.getAttribute('role') !== 'radio') neighbor(d);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    if (!eye) return;
    const f = (e) => e.target.id === 'stage' && e.target.hasPointerCapture(e.pointerId) && stage?.state.settled && setLooked(true); // 무대에서 누르기 시작한 것만(무대가 붙잡는다). 날아가는 동안에는 끌리지 않는다 — 그때 누른 채 내리면 거기서부터 끌린다
    for (const t of ['pointerdown', 'pointermove']) addEventListener(t, f);
    return () => { for (const t of ['pointerdown', 'pointermove']) removeEventListener(t, f); };
  }, [eye]);

  // 두 번 누름의 둘째가 같은 자리에 새로 온 단추를 누르지 않게 — 바뀐 뒤 0.35초 안의 누름은 버린다. 아래 단추만 바뀌었으면 거기만(좌우 화살표는 이어서 눌린다)
  const early = (e) => { const { at, foot } = turned.current; if (e.timeStamp - at < 350 && (!foot || e.target.closest('.panel-foot'))) { e.preventDefault(); e.stopPropagation(); } };

  return (
    <div className={`screen p-${v.key}`}>
      <header className="top">
        {comparing ? <Button className="glass" label="비교 닫기" icon={Lucide(X)} onClick={back} ref={grab} key="x" />
          : v.back ? <Button className="glass" label={v.back} icon={Lucide(ChevronLeft)} onClick={back} isDisabled={s.checkout === 'paying'} key="b" />
          : <span className="brand">미리뷰<small>데모</small></span>}
        <div className="top-right">
          {n > 0 && plain && <Button className="glass" label={`${isFest() ? '내 표' : '내 좌석'} ${n}`} icon={Lucide(TicketIcon)} onClick={() => set({ panel: 'cart', hover: null })}><span className="long">{isFest() ? '내 표' : '내 좌석'}&nbsp;</span>{n}</Button>}
          {home && <Button className="glass" label="내 예매" icon={Lucide(TicketIcon)} onClick={() => go({ name: 'orders' })} />}
          {hasLight(venue) && !s.flat && <Light />}
        </div>
      </header>
      <div className="under" inert={comparing || undefined}>
        {home && !narrow && !s.load && <Hero />}
        {plain && !s.load && <Label />}
        {eye && !s.load && <DragHint done={looked} />}
        {!s.load && (
          <div className="corner">
            {eye && looked && <Button className="glass" label="원위치" icon={Lucide(RotateCcw)} onClick={() => { stage?.resetLook(); setLooked(false); }} />}
            {plain && !narrow && document.fullscreenEnabled && <Full />}
            {(home ? s.previewId : plain && s.phase === 'overview' && venue.id) === 'jamsil' && !s.flat && <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">지도 자료 OpenStreetMap</a>}
          </div>
        )}
        {s.failed && <Oops text="3D 를 그리지 못해 평면으로 보여요" onClick={() => makeStage(true)} />}
        <aside className="panel" ref={panel} tabIndex={-1} aria-label={v.name} onClickCapture={early} onKeyDownCapture={(e) => e.repeat && e.key === 'Enter' && e.preventDefault()}>
          <div className="panel-body" ref={body}>{v.title}{v.body}</div>
          {v.foot && <div className="panel-foot" key={v.key}>{v.foot}</div>}
        </aside>
      </div>
      {comparing && <Compare />}
      {(mod || s.confirm) && <Layers />}
    </div>
  );
}
const grab = (el) => { if (el && !el.dataset.f) { el.dataset.f = '1'; el.focus({ preventScroll: true }); } };

function Light() {
  const s = useApp(), wait = s.light === 'day' && s.lit !== 'day' && !s.load;
  return (
    <SegmentedControl className="light glass" label="낮과 밤" value={s.light} onChange={(x) => { say(''); set({ light: x }); }}>
      <SegmentedControlItem value="day" label="낮" icon={wait ? <Spinner size="sm" shade="inherit" aria-hidden="true" /> : <Sun size={16} strokeWidth={2.2} aria-hidden="true" />} />
      <SegmentedControlItem value="night" label="밤" icon={<Moon size={16} strokeWidth={2.2} aria-hidden="true" />} />
    </SegmentedControl>
  );
}

function Full() {
  const on = useSyncExternalStore((f) => { document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, () => !!document.fullscreenElement);
  return <IconButton className="glass" label={on ? '전체 화면 끄기' : '전체 화면'} icon={Lucide(on ? Minimize : Maximize)} onClick={() => (on ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})} />;
}

function Hero() {
  const v = venueById[useApp().previewId];
  return (
    <div className="hero">
      <h1>{v.name}</h1>
      <p>{v.kind === 'festival' ? `${dayRange(v.days)} · ${v.venueName}` : `${v.city} · ${num(v.capacity)}석`}</p>
    </div>
  );
}

// 가리킨 구역 · 좌석 위에 뜨는 이름표. 자리는 무대가 장마다 옮긴다(link.js 의 placeLabel)
function Label() {
  const s = useApp(), h = s.hover, sec = h && s.model.sectionById[h.sectionId], seat = h?.row != null;
  useLayoutEffect(() => { placeLabel(); stage?.wake?.(); }, [h?.sectionId, h?.row, h?.seat]);
  if (!sec || (s.phase === 'overview') === seat) return null;
  const q = summary(sec.id), st = seat && seatStates(sec.id)[at(sec, h.row) + h.seat];
  return (
    <div id="label" aria-hidden="true"><div>
      {seat ? <><b>{seatText(h.row, h.seat)}</b><span>{st === 1 ? '판매됨' : st === 2 ? '내 좌석' : won(q.price)}</span></>
        : sec.kind === 'area' ? <><b>{sec.label}</b><span>{`${num(sec.seatCount)}명`}</span></>
        : <><b className="sign">{sec.label}</b><span>{`${won(q.price)} · ${q.left ? `남은 ${num(q.left)}석` : '매진'}`}</span></>}
    </div></div>
  );
}

// 눈높이 시야에 처음 들어가면 한 번만 잠깐 — 날아가는 2초 동안은 끌리지 않으니 내린 뒤에도 1.4초 남는다
let hinted = false;
function DragHint({ done }) {
  const [on, setOn] = useState(!hinted);
  useEffect(() => { hinted = true; const t = setTimeout(() => setOn(false), 3400); return () => clearTimeout(t); }, []);
  return on && !done ? <p className="drag-hint" aria-hidden="true">{Lucide(MoveHorizontal, 18)}끌어서 둘러보기</p> : null;
}

// ---- 판 ----
function panelView(s) {
  if (s.route.name === 'home') return homeView(s);
  if (s.route.name === 'orders') {
    const sel = orderNow();
    return {
      key: 'orders', sel: sel?.id, name: '내 예매', back: '경기장 고르기', title: <Title>내 예매</Title>,
      body: sel ? <><Ticket order={sel} when />{s.orders.length > 1 && <OrderRows sel={sel} />}</> : <NoOrder />,
      foot: sel ? <Button label="예매 취소" size="lg" width="100%" onClick={() => cancelOrder(sel.id)} /> : <Button label="경기장 고르기" variant="primary" size="lg" width="100%" onClick={() => go({ name: 'home' })} />,
    };
  }
  const v = s.venue, fest = isFest(), kind = fest ? '내 표' : '내 좌석', items = cartHere(), sec = s.model.sectionById[s.route.sectionId];
  if (s.checkout?.order) return {
    key: 'done', name: '가상 예매를 마쳤어요', back: '처음으로', title: <Title>가상 예매를 마쳤어요</Title>,
    body: <>{!s.checkout.saved && <SaveFail />}<Ticket order={s.checkout.order} /></>,
    foot: <Button label="내 예매 보기" variant="primary" size="lg" width="100%" onClick={() => go({ name: 'orders' })} />,
  };
  if (s.checkout) return {
    key: 'pay', name: '가상 결제', back: kind, title: <Title>가상 결제</Title>, body: <PayBody />,
    foot: <Button label={`${won(total(items))} 결제하기`} variant="primary" size="lg" width="100%" isLoading={s.checkout === 'paying'} onClick={pay} />,
  };
  if (s.panel) return {
    key: 'cart', name: kind, back: s.phase === 'seat' ? '좌석 시야' : sec ? `${sec.label}${fest ? '' : '구역'}` : '전체 보기', title: <Title>{kind}</Title>, body: <CartBody />,
    foot: items.length > 0 && <div className="pair"><Button label={fest ? '표 더 고르기' : '좌석 더 고르기'} size="lg" onClick={() => (fest ? set({ panel: null }) : goVenue())} /><Button label="예매하기" variant="primary" size="lg" onClick={() => set({ checkout: 'review' })} /></div>,
  };
  if (fest) return {
    key: `fest${sec?.id ?? ''}`, name: v.name, back: sec ? '전체 보기' : '경기장 고르기', title: <div><Title>{v.name}</Title><p className="sub">{eventText(v)[1]}</p></div>,
    body: <><TicketForm /><Areas cur={sec?.id} /></>, foot: <TicketFoot />,
  };
  if (!sec) return { key: 'over', name: v.name, back: '경기장 고르기', title: <Title>{v.name}</Title>, body: <><GameMenu fallback={<div className="game-wait" />} /><Zones /></> };
  const q = summary(sec.id), last = s.lastSeat;
  if (s.phase === 'section') return {
    key: `sec${sec.id}`, name: `${sec.label}구역`, back: '전체 보기',
    title: (
      <div className="sec-title"><b className="sign">{sec.label}</b>
        <div><h2 className="strong">{whereText(sec, q.zone?.name)}</h2><p className="sub">{won(q.price)}<Est on={q.zone?.estimated} />{q.left ? ` · ${num(q.left)}석 남음` : ''}</p></div>
        {last?.sectionId === sec.id && <Button className="again" label={`${seatText(last.row, last.seat)} 다시 보기`} variant="ghost" onClick={() => goVenue(last)}>{seatText(last.row, last.seat)}<span className="long">&nbsp;다시 보기</span><ChevronRight className="short" size={16} aria-hidden="true" /></Button>}
      </div>
    ),
    body: q.left ? <SeatGrid /> : <SoldOut />,
  };
  const here = hereSeat();
  return {
    key: 'seat', mine: inCart(here), name: `${sec.label}구역 ${seatText(here.row, here.seat)}`, back: `${sec.label}구역`,
    title: (
      <div className="seat-title">
        <div><h2 className="title">{`${sec.label}구역 ${seatText(here.row, here.seat)}`}</h2><p className="sub">{whereText(sec, q.zone?.name)}</p></div>
        <div className="seat-nav">
          <IconButton label="왼쪽 좌석" variant="ghost" icon={Lucide(ChevronLeft)} isDisabled={here.seat === 0} onClick={() => neighbor(-1)} />
          <IconButton label="오른쪽 좌석" variant="ghost" icon={Lucide(ChevronRight)} isDisabled={here.seat === sec.rows[here.row] - 1} onClick={() => neighbor(1)} />
        </div>
      </div>
    ),
    body: (
      <div className="seat-facts">
        <p><b>{won(q.price)}<Est on={q.zone?.estimated} /></b><span>{`홈까지 ${homeDist(here)}m`}</span></p>
        {!s.flat && <Button className="cmp-open" label="자리 비교" variant="ghost" icon={Lucide(Columns2, 18)} onClick={() => set({ cmp: 0 })} />}
      </div>
    ),
    // 담기 자리는 늘 같다 — 담으면 옆에 다음 할 일이 생긴다
    foot: inCart(here)
      ? <div className="pair"><Button label="이 좌석 빼기" size="lg" onClick={() => toggleSeat()} /><Button label="내 좌석 보기" variant="primary" size="lg" onClick={() => set({ panel: 'cart', hover: null })} /></div>
      : seatStates(sec.id)[at(sec, here.row) + here.seat] === 1 ? <Button label="판매된 좌석" size="lg" width="100%" isDisabled />
      : <Button label="이 좌석 담기" variant="primary" size="lg" width="100%" onClick={() => toggleSeat()} />,
  };
}

function homeView(s) {
  const p = venueById[s.previewId], fest = p.kind === 'festival', list = VENUES.filter((x) => (x.kind === 'festival') === fest);
  return {
    key: 'home', name: '경기장 고르기',
    body: (
      <>
        <SegmentedControl className="kinds" label="갈래" layout="fill" value={fest ? 'festival' : 'ballpark'} onChange={(k) => set({ previewId: VENUES.find((x) => (x.kind === 'festival') === (k === 'festival')).id })}>
          <SegmentedControlItem value="ballpark" label="야구장" /><SegmentedControlItem value="festival" label="페스티벌" />
        </SegmentedControl>
        <ul role="list" className="venues">
          {list.map((x) => <Item as="li" key={x.id} label={x.name} isSelected={x.id === p.id} onClick={() => set({ previewId: x.id })} endContent={<span className="sub">{x.genre ?? x.city.split(' ')[0]}</span>} />)}
        </ul>
      </>
    ),
    foot: <Button label="예매 시작" variant="primary" size="lg" width="100%" onClick={() => go({ name: 'venue', venueId: p.id })} />,
  };
}

// 등급을 누르면 3D 에서 그 자리들이 밝아지고, 아래로 구역 번호가 펼쳐진다
function Zones() {
  const s = useApp(), hover = (h) => ({ onMouseEnter: () => set({ hover: h }), onMouseLeave: () => set({ hover: null }), onFocus: () => set({ hover: h }), onBlur: () => set({ hover: null }) });
  const open = (e, z) => {
    const li = e.currentTarget.parentElement;
    set({ zone: s.zone === z.id ? null : z.id, zoneFilter: z.id });
    requestAnimationFrame(() => li.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }));
  };
  return (
    <ul role="list" className="zones" onMouseLeave={() => set({ zoneFilter: s.zone })}>
      {s.model.zones.map((z) => {
        const secs = s.model.sections.filter((x) => x.zoneId === z.id && listed(x)).sort((a, b) => a.label.localeCompare(b.label, 'ko', { numeric: true })).map((x) => [x, summary(x.id)]);
        if (!secs.length) return null;
        const on = s.zone === z.id;
        return (
          <li key={z.id} className={on ? 'open' : ''} onMouseEnter={() => set({ zoneFilter: z.id })}>
            <button type="button" className="zone-btn" aria-expanded={on} onClick={(e) => open(e, z)}>
              <span>{z.name}</span><span>{secs.some(([, q]) => q.left) ? <>{won(secs[0][1].price)}<Est on={z.estimated} /></> : '매진'}</span><ChevronDown size={18} strokeWidth={2} aria-hidden="true" />
            </button>
            {on && (
              <div className="chips">
                {secs.map(([x, { left }]) => (
                  <button type="button" key={x.id} className={`chip${(s.hover?.sectionId ?? s.lastOpened) === x.id ? ' on' : ''}${left ? '' : ' gone'}`} aria-label={`${x.label}구역, ${left ? `${left}석 남음` : '매진'}`} onClick={() => goVenue({ sectionId: x.id })} {...hover({ sectionId: x.id })}>
                    <b className="sign">{x.label}</b><small>{left ? `${left}석` : '매진'}</small>
                  </button>
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Areas({ cur }) {
  const s = useApp();
  return (
    <div className="field"><p className="strong">자리에서 보기</p>
      <ul role="list" className="venues">
        {s.model.sections.filter(listed).map((x) => (
          <Item as="li" key={x.id} label={x.label} isSelected={x.id === cur} onClick={() => goVenue({ sectionId: x.id })} endContent={<span className="sub">{`${num(x.seatCount)}명`}</span>} />
        ))}
      </ul>
    </div>
  );
}

// ---- 좌석 격자 — Astryx 에 좌석 부품이 없어 색·초점만 테마 값으로 맞춘 단추를 쓴다 ----
const at = (sec, row) => sec.rows.slice(0, row).reduce((a, b) => a + b, 0);
function SeatGrid() {
  const s = useApp(), wrap = useRef(null), sec = s.model.sectionById[s.route.sectionId], st = seatStates(sec.id);
  const cur = s.lastSeat?.sectionId === sec.id ? s.lastSeat : { row: 0, seat: 0 }, h = s.hover?.row != null ? s.hover : null, hv = h && st[at(sec, h.row) + h.seat];
  const hint = () => {
    const w = wrap.current;
    w.dataset.l = w.scrollLeft > 2 ? '1' : '';
    w.dataset.r = w.scrollLeft + w.clientWidth < w.scrollWidth - 2 ? '1' : '';
  };
  // 본 좌석이 보이게, 처음에는 가운데부터
  useLayoutEffect(() => {
    const w = wrap.current, el = s.lastSeat?.sectionId === sec.id && w.querySelector('[tabindex="0"]');
    w.scrollLeft = el ? el.offsetLeft - w.clientWidth / 2 : (w.scrollWidth - w.clientWidth) / 2;
    hint();
  }, [sec.id]);
  const key = (e, r, k) => {
    const to = { ArrowLeft: [r, k - 1], ArrowRight: [r, k + 1], ArrowUp: [r - 1, k], ArrowDown: [r + 1, k], Home: [r, 0], End: [r, Infinity] }[e.key];
    if (!to) return;
    e.preventDefault();
    const nr = Math.max(0, Math.min(sec.rows.length - 1, to[0])), n = wrap.current.querySelector(`[data-c="${nr}-${Math.max(0, Math.min(sec.rows[nr] - 1, to[1]))}"]`);
    e.currentTarget.tabIndex = -1;
    n.tabIndex = 0;
    n.focus();
  };
  let i = 0;
  return (
    <div className="grid-box">
      <p className="field-side" aria-hidden="true">그라운드 쪽</p>
      <div className="grid-scroll" ref={wrap} onScroll={hint}>
        <div className="seat-grid" role="group" aria-label={`${sec.label}구역 좌석, 위가 앞 열`} style={{ '--n': Math.max(...sec.rows) }}>
          {sec.rows.map((n, r) => (
            <div className="grid-row" key={r}>
              <span className="row-no" aria-hidden="true">{r + 1}</span>
              <div className="cells">
                {Array.from({ length: n }, (_, k) => {
                  const v = st[i++], me = { sectionId: sec.id, row: r, seat: k };
                  return (
                    <button key={k} type="button" data-c={`${r}-${k}`} className={`cell s${v}`} tabIndex={cur.row === r && cur.seat === k ? 0 : -1} aria-label={`${seatText(r, k)}, ${['빈 좌석', '판매됨', '내 좌석'][v]}`} aria-disabled={v === 1 || undefined}
                      onClick={() => pickSeat(sec.id, r, k)} onKeyDown={(e) => key(e, r, k)} onFocus={() => set({ hover: me })} onBlur={() => set({ hover: null })}
                      onPointerEnter={(e) => e.pointerType === 'mouse' && set({ hover: me })} onPointerLeave={() => set({ hover: null })} />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="grid-foot">
        <ul role="list" className="legend"><li><i className="cell s0" />빈 좌석</li><li><i className="cell s1" />판매됨</li><li><i className="cell s2" />내 좌석</li></ul>
        <span className="grid-status" aria-hidden="true">{h && `${seatText(h.row, h.seat)} · ${hv === 1 ? '판매됨' : hv === 2 ? '내 좌석' : won(summary(sec.id).price)}`}</span>
      </div>
    </div>
  );
}
