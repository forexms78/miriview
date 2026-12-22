// 홈 — 화면 가득 고른 곳의 3D 미리보기, 그 위에 왼쪽 목록 · 왼쪽 아래 이름과 숫자 · 오른쪽 아래 '예매 시작'
// 글 순서는 이름 → '예매 시작' → 목록(키보드로 목록을 다 지나지 않고 시작에 닿게). 자리는 CSS 가 잡는다
import { BALLPARKS } from '../data/ballparks.js';
import { FESTIVALS } from '../data/festivals.js';
import { esc, num, won, dayRange, venueById, icon, mapSource } from './common.js';

// 이름 오른쪽 — 페스티벌은 갈래(록·재즈·EDM)를 늘 보이고, 지역·날짜(when)는 위에서 아래로 읽는 홈에서만 보인다
function item(v, sel, sub) {
  const when = `<span class="when">${v.genre ? ' · ' : ''}${esc(sub)}</span>`;
  return `<li><button type="button" class="venue-item" data-act="preview" data-id="${v.id}" data-key="v-${v.id}"${
    v.id === sel ? ' aria-current="true"' : ''
  }><span class="venue-name">${esc(v.name)}</span><span class="venue-sub">${v.genre ? `<span class="genre">${esc(v.genre)}</span>` : ''}${when}</span></button></li>`;
}

// 이름 아래 한 줄 — 숫자는 폭 좁은 글꼴로. 가운뎃점은 앞 항목 상자 안에 넣어 줄이 바뀌면 줄 끝에 남는다
function facts(v) {
  const n = (x) => `<span class="num">${x}</span>`;
  if (v.kind === 'festival') {
    const from = Math.min(...v.tickets.map((t) => t.price));
    return [esc(dayRange(v.days)), esc(v.venueName), `${n(won(from))}부터${v.priceEstimated ? ' <span class="est">예상</span>' : ''}`];
  }
  return [esc(v.city), `${n(num(v.capacity))}석`, `${n(v.opened)}년 개장`, ...v.clubs.map(esc)];
}

export function homeView(state) {
  const v = venueById[state.previewId];
  return `
  <header class="home-top"><div class="top-left"><a class="brand" href="#/">미리뷰</a><i class="rule" aria-hidden="true"></i><span class="top-name">예매</span><span class="demo">데모</span></div>
    <a class="act" href="#/orders" data-key="orders">${icon('ticket')}<span class="t">내 예매</span></a></header>
  <section class="home-pick" aria-label="${esc(v.name)}">
    <h1 class="pick-name">${esc(v.name)}</h1>
    <p class="pick-facts">${facts(v).map((f, i, a) => `<span class="fact">${f}${i < a.length - 1 ? '<span class="dotsep" aria-hidden="true">&nbsp;·</span>' : ''}</span>`).join(' ')}</p>
    ${v.note ? `<p class="pick-note">${esc(v.note)}</p>` : ''}
  </section>
  <div class="home-go"><button type="button" class="btn primary split" data-act="start" data-key="start"><span class="split-l">예매 시작</span></button></div>
  <nav class="home-list" aria-label="경기장 목록">
    <div class="home-scroll" data-scroll="home">
      <h2 class="group">야구장</h2>
      <ul>${BALLPARKS.map((b) => item(b, state.previewId, b.city)).join('')}</ul>
      <h2 class="group">페스티벌</h2>
      <ul>${FESTIVALS.map((f) => item(f, state.previewId, dayRange(f.days))).join('')}</ul>
    </div>
  </nav>${mapSource(state.previewId)}`;
}
