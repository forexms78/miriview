// 첫 화면 뒤에 받는 조각 — 경기 메뉴, 담은 것, 표 고르기, 결제, 표, 자리 비교, 되묻는 창
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Item } from '@astryxdesign/core/Item';
import { Banner } from '@astryxdesign/core/Banner';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { DropdownMenu, DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@astryxdesign/core/DropdownMenu';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Spinner } from '@astryxdesign/core/Spinner';
import { ChevronLeft, ChevronRight, Minus, Plus, X } from 'lucide-react';
import { set, state, total, passCount, itemPrice } from '../store.js';
import { useApp, Lucide, Est } from './View.jsx';
import { venueById, gameOf, byDate, longDate, dayRange, dayGroups, seatText, won, eventText } from './common.js';
import { cartHere, seatStates, isFest, goVenue, removeItem, addPass, changeEvent, summary, inCart, homeDist, hereSeat, others, toggleSeat, qtyOf, hrefTo } from '../actions.js';
import { seatIndex } from '../inventory.js';
import { stage, showPair } from '../link.js';

export function GameMenu() {
  const s = useApp(), g = gameOf(s.venue, s.eventId), match = (x) => `${x.home} v ${x.away}`, when = (x) => `${longDate(x.dateLabel)} ${x.time}`;
  return (
    <DropdownMenu placement="below" alignment="start" button={{ label: `경기 ${match(g)}, ${when(g)} — 바꾸기`, className: 'game-btn', width: '100%', size: 'lg', children: <span className="game"><b>{match(g)}</b><small>{when(g)}</small></span> }}>
      <DropdownMenuRadioGroup label="경기 바꾸기" value={g.id} onChange={changeEvent}>
        {byDate(s.venue.games).map((x) => <DropdownMenuRadioItem key={x.id} value={x.id} label={match(x)} description={when(x)} />)}
      </DropdownMenuRadioGroup>
    </DropdownMenu>
  );
}

export const SoldOut = () => <EmptyState isCompact title="이 구역은 매진이에요" actions={<Button className="mid" label="다른 구역 보기" onClick={() => goVenue()} />} />;
export const NoOrder = () => <EmptyState isCompact title="예매한 표가 없어요" />;
export const SaveFail = () => <div role="alert"><Banner status="error" title="이 기기에 저장하지 못해 새로 고치면 사라져요" /></div>;

function EventHead({ it }) {
  const [a, b] = eventText(venueById[it.venueId], it.eventId);
  return <div><p className="strong" tabIndex={-1}>{a}</p><p className="sub">{b}</p></div>;
}

// ---- 담은 것 ----
function Lines({ items, removable }) {
  return (
    <ul role="list" className="lines">
      {items.map((it, i) => {
        const v = venueById[it.venueId], pass = it.type === 'pass', t = pass && v?.tickets.find((x) => x.id === it.ticketId);
        const title = pass ? `${t?.name ?? '표'} ${it.qty}장` : `${it.sectionId}구역 ${seatText(it.row, it.seat)}`;
        // 여러 날 중 고른 날의 표만 날짜를 쓴다 — 요일이 정해진 표는 이름이 그 날이다
        const sub = !pass ? v?.zones.find((z) => z.id === it.zoneId)?.name : !t || t.dayCount === v.days.length || t.dayIds ? '' : dayRange(v.days.filter((d) => it.dayIds.includes(d.id)));
        return (
          <li key={i}>
            <span className="line-text"><b>{title}</b>{sub && <small>{sub}</small>}</span>
            <span className="line-price">{won(itemPrice(it))}</span>
            {removable && <IconButton label={`${title} 빼기`} icon={Lucide(X, 18)} variant="ghost" onClick={() => removeItem(it)} />}
          </li>
        );
      })}
    </ul>
  );
}
const Sum = ({ value }) => <p className="sum"><span>합계</span><b>{won(value)}</b></p>;

export function CartBody() {
  const s = useApp(), items = cartHere(), fest = isFest(), away = new Map();
  for (const it of s.cart) if (it.venueId !== s.venue.id) away.set(it.venueId, [...(away.get(it.venueId) ?? []), it]);
  return (
    <>
      {items.length ? <><EventHead it={items[0]} /><Lines items={items} removable /><Sum value={total(items)} /></>
        : <EmptyState isCompact title={fest ? '담은 표가 없어요' : '담은 좌석이 없어요'} actions={<Button className="mid" label={fest ? '표 고르기' : '좌석 고르기'} onClick={() => goVenue()} />} />}
      {away.size > 0 && <p className="sub away">다른 곳에 담아 둔 것 {[...away].map(([id, x]) => <a key={id} href={hrefTo(id)}>{`${venueById[id].name} ${qtyOf(x)}${x[0].type === 'pass' ? '장' : '석'}`}</a>)}</p>}
    </>
  );
}

// ---- 페스티벌 표 ----
export function TicketForm() {
  const s = useApp(), v = s.venue, p = s.pick, groups = dayGroups(v, v.tickets.find((x) => x.id === p.ticketId));
  return (
    <div className="ticket-form">
      <RadioList label="표" value={p.ticketId} onChange={(id) => set({ pick: { ...p, ticketId: id, start: 0 } })} width="100%">
        {v.tickets.map((x) => <RadioListItem key={x.id} value={x.id} label={x.name} endContent={<span className="ticket-price">{won(x.price)}<Est on={v.priceEstimated} /></span>} />)}
      </RadioList>
      <div className="field">
        <p className="strong">날짜</p>
        {groups.length > 1 ? (
          <SegmentedControl label="날짜" layout="fill" value={String(p.start)} onChange={(i) => set({ pick: { ...p, start: +i } })}>
            {groups.map((g, i) => <SegmentedControlItem key={i} value={String(i)} label={dayRange(g)} />)}
          </SegmentedControl>
        ) : <p>{dayRange(groups[0])}</p>}
      </div>
      {v.note && <p className="sub">{v.note}</p>}
    </div>
  );
}
// 매수는 '담기'와 한 줄 — 목록이 길어도 휴대폰에서 늘 보인다
export function TicketFoot() {
  const s = useApp(), v = s.venue, p = s.pick, t = v.tickets.find((x) => x.id === p.ticketId), left = v.maxTickets - passCount(v.id), qty = (d) => set({ pick: { ...p, qty: p.qty + d } });
  const text = left < 1 ? `한 번에 ${v.maxTickets}장까지예요` : `${won(t.price * p.qty)} 담기`;
  return (
    <div className="ticket-foot">
      <div className="qty" role="group" aria-label="매수">
        <IconButton label="한 장 빼기" icon={Lucide(Minus)} size="lg" isDisabled={p.qty <= 1} onClick={() => qty(-1)} />
        <output aria-live="polite">{p.qty}</output>
        <IconButton label="한 장 더하기" icon={Lucide(Plus)} size="lg" isDisabled={p.qty >= left} onClick={() => qty(1)} />
      </div>
      <Button variant="primary" size="lg" label={text} isDisabled={left < 1} onClick={addPass} />
    </div>
  );
}

// ---- 가상 결제 · 표 ----
export function PayBody() {
  const s = useApp(), items = cartHere();
  if (!items.length) return null;
  return (
    <>
      <EventHead it={items[0]} />
      <Lines items={items} />
      <div className="field">
        <p className="strong">결제 수단</p>
        <SegmentedControl label="결제 수단" layout="fill" value={String(s.payMethod)} isDisabled={s.checkout === 'paying'} onChange={(v) => set({ payMethod: +v })}>
          {['카드', '계좌 이체', '휴대폰'].map((p, i) => <SegmentedControlItem key={p} value={String(i)} label={p} />)}
        </SegmentedControl>
      </div>
      <Sum value={total(items)} />
    </>
  );
}

// 장식 바코드 — 예매 번호에서 막대 폭을 정한다
const Barcode = ({ id }) => (
  <div className="barcode" aria-hidden="true">
    {Array.from({ length: 46 }, (_, i) => { const c = id.charCodeAt(i % id.length) + i * 7; return <i key={i} style={{ width: 1 + (c % 3), marginRight: 1 + ((c >> 2) % 3) }} />; })}
  </div>
);
const stamp = (t) => new Date(t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
export const Ticket = ({ order, when }) => (
  <article className="ticket">
    <EventHead it={order.items[0]} />
    <Lines items={order.items} />
    <Sum value={order.total} />
    <div className="ticket-stub"><Barcode id={order.id} /><p><span>{order.id}</span>{when && <span>{`${stamp(order.createdAt)} 예매`}</span>}</p></div>
  </article>
);
// 같은 곳을 두 번 예매해도 구별되게 날짜와 매수를 쓴다
const orderText = ({ items }) => {
  const it = items[0], v = venueById[it.venueId], n = qtyOf(items);
  if (it.type === 'seat') return [longDate(gameOf(v, it.eventId)?.dateLabel ?? ''), `${n}석`].filter(Boolean).join(' · ');
  return [v?.days.filter((d) => items.some((x) => x.dayIds.includes(d.id))).map((d) => d.dateLabel).join(', '), `${n}장`].filter(Boolean).join(' · ');
};
export const OrderRows = ({ sel }) => (
  <ul role="list" className="venues">
    {state.orders.filter((o) => o !== sel).map((o) => <Item as="li" key={o.id} label={eventText(venueById[o.items[0].venueId], o.items[0].eventId)[0]} description={orderText(o)} endContent={<span className="sub">{won(o.total)}</span>} onClick={() => set({ orderSel: o.id })} />)}
  </ul>
);

// ---- 자리 비교 ----
export function Compare() {
  const s = useApp(), list = others(), i = Math.min(s.cmp, Math.max(0, list.length - 1)), b = list[i], step = (d) => set({ cmp: (i + d + list.length) % list.length });
  useLayoutEffect(() => { showPair(); return () => { stage?.still?.(null); showPair(false); }; }, []); // 닫으면 밀린 그림도 거둔다
  return (
    <section className="compare" aria-label="자리 비교">
      <Half r={hereSeat()} />
      {b ? (
        <Half r={b} nav={list.length > 1 && (
          <div className="seat-nav">
            <IconButton label="앞서 본 자리" variant="ghost" icon={Lucide(ChevronLeft)} onClick={() => step(-1)} />
            <IconButton label="다음 자리" variant="ghost" icon={Lucide(ChevronRight)} onClick={() => step(1)} />
          </div>
        )} />
      ) : (
        <div className="half none"><p className="strong">비교할 자리를 하나 더 골라 주세요</p><Button label="다른 자리 고르기" size="lg" onClick={() => { set({ cmp: null, cmpNext: true }); goVenue(); }} /></div>
      )}
    </section>
  );
}
function Half({ r, nav }) {
  const s = useApp(), sec = s.model.sectionById[r.sectionId], q = summary(r.sectionId), sold = seatStates(sec.id)[seatIndex(sec, r.row, r.seat)] === 1, pic = useRef(null);
  // 그 자리의 시야 한 장을 무대에 부탁한다 — 자리·낮밤·크기가 바뀌면 다시
  useEffect(() => {
    if (s.load) return; // 무대를 다시 짓는 중 — 다 되면 새 무대에서 다시 담는다
    let t = 0;
    const el = pic.current, draw = () => {
      clearTimeout(t);
      el.dataset.wait = '1'; // 앞 그림은 새 그림이 올 때까지 그대로 둔다. 표시는 0.3초 뒤에 나온다(app.css)
      const mine = t = setTimeout(async () => {
        const ok = await stage?.still?.({ sectionId: r.sectionId, row: r.row, seat: r.seat }, el).catch(console.warn);
        if (mine !== t) return;
        el.toggleAttribute('data-on', !!ok);
        delete el.dataset.wait;
        showPair();
      }, 60);
    };
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => { clearTimeout(t); t = 0; ro.disconnect(); };
  }, [r.sectionId, r.row, r.seat, s.lit, s.load]);
  return (
    <div className="half">
      <canvas ref={pic} data-wait="" role="img" aria-label={`${sec.label}구역 ${seatText(r.row, r.seat)}에서 본 시야`} />
      <Spinner className="half-wait" aria-hidden="true" />
      <div className="half-info">
        <div className="half-head"><h2 className="strong">{`${sec.label}구역 ${seatText(r.row, r.seat)}`}</h2>{nav}</div>
        <div className="half-row">
          <p className="half-facts"><b>{won(q.price)}</b><span>홈까지 <b>{`${homeDist(r)}m`}</b></span></p>
          <Button label={sold ? '판매된 좌석' : inCart(r) ? '이 좌석 빼기' : '이 좌석 담기'} size="lg" isDisabled={sold} onClick={() => toggleSeat(r)} />
        </div>
      </div>
    </div>
  );
}

// ---- 되묻는 창 ----
export function Layers() {
  const c = useApp().confirm, last = useRef(null), x = (last.current = c ?? last.current); // 닫히며 옅어지는 동안 글이 비지 않게 마지막 것을 붙든다
  return <AlertDialog isOpen={!!c} onOpenChange={(on) => !on && set({ confirm: null })} title={x?.title ?? ''} description={x?.text ?? ''} cancelLabel="그대로 두기" actionLabel={x?.ok ?? ''} actionVariant={x?.danger ? 'destructive' : 'primary'} onAction={() => c?.run()} />;
}
