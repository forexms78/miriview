// 야구장 모델 — 순수 계산(three.js·DOM 없음, node 에서 돈다). 규칙의 정본은 SPEC.md 2절·4절.
// 좌표: 단위 m, Y 위, 홈플레이트 원점, 중견수 방향 -Z, 1루 쪽 +X. dir(θ) = (sin θ, -cos θ).
// 방향각(yaw, 라디안): 바라보는 단위 벡터가 [sin yaw, cos yaw] — three.js 에서 +Z 를 보게 만든 물체에 rotation.y = yaw.
//
// 기준 곡선과 t
//   t 는 0~1, 곡선 길이 비율이다. 다만 꺾이는 점(각진 담장)에는 같은 자리에 법선만 돌린 표본이 여러 개 있고,
//   그 부채꼴은 t 에서 반지름 10m 호 길이(10·회전각)만큼을 차지한다 — 그래서 t 는 늘 증가하고, t 로 쓸면 부채꼴도 쓸린다.
//   d 는 바깥 거리(기준 곡선에서 바깥 법선 방향 수평 거리). 바깥 = 그라운드에서 멀어지는 쪽.
//
// model.geo — 3D 장면 담당이 이것만으로 그린다. 화면(UI)은 쓰지 않는다.
//   pointAt(curve, t, d=0) → {x, z, nx, nz}   곡선 위 t 에서 d 만큼 바깥으로 민 점과 그 자리 바깥 단위 법선. 계단·벽·지붕을 곡선 따라 쓸 때 쓴다
//   lift(curve, t, d, y) → m               폴 쪽으로 높아지는 외야(데이터 tier.lift)에서 그 점을 더 올릴 높이. tiers · bands · back 의 y 는 올리기 전(가운데) 값이라, 외야에 놓는 것은 이 값을 더한다. 없는 구장은 0
//   curves.infield     내야 관중석 앞선(= d 0). 3루 쪽 끝 t=0 → 홈 뒤 호 → 1루 쪽 끝 t=1. {x,z,nx,nz,t: Float64Array, length(m)}
//   curves.outfield    외야 담장 선(= d 0). 좌측 폴 t=0 → 우측 폴 t=1. 모양은 infield 와 같다(field.wrap 이 있으면 양 끝에 폴을 축으로 한 부채꼴이 붙는다)
//   fence.h            외야 담장 높이 — curves.outfield 표본마다(Float64Array, 같은 번호). 높은 벽 구간이 반영돼 있다
//   fence.style        'smooth' | 'angular'
//   foulPoles[]        {x, z, height}  [좌측, 우측]
//   distanceMarkers[]  {x, z, t, label}  담장 거리 표지(좌·좌중간·중앙·우중간·우), label 은 '125' 같은 m 숫자
//   turf               'grass' | 'artificial'
//   tiers[]            층. 데이터 tiers 와 같은 순서
//     id, tierLabel, curve, rows(조정 뒤 열 수), rowDepth, rise(열마다 오르는 높이)
//     spans[[t0,t1]]   좌석이 놓이는 구간(데이터 span 에서 gaps 를 뺀 것)
//     bands[]          {rowFrom, rowTo, d:[앞, 뒤], y:[앞, 뒤], aisles[t]}  밴드의 첫 열 앞 가장자리·끝 열 뒤 가장자리 거리,
//                      첫 열·끝 열 바닥 높이, 세로 통로 가운데 t(구간 안쪽 경계만 — 구간 양 끝은 spans. 폭 1.2m, 법선 방향 직선).
//                      뒤 밴드는 부채꼴에서 통로가 더 생긴다(곧은 구간의 통로는 앞 밴드와 같은 t)
//     crossAisles[]    {d:[앞, 뒤], y}  밴드 사이 가로 통로(평평한 바닥)
//     back             {d, y}  층 뒷벽 선 — 끝 열 뒤 가장자리 거리와 끝 열 바닥 높이(벽 높이는 장면이 정한다)
//     canopy           {t:[t0,t1], d:[앞, 뒤], y} | null  지붕 판(앞 가장자리·뒤 가장자리 거리, 높이)
//   sections{id}       {tier, band, curve, t:[t0,t1], d:[앞, 뒤], y:[앞, 뒤]}  구역 경사면 띠(집기 대리 메시용). t 는 양옆 통로 가운데
//   lawns[]            {curve, t:[t0,t1], d:[앞, 뒤], y:[앞, 뒤]}  잔디석(좌석 없음, 경사 잔디)
//   backscreen         {t:[t0,t1], d:[앞, 뒤], y} | null  중견수 뒤 좌석 없는 어두운 면
//   scoreboard         {x, z, y, width, height, yaw}  전광판 아래 가운데 자리, y 는 아래 가장자리 높이
//   lights[]           {x, z, height, yaw}  조명탑 밑동 자리와 꼭대기 높이, yaw 는 그라운드 쪽
//   dugouts[]          {base:'1B'|'3B', home, t:[t0,t1], d:[앞, 뒤], y:[바닥, 지붕]}  infield 곡선 기준. 바닥은 그라운드보다 낮다
//   joins[]            {curve, upper, lower, outfield, merge}  폴 옆 이음(data.join) — curve 는 위층 뒷벽 선의 끝(t=0)에서 아래층 모서리 바깥을 돌아 외야 뒷벽 선(t=1)까지 이은 곡선 이름(curves 에 있다).
//                      upper·lower 는 위층·아래층이 끝나는 infield t, outfield 는 외야가 끝나는 outfield t, merge 는 곡선이 외야 뒷벽에 붙는 outfield t(끝에 바로 붙이면 아래층 뒷줄을 가로지른다)
//   dome               {rim:[[x,z]], rimY, apexY} | null  돔 테두리(위에서 본 볼록 다각형)와 높이

