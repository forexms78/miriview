// 화면 공통 — 글자 이스케이프, 돈·이름 표기, 영역 다시 그리기
import { BALLPARKS } from '../data/ballparks.js';
import { FESTIVALS } from '../data/festivals.js';

export const VENUES = [...BALLPARKS, ...FESTIVALS];
// 프로토타입 없는 객체 — 주소·저장값의 '__proto__'·'constructor' 같은 이름이 경기장으로 잡히지 않게
export const venueById = Object.assign(Object.create(null), Object.fromEntries(VENUES.map((v) => [v.id, v])));

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
// 숫자가 아니면 0 — 저장값이 그대로 화면 글로 들어가지 않게
const fin = (n) => (Number.isFinite(n) ? n : 0);
export const won = (n) => `${fin(n).toLocaleString('ko-KR')}원`;
export const num = (n) => fin(n).toLocaleString('ko-KR');

export const gameOf = (venue, eventId) => venue?.games?.find((g) => g.id === eventId) ?? null;
export const dayRange = (days) => (days.length > 1 ? `${days[0].dateLabel}–${days.at(-1).dateLabel}` : days[0]?.dateLabel ?? '');
export const seatText = (row, seat) => `${row + 1}열 ${seat + 1}번`;

// lucide 모양 아이콘(인라인 SVG, 글자 색을 따른다)
const ICONS = {
  list: '<path d="M3 12h.01M3 18h.01M3 6h.01M8 12h13M8 18h13M8 6h13"/>',
  ticket: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2M13 17v2M13 11v2"/>',
  calendar: '<path d="M8 2v4M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  expand: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  shrink: '<path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  drag: '<path d="M18 8l4 4-4 4"/><path d="M6 8l-4 4 4 4"/><path d="M2 12h20"/>',
  reset: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
};
export const icon = (name) =>
  `<svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

// '4.4(토)' → '4월 4일 토요일'
export const longDate = (label) => label.replace(/^(\d+)\.(\d+)\((.)\)$/, '$1월 $2일 $3요일');

// 장바구니·결제·예매 표의 한 줄 — 왼쪽 큰 구역 번호, 가운데 열·번과 등급, 오른쪽 값(end 는 값 아래에 붙일 것)
// 장소·경기 머리 아래에 놓이므로 날짜는 되풀이하지 않는다(여러 날 중 고른 날의 표만 날짜를 쓴다 — 요일이 정해진 표는 이름이 그 날이다)
export function itemLine(it, end = '') {
  const v = venueById[it.venueId];
  let big = '', title, sub;
  if (it.type === 'pass') {
    const t = v?.tickets.find((x) => x.id === it.ticketId);
    title = `${t?.name ?? ''} ${it.qty}장`;
    sub = t?.dayCount === v?.days.length || t?.dayIds ? '' : dayRange(v?.days.filter((d) => it.dayIds.includes(d.id)) ?? []);
  } else {
    big = esc(it.sectionId);
    title = seatText(it.row, it.seat);
    sub = v?.zones.find((z) => z.id === it.zoneId)?.name ?? '';
  }
  const price = it.type === 'pass' ? it.unitPrice * it.qty : it.price;
  return `<li class="line"><span class="line-num num">${big}</span><span class="line-text"><span class="line-title">${esc(title)}</span>${
    sub ? `<span class="line-sub">${esc(sub)}</span>` : ''
  }</span><span class="line-end"><span class="line-price num">${won(price)}</span>${end}</span></li>`;
}

// 잠실 둘레는 OpenStreetMap 좌표로 지었다(three/jamsil-around.js) — 그 모습이 다 보이는 홈 미리보기와 전체 보기에 출처를 늘 보인다
export const mapSource = (venueId) =>
  venueId === 'jamsil' ? '<a class="demo map-src" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" data-key="map-src">지도 자료 OpenStreetMap</a>' : '';

// 영역 내용을 바꾼다. 같은 글이면 건드리지 않고, 포커스(data-key)와 스크롤(data-scroll)을 지킨다
export function patch(el, html) {
  if (el._html === html) return;
  const active = document.activeElement;
  const key = el.contains(active) && active !== el ? active.dataset.key : undefined;
  const hadFocus = el.contains(active) && active !== el;
  const scrolls = {};
  for (const s of el.querySelectorAll('[data-scroll]')) scrolls[s.dataset.scroll] = s.scrollTop;
  el.innerHTML = html;
  el._html = html;
  for (const s of el.querySelectorAll('[data-scroll]')) if (scrolls[s.dataset.scroll] != null) s.scrollTop = scrolls[s.dataset.scroll];
  if (!hadFocus) return;
  let next = (key && el.querySelector(`[data-key="${CSS.escape(key)}"]`)) || el.querySelector('[data-autofocus]');
  // 그 단추가 막혔으면(매수 끝·줄 끝 좌석·한도) 옆의 쓸 수 있는 단추, 없으면 패널 제목으로
  if (next?.disabled) next = next.parentElement.querySelector('[data-key]:not(:disabled)') ?? el.querySelector('#panel-title');
  next?.focus({ preventScroll: true });
  next?.scrollIntoView?.({ block: 'nearest' });
}

let toastTimer = 0;
export function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.dataset.on = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.dataset.on = '';
    el.textContent = '';
  }, 2600);
}
