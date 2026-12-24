// 잠실 밖 구장의 둘레 — 구장이 앉은 큰 블록 하나(직선 큰길 넷이 두른다)와 그 너머 거리의 격자. 실제 지도가 아니라 지어낸 자리다.
// 네 변마다 주차장 · 숲 · 가로수를 씨앗으로 섞어 구장마다 다르게 앉힌다. 부품(주차장 · 차 · 가로등 · 나무 · 달리는 차)은 잠실 둘레의 것을 그대로 쓴다. 1 = 1m
import { brush, fillLot, SODIUM, WARM } from './jamsil-around.js';

const TOWNS = { // yaw: 거리의 방향. seed: 네 변의 차례(여덟 가지)와 잔 배치 — 구장마다 다른 차례를 쓴다
  daegu: { yaw: -0.16, seed: 7 }, munhak: { yaw: 0.22, seed: 20 }, suwon: { yaw: -0.5, seed: 1 }, sajik: { yaw: -0.3, seed: 18 },
  gwangju: { yaw: 0.36, seed: 8 }, daejeon: { yaw: -0.55, seed: 30 }, changwon: { yaw: 0.55, seed: 12 }, gocheok: { yaw: 0.3, seed: 5 },
};
const EDGES = [[128, 24, 'lot'], [62, 13, 'row'], [92, 17, 'lot'], [104, 11, 'wood']]; // 블록의 네 변 [구장 벽에서 큰길 가운데까지, 길 폭, 채우는 것]
const WALK = 26, BLOCK = [118, 84]; // 구장을 두르는 보행로 폭 · 그 너머 거리의 간격

// 블록의 자리. open(x, z, far): 도시를 비우는 자리, street(x, z): 큰길과 거리 위
export function townPlan(id, rnd, center, round, NA) {
  const t = TOWNS[id];
  if (!t) return null;
  const r = rnd(t.seed), cs = Math.cos(t.yaw), sn = Math.sin(t.yaw);
  const P = (u, v) => [center[0] + u * cs - v * sn, center[2] + u * sn + v * cs], Q = (x, z) => [(x - center[0]) * cs + (z - center[2]) * sn, (z - center[2]) * cs - (x - center[0]) * sn];
  const rim = Array.from({ length: NA }, (_, i) => Q(...round(i, 0))), turn = Math.floor(r() * 4), flip = r() < 0.5;
  const sides = [0, 1, 2, 3].map((k) => { // 0 · 1: ±u, 2 · 3: ±v
    const [d, w, kind] = EDGES[(turn + (flip ? 4 - k : k)) % 4], wall = Math.max(...rim.map((q) => q[k >> 1] * (k % 2 ? -1 : 1)));
    return { wall, at: wall + d, w, kind };
  });
  const [a, b, c, d] = sides, S = (k, out, along) => { const o = k % 2 ? -out : out; return k < 2 ? P(o, along) : P(along, o); }; // 변 k 에서 밖으로 out, 옆으로 along
  const far = (u, v) => Math.max(u - a.at, -u - b.at, v - c.at, -v - d.at); // 블록 테두리에서 밖으로 나온 거리
  const near = (x, m) => Math.abs(((((x + m / 2) % m) + m) % m) - m / 2);
  return {
    ...t, r, sides, S, P, Q, far,
    open: (x, z) => far(...Q(x, z)) < 0,
    street(x, z) {
      const [u, v] = Q(x, z);
      if (Math.abs(u) > 1500 || Math.abs(v) > 1500) return false; // 그 너머는 점이 성겨 거리가 보이지 않는다
      return Math.abs(u - a.at) < a.w / 2 + 4 || Math.abs(u + b.at) < b.w / 2 + 4 || Math.abs(v - c.at) < c.w / 2 + 4 || Math.abs(v + d.at) < d.w / 2 + 4 || far(u, v) > 0 && (near(u - a.at, BLOCK[0]) < 6 || near(v - c.at, BLOCK[1]) < 6);
    },
  };
}