const D2R = Math.PI / 180;
const SQ = Math.SQRT1_2;
const STEP = 0.5; // 곡선 표본 간격(m)
const SEAT = 0.5; // 같은 열 좌석 간격(m)
const AISLE = 1.2; // 세로·가로 통로 폭
const EDGE = AISLE / 2 + 0.25; // 통로 가운데에서 첫 좌석 가운데까지
const FAN_R = 10; // 꺾이는 점 부채꼴이 t 에서 차지하는 반지름
const FOCUS = [0, 0.5, -14];

const dir = (deg) => [Math.sin(deg * D2R), -Math.cos(deg * D2R)];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const mul = (a, s) => [a[0] * s, a[1] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const unit = (a) => mul(a, 1 / Math.hypot(a[0], a[1]));
const yawOf = (fx, fz) => Math.atan2(fx, fz);

// ---- 기준 곡선 ----

// 표본 [x,z,nx,nz][] → 곡선. 같은 자리 표본(부채꼴)은 FAN_R·회전각만큼 t 를 차지한다.
function curveFrom(s) {
  const n = s.length;
  const c = { x: new Float64Array(n), z: new Float64Array(n), nx: new Float64Array(n), nz: new Float64Array(n), t: new Float64Array(n), length: 0 };
  let acc = 0;
  for (let i = 0; i < n; i++) {
    [c.x[i], c.z[i], c.nx[i], c.nz[i]] = s[i];
    if (i) {
      const dl = Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
      c.length += dl;
      acc += dl > 1e-9 ? dl : FAN_R * Math.acos(Math.min(1, s[i][2] * s[i - 1][2] + s[i][3] * s[i - 1][3]));
    }
    c.t[i] = acc;
  }
  for (let i = 0; i < n; i++) c.t[i] /= acc;
  return c;
}

// a→b 직선 표본(a 는 이미 있으면 뺀다). sign 은 바깥 법선 쪽(+1: 진행 방향의 왼쪽 위 = (-tz, tx))
function pushLine(s, a, b, sign) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const u = unit(sub(b, a));
  const nrm = [-sign * u[1], sign * u[0]];
  const k = Math.max(1, Math.ceil(len / STEP));
  for (let i = s.length ? 1 : 0; i <= k; i++) s.push([...add(a, mul(u, (len * i) / k)), ...nrm]);
}

// 꺾이는 점: 마지막 표본 자리에서 법선을 n1 까지 5° 이하 걸음으로 돌린다
function pushFan(s, n1) {
  const [x, z, ...n0] = s[s.length - 1];
  const a0 = Math.atan2(n0[1], n0[0]);
  let da = Math.atan2(n1[1], n1[0]) - a0;
  da = Math.atan2(Math.sin(da), Math.cos(da));
  const k = Math.ceil(Math.abs(da) / (5 * D2R));
  for (let i = 1; i <= k; i++) s.push([x, z, Math.cos(a0 + (da * i) / k), Math.sin(a0 + (da * i) / k)]);
}

function lineIntersect(p, q, r, s) {
  const d1 = sub(q, p), d2 = sub(s, r);
  const den = d1[0] * d2[1] - d1[1] * d2[0];
  const k = ((r[0] - p[0]) * d2[1] - (r[1] - p[1]) * d2[0]) / den;
  return add(p, mul(d1, k));
}

// 꼭짓점들을 직선으로 잇고 꺾이는 점마다 부채꼴을 둔 곡선. sign 은 pushLine 과 같다
function polyline(v, sign) {
  const s = [];
  for (let i = 0; i + 1 < v.length; i++) {
    if (i) {
      const u = unit(sub(v[i + 1], v[i]));
      pushFan(s, [-sign * u[1], sign * u[0]]);
    }
    pushLine(s, v[i], v[i + 1], sign);
  }
  return curveFrom(s);
}

