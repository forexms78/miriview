// 경기장 화면 위 얇은 HUD — 위(이름·경기), 왼쪽 아래(가리킨 구역·좌석), 오른쪽 아래(단추), 떠 있는 라벨, 오른쪽 패널
// 상자·테두리 대신 굵기 대비로 위계를 만든다: 큰 숫자·굵은 한 줄·옅은 한 줄
import { getSeatStates, getSectionSummary, seatIndex, priceOf } from '../inventory.js';
import { esc, num, won, dayRange, gameOf, seatText, itemLine, longDate, icon, venueById, mapSource } from './common.js';
import { total, itemsAt, passCount } from '../store.js';

const isFest = (s) => s.model?.kind === 'festival';
const priceText = (price, zone) => (price == null ? '' : `${won(price)}${zone?.estimated ? ' <span class="est">예상</span>' : ''}`);
const summary = (s, id) => getSectionSummary(s.model, s.eventId, id, s.orders, s.cart);
const qtyOf = (items) => items.reduce((n, it) => n + (it.type === 'pass' ? it.qty : 1), 0);
// 지금 보는 곳에 담은 매수만 센다(다른 곳 것은 내 좌석 패널 아래 한 줄로 알린다)
export const cartCount = (s) => qtyOf(itemsAt(s.cart, s.venue?.id));

// 위치·층 글 '3루 내야 1층'. 층 이름이 위치 이름과 겹치거나(사직 '내야필드'), 외야이거나,
// 등급 이름에 층이 이미 들어 있으면(고척 '4층 지정석', 대구 'SKY 하단 지정석') 층을 뺀다
export function placeText(sec, zoneName = '') {
  const t = sec.tierLabel ?? '';
  const noTier = !t || t.endsWith('외야') || t.includes('내야') || zoneName.includes('층') || zoneName.includes(t);
  return noTier ? sec.area : `${sec.area} ${t}`;
}

// '3루 내야 1층 · 블루석'. 등급 이름이 위치를 이미 품으면(대구 '3루 내야지정석') 등급 이름만 쓴다
function whereText(sec, zoneName = '') {
  if (zoneName.replace(/\s/g, '').includes(sec.area.replace(/\s/g, ''))) return zoneName;
  return [placeText(sec, zoneName), zoneName].filter(Boolean).join(' · ');
}

// 이 구역을 목록·라벨에 보일지 — 페스티벌의 푸드·굿즈·입구는 뺀다
export const listed = (sec) => sec.kind === 'seats' || sec.viewable;

// 라벨이 가리킬 것 — 전체 보기는 올린 구역, 없으면 마지막으로 연 구역
export function labelTarget(s) {
  if (s.phase === 'overview') return s.hover ?? (s.lastOpened ? { sectionId: s.lastOpened } : null);
  return s.hover?.row != null ? s.hover : null;
}

// ---- 위 ----

function gameLines(g) {
  return `<span class="match"><span class="team"><i class="bar home"></i>${esc(g.home)}</span><span class="vs">v</span><span class="team"><i class="bar away"></i>${esc(
    g.away,
  )}</span></span><span class="when">${esc(longDate(g.dateLabel))} · <span class="num">${esc(g.time)}</span></span>`;
}

