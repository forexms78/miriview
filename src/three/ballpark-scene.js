// 야구장 장면 — SPEC.md 5절. 모양은 model.geo(src/model/ballpark.js 맨 위 주석)만으로 짓는다.
// 돌려주는 것의 모양은 stage.js 맨 위 주석이 정본이다. 캔버스 그림(색 지도·글자)은 ballpark-paint.js.
//
// 그리는 법 — 실제 형상에 실제 조명(three 의 표준 재질 · 스포트 · 그림자). 밝기를 그림에 굽지 않는다(예외는 맨 아래 줄)
//   형상   스탠드는 줄마다 디딤판+챌판 계단, 좌석은 전부 인스턴스 의자(앉는 판+등받이), 통로는 반 단 계단, 출입구 상자,
//          층 앞 난간, 층 사이 불 켜진 유리 방 띠, 지붕(짙은 색유리 판 + 처마 선 + 밑면 + 트러스 + 등 기구),
//          맨 뒷줄 뒤의 두꺼운 테(RIM) + 안쪽 모서리 빛 선, 외벽(세로 리브가 있는 어두운 판 + 흰 점선 조명 띠 세 줄 + 어두운 유리 + 출입문),
//          조명탑 격자, 광장(포장면 · 두 줄 가로등 · 깃대) + 둘레 도로와 표지등, 도시 건물 상자
//   조명   경기장의 밤 — 주광은 조명탑 자리에서 그라운드를 겨눈 스포트(TOWER, 여섯 기까지 · 1루 쪽이 세다). 그라운드가 가장 밝고 스탠드는 맞은편 탑 빛을 비스듬히 받는다
//          + 아주 약한 달빛(방향광, 그림자 없음) + 남색 반구광(HEMI). 모드마다 세기가 다르다(DIM · HEMI · DOWN · AREA · GLOW — 구역 보기는 탑을 거의 끄고 지붕 기구 빛만 남긴다)
//          구역·좌석 보기에서는 wallSpot(가장 가까운 지붕 기구 → 뒷벽) · areaSpot(보는 자리 둘레 좌석 줄) · downLight(곧게 내려오는 옅은 빛)이 켜진다
//   그림자 탑 스포트 가운데 둘만(2048²). 가까이 보는 모드에서는 그 자리를 마주 보는 탑 둘로 바꿔 꽂는다(aim — 빛 개수는 그대로라 셰이더를 다시 짓지 않는다). 바꿀 때마다 shadowDirty
//   발광   빛이 나오는 자리에만 — 조명탑 램프, 지붕 기구 렌즈, 외벽 조명 띠, 전광판·띠 전광판, 출입구 안쪽, 방 안벽, 가로등 머리, 도시 창
//   좌석 강조  좌석마다 (구역 번호, 상태) 속성 + 구역 조회 텍스처(r 가리킴 · g 열린 구역 · b 등급)로 꼭짓점 셰이더에서 색을 정한다
//   low    그림자·GTAO 가 없다 — 지붕 밑 줄과 의자 면에 꼭짓점 색으로 어둠을 굽고, 의자는 세 면, 도시 건물은 고리 한 겹만 세운다
//   아직 그림(무늬)인 것  그라운드의 선·흙·깎은 결(색 지도), 깎은 결은 좌석 시야에서만 셰이더로 진하게(uMow), 광장·도로의 포장 얼룩·줄눈·가로등과 출입문 빛 웅덩이·경기장 그림자(발광 지도 한 장), 지붕 밑 뒷벽의 기구 빛 자국(가산 판),
//          전체 보기 좌석·통로 계단의 자체 발광(uGlow — 빛을 마주 보는 쪽이 ±10% 밝다, uKey), 구역 보기의 윗줄 밝기 경사(uLamp — 지붕 기구 높이 기준),
//          가까운 좌석 어둠과 발광 끔(카메라에서 25~90m — 거리로 정해, 좌석에서 날아오르는 첫 프레임에 앞 좌석이 하얗게 타지 않는다. 가까이 보는 동안과 나가는 비행에만 걸고 전체 보기에 도착하면 푼다, uGate), 돔 천장 등 고리와 안쪽 벽의 빛(uLit), 담장 패드 무늬, 방 안벽 밝기, 도시 창 불빛 대시
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvas2d, texture, glowTexture, glowPoints, random, disposeTree } from './util.js';
import { drawGround, drawBoard, drawRibbon, drawWord, paint, padTexture, roomTexture, lampTexture, NUM } from './ballpark-paint.js';

const D2R = Math.PI / 180;
const color = (hex) => new THREE.Color(hex);
const gray = (v) => new THREE.Color(v, v, v);
// 프로필 선분 종류 → [모으는 메시, 색(알베도)]. 밤이라 콘크리트는 어두운 남회색, 빛 웅덩이를 받는 판과 통로만 밝다
const KIND = {
  tread: ['conc', color('#161c28')], riser: ['conc', color('#0f141d')], walk: ['conc', color('#222a3a')],
  treadShade: ['conc', color('#0b0e15')], riserShade: ['conc', color('#07090e')],
  wall: ['conc', color('#1b2231')], cap: ['conc', color('#1a2030')], parapet: ['conc', color('#171c2a')],
  panel: ['conc', color('#343d52')], slab: ['conc', color('#465168')], box: ['conc', color('#151b27')],
  end: ['conc', color('#222a3a')], lawn: ['conc', color('#1d7d48')], screen: ['conc', color('#06090e')],
  dugout: ['conc', color('#04060a')], rimtop: ['conc', color('#10151f')], column: ['conc', color('#2a344c')], facade: ['conc', color('#1a2238')],
  roofTop: ['roofTop', gray(1)], purlin: ['truss', color('#6a7690')],
  beam: ['steel', color('#6a7690')], rail: ['steel', color('#4a546c')], roofUnder: ['steel', color('#2a3448')], mast: ['steel', color('#4a5670')],
  pad: ['pad', gray(1)], ribbon: ['ribbon', gray(1)], room: ['room', gray(1)], net: ['net', gray(1)],
  strip: ['glow', new THREE.Color(1.5, 1.62, 1.9)],
};
const LINE = KIND.strip[1].clone().multiplyScalar(3), HALO = KIND.strip[1].clone().multiplyScalar(0.17), RIM_LINE = KIND.strip[1].clone().multiplyScalar(0.35), AISLE = color('#8f9ab2'), AISLE_RISER = color('#3a4560'), LENS = new THREE.Color(2.6, 2.8, 3.2), DOOR = new THREE.Color(0.85, 0.92, 1.1), DOOR_LOW = new THREE.Color(0.13, 0.16, 0.23);
// 좌석 색(알베도) — 파랑 한 계열. 강조 색은 셰이더 상수
const SEAT = {
  word: color('#e6f0ff'), openFree: color('#00b4f5'), openSold: color('#004e83'), hover: color('#3fd8ff'),
  mine: color('#ffb238'), white: color('#ffffff'),
};
const SIDE = [Math.cos(12 * D2R), Math.sin(12 * D2R)]; // 구역 보기에서 카메라가 정면에서 비끼는 각
const PERIOD = { ribbon: 0.95 * 64, room: 25.6, net: 0.8, pad: 48 };
const RIM = 8; // 가장 바깥 층의 뒷벽 윗면 폭 — 위에서 보면 그릇을 두르는 두꺼운 어두운 테
const WALL = 1.1; // 층 뒷벽 높이(끝 열 바닥에서)
const ROOM = 2.4; // 층 사이 방 깊이
const ROOF_LIFT = 2.5; // 지붕을 모델 값보다 이만큼 올려 뒷벽에 빛 웅덩이가 떨어질 자리를 둔다

// ---- 면 모으기 ----

function mesher() {
  const p = [], n = [], c = [], uv = [];
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), cr = new THREE.Vector3();
  return {
    // 사각형 a-b-c-d(둘레 순서). 법선 na~nd 쪽이 앞면이 되게 감김을 맞춘다
    quad(a, b, cc, d, na, nb, nc, nd, col, uvs) {
      e1.set(cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]);
      e2.set(d[0] - b[0], d[1] - b[1], d[2] - b[2]);
      cr.crossVectors(e1, e2);
      const flip = cr.x * (na[0] + nc[0]) + cr.y * (na[1] + nc[1]) + cr.z * (na[2] + nc[2]) < 0;
      const V = flip ? [a, d, cc, b] : [a, b, cc, d];
      const N = flip ? [na, nd, nc, nb] : [na, nb, nc, nd];
      const U = uvs && (flip ? [uvs[0], uvs[3], uvs[2], uvs[1]] : uvs);
      for (const i of [0, 1, 2, 0, 2, 3]) {
        p.push(V[i][0], V[i][1], V[i][2]);
        n.push(N[i][0], N[i][1], N[i][2]);
        c.push(col.r, col.g, col.b);
        uv.push(U ? U[i][0] : 0, U ? U[i][1] : 0);
      }
    },
    flat(a, b, cc, d, nrm, col, uvs) { this.quad(a, b, cc, d, nrm, nrm, nrm, nrm, col, uvs); },
    tri(a, b, cc, nrm, col) {
      e1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      e2.set(cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]);
      cr.crossVectors(e1, e2);
      const V = cr.x * nrm[0] + cr.y * nrm[1] + cr.z * nrm[2] < 0 ? [a, cc, b] : [a, b, cc];
      for (const v of V) {
        p.push(v[0], v[1], v[2]);
        n.push(nrm[0], nrm[1], nrm[2]);
        c.push(col.r, col.g, col.b);
        uv.push(0, 0);
      }
    },
    // 축에 나란한 상자(가운데 cx,cy,cz · 반 크기 hx,hy,hz)를 yaw 만큼 돌려 놓는다(상자의 +z 가 [sin yaw, cos yaw]). 아랫면은 뺀다
    box(cx, cy, cz, hx, hy, hz, yaw, col) {
      const cs = Math.cos(yaw), sn = Math.sin(yaw);
      const P = (x, y, z) => [cx + x * cs + z * sn, cy + y, cz - x * sn + z * cs];
      const N = (x, y, z) => [x * cs + z * sn, y, -x * sn + z * cs];
      const face = (a, b, cc, d, nn) => this.flat(P(...a), P(...b), P(...cc), P(...d), nn, col);
      for (const sx of [-1, 1]) face([sx * hx, -hy, -hz], [sx * hx, -hy, hz], [sx * hx, hy, hz], [sx * hx, hy, -hz], N(sx, 0, 0));
      for (const sz of [-1, 1]) face([-hx, -hy, sz * hz], [hx, -hy, sz * hz], [hx, hy, sz * hz], [-hx, hy, sz * hz], N(0, 0, sz));
      face([-hx, hy, -hz], [hx, hy, -hz], [hx, hy, hz], [-hx, hy, hz], [0, 1, 0]);
    },
    // a→b 를 잇는 네모 막대(굵기 w, 끝면 없음) — 트러스·난간·기둥
    beam(a, b, w, col) {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1;
      let s = Math.abs(d[1]) > 0.99 * l ? [1, 0, 0] : [d[2], 0, -d[0]];
      const sl = Math.hypot(...s);
      s = s.map((v) => v / sl);
      const u = [(s[1] * d[2] - s[2] * d[1]) / l, (s[2] * d[0] - s[0] * d[2]) / l, (s[0] * d[1] - s[1] * d[0]) / l];
      const off = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [0, 1, 2].map((k) => (s[k] * i + u[k] * j) * w / 2));
      for (let k = 0; k < 4; k++) {
        const o = off[k], q = off[(k + 1) % 4], nl = Math.hypot(o[0] + q[0], o[1] + q[1], o[2] + q[2]), nn = [0, 1, 2].map((i) => (o[i] + q[i]) / nl);
        const at = (v, e) => [v[0] + e[0], v[1] + e[1], v[2] + e[2]];
        this.flat(at(a, o), at(b, o), at(b, q), at(a, q), nn, col);
      }
    },
    get count() { return p.length / 3; },
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      return g;
    },
  };
}

// t0~t1 을 d 선 위 길이가 step(m) 안팎이 되게 나눈 t 들 — 홈 뒤 호처럼 바깥으로 갈수록 길어지는 곳에서도 고르게
function tSamples(g, curve, t0, t1, d, step) {
  const K = 300, L = [0];
  let prev = g.pointAt(curve, t0, d);
  for (let k = 1; k <= K; k++) {
    const q = g.pointAt(curve, t0 + ((t1 - t0) * k) / K, d);
    L.push(L[k - 1] + Math.hypot(q.x - prev.x, q.z - prev.z));
    prev = q;
  }
  const n = Math.max(2, Math.ceil(L[K] / step));
  const out = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const want = (L[K] * i) / n;
    while (j < K - 1 && L[j + 1] < want) j++;
    const f = L[j + 1] > L[j] ? (want - L[j]) / (L[j + 1] - L[j]) : 0;
    out.push(t0 + ((t1 - t0) * (j + Math.min(1, f))) / K);
  }
  return out;
}

// 그라운드에서 스탠드를 볼 때 t 가 커지는 쪽이 오른쪽이면 +1(글자를 왼쪽→오른쪽으로 읽히게 할 때 쓴다)
function readSign(g, curve, t) {
  const a = g.pointAt(curve, Math.max(0, t - 0.002), 0), b = g.pointAt(curve, Math.min(1, t + 0.002), 0);
  return (b.x - a.x) * -a.nz + (b.z - a.z) * a.nx < 0 ? -1 : 1;
}

// 프로필(선분 {a:[d,y], b:[d,y], kind, v, col, on}) 을 곡선 따라 ts 로 쓸어 면을 만든다.
// 법선은 선분의 진행 방향 왼쪽(위로 가면 그라운드 쪽, 아래로 가면 바깥쪽, 바깥으로 가면 위). on(k) 이 있으면 조각마다 색을 묻고 null 이면 건너뛴다(점선)
function sweep(M, g, curve, ts, segs) {
  const cols = new Map();
  const column = (d) => {
    if (cols.has(d)) return cols.get(d);
    const n = ts.length, o = { x: new Float32Array(n), z: new Float32Array(n), nx: new Float32Array(n), nz: new Float32Array(n), len: new Float32Array(n) };
    for (let k = 0; k < n; k++) {
      const q = g.pointAt(curve, ts[k], d);
      o.x[k] = q.x; o.z[k] = q.z; o.nx[k] = q.nx; o.nz[k] = q.nz;
      if (k) o.len[k] = o.len[k - 1] + Math.hypot(q.x - o.x[k - 1], q.z - o.z[k - 1]);
    }
    cols.set(d, o);
    return o;
  };
  const sgn = readSign(g, curve, ts[Math.floor(ts.length / 2)]);
  for (const s of segs) {
    const A = column(s.a[0]), B = column(s.b[0]);
    const dd = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], l = Math.hypot(dd, dy);
    if (l < 1e-6) continue;
    const pn = -dy / l, py = dd / l;
    const mesh = M[KIND[s.kind][0]], period = PERIOD[s.kind];
    const [v0, v1] = s.v ?? [0, 1];
    for (let k = 0; k + 1 < ts.length; k++) {
      const col = s.on ? s.on(k) : s.col ?? KIND[s.kind][1];
      if (!col) continue;
      const na = [A.nx[k] * pn, py, A.nz[k] * pn], nb = [A.nx[k + 1] * pn, py, A.nz[k + 1] * pn];
      const u0 = (sgn * A.len[k]) / period, u1 = (sgn * A.len[k + 1]) / period;
      const uvs = period && [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
      mesh.quad(
        [A.x[k], s.a[1], A.z[k]], [A.x[k + 1], s.a[1], A.z[k + 1]], [B.x[k + 1], s.b[1], B.z[k + 1]], [B.x[k], s.b[1], B.z[k]],
        na, nb, nb, na, col, uvs,
      );
    }
  }
}

// 네모 단면(가운데 d,y · 폭 w · 높이 h)의 네 선분 — 도리·난간처럼 곡선을 따라 도는 막대
const rect = (d, y, w, h, kind) => [
  { a: [d - w / 2, y + h / 2], b: [d + w / 2, y + h / 2], kind }, { a: [d + w / 2, y + h / 2], b: [d + w / 2, y - h / 2], kind },
  { a: [d + w / 2, y - h / 2], b: [d - w / 2, y - h / 2], kind }, { a: [d - w / 2, y - h / 2], b: [d - w / 2, y + h / 2], kind },
];