// 내야 앞선: 3루 쪽 직선 → 홈 뒤 둥글린 호 → 1루 쪽 직선(foul.wrap 이 있으면 양 끝에 부채꼴이 붙는다)
// foul.shape 'octagon' 은 네 귀를 자른 마름모의 내야 쪽 다섯 변: 폴 옆 변(중견수 축과 나란함) → 파울라인과 나란한 변(wHome 떨어짐)
// → 홈 뒤 변(폭 fillet·√2) → 1루 쪽도 같다. 폴 옆 변은 폴에서 wPole 바깥을 지난다
function infieldCurve(f, foul) {
  if (foul.shape === 'octagon') {
    const hw = foul.fillet * SQ, k = foul.wHome / SQ;
    const x3 = f.left * SQ + foul.wPole, x1 = f.right * SQ + foul.wPole;
    return polyline([[-x3, -f.left * SQ], [-x3, k - x3], [-hw, k - hw], [hw, k - hw], [x1, k - x1], [x1, -f.right * SQ]], 1);
  }
  const n1 = [SQ, SQ], n3 = [-SQ, SQ];
  const A1 = mul(n1, foul.wHome), B1 = add(mul(dir(45), f.right), mul(n1, foul.wPole));
  const A3 = mul(n3, foul.wHome), B3 = add(mul(dir(-45), f.left), mul(n3, foul.wPole));
  const C = lineIntersect(A3, B3, A1, B1);
  const e3 = unit(sub(B3, C)), e1 = unit(sub(B1, C));
  const half = Math.acos(dot(e3, e1)) / 2;
  const R = foul.fillet;
  const T3 = add(C, mul(e3, R / Math.tan(half))), T1 = add(C, mul(e1, R / Math.tan(half)));
  const O = add(C, mul(unit(add(e3, e1)), R / Math.sin(half)));
  // foul.wrap(도): 폴 옆 끝에서 스탠드가 외야 쪽으로 그만큼 돌아 들어간다(한 바퀴 도는 구장). 끝점을 축으로 한 부채꼴
  const w = (foul.wrap ?? 0) * D2R, turn = ([x, z], a) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
  const m3 = [e3[1], -e3[0]], m1 = [-e1[1], e1[0]]; // 두 직선의 바깥 법선
  const s = w ? [[...B3, ...turn(m3, w)]] : [];
  if (w) pushFan(s, m3);
  pushLine(s, B3, T3, 1);
  const a3 = Math.atan2(T3[1] - O[1], T3[0] - O[0]);
  let da = Math.atan2(T1[1] - O[1], T1[0] - O[0]) - a3;
  da = Math.atan2(Math.sin(da), Math.cos(da));
  const k = Math.max(2, Math.ceil((Math.abs(da) * R) / STEP));
  for (let i = 1; i <= k; i++) {
    const a = a3 + (da * i) / k;
    s.push([O[0] + R * Math.cos(a), O[1] + R * Math.sin(a), Math.cos(a), Math.sin(a)]);
  }
  pushLine(s, T1, B1, 1);
  if (w) pushFan(s, turn(m1, -w));
  return curveFrom(s);
}

const FENCE_DEG = [-45, -22.5, 0, 22.5, 45];
const fenceR = (f) => [f.left, f.leftCenter, f.center, f.rightCenter, f.right];

// 외야 담장: smooth 는 각도–거리 공간 Catmull-Rom(0.25° 표본), angular 는 다섯 점(field.corners 가 있으면 그 [각도, 거리] 점들) 직선 + 꺾이는 점 부채꼴
function outfieldCurve(f) {
  const r = fenceR(f);
  const s = [];
  if (f.fenceStyle === 'angular') {
    return polyline(f.corners ? f.corners.map(([deg, d]) => mul(dir(deg), d)) : FENCE_DEG.map((deg, i) => mul(dir(deg), r[i])), -1);
  }
  const p = [2 * r[0] - r[1], ...r, 2 * r[4] - r[3]];
  const pts = [];
  for (let q = 0; q <= 360; q++) {
    const deg = -45 + q * 0.25;
    const k = Math.min(3, Math.floor((deg + 45) / 22.5));
    const u = (deg + 45) / 22.5 - k;
    const [p0, p1, p2, p3] = [p[k], p[k + 1], p[k + 2], p[k + 3]];
    const rr = 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);
    pts.push(mul(dir(deg), rr));
  }
  for (let i = 0; i < pts.length; i++) {
    const t = unit(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
    s.push([...pts[i], t[1], -t[0]]);
  }
  // field.wrap(도): 외야 스탠드가 폴을 지나 내야 끝까지 돌아 들어간다 — 양 끝에 폴을 축으로 한 부채꼴(foul.wrap 과 같은 식)
  if (f.wrap) {
    const w = f.wrap * D2R, turn = ([x, z], a) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)], n0 = s[0].slice(2), head = [[...pts[0], ...turn(n0, -w)]];
    pushFan(head, n0);
    s.unshift(...head.slice(0, -1));
    pushFan(s, turn(s[s.length - 1].slice(2), w));
  }
  return curveFrom(s);
}

// 두 끝점(자리와 바깥 법선)을 매끈하게 잇는 곡선 — 양 끝에서 이웃 스탠드의 뒷벽 선과 꺾임 없이 만난다
function joinCurve(a, b) {
  const len = Math.hypot(b.x - a.x, b.z - a.z), side = Math.sign((b.x - a.x) * -a.nz + (b.z - a.z) * a.nx); // 진행 방향이 법선의 어느 쪽인지(양 끝에서 법선에 직각으로 뻗는다)
  const ta = [-a.nz * side * len, a.nx * side * len], tb = [-b.nz * side * len, b.nx * side * len], n = Math.ceil(len / STEP), s = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, h = (p, q, r, w) => p * (1 + 2 * u) * (1 - u) ** 2 + r * u * (1 - u) ** 2 + q * u * u * (3 - 2 * u) + w * u * u * (u - 1);
    const d = (p, q, r, w) => (q - p) * 6 * u * (1 - u) + r * (1 - u) * (1 - 3 * u) + w * u * (3 * u - 2);
    const t = unit([d(a.x, b.x, ta[0], tb[0]), d(a.z, b.z, ta[1], tb[1])]);
    s.push([h(a.x, b.x, ta[0], tb[0]), h(a.z, b.z, ta[1], tb[1]), t[1] * side, -t[0] * side]);
  }
  return curveFrom(s);
}

