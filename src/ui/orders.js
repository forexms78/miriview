// 내 예매 #/orders — 왼쪽 예매 목록, 오른쪽 고른 예매의 표와 취소
import { esc, won, venueById, gameOf, dayRange, icon } from './common.js';
import { ticketCard } from './checkout.js';

// 목록 줄의 날짜 — 같은 곳을 두 번 예매해도 줄이 구별된다
const dayOf = (it) => {
  const v = venueById[it.venueId];
  return it.type === 'pass' ? dayRange(v?.days.filter((d) => it.dayIds.includes(d.id)) ?? []) : gameOf(v, it.eventId)?.dateLabel ?? '';
};
const when = (t) => new Date(t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function ordersView(s) {
  const head = `<header class="orders-head"><div class="top-left"><a class="brand" href="#/">미리뷰</a><i class="rule" aria-hidden="true"></i><h1 class="top-name">내 예매</h1><span class="demo">데모</span></div>
  <a class="act" href="#/" data-key="home-top">${icon('left')}<span class="t">경기장 고르기</span></a></header>`;
  if (!s.orders.length) {
    return `${head}<div class="orders-empty"><p class="empty" tabindex="-1" data-autofocus>예매한 표가 없어요</p>
    <a class="btn primary" href="#/" data-key="home">경기장 고르기</a></div>`;
  }
  const sel = s.orders.find((o) => o.id === s.orderSel) ?? s.orders[0];
  return `${head}<div class="orders-split">
    <ul class="order-list">${s.orders
      .map(
        (o) => `<li><button type="button" class="order-row" data-act="pick-order" data-id="${esc(o.id)}" data-key="o-${esc(o.id)}"${
          o.id === sel.id ? ' aria-current="true"' : ''
        }><span class="order-venue">${esc([...new Set(o.items.map((it) => venueById[it.venueId]?.name))].join(', '))}</span>
        <span class="order-meta">${esc(dayOf(o.items[0]))} · ${o.items.reduce((n, it) => n + (it.qty ?? 1), 0)}장 ${won(o.total)}</span></button></li>`,
      )
      .join('')}</ul>
    <section class="order-detail" aria-label="예매 ${esc(sel.id)}">
      ${ticketCard(sel)}
      <p class="order-time">${esc(when(sel.createdAt))} 예매</p>
      <div class="order-actions"><button type="button" class="btn outline" data-act="cancel-order" data-id="${esc(sel.id)}" data-key="cancel">예매 취소</button></div>
    </section>
  </div>`;
}