// 프로필 끝면(t 끝의 옆벽). 선분 a 점들을 이은 닫힌 다각형을 삼각형으로
function endCap(M, g, curve, t, outward, segs) {
  const pts = [segs[0].a, ...segs.map((s) => s.b)];
  const tris = THREE.ShapeUtils.triangulateShape(pts.map(([d, y]) => new THREE.Vector2(d, y)), []);
  const q0 = g.pointAt(curve, t, 0), q1 = g.pointAt(curve, Math.min(1, t + 1e-4), 0), q2 = g.pointAt(curve, Math.max(0, t - 1e-4), 0);
  let tx = q1.x - q2.x, tz = q1.z - q2.z;
  const tl = Math.hypot(tx, tz);
  if (tl < 1e-6) { tx = q0.nz; tz = -q0.nx; } else { tx /= tl; tz /= tl; } // 부채꼴 안(같은 자리 표본)에서는 법선을 돌려 쓴다 — 0 벡터 법선은 조명 계산에서 NaN 이 된다
  const nrm = [tx * outward, 0, tz * outward];
  const P = pts.map(([d, y]) => { const q = g.pointAt(curve, t, d); return [q.x, y, q.z]; });
  for (const [a, b, c] of tris) M.conc.tri(P[a], P[b], P[c], nrm, KIND.end[1]);
}

// 층 단면: 앞벽(패드 · 층 사이 방 · 띠 전광판) → 난간 벽 → 밴드마다 줄 단위 계단(챌판 + 디딤판. 밴드 사이는 평평한 가로 통로)
// → 뒷벽 → 뒷벽 윗면 → 바깥 벽
// innerTop·innerBack: 앞 층 뒷벽 윗면 높이와 자리(d) · ledge: 앞 층 위로 솟은 층이 앞벽을 내미는 폭 · outer: 뒤에 다른 층이 없으면 뒷벽 윗면을 RIM 폭으로 넓힌다
// shadeFrom: low 품질에서 이 d 뒤의 줄은 지붕 그늘 색으로(그림자 지도가 없을 때 대신하는 어둠)
// 돌려주는 선분 배열에 방이 있으면 .room = {d:[앞, 안], y:[바닥, 천장]}, 바깥 벽 자리 .out, 뒷벽 윗면 높이 .top
function tierProfile(tier, innerTop, innerBack, ribbon, pad, ledge, outer, shadeFrom) {
  const segs = [];
  let cur;
  const to = (d, y, kind, v) => { segs.push({ a: cur, b: [d, y], kind, v }); cur = [d, y]; };
  const b0 = tier.bands[0], d0 = b0.d[0], fw = d0 - 0.3, top0 = b0.y[0] + 0.75;
  const rib = ribbon ? b0.y[0] - 0.25 : top0;
  if (innerTop != null && rib - innerTop > 0.8) {
    const ly = b0.y[0] - 0.3, face = fw - ledge, roomTop = ribbon ? ly - 1 : ly;
    // 앞 층 뒷벽에서 여기까지 콘코스 바닥으로 메운다 — 층 사이가 틈이 아니라 한 덩어리 건물이 된다
    cur = [Math.min(innerBack + 0.5, face), 0];
    to(cur[0], innerTop, 'wall');
    if (roomTop - innerTop >= 0.8) {
      const deep = roomTop - innerTop >= 2 ? ROOM : 0.25; // 층 사이가 낮으면 방 대신 얕게 들인 불 켜진 유리 띠(칸막이 없음)
      to(face + deep, innerTop, 'walk');
      to(face + deep, roomTop, 'room', [0, 1]);
      to(face, roomTop, 'wall');
      if (deep === ROOM) segs.room = { d: [face, face + ROOM], y: [innerTop, roomTop] };
    } else {
      if (cur[0] < face) to(face, innerTop, 'walk');
      to(face, roomTop, 'wall');
    }
    if (ribbon) to(face, ly, 'ribbon');
    to(fw, ly, 'rimtop');
    to(fw, top0, 'wall');
  } else {
    cur = [fw, 0];
    to(fw, rib, pad ? 'pad' : 'wall');
    if (rib < top0) to(fw, top0, 'ribbon');
  }
  to(d0, top0, 'parapet');
  tier.bands.forEach((band, b) => {
    if (b) to(band.d[0], cur[1], 'walk');
    for (let r = band.rowFrom; r <= band.rowTo; r++) {
      const k = r - band.rowFrom, d = band.d[0] + k * tier.rowDepth, shade = d + 0.1 >= shadeFrom ? 'Shade' : '';
      to(d, band.y[0] + k * tier.rise, 'riser' + shade);
      to(d + tier.rowDepth, cur[1], 'tread' + shade);
    }
  });
  const top = cur[1] + WALL, back = cur[0], out = back + (outer ? RIM : 0.5);
  to(back, top, 'wall');
  to(out, top, outer ? 'rimtop' : 'cap');
  to(out, 0, 'wall');
  segs.out = out;
  segs.top = top;
  return segs;
}

// 의자 치수(좌석이 보는 쪽이 +z) — chairGeometry 가 이대로 짓고, 좌석 집기의 상자(CHAIR)도 여기서 나온다
const SEAT_W = 0.21, PAN = [0.38, 0.45, -0.15, 0.24], BACK = [0.42, 0.88, -0.08, 0.09]; // 반폭 · 판 [아래, 위 높이, 뒤, 앞 끝] · 등받이 [아래, 위 높이, 위쪽이 뒤로 물러난 양, 두께]
// 좌석 집기(pickSeat)가 쓰는 상자 [x 반폭, y 아래, y 위, z 뒤, z 앞, 위로 1m 에 z 가 밀리는 양]: 판과 기운 등받이
const CHAIR = [[SEAT_W, ...PAN, 0], [SEAT_W, BACK[0], BACK[1], PAN[2] - BACK[3], PAN[2], BACK[2] / (BACK[1] - BACK[0])]];
const CELL = [[0.25, 0, BACK[1], -0.32, PAN[3], 0]]; // 좌석 칸: 옆자리까지 절반씩(좌석 간격 0.5m), 바닥부터 등받이 위까지

// 의자 한 개(+Z 를 본다): 앉는 판 + 뒤로 기운 등받이(20삼각형). low 는 판 윗면·등받이 앞면·윗면 세 장(6삼각형, 양면 재질).
// 면마다 밝기를 꼭짓점 색으로 조금 굽는다(판 밑·등받이 뒤가 한 단 어둡다) — low 에서는 이것이 그림자를 대신한다
function chairGeometry(low) {
  const M = mesher(), W = SEAT_W;
  const n = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
  const quad = (a, b, c, d, nrm, v) => M.flat(a, b, c, d, nrm, gray(v));
  const [y0, y1, z0, z1] = PAN, [bb, bt, ft, th] = BACK;
  const fb = z0, fu = fb + ft, nf = n(0, -ft, bt - bb);
  quad([-W, y1, z0], [W, y1, z0], [W, y1, z1], [-W, y1, z1], [0, 1, 0], low ? 0.8 : 1);
  quad([-W, bb, fb], [W, bb, fb], [W, bt, fu], [-W, bt, fu], nf, 1);
  quad([-W, bt, fu], [W, bt, fu], [W, bt, fu - th], [-W, bt, fu - th], [0, 1, 0], 1);
  if (!low) {
    quad([-W, y0, z1], [W, y0, z1], [W, y1, z1], [-W, y1, z1], [0, 0, 1], 0.85);
    quad([-W, y0, z0], [W, y0, z0], [W, y0, z1], [-W, y0, z1], [0, -1, 0], 0.55);
    for (const sx of [-1, 1]) {
      const x = sx * W, ns = [sx, 0, 0];
      quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], ns, 0.8);
      quad([x, bb, fb], [x, bt, fu], [x, bt, fu - th], [x, bb, fb - th], ns, 0.8);
    }
    quad([-W, bb, fb - th], [W, bb, fb - th], [W, bt, fu - th], [-W, bt, fu - th], n(0, ft, -(bt - bb)), 0.75);
  }
  const g = M.geometry();
  g.deleteAttribute('uv');
  return g;
}

// 도시: 작은 창 불빛 무리(크기·모양·촘촘함이 제각각인 블록)가 푸른 점으로 깔리고, 길가의 밝은 흰 홑점이 드문드문 섞인다.
// 가까운 블록(900m 안)은 낮은 건물 상자 위에 불빛이 얹힌다(상자는 조명을 받아 어렴풋이 보이고 불빛에 높낮이를 준다).
// 동네마다 밀도가 달라 빈 어둠이 끼고, 멀어질수록 어둠에 묻힌다. clear(x, z) 가 참인 자리(광장·경기장)는 비운다. 아주 약하게 반짝인다
function cityLights(cx, cz, clear, low, px, glowTex) {
  const rnd = random(23), pos = [], col = [], aux = [], lone = [], loneCol = [], boxes = [];
  const cs = Math.cos(0.31), sn = Math.sin(0.31), smooth = THREE.MathUtils.smoothstep;
  const world = (x, z) => [cx + x * cs - z * sn, cz + x * sn + z * cs];
  const put = (x, y, z, b, size, warm) => {
    const [wx, wz] = world(x, z);
    if (clear(wx, wz)) return;
    const t = warm ? [1.0, 0.8, 0.55] : size ? [0.85, 0.95, 1.1] : [0.42, 0.68, 1.25]; // 블록 창 불빛은 청회색 — 번짐 문턱(1.3) 아래
    if (size) { lone.push(wx, y, wz); loneCol.push(t[0] * b, t[1] * b, t[2] * b); return; }
    pos.push(wx, y, wz);
    col.push(t[0] * b, t[1] * b, t[2] * b);
    aux.push(rnd() * 6.283);
  };
  // 동네 밀도(0~1): 240m 격자 난수를 부드럽게 이은 값
  const hash = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
  const patch = (x, z) => {
    const u = x / 240, v = z / 240, i = Math.floor(u), j = Math.floor(v), a = smooth(u - i, 0, 1), b = smooth(v - j, 0, 1);
    return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
  };
  // 세 겹: 가까이는 잘게, 멀수록 성기게 [안 반지름, 바깥 반지름, 칸]
  for (const [r0, r1, cell] of [[0, 900, 18], [900, 2200, 36], [2200, 5200, 80]]) {
    const n = Math.ceil(r1 / cell), k = Math.max(1, cell / 30);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const x = i * cell, z = j * cell, r = Math.hypot(x, z);
      if (r < r0 || r >= r1) continue;
      const dens = patch(x, z);
      if (rnd() > (0.7 + 0.3 * dens) * (low ? 0.6 : 1)) continue;
      const far = 1 - 0.6 * smooth(r, 500, 2600);
      const nx = 3 + Math.floor(rnd() * rnd() * 7), nz = 3 + Math.floor(rnd() * 4), sp = (2.3 + rnd() * 1.0) * k;
      const fill = 0.65 + rnd() * 0.35, lit = (0.7 + rnd() * 0.4) * far, ox = (rnd() - 0.5) * cell * 0.4, oz = (rnd() - 0.5) * cell * 0.4;
      // low 는 건물 상자를 고리 한 겹만(키를 높여 좌석 시야의 지평선 불빛 띠를 실루엣으로 가린다)
      const h = r1 !== 900 ? 0 : !low ? 4 + rnd() * rnd() * 34 : r > 280 && r < 460 ? 14 + rnd() * 30 : 0;
      if (h) { const [wx, wz] = world(x + ox - sp / 2, z + oz - sp * 0.625); if (!clear(wx, wz)) boxes.push(wx, wz, nx * sp, h, nz * sp * 1.25); }
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        if (rnd() < fill) put(x + ox + (a - nx / 2) * sp, h + 0.4, z + oz + (b - nz / 2) * sp * 1.25, (rnd() < 0.22 ? 1 + rnd() * 0.25 : 0.7 + rnd() * 0.3) * lit, 0, rnd() < 0.02);
      }
    }
  }
  // 홑점(둥근 흰 점): 가까울수록 많다
  for (let i = low ? 1200 : 2200; i > 0; i--) {
    const r = 120 + 4200 * rnd() ** 1.8, a = rnd() * 6.283;
    put(Math.sin(a) * r, 0.4, Math.cos(a) * r, (0.9 + rnd() * 0.7) * (1 - 0.6 * smooth(r, 400, 2600)), 1, rnd() < 0.1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 1));
  // 점 크기는 거리에 따라 줄되(세로 화면처럼 멀리서 보면 작아진다) 1.7~4px 안에 둔다
  // (three 의 점 크기는 화각을 셈하지 않는다 — size 6 이 전체 보기 거리에서 4px 남짓)
  // 점은 가로로 긴 대시(위아래 4분의 1 씩을 비운 무늬)
  const dash = paint(4, 4, (x) => { x.fillStyle = '#fff'; x.fillRect(0, 1, 4, 2); });
  dash.magFilter = dash.minFilter = THREE.NearestFilter;
  dash.generateMipmaps = false;
  const mat = new THREE.PointsMaterial({ size: 6, map: dash, vertexColors: true, transparent: true, depthWrite: false, fog: false });
  const time = { value: 0 }, gain = { value: 1 };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.uniforms.uCity = gain;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aux;\nuniform float uTime;\nuniform float uCity;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= (0.82 + 0.18 * sin(uTime * 1.7 + aux)) * uCity;')
      // 멀리 물러나 점이 최소 크기에 걸리면 그만큼 어둡게 — 화면이 불빛으로 덮이지 않는다
      .replace('#include <fog_vertex>', `#include <fog_vertex>\nvColor.rgb *= clamp(gl_PointSize / ${(2 * px).toFixed(2)}, 0.3, 1.0);\ngl_PointSize = clamp(gl_PointSize, ${(1.7 * px).toFixed(2)}, ${(4 * px).toFixed(2)});`);
  };
  const points = new THREE.Group();
  const single = glowPoints(lone, 3.2, new THREE.Color(1, 1, 1), glowTex);
  single.geometry.setAttribute('color', new THREE.Float32BufferAttribute(loneCol, 3));
  single.material.vertexColors = true;
  points.add(new THREE.Points(geo, mat), single);
  if (boxes.length) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0x070b14, emissive: 0x060c20, fog: false }), boxes.length / 5); // 땅과 같은 아주 어두운 남색으로 스스로 빛난다(순검정 덩어리가 되지 않게). 안개는 받지 않는다 — 좌석 시야의 푸른 거리 안개 속에서도 어두운 덩어리로 남는다)
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -0.31), v = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = 0; i < boxes.length; i += 5) mesh.setMatrixAt(i / 5, m4.compose(v.set(boxes[i], 0, boxes[i + 1]), q, s.set(boxes[i + 2], boxes[i + 3], boxes[i + 4])));
    points.add(mesh);
  }
  return { points, time, gain, single: single.material };
}