// ---- 곡선 위 계산(u = 소수 표본 번호) ----

function uAtT(c, t) {
  const a = c.t;
  if (t <= 0) return 0;
  if (t >= 1) return a.length - 1;
  let lo = 0, hi = a.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (a[m] <= t) lo = m;
    else hi = m;
  }
  return lo + (t - a[lo]) / (a[hi] - a[lo]);
}

function tAtU(c, u) {
  const i = Math.min(Math.floor(u), c.t.length - 2), f = u - i;
  return c.t[i] + (c.t[i + 1] - c.t[i]) * f;
}

// 위치는 표본 위치·법선을 각각 선형 보간(그래서 d 만큼 민 선이 표본 사이에서 직선), 돌려주는 법선은 단위 벡터
function at(c, u, d) {
  const i = Math.min(Math.floor(u), c.x.length - 2), f = u - i;
  const nx = c.nx[i] + (c.nx[i + 1] - c.nx[i]) * f, nz = c.nz[i] + (c.nz[i + 1] - c.nz[i]) * f;
  const x = c.x[i] + (c.x[i + 1] - c.x[i]) * f + nx * d, z = c.z[i] + (c.z[i + 1] - c.z[i]) * f + nz * d;
  const l = Math.hypot(nx, nz);
  return { x, z, nx: nx / l, nz: nz / l };
}

// d 만큼 민 선의 누적 길이(표본마다)
function lineLen(c, d) {
  const n = c.x.length, L = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    L[i] = L[i - 1] + Math.hypot(c.x[i] + c.nx[i] * d - c.x[i - 1] - c.nx[i - 1] * d, c.z[i] + c.nz[i] * d - c.z[i - 1] - c.nz[i - 1] * d);
  }
  return L;
}

function lenAt(L, u) {
  const i = Math.min(Math.floor(u), L.length - 2);
  return L[i] + (L[i + 1] - L[i]) * (u - i);
}

function uAtLen(L, a) {
  let lo = 0, hi = L.length - 1;
  if (a <= 0) return 0;
  if (a >= L[hi]) return hi;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (L[m] <= a) lo = m;
    else hi = m;
  }
  return lo + (L[hi] > L[lo] ? (a - L[lo]) / (L[hi] - L[lo]) : 0);
}

// [a,b] 에서 gaps 를 뺀 구간들
function spansOf(span, gaps) {
  let out = [span];
  for (const [g0, g1] of gaps) {
    out = out.flatMap(([a, b]) => [[a, Math.min(b, g0)], [Math.max(a, g1), b]].filter(([x, y]) => y - x > 1e-6));
  }
  return out;
}

