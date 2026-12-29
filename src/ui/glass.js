// 유리 메뉴의 모양과 움직임 — DOM 의 자리를 재서 유리 조각이 스프링으로 따라가게 하고, 그 값을 무대가 셰이더(three/glass.js)에 넘긴다.
// 글자와 단추는 DOM 그대로다: 누르는 것은 늘 끝자리에 있어 움직임을 기다리지 않는다
export const SHAPES = 8, MARKS = 2;
const TOP = { panel: 0.167, light: 0.25, button: 0.385 }; // 비쳐 보이는 밝기의 천장 — 온통 흰 배경에서도 글자 대비가 4.5 안팎이 되게 잰 값

// 값 넷(가운데 x · y, 반폭, 반높이)을 끄는 스프링. w 빠르기 · z 튐을 죽이는 정도 · off 끝자리까지 남은 거리
export class Drop {
  constructor(w, z) { Object.assign(this, { w, z, x: null, v: [0, 0, 0, 0], off: 0 }); }
  put(x) { this.x = x && [...x]; this.v.fill(0); this.off = 0; }
  step(to, dt) {
    if (!this.x) return this.put(to);
    for (let t = dt; t > 1e-5; t -= 0.004) {
      const h = Math.min(t, 0.004);
      for (let i = 0; i < 4; i++) { this.v[i] += (this.w * this.w * (to[i] - this.x[i]) - 2 * this.z * this.w * this.v[i]) * h; this.x[i] += this.v[i] * h; }
    }
    this.off = Math.max(...to.map((a, i) => Math.abs(a - this.x[i])));
    if (this.off < 0.3 && Math.max(...this.v.map(Math.abs)) < 6) this.put(to);
  }
}