// 반사용 환경 그림(등장방형 64×32, 반정밀 실수): 밤하늘 그라데이션 + 빛이 오는 쪽의 밝은 얼룩. three 가 처음 쓸 때 PMREM 으로 바꾼다
function environmentMap(lights) {
  const W = 64, H = 32, data = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat, smooth = THREE.MathUtils.smoothstep;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const el = ((j + 0.5) / H - 0.5) * Math.PI, az = ((i + 0.5) / W - 0.5) * Math.PI * 2;
    const d = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
    const up = smooth(d[1], -0.05, 0.5), sky = d[1] > -0.05 ? 1 : 0.15;
    const c = [(0.018 - 0.015 * up) * sky, (0.036 - 0.03 * up) * sky, (0.1 - 0.075 * up) * sky];
    for (const l of lights) {
      const k = Math.max(0, d[0] * l.dir.x + d[1] * l.dir.y + d[2] * l.dir.z) ** 48 * l.intensity * 2.2;
      c[0] += k * 0.86; c[1] += k * 0.93; c[2] += k;
    }
    data.set([half(c[0]), half(c[1]), half(c[2]), half(1)], (j * W + i) * 4);
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const glsl = (c) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;

// 좌석 색 정하기(꼭짓점 셰이더, color_vertex 뒤): aSeat = (구역 번호, 상태 0 빈 · 1 팔림 · 2 내 좌석), uSecTex 한 줄 = 구역마다 (r 가리킴, g 열린 구역, b 등급 고르기)
const SEAT_VERT = `
{
  vec4 sp = texelFetch(uSecTex, ivec2(int(aSeat.x + 0.5), 0), 0);
  float sold = step(0.5, aSeat.y) * step(aSeat.y, 1.5), mine = step(1.5, aSeat.y), pick = step(abs(float(gl_InstanceID) - uSeat), 0.5);
  float face = color.g; // 면마다 구운 밝기
  vec3 c = vColor.rgb * (0.95 + 0.1 * fract(sin(aSeat.x * 12.9898) * 43758.5453)); // 구역마다 ±5% — 좌석 면이 한 장의 판으로 보이지 않게
  // 등급 고르기(어둡게·그대로·밝게), 앱이 걸어 둔 구역이 있으면 나머지를 한 단 어둡게, 구역 보기에서는 고르지 않은 구역을 가라앉힌다
  c *= (sp.b < 0.25 ? 0.3 : (sp.b > 0.75 ? 1.25 : 1.0)) * mix(1.0, 0.8, uRest * (1.0 - sp.r)) * mix(1.0, 0.8, uFocus * (1.0 - sp.g));
  c = mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))), 0.18 * uFocus * (1.0 - sp.g)); // 구역 보기: 고르지 않은 구역은 채도도 한 단 낮다
  c *= mix(1.0, 0.24, uFocus * (1.0 - sp.g) * step(0.4, instanceColor.r)); // 구역 보기: 고르지 않은 구역의 글자 좌석(흰 의자)은 고른 구역보다 밝지 않게 누른다 — 내려다보는 외야와 광주 내야 위층에서 글자가 화면 가운데에 크게 걸린다
  // 가까운 좌석(25m 안, 90m 까지 풀린다)은 그라운드보다 한참 어둡고 스스로 빛나지 않는다. 좌석 시야의 것이라 구역 보기에서는 끈다(uDim: 마지막으로 가까이 본 모드가 좌석 1 · 구역 0).
  // 거리로 거르는 것들은 가까이 보는 동안과 전체 보기로 날아 나가는 동안에만 건다(uGate 1 — 나가는 동안 그대로라 카메라가 아직 곁에 있을 때 값이 바뀌지 않는다).
  // 전체 보기에 도착하면 uGate 가 0 으로 풀린다 — 끝까지 확대하고 고도를 낮추면 카메라 쪽 스탠드가 90m 안에 들어오는데, 그 좌석도 어두워지지 않고 가리킨 구역 색도 온전하다
  // 좌석 시야(uNear)의 먼 스탠드는 탑 빛을 받아 파랗게 떠 좌석 글자가 읽힌다
  vec3 wp = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float dist = distance(wp, cameraPosition);
  // 구역 보기: 지붕 기구(uLamp = 가장 가까운 기구 높이, 그 빛이 켜진 만큼 — 지붕 없는 스탠드는 0)에 가까운 윗줄이 밝고 아래로 갈수록 어둡다
  c *= mix(1.0, clamp(1.3 - 0.05 * (uLamp.x - wp.y), 0.6, 1.3), uFocus * uLamp.y * (1.0 - sp.g));
  float far = mix(1.0, smoothstep(25.0, 90.0, dist), uGate), gate = uDim * uGate;
  c *= mix(1.0, 0.62, uDim * (1.0 - far));
  // 열린 구역의 좌석 상태 색은 5m 안에서는 안 입힌다(15m 부터 온전히 — 구역 보기 카메라는 그 구역에서 17m 넘게 떨어져 있다). 좌석에서 구역 보기로 물러나는 첫 프레임에 앞줄이 한꺼번에 빛나는 타일로 바뀌지 않는다
  float open = sp.g * smoothstep(5.0, 15.0, dist);
  // 가리킨 구역 색도 카메라 곁에서는 안 입힌다 — 좌석에서 전체 보기로 나가면 앱이 방금 본 구역을 곧바로 가리켜 두는데(setHover), 그 첫 프레임들에 둘레 의자가 통째로 밝은 청록으로 덮였다.
  // 좌석 시야와 거기서 나가는 동안(gate 1)은 25~90m 로 풀어 구역을 벗어난 뒤에 켜지고, 구역 보기와 도착한 전체 보기(gate 0)는 5~15m 라 이웃 구역·카메라 쪽 구역을 가리키는 것이 그대로다
  float hov = sp.r * smoothstep(mix(5.0, 25.0, gate), mix(15.0, 90.0, gate), dist);
  c = mix(c, mix(${glsl(SEAT.openFree)}, ${glsl(SEAT.openSold)}, sold) * face, open);
  c = mix(c, ${glsl(SEAT.hover)} * face, hov);
  c = mix(c, ${glsl(SEAT.mine)} * face, mine);
  c = mix(c, ${glsl(SEAT.white)} * face, pick);
  vColor.rgb = c;
  // 스스로 빛나는 몫: 가리킨 구역, 열린 구역의 빈 좌석, 내 좌석, 올린 좌석 — 그늘에서도 또렷하다
  vGlow = c * max(max(max((1.1 + 0.65 * uGlow) * hov, uGlow * far * (1.0 - 0.1 * clamp((instanceMatrix[3].x - uKey.x) * uKey.y, -1.0, 1.0)) / max(1.0, 1.7 * c.g)), open * mix(0.7, 0.12, sold)), max(0.7 * mine, 1.3 * pick)) + c * 0.1 * uNear * smoothstep(80.0, 160.0, dist);
}
`;

// 돔 껍질: 밖에서는 가장자리로 갈수록 진해지는 반투명 막과 가는 리브, 안에서는 어두운 천장과 조명 띠
const DOME_VERT = `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
  void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const DOME_FRAG = `uniform float uInside, uLit, uLamps; varying vec2 vUv; varying vec3 vN; varying vec3 vW;
  float line(float x, float w) { float d = abs(fract(x) - 0.5); return 1.0 - smoothstep(w, w + fwidth(x) * 1.2, 0.5 - d); }
  void main() {
    float f = max(0.0, 1.0 - abs(dot(normalize(vN), normalize(cameraPosition - vW)))); // 껍질을 정면으로 보는 화소에서 내적이 1 을 살짝 넘으면 pow 가 NaN 을 내고, 번짐이 그것을 화면만 한 검은 네모로 키운다
    float rib = max(line(vUv.x * 40.0, 0.007) * (1.0 - smoothstep(0.75, 0.97, vUv.y)), line(vUv.y * 7.0, 0.007));
    // 밖: 유리 같은 막 — 비스듬히 보이는 가장자리로 갈수록 진하고 밝다. 리브는 굵은 것만 아주 옅게
    float ribOut = max(line(vUv.x * 12.0, 0.004) * (1.0 - smoothstep(0.7, 0.95, vUv.y)), line(vUv.y * 3.0, 0.004));
    float sheen = pow(abs(dot(normalize(vN), normalize(vec3(-0.35, 0.8, 0.5)))), 18.0);
    vec3 outC = mix(vec3(0.05, 0.09, 0.2), vec3(0.3, 0.44, 0.74), pow(f, 1.4)) + vec3(0.35, 0.45, 0.65) * sheen;
    float outA = 0.07 + 0.86 * pow(f, 1.9) + ribOut * 0.05 + sheen * 0.22;
    float band = exp(-pow((vUv.y - 0.36) / 0.16, 2.0));
    vec3 inC = mix(vec3(0.02, 0.035, 0.075), vec3(0.09, 0.15, 0.3), band) + vec3(0.07, 0.1, 0.17) * rib;
    // 안에서 가까이 볼 때(uLit — 좌석 시야 1 · 구역 보기 0.6 · 전체 보기 0): 천장 등 고리(vUv.y 0.375, 등 uLamps 개) 둘레가 등마다 밝고,
    // 등이 아래를 겨누니 고리 위쪽은 꼭대기로 갈수록 밤처럼 가라앉는다. 전체 보기에서는 0 이라 밖에서 본 돔은 그대로다
    float dy = vUv.y - 0.375;
    inC *= 1.0 - uLit * 0.85 * smoothstep(0.39, 0.6, vUv.y);
    inC += uLit * vec3(0.09, 0.108, 0.144) * exp(-dy * dy / 0.004) * (0.6 + 0.4 * cos(vUv.x * 6.2832 * uLamps));
    gl_FragColor = mix(vec4(outC, outA), vec4(inC, 0.97), uInside);
  }`;

// ---- 장면 ----

// 화면 톤. 노출은 ACES 기준(조명 받은 면이 0.2~1, 발광체가 2 이상 — 블룸 문턱 1.3 을 발광체만 넘는다)
const LOOKS = {
  overview: { exposure: 0.9, bloom: [0.5, 0.55, 1.3], fog: ['#020611', 0.0005], contrast: 1.03, saturation: 1.2, tint: [0.8, 1.0, 1.1], vignette: 0.5, grain: 0.022, ao: [1, 3] },
  section: { exposure: 0.92, bloom: [0.6, 0.55, 1.3], fog: ['#030a1c', 0.002], contrast: 1.03, saturation: 1.05, tint: [0.8, 1.0, 1.08], vignette: 0.6, grain: 0.022, ao: [1, 1.2] },
  seat: { exposure: 1.18, bloom: [0.8, 0.7, 1.3], fog: ['#0e3a8a', 0.0033], contrast: 1.03, saturation: 1.25, tint: [0.8, 1.0, 1.12], vignette: 0.5, grain: 0.022, ao: [1, 1] },
};
// 모드마다 조명탑 세기 배수(구역 보기는 거의 끈다 — 지붕 기구의 빛 웅덩이와 고른 구역이 화면에서 가장 밝다)와 하늘 밝기
const DIM = { overview: 1, preview: 1, section: 0.05, seat: 0.75 };
const SKY = { overview: 0.4, preview: 0.4, section: 0.25, seat: 1 };
// 반구광(위에서 내려오는 남색 빛)과 좌석이 스스로 내는 빛(전체 보기에서 그릇 안이 환하다)
const HEMI = { overview: 0.16, preview: 0.16, section: 0.04, seat: 0.2 };
const GLOW = { overview: 1.7, preview: 1.7, section: 0, seat: 0 };
// 머리 위에서 곧게 내려오는 빛(좌석 윗면과 등받이 윗모서리만 밝고 줄 사이는 어둡다): DOWN 은 구장 전체에 옅게, AREA 는 보는 자리 둘레에만 앞쪽 위에서(areaSpot). 가까이 보는 모드에서만 켠다
const DOWN = { section: 0.12, seat: 0.2 };
const AREA = { section: 2.0, seat: 0.5 };
// 조명탑 스포트: 세기 · 원뿔 반각(도, 반그림자는 원뿔 전체) · 겨누는 자리(탑→그라운드 가운데의 몫) · 닿는 거리(구장 반지름의 배수 — 맞은편 스탠드 너머 광장까지 새지 않는다)
const TOWER = { power: 6, angle: 24, aim: 0.8, reach: 1.75 };
const MOON = 0.35;

export async function buildScene(model, { quality, signage, step }) {
  const g = model.geo;
  const low = quality === 'low';
  const group = new THREE.Group();
  const owned = []; // disposeTree 가 못 찾는 것(유니폼으로만 물린 텍스처, 장면에 안 붙인 것, 조명의 그림자 지도)
  const dispose = () => { disposeTree(group); for (const o of owned) o.dispose(); };
  const bail = () => { dispose(); return null; };
  const seatCount = model.seatCount;
  const sb = model.seatBuffer;
  const { min, max } = model.bounds;
  const center = [(min[0] + max[0]) / 2, 0, (min[2] + max[2]) / 2];
  const radius = Math.max(max[0] - min[0], max[2] - min[2]) / 2;
  const px = Math.min(window.devicePixelRatio || 1, 1.5);
  const glowTex = glowTexture();
  owned.push(glowTex);
  const basic = (o) => new THREE.MeshBasicMaterial(o);
  const standard = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o });
  const tierById = Object.fromEntries(g.tiers.map((t) => [t.id, t]));
  const F = (curve, t, d, y) => { const q = g.pointAt(curve, t, d); return [q.x, y, q.z]; };
  // 그림자를 드리우고 받는 메시로 붙인다
  const solid = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; group.add(m); return m; };

  // ---- 조명: 조명탑 램프 자리에서 그라운드를 겨눈 스포트(탑마다 하나, 여섯이 넘으면 가까운 둘을 묶는다). 1루 쪽이 주광이라 3루·좌익 스탠드가 더 밝다.
  //      빛 원뿔이 그라운드에 맞춰져 있어 맞은편 스탠드는 원뿔 가장자리의 빛을 비스듬히 받고, 탑 밑 스탠드 뒷면과 외벽·광장에는 닿지 않는다.
  //      그 밖에는 아주 약한 달빛과 남색 반구광, 가까이 보는 모드에서 머리 위 기구 빛 몫으로 켜는 곧은 빛(DOWN)뿐이다 ----
  const isOuter = (tier) => !g.tiers.some((o) => o !== tier && o.curve === tier.curve && o.bands[0].d[0] > tier.back.d);
  // 램프 자리. lightStyle 'roof': 내야 쪽 조명은 탑 없이 위층 지붕(테두리) 위에 얹는다
  const rimTier = model.data.lightStyle === 'roof' && g.tiers.find((t) => t.curve === 'infield' && isOuter(t)), rimPts = [];
  if (rimTier) for (const [t0, t1] of rimTier.spans) for (const t of tSamples(g, 'infield', t0, t1, rimTier.back.d, 6)) {
    const q = g.pointAt('infield', t, rimTier.back.d + RIM / 2), cn = rimTier.canopy;
    rimPts.push([q.x, q.z, cn && t >= cn.t[0] && t <= cn.t[1] ? cn.y + ROOF_LIFT : rimTier.back.y + WALL]);
  }
  const lamps = g.lights.map((l) => {
    const on = rimPts.reduce((m, q) => { const d = Math.hypot(q[0] - l.x, q[1] - l.z); return d < m[0] ? [d, q] : m; }, [24, null])[1];
    return on ? { x: on[0], z: on[1], base: on[2], H: on[2] + 9, yaw: l.yaw, on: true } : { x: l.x, z: l.z, base: 0, H: l.height, yaw: l.yaw, on: false };
  });
  const posts = lamps.map((l) => ({ x: l.x, y: l.H, z: l.z }));
  // 조명탑이 없는 돔은 천장 고리의 네 자리에서 비춘다
  if (!posts.length) for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) posts.push({ x: center[0] + sx * radius * 0.5, y: g.dome ? (g.dome.rimY + g.dome.apexY) / 2 : 45, z: center[2] + sz * radius * 0.5 });
  while (posts.length > 6) {
    let best = [Infinity, 0, 1];
    posts.forEach((p, i) => posts.forEach((q, j) => { const d = Math.hypot(p.x - q.x, p.z - q.z); if (j > i && d < best[0]) best = [d, i, j]; }));
    const p = posts[best[1]], q = posts.splice(best[2], 1)[0];
    posts[best[1]] = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2 };
  }
  for (const p of posts) p.w = 0.35 + 0.65 * THREE.MathUtils.smoothstep(p.x - center[0], -30, 30);
  const fc = [0, -model.data.field.center * 0.45]; // 그라운드 가운데(홈과 가운데 담장 사이)
  const towers = posts.map(() => {
    const s = new THREE.SpotLight(new THREE.Color(0.86, 0.93, 1), 0, radius * TOWER.reach, TOWER.angle * D2R, 1, 0);
    group.add(s, s.target);
    owned.push(s);
    return s;
  });
  // 등 하나를 탑 하나에 붙인다: 탑에서 그라운드 가운데 쪽으로 TOWER.aim 만큼 간 자리를 겨눈다
  const place = (light, p) => {
    light.position.set(p.x, p.y, p.z);
    light.target.position.set(p.x + (fc[0] - p.x) * TOWER.aim, 0, p.z + (fc[1] - p.z) * TOWER.aim);
    light.userData.w = p.w;
  };
  towers.forEach((l, i) => place(l, posts[i]));
  // 그림자는 앞의 두 등만 드리운다(여섯 다 켜면 프레임이 25ms 로 는다) — 어느 탑에 붙일지는 aim 이 모드마다 고른다
  for (const l of towers.slice(0, 2)) {
    l.castShadow = !low;
    l.shadow.mapSize.set(2048, 2048);
    l.shadow.radius = 1.6;
    l.shadow.camera.near = 8;
    l.shadow.bias = -0.0002;
    l.shadow.normalBias = 0.2;
  }
  // 달빛: 좌익 뒤 낮은 하늘에서. 아주 약해 그림자 지도는 쓰지 않는다(광장에 드리운 경기장 그림자는 같은 방향으로 바닥 그림에 얹는다)
  const moon = new THREE.DirectionalLight(new THREE.Color(0.62, 0.76, 1), MOON);
  moon.position.set(center[0] - 190, 200, center[2] - 170);
  moon.target.position.set(center[0], 0, center[2]);
  group.add(moon, moon.target);
  const hemi = new THREE.HemisphereLight(new THREE.Color(0.1, 0.19, 0.4), new THREE.Color(0.1, 0.2, 0.2), 0.16); // 아래쪽 색은 환한 그라운드에서 되튀는 빛 — 지붕 밑면과 트러스가 어렴풋이 보인다
  const downLight = new THREE.DirectionalLight(new THREE.Color(0.8, 0.92, 1), 0);
  downLight.position.set(center[0], 300, center[2]);
  downLight.target.position.set(center[0], 0, center[2]);
  group.add(hemi, downLight, downLight.target);
  // 가까이 보는 모드의 스포트 둘(스포트 하나가 프레임 0.6ms — 수가 바뀌면 셰이더를 다시 짓기 때문에 늘 장면에 둔다):
  // wallSpot 은 가장 가까운 뒤쪽 지붕 기구 자리에서 뒷벽과 윗줄을, areaSpot 은 보는 자리의 앞쪽 위(처마 높이)에서 그 둘레 좌석 줄을 비춘다(지붕 기구들이 떨어뜨리는 빛 몫 — 옆으로 멀어질수록 어둡고 앞쪽 아래층에는 닿지 않는다)
  const wallSpot = new THREE.SpotLight(new THREE.Color(0.9, 0.95, 1), 0, 36, 1.0, 0.9, 2), areaSpot = new THREE.SpotLight(new THREE.Color(0.8, 0.92, 1), 0, 0, 1.05, 1, 0);
  for (const l of [wallSpot, areaSpot]) {
    l.position.set(center[0], 40, center[2]); // 자리와 겨눈 점이 같으면 방향이 0 벡터가 돼 화면 전체가 NaN 으로 검어진다
    group.add(l, l.target);
  }
  const environment = environmentMap(posts.map((p) => ({ dir: new THREE.Vector3(p.x - center[0], p.y, p.z - center[2]).normalize(), intensity: p.w * TOWER.power * 0.15 })));
  owned.push(environment);

  const mow = { value: 0 }, skyK = { value: SKY.overview }, domeK = { value: 0 }, skyFog = new THREE.Color(); // 하늘은 좌석 시야에서만 제 밝기. domeK: 돔 천장과 안쪽 벽이 등 빛을 받는 만큼(update 가 모드에 맞춰 섞는다)
  let domeWash = null;
  // ---- 하늘: 거의 검은 남색. 지평선 바로 위에만 조명을 받은 연무 띠가 낮게 깔린다(스탠드 위로 보인다). 내려다보는 전체 보기에는 들어오지 않는다 ----
  {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(7000, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uSky: skyK, uFog: { value: skyFog } },
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vDir; uniform float uSky; uniform vec3 uFog;
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y, a = atan(d.x, d.z);
          vec3 c = mix(vec3(0.004, 0.014, 0.05), vec3(0.0008, 0.003, 0.011), smoothstep(0.0, 0.3, h));
          float bank = smoothstep(0.34 + 0.02 * sin(a * 5.0), 0.015, h);
          bank = bank * bank * smoothstep(-0.01, 0.04, h) * (0.8 + 0.2 * sin(a * 13.0 + 2.0 * sin(a * 29.0)));
          c = (c + vec3(0.13, 0.36, 1.08) * bank) * uSky;
          // 지평선 아래는 안개 색(먼 땅과 이어진다)
          gl_FragColor = vec4(mix(uFog, c, smoothstep(-0.01, 0.045, h)), 1.0);
        }`,
    }));
    sky.position.set(center[0], 0, center[2]);
    sky.renderOrder = -10;
    sky.userData.noAO = true;
    group.add(sky);
  }

  // ---- 경기장 바닥 윤곽: 방위마다 가장 먼 자리(받침 함수) — 광장·가로등·돔이 이것을 고르게 한 둥근 선을 따른다 ----
  const foot = [];
  const addLine = (curve, t0, t1, d) => { for (const t of tSamples(g, curve, t0, t1, d, 8)) { const p = g.pointAt(curve, t, d); foot.push([p.x, p.z]); } };
  for (const tier of g.tiers) for (const [t0, t1] of tier.spans) addLine(tier.curve, t0, t1, tier.back.d + RIM + 0.5);
  for (const l of g.lawns) addLine(l.curve, l.t[0], l.t[1], l.d[1] + 1);
  if (g.backscreen) addLine('outfield', g.backscreen.t[0], g.backscreen.t[1], g.backscreen.d[1] + 1);
  addLine('outfield', 0, 1, 2);
  foot.push([g.scoreboard.x, g.scoreboard.z]);
  const NA = 120, TAU = Math.PI * 2;
  let sup = Array.from({ length: NA }, (_, i) => {
    const sx = Math.sin((i / NA) * TAU), sz = Math.cos((i / NA) * TAU);
    return foot.reduce((m, [x, z]) => Math.max(m, (x - center[0]) * sx + (z - center[2]) * sz), 0);
  });
  sup = sup.map((v, i) => (sup[(i + NA - 1) % NA] + 2 * v + sup[(i + 1) % NA]) / 4);
  // 광장은 경기장 윤곽을 모서리만 둥글린 선(돔은 더 넓게 골라 매끈한 타원): 받침 함수를 고르게 한 뒤 어디서나 경기장 밖이 되게 민다
  let soft = sup;
  const SM = g.dome ? 10 : 4;
  for (let pass = 0; pass < (g.dome ? 3 : 2); pass++) soft = soft.map((_, i) => { let a = 0; for (let k = -SM; k <= SM; k++) a += soft[(i + k + NA) % NA]; return a / (2 * SM + 1); });
  const lift = Math.max(...sup.map((v, i) => v - soft[i]));
  soft = soft.map((v) => v + lift);
  const softAt = (u) => { const i = Math.floor(u), w = u - i; return soft[((i % NA) + NA) % NA] * (1 - w) + soft[(((i + 1) % NA) + NA) % NA] * w; };
  const round = (u, off) => { const a = (u / NA) * TAU, r = softAt(u) + off; return [center[0] + Math.sin(a) * r, center[2] + Math.cos(a) * r]; };
  const beyond = (x, z) => Math.hypot(x - center[0], z - center[2]) - softAt((((Math.atan2(x - center[0], z - center[2]) / TAU) * NA) + NA) % NA);
  const PLAZA = 40, ROAD = 18;
  const ring = (off) => Array.from({ length: 48 }, (_, i) => round((i * NA) / 48, off));
  const hull = sup.map((r, i) => [center[0] + Math.sin((i / NA) * TAU) * r, center[2] + Math.cos((i / NA) * TAU) * r]); // 건물 윤곽 그대로(둥글린 광장 선은 각진 구장에서 한참 밖이다)

  // 모으는 메시들. conc 콘크리트 · steel 강철 · truss 지붕 밑 뼈대(위에서 보는 전체 보기에서는 숨긴다) · aisle 통로 계단(같은 면 위에 얹혀 깊이를 민다) · glow 발광체 · 나머지는 무늬 있는 면
  const M = Object.fromEntries(['conc', 'steel', 'truss', 'aisle', 'glow', 'pool', 'roofTop', 'pad', 'ribbon', 'room', 'net'].map((k) => [k, mesher()]));
  const up = [0, 1, 0], down = [0, -1, 0];

  const city = cityLights(center[0], center[2], (x, z) => beyond(x, z) < PLAZA + ROAD + 3, low, px, glowTex);
  group.add(city.points);
  if (!(await step(0.1))) return bail();

  // ---- 그라운드: 잔디·흙·선은 색 지도, 밝기는 조명 ----
  {
    const { canvas, rect } = drawGround(model, low ? 1024 : 2048);
    const tex = texture(canvas);
    tex.anisotropy = 16;
    const groundMat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 }); // 잔디·흙은 난반사만(정반사가 색을 바랜다)
    // 가까이서 보이는 잔 결: 2.4m 마다 되풀이하는 잡티를 색에 곱한다(멀어지면 밉맵으로 평균이 돼 사라진다)
    const grain = paint(128, 128, (x) => {
      const img = x.createImageData(128, 128), rnd = random(3);
      for (let i = 0; i < img.data.length; i += 4) { img.data[i] = img.data[i + 1] = img.data[i + 2] = 96 + rnd() * 159; img.data[i + 3] = 255; }
      x.putImageData(img, 0, 0);
    });
    grain.colorSpace = THREE.NoColorSpace;
    groundMat.onBeforeCompile = (sh) => {
      sh.uniforms.uGrain = { value: grain };
      sh.uniforms.uGrainRep = { value: rect.side / 2.4 };
      sh.uniforms.uMow = mow;
      // 깎은 결(5.4m 줄무늬 두 방향): 색 지도에는 3~5% 만 들어 있고, 낮게 보는 좌석 시야에서만 uMow 로 8~10% 까지 올린다(uMow 0.2 = 밝은 줄과 어두운 줄의 차 — 겹친 두 방향 가운데 굵은 쪽 기준. 멀어 줄이 화소보다 가늘어지면 사라진다)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D uGrain;
uniform float uGrainRep, uMow;
float mowStripe(float v) { float w = fwidth(v) * 1.5, f = abs(fract(v) - 0.5); return (smoothstep(0.25 - w, 0.25 + w, f) - 0.5) * (1.0 - smoothstep(0.2, 0.5, w)); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
vec2 mw = vMapUv * ${rect.side.toFixed(1)};
diffuseColor.rgb *= (0.78 + 0.32 * texture2D(uGrain, vMapUv * uGrainRep).r) * (1.0 + uMow * (mowStripe((mw.x + mw.y) / 7.64) + 0.7 * mowStripe((mw.x - mw.y) / 15.27)));`);
    };
    owned.push(grain);
    const ground = solid(new THREE.PlaneGeometry(rect.side, rect.side).rotateX(-Math.PI / 2), groundMat, false);
    ground.position.set(rect.x + rect.side / 2, 0, rect.z + rect.side / 2);
  }
  if (!(await step(0.3))) return bail();

  // ---- 스탠드 ----
  const [rc, rx] = canvas2d(2048, 64);
  const ribbonTex = texture(rc, true);
  ribbonTex.repeat.x *= 2; // 캔버스 폭은 2048 까지 — 같은 글자 크기로 절반 길이를 그려 두 번 되풀이한다
  drawRibbon(rx, 2048, 64, signage);
  const lowest = g.tiers.filter((t) => t.curve === 'infield').sort((a, b) => a.bands[0].d[0] - b.bands[0].d[0])[0];
  // 외벽 한 구간(바깥 자리 out, 높이 top): 땅에서 꼭대기까지 막힌 어두운 남색 벽 + 2m 마다 세로 리브(8m 마다 굵은 기둥) + 건물을 끊김 없이 두르는 가늘고 밝은 점선 세 줄(낮은 벽은 두 줄)
  // + 띠 사이 칸마다 어두운 유리(실내 불빛이 은은하다) + 1층의 좁은 출입문 불빛(문 자리는 doors 에 모아 광장에 새는 빛을 그린다)
  const doors = [], STRIP = KIND.strip[1].clone().multiplyScalar(2.2), GLASS = [[0.008, 0.012, 0.022], [0.012, 0.018, 0.03], [0.006, 0.009, 0.016], [0.01, 0.015, 0.026], [0.03, 0.027, 0.022]].map((c) => new THREE.Color(...c));
  const facade = (curve, t0, t1, out, top) => {
    if (t1 - t0 < 1e-4) return;
    const ts = tSamples(g, curve, t0, t1, out, 2), bay = (k) => Math.floor(k / 4), w = out - 0.45;
    const n = top > 13 ? 3 : 2, yAt = (i) => 1.2 + ((top - 1.2) * i) / (n + 1);
    const segs = [{ a: [w, top], b: [w, 0], kind: 'facade' }], lines = [];
    for (let i = 1; i <= n; i++) {
      lines.push({ a: [w + 0.06, yAt(i) + 0.17], b: [w + 0.06, yAt(i) - 0.17], kind: 'strip', on: (k) => (low ? KIND.strip[1] : k % 2 ? null : LINE) }); // low 는 번짐을 반 해상도로 그려 점선이 얼룩지니 이어진 선으로
      if (low) segs.push({ a: [w + 0.045, yAt(i) + 1.4], b: [w + 0.045, yAt(i) - 1.4], kind: 'strip', on: () => HALO }); // 번짐 대신 선 둘레의 벽을 옅게 밝힌다
      if (yAt(i) - yAt(i - 1) > 2.6) segs.push({ a: [w + 0.03, yAt(i) - 0.8], b: [w + 0.03, yAt(i - 1) + 0.8], kind: 'strip', on: (k) => GLASS[(bay(k) * 7 + i * 3) % GLASS.length] });
    }
    sweep(M, g, curve, tSamples(g, curve, t0, t1, out, 0.5), lines); // 점 0.5m · 틈 0.5m — 전체 보기에서 2~3px 간격으로 이어져 선으로 읽힌다
    segs.push({ a: [w + 0.03, 2.6], b: [w + 0.03, 0.2], kind: 'strip', on: (k) => (bay(k) % 3 === 1 && k % 4 === 2 ? DOOR_LOW : null) });
    sweep(M, g, curve, ts, segs);
    for (let k = 0; k < ts.length; k++) {
      const q = g.pointAt(curve, ts[k], out - 0.2), post = k % 4 === 0;
      M.conc.box(q.x, top / 2, q.z, post ? 0.26 : 0.08, top / 2, post ? 0.38 : 0.3, Math.atan2(q.nx, q.nz), KIND.column[1]);
      if (bay(k) % 3 === 1 && k % 4 === 2 && k + 1 < ts.length) { const d = g.pointAt(curve, (ts[k] + ts[k + 1]) / 2, out); doors.push([d.x, d.z, d.nx, d.nz]); }
    }
  };
  const fixtures = []; // 뒤쪽 지붕 기구 {pos, aim} — 가장 가까운 하나가 실제 스포트(wallSpot)가 된다
  for (const tier of g.tiers) {
    const front = tier.bands[0].d[0], cn = tier.canopy, back = tier.back, outer = isOuter(tier);
    const inner = g.tiers.filter((o) => o !== tier && o.curve === tier.curve && o.back.d < front);
    const innerBack = Math.max(...inner.map((o) => o.back.d));
    // 내민 앞벽은 앞 층 뒷벽 안쪽 면까지만(앞 층 좌석을 덮지 않는다)
    const ledge = THREE.MathUtils.clamp(front - 0.3 - innerBack, 0.6, 1.6);
    const segs = tierProfile(tier, inner.length ? Math.max(...inner.map((o) => o.back.y + WALL)) : null, innerBack, tier.curve === 'infield', tier === lowest, ledge, outer, low && cn ? cn.d[0] : Infinity);
    const fw = front - 0.3, top0 = tier.bands[0].y[0] + 0.75, roofY = cn ? cn.y + ROOF_LIFT : 0;
    for (const [t0, t1] of tier.spans) {
      const ts = tSamples(g, tier.curve, t0, t1, back.d, 2);
      sweep(M, g, tier.curve, ts, segs);
      endCap(M, g, tier.curve, t0, -1, segs);
      endCap(M, g, tier.curve, t1, 1, segs);
      // 층 앞 난간: 난간 벽 위에 바로 얹힌 강철 손잡이(더 높이면 앞줄 눈높이에서 그라운드를 가린다)
      sweep(M, g, tier.curve, ts, rect(fw + 0.15, top0 + 0.04, 0.07, 0.07, 'rail'));
      // 뒷벽 윗면(테) 안쪽 모서리의 가는 빛 선, 층 사이 내민 턱 위의 흰 점선
      if (outer) sweep(M, g, tier.curve, ts, [{ a: [segs.out - RIM + 0.3, segs.top + 0.08], b: [segs.out - RIM + 0.52, segs.top + 0.08], kind: 'strip', on: (k) => (cn && ts[k] >= cn.t[0] && ts[k] < cn.t[1] ? null : RIM_LINE) }]); // 외벽의 세 줄보다 한참 어둡다 — 테의 모서리만 짚는다
      if (inner.length) sweep(M, g, tier.curve, ts, [{ a: [fw - 0.4, tier.bands[0].y[0] - 0.22], b: [fw - 0.26, tier.bands[0].y[0] - 0.22], kind: 'strip', on: (k) => (k % 3 === 2 ? null : KIND.strip[1]) }]);
      // 층 사이 방의 칸막이(4m 마다)
      if (segs.room) for (let k = 0; k < ts.length; k += 2) {
        const r = segs.room, q = g.pointAt(tier.curve, ts[k], (r.d[0] + r.d[1]) / 2);
        M.conc.box(q.x, (r.y[0] + r.y[1]) / 2, q.z, 0.07, (r.y[1] - r.y[0]) / 2, ROOM / 2, Math.atan2(q.nx, q.nz), KIND.panel[1]);
      }
      // 외벽: 지붕이 덮는 구간은 지붕 높이까지
      if (outer) {
        const cuts = cn ? [t0, THREE.MathUtils.clamp(cn.t[0], t0, t1), THREE.MathUtils.clamp(cn.t[1], t0, t1), t1] : [t0, t1];
        for (let i = 0; i + 1 < cuts.length; i++) facade(tier.curve, cuts[i], cuts[i + 1], segs.out + 0.5, cn && cuts.length > 2 && i === 1 ? roofY : segs.top);
      }
    }
    for (const band of tier.bands) {
      const n = band.rowTo - band.rowFrom + 1, dep = tier.rowDepth, rise = tier.rise;
      // 출입구: 줄이 8 넘는 밴드의 세로 통로 하나 걸러 하나에, 통로 폭의 낮은 상자(계단실 머리)와 불 켜진 문.
      // 높이는 의자 등받이(0.88m)만큼만 — 사람 키로 세우면 옆·뒷자리 좌석 시야에서 그라운드를 통째로 가린다(상자 윗면이 눈높이 바로 밑에서 6m 를 뻗는다)
      const HB = 0.9, nv = Math.ceil(HB / rise), r0 = Math.min(Math.floor(n * 0.42), n - nv - 1);
      band.aisles.forEach((a, ai) => {
        const q = g.pointAt(tier.curve, a, 0), fn = [-q.nx, 0, -q.nz];
        const P = (d, y, side) => [q.x + q.nx * d + q.nz * side, y, q.z + q.nz * d - q.nx * side];
        // 통로 계단: 한 줄에 반 단씩 두 칸(밝은 디딤판, 조금 어두운 챌판)
        for (let r = 0; r < n; r++) {
          const d = band.d[0] + r * dep, y = band.y[0] + r * rise, H = 0.65;
          M.aisle.flat(P(d, y - rise / 2, -H), P(d, y - rise / 2, H), P(d, y, H), P(d, y, -H), fn, AISLE_RISER);
          M.aisle.flat(P(d, y, -H), P(d, y, H), P(d + dep / 2, y, H), P(d + dep / 2, y, -H), up, AISLE);
          M.aisle.flat(P(d + dep / 2, y, -H), P(d + dep / 2, y, H), P(d + dep / 2, y + rise / 2, H), P(d + dep / 2, y + rise / 2, -H), fn, AISLE_RISER);
          M.aisle.flat(P(d + dep / 2, y + rise / 2, -H), P(d + dep / 2, y + rise / 2, H), P(d + dep, y + rise / 2, H), P(d + dep, y + rise / 2, -H), up, AISLE);
        }
        // 가파른 층은 통로 가운데 손잡이(다섯 줄에 세 줄 길이)
        if (rise / dep > 0.5) for (let r = 1; r + 3 < n; r += 5) {
          const a0 = P(band.d[0] + (r + 0.5) * dep, band.y[0] + r * rise + 0.95, 0), a1 = P(band.d[0] + (r + 3.5) * dep, band.y[0] + (r + 3) * rise + 0.95, 0);
          M.steel.beam(a0, a1, 0.05, KIND.rail[1]);
          for (const e of [a0, a1]) M.steel.beam([e[0], e[1] - 0.95, e[2]], e, 0.04, KIND.rail[1]);
        }
        if (n < 8 || ai % 2 || r0 < 1) return;
        const dA = band.d[0] + r0 * dep, dB = dA + (HB / rise) * dep, yA = band.y[0] + r0 * rise, top = yA + HB, H = 0.62, col = KIND.box[1];
        M.conc.flat(P(dA, yA, -H), P(dA, yA, H), P(dA, top, H), P(dA, top, -H), fn, col);
        M.conc.flat(P(dA - 0.2, top, -H), P(dA - 0.2, top, H), P(dB, top, H), P(dB, top, -H), up, KIND.cap[1]);
        for (const s of [-1, 1]) M.conc.flat(P(dA, yA, s * H), P(dB, yA, s * H), P(dB, top, s * H), P(dA, top, s * H), [q.nz * s, 0, -q.nx * s], col);
        // 어두운 상자 앞면의 작은 문: 안쪽 불빛이 은은한 문짝 + 문 위의 가는 등
        M.glow.flat(P(dA - 0.06, yA + 0.08, -0.3), P(dA - 0.06, yA + 0.08, 0.3), P(dA - 0.06, top - 0.24, 0.3), P(dA - 0.06, top - 0.24, -0.3), fn, DOOR_LOW);
        M.glow.flat(P(dA - 0.06, top - 0.17, -0.3), P(dA - 0.06, top - 0.17, 0.3), P(dA - 0.06, top - 0.1, 0.3), P(dA - 0.06, top - 0.1, -0.3), fn, DOOR);
      });
    }
    // ---- 지붕: 짙은 색유리 판(위에서는 아래 좌석이 한 단 어둡게 비친다) + 처마 끝의 밝은 선 + 밑면(아래에서는 막힌 천장) + 앞 테두리 보
    //      + 지붕 밑 뼈대(도리 · 서까래 트러스 · 기둥 · 등 기구 — truss 메시) + 지붕 양 끝을 막는 벽 ----
    if (!cn) continue;
    const d0 = cn.d[0], d1 = outer ? back.d + RIM : cn.d[1], depth = back.d - d0, wallY = back.y + WALL;
    const ts = tSamples(g, tier.curve, cn.t[0], cn.t[1], d1, 2);
    sweep(M, g, tier.curve, ts, [
      { a: [d1, roofY], b: [d0, roofY], kind: 'roofUnder' },
      { a: [d0, roofY + 0.3], b: [d1, roofY + 0.3], kind: 'roofTop' },
      { a: [d1, roofY + 0.3], b: [d1, roofY - 0.3], kind: 'beam' },
      ...rect(d0 - 0.12, roofY + 0.05, 0.3, 0.6, 'beam'),
      { a: [d0 - 0.28, roofY + 0.37], b: [d0 + 0.04, roofY + 0.37], kind: 'strip', on: (k) => (k % 3 === 2 ? null : KIND.strip[1]) },
      ...[0.04, 0.36, 0.68].flatMap((f) => rect(d0 + depth * f + 0.3, roofY - 0.14, 0.16, 0.26, 'purlin')),
      // 뒷벽 위쪽(지붕 밑까지): 기구의 빛 웅덩이가 떨어지는 밝은 판
      { a: [back.d, wallY], b: [back.d, roofY], kind: 'panel' },
    ]);
    for (const t of cn.t) {
      const q = g.pointAt(tier.curve, t, 0);
      M.conc.flat(F(tier.curve, t, back.d, wallY), F(tier.curve, t, d1, wallY), F(tier.curve, t, d1, roofY), F(tier.curve, t, back.d, roofY), [q.nz, 0, -q.nx], KIND.facade[1]);
    }
    for (let k = 0; k < ts.length; k += 4) {
      const t = ts[k], P = (d, y) => F(tier.curve, t, d, y), col = KIND.beam[1], q = g.pointAt(tier.curve, t, 0), yaw = Math.atan2(q.nx, q.nz);
      const T = (f) => P(d0 + 0.5 + (back.d - 0.2 - d0 - 0.5) * f, roofY - 0.28), B = (f) => P(d0 + 0.5 + (back.d - 0.2 - d0 - 0.5) * f, roofY - 0.5 - 1.9 * f);
      M.steel.beam(P(d0, roofY + 0.33), P(d1, roofY + 0.33), 0.14, KIND.mast[1]); // 유리 판 이음(위에서 보이는 가는 살)
      M.truss.beam(T(0), P(d1 - 0.2, roofY - 0.28), 0.16, col);
      M.truss.beam(B(0), B(1), 0.16, col);
      for (let i = 0; i < 6; i++) {
        M.truss.beam(T(i / 6), B((i + 1) / 6), 0.09, col);
        M.truss.beam(B((i + 1) / 6), T((i + 1) / 6), 0.09, col);
      }
      M.truss.beam(P(back.d - 0.2, back.y), P(back.d - 0.2, roofY - 0.2), 0.3, col);
      // 뒷벽에 떨어진 기구 빛(기구마다 하나 — 실제 스포트는 가까운 하나뿐이라 나머지는 벽에 얹은 빛 얼룩으로 그린다)
      if (k >= 3 && k + 3 < ts.length) for (let j = -3; j < 3; j++) {
        const A = (i, y) => F(tier.curve, ts[k + i], back.d - 0.06, y), u0 = (j + 3) / 6, u1 = (j + 4) / 6;
        M.pool.flat(A(j, wallY - 1), A(j + 1, wallY - 1), A(j + 1, roofY), A(j, roofY), [-q.nx, 0, -q.nz], gray(1), [[u0, -0.25], [u1, -0.25], [u1, 0.8], [u0, 0.8]]);
      }
      // 뒷벽 판 이음 띠(4m 마다) — 빛 웅덩이가 떨어지는 면에 결을 준다
      if (k + 2 < ts.length) M.conc.beam(F(tier.curve, ts[k + 2], back.d - 0.04, wallY), F(tier.curve, ts[k + 2], back.d - 0.04, roofY - 0.1), 0.12, KIND.slab[1]);
      // 등 기구 둘: 앞쪽은 줄 위를, 뒤쪽은 뒷벽과 윗줄을 비춘다. 몸통 상자와 아래로 빛나는 렌즈
      for (const f of [0.3, 0.72]) {
        const c = P(d0 + depth * f, roofY - 0.72);
        M.truss.beam(P(d0 + depth * f, roofY - 0.3), c, 0.05, col);
        M.truss.box(c[0], c[1], c[2], 0.3, 0.09, 0.2, yaw, KIND.roofUnder[1]);
        const L = (sx, sz) => [c[0] + q.nz * sx + q.nx * sz, c[1] - 0.1, c[2] - q.nx * sx + q.nz * sz];
        M.glow.flat(L(-0.17, -0.1), L(0.17, -0.1), L(0.17, 0.1), L(-0.17, 0.1), down, LENS);
        if (f > 0.5) fixtures.push({ pos: c, aim: P(back.d - 1.5, back.y + 1.2) });
      }
    }
  }
  const plainSlope = (l, kind, yFront) => {
    const segs = [];
    let cur = [l.d[0] - 0.3, 0];
    const to = (d, y, k) => { segs.push({ a: cur, b: [d, y], kind: k }); cur = [d, y]; };
    to(cur[0], yFront, 'wall');
    to(l.d[0], yFront, 'cap');
    to(l.d[0], l.y[0], 'riser');
    to(l.d[1], l.y[1], kind);
    to(l.d[1], l.y[1] + 1.3, 'wall');
    to(l.d[1] + 0.5, l.y[1] + 1.3, 'cap');
    to(l.d[1] + 0.5, 0, 'wall');
    sweep(M, g, l.curve, tSamples(g, l.curve, l.t[0], l.t[1], l.d[1], 2), segs);
    endCap(M, g, l.curve, l.t[0], -1, segs);
    endCap(M, g, l.curve, l.t[1], 1, segs);
  };
  for (const l of g.lawns) plainSlope(l, 'lawn', l.y[0] + 0.3);
  if (g.backscreen) {
    const b = g.backscreen;
    plainSlope({ curve: 'outfield', t: b.t, d: [b.d[0] + 0.3, b.d[1]], y: [3, b.y] }, 'screen', 3);
  }
  // 더그아웃: 모델 자리(앞선 아래)에서 지붕을 그라운드 쪽으로 1.8m 내민다. 어두운 입구 + 지붕 + 지붕 끝 띠
  for (const dg of g.dugouts) {
    const ts = tSamples(g, 'infield', dg.t[0], dg.t[1], -1.8, 1);
    sweep(M, g, 'infield', ts, [
      { a: [-1.8, 0], b: [-1.8, 0.95], kind: 'dugout' },
      { a: [-1.8, 0.95], b: [-1.8, 1.15], kind: 'cap' },
      { a: [-1.8, 1.15], b: [0.3, 1.15], kind: 'wall' },
    ]);
    const cap = [{ a: [-1.8, 0], b: [-1.8, 1.15] }, { a: [-1.8, 1.15], b: [0.3, 1.15] }, { a: [0.3, 1.15], b: [0.3, 0] }];
    endCap(M, g, 'infield', dg.t[0], -1, cap);
    endCap(M, g, 'infield', dg.t[1], 1, cap);
  }
  // 홈 뒤 그물: 가장 앞 내야 층의 앞벽 위, 양쪽 더그아웃 사이. 5cm 눈의 옅은 그물 면
  if (lowest && g.dugouts.length) {
    const fw = lowest.bands[0].d[0] - 0.3, y0 = lowest.bands[0].y[0] + 0.75, NH = 3.6;
    const t0 = Math.max(Math.min(...g.dugouts.map((d) => d.t[0])), lowest.spans[0][0]);
    const t1 = Math.min(Math.max(...g.dugouts.map((d) => d.t[1])), lowest.spans[lowest.spans.length - 1][1]);
    if (t1 > t0) sweep(M, g, 'infield', tSamples(g, 'infield', t0, t1, fw, 2), [{ a: [fw - 0.06, y0], b: [fw - 0.06, y0 + NH], kind: 'net', v: [0, NH / PERIOD.net] }]);
  }

  // ---- 땅·광장: 땅은 거의 검은 남색 한 장(지평선까지 — 그림 밖은 가장자리 색이 이어진다). 광장은 경기장 윤곽을 PLAZA 만큼 불린 회색 포장면(잔 얼룩·줄눈)이고
  //      그 밖을 검은 도로 띠가 두른다(안쪽 선을 따라 작은 흰 표지등). 가로등은 호를 따라 두 줄(간격 ±15%): 가는 기둥 + 작고 또렷한 흰 점 + 발밑의 부드러운 회백색 웅덩이(반지름 6~7m).
  //      두 줄 사이 한쪽에 불 꺼진 깃대 한 줄. 광장에는 조명탑 빛이 닿지 않으므로 포장 밝기·웅덩이·출입문 빛·경기장 그림자를 모두 발광 지도 한 장에 그린다 ----
  {
    const R = radius * 1.45 + PLAZA + ROAD + 30, BIG = 6500, N = low ? 1024 : 2048;
    const [pv, c] = canvas2d(N, N), rl = random(57);
    const trace = (off) => { c.beginPath(); for (let i = 0; i < NA; i++) { const p = round(i, off); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); } c.closePath(); };
    c.setTransform(N / (2 * R), 0, 0, N / (2 * R), ((R - center[0]) * N) / (2 * R), ((R - center[2]) * N) / (2 * R));
    c.fillStyle = '#050a1b'; // 불빛이 없는 땅도 완전한 검정이 아니라 아주 어두운 남색
    c.fillRect(center[0] - R, center[2] - R, 2 * R, 2 * R);
    trace(PLAZA + ROAD);
    c.fillStyle = '#020617';
    c.fill();
    c.strokeStyle = 'rgba(70,82,110,0.55)';
    c.lineWidth = 0.35;
    c.setLineDash([4, 7]);
    trace(PLAZA + ROAD / 2);
    c.stroke();
    c.setLineDash([]);
    trace(PLAZA);
    c.fillStyle = '#232836';
    c.fill();
    c.save();
    trace(PLAZA);
    c.clip();
    for (let i = 0; i < 2400; i++) {
      const p = round(rl() * NA, rl() * PLAZA);
      c.fillStyle = rl() < 0.6 ? 'rgba(0,0,0,0.14)' : 'rgba(150,150,150,0.06)';
      c.beginPath();
      c.arc(p[0], p[1], 0.4 + rl() * 1.6, 0, TAU);
      c.fill();
    }
    c.strokeStyle = 'rgba(0,0,0,0.2)';
    c.lineWidth = 0.25;
    for (let off = 6; off < PLAZA; off += 6) { trace(off); c.stroke(); }
    const pool = (px, pz, r, rgb, a) => {
      const gr = c.createRadialGradient(px, pz, 0, px, pz, r);
      gr.addColorStop(0, `rgba(${rgb},${a})`);
      gr.addColorStop(0.45, `rgba(${rgb},${a * 0.45})`);
      gr.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = gr;
      c.fillRect(px - r, pz - r, 2 * r, 2 * r);
    };
    // 외벽 조명 띠가 벽 밑 바닥에 떨어뜨리는 옅은 빛, 출입문에서 새는 빛
    for (const [w, a] of [[18, 0.06], [8, 0.1]]) { c.strokeStyle = `rgba(170,178,205,${a})`; c.lineWidth = w; trace(2); c.stroke(); }
    for (const [dx, dz, nx, nz] of doors) pool(dx + nx * 3, dz + nz * 3, 6, '200,198,196', 0.5);
    const lampPts = [], markPts = [];
    [11, 28].forEach((off, row) => {
      for (let u = row * 0.5 + rl(); u < NA;) {
        const p = round(u, off);
        pool(p[0], p[1], 12, '160,166,186', 0.2);
        pool(p[0], p[1], 4.2 + 0.7 * rl(), '226,228,232', 0.7);
        lampPts.push(p[0], 7.4, p[1]);
        M.steel.beam([p[0], 0, p[1]], [p[0], 7.2, p[1]], 0.09, KIND.dugout[1]);
        M.glow.box(p[0], 7.3, p[1], 0.3, 0.07, 0.3, 0, new THREE.Color(1.15, 1.2, 1.3));
        u += ((24 * (0.85 + 0.3 * rl())) / (TAU * (softAt(u) + off))) * NA;
      }
    });
    c.restore();
    // 깃대: 3루 쪽 광장 가운데 줄에 불 꺼진 가는 기둥 열둘
    for (let i = 0; i < 12; i++) { const p = round(NA * 0.62 + i * (NA * 9) / (TAU * (softAt(NA * 0.62) + 19)), 19); M.steel.beam([p[0], 0, p[1]], [p[0], 10, p[1]], 0.07, KIND.dugout[1]); }
    // 도로 안쪽 선의 표지등
    for (let u = 0; u < NA; u += ((20 / (TAU * (softAt(u) + PLAZA))) * NA)) { const p = round(u, PLAZA + 1.5); markPts.push(p[0], 0.6, p[1]); pool(p[0], p[1], 2.2, '200,206,224', 0.35); }
    // 경기장이 광장에 드리운 그림자: 달빛이 가는 쪽으로 30m 밀린 윤곽(반대쪽은 건물 안에 묻힌다)을 어둡게 얹는다 — 가로등 빛 속에서도 읽힌다
    c.save();
    c.translate(22, 20);
    c.fillStyle = 'rgba(2,4,10,0.3)';
    for (let off = -4; off >= -16; off -= 3) { trace(off); c.fill(); }
    c.restore();
    const pools = texture(pv);
    pools.repeat.set(BIG / R, BIG / R);
    pools.offset.set(0.5 - BIG / R / 2, 0.5 - BIG / R / 2);
    const land = new THREE.Mesh(new THREE.CircleGeometry(BIG, 96).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x0a0e18, emissiveMap: pools, emissive: new THREE.Color(0.85, 0.87, 0.95) }));
    land.position.set(center[0], -0.06, center[2]);
    land.receiveShadow = true;
    group.add(land);
    // 램프 머리와 표지등: 작고 또렷한 점(번짐은 점 지름의 두 배 안)
    group.add(glowPoints(lampPts, 5, new THREE.Color(1.5, 1.6, 1.85), glowTex), glowPoints(markPts, 3.2, new THREE.Color(1.1, 1.18, 1.35), glowTex));
  }

  // ---- 돔: 둥근 테두리의 벽과 껍질 ----
  if (g.dome) {
    const { rimY, apexY } = g.dome, OFF = 2, Kn = 16, lamps = [], wash = [], washC = [];
    for (let i = 0; i < NA; i++) {
      const a = round(i, OFF), b = round(i + 1, OFF);
      const nn = [(a[0] + b[0]) / 2 - center[0], 0, (a[1] + b[1]) / 2 - center[2]], inn = [-nn[0], 0, -nn[2]];
      M.conc.flat([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], rimY, b[1]], [a[0], rimY, a[1]], nn, KIND.facade[1]);
      const ia = round(i, OFF - 0.4), ib = round(i + 1, OFF - 0.4);
      M.conc.flat([ia[0], 0, ia[1]], [ib[0], 0, ib[1]], [ib[0], rimY, ib[1]], [ia[0], rimY, ia[1]], inn, KIND.slab[1]);
      // 천장 등 빛이 안쪽 벽을 타고 내려오는 띠: 테두리에서 밝고 26m 아래에서 사라진다(update 가 uLit 만큼만 켠다)
      const wa = round(i, OFF - 0.5), wb = round(i + 1, OFF - 0.5), y0 = rimY - 26;
      wash.push(wa[0], y0, wa[1], wb[0], y0, wb[1], wb[0], rimY, wb[1], wa[0], y0, wa[1], wb[0], rimY, wb[1], wa[0], rimY, wa[1]);
      washC.push(0, 0, 0, 0, 0, 0, 0.096, 0.115, 0.154, 0, 0, 0, 0.096, 0.115, 0.154, 0.096, 0.115, 0.154);
      // 바깥 벽의 가는 조명 줄 셋(다른 구장의 외벽과 같은 수. low 는 번짐이 얼룩지지 않는 밝기로)
      for (let k = 1; k <= 3; k++) {
        const oa = round(i, OFF + 0.08), ob = round(i + 1, OFF + 0.08), y = (rimY * k) / 4;
        if (i % 4) M.glow.flat([oa[0], y - 0.07, oa[1]], [ob[0], y - 0.07, ob[1]], [ob[0], y + 0.07, ob[1]], [oa[0], y + 0.07, oa[1]], nn, low ? KIND.strip[1] : STRIP);
      }
    }
    const pos = [], uv = [], idx = [];
    for (let k = 0; k <= Kn; k++) {
      const th = (k / Kn) * (Math.PI / 2), sc = Math.cos(th), y = rimY + (apexY - rimY) * Math.sin(th);
      for (let i = 0; i <= NA; i++) {
        const p = round(i, OFF);
        pos.push(center[0] + (p[0] - center[0]) * sc, y, center[2] + (p[1] - center[2]) * sc);
        uv.push(i / NA, k / Kn);
        if (k === 6 && i % 3 === 0 && i < NA) lamps.push(center[0] + (p[0] - center[0]) * sc * 0.985, y - 0.8, center[2] + (p[1] - center[2]) * sc * 0.985);
      }
    }
    for (let k = 0; k < Kn; k++) for (let i = 0; i < NA; i++) {
      const a = k * (NA + 1) + i, b = a + 1, c = a + NA + 2, d = a + NA + 1;
      idx.push(a, b, c, a, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // 감김이 바깥을 보는지 한 점으로 확인해 안·밖 면을 가른다
    const nrm = geo.attributes.normal;
    const outward = nrm.getX(0) * (pos[0] - center[0]) + nrm.getZ(0) * (pos[2] - center[2]) > 0;
    const shell = (inside) => new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { uInside: { value: inside ? 1 : 0 }, uLit: domeK, uLamps: { value: lamps.length / 3 } }, vertexShader: DOME_VERT, fragmentShader: DOME_FRAG,
      transparent: true, depthWrite: inside, side: inside === outward ? THREE.BackSide : THREE.FrontSide,
    }));
    const inner = shell(true), outer = shell(false);
    inner.renderOrder = 1;
    outer.renderOrder = 2;
    group.add(inner, outer);
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wash, 3));
    wg.setAttribute('color', new THREE.Float32BufferAttribute(washC, 3));
    domeWash = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    domeWash.visible = false;
    group.add(domeWash);
    // 천장 조명 고리: 안에서는 조명으로, 밖에서는 막 너머로 은근히 비친다
    group.add(glowPoints(lamps, 4.5, new THREE.Color(1.5, 1.6, 1.9), glowTex));
  }
  if (!(await step(0.5))) return bail();

  // ---- 담장·폴·거리 숫자 ----
  {
    const oo = g.curves.outfield, H = g.fence.h;
    const pts = [];
    const p0 = g.pointAt('infield', 0, 0), p1 = g.pointAt('infield', 1, 0);
    pts.push([p0.x, p0.z, H[0]]);
    for (let i = 0; i < oo.x.length; i++) pts.push([oo.x[i], oo.z[i], H[i]]);
    pts.push([p1.x, p1.z, H[H.length - 1]]);
    const yellow = color('#d9b93a');
    let len = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az, ah] = pts[i], [bx, bz, bh] = pts[i + 1], l = Math.hypot(bx - ax, bz - az);
      if (l < 1e-6) continue;
      // 그라운드 쪽 법선
      let nx = -(bz - az), nz = bx - ax;
      if (nx * -ax + nz * -az < 0) { nx = -nx; nz = -nz; }
      const nn = [nx / l, 0, nz / l], u0 = -len / PERIOD.pad, u1 = -(len += l) / PERIOD.pad;
      M.pad.flat([ax, 0, az], [bx, 0, bz], [bx, bh - 0.14, bz], [ax, ah - 0.14, az], nn, gray(1), [[u0, 0], [u1, 0], [u1, 1], [u0, 1]]);
      M.conc.flat([ax, ah - 0.14, az], [bx, bh - 0.14, bz], [bx, bh, bz], [ax, ah, az], nn, yellow);
    }
    for (const fp of g.foulPoles) M.steel.beam([fp.x, 0, fp.z], [fp.x, fp.height, fp.z], 0.28, color('#e8c33a'));
    // 거리 숫자: 담장 높이에 맞춰 크게(높이의 70%, 최대 2.8m)
    for (const mk of g.distanceMarkers) {
      const [c, x] = canvas2d(256, 128);
      x.fillStyle = '#081a26'; // 패드 색 바탕 — 숫자가 색 판(광고 자리)과 겹쳐 읽히지 않는 일이 없게
      x.fillRect(0, 0, 256, 128);
      x.fillStyle = '#ffffff';
      x.font = `700 124px ${NUM}`;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(mk.label, 128, 70, 248);
      const q = g.pointAt('outfield', mk.t, 0);
      const h = H[Math.round(mk.t * (H.length - 1))] ?? 3, ph = Math.min(2.8, (h - 0.16) * 0.7);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(ph * 2, ph), standard({ map: texture(c), roughness: 0.7 }));
      m.position.set(mk.x - q.nx * 0.08, (h - 0.16) / 2, mk.z - q.nz * 0.08);
      m.rotation.y = Math.atan2(-q.nx, -q.nz);
      m.receiveShadow = true;
      group.add(m);
    }
  }
  if (!(await step(0.6))) return bail();

  // ---- 전광판 ----
  const dark = standard({ color: 0x0a0e18, roughness: 0.6, metalness: 0.4 });
  owned.push(dark);
  const board = { tex: null, ctx: null, W: 0, H: 0 };
  {
    const s = g.scoreboard;
    board.W = 1536;
    board.H = Math.min(1024, Math.round((1536 * s.height) / s.width));
    const [c, x] = canvas2d(board.W, board.H);
    board.ctx = x;
    board.tex = texture(c);
    drawBoard(x, board.W, board.H, signage);
    const sbg = new THREE.Group();
    const part = (geo) => { const m = new THREE.Mesh(geo, dark); m.castShadow = m.receiveShadow = true; sbg.add(m); return m; };
    part(new THREE.BoxGeometry(s.width + 1.2, s.height + 1.2, 1.6));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(s.width, s.height), basic({ map: board.tex, color: new THREE.Color(1.5, 1.5, 1.5) }));
    board.face = face.material;
    face.position.z = 0.95; // 틀 앞면에서 15cm — 좌석 시야(가까운 면 0.1m)에서 150m 밖 깊이 정밀도로도 틀과 겹쳐 깜빡이지 않는다
    sbg.add(face);
    for (const sx of [-0.3, 0.3]) part(new THREE.BoxGeometry(1.4, s.y, 1.4)).position.set(sx * s.width, -s.height / 2 - s.y / 2, 0);
    sbg.position.set(s.x, s.y + s.height / 2, s.z);
    sbg.rotation.y = s.yaw;
    group.add(sbg);
  }

  // ---- 조명탑: 격자 기둥(네 다리 + 가로대 + 엇갈린 사재)과 램프 판. 램프는 그라운드 쪽에서만 빛나고, 번짐은 작게 + 연무에 번진 큰 빛무리 ----
  // 돔: 빛이 나오는 천장의 네 자리에 매단 조명 묶음(그라운드 쪽으로 숙인 밝은 판 + 천장에 건 줄) — 기구가 안 보이면 돔 안의 빛이 어디서 오는지 읽히지 않는다
  if (g.dome) for (const p of posts) {
    const yaw = Math.atan2(center[0] - p.x, center[2] - p.z), cs = Math.cos(yaw), sn = Math.sin(yaw);
    M.glow.box(p.x, p.y, p.z, 6, 0.25, 1.4, yaw, new THREE.Color(3.2, 3.3, 3.6));
    M.steel.box(p.x, p.y + 0.5, p.z, 6.4, 0.25, 1.8, yaw, KIND.mast[1]);
    for (const s of [-5, 5]) M.steel.beam([p.x + cs * s, p.y + 0.6, p.z - sn * s], [p.x + cs * s, p.y + 12, p.z - sn * s], 0.08, KIND.mast[1]);
  }
  if (g.lights.length) {
    const heads = [], fronts = [], glows = [], faces = [];
    // lightStyle 'pole': 격자 탑 대신 굵은 기둥과 작은 램프 판(램프 자리 lamps 는 조명을 지을 때 정했다)
    const pole = model.data.lightStyle === 'pole', col = KIND.mast[1];
    for (const l of lamps) {
      const { x, z, H, base, on } = l;
      const hw = pole ? 4 : 5.5, hh = pole ? 2.4 : 3.2, top = H - 2.6;
      if (pole) M.steel.beam([x, base, z], [x, top, z], 0.8, col);
      else {
        const W = on ? 0.7 : 1.1, cs = Math.cos(l.yaw), sn = Math.sin(l.yaw), n = Math.max(2, Math.round((top - base) / 2.6));
        const leg = (i, y) => { const [a, b] = [[-W, -W], [W, -W], [W, W], [-W, W]][i % 4]; return [x + a * cs + b * sn, y, z - a * sn + b * cs]; };
        for (let i = 0; i < 4; i++) M.steel.beam(leg(i, base), leg(i, top), 0.2, col);
        for (let k = 0; k < n; k++) for (let i = 0; i < 4; i++) {
          const y0 = base + ((top - base) * k) / n, y1 = base + ((top - base) * (k + 1)) / n;
          M.steel.beam(leg(i, y1), leg(i + 1, y1), 0.1, col);
          M.steel.beam(leg(i + (k % 2), y0), leg(i + 1 - (k % 2), y1), 0.1, col);
        }
      }
      const head = new THREE.BoxGeometry(hw * 2, hh * 2, 0.5).rotateX(0.36).translate(0, H, 0);
      const front = new THREE.PlaneGeometry(hw * 2 - 0.6, hh * 2 - 0.6).translate(0, 0, 0.3).rotateX(0.36).translate(0, H, 0);
      for (const geo of [head, front]) geo.rotateY(l.yaw).translate(x, 0, z);
      heads.push(head);
      fronts.push(front);
      glows.push(x + Math.sin(l.yaw) * 1.2, H - 0.3, z + Math.cos(l.yaw) * 1.2);
      faces.push(Math.sin(l.yaw), 0, Math.cos(l.yaw));
    }
    solid(mergeGeometries(heads), dark);
    group.add(new THREE.Mesh(mergeGeometries(fronts), basic({ map: lampTexture(), color: new THREE.Color(3.2, 3.3, 3.6) })));
    const facing = (pts, size, c) => {
      const halo = glowPoints(pts, size, c, glowTex);
      halo.geometry.setAttribute('facing', new THREE.Float32BufferAttribute(faces, 3));
      halo.material.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec3 facing;\nvarying float vFace;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvFace = smoothstep(-0.25, 0.55, dot(normalize(cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz), facing));');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vFace;')
          .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor *= vFace;');
      };
      return halo;
    };
    group.add(facing(glows, 16, new THREE.Color(1.0, 1.05, 1.2)), facing(glows, 130, new THREE.Color(0.14, 0.24, 0.5)));
  }

  // ---- 모은 면을 메시로 ----
  const conc = standard({ vertexColors: true, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  solid(M.conc.geometry(), conc);
  const steel = standard({ vertexColors: true, roughness: 0.5, metalness: 0.3, shadowSide: THREE.DoubleSide });
  solid(M.steel.geometry(), steel);
  const truss = solid(M.truss.geometry(), steel, false);
  // 통로 계단은 전체 보기에서 스스로 빛나 그릇의 방사형 짜임이 흰 선으로 읽힌다(update 가 좌석 발광과 같이 올리고 내린다)
  const aisleMat = standard({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, emissive: new THREE.Color(0.5, 0.56, 0.68), emissiveIntensity: 0 });
  aisleMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= smoothstep(25.0, 90.0, length(vViewPosition));'); }; // 좌석과 같은 거리 규칙
  solid(M.aisle.geometry(), aisleMat, false);
  solid(M.pad.geometry(), standard({ map: padTexture(), roughness: 0.7, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }));
  group.add(new THREE.Mesh(M.glow.geometry(), basic({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })));
  group.add(new THREE.Mesh(M.ribbon.geometry(), basic({ map: ribbonTex, color: new THREE.Color(1.5, 1.5, 1.5) })));
  if (M.room.count) group.add(new THREE.Mesh(M.room.geometry(), basic({ map: roomTexture(), color: new THREE.Color(1.2, 1.08, 0.9) })));
  if (M.pool.count) group.add(new THREE.Mesh(M.pool.geometry(), basic({ map: glowTex, color: new THREE.Color(0.95, 1.08, 1.4), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  if (M.roofTop.count) {
    const top = new THREE.Mesh(M.roofTop.geometry(), standard({ color: 0x050b18, roughness: 0.35, envMapIntensity: 0.3, transparent: true, opacity: 0.4, depthWrite: false }));
    top.renderOrder = 3;
    group.add(top);
  }
  if (M.net.count) {
    // 그물: 한 장(0.8m)에 16눈. 실은 눈 폭의 1/16 — 앞 열 바로 앞에서도 가는 그물로 읽히고 멀리서는 옅은 막이 된다
    group.add(new THREE.Mesh(M.net.geometry(), basic({ map: paint(256, 256, (x) => {
      x.strokeStyle = 'rgba(6,9,16,0.85)';
      x.lineWidth = 1;
      for (let i = 0; i < 256; i += 16) { x.beginPath(); x.moveTo(i + 0.5, 0); x.lineTo(i + 0.5, 256); x.moveTo(0, i + 0.5); x.lineTo(256, i + 0.5); x.stroke(); }
    }), transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide })));
  }
  if (!(await step(0.7))) return bail();

  // ---- 좌석: 전부 인스턴스 의자 ----
  const N = model.sections.length;
  const sectionIndex = new Map(model.sections.map((s, i) => [s.id, i]));
  // 구역 상태(r 가리킴, g 열린 구역, b 등급 고르기: 0 어둡게 · 128 그대로 · 255 밝게)
  const secData = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) secData[i * 4 + 2] = 128;
  const secTex = new THREE.DataTexture(secData, N, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  secTex.needsUpdate = true;
  owned.push(secTex);
  // 좌석 글자: 외야 스탠드의 긴 좌석 구간(없으면 3루 쪽 위층 내야)에 구장 영문 이름을 좌석 색으로
  const wordText = model.data.seatWord || model.id.toUpperCase();
  let wordTier = null, wordT = null;
  for (const t of g.tiers) {
    if (t.curve !== 'outfield' || t.rows < 8) continue;
    // 좌측 외야(기본 전체 보기에서 가로로 누운 스탠드)를 먼저 — 우측은 세로로 서서 읽기 어렵다
    const score = (sp) => (sp[1] - sp[0]) * ((sp[0] + sp[1]) / 2 < 0.45 ? 1 : 0.4);
    for (const sp of t.spans) if (!wordT || score(sp) > score(wordT)) { wordTier = t; wordT = sp; }
  }
  if (!wordTier) {
    wordTier = g.tiers.filter((t) => t.curve === 'infield' && t.rows >= 8).sort((a, b) => b.back.d - a.back.d)[0];
    if (wordTier) wordT = [Math.max(0.07, wordTier.spans[0][0]), 0.37];
  }
  if (wordT) {
    // 글자 한 자에 13m 안팎이 되게 구간 가운데를 잘라 쓴다. [글자 왼쪽 끝 t, 오른쪽 끝 t] — 그라운드에서 볼 때 왼쪽→오른쪽
    const c = g.curves[wordTier.curve], mid = (wordT[0] + wordT[1]) / 2;
    const half = Math.min((wordT[1] - wordT[0]) / 2 - 0.012, (wordText.length * 13) / c.length / 2);
    wordT = readSign(g, wordTier.curve, mid) > 0 ? [mid - half, mid + half] : [mid + half, mid - half];
  }
  const wordPx = drawWord(wordText).getContext('2d').getImageData(0, 0, 512, 64).data;

  const U = { uSecTex: { value: secTex }, uRest: { value: 0 }, uFocus: { value: 0 }, uSeat: { value: -1 }, uGlow: { value: GLOW.overview }, uNear: { value: 0 }, uDim: { value: 1 }, uGate: { value: 0 }, uLamp: { value: new THREE.Vector2() }, uKey: { value: new THREE.Vector2(center[0], 1 / radius) } }; // uKey: 주광(1루 쪽 탑)을 마주 보는 3루 쪽 스탠드가 10% 밝고 등진 쪽이 10% 어둡다
  const seatMat = standard({ vertexColors: true, roughness: 0.55, side: low ? THREE.DoubleSide : THREE.FrontSide });
  seatMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aSeat;\nuniform sampler2D uSecTex;\nuniform float uRest, uFocus, uSeat, uGlow, uNear, uDim, uGate;\nuniform vec2 uKey, uLamp;\nvarying vec3 vGlow;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n' + SEAT_VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;')
      // 플라스틱 윤은 남기되 멀리서 좌석 색이 흰 반사로 바래지 않게 정반사를 줄인다
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.35;\nmaterial.specularColorBlended *= 0.35;');
  };
  const chairs = new THREE.InstancedMesh(chairGeometry(low), seatMat, Math.max(1, seatCount));
  chairs.count = seatCount;
  chairs.castShadow = chairs.receiveShadow = true;
  const seatAttr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, seatCount) * 2), 2);
  chairs.geometry.setAttribute('aSeat', seatAttr);
  {
    const m4 = new THREE.Matrix4(), c = new THREE.Color(), rs = random(77);
    model.sections.forEach((s, si) => {
      const sh = g.sections[s.id];
      if (!sh || s.kind !== 'seats') return;
      const tier = tierById[sh.tier], rows = s.rows.length, half = tier.rowDepth / 2, tone = 0.92 + 0.16 * rs(), cn = tier.canopy, tm = (sh.t[0] + sh.t[1]) / 2;
      // 좌석 글자 가림판에서 이 좌석 자리를 읽는다: 구역의 첫 열·끝 열 길이로 열마다 좌석의 가로 자리를 구한다
      const len = (d) => { let L = 0, p = g.pointAt(sh.curve, sh.t[0], d); for (let k = 1; k <= 24; k++) { const q = g.pointAt(sh.curve, sh.t[0] + ((sh.t[1] - sh.t[0]) * k) / 24, d); L += Math.hypot(q.x - p.x, q.z - p.z); p = q; } return L; };
      const lenF = len(sh.d[0] + half), lenB = len(sh.d[1] - half);
      const W = wordT && tier === wordTier ? [(sh.t[0] - wordT[0]) / (wordT[1] - wordT[0]), (sh.t[1] - wordT[0]) / (wordT[1] - wordT[0])] : null;
      const onWord = W && Math.max(...W) > 0 && Math.min(...W) < 1, v0 = tier.bands[sh.band].rowFrom / tier.rows;
      for (let r = 0, k = 0; r < rows; r++) {
        const m = s.rows[r], rowLen = lenF + (lenB - lenF) * (rows > 1 ? r / (rows - 1) : 0), start = rowLen / 2 - (m - 1) * 0.25;
        // low: 지붕 밑 줄은 그림자 대신 색을 어둡게
        const roofed = low && cn && tm >= cn.t[0] && tm <= cn.t[1] && sh.d[0] + (r + 0.5) * tier.rowDepth >= cn.d[0] ? 0.42 : 1;
        for (let q = 0; q < m; q++, k++) {
          const i = s.firstSeatIndex + k;
          let word = false;
          if (onWord) {
            const u = W[0] + (W[1] - W[0]) * ((start + q * 0.5) / rowLen), v = v0 + (r + 0.5) / tier.rows;
            word = u >= 0 && u <= 1 && wordPx[(Math.min(63, Math.floor((1 - v) * 64)) * 512 + Math.min(511, Math.floor(u * 512))) * 4] > 127;
          }
          // 파랑 한 계열: 구역마다 농도가 조금 다르고 좌석마다 ±4%
          if (word) c.copy(SEAT.word).multiplyScalar(0.94 + 0.06 * rs());
          else c.setHSL(0.548 + (rs() - 0.5) * 0.012, 0.82, 0.34 * tone * (0.96 + 0.08 * rs()), THREE.SRGBColorSpace);
          chairs.setColorAt(i, c.multiplyScalar(roofed));
          m4.makeRotationY(sb[i * 4 + 3]).setPosition(sb[i * 4], sb[i * 4 + 1], sb[i * 4 + 2]);
          chairs.setMatrixAt(i, m4);
          seatAttr.array[i * 2] = si;
        }
      }
    });
  }
  chairs.computeBoundingSphere();
  group.add(chairs);
  if (!(await step(0.85))) return bail();

  const hl = { hover: -1, open: -1, zone: null, rest: false };
  const cur = { mode: null, viewP: null, viewF: null, focus: 0, dim: 1, swapIn: 0, rank: '', spot: 0, wide: 0, wideTo: 0, lit: false, slide: 1, away: Infinity };
  // 구역 빛이 갈 자리 [빛, 자리, 겨눈 점] — 가까이 보는 자리끼리 옮길 때(cur.lit)는 껐다 켜지 않고 update 가 카메라와 같은 걸음(cur.slide, 0.7초)으로 거기까지 옮긴다
  const spots = [areaSpot, wallSpot].map((l) => [l, l.position.clone(), l.target.position.clone()]); // 처음에는 제자리 — 지붕 기구가 없는 구장의 wallSpot 은 끝까지 여기 머문다
  const snap = ([l, at, to]) => { l.position.copy(at); l.target.position.copy(to); };
  const ease = (s) => (s < 0.5 ? 4 * s * s * s : 1 - (-2 * s + 2) ** 3 / 2); // stage 의 비행과 같은 가감속
  const seatIndexOf = (h) => {
    const s = h && model.sectionById[h.sectionId];
    if (!s || !(h.row < s.rows.length) || !(h.seat < s.rows[h.row])) return -1;
    let k = h.seat;
    for (let r = 0; r < h.row; r++) k += s.rows[r];
    return s.firstSeatIndex + k;
  };

  // ---- 구역 대리 메시(집기) ----
  const proxyPos = [], proxyIdx = [], triSec = [];
  model.sections.forEach((s, si) => {
    const sh = g.sections[s.id];
    if (!sh) return;
    const ts = tSamples(g, sh.curve, sh.t[0], sh.t[1], sh.d[1], 1.5);
    const base = proxyPos.length / 3;
    for (const t of ts) {
      const f = g.pointAt(sh.curve, t, sh.d[0]), b = g.pointAt(sh.curve, t, sh.d[1]);
      proxyPos.push(f.x, sh.y[0] + 0.5, f.z, b.x, sh.y[1] + 0.5, b.z);
    }
    for (let k = 0; k + 1 < ts.length; k++) {
      const a = base + 2 * k;
      proxyIdx.push(a, a + 1, a + 3, a, a + 3, a + 2);
      triSec.push(si, si);
    }
  });
  const proxyGeo = new THREE.BufferGeometry();
  proxyGeo.setAttribute('position', new THREE.Float32BufferAttribute(proxyPos, 3));
  proxyGeo.setIndex(proxyIdx);
  proxyGeo.computeBoundingSphere();
  const proxy = new THREE.Mesh(proxyGeo, basic({ side: THREE.DoubleSide }));
  owned.push(proxyGeo, proxy.material);

  const ray = new THREE.Vector3();
  // 구역 표의 한 칸(r 가리킴 · g 열린 구역)을 목표 쪽으로 한 걸음 섞는다 — 한 프레임에 딱 바뀌지 않게 update 가 프레임마다 부른다
  const mixSec = (i, ch, on, k) => {
    const to = on ? 255 : 0, v = secData[i * 4 + ch];
    if (v !== to) { secData[i * 4 + ch] = v + Math.sign(to - v) * Math.max(1, Math.round(Math.abs(to - v) * k)); secTex.needsUpdate = true; }
  };
  // 그 모드의 그림자·지붕 스포트·지붕 밑 뼈대. 그림자를 드리우는 두 등(towers 앞의 둘)은 그 자리 좌석이 마주 보는 탑에, 전체 보기에서는 가장 센 두 탑에 붙인다
  const aim = (spotsOnly) => {
    const near = cur.mode === 'section' || cur.mode === 'seat', P = near ? cur.viewP : null, f = cur.viewF;
    const rank = posts.map((p, i) => [P ? p.w * Math.max(0.05, ((p.x - P[0]) * f[0] + (p.z - P[2]) * f[1]) / Math.hypot(p.x - P[0], p.z - P[2])) : p.w, i]).sort((a, b) => b[0] - a[0]).map((r) => r[1]);
    if (!spotsOnly && rank.slice(0, 2).join() !== cur.rank) {
      cur.rank = rank.slice(0, 2).join();
      rank.forEach((pi, li) => place(towers[li], posts[pi]));
      handle.shadowDirty = true;
    }
    truss.visible = near;
    cur.spot = 0;
    const lit = cur.lit;
    cur.lit = near;
    if (!P) return;
    const near1 = fixtures.map((o) => [Math.hypot(o.pos[0] - P[0], o.pos[2] - P[2]), o]).sort((a, b) => a[0] - b[0])[0];
    const roofed = !(cur.mode === 'section' && cur.open) && near1 && near1[0] <= 60; // 내려다보는 외야 구역은 60m 안에 내야 지붕 끝 기구가 있어도 지붕 밑이 아니다 — 그 기구 빛은 구역에 닿지 않아 끝 구역만 양옆이 검었다
    // 지붕 기구가 없는 스탠드(외야)의 구역 보기: 둘레를 비출 빛이 areaSpot 뿐이라 더 멀리·높이서 넓고 세게 비춘다(좌우 두세 구역과 담장까지 읽히게). 돔은 실내 등이 따로 있어 뺀다
    // 돔의 내려다보는 외야 구역(cur.open)은 세기는 그대로 두고 자리만 멀리·높이 — 가까운 자리에서는 빛이 구역 한 칸에만 떨어져 화면에 든 양옆 스탠드가 검다
    const wide = cur.mode === 'section' && !roofed && (!g.dome || cur.open);
    cur.wideTo = wide && !g.dome ? 1 : 0;
    const [out, up, back] = wide ? [24, 34, 8] : [17, 17, 0]; // 넓게 비출 때는 빛 가운데를 스탠드 쪽으로 물린다 — 그라운드만 밝아지지 않게
    spots[0][1].set(P[0] + f[0] * out, P[1] + up, P[2] + f[1] * out);
    spots[0][2].set(P[0] - f[0] * back, P[1], P[2] - f[1] * back);
    if (!lit) snap(spots[0]);
    if (!roofed) return;
    spots[1][1].set(...near1[1].pos);
    spots[1][2].set(...near1[1].aim);
    if (!lit || wallSpot.intensity < 1) snap(spots[1]); // 꺼져 있던 빛은 미끄러질 것 없이 바로 놓는다
    cur.spot = 1;
    U.uLamp.value.x = near1[1].pos[1];
  };

  const handle = {
    group,
    environment,
    shadowDirty: true,
    hookTurn: g.dome ? [0.25, 0.55] : undefined, // 돔: 좌석 ↔ 전체 보기 비행에서 시선을 일찍 구장 가운데로 넘긴다 — 늦으면 껍질을 나가는 프레임에 화면에 걸려 있던 어두운 천장이 한 번에 사라진다

    pickSection(raycaster) {
      const hit = raycaster.intersectObject(proxy, false)[0];
      return hit ? model.sections[triSec[hit.faceIndex]]?.id ?? null : null;
    },

    pickSeat(raycaster, id) {
      const s = model.sectionById[id];
      if (!s || s.kind !== 'seats') return null;
      // 보이는 의자 = 광선이 처음 만나는 의자. 좌석 점까지의 거리로 고르면 앞줄 등받이 위쪽을 가리킬 때 뒷줄이 잡힌다.
      // 좌석마다 광선을 그 좌석 자리로 옮겨(보는 쪽이 +z) 상자와 만나는 거리를 구한다. 등받이는 뒤로 누워 있어 z 를 높이만큼 밀어서 곧은 상자로 본다
      const { origin: o, direction: d } = raycaster.ray;
      const first = (boxes) => {
        let best = -1, bt = Infinity;
        for (let k = 0; k < s.seatCount; k++) {
          const i = (s.firstSeatIndex + k) * 4;
          if (raycaster.ray.distanceSqToPoint(ray.set(sb[i], sb[i + 1] + 0.45, sb[i + 2])) > 0.49) continue;
          const c = Math.cos(sb[i + 3]), sn = Math.sin(sb[i + 3]), px = o.x - sb[i], py = o.y - sb[i + 1], pz = o.z - sb[i + 2];
          for (const [hw, y0, y1, z0, z1, lean] of boxes) {
            const O = [px * c - pz * sn, py, px * sn + pz * c - lean * (py - y0)], D = [d.x * c - d.z * sn, d.y, d.x * sn + d.z * c - lean * d.y], lo = [-hw, y0, z0], hi = [hw, y1, z1];
            let t0 = 0, t1 = bt;
            for (let a = 0; a < 3 && t0 <= t1; a++) {
              const ta = (lo[a] - O[a]) / D[a], tb = (hi[a] - O[a]) / D[a];
              t0 = Math.max(t0, Math.min(ta, tb));
              t1 = Math.min(t1, Math.max(ta, tb));
            }
            if (t0 <= t1 && t0 < bt) { bt = t0; best = k; }
          }
        }
        return best;
      };
      let best = first(CHAIR);
      if (best < 0) best = first(CELL); // 의자에 안 닿으면(의자 사이 틈·의자 밑 바닥) 그 자리의 좌석 칸으로
      if (best < 0) return null;
      let row = 0;
      while (best >= s.rows[row]) best -= s.rows[row++];
      return { row, seat: best };
    },

    pickGround: () => null,

    setHighlight({ hover, open, seat, zone, rest }) {
      const next = { hover: sectionIndex.get(hover) ?? -1, open: sectionIndex.get(open) ?? -1, zone: zone ?? null, rest: !!rest };
      // 가리킨 구역(r)과 열린 구역 표시(g)는 update 가 섞어 넣는다
      if (next.zone !== hl.zone) model.sections.forEach((s, i) => { secData[i * 4 + 2] = next.zone ? (s.zoneId === next.zone ? 255 : 0) : 128; });
      secTex.needsUpdate = true;
      U.uSeat.value = seatIndexOf(seat?.sectionId ? seat : null);
      Object.assign(hl, next);
    },

    setSeatStates(id, arr) {
      const s = model.sectionById[id];
      if (!s || s.kind !== 'seats' || arr.length !== s.seatCount) return;
      for (let k = 0; k < arr.length; k++) seatAttr.array[(s.firstSeatIndex + k) * 2 + 1] = arr[k];
      seatAttr.addUpdateRange(s.firstSeatIndex * 2, arr.length * 2);
      seatAttr.needsUpdate = true;
    },

    setSignage(s) {
      signage = s;
      drawBoard(board.ctx, board.W, board.H, s);
      board.tex.needsUpdate = true;
      drawRibbon(rx, 2048, 64, s);
      ribbonTex.needsUpdate = true;
    },

    view(mode, p, aspect) {
      const s = model.sectionById[p.sectionId];
      if (!s || s.kind !== 'seats') return null;
      if (mode === 'seat') {
        const q = model.seatPosition(s.id, p.row, p.seat);
        if (!q) return null;
        cur.viewP = q;
        cur.viewF = model.seatFacing(s.id, p.row, p.seat);
        // 그라운드 가운데보다 조금 위를 본다 — 앞좌석이 화면을 덜 차지하고 스탠드 위 연무 띠가 들어온다.
        // 지붕 밑 좌석은 처마가 화면 위 6분의 1 쯤에 걸리게 시선을 더 든다(머리 위 지붕 밑면·트러스·기구가 들어온다 — 수평에서 8° 위까지만. 처마가 머리 바로 위인 앞쪽 줄은 그대로 둔다)
        const f = model.focus, dist = Math.hypot(q[0] - f[0], q[2] - f[2]), eye = q[1] + 1.15;
        const sh = g.sections[s.id], tier = tierById[sh.tier], cn = tier.canopy, d = sh.d[0] + (p.row + 0.5) * tier.rowDepth, tm = (sh.t[0] + sh.t[1]) / 2;
        let ty = f[1] + dist * 0.06;
        const up = cn && tm >= cn.t[0] && tm <= cn.t[1] && d > cn.d[0] ? Math.atan2(cn.y + ROOF_LIFT - eye, d - cn.d[0]) - 22 * D2R : 1;
        if (up < 12 * D2R) ty = Math.max(ty, eye + dist * Math.tan(Math.min(8 * D2R, up)));
        return { position: [q[0], eye, q[2]], target: [f[0], ty, f[2]], fov: 58, look: true };
      }
      // 구역 보기: 그라운드 쪽에서 구역을 정면에서 옆으로 12° 비껴(계단 선이 모이고 띠 전광판이 기운다), 좌우로 두 구역씩 더 보일 만큼 물러난다(구역 폭이 화면 폭의 18% — 세로 화면은 절반).
      // 줄 수가 적고 넓은 아래층은 그 거리에서 얇은 띠가 되므로, 구역 높이가 화면의 16% 는 되게 다가간다(폭 34% 까지).
      const mid = Math.floor(s.rows.length / 2);
      const [fx, fz] = model.seatFacing(s.id, mid, Math.floor(s.rows[mid] / 2));
      const [cx, cy, cz] = s.center, sy = g.sections[s.id].y;
      let w0 = Infinity, w1 = -Infinity, d0 = Infinity, d1 = -Infinity;
      for (const [x, z] of s.outline) {
        const u = (x - cx) * -fz + (z - cz) * fx, v = (x - cx) * fx + (z - cz) * fz;
        w0 = Math.min(w0, u); w1 = Math.max(w1, u); d0 = Math.min(d0, v); d1 = Math.max(d1, v);
      }
      // 위층은 윗줄 높이에서 조금 내려다본다(좌석 윗면이 보이고, 넓은 화각으로 뒷벽·지붕 밑 뼈대가 화면 위에 들어온다). 아래층은 뒤에 위층이 있으면 낮은 자리에서 조금 올려다보아 위층·지붕이 화면 위를 채우고,
      // 뒤가 트인 스탠드(외야)는 조금 위에서 내려다본다(빈 하늘이 넓게 들어오지 않는다)
      const sh = g.sections[s.id], tm = (sh.t[0] + sh.t[1]) / 2, here = tierById[sh.tier];
      const backed = g.tiers.some((o) => o.curve === sh.curve && o.bands[0].d[0] > here.back.d - 1 && o.spans.some(([a, b]) => tm >= a && tm <= b));
      // 뒤에 다른 층이 없는 외야 스탠드(open)는 24° 위에서 내려다본다 — 마주 보면 화면 절반이 스탠드 너머 하늘과 바깥이라 어둡고 비어 보인다
      const open = sh.curve !== 'infield' && !backed;
      const el = (open ? 24 : cy > 10 ? 5 : backed ? 4 : 10) * D2R, fov = !open && cy > 10 ? 44 : 40, th = Math.tan((fov * D2R) / 2);
      const wDist = (f) => (w1 - w0) / f / 2 / (th * aspect);
      const hDist = ((sy[1] - sy[0]) * Math.cos(el) + (d1 - d0) * Math.sin(el)) / 0.16 / 2 / th;
      let dist = THREE.MathUtils.clamp(aspect >= 1 ? THREE.MathUtils.clamp(hDist, wDist(0.34), wDist(0.16)) : wDist(0.5), 24, 80);
      // 내려다보는 각은 둘 중 작은 쪽: 구역 맨 뒷줄이 화면 위 70% 선(세로 화면은 위 글자 줄을 피해 60%)에 닿는 각, 담장 밑이 화면 아래 30% 선에 닿는 각. 높은 스탠드는 둘이 함께 들어올 때까지 물러난다.
      // 세로 화면은 뒷줄 각만 쓴다 — 구역을 위에 붙여야 아래에서 올라오는 좌석 시트에 덜 가린다(잔디는 긴 화면 아래쪽에 어차피 든다)
      const pitch = (D) => [Math.atan2(cy + D * Math.sin(el) - sy[1], D * Math.cos(el) - d0) + Math.atan((aspect < 1 ? 0.6 : 0.7) * th), Math.atan2(cy + D * Math.sin(el), D * Math.cos(el) - d1 - sh.d[0]) - Math.atan(0.3 * th)];
      if (open && aspect >= 1) while (dist < 80 && pitch(dist)[0] < pitch(dist)[1]) dist *= 1.03;
      const hd = dist * Math.cos(el), py = cy + dist * Math.sin(el);
      // 옆으로 비낀 자리에서 파울 폴대가 구역 앞을 가르면(카메라에서 본 폴대 방위가 구역 폭의 가운데 80% 안) 반대쪽으로 비낀다 — 폴대 바로 뒤 구역(잠실·사직의 1루 쪽 끝)
      const at = (sg) => [cx + (fx * SIDE[0] - sg * fz * SIDE[1]) * hd, cz + (fz * SIDE[0] + sg * fx * SIDE[1]) * hd];
      const cut = ([px, pz]) => {
        const b = (x, z) => Math.atan2((x - px) * (cz - pz) - (z - pz) * (cx - px), (x - px) * (cx - px) + (z - pz) * (cz - pz)), bs = s.outline.map(([x, z]) => b(x, z));
        const b0 = Math.min(...bs), b1 = Math.max(...bs), far = Math.max(...s.outline.map(([x, z]) => Math.hypot(x - px, z - pz)));
        return g.foulPoles.some((fp) => Math.hypot(fp.x - px, fp.z - pz) < far && b(fp.x, fp.z) > b0 + (b1 - b0) * 0.1 && b(fp.x, fp.z) < b1 - (b1 - b0) * 0.1);
      };
      const [px, pz] = cut(at(1)) && !cut(at(-1)) ? at(-1) : at(1);
      cur.viewP = s.center;
      cur.viewF = [fx, fz];
      cur.open = open;
      return {
        position: [px, py, pz],
        target: [cx, open ? py - Math.tan(aspect < 1 ? pitch(dist)[0] : Math.min(...pitch(dist))) * hd : cy + dist * (cy <= 10 && backed ? 0.07 : cy > 10 ? -0.1 : -0.065), cz], fov, look: false, // 화면 아래 글자·단추 줄을 피해 조금 위에 놓는다(위층을 올려다보는 아래층은 가운데보다 조금 아래)
      };
    },

    // 모드에 들어갈 때마다 stage 가 부른다 — 화면 톤을 돌려주고, 그 모드의 그림자 범위·지붕 스포트를 맞춘다.
    // 그림자 범위는 날아가는 도중에 바꾼다 — 가까이 보는 자리로는 0.3초 뒤, 전체 보기로는 0.55초 뒤(카메라가 그라운드 위를 낮게 지나는 0.3초에 바꾸면 화면 가득한 잔디에 스탠드 그림자가 한 프레임에 생긴다). 처음이거나 바로 옮기는(instant) 때는 곧바로
    look(mode, instant) {
      const first = cur.mode === null;
      cur.mode = mode;
      if (first || instant) { cur.swapIn = 0; cur.lit = false; cur.away = Infinity; U.uGate.value = +(mode === 'section' || mode === 'seat'); aim(); } else { // 날지 않고 바로 옮겨질 때는 거리 문턱(uGate)도 바로 그 모드 값으로
        cur.swapIn = mode === 'section' || mode === 'seat' ? 0.3 : 0.55;
        if (cur.lit && (mode === 'section' || mode === 'seat')) { cur.slide = 0; aim(true); } // 가까이 보는 자리끼리: 구역 빛은 지금부터 옮기고 탑 바꿔 꽂기만 0.3초 뒤에
      }
      const look = LOOKS[mode] ?? LOOKS.overview;
      skyFog.set(look.fog[0]);
      return look;
    },

    // 구도는 구장마다 저절로: 가로 화면은 경기장 + 광장 둘레가, 세로 화면은 경기장 건물이 화면 폭에 들게(좌석 면은 fill 로 묶지 않는다)
    overview: (aspect) => (aspect < 1 ? { elevation: 70 * D2R, fill: 0.99, xfill: 0.98, azimuth: 0, frame: hull } : { elevation: 48 * D2R, fill: 0.99, xfill: 0.8, frame: ring(PLAZA) }),

    update(dt, time) {
      const k = 1 - Math.exp(-dt * 7), mode = cur.mode ?? 'overview';
      if (cur.swapIn > 0 && (cur.swapIn -= dt) <= 0) aim();
      cur.focus += ((mode === 'section' ? 1 : 0) - cur.focus) * k;
      U.uFocus.value = cur.focus;
      U.uNear.value += ((mode === 'seat' ? 1 : 0) - U.uNear.value) * k;
      if (mode === 'seat' || mode === 'section') U.uDim.value += ((mode === 'seat' ? 1 : 0) - U.uDim.value) * k;
      // 가까이 보는 모드를 떠난 지 0.9초(stage 의 비행은 0.8초 안에 끝난다)가 지나면 도착한 것이다 — 거리로 거르던 것을 푼다(uGate)
      cur.away = mode === 'seat' || mode === 'section' ? 0 : cur.away + dt;
      U.uGate.value += ((cur.away > 0.9 ? 0 : 1) - U.uGate.value) * k;
      U.uRest.value += ((hl.rest && hl.hover >= 0 && mode === 'overview' ? 1 : 0) - U.uRest.value) * k;
      cur.dim += ((DIM[mode] ?? 1) - cur.dim) * k;
      for (const l of towers) l.intensity = TOWER.power * l.userData.w * cur.dim;
      hemi.intensity += ((HEMI[mode] ?? 0.16) - hemi.intensity) * k;
      downLight.intensity += ((DOWN[mode] ?? 0) - downLight.intensity) * k;
      U.uGlow.value += ((GLOW[mode] ?? 0) * (low ? 1.4 : 1) - U.uGlow.value) * k; // low 는 번짐이 약해 좌석 면이 어둡게 나온다 — 같은 밝기로 보이게 올린다
      aisleMat.emissiveIntensity = U.uGlow.value / GLOW.overview;
      // 전체 보기를 오갈 때만 구역 빛을 껐다가 새 자리에서 켠다. 가까이 보는 자리끼리는 켜 둔 채 옛 자리에서 새 자리로 옮긴다(껐다 켜면 비행 가운데에서 장면 전체가 어두워진다)
      const off = cur.swapIn > 0 && !(cur.lit && (mode === 'section' || mode === 'seat'));
      let ks = k; // 옮겨 가는 동안은 세기도 같은 걸음으로 — 시간으로만 바꾸면 아직 보고 있는 옛 구역이 먼저 어두워진다
      if (cur.slide < 1) {
        const e0 = ease(cur.slide), e1 = ease((cur.slide = Math.min(1, cur.slide + dt / 0.7)));
        ks = (e1 - e0) / (1 - e0 || 1);
        for (const [l, at, to] of spots) { l.position.lerp(at, ks); l.target.position.lerp(to, ks); }
      }
      // 열린 구역 표시(조회 텍스처 g)도 같은 걸음으로 섞는다 — 한 번에 바꾸면 보고 있던 구역의 좌석 상태 색이 첫 프레임에 꺼진다
      // 가리킨 구역(r)은 모드가 바뀌는 동안(swapIn)에만 같은 걸음으로 — 구역에서 전체 보기로 나가는 첫 프레임에 빈·팔림 무늬가 가리킴 색 한 판으로 딱 바뀌지 않는다.
      // 그 밖에는 포인터에 바로 따라붙는다(4프레임에 93%). 열린 구역은 가리켜도 좌석 상태 색을 지킨다
      const kr = cur.swapIn > 0 ? ks : 1 - Math.exp(-dt * 40);
      for (let i = 0; i < N; i++) {
        mixSec(i, 0, i === hl.hover && i !== hl.open, kr);
        mixSec(i, 1, i === hl.open, ks);
      }
      wallSpot.intensity += ((off ? 0 : cur.spot * 240) - wallSpot.intensity) * ks;
      U.uLamp.value.y = wallSpot.intensity / 240;
      cur.wide += (cur.wideTo - cur.wide) * ks;
      areaSpot.intensity += ((off ? 0 : (AREA[mode] ?? 0) * (1 + 0.7 * cur.wideTo)) - areaSpot.intensity) * ks;
      skyK.value += ((SKY[mode] ?? 0.25) - skyK.value) * k;
      domeK.value += ((mode === 'seat' ? 1 : mode === 'section' ? 0.6 : 0) - domeK.value) * k;
      if (domeWash) domeWash.visible = (domeWash.material.opacity = domeK.value) > 0.004;
      mow.value += ((mode === 'seat' ? 0.2 : 0) - mow.value) * k;
      board.face.color.setScalar(1.5 - (0.8 - 0.4 * cur.wide) * cur.focus); // 구역 보기에서 전광판이 고른 구역보다 밝지 않게(지붕 없는 스탠드에서는 덜 줄인다 — 바로 옆에 서 있어 검게 죽는다)
      city.time.value = time;
      // 구역 보기에서는 스탠드 너머 도시가 좌석보다 튀지 않게 가라앉힌다. low 는 불빛을 가려 줄 건물 상자가 없어 좌석 시야의 지평선이 불빛 띠가 되므로 더 낮춘다
      city.gain.value += ((mode === 'section' ? 0.3 : mode === 'seat' ? (low ? 0.2 : 0.7) : 1) - city.gain.value) * k;
      city.single.opacity = city.gain.value;
      ribbonTex.offset.x = (ribbonTex.offset.x + dt * 0.06) % 1;
    },

    dispose,
  };
  document.fonts?.ready.then(() => handle.setSignage(signage)); // 글꼴이 늦게 실리면 전광판·띠 전광판을 다시 그린다
  return handle;
}