// 밴드 하나의 구역 번호. ts 는 구역 가운데의 곡선 t(커지는 순서), level 꼴은 data/ballparks.js 의 levels
function sectionIds(level, infield, ts) {
  const out = [];
  for (const { id, desc, first = 1, to = 1 } of Array.isArray(level) ? level : [{ id: `${level}##`, desc: infield }]) {
    const n = ts.filter((t) => t <= to).length - out.length;
    for (let k = 0; k < n; k++) out.push(id.replace(/#+/, (m) => String(first + (desc ? n - 1 - k : k)).padStart(m.length, '0')));
  }
  return out;
}

function areaName(curve, t) {
  if (curve === 'infield') return t < 0.37 ? '3루 내야' : t > 0.63 ? '1루 내야' : '중앙 내야';
  return t < 1 / 3 ? '좌측 외야' : t > 2 / 3 ? '우측 외야' : '중앙 외야';
}

function zoneFor(data, tier, band, t) {
  for (const r of data.zoneRules) {
    if (r.tier !== undefined && r.tier !== tier.id) continue;
    if (r.band !== undefined && r.band !== band) continue;
    if (t >= r.from && t <= r.to) return r.zoneId;
  }
  return tier.defaultZone;
}

// ---- 좌석 배치 ----

// 외야 끝 줄을 폴 쪽으로 가며 높이는 양: tier.lift = [폴 옆 높임(m), 0 이 되는 t]. 줄마다 비례로 나눈다
const liftAt = (tier, t) => (tier.lift ? tier.lift[0] * Math.max(0, 1 - Math.min(t, 1 - t) / tier.lift[1]) : 0);

// rowsList: 층마다 열 수. 좌석은 seats 배열에 x,y,z,yaw 로 쌓는다.
function layout(data, curves, rowsList) {
  const seats = [];
  const sections = [];
  const shapes = {};
  const tiers = [];
  data.tiers.forEach((tier, ti) => {
    const c = curves[tier.curve];
    const n = rowsList[ti];
    const rise = tier.rowDepth * Math.tan(tier.rake * D2R);
    const starts = [0, ...tier.rowBands.filter((b) => b > 0 && b < n)];
    const dRow = (r) => tier.offset + r * tier.rowDepth + AISLE * starts.filter((b) => b > 0 && b <= r).length;
    const yRow = (r) => tier.baseY + r * rise;
    const lines = Array.from({ length: n }, (_, r) => lineLen(c, dRow(r)));

    // 세로 통로: 첫 열 길이로 sectionWidth 에 가깝게 고르게 나눈다
    const spans = spansOf(tier.span, tier.gaps);
    const cuts = spans.map(([ta, tb]) => {
      const ua = uAtT(c, ta), ub = uAtT(c, tb);
      const A = lenAt(lines[0], ua), B = lenAt(lines[0], ub);
      const k = Math.max(1, Math.round((B - A) / tier.sectionWidth));
      return Array.from({ length: k + 1 }, (_, i) => (i === 0 ? ua : i === k ? ub : uAtLen(lines[0], A + ((B - A) * i) / k)));
    });

    const bands = starts.map((r0, b) => {
      const r1 = (starts[b + 1] ?? n) - 1;
      return { rowFrom: r0, rowTo: r1, d: [dRow(r0) - tier.rowDepth / 2, dRow(r1) + tier.rowDepth / 2], y: [yRow(r0), yRow(r1)] };
    });

    bands.forEach((band, b) => {
      const lf = lineLen(c, band.d[0]), lb = lineLen(c, band.d[1]);
      // 뒤 밴드는 부채꼴(홈 뒤 호·각진 담장)에서 넓어진 칸을 sectionWidth 에 맞게 더 나눈다 — 곧은 구간 통로는 앞 밴드와 줄이 맞는다
      const L = lines[band.rowFrom];
      const bandCuts = cuts.map((us) => us.flatMap((u, j) => {
        if (j === 0) return [u];
        const A = lenAt(L, us[j - 1]), B = lenAt(L, u);
        const m = Math.max(1, Math.round((B - A) / tier.sectionWidth + 0.3)); // 1.2배 넘게 넓어지면 나눈다
        return Array.from({ length: m }, (_, i) => (i === m - 1 ? u : uAtLen(L, A + ((B - A) * (i + 1)) / m)));
      }));
      band.aisles = bandCuts.flatMap((us) => us.slice(1, -1).map((u) => tAtU(c, u)));
      const made = [];
      for (const us of bandCuts) {
        for (let j = 0; j + 1 < us.length; j++) {
          const u0 = us[j], u1 = us[j + 1];
          const first = seats.length / 4;
          const rows = [];
          let sx = 0, sy = 0, sz = 0;
          for (let r = band.rowFrom; r <= band.rowTo; r++) {
            const L = lines[r], d = dRow(r), y = yRow(r);
            const a0 = lenAt(L, u0) + EDGE, a1 = lenAt(L, u1) - EDGE;
            const m = a1 >= a0 ? Math.floor((a1 - a0) / SEAT + 1e-9) + 1 : 0;
            const start = (a0 + a1) / 2 - ((m - 1) * SEAT) / 2;
            for (let q = 0; q < m; q++) {
              const u = uAtLen(L, start + q * SEAT), p = at(c, u, d), ys = y + (liftAt(tier, tAtU(c, u)) * r) / (n - 1);
              seats.push(p.x, ys, p.z, yawOf(-p.nx, -p.nz));
              sx += p.x; sy += ys; sz += p.z;
            }
            rows.push(m);
          }
          const count = seats.length / 4 - first;
          if (!count) continue;
          const t0 = tAtU(c, u0), t1 = tAtU(c, u1);
          // 윤곽: 앞 가장자리(통로 쪽 0.6m 안) → 뒤 가장자리 거꾸로
          const edge = (L, d) => {
            const v0 = uAtLen(L, lenAt(L, u0) + AISLE / 2), v1 = uAtLen(L, lenAt(L, u1) - AISLE / 2);
            const pts = [v0];
            for (let i = Math.floor(v0) + 1; i < v1; i++) pts.push(i);
            pts.push(v1);
            return pts.map((u) => { const p = at(c, u, d); return [p.x, p.z]; });
          };
          made.push([{
            kind: 'seats',
            zoneId: zoneFor(data, tier, b, (t0 + t1) / 2),
            area: areaName(tier.curve, (t0 + t1) / 2),
            tierLabel: tier.tierLabel,
            rows,
            seatCount: count,
            firstSeatIndex: first,
            center: [sx / count, sy / count, sz / count],
            outline: [...edge(lf, band.d[0]), ...edge(lb, band.d[1]).reverse()],
          }, { tier: tier.id, band: b, curve: tier.curve, t: [t0, t1], d: band.d, y: band.y }]);
        }
      }
      const ids = sectionIds(tier.levels[b], tier.curve === 'infield', made.map(([, { t }]) => (t[0] + t[1]) / 2));
      made.forEach(([sec, shape], i) => {
        const id = ids[i];
        sections.push({ id, label: id, ...sec });
        shapes[id] = shape;
      });
    });

    const last = bands[bands.length - 1];
    const back = { d: last.d[1], y: last.y[1] };
    tiers.push({
      id: tier.id,
      tierLabel: tier.tierLabel,
      curve: tier.curve,
      rows: n,
      rowDepth: tier.rowDepth,
      rise,
      spans,
      bands,
      crossAisles: starts.slice(1).map((r) => ({ d: [dRow(r - 1) + tier.rowDepth / 2, dRow(r) - tier.rowDepth / 2], y: yRow(r - 1) })),
      back,
      canopy: tier.canopy
        ? { t: tier.canopy.span ?? tier.span, d: [back.d - tier.canopy.depth, back.d + 1], y: back.y + 4 }
        : null,
    });
  });
  return { seats, sections, shapes, tiers };
}

// 볼록 껍질(monotone chain) — 돔 테두리
function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  for (const q of p.reverse()) {
    while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop();
    hi.push(q);
  }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}

// 폴 옆을 잇는 단(poleEnd.seats): 1층 끝과 외야 끝을 매끈하게 잇는 곡선(`fill0/1`, t=0 이 1층 쪽) 위에 두 스탠드의 줄을 그대로 이어 간다 — 1층 줄 두 토막(폴 쪽은 뒷줄이 짧다)과 외야 줄 한 토막(level 이면 외야 토막 없이 1층 줄이 외야 끝까지).
// 좌석표에 없는 의자라 구역도 번호도 없다: sections 에 넣지 않고 자리(seats)와 층 꼴(tiers)만 돌려준다
function fillCorner(data, curves, c, lower, out) {
  const P = (curve, t, d = 0) => at(curves[curve], uAtT(curves[curve], t), d), name = `fill${c.e}`, T = [0, 1].map((k) => data.tiers.find((x) => x.id === [lower, out][k].id));
  const cv = (curves[name] = joinCurve(P('infield', c.infield), P('outfield', c.outfield)));
  const wall = [...Array.from({ length: 9 }, (_, i) => P('infield', c.infield + ((c.e - c.infield) * i) / 8)), ...Array.from({ length: 41 }, (_, i) => P('outfield', c.e + ((c.outfield - c.e) * i) / 40))];
  // 이 구간에서 담장이 곡선 뒤로 가장 깊이 들어온 거리
  const deep = (t0, t1) => {
    let m = 0;
    for (let k = 0; k <= 20; k++) {
      const p = P(name, t0 + ((t1 - t0) * k) / 20);
      for (let i = 0; i + 1 < wall.length; i++) {
        const a = wall[i], ex = wall[i + 1].x - a.x, ez = wall[i + 1].z - a.z, den = p.nx * ez - p.nz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const d = ((a.x - p.x) * ez - (a.z - p.z) * ex) / den, v = ((a.x - p.x) * p.nz - (a.z - p.z) * p.nx) / den;
        if (v >= 0 && v <= 1 && d < 8) m = Math.max(m, d);
      }
    }
    return m;
  };
  const pole = P('outfield', c.e), mid = data.poleEnd.level ? 1 : cv.t[cv.x.reduce((b, x, i) => (Math.hypot(x - pole.x, cv.z[i] - pole.z) < Math.hypot(cv.x[b] - pole.x, cv.z[b] - pole.z) ? i : b), 0)];
  const made = [[0, mid / 2, 0, Math.round(lower.rows * data.poleEnd.seats[c.e])], [mid / 2, mid, 0, Math.round(lower.rows * data.poleEnd.seats[c.e] * 0.64)], [mid, 1, 1, out.rows]].filter(([t0, t1]) => t1 > t0).map(([t0, t1, k, last]) => {
    const tier = T[k], skip = Math.max(0, Math.ceil((deep(t0, t1) + 0.5 - (tier.offset - tier.rowDepth / 2)) / tier.rowDepth));
    return layout({ ...data, tiers: [{ ...tier, id: `${name}-${t0 ? (k ? 'c' : 'b') : 'a'}`, curve: name, span: [t0, t1], gaps: [], canopy: null, lift: null, sectionWidth: 7, levels: [name, name, name],
      offset: tier.offset + skip * tier.rowDepth, baseY: tier.baseY + skip * tier.rowDepth * Math.tan(tier.rake * D2R), rowBands: tier.rowBands.map((b) => b - skip) }] }, curves, [last - skip]);
  });
  return made.map((m, k) => ({ like: k < 2 ? lower.id : out.id, at: k < 2 ? c.infield : c.outfield, tier: { ...m.tiers[0], fill: true, rim: k === 2 }, seats: m.seats, sections: m.sections, shapes: m.shapes }));
}

export function buildBallpark(data) {
  const f = data.field;
  const curves = { infield: infieldCurve(f, data.foul), outfield: outfieldCurve(f) };

  // 좌석 수 맞추기: capacity ±3% 에 들 때까지 층별 열 수를 같은 비율로(층마다 최소 6열)
  let rowsList = data.tiers.map((t) => t.rows);
  let lay = layout(data, curves, rowsList);
  for (let i = 0; i < 12 && Math.abs(lay.seats.length / 4 / data.capacity - 1) > 0.03; i++) {
    const ratio = data.capacity / (lay.seats.length / 4);
    rowsList = rowsList.map((r) => Math.max(6, Math.round(r * ratio)));
    lay = layout(data, curves, rowsList);
  }

  const seatBuffer = new Float32Array(lay.seats);
  const seatCount = seatBuffer.length / 4;
  const sectionById = Object.fromEntries(lay.sections.map((s) => [s.id, s]));
  const rowStart = new Map(lay.sections.map((s) => {
    const a = [0];
    for (const m of s.rows) a.push(a[a.length - 1] + m);
    return [s.id, a];
  }));
  const seatIndex = (id, row, seat) => {
    const s = sectionById[id];
    if (!s || s.kind !== 'seats' || !(row >= 0 && row < s.rows.length) || !(seat >= 0 && seat < s.rows[row])) return -1;
    return s.firstSeatIndex + rowStart.get(id)[row] + Math.floor(seat);
  };

  const pointAt = (name, t, d = 0) => at(curves[name], uAtT(curves[name], t), d);

  // 담장 높이(표본마다)
  const of = curves.outfield;
  const fenceH = new Float64Array(of.x.length).fill(f.fenceHeight);
  for (let i = 0; i < fenceH.length; i++) {
    const deg = Math.atan2(of.x[i], -of.z[i]) / D2R;
    for (const w of f.highWalls) if (deg >= w.from && deg <= w.to) fenceH[i] = w.height;
  }
  const maxFence = Math.max(...fenceH);
  const nearestT = (c, x, z) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < c.x.length; i++) {
      const dd = (c.x[i] - x) ** 2 + (c.z[i] - z) ** 2;
      if (dd < bd) { bd = dd; best = i; }
    }
    return c.t[best];
  };

  const topSeatY = lay.tiers.reduce((m, t) => Math.max(m, t.back.y), 0);
  const lawns = (data.lawns ?? []).map((l) => ({
    curve: l.curve, t: l.span, d: [l.offset, l.offset + l.depth], y: [l.baseY, l.baseY + l.depth * Math.tan(l.rake * D2R)],
  }));
  // t 자리에서 가장 바깥 스탠드(층·잔디석)의 뒤 가장자리 거리와 높이(gaps 는 무시)
  const stands = [
    ...lay.tiers.map((x) => ({ curve: x.curve, t: [Math.min(...x.spans.map((s) => s[0])), Math.max(...x.spans.map((s) => s[1]))], d: x.back.d, y: x.back.y })),
    ...lawns.map((l) => ({ curve: l.curve, t: l.t, d: l.d[1], y: l.y[1] })),
  ];
  const outerBack = (curve, t) => stands
    .filter((x) => x.curve === curve && t >= x.t[0] && t <= x.t[1])
    .reduce((m, x) => ({ d: Math.max(m.d, x.d), y: Math.max(m.y, x.y) }), { d: 3, y: 0 });

  const sb = data.scoreboard;
  const sbBack = outerBack('outfield', sb.at);
  const sbP = pointAt('outfield', sb.at, sbBack.d + 4);
  const scoreboard = { x: sbP.x, z: sbP.z, y: sb.y ?? Math.max(sbBack.y + 2, 6), width: sb.width, height: sb.height, yaw: yawOf(-sbP.nx, -sbP.nz) };

  // 조명탑: 데이터가 자리(at)를 적었으면 그 자리, 아니면 내야 뒤 둘(3루·1루), 나머지는 외야 뒤에 고르게. 전광판 폭 안에 들면 전광판 뒤로 민다
  const lightSpots = data.lights.at ?? (data.lights.count
    ? [['infield', 0.22], ['infield', 0.78], ...Array.from({ length: data.lights.count - 2 }, (_, k) => ['outfield', (k + 0.5) / (data.lights.count - 2)])]
    : []);
  const lights = lightSpots.map(([curve, t]) => {
    let p = pointAt(curve, t, outerBack(curve, t).d + 6);
    const along = Math.abs((p.x - scoreboard.x) * Math.cos(scoreboard.yaw) - (p.z - scoreboard.z) * Math.sin(scoreboard.yaw));
    if (curve === 'outfield' && along < sb.width / 2 + 4) p = pointAt(curve, t, sbBack.d + 12);
    return { x: p.x, z: p.z, height: topSeatY + 22, yaw: yawOf(-p.x, -50 - p.z) };
  });

  // 더그아웃: 파울라인 12~30m(또는 data.dugout) 옆, 내야 앞선에 붙여 1m 낮게 판다
  const dugouts = ['3B', '1B'].map((base) => {
    const v = dir(base === '1B' ? 45 : -45);
    const [ta, tb] = (data.dugout ?? [12, 30]).map((r) => nearestT(curves.infield, ...mul(v, r)));
    return { base, home: base === data.homeDugout, t: [Math.min(ta, tb), Math.max(ta, tb)], d: [0, 3], y: [-1, 1] };
  });

  let backscreen = null;
  for (const tier of lay.tiers.filter((x) => x.curve === 'outfield')) {
    const g = data.tiers.find((x) => x.id === tier.id).gaps.find(([a, b]) => a <= 0.5 && b >= 0.5);
    if (g) { backscreen = { t: g, d: [0.3, tier.back.d], y: tier.back.y }; break; }
  }

  // 곡선 위 (t, d) 자리에서 높이 y 인 점을 얼마나 올릴지: 첫 줄 앞은 0, 첫 줄 바닥에서 끝 줄 바닥까지 비례로 늘고 그 위(뒷벽 · 테 · 외벽 꼭대기)는 통째로 오른다. lift 없는 층은 0
  const lifted = data.tiers.flatMap((tier, i) => (tier.lift ? [{ tier, first: lay.tiers[i].bands[0], back: lay.tiers[i].back }] : []));
  const lift = (curve, t, d, y) => {
    const l = lifted.find((x) => x.tier.curve === curve);
    if (!l || d < l.first.d[0] + 1e-6 || y <= l.first.y[0]) return 0;
    return liftAt(l.tier, t) * Math.min(1, (y - l.first.y[0]) / (l.back.y - l.first.y[0]));
  };

  const geo = {
    pointAt,
    lift,
    curves,
    fence: { h: fenceH, style: f.fenceStyle },
    foulPoles: [-45, 45].map((deg) => {
      const r = deg < 0 ? f.left : f.right;
      return { x: dir(deg)[0] * r, z: dir(deg)[1] * r, height: maxFence + 20 };
    }),
    distanceMarkers: FENCE_DEG.map((deg, i) => {
      const r = fenceR(f)[i];
      const [x, z] = mul(dir(deg), r);
      return { x, z, t: nearestT(of, x, z), label: String(r) };
    }),
    turf: f.turf,
    tiers: lay.tiers,
    sections: lay.shapes,
    lawns,
    backscreen,
    scoreboard,
    lights,
    dugouts,
    dome: null,
  };

  // 폴 옆 이음: 3루 쪽(e 0, t=0 끝)과 1루 쪽(e 1, t=1 끝)
  if (data.join) {
    const inner = lay.tiers.filter((x) => x.curve === 'infield').sort((a, b) => a.back.d - b.back.d), up = inner[inner.length - 1], of = lay.tiers.find((x) => x.curve === 'outfield');
    geo.joins = [0, 1].map((e) => {
      const end = (t) => (e ? t.spans[t.spans.length - 1][1] : t.spans[0][0]), curve = `join${e}`, merge = end(of) + (e ? -0.1 : 0.1);
      curves[curve] = joinCurve(pointAt('infield', end(up), up.back.d), pointAt('outfield', merge, of.back.d));
      return { curve, upper: end(up), lower: end(inner[0]), outfield: end(of), merge };
    });
  } else {
    // 나머지 구장: 폴 옆 빈터를 막는 바닥의 뒤 가장자리 — 1층 끝과 외야 끝의 뒷줄 자리를 잇는다
    const lower = lay.tiers.filter((x) => x.curve === 'infield').sort((a, b) => a.back.d - b.back.d)[0], of = lay.tiers.filter((x) => x.curve === 'outfield');
    geo.corners = [0, 1].map((e) => {
      const end = (t) => (e ? t.spans[t.spans.length - 1][1] : t.spans[0][0]), curve = `corner${e}`, out = of.reduce((m, t) => ((e ? end(t) > end(m) : end(t) < end(m)) ? t : m)); // 외야가 좌우 두 층으로 갈린 구장은 그 쪽 폴에 가까운 층
      curves[curve] = joinCurve(pointAt('infield', end(lower), lower.back.d), pointAt('outfield', end(out), out.back.d));
      const c = { curve, e, infield: end(lower), outfield: end(out), tier: out.id, fill: null };
      if (data.poleEnd?.seats?.[e]) c.fill = fillCorner(data, curves, c, lower, out);
      if (c.fill) curves[`rim${e}`] = joinCurve(pointAt('infield', c.infield, lower.back.d), pointAt('outfield', c.outfield, out.back.d + 8)); // 이은 토막 뒤 통로의 바깥 난간 — 토막마다 줄 수가 달라 꺾이는 뒷선을 1층 뒷벽에서 외야 테 바깥까지 한 선으로 감싼다
      return c;
    });
  }

  // 경계 상자: 좌석·담장·조명·전광판·지붕
  const min = [Infinity, 0, Infinity], max = [-Infinity, 0, -Infinity];
  const grow = (x, y, z) => {
    if (x < min[0]) min[0] = x; if (x > max[0]) max[0] = x;
    if (y < min[1]) min[1] = y; if (y > max[1]) max[1] = y;
    if (z < min[2]) min[2] = z; if (z > max[2]) max[2] = z;
  };
  for (let i = 0; i < seatBuffer.length; i += 4) grow(seatBuffer[i], seatBuffer[i + 1], seatBuffer[i + 2]);
  for (let i = 0; i < of.x.length; i++) grow(of.x[i], fenceH[i], of.z[i]);
  for (const l of lights) grow(l.x, l.height, l.z);
  grow(scoreboard.x, scoreboard.y + scoreboard.height, scoreboard.z);
  for (const t of lay.tiers) if (t.canopy) max[1] = Math.max(max[1], t.canopy.y);

  if (data.dome) {
    const pts = [];
    for (const t of lay.tiers) {
      for (let k = 0; k <= 60; k++) {
        const p = pointAt(t.curve, k / 60, t.back.d + 2);
        pts.push([p.x, p.z]);
      }
    }
    geo.dome = { rim: hull(pts), rimY: topSeatY + 8, apexY: data.domeApex ?? 60 };
    for (const [x, z] of geo.dome.rim) grow(x, geo.dome.rimY, z);
    grow(0, geo.dome.apexY, 0);
  }

  return {
    id: data.id,
    kind: 'ballpark',
    data,
    zones: data.zones,
    sections: lay.sections,
    sectionById,
    seatCount,
    focus: FOCUS,
    bounds: { min, max },
    seatPosition(id, row, seat) {
      const i = seatIndex(id, row, seat);
      return i < 0 ? null : [seatBuffer[i * 4], seatBuffer[i * 4 + 1], seatBuffer[i * 4 + 2]];
    },
    seatFacing(id, row, seat) {
      const i = seatIndex(id, row, seat);
      return i < 0 ? null : [Math.sin(seatBuffer[i * 4 + 3]), Math.cos(seatBuffer[i * 4 + 3])];
    },
    seatBuffer,
    geo,
  };
}