export function createSkin(calm) {
  const $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)];
  const rect = (el, grow = 0) => { const r = el?.getBoundingClientRect(); return r?.width ? [r.x + r.width / 2, r.y + (r.height + grow) / 2, r.width / 2, (r.height + grow) / 2] : null; };
  const d = { panel: new Drop(15, 0.8), twin: new Drop(14, 0.78), back: new Drop(13, 0.8), tail: new Drop(8.5, 0.9), right: new Drop(15, 0.8), count: new Drop(14, 0.74), full: new Drop(15, 0.8), look: new Drop(14, 0.78) }, order = Object.keys(d);
  const marks = [0, 1].map(() => ({ head: new Drop(27, 0.86), tail: new Drop(13.5, 0.9), of: null }));
  const touched = new Set(); // 글을 잠깐 숨긴 것들
  let key = '';
  const show = (el, off) => { if (el && off > 1) { el.style.opacity = Math.max(0, 1 - off / 70).toFixed(2); touched.add(el); } else if (touched.delete(el)) el.style.opacity = ''; };
  const skin = {
    box: new Float32Array(SHAPES * 4), how: new Float32Array(SHAPES * 3), mark: new Float32Array(MARKS * 8), markHow: new Float32Array(MARKS * 4), moving: false,
    // 지금 자리를 재고 dt(초)만큼 다가간다
    step(dt) {
      const panel = $('.panel'), two = document.body.classList.contains('pair') ? all('.half-info') : [], other = two.length > 1 ? two[0] : null; // 자리 비교 — 판이 두 정보 상자로 갈라진다
      const main = rect(two.at(-1) ?? panel, !two.length && panel?.getBoundingClientRect().bottom >= innerHeight - 1 ? 40 : 0); // 아래 판은 바닥 밖까지 이어 아래쪽 테가 보이지 않게
      if (!main) return;
      for (const el of touched) if (!el.isConnected) touched.delete(el);
      if (calm) for (const x of [...Object.values(d), ...marks.flatMap((m) => [m.head, m.tail])]) x.put(null);
      const back = $('.top > button.glass'), pills = all('.top-right > *'), last = pills.at(-1), first = pills.length > 1 ? pills[0] : null, corner = two.length ? [] : all('.corner button'), full = corner.at(-1), look = corner.length > 1 ? corner[0] : null;
      d.panel.step(main, dt);
      const x = d.panel.x, home = [x[0] - x[2] + 60, x[1] - x[3] + 44, 24, 18]; // 쓰지 않는 조각은 판 안에 녹아 있다
      const to = { twin: rect(other), back: rect(back), right: rect(last), count: rect(first) ?? rect(last), full: rect(full), look: rect(look) ?? rect(full) };
      for (const k in to) {
        if (!to[k] && d[k].parked) d[k].put(k === 'twin' ? x : home); // 다 녹은 것은 판에 붙어 다닌다
        else { d[k].step(to[k] ?? (k === 'twin' ? x : home), dt); d[k].parked = !to[k] && !d[k].off; }
      }
      // 꼬리: 뒤로 단추가 날아가는 동안만 뒤따르는 작은 방울
      if (d.back.parked) d.tail.put(null); else d.tail.step([d.back.x[0], d.back.x[1], 9, 9], dt);
      order.forEach((k, i) => {
        const { x, off, parked } = d[k], tail = k === 'tail', big = k === 'panel' || k === 'twin', same = (k === 'count' && !first) || (k === 'look' && !look); // same: 옆 단추와 똑같이 겹쳐 있다
        skin.box.set(!off && (tail || parked || same) ? [0, 0, 0, 0] : x, i * 4); // 보이지 않는 조각은 셈에서 뺀다
        skin.how.set([big ? 20 : 22, Math.min(1, (tail && d.back.off > 1 ? d.back.off : off) / 40) * (k === 'twin' ? 52 : 40), TOP[big ? 'panel' : (k === 'right' || (k === 'count' && !first)) && last?.matches('.light') ? 'light' : 'button']], i * 3);
      });
      skin.moving = order.some((k) => d[k].off > 0);
      // 글은 유리가 자리에 닿을 때 나온다. 투명해도 눌린다
      show(back, d.back.off); show(last, d.right.off); show(first, d.count.off); show(full, d.full.off); show(look, d.look.off); show(other, d.twin.off); if (two.length) show(two.at(-1), d.panel.off);
      const now = $('.screen').className;
      if (key && key !== now && !calm) for (const el of panel.children) el.animate({ opacity: [0, 0, 1] }, { duration: 300, easing: 'ease-out' });
      key = now;
      // 판의 글이 아직 자라는 유리 밖에 비치지 않게 잘라 둔다(mask 는 누름을 막지 않는다)
      const r = panel.getBoundingClientRect();
      panel.style.mask = d.panel.off > 1 && !two.length ? `linear-gradient(#000 0 0) ${x[0] - x[2] - r.x}px ${x[1] - x[3] - r.y}px / ${x[2] * 2}px ${x[3] * 2}px no-repeat` : '';
      skin.mark.fill(0);
      ['.top .light [aria-checked="true"]', '.panel .astryx-segmented-control-item[data-selected="selected"]'].forEach((q, j) => {
        const el = $(q), r = rect(el), m = marks[j], of = el?.closest('[role="radiogroup"]');
        if (!r || m.of !== of) { m.head.put(null); m.tail.put(null); m.of = of; }
        if (!r) return;
        const base = of.getBoundingClientRect(), t = [r[0] - base.x, r[1] - base.y, r[2], r[3]]; // 스크롤에는 바로 붙는다 — 스프링은 칸 사이에서만
        m.head.step(t, dt); m.tail.step(t, dt);
        const gap = Math.abs(m.head.x[0] - m.tail.x[0]), thin = 1 - 0.26 * Math.min(1, gap / (r[2] * 1.6)), view = j ? $('.panel-body').getBoundingClientRect() : { top: -1, bottom: 1e4 };
        [m.head.x, m.tail.x].forEach((x, i) => skin.mark.set([x[0] + base.x, x[1] + base.y, x[2] * (1 - 0.12 * Math.min(1, gap / r[2])), x[3] * (i ? thin * thin : thin)], (j * 2 + i) * 4));
        skin.markHow.set([parseFloat(getComputedStyle(el).borderTopLeftRadius) || 12, Math.min(10, gap * 0.3), view.top, view.bottom], j * 4);
        if (m.head.off || m.tail.off) skin.moving = true;
      });
    },
    // 유리를 걷는다 — 움직이던 중이었으면 숨긴 글을 되돌리고, 다시 켤 때는 제자리에서 시작한다
    clear() {
      for (const el of touched) el.style.opacity = '';
      touched.clear();
      if ($('.panel')) $('.panel').style.mask = '';
      for (const x of [...Object.values(d), ...marks.flatMap((m) => [m.head, m.tail])]) { x.put(null); x.parked = false; }
      key = '';
    },
  };
  return skin;
}