export function topView(s) {
  const v = s.venue;
  let right;
  if (isFest(s)) {
    right = `<p class="top-info"><span class="match">${esc(dayRange(v.days))}</span><span class="when">${esc(v.venueName)}</span></p>`;
  } else {
    const g = gameOf(v, s.eventId) ?? v.games[0];
    const menu = s.gameMenu
      ? `<ul class="game-menu" id="game-menu" role="menu" aria-label="경기 바꾸기">${[...v.games]
          .sort((a, b) => a.dateLabel.localeCompare(b.dateLabel, 'ko', { numeric: true })) // 보이는 순서만 — 처음 여는 경기는 자료의 첫 경기다
          .map(
            (x) => `<li role="none"><button type="button" role="menuitemradio" class="game-opt" aria-checked="${x.id === g.id}" data-act="pick-game" data-id="${
              x.id
            }" data-key="g-${x.id}">${gameLines(x)}${x.id === g.id ? icon('check') : ''}</button></li>`,
          )
          .join('')}</ul>`
      : '';
    right = `<div class="game"><button type="button" class="game-btn" data-act="game-menu" data-key="game" aria-haspopup="menu" aria-expanded="${!!s.gameMenu}"${
      s.gameMenu ? ' aria-controls="game-menu"' : ''
    } aria-label="경기 ${esc(`${g.home} 대 ${g.away}, ${longDate(g.dateLabel)} ${g.time}`)} — 바꾸기">${gameLines(g)}${icon('down')}</button>${menu}</div>`;
  }
  return `
  <div class="top-left"><a class="brand" href="#/">미리뷰</a><i class="rule" aria-hidden="true"></i><h1 class="top-name">${esc(v.name)}</h1><span class="demo">데모</span></div>
  <div class="top-right">${right}</div>`;
}

// ---- 왼쪽 아래 ----

function sectionLines(s, sec) {
  const sum = summary(s, sec.id);
  if (sec.kind === 'area') {
    return { big: `<span class="big-name">${esc(sec.label)}</span>`, line1: esc(sum.zone?.name ?? ''), line2: `수용 ${num(sec.seatCount)}명` };
  }
  return {
    big: `<span class="big-num">${esc(sec.label)}</span>`,
    line1: esc(whereText(sec, sum.zone?.name)),
    line2: sum.left ? `남은 ${num(sum.left)}석 · ${priceText(sum.price, sum.zone)}` : `매진 · ${priceText(sum.price, sum.zone)}`,
  };
}

const block = (big, l1, l2) => `<div class="info-block">${big}<div class="info-text"><p class="l1">${l1}</p><p class="l2">${l2}</p></div></div>`;

// 층마다 가장 싼 값 — '1층 16,000원부터 · 2층 12,000원부터 · 외야 9,000원부터'
function tierFrom(s) {
  if (isFest(s)) return s.venue.tickets.map((t) => `${esc(t.name)} ${won(t.price)}`).join(' · ');
  const low = new Map();
  for (const sec of s.model.sections) {
    if (sec.kind !== 'seats') continue;
    const p = priceOf(s.model, sec.zoneId, s.eventId);
    const t = sec.tierLabel || sec.area;
    if (p != null && !(low.get(t) <= p)) low.set(t, p);
  }
  return [...low].map(([t, p]) => `${esc(t)} ${won(p)}부터`).join(' · ');
}

// 눕힌 휴대폰의 구역 보기: 화면이 낮아 왼쪽 아래 이름이 고른 좌석 높이까지 올라온다 — 이때만 글자 자리를 3D 에 알려 구역을 옆으로 비키게 한다(패널이 열리면 이름은 숨는다)
export const nameInWay = (s, height, narrow) => s.phase === 'section' && height <= 520 && !narrow && !s.panel && s.model?.sectionById[s.route.sectionId]?.kind === 'seats';

export function infoView(s, fullscreen) {
  const fs = document.fullscreenEnabled
    ? `<button type="button" class="btn outline fs" data-act="fullscreen" data-key="fs">${icon(fullscreen ? 'shrink' : 'expand')}<span class="t">${fullscreen ? '전체 화면 끄기' : '전체 화면'}</span></button>`
    : '';
  const sec = s.model.sectionById[s.route.sectionId];
  let main;
  if (s.phase === 'overview') {
    const id = s.hover?.sectionId ?? s.lastOpened;
    const h = id && s.model.sectionById[id];
    if (h) {
      const l = sectionLines(s, h);
      main = block(l.big, l.line1, l.line2);
    } else {
      main = `<div class="info-empty"><p class="pick-hint">구역을 고르세요</p><p class="l2">${tierFrom(s)}</p></div>`;
    }
  } else if (s.phase === 'section') {
    const l = sectionLines(s, sec);
    main = `<div class="info-row"><button type="button" class="back" data-act="up" data-key="up">${icon('left')}전체 구역</button>${block(l.big, l.line1, l.line2)}</div>`;
  } else {
    // 좌석 시야 — '구역 보기' 바로 옆 큰 숫자가 구역 번호라 되풀이하지 않는다
    const zone = s.model.zones.find((z) => z.id === sec.zoneId);
    main = `<div class="info-row"><button type="button" class="back" data-act="up" data-key="up">${icon('left')}<span class="t">구역 보기</span></button>${block(
      `<span class="big-num">${esc(sec.label)}</span>`,
      `<span class="l0">${seatText(s.route.row, s.route.seat)}</span>`,
      esc(whereText(sec, zone?.name)),
    )}</div>
    <div class="seat-nav">
      <button type="button" class="act icon-only" data-act="neighbor" data-d="-1" data-key="prev" aria-label="왼쪽 좌석"${s.route.seat === 0 ? ' disabled' : ''}>${icon('left')}</button>
      <button type="button" class="act icon-only" data-act="neighbor" data-d="1" data-key="next" aria-label="오른쪽 좌석"${
        s.route.seat === sec.rows[s.route.row] - 1 ? ' disabled' : ''
      }>${icon('right')}</button>
      <button type="button" class="act" data-act="reset-look" data-key="reset">${icon('reset')}<span class="t">시야 원위치</span></button>
    </div>`;
  }
  return `${main}${fs}${s.phase === 'overview' ? mapSource(s.venue.id) : ''}`;
}

// ---- 오른쪽 아래 ----

// 주 단추 — 호박색 직사각형, 가는 세로줄로 둘로 나뉜다('이 좌석 담기 | 26,000원')
export const split = (label, value, attrs, wide = false) =>
  `<button type="button" class="btn primary split${wide ? ' wide' : ''}" ${attrs}><span class="split-l">${label}</span>${value ? `<i class="split-rule" aria-hidden="true"></i><span class="split-r">${value}</span>` : ''}</button>`;

export function actionsView(s) {
  const n = cartCount(s);
  const fest = isFest(s);
  const sec = s.model.sectionById[s.route.sectionId];
  let primary = '', status = '';
  if (s.phase === 'seat') {
    const st = getSeatStates(s.model, s.eventId, sec.id, s.orders, s.cart)[seatIndex(sec, s.route.row, s.route.seat)];
    const p = summary(s, sec.id);
    primary =
      st === 2
        ? split('이 좌석 빼기', '', 'data-act="toggle-seat" data-key="toggle"')
        : st === 1
          ? split('판매된 좌석', '', 'disabled data-key="toggle"')
          : split('이 좌석 담기', `<span class="num">${priceText(p.price, p.zone)}</span>`, 'data-act="toggle-seat" data-key="toggle"');
  } else if (s.phase === 'section' && sec?.kind === 'seats') {
    status = `<p class="status"><i class="dot" aria-hidden="true"></i>빈 좌석을 고르세요</p>`;
    const ls = s.lastSeat?.sectionId === sec.id ? s.lastSeat : null;
    if (ls) primary = split('시야 보기', `<span class="num">${seatText(ls.row, ls.seat)}</span>`, 'data-act="see-seat" data-key="see"');
  } else if (s.phase === 'overview' && s.lastOpened) {
    // 좌석 없는 구역(페스티벌 스탠딩)은 시야만 본다
    const label = s.model.sectionById[s.lastOpened]?.kind === 'seats' ? '좌석 보기' : '시야 보기';
    primary = split(label, '', `data-act="open-section" data-id="${esc(s.lastOpened)}" data-key="see"`);
  }
  const panelBtn = (name, ic, text, extra = '') =>
    `<button type="button" class="act" data-act="panel" data-panel="${name}" data-key="p-${name}" aria-expanded="${s.panel === name}">${icon(ic)}<span class="t">${text}</span>${extra}</button>`;
  return `${status}
  ${panelBtn('sections', 'list', '구역 목록')}
  ${fest ? panelBtn('tickets', 'calendar', '표 고르기') : ''}
  ${panelBtn('cart', 'ticket', fest ? '내 표' : '내 좌석', `<span class="count num${n ? '' : ' zero'}">${n}</span>`)}
  ${primary}`;
}

// 떠 있는 라벨 글. 위치는 app 이 stage.project 로 매 프레임 옮긴다
export function labelView(s) {
  const h = labelTarget(s);
  const sec = h && s.model?.sectionById[h.sectionId];
  if (!sec) return '';
  if (h.row != null) {
    const st = getSeatStates(s.model, s.eventId, sec.id, s.orders, s.cart)[seatIndex(sec, h.row, h.seat)];
    const sum = summary(s, sec.id);
    return `<span class="lab-sub">${seatText(h.row, h.seat)}</span>${
      st === 0 ? `<b class="lab-price num">${won(sum.price)}</b>` : `<b class="lab-state">${st === 1 ? '판매됨' : '내 좌석'}</b>`
    }`;
  }
  if (!listed(sec)) return '';
  const l = sectionLines(s, sec);
  return `${sec.kind === 'seats' ? `<b class="lab-num num">${esc(sec.label)}</b>` : `<b class="lab-name">${esc(sec.label)}</b>`}<span class="lab-where">${
    l.line1
  }</span><span class="lab-sub">${l.line2}</span>`;
}

// ---- 패널 ----

// focusTitle: 내용이 바뀌어 포커스를 잃으면 제목으로(목록·격자는 줄·칸이 대신 받는다)
function panelHead(title, back = '', focusTitle = false) {
  return `<div class="panel-head">${back}<h2 id="panel-title" tabindex="-1" data-key="panel-title"${focusTitle ? ' data-autofocus' : ''}>${title}</h2>
  <button type="button" class="act icon-only close" data-act="close-panel" data-key="close" aria-label="닫기">${icon('x')}</button></div>`;
}

function sectionList(s) {
  const groups = s.model.zones
    .map((z) => ({ z, secs: s.model.sections.filter((x) => x.zoneId === z.id && listed(x)) }))
    .filter((g) => g.secs.length);
  if (!isFest(s)) for (const g of groups) g.secs.sort((a, b) => a.label.localeCompare(b.label, 'ko', { numeric: true })); // 모델은 3루→1루 순이라 번호 순으로
  return `${panelHead('구역 목록')}
  <div class="panel-body" data-scroll="sections">${groups
    .map(({ z, secs }) => {
      const sums = secs.map((x) => summary(s, x.id));
      const left = sums.reduce((n, x) => n + (x.left ?? 0), 0);
      const meta = isFest(s) ? `${secs.length}곳` : `남은 ${num(left)}석`;
      return `<section class="zone" data-zone="${z.id}">
        <h3 class="zone-head"><span class="zone-name">${esc(z.name)}</span><span class="zone-price num">${priceText(sums[0].price, z)}</span><span class="zone-left">${meta}</span></h3>
        <ul>${secs
          .map((x, i) => {
            const sub = x.kind === 'seats' ? esc(placeText(x, z.name)) : `수용 ${num(x.seatCount)}명`;
            const right = x.kind === 'seats' ? (sums[i].left ? `${num(sums[i].left)}석` : '매진') : '';
            return `<li><button type="button" class="sec-row" data-act="open-section" data-id="${esc(x.id)}" data-hover-section="${esc(x.id)}" data-key="s-${esc(x.id)}"${
              x.id === s.lastOpened ? ' data-autofocus' : ''
            }><span class="sec-id ${x.kind === 'seats' ? 'num' : ''}">${esc(x.label)}</span><span class="sec-sub">${sub}</span><span class="sec-left">${right}</span></button></li>`;
          })
          .join('')}</ul></section>`;
    })
    .join('')}</div>`;
}

function seatGrid(s) {
  const sec = s.model.sectionById[s.route.sectionId];
  const back = `<button type="button" class="back" data-act="up-to-overview" data-key="grid-back">${icon('left')}전체 구역</button>`;
  const st = getSeatStates(s.model, s.eventId, sec.id, s.orders, s.cart);
  const cur = s.gridCursor?.sectionId === sec.id ? s.gridCursor : null;
  const sel = s.phase === 'seat' ? s.route : null;
  let i = 0;
  const rows = sec.rows
    .map((n, r) => {
      let cells = '';
      for (let k = 0; k < n; k++, i++) {
        const v = st[i];
        const tab = cur ? cur.row === r && cur.seat === k : i === 0;
        const on = sel && sel.row === r && sel.seat === k;
        cells += `<button type="button" class="cell s${v}${on ? ' on' : ''}" data-act="grid-seat" data-r="${r}" data-s="${k}" data-key="c-${r}-${k}" tabindex="${tab ? 0 : -1}"${tab ? ' data-autofocus' : ''} aria-label="${seatText(r, k)}, ${['빈 좌석', '판매됨', '내 좌석'][v]}"${v === 1 ? ' aria-disabled="true"' : ''}${on ? ' aria-current="true"' : ''}></button>`;
      }
      return `<div class="grid-row"><span class="row-no num" aria-hidden="true">${r + 1}</span><div class="cells">${cells}</div></div>`;
    })
    .join('');
  return `${panelHead(`<span class="num">${esc(sec.label)}</span>구역 좌석`, back)}
  <div class="panel-body grid-body" data-scroll="grid">
    <p class="field-side" aria-hidden="true">그라운드 쪽</p>
    <div class="seat-grid" role="group" aria-label="${esc(sec.label)}구역 좌석, 위가 앞 열" style="--n:${Math.max(...sec.rows)}">${rows}</div>
  </div>
  <div class="grid-foot"><ul class="legend"><li><i class="sw s0"></i>빈 좌석</li><li><i class="sw s1"></i>판매됨</li><li><i class="sw s2"></i>내 좌석</li></ul>
  <p class="grid-status num" id="grid-status" aria-hidden="true"></p></div>`;
}

// 다른 곳에 담아 둔 것 — 곳마다 그곳으로 가는 링크
function elsewhere(s) {
  const counts = new Map();
  for (const it of s.cart) if (it.venueId !== s.venue.id) counts.set(it.venueId, (counts.get(it.venueId) ?? 0) + (it.type === 'pass' ? it.qty : 1));
  if (!counts.size) return '';
  const links = [...counts]
    .map(([id, n]) => {
      const v = venueById[id];
      return `<a href="#/v/${esc(id)}" data-key="ew-${esc(id)}">${esc(v?.name)} ${n}${v?.kind === 'festival' ? '장' : '석'}</a>`;
    })
    .join(', ');
  return `<p class="elsewhere">다른 곳에 담아 둔 것 ${links}</p>`;
}

// 경기·행사 머리 — 굵은 한 줄 + 옅은 한 줄
export function eventHead(v, eventId) {
  if (v?.kind === 'festival') return `<p class="g-title">${esc(v.name)}</p><p class="g-when">${esc(dayRange(v.days))} · ${esc(v.venueName)}</p>`;
  const g = gameOf(v, eventId);
  return `<p class="g-title">${esc(g ? `${g.home} v ${g.away}` : v?.name)}</p><p class="g-when">${esc(g ? `${longDate(g.dateLabel)} · ${g.time} · ${v.name}` : '')}</p>`;
}

function cartPanel(s) {
  const fest = isFest(s);
  const title = fest ? '내 표' : '내 좌석';
  const items = s.cart.map((it, i) => [it, i]).filter(([it]) => it.venueId === s.venue.id);
  const other = elsewhere(s);
  if (!items.length) {
    return `${panelHead(title, '', true)}<div class="panel-body"><p class="empty">${fest ? '담은 표가 없어요' : '담은 좌석이 없어요'}</p></div>${
      other ? `<div class="panel-foot">${other}</div>` : ''
    }`;
  }
  // 야구장은 한 경기 것만 담기므로 경기를 맨 위에 한 번만 쓴다
  return `${panelHead(title, '', true)}
  <div class="panel-body" data-scroll="cart"><div class="g-head">${eventHead(s.venue, s.eventId)}</div><ul class="lines">${items
    .map(([it, i]) =>
      itemLine(
        it,
        `<button type="button" class="text-btn" data-act="remove" data-i="${i}" data-key="rm-${i}" aria-label="${esc(
          it.type === 'pass' ? '이 표' : `${it.sectionId}구역 ${seatText(it.row, it.seat)}`,
        )} 빼기">빼기</button>`,
      ),
    )
    .join('')}</ul>
  <p class="sum"><span>합계</span><span class="num">${won(total(items.map(([it]) => it)))}</span></p></div>
  <div class="panel-foot">${split('예매하기', '', 'data-act="checkout" data-key="checkout"', true)}${
    fest
      ? `<button type="button" class="btn outline wide" data-act="panel" data-panel="tickets">표 더 고르기</button>`
      : `<button type="button" class="btn outline wide" data-act="close-panel">좌석 더 고르기</button>`
  }<p class="limit">한 ${fest ? '번에' : '경기에'} ${s.venue.maxTickets}장까지</p>${other}</div>`;
}

// 페스티벌 표 고르기 — 표 종류 · 날짜(이어진 날 묶음, 요일이 정해진 표는 그 날 하나) · 매수
export function dayGroups(venue, ticket) {
  if (ticket.dayIds) return [venue.days.filter((d) => ticket.dayIds.includes(d.id))];
  const out = [];
  for (let i = 0; i + ticket.dayCount <= venue.days.length; i++) out.push(venue.days.slice(i, i + ticket.dayCount));
  return out;
}

function ticketsPanel(s) {
  const v = s.venue;
  const p = s.pick;
  const t = v.tickets.find((x) => x.id === p.ticketId) ?? v.tickets[0];
  const groups = dayGroups(v, t);
  const held = passCount(v.id);
  const left = Math.max(0, v.maxTickets - held);
  const est = v.priceEstimated ? ' <span class="est">예상</span>' : '';
  const days =
    groups.length === 1
      ? `<p class="all-days">${esc(dayRange(groups[0]))}</p>`
      : `<div class="choices">${groups
          .map(
            (g, i) => `<label class="choice"><input type="radio" name="days" value="${i}" data-act="pick-days" data-key="d-${i}"${
              i === p.start ? ' checked' : ''
            }><span>${esc(dayRange(g))}</span></label>`,
          )
          .join('')}</div>`;
  return `${panelHead('표 고르기')}
  <div class="panel-body" data-scroll="tickets">
    ${v.note ? `<p class="ticket-note">${esc(v.note)}</p>` : ''}
    <fieldset><legend>표</legend><div class="choices">${v.tickets
      .map(
        (x) => `<label class="choice"><input type="radio" name="ticket" value="${x.id}" data-act="pick-ticket" data-key="t-${x.id}"${
          x.id === t.id ? ' checked' : ''
        }><span>${esc(x.name)}</span><span class="num">${won(x.price)}${est}</span></label>`,
      )
      .join('')}</div></fieldset>
    <fieldset><legend>날짜</legend>${days}</fieldset>
    <fieldset><legend>매수</legend><div class="stepper">
      <button type="button" class="btn outline icon" data-act="qty" data-d="-1" data-key="q-" aria-label="한 장 빼기"${p.qty <= 1 ? ' disabled' : ''}>&minus;</button>
      <output class="num" aria-live="polite">${p.qty}</output>
      <button type="button" class="btn outline icon" data-act="qty" data-d="1" data-key="q+" aria-label="한 장 더하기"${left ? '' : ' disabled'}>+</button>
      <span class="max">${held ? (left ? `${left}장 더 담을 수 있어요` : `한 번에 ${v.maxTickets}장까지예요`) : `한 번에 ${v.maxTickets}장까지`}</span>
    </div></fieldset>
  </div>
  <div class="panel-foot">${split('담기', `<span class="num">${won(t.price * p.qty)}</span>`, `data-act="add-pass" data-key="add-pass"${left ? '' : ' disabled'}`, true)}</div>`;
}

export function panelView(s) {
  if (s.panel === 'cart') return cartPanel(s);
  if (s.panel === 'tickets' && isFest(s)) return ticketsPanel(s);
  if (s.panel === 'sections') return s.phase === 'overview' || isFest(s) ? sectionList(s) : seatGrid(s);
  return '';
}
