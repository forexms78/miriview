// 주소 ↔ route. #/ 홈 · #/v/<venueId> 전체 · #/v/<id>/<sectionId> 구역 · #/v/<id>/<sectionId>/<열>-<번> 좌석 · #/orders
// 주소의 열·번은 화면 표기와 같은 1부터, route 의 row·seat 는 0부터.

// 깨진 % 조각은 글자 그대로 둔다 — 없는 경기장·구역과 같은 안내로 이어진다
const decode = (x) => {
  try {
    return decodeURIComponent(x);
  } catch {
    return x;
  }
};

export function parse(hash) {
  const p = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decode);
  if (p[0] === 'orders') return { name: 'orders' };
  if (p[0] === 'v' && p[1]) {
    const m = /^(\d+)-(\d+)$/.exec(p[3] ?? '');
    return {
      name: 'venue',
      venueId: p[1],
      sectionId: p[2] ?? null,
      row: m ? m[1] - 1 : null,
      seat: m ? m[2] - 1 : null,
    };
  }
  return { name: 'home' };
}

export function format(r) {
  if (r.name === 'orders') return '#/orders';
  if (r.name !== 'venue') return '#/';
  let h = `#/v/${encodeURIComponent(r.venueId)}`;
  if (r.sectionId != null) h += `/${encodeURIComponent(r.sectionId)}`;
  if (r.sectionId != null && r.row != null) h += `/${r.row + 1}-${r.seat + 1}`;
  return h;
}

// 한 단계 위: 좌석 → 구역 → 전체 → 홈
export function parent(r) {
  if (r.name !== 'venue') return { name: 'home' };
  if (r.row != null) return { ...r, row: null, seat: null };
  if (r.sectionId != null) return { ...r, sectionId: null };
  return { name: 'home' };
}

let onRoute = () => {};

export function start(cb) {
  onRoute = cb;
  addEventListener('popstate', () => onRoute(parse(location.hash)));
  onRoute(parse(location.hash));
}

// 앞으로 가기. 기록에 '어디서 왔는지'를 남겨 up() 이 뒤로 가기와 같은 기록을 쓰게 한다
export function go(r, { replace = false } = {}) {
  const h = format(r);
  // 바꿔치기는 그 기록의 '어디서 왔는지'를 그대로 둔다(옆 좌석으로 옮겨도 Esc 는 구역으로 돌아가는 뒤로 가기)
  if (replace) history.replaceState({ from: history.state?.from }, '', h);
  else if (h !== location.hash) history.pushState({ from: location.hash || '#/' }, '', h);
  onRoute(parse(h));
}

// Esc·'뒤로' 단추: 바로 앞 기록이 부모면 브라우저 뒤로 가기, 아니면(주소로 바로 들어온 경우) 부모로 바꿔치기
export function up(r) {
  const h = format(parent(r));
  if (history.state?.from === h) history.back();
  else go(parent(r), { replace: true });
}
