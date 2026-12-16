// 가상 결제 대화상자(주문 확인 → 결제 수단 → 가상 결제 → 완료)와 표 모양 카드
import { esc, won, itemLine, venueById, icon } from './common.js';
import { total, itemsAt } from '../store.js';
import { eventHead, split } from './hud.js';

const PAY = ['카드', '계좌 이체', '휴대폰'];

// 같은 장소·경기끼리 묶는다
function byVenue(items) {
  const groups = new Map();
  for (const it of items) {
    const k = `${it.venueId}|${it.eventId ?? ''}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  return [...groups.values()];
}

const head = (it) => `<div class="g-head">${eventHead(venueById[it.venueId], it.eventId)}</div>`;
const lines = (items) => `<ul class="lines">${items.map((it) => itemLine(it)).join('')}</ul>`;
// 제목이 대화상자의 이름이다(index.html 의 aria-labelledby). 결제하는 중에는 닫기를 막는다
const sheetHead = (title, busy = false) =>
  `<div class="sheet-head"><h2 id="dialog-title" autofocus data-autofocus tabindex="-1">${title}</h2><button type="button" class="act icon-only" data-act="close-dialog" aria-label="닫기"${
    busy ? ' disabled' : ''
  }>${icon('x')}</button></div>`;

export function checkoutView(s) {
  if (s.checkout?.order) return doneView(s.checkout);
  const paying = s.checkout === 'paying';
  const items = itemsAt(s.cart, s.venue?.id);
  const sum = total(items);
  // 좌석이 많으면 담은 줄만 스크롤하고 결제 수단·합계·단추는 늘 보이게 아래에 둔다
  return `<form method="dialog" class="sheet">
    ${sheetHead('가상 결제', paying)}
    <div class="sheet-body">
      ${byVenue(items).map((g) => `<section class="group-block">${head(g[0])}${lines(g)}</section>`).join('')}
    </div>
    <div class="sheet-foot">
      <fieldset><legend>결제 수단</legend><div class="seg">${PAY.map(
        (p, i) => `<label class="seg-opt"><input type="radio" name="pay" value="${i}" data-act="pay-method" data-key="pay-${i}"${i === (s.payMethod ?? 0) ? ' checked' : ''}${paying ? ' disabled' : ''}><span>${p}</span></label>`,
      ).join('')}</div></fieldset>
      <p class="sum"><span>합계</span><span class="num">${won(sum)}</span></p>
      ${
        paying
          ? `<button type="button" class="btn primary split wide" disabled aria-busy="true"><span class="split-l">결제하는 중</span></button>`
          : split('가상 결제', `<span class="num">${won(sum)}</span>`, 'data-act="pay" data-key="pay"', true)
      }
    </div>
  </form>`;
}

// 장식 바코드 — 예매 번호에서 막대 폭을 정한다
function barcode(id) {
  let bars = '';
  for (let i = 0; i < 46; i++) {
    const c = id.charCodeAt(i % id.length) + i * 7;
    bars += `<i style="--w:${1 + (c % 3)}px;--g:${1 + ((c >> 2) % 3)}px"></i>`;
  }
  return `<div class="barcode" aria-hidden="true">${bars}</div>`;
}

export function ticketCard(order) {
  return byVenue(order.items)
    .map(
      (g) => `<article class="ticket">
      <div class="ticket-main">${head(g[0])}${lines(g)}</div>
      <div class="ticket-stub"><p class="stub-label">예매 번호</p><p class="stub-id num">${esc(order.id)}</p>${barcode(order.id)}</div>
    </article>`,
    )
    .join('');
}

// saved 가 거짓이면 저장 실패를 대화상자 안에 알린다(밖의 안내는 대화상자 뒤에 가려진다)
function doneView({ order, saved }) {
  return `<div class="sheet">
    ${sheetHead('가상 예매 완료')}
    <div class="sheet-body">${ticketCard(order)}<p class="sum"><span>합계</span><span class="num">${won(order.total)}</span></p>${
      saved ? '' : '<p class="save-fail" role="alert">이 기기에 저장하지 못해 새로 고치면 사라져요</p>'
    }</div>
    <div class="sheet-foot">
      ${split('내 예매 보기', '', 'data-act="to-orders"', true)}
    </div>
  </div>`;
}

export function confirmView(text, cancelLabel, okLabel) {
  return `<form method="dialog" class="sheet confirm">
    <div class="sheet-body"><p class="confirm-text" id="confirm-text" autofocus data-autofocus tabindex="-1">${esc(text)}</p></div>
    <div class="sheet-foot pair"><button value="no" class="btn outline">${esc(cancelLabel)}</button><button value="ok" class="btn primary">${esc(okLabel)}</button></div>
  </form>`;
}