// 땅 그림(발광 지도 한 장)을 c 에 그리고 가로등 · 차 · 달리는 차의 등 · 나무 자리를 돌려준다
export function townAround({ town, c, low, R, center, pool, beyond, round, NA }) {
  const { r: rnd, sides, S, P, Q, far } = town, [a, b, cc, d] = sides, LONG = 700;
  const { lamps, cars, lights, path, fill, line, along, zebra, lamp, road, traffic } = brush({ c, rnd, R, center, pool, blocked: (x, z) => beyond(x, z) < 3 });
  c.lineJoin = 'round'; c.lineCap = 'butt';
  // ---- 바닥: 너머의 땅과 거리 → 블록 → 큰길 → 보행로 ----
  c.fillStyle = '#0c0f16'; c.fillRect(center[0] - R, center[2] - R, 2 * R, 2 * R);
  const streets = [];
  for (let k = -6; k <= 6; k++) streets.push([P(a.at + k * BLOCK[0], -LONG), P(a.at + k * BLOCK[0], LONG)], [P(-LONG, cc.at + k * BLOCK[1]), P(LONG, cc.at + k * BLOCK[1])]);
  const strokes = (list, w, s) => { c.beginPath(); for (const [p, q] of list) { c.moveTo(...p); c.lineTo(...q); } c.lineWidth = w; c.strokeStyle = s; c.stroke(); }; // 여러 줄을 한 획으로 — 줄마다 긋는 것보다 훨씬 싸다
  strokes(streets, 12, '#1d1e21'); strokes(streets, 8, '#15161a');
  fill([P(a.at, cc.at), P(-b.at, cc.at), P(-b.at, -d.at), P(a.at, -d.at)], '#1b1c20');
  const joints = []; for (let k = -260; k < 260; k += 7) joints.push([P(k, -260), P(k, 260)], [P(-260, k), P(260, k)]);
  strokes(joints, 0.3, 'rgba(0,0,0,0.28)'); // 포장 줄눈(큰길과 주차장이 덮는다)
  const mains = sides.map((s, k) => ({ ...s, p: [S(k, s.at, -LONG), S(k, s.at, LONG)] }));
  for (const m of mains) line(m.p, m.w + 8, '#28292b');
  for (const m of mains) line(m.p, m.w, m.w > 15 ? '#1c1d20' : '#191a1d');
  mains.forEach((m, i) => { line(m.p, 0.4, 'rgba(170,140,70,0.45)'); for (const k of m.w > 20 ? [-8, -4, 4, 8] : m.w > 15 ? [-4, 4] : []) line([S(i, m.at + k, -LONG), S(i, m.at + k, LONG)], 0.3, 'rgba(190,190,188,0.45)', [5, 8]); });
  // ---- 네 변을 채운다: 안쪽 폭을 90m 안팎으로 나눠 주차장과 숲을 섞는다 ----
  const trees = [], tree = (x, z, r) => { if (beyond(x, z) > WALK + r * 0.6) trees.push([x, z, r]); }, plots = [];
  sides.forEach((s, k) => {
    const [lo, hi] = k < 2 ? [-d.at + d.w / 2 + 9, cc.at - cc.w / 2 - 9] : [-b.wall - WALK + 4, a.wall + WALK - 4], from = s.wall + WALK + 6, to = s.at - s.w / 2 - 9, n = Math.max(1, Math.round((hi - lo) / 92)), L = (hi - lo) / n;
    for (let i = 0; i < n; i++) {
      const p = [S(k, from, lo + i * L + 5), S(k, to, lo + i * L + 5), S(k, to, lo + (i + 1) * L - 5), S(k, from, lo + (i + 1) * L - 5)], wood = s.kind === 'wood' ? rnd() < 0.7 : s.kind === 'lot' && rnd() < 0.18;
      if (s.kind === 'row') continue;
      line([S(k, from - 4, lo + (i + 1) * L), S(k, s.at, lo + (i + 1) * L)], 7, '#1d1e22'); // 드나드는 길
      if (wood) {
        fill(p, '#0f1617');
        for (let u = from + 2; u < to; u += 6.6) for (let v = lo + i * L + 7; v < lo + (i + 1) * L - 7; v += 6.6) if (rnd() < (low ? 0.45 : 0.8)) tree(...S(k, u + 5 * (rnd() - 0.5), v + 5 * (rnd() - 0.5)), 2.6 + 2 * rnd());
      } else {
        const [ux, uz] = (([x, z]) => [x - center[0], z - center[2]])(rnd() < 0.5 && to - from > 60 ? S(k, 1, 0) : S(k, 0, 1));
        fill(p, '#1f2126');
        fillLot({ c, p, ux, uz, full: 0.35 + 0.6 * rnd(), rnd, cars, trees });
        plots.push([k, from, to, lo + i * L + 5, lo + (i + 1) * L - 5]);
      }
    }
  });
  // 변과 변 사이에 남는 모서리: 화단에 나무를 모으고 사이사이 낮은 등
  const beds = [], taken = (u, v) => sides.some((s, k) => { const o = k < 2 ? u : v, w = k < 2 ? v : u, [lo, hi] = k < 2 ? [-Infinity, Infinity] : [-b.wall - WALK - 6, a.wall + WALK + 6]; return s.kind !== 'row' && (k % 2 ? -o : o) > s.wall + WALK - 8 && w > lo && w < hi; });
  for (let i = -260; i < 260; i += 25) for (let j = -260; j < 260; j += 25) {
    const u = i + 9 * (rnd() - 0.5), v = j + 9 * (rnd() - 0.5), [x, z] = P(u, v), size = 7 + 5 * rnd();
    if (beyond(x, z) < WALK + size + 3 || far(u, v) > -24 || taken(u, v)) continue;
    if (rnd() < 0.3) { beds.push([x, z]); continue; }
    const [w, h] = rnd() < 0.5 ? [size * 1.25, size * 0.55] : [size * 0.55, size * 1.25], bed = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([m, n]) => P(u + m, v + n)); // 거리에 나란한 긴 화단
    fill(bed, '#101813'); line([...bed, bed[0]], 0.5, '#26282b');
    for (let n = 3 + Math.floor(4 * rnd()); n > 0; n--) tree(...P(u + w * 1.6 * (rnd() - 0.5), v + h * 1.6 * (rnd() - 0.5)), 2 + 1.7 * rnd());
    if (rnd() < 0.5) beds.push([x + size + 2, z]);
  }
  // 구장을 두르는 보행로와 얼룩
  for (let k = 0; k < 4; k++) { path(Array.from({ length: NA }, (_, i) => round(i, WALK - k * 1.5)), true); c.fillStyle = 'rgba(41,41,43,0.45)'; c.fill(); }
  for (const o of [6, 12, 18]) line(Array.from({ length: NA + 1 }, (_, i) => round(i, o)), 0.3, 'rgba(0,0,0,0.3)');
  for (const [n, tone] of [[1080, 'rgba(0,0,0,0.13)'], [720, 'rgba(150,150,150,0.045)']]) { c.beginPath(); for (let i = 0; i < n; i++) { const [x, z] = P((rnd() - 0.5) * 560, (rnd() - 0.5) * 560), q = 0.5 + rnd() * 2.4; c.moveTo(x + q, z); c.arc(x, z, q, 0, 7); } c.fillStyle = tone; c.fill(); }
  // 네 모서리의 횡단보도
  for (const [i, j] of [[0, 2], [0, 3], [1, 2], [1, 3]]) {
    const m = sides[i], n = sides[j], u = i ? -m.at : m.at, v = j === 3 ? -n.at : n.at, su = Math.sign(-u), sv = Math.sign(-v), [ex, ez] = [Math.cos(town.yaw), Math.sin(town.yaw)];
    zebra(...P(u, v + sv * (n.w / 2 + 5)), ex, ez, m.w, 2); zebra(...P(u + su * (m.w / 2 + 5), v), -ez, ex, n.w, 2);
  }
  // ---- 불빛: 길 · 주차장 · 보행로. 세기 · 넓이 · 색 온도가 자리마다 다르다 ----
  for (const m of mains) { const big = m.w > 15; road(m.p, big ? 30 : 27, m.w / 2 + 1.5, big ? 11 : 8, big ? 16 : 13, big ? 0.45 : 0.42, SODIUM, 0.25); if (big) road(m.p, 32, -m.w / 2 - 1.5, 11, 16, 0.43, SODIUM, 0.3); }
  for (const s of streets) along(s, 46, 0.3, 5, (x, z) => { if (far(...Q(x, z)) > 14 && Math.hypot(x - center[0], z - center[2]) < R) lamp(x, z, 7, 7, 0.24, SODIUM, 0.15); });
  for (const [k, u0, u1, v0, v1] of plots) for (let u = u0 + 12; u < u1; u += 34) for (let v = v0 + 14; v < v1; v += 33) lamp(...S(k, u + 5 * rnd(), v + 5 * rnd()), 12, 24, 0.17, WARM, 0.85);
  for (let u = 0; u < NA;) { const [x, z] = round(u, 9 + 11 * rnd()), busy = z > center[2]; lamp(x, z, 5, busy ? 7 : 4.5, busy ? 0.32 : 0.22, WARM, busy ? 0.5 : 0.15); u += (busy ? 3.6 : 7) * (0.55 + 0.9 * rnd()); }
  for (const [x, z] of beds) lamp(x, z, 5, 8, 0.27, WARM, 0.4);
  c.globalCompositeOperation = 'lighter';
  for (const m of mains) if (m.w > 15) { traffic(m.p, 0.75, m.w > 20 ? [2, 6, 10] : [2, 6], 0.75); traffic(m.p, 0.75, m.w > 20 ? [-2, -6, -10] : [-2, -6], 0.75); } else traffic(m.p, 0.3, [3, -3], 0.6);
  c.globalCompositeOperation = 'source-over';
  // 그림 끝은 불 꺼진 땅으로 잦아든다
  const edge = c.createRadialGradient(center[0], center[2], R * 0.8, center[0], center[2], R * 0.985); edge.addColorStop(0, 'rgba(5,10,27,0)'); edge.addColorStop(1, 'rgba(5,10,27,1)'); c.fillStyle = edge; c.fillRect(center[0] - R, center[2] - R, 2 * R, 2 * R);
  // 큰길 안쪽의 가로수
  sides.forEach((s, k) => along([S(k, s.at - s.w / 2 - 5, k < 2 ? -d.at + 20 : -b.at + 20), S(k, s.at - s.w / 2 - 5, k < 2 ? cc.at - 20 : a.at - 20)], 9, 0.25, 0, (x, z) => tree(x, z, 2.2 + 1.2 * rnd())));
  return { lamps, cars, lights, trees };
}
