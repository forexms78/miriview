// 야구장 장면 — SPEC.md 5절. 모양은 model.geo(src/model/ballpark.js 맨 위 주석)만으로 짓는다.
// 돌려주는 것의 모양은 stage.js 맨 위 주석이 정본이다. 캔버스 그림(색 지도·글자)은 ballpark-paint.js.
//
// 그리는 법 — 실제 형상에 실제 조명(three 의 표준 재질 · 스포트 · 그림자). 밝기를 그림에 굽지 않는다(예외는 맨 아래 줄)
//   형상   스탠드는 줄마다 디딤판+챌판 계단, 좌석은 전부 인스턴스 의자(앉는 판+등받이), 통로는 반 단 계단, 출입구 상자,
//          층 앞 난간, 층 사이 불 켜진 유리 방 띠, 지붕(짙은 색유리 판 + 밑면 + 트러스 + 등 기구),
//          맨 뒷줄 뒤의 두꺼운 테(RIM), 외벽(세로 리브가 있는 콘크리트 + 층마다 가는 빛줄 + 어두운 유리 + 출입문),
//          조명탑 격자, 광장(포장면 · 두 줄 가로등 · 깃대) + 둘레 도로, 도시 건물 상자
//   조명   경기장의 밤 — 주광은 조명탑 자리에서 그라운드를 겨눈 스포트(TOWER, 여섯 기까지 · 1루 쪽이 세다). 그라운드가 가장 밝고 스탠드는 맞은편 탑 빛을 비스듬히 받는다
//          + 아주 약한 달빛(방향광, 그림자 없음) + 옅은 반구광(HEMI). 모드마다 전체 세기가 다르고(DIM · HEMI · DOWN · AREA — 탑은 어느 보기에서도 켜져 있다), 가까이 보는 두 보기에서는 탑끼리의 몫도 바뀐다(wSeat)
//          구역·좌석 보기에서는 wallSpot(가장 가까운 지붕 기구 → 뒷벽) · areaSpot(보는 자리 둘레 좌석 줄) · downLight(곧게 내려오는 옅은 빛)이 켜진다
//   그림자 탑 스포트 가운데 둘만(2048²). 가까이 보는 모드에서는 그 자리를 마주 보는 탑 둘로 바꿔 꽂는다(aim — 빛 개수는 그대로라 셰이더를 다시 짓지 않는다). 바꿀 때마다 shadowDirty
//   발광   빛이 나오는 자리에만 — 조명탑 램프, 지붕 기구 렌즈, 외벽 조명 띠, 전광판·띠 전광판, 출입구 안쪽, 방 안벽, 가로등 머리, 도시 창
//   좌석 강조  좌석마다 (구역 번호, 상태) 속성 + 구역 조회 텍스처(r 가리킴 · g 열린 구역 · b 등급)로 꼭짓점 셰이더에서 색을 정한다
//   low    그림자·GTAO 가 없다 — 의자 면에 꼭짓점 색으로 어둠을 굽고(지붕 밑 줄의 그늘은 좌석 빛 aLit 이 맡는다), 의자는 세 면, 도시 건물은 고리 한 겹만 세운다
//   아직 그림(무늬)인 것  그라운드의 선·흙·깎은 결(색 지도), 깎은 결은 좌석 시야에서만 셰이더로 진하게(uMow), 광장·도로의 포장 얼룩·줄눈·가로등과 출입문 빛 웅덩이·경기장 그림자(발광 지도 한 장), 지붕 밑 뒷벽의 기구 빛 자국(가산 판),
//          좌석·통로 계단이 받는 빛(어느 보기에서나 같은 식 — 조명탑 자리·겨냥으로 셈한 방향 빛 towerKey × 지붕 그늘 + 지붕 기구마다 떨어진 빛, 좌석마다 aLit 에 한 번 굽는다. 구역 보기에서는 지붕 기구 몫이, 좌석 시야에서는 가까운 의자에 새는 빛이 더해진다. 탑 그림자는 없다),
//          가까운 좌석 어둠과 발광 끔(카메라에서 25~90m — 거리로 정해, 좌석에서 날아오르는 첫 프레임에 앞 좌석이 하얗게 타지 않는다. 가까이 보는 동안과 나가는 비행에만 걸고 전체 보기에 도착하면 푼다, uGate), 돔 천장 등 고리와 안쪽 벽의 빛(uLit), 담장 패드 무늬, 방 안벽 밝기, 도시 창 불빛 대시
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAP, MID, loadKit, loadPlayers, kitPlayers, lineup, kitSeats, seatPose, seatShade, kitRails, vomitoryRow, railCuts, kitTowers, kitSoffit, kitFront, kitNet, kitBullpen, kitDugout, railFits, towerY, ROOF, LEG_X, LEG_TOP } from './kit.js';
import { surfaces, wearSeat, wearConc, SOIL_VARS, soil, BLOTCH, RAKE, plateGeometry, plateVert } from './surface.js';
import { carPark, grove, jamsilAround, jamsilBeyond, jamsilBlocks, jamsilOpen, jamsilRoad } from './jamsil-around.js';
import { townAround, townPlan } from './town-around.js';
import { canvas2d, texture, glowTexture, glowPoints, random, disposeTree, ease } from './util.js';
import { drawGround, drawScoreboard, CLOCK, drawRibbon, drawWord, paint, padTexture, adAtlas, towerAds, rimAds, AD_COUNT, roomTexture, lampTexture, blockPlates, NUM, NAVY, TRACK_SEAT, PEN } from './ballpark-paint.js';

const D2R = Math.PI / 180;
// 스포트 등의 빛이 닿지 않는 곳(세기 0 · 원뿔 밖 · 등진 면)은 그 등의 그늘 지도와 반사를 셈하지 않는다 — RE_Direct 가 확산과 반사 모두에 dotNL × 빛색을 곱하므로 그림은 같다(clearcoat 를 쓰면 제 법선이 따로라 같지 않다). three 의 조각을 바꾸므로 페스티벌 장면에도 걸린다
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(/(getSpotLightInfo[^;]*;)([\s\S]*?RE_Direct\([^;]*;)/, '$1\nif ( directLight.visible && dot( geometryNormal, directLight.direction ) > 0.0 ) {$2\n}');
const color = (hex) => new THREE.Color(hex);
const gray = (v) => new THREE.Color(v, v, v);
// 프로필 선분 종류 → [모으는 메시, 색(알베도)]. 밤이라 콘크리트는 어두운 남회색, 빛 웅덩이를 받는 판과 통로만 밝다
const KIND = {
  tread: ['conc', color('#161c28')], riser: ['conc', color('#0f141d')], walk: ['conc', color('#222a3a')],
  treadShade: ['conc', color('#0b0e15')], riserShade: ['conc', color('#07090e')],
  wall: ['conc', color('#1b2231')], cap: ['conc', color('#1a2030')], parapet: ['conc', color('#171c2a')],
  panel: ['conc', color('#343d52')], slab: ['conc', color('#465168')], box: ['conc', color('#151b27')],
  end: ['face', color('#4e4f52')], lawn: ['conc', color('#1d7d48')], screen: ['conc', color('#06090e')],
  dugout: ['conc', color('#04060a')], rimtop: ['conc', color('#10151f')], column: ['face', color('#76777a')], facade: ['face', color('#67686b')], ledge: ['face', color('#8a8b8e')],
  roofTop: ['roofTop', gray(1)], deck: ['deck', new THREE.Color(0.026, 0.026, 0.028)], roofSkin: ['deck', new THREE.Color(0.016, 0.025, 0.038)], purlin: ['truss', color('#6a7690')],
  beam: ['steel', color('#6a7690')], rail: ['steel', color('#4a546c')], roofUnder: ['steel', color('#2a3448')], mast: ['steel', color('#4a5670')],
  glass: ['glass', gray(1)], glassCap: ['steel', color('#8c95a8')],
  pad: ['pad', gray(1)], ribbon: ['ribbon', gray(1)], room: ['room', gray(1)], net: ['net', gray(1)],
  strip: ['glow', new THREE.Color(1.5, 1.62, 1.9)],
  cream: ['conc', color('#6a675d')], stair: ['conc', color('#1f2126')], stairFace: ['conc', color('#2a2d34')], hall: ['conc', color('#1f2126')], // 잠실의 크림색 콘크리트 벽과 그 계단, 벽 구멍 안쪽(바깥벽의 절반 밝기 — 콘크리트 색은 제곱근으로 옮겨진다)
};
const HUT = new THREE.Color(0.01, 0.0105, 0.012); // 수원 1루 폴 뒤 매점의 안쪽: 폭과 깊이를 사진으로 못 재 어둡고 단순하게
const FASCIA = new THREE.Color(0.018, 0.02, 0.025); // 폴 옆으로 이어지는 지붕 앞 테: 밤 사진에서 하늘보다 어둡다
const CURB = new THREE.Color(0.005, 0.0055, 0.007), ROOF_LIP = new THREE.Color(0.045, 0.049, 0.057); // 잠실 외야 테의 난간(위에서 보면 구장을 닫는 어두운 선) · 지붕 앞 테의 윗선. 탑 빛을 받지 않는다
const VISOR = new THREE.Color(3.2, 3.3, 3.6); // 지붕 위 탑: 등갓 윗면에 맺힌 빛(위에서 볼 때 등이 줄지어 달린 틀로 읽힌다)
const TOWER_LEG = [0.42, 0.28]; // 지붕 위 탑 다리의 밝기(등 바로 밑 → 지붕). 밤 사진에서 다리는 옆 하늘보다 화면 값 50 쯤 밝다
// LENS: 경기장을 비추는 등의 흰 렌즈 · LENS_WARM: 지붕 밑 · 복도 · 출입구 안쪽 등의 따뜻한 렌즈(그 밑의 빛 웅덩이 M.pool 과 같은 색조, 잠실만)
const HEAD = new THREE.Color(3.2, 2.9, 2.4), TAIL = new THREE.Color(1.6, 0.09, 0.05); // 달리는 차의 등
const WALK_LAMP = new THREE.Color(0.55, 0.38, 0.2), AISLE = color('#8f9ab2'), STEP_RISER = color('#646d82'), LENS = new THREE.Color(2.6, 2.8, 3.2), LENS_WARM = new THREE.Color(3.4, 2.8, 2.0), DOOR = new THREE.Color(0.85, 0.92, 1.1), DOOR_LOW = new THREE.Color(0.13, 0.16, 0.23);
const CREAM = KIND.cream[1].clone().multiplyScalar(0.12); // 잠실 출입구의 옆벽과 머리: 크림색 벽과 같은 콘크리트(표면 결과 줄눈을 같이 받는다)를 두 단 어둡게 — 밝으면 흰 문틀로 읽힌다. 디딤판보다는 밝게 둔다 — 그래야 conc 재질의 uFocus · uAll 이 가까이 볼 때 한 번 더 낮춘다
// 잠실 외벽(높이는 사진에서 갈비 간격 8m 로 잰 값): 벽 꼭대기에서 위 띠 0~2.0 · 틈 ~2.9 · 아래 띠 ~4.45, 그 밑은 안쪽으로 들어간다. deck 은 복도 바닥 높이.
// eave 는 지붕 밑면이 뒷벽 자리에서 끝 열 바닥보다 높은 만큼(기둥 폭 · 앉은 사람과 견줘 잰 값) — 앞 끝에서 거기까지 16도로 낮아진다
const JAM = { white: color('#93938d'), upper: 2, gap: 2.9, lower: 4.45, slope: 0.75, deep: 6.5, deck: 8, eave: 3.3 };
// 좌석 색(알베도) — 파랑 한 계열. 강조 색은 셰이더 상수
const SEAT = {
  word: color('#e6f0ff'), openFree: color('#00b4f5'), hover: color('#3fd8ff'),
  mine: color('#ffb238'), white: color('#ffffff'),
};
const CLUB = { LG: '#a50034', 두산: '#1a1748', KIA: '#c70125', 삼성: '#0a4ea2', 롯데: '#0b2a5b', SSG: '#ce0e2d', NC: '#1d467f', KT: '#22252b', 한화: '#f37321', 키움: '#6d1b2b' };
const clubOf = (name) => color(CLUB[Object.keys(CLUB).find((k) => name?.startsWith(k))] ?? '#5d6b80');
const SIDE = 12 * D2R; // 구역 보기에서 카메라가 정면에서 비끼는 각
// 잠실 앞벽 광고 [시작 토막, adAtlas 칸]. 토막은 왼쪽 폴에서 오른쪽 폴까지 222 — 불펜 끝 벽부터 더그아웃까지(52~91 · 131~170)와 그 끝에서 3m, 외야 쪽 5m 안은 비운다. 여기가 어느 좌석에서나 판이 끊기지 않는 자리다(홈 뒤 가운데 두 판만 먼 자리 4% 에서 끝이 가린다)
const WALL_ADS = [[3, 0], [13, 4], [22, 6], [32, 3], [41, 1], [94, 7], [102, 2], [115, 5], [123, 0], [176, 3], [185, 4], [195, 1], [204, 7], [214, 6]];
const PERIOD = { deck: 3, roofSkin: 0.7, roofTop: 0.7, ribbon: 0.95 * 64, room: 25.6, net: 0.8, pad: 48, glass: 1.5, tread: 4, treadShade: 4 };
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
    // 옆모습 prof([[d, y]…] 둘레 순서)를 옆으로 s0~s1 만큼 민 덩어리. P(d, y, side) 는 자리를 돌려주는 함수(통로 계단과 같은 꼴). r: 모서리를 이만큼 깎고 법선을 이어 둥글게 읽히게 한다
    prism(P, prof, s0, s1, col, r = 0) {
      const O = P(0, 0, 0), N = (...v) => P(...v).map((x, i) => x - O[i]), tri = (v) => THREE.ShapeUtils.triangulateShape(v.map((p) => new THREE.Vector2(...p)), []), way = Math.sign(THREE.ShapeUtils.area(prof.map((v) => new THREE.Vector2(...v))));
      let E = prof.map((a, i) => { const b = prof[(i + 1) % prof.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) * way, n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; return { a, b, na: n, nb: n }; });
      if (r) {
        const cut = (a, b) => { const k = r / Math.hypot(b[0] - a[0], b[1] - a[1]); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
        E = E.flatMap((e, i) => { const f = E[(i + 1) % E.length]; return [{ ...e, a: cut(e.a, e.b), b: cut(e.b, e.a) }, { a: cut(e.b, e.a), b: cut(f.a, f.b), na: e.na, nb: f.na }]; });
      }
      for (const { a, b, na, nb } of E) this.quad(P(...a, s0 + r), P(...b, s0 + r), P(...b, s1 - r), P(...a, s1 - r), N(...na, 0), N(...nb, 0), N(...nb, 0), N(...na, 0), col);
      const inn = (p, n) => [p[0] - n[0] * r, p[1] - n[1] * r], cap = E.map((e) => inn(e.a, e.na)); // 옆면은 r 만큼 줄고 그 둘레를 깎은 면이 잇는다
      for (const [s, q, m] of [[s0, s0 + r, -1], [s1, s1 - r, 1]]) {
        if (r) for (const { a, b, na, nb } of E) this.quad(P(...a, q), P(...b, q), P(...inn(b, nb), s), P(...inn(a, na), s), N(...na, 0), N(...nb, 0), N(0, 0, m), N(0, 0, m), col);
        for (const t of tri(cap)) this.tri(...t.map((i) => P(...cap[i], s)), N(0, 0, m), col);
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
// 법선은 선분의 진행 방향 왼쪽(위로 가면 그라운드 쪽, 아래로 가면 바깥쪽, 바깥으로 가면 위). on(k) 이 있으면 조각마다 색을 묻고 null 이면 건너뛴다(점선). step 이 있으면 uv.x 를 길이가 아니라 조각마다 그만큼씩 센다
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
      const [u0, u1] = s.step ? [k * s.step, (k + 1) * s.step] : [(sgn * A.len[k]) / period, (sgn * A.len[k + 1]) / period];
      const uvs = period && [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
      const ya = (i) => s.a[1] + g.lift(curve, ts[i], s.a[0], s.a[1]), yb = (i) => s.b[1] + g.lift(curve, ts[i], s.b[0], s.b[1]);
      mesh.quad(
        [A.x[k], ya(k), A.z[k]], [A.x[k + 1], ya(k + 1), A.z[k + 1]], [B.x[k + 1], yb(k + 1), B.z[k + 1]], [B.x[k], yb(k), B.z[k]],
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
function endCap(M, g, curve, t, outward, segs, col = KIND.end[1]) {
  const pts = [segs[0].a, ...segs.map((s) => s.b)].map(([d, y]) => [d, y + g.lift(curve, t, d, y)]);
  const tris = THREE.ShapeUtils.triangulateShape(pts.map(([d, y]) => new THREE.Vector2(d, y)), []);
  const q0 = g.pointAt(curve, t, 0), q1 = g.pointAt(curve, Math.min(1, t + 1e-4), 0), q2 = g.pointAt(curve, Math.max(0, t - 1e-4), 0);
  let tx = q1.x - q2.x, tz = q1.z - q2.z;
  const tl = Math.hypot(tx, tz);
  if (tl < 1e-6) { tx = q0.nz; tz = -q0.nx; } else { tx /= tl; tz /= tl; } // 부채꼴 안(같은 자리 표본)에서는 법선을 돌려 쓴다 — 0 벡터 법선은 조명 계산에서 NaN 이 된다
  const nrm = [tx * outward, 0, tz * outward];
  const P = pts.map(([d, y]) => { const q = g.pointAt(curve, t, d); return [q.x, y, q.z]; });
  for (const [a, b, c] of tris) M.face.tri(P[a], P[b], P[c], nrm, col);
}

// 층 단면: 앞벽(패드 · 층 사이 방 · 띠 전광판) → 난간 벽 → 밴드마다 줄 단위 계단(챌판 + 디딤판. 밴드 사이는 평평한 가로 통로)
// → 뒷벽 → 뒷벽 윗면 → 바깥 벽
// ribbon: 'wall' 이면 띠 전광판 자리를 민 크림색 벽으로, 그 밑의 방은 어두운 통로로(잠실)
// innerTop·innerBack: 앞 층 뒷벽 윗면 높이와 자리(d) · ledge: 앞 층 위로 솟은 층이 앞벽을 내미는 폭 · outer: 뒤에 다른 층이 없으면 뒷벽 윗면을 RIM 폭으로 넓힌다
// shadeFrom: low 품질에서 이 d 뒤의 줄은 지붕 그늘 색으로(그림자 지도가 없을 때 대신하는 어둠)
// 돌려주는 선분 배열에 방이 있으면 .room = {d:[앞, 안], y:[바닥, 천장]}, 바깥 벽 자리 .out, 뒷벽 윗면 높이 .top
// under: 잠실 바깥 벽 { y 띠 밑면 높이, slope 빗면 기울기, deep 들어간 깊이, deck 복도 바닥 } — 벽이 곧게 내려오지 않고 띠 밑에서 비스듬히 들어가 복도를 덮는다
function tierProfile(tier, innerTop, innerBack, ribbon, pad, ledge, outer, shadeFrom, under) {
  const segs = [];
  let cur;
  const to = (d, y, kind, v) => { segs.push({ a: cur, b: [d, y], kind, v }); cur = [d, y]; };
  const b0 = tier.bands[0], d0 = b0.d[0], fw = d0 - 0.3, top0 = b0.y[0] + 0.75;
  const rib = ribbon ? b0.y[0] - 0.25 : top0, plain = ribbon === 'wall';
  if (innerTop != null && rib - innerTop > 0.8) {
    const ly = b0.y[0] - 0.3, face = fw - ledge, roomTop = ribbon ? ly - 1 : ly;
    // 앞 층 뒷벽에서 여기까지 콘코스 바닥으로 메운다 — 층 사이가 틈이 아니라 한 덩어리 건물이 된다
    cur = [Math.min(innerBack + 0.5, face), 0];
    to(cur[0], innerTop, 'wall');
    if (roomTop - innerTop >= 0.8) {
      const deep = roomTop - innerTop >= 2 || plain ? ROOM : 0.25; // 층 사이가 낮으면 방 대신 얕게 들인 불 켜진 유리 띠(칸막이 없음)
      to(face + deep, innerTop, 'walk');
      to(face + deep, roomTop, plain ? 'screen' : 'room', [0, 1]);
      to(face, roomTop, 'wall');
      if (deep === ROOM && !plain) segs.room = { d: [face, face + ROOM], y: [innerTop, roomTop] };
    } else {
      if (cur[0] < face) to(face, innerTop, 'walk');
      to(face, roomTop, 'wall');
    }
    if (ribbon) to(face, ly, plain ? 'cream' : 'ribbon');
    to(fw, ly, 'rimtop');
    to(fw, top0, plain ? 'cream' : 'wall');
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
  to(back, top, under ? 'cream' : 'wall');
  if (under) {
    to(out - (under.y - top) / under.slope, top, 'rimtop');
    to(out - under.deep, under.y - under.deep * under.slope, 'wall');
    to(out - under.deep, under.deck, 'wall');
    to(out, under.deck, 'walk');
  } else to(out, top, outer ? 'rimtop' : 'cap');
  to(out, 0, 'wall');
  segs.out = out;
  segs.top = top;
  return segs;
}

// 의자 치수(좌석이 보는 쪽이 +z) — chairGeometry 가 이대로 짓고, 좌석 집기의 상자(CHAIR)도 여기서 나온다
const SEAT_L_MIN = 0.28, GRAY_L_MAX = 0.35; // 좌석 색 밤 보정의 명도 하한(남색) · 무채색 명도 상한(회색)
const SEAT_W = 0.21, PAN = [0.38, 0.45, -0.15, 0.24], BACK = [0.42, 0.88, -0.08, 0.05]; // 반폭 · 판 [아래, 위 높이, 뒤, 앞 끝] · 등받이 [아래, 위 높이, 위쪽이 뒤로 물러난 양, 두께]
// 좌석 집기(pickSeat)가 쓰는 상자 [x 반폭, y 아래, y 위, z 뒤, z 앞, 위로 1m 에 z 가 밀리는 양]: 판과 기운 등받이
const CHAIR = [[SEAT_W, ...PAN, 0], [SEAT_W, BACK[0], BACK[1], PAN[2] - BACK[3], PAN[2], BACK[2] / (BACK[1] - BACK[0])]];
// 먼 의자 등받이의 깎은 위 모서리(7cm 를 한 번 — 25m 너머라 둥글게 읽힌다): 둘레 반쪽 [반폭, 높이, 바깥 법선 x, y]. 집기도 같은 모서리를 깎는다(BACK_CUT: 법선 · 자리 ≤ e) — 깎인 틈으로 보이는 뒷좌석을 눌렀는데 앞좌석이 잡히지 않게
const BACK_SIDE = [[SEAT_W, BACK[0], 1, 0], [SEAT_W, BACK[1] - 0.07, Math.SQRT1_2, Math.SQRT1_2], [SEAT_W - 0.07, BACK[1], 0, 1]];
const BACK_CUT = [1, -1].map((sx) => { const [[ax, ay], [bx, by]] = BACK_SIDE.slice(1), nx = by - ay, ny = ax - bx; return [sx * nx, ny, nx * ax + ny * ay]; });
const CELL = [[0.25, 0, BACK[1], -0.32, PAN[3], 0]]; // 좌석 칸: 옆자리까지 절반씩(좌석 간격 0.5m), 바닥부터 등받이 위까지

// 의자 한 개(+Z 를 본다): 앉는 판 + 뒤로 기운 등받이(20삼각형 — 좌석이 이만 개를 넘어 하나하나가 그대로 한 장의 시간이다. 판은 앞으로, 등받이는 아래로 얇아지는 쐐기라 옆이 한 장씩이고 판 밑은 없다. 옆을 빼면 의자 사이로 콘크리트가 빗살처럼 비친다). low 는 판 윗면·등받이 앞면·윗면 세 장(6삼각형, 양면 재질, 등받이 두께는 가까운 의자만큼).
// 면마다 밝기를 꼭짓점 색으로 조금 굽는다(판 밑·등받이 뒤가 한 단 어둡다) — low 에서는 이것이 그림자를 대신한다
function chairGeometry(low) {
  const M = mesher(), W = SEAT_W;
  const n = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
  const quad = (a, b, c, d, nrm, v) => M.flat(a, b, c, d, nrm, gray(v));
  const [y0, y1, z0, z1] = PAN, [bb, bt, ft, thick] = BACK, th = low ? 0.045 : thick;
  const fb = z0, fu = fb + ft, nf = n(0, -ft, bt - bb);
  quad([-W, y1, z0], [W, y1, z0], [W, y1, z1], [-W, y1, z1], [0, 1, 0], low ? 0.8 : 1);
  if (low) {
    quad([-W, bb, fb], [W, bb, fb], [W, bt, fu], [-W, bt, fu], nf, 1);
    quad([-W, bt, fu], [W, bt, fu], [W, bt, fu - th], [-W, bt, fu - th], [0, 1, 0], 1);
  } else {
    for (const sx of [-1, 1]) M.tri([sx * W, y1, z0], [sx * W, y1, z1], [sx * W, y0, z0], [sx, 0, 0], gray(0.8));
    // 등받이: 위 두 모서리를 깎은 얇은 판. 앞면 법선은 옆으로 조금 벌려 판이 살짝 굽어 보인다
    const side = BACK_SIDE;
    const at = ([x, y], sx, back) => { const h = (y - bb) / (bt - bb); return [sx * x, y, fb + ft * h - (back && y > bb ? th : 0)]; };
    const face = (x, k) => n((0.3 * x) / W, k * nf[1], k * nf[2]), rim = (v, sx) => [sx * v[2], v[3], 0];
    for (let i = 0; i < 2; i++) {
      const a = side[i], b = side[i + 1];
      for (const k of [1, -1]) M.quad(at(a, -1, k < 0), at(a, 1, k < 0), at(b, 1, k < 0), at(b, -1, k < 0), face(-a[0], k), face(a[0], k), face(b[0], k), face(-b[0], k), gray(k > 0 ? 1 : 0.75));
      for (const sx of [-1, 1]) if (!i) M.tri(at(a, sx), at(b, sx), at(b, sx, true), [sx, 0, 0], gray(0.8)); else M.quad(at(a, sx), at(b, sx), at(b, sx, true), at(a, sx, true), rim(a, sx), rim(b, sx), rim(b, sx), rim(a, sx), gray(1));
    }
    quad(at(side[2], -1), at(side[2], 1), at(side[2], 1, true), at(side[2], -1, true), [0, 1, 0], 1);
  }
  const g = M.geometry();
  g.deleteAttribute('uv');
  return g;
}

// 가까운 의자(좌석 시야는 카메라 둘레, 구역 보기는 고른 구역과 양옆): 위가 둥글고 아래로 좁아지는 얇은 등받이 + 접어 올린 앉는 판 + 왼쪽 옆 받침(128삼각형). 윤곽은 실물 모형(kit 의자)을 땄고, 폭 0.454m 라 옆 의자와의 틈이 폭의 10% 다.
// 면 밝기를 꼭짓점 색으로 굽는다 — 먼 의자(chairGeometry)와 앞면이 같아야 두 모양이 만나는 자리에 금이 안 간다
function nearChairGeometry() {
  const M = mesher(), unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  // 판 하나: side = 둘레 반쪽 [높이, 반폭] 을 아래에서 위로, z(높이) = 앞면 자리, dish = 앞면이 옆으로 굽어 보이는 만큼(음수면 볼록), back 이 없으면 뒷면은 만들지 않는다(등받이에 가려 안 보인다).
  // 둘레는 가운데가 1.4cm 부푼 두 줄 띠라 위와 옆이 둥글게 말린다. 밑은 열려 있다(바닥 쪽이라 보이지 않는다)
  const slab = (side, z, thick, dish, front, back) => {
    const lean = (y) => (z(y + 0.01) - z(y - 0.01)) / 0.02, at = ([y, x], b = 0) => [x, y, z(y) - b * thick];
    const nf = ([y, x]) => unit([-dish * Math.sign(x), -lean(y), 1]), nb = ([y]) => unit([0, lean(y), -1]);
    for (let k = 0; k + 1 < side.length; k++) {
      const [a, b] = [side[k], side[k + 1]], V = [[a[0], -a[1]], a, b, [b[0], -b[1]]];
      M.quad(...V.map((v) => at(v)), ...V.map(nf), gray(front));
      if (back) M.quad(...V.map((v) => at(v, 1)), ...V.map(nb), gray(back));
    }
    const ring = [...side.map(([y, w]) => [y, -w]), ...side.toReversed()];
    const out = ring.map((_, k) => { const a = ring[Math.max(0, k - 1)], b = ring[Math.min(ring.length - 1, k + 1)]; return unit([a[0] - b[0], b[1] - a[1], 0]); }); // 이웃한 두 변의 평균 — 모서리가 꺾이지 않고 돌아간다
    const mid = (k) => at([ring[k][0] + 0.014 * out[k][1], ring[k][1] + 0.014 * out[k][0]], 0.5), edge = (k, n) => unit(out[k].map((v, i) => v + n(ring[k])[i]));
    for (let k = 0; k + 1 < ring.length; k++) {
      const col = gray(Math.min(out[k][1], out[k + 1][1]) > 0.3 ? 1 : 0.7);
      for (const [b, n] of [[0, nf], [1, nb]]) M.quad(at(ring[k], b), at(ring[k + 1], b), mid(k + 1), mid(k), edge(k, n), edge(k + 1, n), out[k + 1], out[k], col);
    }
  };
  const [bb, bt, ft, thick] = BACK, z0 = PAN[2];
  slab([[0.32, 0.155], [0.46, 0.19], [0.68, 0.213], [0.79, 0.212], [0.832, 0.2], [0.857, 0.172], [bt - 0.014, 0.125]], (y) => z0 + (ft * (y - bb)) / (bt - bb) - 0.25 * Math.max(0, y - 0.6) ** 2, thick, 0.33, 1, 0.5);
  const g0 = M.count; // 여기부터 접어 올린 판
  slab([[0.36, 0.15], [0.42, 0.18], [0.6, 0.187], [0.645, 0.165], [0.662, 0.115]], (y) => z0 + 0.075 - 0.12 * (y - bb), 0.05, -0.22, 0.8);
  const g1 = M.count;
  // 옆 받침: 의자 왼쪽 끝의 얇은 세로 판(단에 붙는 브래킷 — 옆 의자와 나눠 쓰는 자리라 한쪽에만)
  const xs = [-0.26, -0.24], ky = 0.42, zs = [-0.18, -0.02];
  for (const k of [0, 1]) M.flat([xs[k], 0, zs[0]], [xs[k], 0, zs[1]], [xs[k], ky, zs[1]], [xs[k], ky, zs[0]], [k ? 1 : -1, 0, 0], gray(0.4));
  for (const k of [0, 1]) M.flat([xs[0], 0, zs[k]], [xs[1], 0, zs[k]], [xs[1], ky, zs[k]], [xs[0], ky, zs[k]], [0, 0, k ? 1 : -1], gray(0.45));
  const g = M.geometry();
  g.deleteAttribute('uv');
  return g.setAttribute('aPan', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, (_, k) => +(k >= g0 && k < g1)), 1));
}

// 도시: 작은 창 불빛 무리(크기·모양·촘촘함이 제각각인 블록)가 푸른 점으로 깔리고, 길가의 밝은 흰 홑점이 드문드문 섞인다.
// 가까운 블록(900m 안)은 낮은 건물 상자 위에 불빛이 얹힌다(상자는 조명을 받아 어렴풋이 보이고 불빛에 높낮이를 준다).
// 동네마다 밀도가 달라 빈 어둠이 끼고, 멀어질수록 어둠에 묻힌다. clear(x, z) 가 참인 자리(광장·경기장)는 비운다
// towers: 조명탑 방위(경기장 가운데에서, 라디안) — 그 뒤 건물은 낮게 둬 탑 실루엣을 묻지 않는다. 높은 건물은 탑 사이 빈 하늘 두 곳(외야 너머 쪽을 먼저)에 무리 짓는다
async function cityLights(cx, cz, clear, low, px, glowTex, towers, step, blocks = [], road = null, yaw = 0.31) { // blocks: 제자리에 세울 건물 [x, z, 폭, 높이, 깊이, 도는 각]. road(x, z): 길 위 — 걸치는 건물과 불빛만 빼고 난수 줄은 그대로라 나머지 자리는 밀리지 않는다
  const rb = random(77); // 건물 키는 따로 뽑는다 — 점(창 불빛) 배치는 전과 같은 난수 줄을 그대로 쓴다(전체 보기 야경을 바꾸지 않게)
  const ang = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const tw = [...towers].sort((a, b) => a - b), gaps = tw.map((a, i) => [(i + 1 < tw.length ? tw[i + 1] : tw[0] + 6.283) - a, a]);
  const score = ([w, a]) => w * (1.4 - Math.cos(a + w / 2)); // 넓은 빈 하늘일수록, 외야 너머(방위 π — 홈에서 가운데 담장 쪽)일수록 — 좌석 시야에 들어오는 쪽
  const clusters = gaps.sort((p, q) => score(q) - score(p)).slice(0, 2).map(([w, a], i) => a + w * (i ? 0.62 : 0.36)); // 빈 하늘 한가운데는 가운데 전광판 뒤라 가려진다 — 조금 비껴 둔다
  if (!clusters.length) clusters.push(0.6, 3.6);
  const rnd = random(23), pos = [], col = [], aux = [], lone = [], loneCol = [], boxes = [], red = [];
  const cs = Math.cos(yaw), sn = Math.sin(yaw), smooth = THREE.MathUtils.smoothstep;
  const world = (x, z) => [cx + x * cs - z * sn, cz + x * sn + z * cs];
  const put = (x, y, z, b, size, warm) => {
    const [wx, wz] = world(x, z);
    if (clear(wx, wz)) return;
    const beat = size ? 0 : rnd() * 6.283;
    if (road?.(wx, wz)) return;
    const t = warm ? [1.0, 0.8, 0.55] : size ? [0.85, 0.95, 1.1] : [0.42, 0.68, 1.25]; // 블록 창 불빛은 청회색 — 번짐 문턱(1.3) 아래
    if (size) { lone.push(wx, y, wz); loneCol.push(t[0] * b, t[1] * b, t[2] * b); return; }
    pos.push(wx, y, wz);
    col.push(t[0] * b, t[1] * b, t[2] * b);
    aux.push(beat);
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
      if (j === -n && i % 32 === 0 && !(await step(0.05))) return null; // 한 번에 짓는 몫을 나눈다 — 그동안 화면에서 도는 앞 구장이 끊기지 않게
      const x = i * cell, z = j * cell, r = Math.hypot(x, z);
      if (r < r0 || r >= r1) continue;
      const dens = patch(x, z);
      if (rnd() > (0.7 + 0.3 * dens) * (low ? 0.6 : 1)) continue;
      const far = 1 - 0.6 * smooth(r, 500, 2600);
      const nx = 3 + Math.floor(rnd() * rnd() * 7), nz = 3 + Math.floor(rnd() * 4), sp = (2.3 + rnd() * 1.0) * k;
      const fill = 0.65 + rnd() * 0.35, lit = (0.7 + rnd() * 0.4) * far, ox = (rnd() - 0.5) * cell * 0.4, oz = (rnd() - 0.5) * cell * 0.4;
      // low 는 건물 상자를 고리 한 겹만(키를 높여 좌석 시야의 지평선 불빛 띠를 실루엣으로 가린다)
      let h = r1 !== 900 ? 0 : !low ? 4 + rnd() * rnd() * 34 : r > 280 && r < 460 ? 14 + rnd() * 30 : 0;
      if (h && !low) {
        // 건물 키: 낮은 상가(6~20m, 멀수록 조금 높다) · 넓은 블록은 판상 아파트(18~32m) · 탑 사이 두 무리 안(450m 밖)에만 고층(45~85m).
        // 가까운 건물을 높이면 좌석 시야에서 스탠드 위 하늘을 통째로 막는다 — 높은 것은 멀리 몰아 무리 사이로 하늘이 보이게 한다
        const [wx, wz] = world(x, z), a = Math.atan2(wx - cx, wz - cz), q = smooth(r, 250, 750), u = rb();
        const inCluster = r > 450 && clusters.some((c) => Math.abs(ang(a - c)) < 0.2);
        h = inCluster && u < 0.65 ? 45 + rb() * 40 : nx >= 5 && u < 0.7 ? 18 + rb() * 14 : 6 + rb() * rb() * (10 + 10 * q);
        if (tw.some((t) => Math.abs(ang(a - t)) < 0.09)) h = Math.min(h, 16); // 조명탑 바로 뒤
      }
      if (h) {
        const [wx, wz] = world(x + ox - sp / 2, z + oz - sp * 0.625);
        const near = (b) => Math.hypot(b[0] - wx, b[1] - wz) < (Math.min(b[2], b[4]) + Math.min(nx * sp, nz * sp * 1.25)) / 2 + 4;
        if (blocks.length && h >= 45) h = 18 + (h - 45) * 0.35; // 높은 건물은 실제 자리의 것만 솟는다 — 지어낸 고층 무리는 낮춘다
        const third = [-0.5, -1 / 6, 1 / 6, 0.5]; // 바닥을 3등분한 격자 — 칸이 가장 좁은 길보다 작다
        if (blocks.some(near) || road && third.some((u) => third.some((v) => road(...world(x + ox - sp / 2 + u * nx * sp, z + oz - sp * 0.625 + v * nz * sp * 1.25))))) h = 0; // 불빛은 땅에 남는다
        else if (!clear(wx, wz, 60)) { // 지어낸 상자는 주차장에서 60m 더 물린다 — 구역 끝에서 밖이 보일 때 바로 옆에 큰 상자가 서지 않게(불빛은 땅에 남는다)
          boxes.push([wx, wz, nx * sp, h, nz * sp * 1.25, -yaw]);
        } else if (!blocks.length) h = 0;
      }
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
  boxes.push(...blocks);
  // 상자마다 윤곽을 가르는 토막을 덧댄다: 판상형 아파트는 한쪽이 몇 층 높고 줄마다 계단실, 탑상형과 사무실은 튀어나온 가운데 칸과 옥상 기계실. 원래 상자는 y 0 에, 덧댄 것은 그 위에 둔다
  const ra = random(191), parts = [], kinds = [], more = []; // kinds: [건물 번호, 갈래 0 · 0.25 판상형 1 탑상형 2 사무실 3 옥상]
  boxes.forEach(([x, z, w, h, d, yaw], i) => {
    const long = Math.max(w, d), thin = Math.min(w, d), a = ra(), b = ra(), c = ra(), kind = h > 100 || h < 45 && a < 0.35 ? 2 : long > thin * 1.9 && h < 100 ? 0 : 1, slab = w >= d ? 0 : 0.25; // slab: 판상형이 z 로 길면 0.25 — 창 없는 옆면을 고른다
    kinds.push([i, kind || slab]);
    let top = h, tip = [x, z];
    const add = (u, v, y, pu, pv, ph, k) => { const [px, pz, sx, sz] = w >= d ? [u, v, pu, pv] : [v, u, pv, pu]; const p = [x + px * Math.cos(yaw) + pz * Math.sin(yaw), z - px * Math.sin(yaw) + pz * Math.cos(yaw)]; parts.push([...p, sx, ph, sz, yaw, y]); more.push([i, k]); if (y + ph > top) { top = y + ph; tip = p; } };
    if (h >= 15 && thin > 6 && Math.hypot(x - cx, z - cz) < h * 28) { // 올려본 각 2도 밑은 스탠드에 가려 보이지 않는다
      if (kind === 0) {
        const cut = 0.3 + 0.35 * b, side = c < 0.5 ? -1 : 1, up = a < 0.7 ? 2.8 * (1 + Math.floor(c * 5.9) % 3) : 0, n = Math.min(5, Math.max(1, Math.round(long / 17)));
        if (up) add(side * long * (0.5 - cut / 2) + side, 0, 0.02, long * cut, thin + 2.6, h + up, slab);
        for (let j = 0; j < n; j++) { const u = long * ((j + 0.5) / n - 0.5); add(u, thin * 0.1, h, 5 + 2 * b, thin * 0.5, 3.4 + 1.8 * c + (up && side * u > long * (0.5 - cut) ? up : 0), 3); }
      } else {
        if (b < 0.75) add((c - 0.5) * long * 0.3, 0, 0.02, long * (0.35 + 0.25 * a), thin + 3, h - 3 * Math.floor(1 + c * 3), kind);
        add((b - 0.5) * long * 0.5, (c - 0.5) * thin * 0.3, h, Math.min(9, long * (0.22 + 0.2 * c)), Math.min(8, thin * 0.45), 2.6 + 1.8 * a, 3);
        if (h > 60 && c > 0.6) add((b - 0.5) * long * 0.5, 0, h, 0.9, 0.9, 9 + 7 * a, 3); // 통신 기둥
      }
    }
    if (h > (blocks.length ? 100 : 40)) red.push(tip[0], top + 1.2, tip[1]); // 높은 건물 꼭대기의 항공 장애등
  });
  boxes.push(...parts);
  kinds.push(...more);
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
  const gain = { value: 1 }, near = { value: 0 }, seat = { value: 0 }; // seat: 좌석 시야 몫. near: 구역 보기 몫(지어낸 도시는 좌석 보기도) — update 가 넣는다
  mat.onBeforeCompile = (sh) => {
    // 구장마다 다른 값(화소 비율 · 경기장 가운데 · 그라운드 폭)은 글자로 박지 않고 유니폼으로 — 구장을 바꿀 때 앞 구장의 셰이더를 물려받는다(열쇠에는 이 함수의 글만 들어가고 끼운 값은 안 들어간다)
    Object.assign(sh.uniforms, { uCity: gain, uPx: { value: px } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aux;\nuniform float uCity, uPx;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= (0.82 + 0.18 * sin(aux)) * uCity;')
      // 멀리 물러나 점이 최소 크기에 걸리면 그만큼 어둡게 — 화면이 불빛으로 덮이지 않는다
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvColor.rgb *= clamp(gl_PointSize / (2.0 * uPx), 0.3, 1.0);\ngl_PointSize = clamp(gl_PointSize, 1.7 * uPx, 4.0 * uPx);');
  };
  const points = new THREE.Group();
  const single = glowPoints(lone, 3.2, new THREE.Color(1, 1, 1), glowTex);
  single.geometry.setAttribute('color', new THREE.Float32BufferAttribute(loneCol, 3));
  single.material.vertexColors = true;
  points.add(new THREE.Points(geo, mat), single);
  if (boxes.length) {
    // 땅과 같은 아주 어두운 남색으로 스스로 빛난다(순검정 덩어리가 되지 않게). 옆면에는 층마다 켜진 비율이 다른 창 불빛(3.1m 층 · 2.4m 칸).
    // 안개는 거리로만 건다 — 250m 안은 어두운 덩어리, 1000m 쪽은 75% 까지 안개 색에 묻힌다(좌석 시야의 푸른 안개 속에서 먼 줄이 겹겹이 옅어진다. 전체 보기의 안개 색은 거의 검정이라 그대로다)
    const boxMat = new THREE.MeshLambertMaterial({ color: 0x070b14, emissive: 0x060c20, emissiveIntensity: blocks.length ? 1 : 0.5 }); // 지어낸 도시는 절반으로 — 같은 상자가 구장보다 먼저 보이지 않게
    boxMat.onBeforeCompile = (sh) => {
      sh.uniforms.uCity = gain; // 창 불빛도 도시 점과 같이 모드마다 가라앉는다(구역 보기 0.3 — 스탠드 바로 너머 건물 창이 큰 네모로 튀지 않게)
      sh.uniforms.uNear = near;
      sh.uniforms.uSeat = seat;
      sh.uniforms.uTone = { value: blocks.length ? 1 : 0 };
      sh.uniforms.uPark = { value: new THREE.Vector2(cx, cz) };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec2 uPark;\nuniform float uTone;\nattribute vec2 aKind;\nvarying vec3 vWin, vKind;\nvarying vec4 vFace;\nvarying float vFlood, vGain;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vec2 toPark = uPark - instanceMatrix[3].xz;
vFlood = max(dot(normalize((mat3(instanceMatrix) * normal).xz + 1e-5), normalize(toPark)), 0.0) / (1.0 + dot(toPark, toPark) / 90000.0); // 경기장 조명이 넘어와 닿는 만큼: 경기장을 보는 면만, 멀수록 약하게
vec3 lp = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
float sideX = step(0.5, abs(normal.x)), away = length(toPark);
// 실제 지도 구장(uTone): 600m 밖의 창은 몇 칸을 한 칸으로 묶고 안개에 묻히는 만큼을 일부 되돌린다 — 먼 고층이 창 없는 회색 판으로 뭉개지지 않게. 건물 자리로만 정해 카메라가 움직여도 바뀌지 않는다
float grid = mix(0.6, max(1.0, away / 600.0), uTone); // 지어낸 도시는 칸을 잘게
vGain = 1.0 + uTone * 2.2 * smoothstep(250.0, 1000.0, away);
vWin = vec3(mix(lp.x, lp.z, sideX) / (2.4 * grid), lp.y / (3.1 * grid), (1.0 - step(0.5, normal.y)) * (float(gl_InstanceID) + 1.0 + 0.25 * sideX + 0.5 * step(0.0, normal.x + normal.z)));
vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
vFace = vec4((mix(position.x, position.z, sideX) + 0.5) * mix(size.x, size.z, sideX), lp.y, mix(size.x, size.z, sideX), size.y);
vKind = vec3(aKind.x, aKind.y < 0.5 && vFace.z < 14.0 && (sideX > 0.5) == (aKind.y < 0.1) ? -1.0 : aKind.y, max(1.0, away / 700.0)); // 판상형의 좁은 옆면(-1)은 창 없는 벽이다. 먼 건물은 몇 칸을 한 칸으로 묶는다`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWin, vKind;\nvarying vec4 vFace;\nvarying float vFlood, vGain;\nuniform float uCity, uNear, uTone, uSeat;\nfloat hh(float n) { return fract(sin(n) * 43758.5453); }\nvec3 paneTone(float p, float warm) { return p < warm ? vec3(0.27, 0.19, 0.105) : p < warm + 0.6 * (1.0 - warm) ? vec3(0.2, 0.205, 0.21) : vec3(0.12, 0.16, 0.25); }\nvec3 sil = vec3(0.0);\nfloat wall = 1.0;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (vWin.z > 0.5) {
  vec2 cell = floor(vWin.xy), f = fract(vWin.xy), w = fwidth(vWin.xy);
  float ratio = mix(0.1, 0.08, uTone) + mix(0.4, 0.55, uTone) * hh(vWin.z * 7.3 + cell.y * 1.91) * hh(vWin.z * 3.1 + 0.7); // 건물마다, 층마다 다른 켜진 비율
  float on = step(hh(vWin.z * 13.7 + cell.y * 5.3 + cell.x * 1.7), ratio) * step(1.0, vWin.y); // 1층은 끈다
  vec4 e = mix(vec4(0.35, 0.65, 0.4, 0.62), vec4(0.22, 0.78, 0.3, 0.75), uTone); // 창의 왼 · 오른 · 아래 · 위. 지어낸 도시는 3분의 1 크기 — 가까이서 큰 네모로 읽히지 않게
  float m = (smoothstep(e.x - w.x, e.x + w.x, f.x) - smoothstep(e.y - w.x, e.y + w.x, f.x)) * (smoothstep(e.z - w.y, e.z + w.y, f.y) - smoothstep(e.w - w.y, e.w + w.y, f.y));
  // 좌석 시야: 건물 번호(sd)와 갈래(st)로 층 높이 · 칸 너비 · 창 꼴 · 켜진 비율 · 외벽 빛깔을 가른다 — 같은 상자의 되풀이로 읽히지 않게. 칸은 벽 너비에 맞춰 떨어져 창이 모서리에서 잘리지 않는다
  float sd = vKind.x, st = vKind.y, b1 = hh(sd * 1.31 + 0.2), b2 = hh(sd * 2.77 + 0.5), b3 = hh(sd * 4.13 + 0.8), flat_ = step(st, 0.5), work = step(1.5, st);
  vec2 bay = vec2(mix(mix(1.9 + 1.5 * b2, 3.0 + 1.3 * b2, flat_), 1.8 + 2.2 * b2, work), mix(2.8 + 0.3 * b1, 3.5 + 0.8 * b1, work)) * vKind.z;
  vec2 q = vec2(vFace.x / vFace.z * max(1.0, floor(vFace.z / bay.x)), vFace.y / bay.y), qc = floor(q), qf = fract(q), qw = fwidth(q);
  float fin = work * step(0.6, b3), stair = flat_ * step(3.5, mod(qc.x + floor(b1 * 4.0), 5.0)); // fin 세로 창살 유리벽, stair 계단실 줄
  vec2 lo = mix(mix(vec2(0.07 + 0.17 * b3, 0.3), vec2(0.02, 0.34), work), vec2(0.16, 0.1), fin), hi = mix(mix(vec2(0.93 - 0.17 * b3, 0.84), vec2(0.98, 0.8), work), vec2(0.84, 0.97), fin);
  lo = mix(lo, vec2(0.34, 0.5), stair); hi = mix(hi, vec2(0.66, 0.8), stair);
  vec2 on2 = smoothstep(lo - qw, lo + qw, qf) * (1.0 - smoothstep(hi - qw, hi + qw, qf));
  float glass = on2.x * on2.y * step(0.0, st) * (1.0 - step(2.5, st)) * step(vFace.y, vFace.w - 1.4);
  float group = floor(qc.x / mix(2.0, 3.0 + 5.0 * b1, work)), some = mix(0.08 + 0.3 * b2, (0.1 + 0.5 * b3) * hh(sd * 3.3 + qc.y * 2.17), work); // 집은 두 칸씩, 사무실은 층마다 다른 길이로 켜진다
  float bright = 0.4 + 1.0 * pow(hh(sd * 1.7 + qc.y * 4.1 + qc.x * 9.7), 2.0);
  float seen = mix(step(hh(sd * 17.3 + qc.y * 3.7 + group * 6.1), some) * bright, 0.3 * step(0.15, hh(sd + qc.y * 5.9 + qc.x)), stair);
  wall = mix(1.0, (0.55 + 0.8 * b3) * (0.82 + 0.36 * step(0.1, fract(vWin.z))) * (1.0 + 0.3 * step(0.86, qf.y) * (1.0 - step(2.5, st)) - 0.4 * glass + 0.25 * step(st, -0.5) + 0.35 * step(vFace.w - 1.4, vFace.y)), uSeat);
  totalEmissiveRadiance += uSeat * uTone * vec3(0.010, 0.014, 0.024) * wall;
  totalEmissiveRadiance *= 0.6 + 0.9 * hh(vWin.z * 5.1); // 건물마다 외벽 밝기가 다르다(콘크리트 · 어두운 유리)
  // 구역 보기(uNear)에서만: 스탠드 너머 건물이 빈 검은 실루엣이 되지 않게 — 경기장을 보는 면은 스탠드를 넘어온 조명을 받고(아래층은 스탠드 그늘) 옆면은 어둡다
  totalEmissiveRadiance += uNear * uTone * vec3(0.022, 0.034, 0.062) * vFlood * mix(0.2, 1.0, smoothstep(1.0, 11.0, vWin.y)) * (0.7 + 0.6 * hh(vWin.z * 5.1)) * (1.0 - 0.25 * step(0.86, f.y)); // 층마다 바닥 선
  totalEmissiveRadiance += vec3(0.07, 0.05, 0.03) * mix(0.4, 1.0, uTone) * (1.0 - smoothstep(0.0, 1.6, vWin.y)) * step(vKind.y, 2.5) * uCity; // 발치: 1층 상가와 가로등이 외벽 아래를 비춘다 — 상자가 땅에 선 건물로 읽힌다
  float lit = mix(on * m, ratio * mix(0.07, 0.25, uTone), smoothstep(0.25, 0.7, max(w.x, w.y))); // 창이 화소보다 작아지면 평균 밝기로(반짝이지 않게)
  vec3 tone = mix(vec3(0.1, 0.15, 0.27), vec3(0.26, 0.19, 0.11), step(0.75, hh(vWin.z * 2.9)));
  // 실제 지도 구장(uTone): 집은 전구색이 많고 사무실은 흰빛이 많다 — 건물마다 그 비율이 다르고 창마다 갈린다
  float warm = 0.15 + 0.7 * hh(floor(vWin.z) * 2.9);
  tone = mix(tone, paneTone(hh(vWin.z * 3.7 + cell.y * 2.3 + cell.x * 7.9), warm), uTone);
  vec3 pane = tone * lit * vGain * uCity * (1.0 + 0.8 * uNear) * mix(0.3 + 1.4 * hh(vWin.z * 1.7 + cell.y * 4.1 + cell.x * 9.7), 1.0, uTone); // 지어낸 도시는 창마다 세기를 흩어 층이 줄무늬로 서지 않게
  vec3 lamp = paneTone(hh(sd * 3.7 + qc.y * 2.3 + group * 7.9), mix(0.35 + 0.5 * b1, 0.12, work)); // 두 꼴의 창을 따로 다 구해 마지막에 uSeat 로 섞는다 — 비행 도중 한 장에 툭 바뀌지 않는다
  float room = mix(glass * seen, step(0.0, st) * (1.0 - step(2.5, st)) * some * 0.4, smoothstep(0.45, 1.1, max(qw.x, qw.y))) * step(1.0, qc.y);
  pane = mix(pane, lamp * room * vGain * uCity * mix(0.75, 1.0, uTone), uSeat);
  totalEmissiveRadiance += pane;
  sil = pane;
}`)
        .replace('#include <fog_fragment>', // 지어낸 도시는 가까운 보기에서 몸을 하늘(안개 색)보다 조금 어두운 실루엣 한 가지로 — 면마다 밝기가 다른 상자로 읽히지 않게
          '#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * 0.55 * wall + sil, uNear * (1.0 - uTone));\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 0.75 * smoothstep(250.0, 1000.0, vFogDepth));\n#endif');
    };
    const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    cube.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(kinds.flat()), 2));
    const mesh = new THREE.InstancedMesh(cube, boxMat, boxes.length);
    mesh.name = 'city_blocks';
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3();
    boxes.forEach(([x, z, w, h, d, yaw, y = 0], i) => mesh.setMatrixAt(i, m4.compose(v.set(x, y, z), q.setFromAxisAngle(up, yaw), s.set(w, h, d))));
    points.add(mesh);
  }
  if (red.length) {
    // 항공 장애등: 빨간 점. 건물마다 밝기가 다르다(움직이지 않는다 — 멈춘 화면은 그리기를 끈다)
    const beacon = glowPoints(red, 7, new THREE.Color(2.4, 0.18, 0.12), glowTex);
    beacon.geometry.setAttribute('aux', new THREE.Float32BufferAttribute(red.filter((_, i) => i % 3 === 0).map((v) => (v * 0.37) % 6.283), 1));
    beacon.material.onBeforeCompile = (sh) => {
      sh.uniforms.uCity = gain;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aux;\nuniform float uCity;\nvarying float vBreath;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nfloat b = 0.5 + 0.5 * sin(aux);\nvBreath = uCity * (0.15 + 0.85 * b * b * b);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vBreath;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vBreath;');
    };
    points.add(beacon);
  }
  return { points, gain, near, seat, dots: mat, single: single.material };
}

// 반사용 환경 그림(등장방형 64×32, 반정밀 실수): 밤하늘 그라데이션 + 빛이 오는 쪽의 밝은 얼룩. three 가 처음 쓸 때 PMREM 으로 바꾼다
function environmentMap(lights, plaza = 0) { // plaza: 돔 외피용 — 지평선 아래 둘레에 광장 빛 띠, 지평선에 도시 불빛
  const W = 64, H = 32, data = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat, smooth = THREE.MathUtils.smoothstep;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const el = ((j + 0.5) / H - 0.5) * Math.PI, az = ((i + 0.5) / W - 0.5) * Math.PI * 2;
    const d = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
    const up = smooth(d[1], -0.05, 0.5), sky = d[1] > -0.05 ? 1 : 0.15;
    const c = [(0.018 - 0.015 * up) * sky, (0.036 - 0.03 * up) * sky, (0.1 - 0.075 * up) * sky];
    if (plaza) {
      const b = smooth(d[1], -0.95, -0.35) * (1 - smooth(d[1], -0.08, 0)) * plaza, h = Math.exp(-((d[1] / 0.05) ** 2)) * plaza;
      const glow = d[1] > -0.05 ? plaza * (1 - 0.6 * up) : 0; // 서울 밤하늘은 불빛을 받아 옅은 회색으로 뜬다
      c[0] += 0.6 * b + 0.04 * h + 0.055 * glow; c[1] += 0.61 * b + 0.06 * h + 0.065 * glow; c[2] += 0.66 * b + 0.11 * h + 0.085 * glow;
    }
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

const glsl3 = (v) => `vec3(${v.map((x) => x.toFixed(4)).join(', ')})`;
const glsl = (c) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;

// 전체 보기에서 좌석·통로 계단이 조명탑 빛을 받는 만큼: 탑마다 (면이 탑을 마주 보는 만큼) × (탑이 겨눈 쪽 원뿔에 든 만큼) × 탑 세기.
// 탑 맞은편 스탠드가 밝고 탑 바로 밑 스탠드는 가라앉는다. uBowl = 탑 그늘을 거는 몫(bowlK). uTowerP = 탑 자리와 세기(w), uTowerA = 겨눈 자리, uCone = 원뿔 가장자리·안쪽의 코사인(돔은 천장 등이 아래를 넓게 비춰 원뿔이 훨씬 넓다 — 등 밑 아랫줄이 밝고 벽 쪽 윗줄로 갈수록 가라앉는다)
const KEY = [0.03, 5]; // 탑 빛이 안 닿는 면의 바닥값(형태를 잃지 않을 만큼만), 탑 빛 몫
const POOL = 4; // 지붕 기구 빛 몫(기구 바로 밑 좌석이 탑을 마주 본 등받이와 비슷하게 밝고, 기구 사이와 처마 쪽 줄은 그 절반 아래로 가라앉는다)
const TOWER_GLSL = `
uniform vec4 uTowerP[6];
uniform vec3 uTowerA[6];
uniform vec2 uCone;
uniform float uBowl;
float towerKey(vec3 wp, vec3 n) {
  float k = 0.0;
  for (int i = 0; i < 6; i++) {
    vec3 L = normalize(uTowerP[i].xyz - wp);
    k += uTowerP[i].w * max(dot(n, L), 0.0) * smoothstep(uCone.x, uCone.y, dot(-L, normalize(uTowerA[i] - uTowerP[i].xyz)));
  }
  return ${KEY[0].toFixed(2)} + ${KEY[1].toFixed(2)} * k;
}
float bowlLit(float a) { return 1.0 - uBowl * (0.25 + 0.8 * a); } // 탑 그늘(aBowl 0~0.55): 트인 자리 0.75, 지붕 밑 앞줄 0.31
`;

// 좌석 색 정하기(꼭짓점 셰이더, color_vertex 뒤): aSeat = (구역 번호, 상태 0 빈 · 1 팔림 · 2 내 좌석, 좌석 번호, 글자 좌석 1 + 층 안의 높이 0 앞줄 ~ 0.5 끝 줄), uSecTex 한 줄 = 구역마다 (r 가리킴, g 열린 구역, b 등급 고르기)
// 구역 보기의 줄 사이 그늘(조각마다): 머리 위에서 오는 빛은 앞줄 등받이·어깨에 막혀 그 아래로 못 들어간다 — 앉는 판과 등받이 아래쪽은 3분의 1만 남고 윗부분만 다 받으며, 윗모서리 5cm 는 빛을 스쳐 한 번 더 밝다.
// vRow = (의자 바닥에서 잰 높이, 거는 만큼). a~b 는 잠긴 데서 다 밝아지는 데까지의 높이 — 꼭짓점 색으로는 등받이 한 장에 고르게 퍼져 앞뒤 줄이 한 면으로 이어진다
const rowShade = (a, b, lip) => `float rowS = mix(1.0, mix(0.16, 1.0, smoothstep(${a}, ${b}, vRow.x))${lip}, vRow.y);`;
// 구역 보기의 빛 웅덩이: 고른 구역 앞 위(areaSpot 자리)에서 멀어질수록 의자가 어둡다 — 앞줄이 가장 밝고 뒷줄 · 옆 구역 · 위층으로 갈수록 가라앉는다. w 는 구역 가운데까지의 거리
const POOLED = 'mix(1.0, clamp(1.4 * pow(uPool.w / max(distance(wp, uPool.xyz), 1.0), 2.2), 0.7, 1.4), uFocus)';
// 잠실 좌석 시야의 먼 내야 스탠드(uDeep, 40~90m)는 지붕 밑으로 깊이 들어갈수록 어둡다. low · up 은 1층 · 2층(y 13m 위)의 몫 — 2층은 지붕 그늘이 aLit 과 여기서 두 번 걸려 검게 묻히므로 올려, 맞은편이 1층은 밝고 2층은 지붕 밑으로 가라앉아 읽힌다. 통로 계단은 사진처럼 의자보다 조금 밝은 줄이다(v0.2.13). k 는 지붕 그늘(처마 1 → 6m 안쪽 0.3), w 는 자리.
// 밤 사진의 건너편(잔디 1): 1층 앞 0.51~0.58 · 뒤 0.38~0.51, 2층 앞 0.18~0.34 · 뒤 0.15~0.23. 외야(z -70m 너머)는 사진에서 뒤 0.29 · 앞 0.34 라 거꾸로 그만큼 올린다
const deep = (k, w, dist, low = '1.25', up = '2.3') => `mix(1.0, mix(1.8, mix(${low}, ${up}, smoothstep(9.0, 13.0, ${w}.y)) * (0.42 + 0.58 * ${k}), step(-70.0, ${w}.z)), uDeep * smoothstep(40.0, 90.0, ${dist}))`;
const SEAT_VERT = `
{
  vec4 sp = texelFetch(uSecTex, ivec2(int(aSeat.x + 0.5), 0), 0);
  float sold = step(0.5, aSeat.y) * step(aSeat.y, 1.5), mine = step(1.5, aSeat.y) * step(0.46, color.g), pick = step(abs(aSeat.z - uSeat), 0.5) * step(0.46, color.g); // 좌석 번호로 — 가까운 의자 메시는 인스턴스 순서가 다르다
  float face = color.g; // 면마다 구운 밝기
  vec3 c = vColor.rgb * (0.95 + 0.1 * fract(sin(aSeat.x * 12.9898) * 43758.5453)) * (0.94 + 0.12 * fract(sin(aSeat.z * 12.9898) * 43758.5453)); // 구역마다 ±5% — 좌석 면이 한 장의 판으로 보이지 않게
  // 등급 고르기(어둡게·그대로·밝게), 앱이 걸어 둔 구역이 있으면 나머지를 한 단 어둡게, 구역 보기에서는 고르지 않은 구역을 가라앉힌다
  c *= (sp.b < 0.25 ? 0.3 : (sp.b > 0.75 ? 1.25 : 1.0)) * mix(1.0, 0.8, uRest * (1.0 - sp.r)) * mix(1.0, uAside, uFocus * (1.0 - sp.g));
  c /= mix(1.0, max(1.0, max(c.r, max(c.g, c.b)) / 0.12), uFocus * (1.0 - sp.g)); // 구역 보기: 고르지 않은 구역의 주황 같은 밝은 원색 의자는 센 색을 0.12 까지만 — 지붕 등 밑에서 고른 구역의 청록과 다투지 않게
  c *= mix(1.0, 0.6, uFocus * (1.0 - sp.g) * step(1.0, aSeat.w)); // 구역 보기: 고르지 않은 구역의 글자 좌석(흰 의자)은 고른 구역보다 밝지 않게 누른다 — 내려다보는 외야 구역에서 글자가 화면 가운데에 크게 걸린다. 바로 윗줄이 이미 묶으니 더 낮추면 옆의 초록 의자보다 어두운 검은 의자가 된다(0.6 이면 초록의 1.2 배)
  c /= mix(1.0, max(1.0, max(c.r, max(c.g, c.b)) / 0.2), uClose * uGate * (1.0 - uFocus) * step(1.0, aSeat.w) * smoothstep(60.0, 110.0, distance((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, cameraPosition))); // 좌석 시야: 먼 스탠드의 글자 좌석(흰 의자)이 둘레보다 튀지 않게 밝기를 묶는다. 전체 보기의 글자는 그대로다
  // 가까운 좌석(25m 안, 90m 까지 풀린다)은 스스로 빛나지 않는다 — 탑 빛을 받은 제 색 그대로 보인다(좌석 시야의 것이라 구역 보기에서는 끈다 — uDim: 구역 보기만 0).
  // 거리로 거르는 것들은 가까이 보는 동안과 전체 보기로 날아 나가는 동안에만 건다(uGate 1 — 나가는 동안 그대로라 카메라가 아직 곁에 있을 때 값이 바뀌지 않는다).
  // 전체 보기에 도착하면 uGate 가 0 으로 풀린다 — 끝까지 확대하고 고도를 낮추면 카메라 쪽 스탠드가 90m 안에 들어오는데, 그 좌석도 어두워지지 않고 가리킨 구역 색도 온전하다
  vec3 wp = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float dist = distance(wp, cameraPosition);
  c *= ${POOLED};
  float wide = clamp(uBowl * 1.18 - 0.18, 0.0, 1.0); // 전체 보기의 몫
  c *= mix(1.0, (0.78 + 0.44 * fract(sin(aSeat.z * 78.233) * 43758.5453)) * (2.5 - 3.3 * fract(aSeat.w)) * mix(1.0, 0.4, step(1.0, aSeat.w)), wide); // 의자마다 바랜 정도가 다르고 앞줄이 밝고 뒷줄로 가라앉는다. 흰 글자 의자도 옆 의자가 받는 만큼만 — 붙인 글자판이 아니라 의자로 읽힌다
  // 중간 거리(구역 보기) 줄 사이 그늘: 의자 아래쪽은 앞줄 등받이에 가려 어둡다 — 빛 방향과 무관한 가림이라 면 방향 계수는 두지 않는다(면이 받는 빛은 lit 이 법선으로 정한다).
  // 15~25m 에서 켜지고 100~120m 에서 꺼진다. 그늘만큼 전체를 다시 올리지 않는다
  // 전체 보기는 거리와 상관없이 더 짙게(0.3) 건다 — 앉는 판이 가라앉고 등받이 윗모서리만 남아 줄마다 턱이 선다
  float form = mix(mix(0.55, 0.3, wide), 1.0, smoothstep(0.3, 0.86, position.y));
  form = mix(1.0, form, max(wide, smoothstep(15.0, 25.0, dist) * (1.0 - smoothstep(100.0, 120.0, dist))));
  c *= form * bowlLit(aBowl) * (1.0 - uStage.y * uAll * (1.0 - smoothstep(6.0, 45.0, dist)));
  c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.12), 0.0) * 0.72; // 밤 보정(night)이 뺀 채도를 되돌리고, 등판이 잔디의 0.15~0.31 배인 사진 값으로 낮춘다
  float age = fract(sin(aSeat.z * 78.233) * 43758.5453);
  c *= mix(1.0, 0.7 + 0.5 * age + 0.2 * step(0.95, age), uFocus); // 구역 보기: 의자마다 볕에 바랜 정도가 다르고, 스무 개에 하나는 새로 갈아 끼운 것이다
  c *= mix(1.0, 0.85 + 0.6 * aLit.y / (aLit.y + 0.8), uFocus * (1.0 - sp.g * (1.0 - sold))); // 지붕 기구 바로 밑과 기구 사이가 갈린다(상태 색인 빈 좌석은 빼고) — 빛이 고르면 같은 의자의 되풀이만 보인다
  float shade = 1.0 + aShade * uAll * (1.0 - smoothstep(6.0, SHADE_END, dist)); // 앞 의자의 골 그늘과 테의 빛(seatShade) — 먼 의자로 바뀌는 자리(high 20m 안팎, low 10m) 전에 풀어 금이 서지 않는다
  c *= shade * (1.0 + 1.6 * uAll * (1.0 - smoothstep(6.0, 16.0, dist)) * (1.0 - smoothstep(0.05, 0.075, dot(instanceColor.rgb, vec3(0.2126, 0.7152, 0.0722))))); // 제 색이 다른 의자의 절반 밝기인 남색(잠실 3층)은 앞에서도 검게 묻힌다 — 의자로 읽히게 올린다
  face *= form * shade;
  vRow = vec3(position.y, uFocus * smoothstep(15.0, 25.0, dist), aLit.x);
  float far = mix(1.0, smoothstep(25.0, 90.0, dist), uGate), gate = uDim * uGate;
  // 열린 구역의 좌석 상태 색은 5m 안에서는 안 입힌다(15m 부터 온전히 — 구역 보기 카메라는 그 구역에서 17m 넘게 떨어져 있다). 좌석에서 구역 보기로 물러나는 첫 프레임에 앞줄이 한꺼번에 빛나는 타일로 바뀌지 않는다
  float open = sp.g * smoothstep(5.0, 15.0, dist) * step(0.46, color.g); // 옆 받침(0.46 아래로 구운 면)은 상태 색으로 칠하지 않는다
  // 가리킨 구역 색도 카메라 곁에서는 안 입힌다 — 좌석에서 전체 보기로 나가면 앱이 방금 본 구역을 곧바로 가리켜 두는데(setHover), 그 첫 프레임들에 둘레 의자가 통째로 밝은 청록으로 덮였다.
  // 좌석 시야와 거기서 나가는 동안(gate 1)은 25~90m 로 풀어 구역을 벗어난 뒤에 켜지고, 구역 보기와 도착한 전체 보기(gate 0)는 5~15m 라 이웃 구역·카메라 쪽 구역을 가리키는 것이 그대로다
  float hov = sp.r * smoothstep(mix(5.0, 25.0, gate), mix(15.0, 90.0, gate), dist);
  // 멀수록 채도가 0.85 배로 빠진다 — 건너편 스탠드가 원색 판으로 보이지 않게
  c = mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), mix(0.15, 0.45, uAll) * uClose * uGate * (1.0 - uFocus) * smoothstep(40.0, 90.0, dist));
  // 좌석 시야의 먼 스탠드: 줄 밑 그늘(rowShade)을 여기까지 이어 줄과 줄이 한 판으로 붙지 않게 한다. 줄어드는 만큼보다 더 올려(2배) 맞은편 의자 색이 잔디 옆에서 살아나고, 앞줄이 밝고 윗줄로 갈수록 가라앉는다(1.3 → 0.55)
  float under = uClose * uGate * (1.0 - uFocus) * smoothstep(38.0, 60.0, dist);
  vRow.y = max(vRow.y, under);
  vRow.x -= 0.035 * uAll * smoothstep(25.0, 45.0, dist); // 등받이 끝의 밝은 테는 여기서부터 화소보다 가늘어 자글거린다 — 지운다
  vRow.x = mix(vRow.x, 0.88 - 1.7 * (0.88 - vRow.x), under); // 낮은 눈높이에서는 앞줄 위로 등받이 윗부분만 나온다 — 그늘을 그만큼 끌어올려야 줄과 줄 사이가 갈린다
  // 접힌 의자 · 펴진 의자 · 바랜 의자가 섞인 결: 의자마다, 그리고 줄마다 밝기가 다르다 — 줄이 화소보다 가늘어도 한 장의 색판으로 붙지 않는다
  float worn = uAll * smoothstep(12.0, 24.0, dist);
  c *= mix(1.0, (0.7 + 0.6 * fract(sin(aSeat.z * 78.233) * 43758.5453)) * (0.8 + 0.4 * fract(sin(floor(aSeat.w * 997.0) * 12.9898) * 43758.5453)), max(under * uAll, 0.75 * worn));
  // 볕에 바랜 얼룩: 몇 자리 · 몇 줄씩 물결(세모 물결 — 꼭짓점마다 도는 식이라 사인을 쓰지 않는다)로 옅어진다
  vec2 fade = abs(fract(wp.xz * 0.063 + 0.3 * abs(fract(wp.zx * 0.034) - 0.5)) - 0.5);
  c = mix(c, vec3(1.25 * dot(c, vec3(0.2126, 0.7152, 0.0722))) + 0.25 * c, 0.45 * worn * (1.0 - 0.6 * under) * smoothstep(0.35, 0.8, fade.x + fade.y));
  c *= (1.0 + under) * mix(1.0, 1.3 - 1.5 * fract(aSeat.w), under) * ${deep('aLit.x', 'wp', 'dist')};
  // 열린 구역: 빈 좌석은 청록을 의자 면에 칠한 색(면 명암 그대로, 스스로 빛나는 몫은 거의 없이 — 둘레 의자처럼 의자마다, 지붕 기구 밑과 사이가 다르다), 팔린 좌석은 제 의자 색을 가라앉힌 것 — 색과 밝기 둘 다로 갈린다
  float tame = mix(1.0, 0.48, uFocus); // 구역 보기는 노출이 두 배라 상태 색을 그만큼 낮춰 넣는다 — 그대로 두면 흰 하늘색으로 뜬다. 한 구역을 통째로 칠하는 가리킴은 더 낮추고, 담음은 채도가 빠질 몫까지 붉은 쪽으로 넣는다
  float top = max(c.r, max(c.g, c.b)), lid = mix(0.22, 0.11, smoothstep(0.25, 0.5, min(c.r, min(c.g, c.b)) / max(top, 1e-4))); // 팔린 의자의 한도: 색기가 옅은 의자(고척의 청회색 · 수원의 회색 · 흰 글자)는 같은 값이라도 더 밝아 보인다 — 절반까지만
  c = mix(c, mix(${glsl(SEAT.openFree)} * tame * face * (0.8 + 0.3 * age) * (0.85 + 0.45 * aLit.y / (aLit.y + 0.8)), c * mix(0.38, uStage.x / max(1.0, uStage.x * top / lid), uFocus), sold), open);
  c = mix(c, ${glsl(SEAT.hover)} * mix(1.0, 0.22, uFocus) * face, hov);
  c = mix(c, ${glsl(SEAT.mine)} * mix(vec3(1.0), vec3(0.4, 0.3, 0.05), uFocus) * face, mine);
  c = mix(c, ${glsl(SEAT.white)} * tame * face, pick);
  vColor.rgb = c;
  // 스스로 빛나는 몫: 가리킨 구역, 열린 구역의 빈 좌석, 내 좌석, 올린 좌석 — 그늘에서도 또렷하다.
  // 좌석이 받는 빛(lit)은 어느 보기에서나 같은 식이다: 조명탑 방향 빛(towerKey — 의자 면마다 제 법선으로 받아, 탑을 마주 보는 등받이 앞면이 밝고 윗면은 비스듬히 받는다) × 지붕 그늘(aLit.x) + 지붕 기구에서 떨어진 빛(aLit.y).
  // 구역 보기는 기구 몫(uFocus)이 커진다. 좌석 시야와 나가는 동안(uDim)에는 카메라 곁 좌석에 걸지 않는다(far). 흰 글자 의자처럼 밝은 색은 밝기(luma)로 눌러 타지 않게 한다
  vec3 nw = normalize(mat3(instanceMatrix) * normal);
  float lit = towerKey(wp, nw) * aLit.x + aLit.y / ${POOLED} * (2.6 + 1.9 * uFocus * (1.0 - open * (1.0 - sold))); // 구역 보기는(상태 색인 빈 좌석은 빼고) 탑 빛을 낮춰 보므로 머리 위 기구 빛이 앞선다 — 기구 밑 윗줄이 밝고 아래로 줄어든다. uGlow 가 0.17 뿐이라 기구 몫은 2.6배로 — 건너편 2층이 사진처럼 1층의 0.8 배 밝기로 읽힌다
  lit = mix(lit, 0.45 * lit + 0.75 * lit * lit, wide); // 전체 보기: 탑 빛이 닿는 스탠드와 닿지 않는 스탠드가 갈린다
  vGlow = c * max(max(max((1.1 + 0.65 * uGlow) * hov, uGlow * mix(1.0, far, uDim) * lit / max(1.0, 1.7 * dot(c, vec3(0.3, 0.6, 0.1)))), open * 0.05 * (1.0 - sold)), max(0.7 * mine, 1.3 * pick));
}
`;

// ---- 장면 ----

// grain 0.012: 멈춘 화면은 10장의 평균이라 결이 √10 배 옅어진다 — 그래도 8비트 한 단(1/255)이 남아 하늘에 띠가 서지 않는 가장 낮은 값이다
// 화면 톤. 노출은 ACES 기준(조명 받은 면이 0.2~1, 발광체가 2 이상 — 블룸 문턱 1.2~1.3 을 발광체만 넘는다)
const LOOKS = {
  overview: { exposure: 1.6, bloom: [0.45, 0.7, 1.2], fog: ['#1c232e', 0.0006], contrast: 1.06, saturation: 0.92, tint: [1, 1, 1], vignette: 0.3, grain: 0.012, ao: [1, 3] },
  section: { exposure: 2.5, bloom: [0.5, 0.7, 1.3], fog: ['#3d4654', 0.002], contrast: 1.08, saturation: 0.7, tint: [1, 1, 1], vignette: 0.45, grain: 0.012, ao: [1, 1.2] },
  seat: { exposure: 2, bloom: [0.6, 0.55, 1.3], fog: ['#161c26', 0.003], contrast: 1.04, saturation: 0.92, tint: [1, 1, 1], vignette: 0.2, grain: 0.012, air: 0.35, ao: [1, 1.8] },
};
// 경기장의 색(선형 반사율 · 빛 색) — 실제 야간 경기 사진에 맞췄다. 세 보기가 같은 값을 쓴다
// grass · dirt: 그라운드 · conc: 콘크리트 색조 · lamp: 탑 빛 · air · bank: 하늘 바탕과 지평선 연무 · haze: 탑 둘레 빛무리 · hemi: 위 · 아래에서 오는 둘레 빛
const REAL = {
  grass: [0.063, 0.116, 0.022], straw: [0.128, 0.127, 0.02], dirt: [0.29, 0.14, 0.046], conc: [0.33, 0.323, 0.305], lamp: [1, 0.96, 0.88],
  air: [0.0254, 0.0352, 0.0534], bank: [0.0928, 0.1208, 0.1628], haze: [0.42, 0.45, 0.5], hemi: [[0.3, 0.33, 0.38], [0.2, 0.22, 0.1]],
};
// 모드마다 조명탑 세기 배수(노출에 해당하는 전체 값 — 탑은 어느 보기에서도 꺼지지 않는다. 구역 보기는 고른 구역이 그라운드보다 밝게 읽히도록 낮춘다)와 하늘 밝기
const DIM = { overview: 0.75, preview: 0.75, section: 0.72, seat: 0.75 };
// 그라운드만 따로 가라앉히는 배수: 전체 보기에서는 잔디가 혼자 튀지 않게, 구역 보기에서는 고른 구역의 절반 밑으로
const BOWL_NEAR = 0.15; // 구역 · 좌석 보기에 남기는 탑 그늘(bowl)의 몫
const LAWN = { overview: 0.74, section: 0.3, seat: 0.9 };
const STAGE = [1.2, 0.15]; // 의자 밝기 — 구역 보기: 고른 구역의 팔린 좌석 배수(옆 구역보다 앞선다. 센 색은 0.22, 옅은 색은 0.11 까지만 — 주황 의자가 고를 수 있는 청록보다 먼저 보이지 않게). 좌석 시야: 가까운 의자를 어둡게 하는 몫(잔디가 빛의 중심이다)
const SKY = { overview: 0.4, preview: 0.4, section: 0.37, seat: 1 }; // 구역 보기는 노출이 높은 만큼 낮춘다
// 반구광(하늘과 그라운드에서 되튀는 옅은 빛)
const HEMI = { overview: 0.3, preview: 0.3, section: 0.3, seat: 1 }; // 좌석 시야: 내 앞 의자의 등과 난간벽은 탑을 등져 이 빛만 받는다 — 0.2 면 밝기 가운데값이 15 로 까맣게 묻힌다(사진 34)
const GLOW = 0.17; // 좌석이 받는 빛의 전체 세기(셰이더의 lit 에 곱한다)
// 머리 위에서 곧게 내려오는 빛(좌석 윗면과 등받이 윗모서리만 밝고 줄 사이는 어둡다): DOWN 은 구장 전체에 옅게, AREA 는 보는 자리 둘레에만 앞쪽 위에서(areaSpot). 가까이 보는 모드에서만 켠다
const DOWN = { section: 0.12, seat: 0.06 };
const AREA = { section: 1.8, seat: 0.1 };
const AREA_ANGLE = { section: 0.72 }; // 구역 보기는 고른 구역만 둥글게 비춘다(나머지는 1.05)
// 조명탑 스포트: 세기 · 원뿔 반각(도 — 맞은편 관중석이 잔디의 절반쯤 빛을 받는다) · 구장 전체의 그늘을 담는 그림자 지도의 반각 · 겨누는 자리(탑→그라운드 가운데의 몫) · 닿는 거리(구장 반지름의 배수 — 맞은편 스탠드 너머 광장까지 새지 않는다)
// decay 1.1 · ref 100m: 거리의 1.1 제곱에 반비례해 줄고 100m 에서 power 그대로 — 탑 가까운 쪽 그라운드가 밝고 먼 코너로 갈수록 가라앉는다(2 는 탑 밑 스탠드가 하얗게 탄다)
const TOWER = { power: 5, angle: 62, shadowAngle: 27, aim: 0.98, spread: 0.6, side: 20, reach: 1.75, decay: 1.1, ref: 100 };
const MOON = 0.35;
const PLAYER_TONE = 0.52; // 선수 옷 · 살의 밝기(잠실의 흰 칠 0.26 과 같은 까닭으로 낮춘다)

export async function buildScene(model, { quality, signage, step }) {
  const g = model.geo;
  const low = quality === 'low';
  const group = new THREE.Group();
  const owned = []; // disposeTree 가 못 찾는 것(유니폼으로만 물린 텍스처, 장면에 안 붙인 것, 조명의 그림자 지도)
  const dispose = () => { dayKit?.dispose(); teamAt.night?.dispose(); teamAt.day?.dispose(); disposeTree(group); for (const o of owned) o.dispose(); };
  const roles = new Map(), dayU = {}; // 낮(ballpark-day.js)이 재질마다 무엇을 칠한 것인지 알아보는 표와 넘겨받는 값
  let dayKit = null, dayOn = false;
  const teamAt = { state: '', k: 0, title: '' }; // 선수(team)의 상태 — 짓다 그만둘 때도 dispose 가 읽으니 여기 둔다
  const bail = () => { dispose(); return null; };
  // 실물 모형(의자 · 받침 · 손잡이 · 탑 · 지붕보). 못 읽거나 low 면 null — 아래의 지금 모양을 그대로 쓴다. real: 탑 · 지붕보 · 앞 난간 · 그물 기둥 · 불펜은 사진으로 맞춘 잠실에만
  const jamsil = model.id === 'jamsil', kit = low ? null : await loadKit(), real = kit && jamsil;
  const surf = low ? null : surfaces(); // 좌석 시야의 표면 결
  const lamp = jamsil ? LENS_WARM : LENS; // 지붕 밑 · 복도 · 출입구 안쪽 등
  if (surf) owned.push(surf);
  const seatCount = model.seatCount;
  const fills = (g.corners ?? []).flatMap((c) => c.fill ?? []); // 폴 옆을 잇는 토막 — 좌석표에 없는 의자
  const sb = fills.length ? Float32Array.from([...model.seatBuffer, ...fills.flatMap((f) => f.seats)]) : model.seatBuffer, chairCount = sb.length / 4; // seatCount 뒤가 고를 수 없는 의자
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
  //      그 밖에는 아주 약한 달빛과 옅은 반구광, 가까이 보는 모드에서 머리 위 기구 빛 몫으로 켜는 곧은 빛(DOWN)뿐이다 ----
  const isOuter = (tier) => !g.tiers.some((o) => o !== tier && o.curve === tier.curve && o.bands[0].d[0] > tier.back.d);
  // 램프 자리. lightStyle 'roof': 내야 쪽 조명은 탑 없이 위층 지붕(테두리) 위에 얹는다
  const rimTier = model.data.lightStyle === 'roof' && g.tiers.find((t) => t.curve === 'infield' && isOuter(t)), rimPts = [];
  if (rimTier) for (const [t0, t1] of rimTier.spans) for (const t of tSamples(g, 'infield', t0, t1, rimTier.back.d, 6)) {
    const q = g.pointAt('infield', t, rimTier.back.d + RIM / 2 - (model.data.lights.at ? 1.5 : 0)), cn = rimTier.canopy; // 폴 쪽 끝의 탑은 그라운드를 보느라 벽과 비스듬하다 — 1.5m 들여야 바깥 발이 지붕을 벗어나지 않는다
    rimPts.push([q.x, q.z, cn && t >= cn.t[0] && t <= cn.t[1] ? cn.y + ROOF_LIFT : rimTier.back.y + WALL, cn && [-q.nx, -q.nz, rimTier.back.d + RIM / 2 - 1.5 - cn.d[0]]]);
  }
  const lamps = g.lights.map((l) => {
    const on = rimPts.reduce((m, q) => { const d = Math.hypot(q[0] - l.x, q[1] - l.z); return d < m[0] ? [d, q] : m; }, [24, null])[1];
    return on ? { x: on[0], z: on[1], base: on[2], H: on[2] + 9, yaw: l.yaw, on: true, eave: on[3] } : { x: l.x, z: l.z, base: 0, H: l.height, yaw: l.yaw, on: false };
  });
  if (real) for (const l of lamps) l.H = towerY(l);
  const posts = lamps.map((l) => ({ x: l.x, y: l.H, z: l.z, roof: l.on, eave: l.on && l.eave && [...l.eave, l.H - l.base] }));
  // 조명탑이 없는 돔은 천장 고리의 네 자리에서 비춘다
  // 조명탑이 없는 돔은 천장 캣워크 고리의 여섯 자리에서 비춘다(자리는 돔 블록이 캣워크를 지으며 다시 놓는다 — 여기 값은 자리표시)
  if (!posts.length) for (let k = 0; k < (g.dome ? 6 : 4); k++) posts.push({ x: center[0] + Math.sin((k / 6) * Math.PI * 2) * radius * 0.5, y: g.dome ? g.dome.apexY - 8 : 45, z: center[2] + Math.cos((k / 6) * Math.PI * 2) * radius * 0.5 });
  while (posts.length > 6) {
    let best = [Infinity, 0, 1];
    posts.forEach((p, i) => posts.forEach((q, j) => { const d = Math.hypot(p.x - q.x, p.z - q.z); if (j > i && d < best[0]) best = [d, i, j]; }));
    const p = posts[best[1]], q = posts.splice(best[2], 1)[0];
    posts[best[1]] = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2 };
  }
  for (const p of posts) p.w = g.dome ? 0.7 : model.data.lights.at ? 1 : 0.85 + 0.15 * THREE.MathUtils.smoothstep(p.x - center[0], -30, 30); // 돔은 고리 등 여섯이 고르다(원뿔이 겹쳐 더해지므로 하나는 약하게)
  for (const p of posts) p.wSeat = g.dome ? p.w : model.data.lights.at ? 1 : 0.42 + 0.78 * THREE.MathUtils.smoothstep(p.x - center[0], -30, 30); // 좌석 시야: 1루 쪽 탑이 확실한 주광이라 그 앞 외야에 밝은 자리가 진다. 탑 자리를 사진에서 딴 구장은 실제처럼 탑마다 같은 세기다
  const fc = [0, -model.data.field.center * 0.45]; // 그라운드 가운데(홈과 가운데 담장 사이)
  const towers = posts.map(() => {
    const s = new THREE.SpotLight(new THREE.Color(...REAL.lamp), 0, radius * TOWER.reach, TOWER.angle * D2R, 0.6, g.dome ? 0 : TOWER.decay);
    group.add(s, s.target);
    owned.push(s);
    return s;
  });
  // 등 하나를 탑 하나에 붙인다: 탑에서 그라운드 가운데 쪽으로 TOWER.aim 안팎(탑마다 ±spread/2)만큼 가고, 옆으로 side(m)씩 번갈아 비낀 자리를 겨눈다 —
  // 원뿔이 한 점에 모이면 그라운드 가운데에 웅덩이 하나가 지고, 흩어 겨누면 그라운드가 고르게 밝고 담장 밑에 탑 반대쪽 그림자 띠(shadeTex)가 보인다
  posts.forEach((p, i) => {
    const a = TOWER.aim + TOWER.spread * (((i * 0.618) % 1) - 0.5), dx = fc[0] - p.x, dz = fc[1] - p.z, l = Math.hypot(dx, dz) || 1, s = TOWER.side * (i % 2 ? 1 : -1);
    p.aim = [p.x + dx * a - (dz / l) * s, 0, p.z + dz * a + (dx / l) * s];
  });
  const place = (light, p) => {
    light.userData.p = p;
    light.position.set(p.x, p.y, p.z);
    light.target.position.set(...p.aim);
    light.userData.w = p.w;
    light.userData.wSeat = p.wSeat;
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
  for (const l of towers) l.userData.p.key = +l.castShadow; // 탑이 그림자를 드리우는 몫 — 등이 아니라 탑에 붙여 update 가 서서히 옮긴다(등에 붙이면 바꿔 꽂는 프레임에 같은 탑의 밝기가 2.5배 뛴다)
  // 가까이 보는 두 보기: 첫째 등의 그림자 지도를 내 자리 · 고른 구역 둘레(반지름 SEAT_SHADOW)로 좁힌다 — 원뿔 전체를 담으면 한 칸이 20cm 라 의자가 의자에 드리우는 그늘이 사라진다(좁히면 4cm). 둘째 등은 구장 전체의 그늘을 맡는다
  // 언제 바꿀지(cur.narrow)는 aim 이 탑을 바꿔 꽂을 때 함께 정하고, 지도가 담는 각도도 그때 한 번에 바뀌어 도착한 다음 다시 굽지 않는다
  const SEAT_SHADOW = 40, seatAim = new THREE.Object3D(), coneAngle = (g.dome ? 33 : TOWER.shadowAngle) * D2R;
  towers.slice(0, 2).forEach(({ shadow }, i) => {
    const fit = shadow.updateMatrices.bind(shadow);
    shadow.updateMatrices = (light) => {
      const on = cur.narrow && i === 0, far = light.position.distanceTo(seatAim.position), to = light.target;
      shadow.focus = (on ? Math.atan(SEAT_SHADOW / far) : cur.narrow ? TOWER.angle * D2R : coneAngle) / light.angle;
      shadow.camera.near = on ? Math.max(8, far - 70) : 8;
      shadow.normalBias = on ? 0.02 : 0.2;
      shadow.radius = real && cur.narrow === 'seat' ? 0.6 : 1.6; // 새는 빛을 막고 나면 1.6칸을 흩어 읽은 그늘 가장자리가 그물 무늬로 드러난다(118 구역 통로 벽)
      if (on) light.target = seatAim;
      fit(light);
      light.target = to;
    };
  });
  // 달빛: 좌익 뒤 낮은 하늘에서. 아주 약해 그림자 지도는 쓰지 않는다(광장에 드리운 경기장 그림자는 같은 방향으로 바닥 그림에 얹는다)
  const moon = new THREE.DirectionalLight(new THREE.Color(0.62, 0.76, 1), MOON);
  moon.position.set(center[0] - 190, 200, center[2] - 170);
  moon.target.position.set(center[0], 0, center[2]);
  group.add(moon, moon.target);
  const hemi = new THREE.HemisphereLight(...REAL.hemi.map((c) => new THREE.Color(...c)), HEMI.overview); // 아래쪽 색은 환한 그라운드에서 되튀는 빛 — 지붕 밑면과 트러스가 어렴풋이 보인다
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

  const shadeOn = { value: new THREE.Vector2(1, 1) }, wallShade = { value: new THREE.Vector2(1, 1) }; // 그라운드 · 앞벽(콘코스 바닥까지)이 그림자 등 둘의 그늘을 받는가 — 잠실은 그라운드는 가까이 보는 동안, 앞벽은 구역 보기 동안 aim 이 끈다
  let ground; // 땅(광장)의 재질
  const inSeat = { value: 0 }, bowlG = { value: 1 }, // inSeat: 좌석 시야 몫(uAll) · bowlG: 그라운드에만 거는 탑 그늘 — 좌석 시야에서 담장 밑과 스탠드 앞을 가라앉힌다
    mow = { value: 0 }, lawn = { value: LAWN.overview }, skyK = { value: SKY.overview }, domeK = { value: g.dome ? 0.6 : 0 }, domeOpen = { value: 1 }, domeBounce = { value: 1 }, skyFog = new THREE.Color(), haloRoot = { value: 1 }; // haloRoot: 탑 둘레 빛무리와 빛줄기에 남기는 몫의 제곱근 — 빛무리는 색과 알파에 함께 곱해지고 가산 섞기가 둘을 다시 곱하며, 빛줄기는 식에서 제곱한다. 좌석 시야의 0.25 는 빛으로 16분의 1 이다 — 거기서는 stage 의 air 가 빛무리를 그린다. 하늘은 좌석 시야에서만 제 밝기. domeK: 돔 천장과 안쪽 벽이 등 빛을 받는 만큼(update 가 모드에 맞춰 섞는다). domeOpen: 전체 보기에서 돔을 잘라 여는 만큼
  let domeWash = null, roofTop = null, burn = null, netMat = null; // burn(k, tower): 램프를 k 배로, 그중 탑의 것은 tower 배로 태운다
  const legs = mesher(); // 지붕 위 탑의 다리
  // 잠실 지붕 위 탑의 빛은 제 지붕 앞 끝을 넘어서만 내려온다(좌석 시야) — 그림자 지도가 없는 탑은 지붕을 뚫고 들어와, 101 구역에서는 자리에 오는 빛의 68% 가 등 뒤 탑이었고 의자 그늘을 메웠다.
  // p[i] = (그라운드 쪽 방향 x · z, 탑에서 지붕 앞 끝까지, 등에서 지붕까지의 높이). 외야 탑은 지붕이 없어 늘 지나간다. 다른 구장도 식은 같고(셰이더를 나눠 쓴다) on 이 0 이다
  // EAVE 만큼은 남긴다: 지붕 밑과 둘레 관중석에서 되튀는 빛 몫 — 다 막으면 의자 등판과 앞 난간벽이 검게 죽는다. 탑에서 75~105m 너머는 멀리서 볼 때(40~80m)만 풀린다(건너편에서 본 홈 뒤 관중석이 검은 쐐기로 떨어지지 않게) — 그 자리에 앉으면(110 · 212) 똑같이 막는다
  const EAVE = 0.2, eave = { p: { value: posts.map(() => new THREE.Vector4()) }, on: { value: 0 }, key: { value: posts.map(() => 0) } }; // key[i]: 주광 몫(leak 의 keyK)을 거는 만큼 — 탑의 p.key × 좌석 시야
  const leaky = (sh, light) => {
    Object.assign(sh.uniforms, { uEave: eave.p, uEaveOn: eave.on, uKey: eave.key });
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform vec4 uEave[${posts.length}];
uniform float uEaveOn, uKey[${posts.length}];
float keyK;
vec3 keySpec;
float underEave(vec3 w, float D, float eye, vec4 e) {
  float past = dot(-w.xz, e.xy) * e.w / max(w.y, 0.01) - e.z;
  return mix(1.0, ${EAVE.toFixed(2)}, uEaveOn * (1.0 - smoothstep(-0.5, 0.5, past)) * (1.0 - smoothstep(75.0, 105.0, D) * smoothstep(40.0, 80.0, eye)));
}`).replace('#include <lights_fragment_begin>', light);
  };
  // 잠실 좌석 시야의 20m 안 철물과 담장 패드(팔걸이 · 난간 · 104 앞 패드 윗면): 번짐 문턱(1.3) 아래로 묶는다 — 반사 몇 점이 별처럼 번쩍인다. 등은 재질이 달라 그대로다
  const dull = (sh) => {
    if (!sh.uniforms.uEaveOn) { sh.uniforms.uEaveOn = eave.on; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uEaveOn;'); }
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight /= mix(1.0, max(1.0, max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)) / 1.15), uEaveOn * (1.0 - smoothstep(20.0, 30.0, length(vViewPosition))));\n#include <opaque_fragment>');
  };
  const capped = (sh) => { leaky(sh, leak('1.0')); dull(sh); }; // 가까운 탑의 빛을 60m 값에서 멈추기만 한다(leak)
  // 반사 몫 k 는 유니폼이다 — 글자로 박으면 같은 셰이더를 값마다 따로 지어 첫 화면이 늦는다(빛 받는 셰이더 하나에 0.15초)
  const glossed = (k) => (sh) => {
    capped(sh);
    sh.uniforms.uGloss = { value: k };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGloss;').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= uGloss;\nmaterial.specularColorBlended *= uGloss;\nmaterial.specularF90 *= uGloss;');
  };
  // 짙은 칠: 반사를 거의 끈다 — 스치는 각에서는 반사가 칠의 색보다 열 배 밝아 검은 백스크린과 남색 지붕이 회색 판으로 뜬다
  const matte = glossed(0.05);
  // 모형 재질: 실물 색(낮 사진에서 콘크리트 REAL.conc 를 기준으로 잰 비율). roof 는 의자 받침이 받는 지붕 그늘
  const kitMat = (rgb, o, roof) => {
    const mat = standard({ vertexColors: true, color: new THREE.Color(...rgb), ...o });
    // 함수를 둘로 나눈다 — 같은 글을 쓰면 three 가 두 셰이더를 하나로 본다
    mat.onBeforeCompile = !roof ? glossed(1) : (sh) => {
      sh.uniforms.uRoof = roof;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRoof;\nvarying vec2 vPart;')
        // 의자 받침: 팔걸이(높이 0.6 위)와 컵 고리(앞쪽)만 밝은 회색이고 그 아래 다리는 짙은 회색(사진의 다리÷팔걸이: 같은 볕에서 0.63, 의자 그늘에서 0.2~0.25)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.5, 1.0, max(smoothstep(0.595, 0.605, vPart.x), step(0.075, vPart.y)));');
      leaky(sh, leak(roofK('uRoof')));
      dull(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPart;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = position.yz;');
    };
    return mat;
  };
  const kitSteel = (roof) => kitMat([0.37, 0.38, 0.385].map((v) => v * (roof ? 0.5 : 1)), { roughness: 0.5 }, roof); // roof 를 주는 것은 내 자리 둘레의 의자 받침 · 팔걸이뿐이다 — 어둡게 한 의자(STAGE)보다 튀지 않게 같이 낮춘다
  const kitMats = kit && {
    steel: kitSteel(), roof: kitMat([0.085, 0.1, 0.13], { roughness: 0.6 }), steel_dark: kitMat([0.016, 0.021, 0.034], { roughness: 0.75 }),
    concrete: kitMat([0.36, 0.36, 0.35]), plate: kitMat([0.52, 0.5, 0.42]), wood: kitMat([0.36, 0.17, 0.06], { roughness: 0.7 }), cover: kitMat([0.009, 0.0125, 0.024], { roughness: 0.85, userData: { day: [0.03, 0.044, 0.085] } }), trim: kitMat([0.08, 0.08, 0.083]), lamp: basic({ vertexColors: true }),
  };
  if (kitMats) kitMats.trim.onBeforeCompile = kitMats.cover.onBeforeCompile = matte; // 짙은 덮개는 반사를 켜 두면 탑 빛에 회색으로 뜬다
  // 지붕 밑 모형은 지붕보다 위에 있는 등(바로 위 탑)의 빛을 받지 않는다 — 그림자는 등 둘만 드리워서 나머지 탑이 지붕을 뚫고 도리 옆면을 하얗게 태운다. 맞은편 탑의 낮은 빛은 처마 밑으로 들어온다.
  // 탑만이 아니라 스포트 전부에 건다: 지붕 기구 몫(wallSpot)은 빛 웅덩이 크기 때문에 보이는 기구보다 2.6m 위, 지붕 속에서 비춘다 — 풀면 기구 옆 도리가 탑이 뚫던 만큼(19) 받는다. 실제 기구는 아래만 비춘다
  if (kitMats) {
    const mat = kitMats.roof, paint = mat.onBeforeCompile;
    const cn = g.tiers.find((t) => t.canopy), rise = { value: cn ? new THREE.Vector2(cn.back.y + JAM.eave, cn.canopy.y + ROOF_LIFT) : new THREE.Vector2(0, 1) };
    mat.onBeforeCompile = (sh) => {
      paint(sh);
      sh.uniforms.uRise = rise; sh.uniforms.uFocus = U.uFocus;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vUnder;\nvarying vec2 vRise;\nuniform vec2 uRise;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 rw = modelMatrix * instanceMatrix * vec4(position, 1.0);\nvRise = vec2((rw.y - uRise.x) / (uRise.y - uRise.x), 0.65 + 0.7 * fract(sin(dot(floor(instanceMatrix[3].xz * 0.5), vec2(12.9898, 78.233))) * 43758.5453));\nvec3 lid = cross(instanceMatrix[2].xyz, instanceMatrix[0].xyz);\nvUnder = (modelViewMatrix * vec4(lid * -sign(lid.y), 0.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vUnder;\nvarying vec2 vRise;\nuniform float uFocus;')
        // 구역 보기의 지붕 밑: 처마로 갈수록 환한 그라운드에서 되튄 빛을 더 받고, 골판마다 바랜 정도가 다르다 — 같은 검은 칸의 되풀이가 아니게
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse += material.diffuseContribution * uFocus * vRise.y * vec3(0.30, 0.34, 0.27) * (0.12 + 0.88 * smoothstep(0.1, 1.0, vRise.x));')
        .replace(/(getSpotLightInfo[\s\S]*?)(RE_Direct\()/, '$1directLight.color *= smoothstep(0.0, 0.03, dot(directLight.direction, normalize(vUnder)));\n$2');
    };
    mat.customProgramCacheKey = () => 'kitUnder';
  }
  if (kitMats) owned.push(...Object.values(kitMats)); // 구장에 따라 쓰지 않는 재질도 있다

  // ---- 하늘: 거의 검은 남색. 지평선 바로 위에만 조명을 받은 연무 띠가 낮게 깔린다(스탠드 위로 보인다). 내려다보는 전체 보기에는 들어오지 않는다 ----
  {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(7000, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uSky: skyK, uFog: { value: skyFog } },
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vDir; uniform float uSky; uniform vec3 uFog;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float cloud(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y, a = atan(d.x, d.z);
          // 방위로 밝기를 흔들지 않는다 — 흔들면 연무 띠가 세로 빛 막대로 선다. 탑 빛은 탑 머리의 빛무리와 빛 원뿔이 맡는다
          float bank = smoothstep(0.34 + 0.02 * sin(a * 5.0), 0.015, h);
          bank = bank * bank * smoothstep(-0.01, 0.04, h);
          vec3 c = ${glsl3(REAL.air)} * mix(1.0, 0.6, smoothstep(0.0, 0.6, h));
          c = (c + ${glsl3(REAL.bank)} * bank * mix(1.0, 0.25, smoothstep(0.5, 1.0, uSky))) * uSky;
          // 좌석 시야: 지평선은 도시 빛에 뜬 푸른 회색, 위로 갈수록 짙은 남색. 구장 빛을 밑에서 받은 엷은 구름이 그 사이를 가린다(구름 틈이 하늘의 깊이다)
          if (uSky > 0.5) {
            vec2 p = d.xz / (max(h, 0.0) + 0.16) * vec2(1.1, 1.9);
            float f = cloud(p) * 0.46 + cloud(p * 2.1 + 7.0) * 0.27 + cloud(p * 4.3 + 3.0) * 0.16 + cloud(p * 9.1 + 5.0) * 0.08 + cloud(p * 19.0 + 1.0) * 0.03;
            float glow = exp(-max(h, 0.0) * 7.0);
            vec3 night = mix(vec3(0.015, 0.029, 0.066), vec3(0.004, 0.009, 0.027), smoothstep(0.0, 0.5, h)) + vec3(0.050, 0.050, 0.052) * glow;
            vec3 lit = mix(vec3(0.036, 0.046, 0.066), vec3(0.090, 0.096, 0.108), glow);
            // 0.36 · 0.39: 야간 경기 사진 셋에서 하늘은 잔디 밝기의 0.21~0.36 이다(전에는 0.44~0.56 이라 흐린 저녁으로 읽혔다)
            c = mix(c, mix(night * 0.36, lit * 0.39, 0.9 * smoothstep(0.38, 0.7, f)), smoothstep(0.5, 1.0, uSky));
          }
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
  const PLAZA = 40; // 광장 폭
  const ring = (off) => Array.from({ length: 48 }, (_, i) => round((i * NA) / 48, off));
  const hull = sup.map((r, i) => [center[0] + Math.sin((i / NA) * TAU) * r, center[2] + Math.cos((i / NA) * TAU) * r]); // 건물 윤곽 그대로(둥글린 광장 선은 각진 구장에서 한참 밖이다)

  // 모으는 메시들. conc 콘크리트 · steel 강철 · truss 지붕 밑 뼈대(위에서 보는 전체 보기에서는 숨긴다) · aisle 통로 계단(같은 면 위에 얹혀 깊이를 민다) · glow 발광체 · 나머지는 무늬 있는 면
  const M = Object.fromEntries(['conc', 'steel', 'truss', 'aisle', 'glow', 'pool', 'roofTop', 'pad', 'fence', 'ad', 'ribbon', 'room', 'net', 'glass', 'face', 'dpool', 'sign', 'rimAd', 'deck'].map((k) => [k, mesher()]));
  const BK = mesher(); // 전광판 틀 · 더그아웃, 잠실의 백스크린 · 베이스와 분필 선: 콘크리트 색으로 옮기지 않고 반사도 없는 칠(matte)
  const up = [0, 1, 0], down = [0, -1, 0];

  const town = townPlan(model.id, random, center, round, NA); // 큰길과 거리를 갖춘 둘레(잠실은 null — 실제 둘레)
  const city = await cityLights(center[0], center[2], (x, z, far = 0) => (jamsil ? jamsilOpen(x, z) : beyond(x, z) < 94 + far || town?.open(x, z)), low, px, glowTex, lamps.map((l) => Math.atan2(l.x - center[0], l.z - center[2])), step, ...(jamsil ? [jamsilBlocks, jamsilRoad] : town ? [[], town.street, town.yaw] : []));
  if (!city) return bail();
  group.add(city.points);
  if (!(await step(0.1))) return bail();

  // ---- 탑 그늘(그릇의 깊이): 자리마다 탑 여섯 가운데 가려진 몫. 그림자 지도는 탑 둘만 쓰므로 한 번 셈해 그라운드(bowlTex) · 의자 · 통로 · 콘크리트(aBowl)가 읽는다 ----
  // 지붕과 위층 밑면을 평면 모양(LID m 격자)으로 만들어 6m 로 흐리고, 자리에서 탑으로 가는 줄이 그 높이를 지나는 점에서 읽는다 — 흐린 만큼 그늘 가장자리가 풀린다(실제 등판은 21m 폭)
  const LID = 2, LN = Math.ceil((2 * radius + 60) / LID), lids = [];
  const addLid = (tier, y, d0, d1, spans) => {
    let grid = new Float32Array(LN * LN);
    for (const [t0, t1] of spans) for (const t of tSamples(g, tier.curve, t0, t1, d1, 1)) for (let d = d0; d <= d1; d += 1) {
      const q = g.pointAt(tier.curve, t, d), i = Math.floor((q.x - center[0]) / LID + LN / 2), j = Math.floor((q.z - center[2]) / LID + LN / 2);
      if (i >= 0 && j >= 0 && i < LN && j < LN) grid[j * LN + i] = 1;
    }
    for (const w of [1, LN, 1, LN]) { // 가로 · 세로로 6m 상자 흐리기 두 번
      const out = new Float32Array(LN * LN);
      for (let n = 3 * w; n < LN * LN - 3 * w; n++) { let a = 0; for (let k = -3; k <= 3; k++) a += grid[n + k * w]; out[n] = a / 7; }
      grid = out;
    }
    lids.push({ y, grid });
  };
  for (const tier of g.tiers) {
    if (tier.canopy) addLid(tier, tier.canopy.y + ROOF_LIFT, tier.canopy.d[0], isOuter(tier) ? tier.back.d + RIM : tier.canopy.d[1], [tier.canopy.t]);
    if (tier.bands[0].y[0] > 6) addLid(tier, tier.bands[0].y[0] - 1, tier.bands[0].d[0], tier.back.d, tier.spans);
  }
  const lidAt = (grid, x, z) => {
    const u = (x - center[0]) / LID + LN / 2 - 0.5, v = (z - center[2]) / LID + LN / 2 - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, n = j * LN + i;
    return i < 0 || j < 0 || i > LN - 2 || j > LN - 2 ? 0 : (grid[n] * (1 - a) + grid[n + 1] * a) * (1 - b) + (grid[n + LN] * (1 - a) + grid[n + LN + 1] * a) * b;
  };
  // 돌려주는 값은 빼는 몫 0~0.55 — 빛의 45% 는 늘 남긴다(앞줄과 홈 뒤 잔디가 검게 죽지 않게)
  const lidTop = Math.max(0, ...lids.map((l) => l.y)) - 1;
  const bowl = (x, y, z) => {
    if (y >= lidTop) return 0;
    let all = 0, hid = 0;
    for (const p of posts) {
      const lx = p.x - x, ly = p.y - y, lz = p.z - z, share = p.w / Math.max(20, Math.sqrt(lx * lx + ly * ly + lz * lz));
      let see = 1;
      for (const { y: Y, grid } of lids) if (Y > y + 1 && Y < p.y) { const k = (Y - y) / ly; see *= 1 - lidAt(grid, x + lx * k, z + lz * k); }
      all += share;
      hid += share * (1 - see);
    }
    return 0.55 * THREE.MathUtils.smoothstep(hid / all, 0.08, 0.5); // 담장 밑과 파울 지역은 가라앉고 외야 가운데는 그대로다
  };
  // 꼭짓점이 많은 통로와 콘크리트(잠실 19만 개)는 2m 칸마다 한 번만 셈해 돌려 쓴다 — 그늘이 6m 로 풀려 있어 차이가 보이지 않는다
  const HI = Math.max(1, Math.ceil((lidTop + 1) / LID)), cells = new Float32Array(LN * LN * HI).fill(-1);
  const bowlAt = (x, y, z) => {
    const i = Math.floor((x - center[0]) / LID + LN / 2), j = Math.floor((z - center[2]) / LID + LN / 2), h = Math.max(0, Math.floor(y / LID));
    if (y >= lidTop || i < 0 || j < 0 || i >= LN || j >= LN) return 0;
    const n = (h * LN + j) * LN + i;
    return cells[n] < 0 ? (cells[n] = bowl(center[0] + (i + 0.5 - LN / 2) * LID, (h + 0.5) * LID, center[2] + (j + 0.5 - LN / 2) * LID)) : cells[n];
  };
  const bowled = (geo) => { const p = geo.attributes.position, a = new Float32Array(p.count); for (let i = 0; i < p.count; i++) a[i] = bowlAt(p.getX(i), p.getY(i) + 0.6, p.getZ(i)); geo.setAttribute('aBowl', new THREE.BufferAttribute(a, 1)); return geo; };
  const bowlK = { value: 1 }; // 거는 몫: 전체 보기 1, 가까이 보는 보기는 BOWL_NEAR(그림자를 드리우는 두 등이 이미 가린다) — update 가 비행과 같은 걸음으로 섞는다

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
    grain.anisotropy = 8; // 눈높이에서는 비스듬히 누워 보인다 — 없으면 코앞의 잔디까지 흐린 한 면이다
    // 앞벽·담장 그림자 띠: 그림자 지도는 탑 둘만 쓰므로, 벽이 탑 빛을 가리는 만큼을 탑마다 셈해 지도 한 장(512², 한 칸 0.3m)에 담아 그라운드가 받은 직접광에 곱한다.
    // 벽에서 8m 안의 칸마다 가장 가까운 벽 표본(자리·바깥 법선·높이)을 잡고, 탑으로 가는 빛줄기가 그 벽을 넘는 높이가 벽보다 낮으면 가린 것이다(벽 꼭대기 ±0.75m 에서 풀린다).
    // 가린 탑의 몫은 그 칸에 닿는 탑 빛(세기 × 입사각)의 비율 — 벽 뒤에 선 탑의 빛만 빠지므로 띠는 벽 밑 1~4m 이고, 벽이 높거나 탑이 벽에서 멀수록 길다. 돔은 천장 등이라 뺀다
    const SH = 512, shade = new Uint8Array(SH * SH).fill(255);
    if (!g.dome) {
      const best = new Float32Array(SH * SH).fill(1e9), from = new Int32Array(SH * SH).fill(-1), walls = [], cell = rect.side / SH;
      const y0 = Math.min(...g.tiers.filter((t) => t.curve === 'infield').map((t) => t.bands[0].y[0])) + 0.75;
      for (const [c, h] of [[g.curves.infield, () => y0], [g.curves.outfield, (i) => g.fence.h[i]]]) for (let i = 0; i < c.x.length; i += 3) walls.push([c.x[i], c.z[i], c.nx[i], c.nz[i], h(i)]);
      walls.forEach(([x, z], k) => {
        const i0 = Math.floor((x - rect.x) / cell), j0 = Math.floor((rect.z + rect.side - z) / cell), R = Math.ceil(8 / cell);
        for (let j = Math.max(0, j0 - R); j <= Math.min(SH - 1, j0 + R); j++) for (let i = Math.max(0, i0 - R); i <= Math.min(SH - 1, i0 + R); i++) {
          const d = (rect.x + (i + 0.5) * cell - x) ** 2 + (rect.z + rect.side - (j + 0.5) * cell - z) ** 2;
          if (d < best[j * SH + i]) { best[j * SH + i] = d; from[j * SH + i] = k; }
        }
      });
      for (let n = 0; n < SH * SH; n++) {
        if (from[n] < 0 || best[n] > 64) continue;
        const [wx, wz, nx, nz, h] = walls[from[n]], x = rect.x + ((n % SH) + 0.5) * cell, z = rect.z + rect.side - (Math.floor(n / SH) + 0.5) * cell, e = (wx - x) * nx + (wz - z) * nz;
        if (e < 0) continue; // 벽 바깥(스탠드 밑)
        let all = 0, cut = 0;
        for (const p of posts) {
          const lx = p.x - x, lz = p.z - z, len = Math.hypot(lx, lz), share = (p.w * p.y) / Math.hypot(len, p.y), out = (lx * nx + lz * nz) / len;
          all += share;
          if (out > 0.05 && e / out < len) cut += share * (1 - THREE.MathUtils.smoothstep((p.y * e) / out / len, h - 0.75, h + 0.75));
        }
        shade[n] = Math.round(255 * (1 - cut / (all || 1)));
      }
      // 잠실 더그아웃의 접지: 가까이 볼 때 그라운드는 지붕 위 탑의 그늘을 받지 않아(uShadeOn) 상자가 잔디 위에 떠 보인다 — 앞과 양 끝에서 1.6m 까지 옅어지는 그늘을 칠한다
      if (jamsil) for (const { t } of g.dugouts) {
        const near = new Map(), R = Math.ceil(1.6 / cell), edge = Array.from({ length: 101 }, (_, i) => [t[0] + ((t[1] - t[0]) * i) / 100, -1.9]);
        for (let d = -1.7; d <= 0; d += 0.2) edge.push([t[0], d], [t[1], d]);
        for (const [u, d] of edge) {
          const q = g.pointAt('infield', u, d), i0 = Math.floor((q.x - rect.x) / cell), j0 = Math.floor((rect.z + rect.side - q.z) / cell);
          for (let j = j0 - R; j <= j0 + R; j++) for (let i = i0 - R; i <= i0 + R; i++) {
            const e = Math.hypot(rect.x + (i + 0.5) * cell - q.x, rect.z + rect.side - (j + 0.5) * cell - q.z), n = j * SH + i;
            if (e < 1.6 && e < (near.get(n) ?? 9)) near.set(n, e);
          }
        }
        for (const [n, e] of near) shade[n] *= 1 - 0.5 * (1 - e / 1.6) ** 2;
      }
    }
    const shadeTex = new THREE.DataTexture(shade, SH, SH, THREE.RedFormat);
    shadeTex.magFilter = shadeTex.minFilter = THREE.LinearFilter;
    shadeTex.needsUpdate = true;
    owned.push(shadeTex);
    // 탑 그늘: 128² 한 장(한 칸 2m — 그늘이 6m 로 풀려 있어 더 곱게 셈해도 같다). 내야 흙과 마운드 둘레(마운드에서 9m 안, 24m 까지 풀린다)는 밝게 남긴다 — 야간 경기의 가장 밝은 자리다
    const BN = 128, deep8 = new Uint8Array(BN * BN);
    for (let n = 0; n < BN * BN; n++) { const x = rect.x + (((n % BN) + 0.5) * rect.side) / BN, z = rect.z + rect.side - ((Math.floor(n / BN) + 0.5) * rect.side) / BN; deep8[n] = Math.round(255 * bowl(x, 0, z) * THREE.MathUtils.smoothstep(Math.hypot(x, z + 18.44), 9, 24)); }
    const bowlTex = new THREE.DataTexture(deep8, BN, BN, THREE.RedFormat);
    bowlTex.magFilter = bowlTex.minFilter = THREE.LinearFilter;
    bowlTex.needsUpdate = true;
    owned.push(bowlTex);
    groundMat.onBeforeCompile = (sh) => {
      sh.uniforms.uGrain = { value: grain };
      sh.uniforms.uShade = { value: shadeTex };
      sh.uniforms.uGrainRep = { value: rect.side / 2.4 };
      sh.uniforms.uMow = mow;
      sh.uniforms.uLawn = lawn;
      sh.uniforms.uBowl = bowlG;
      sh.uniforms.uAll = inSeat;
      sh.uniforms.tBowl = { value: bowlTex };
      sh.uniforms.uShadeOn = shadeOn;
      sh.uniforms.uPaint = { value: +jamsil };
      sh.uniforms.uTurf = { value: +(model.data.field.turf === 'artificial') };
      if (surf) Object.assign(sh.uniforms, surf.u, { uFocus: U.uFocus });
      sh.uniforms.uDirt = { value: model.data.lights.at ? 0.7 : g.dome ? 0.85 : 1 }; // 돔은 천장 등이 고르게 비춰 흙이 하얗게 뜬다. 탑을 실제 자리에 둔 구장은 내야가 외야만큼 밝다 — 어두운 내야에 맞춰 둔 흙 색을 낮춘다(사진의 흙 ÷ 잔디 1.1)
      // 깎은 결(5.4m 줄무늬 두 방향): 색 지도에는 3~5% 만 들어 있고, 낮게 보는 좌석 시야와 구역 보기에서만 uMow 로 8~10% 까지 올린다(uMow 0.2 = 밝은 줄과 어두운 줄의 차 — 겹친 두 방향 가운데 굵은 쪽 기준. 멀어 줄이 화소보다 가늘어지면 사라진다)
      // 결의 밝고 어둠은 보는 방향을 따른다: 잔디가 눕는 쪽(깎은 방향)에서 보면 밝고 마주 보면 어둡다 — 줄마다 깎은 방향이 반대라 같은 줄이 보는 쪽에 따라 뒤바뀐다.
      // 홈 뒤에서 볼 때 부호가 +1 이 되게 방향을 골랐다(전의 무늬 그대로). 결 방향과 직각으로 보면 그 결은 사라지고 다른 결이 남는다
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMowW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvMowW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vMowW;
uniform sampler2D uGrain, uShade, tBowl;
uniform float uGrainRep, uMow, uLawn, uBowl, uDirt, uAll;
uniform vec2 uShadeOn;${surf ? '\nuniform sampler2D tMacro;\nuniform float uSurf, uFocus;' : ''}
${SOIL_VARS}`)
        // 잔디 · 흙 색: 색 지도에서는 섞인 몫과 밝기만 읽고(soil) 색은 여기서 옮긴다. 흰 선은 번지지 않게 누른다.
        // 붉은 우레탄 길의 0.625 는 뒤에 곱하는 밝기의 위 끝 1.6 을 되돌리는 값
        .replace('#include <map_fragment>', `#include <map_fragment>
${soil(surf, 'vMowW.xz')}
vec3 lawn = ${glsl3(REAL.grass)} * mix(vec3(1.0), mix(vec3(1.28, 1.04, 0.55), vec3(1.02, 1.0, 0.6), uTurf), uAll);
lawn = mix(lawn, ${glsl3(REAL.straw)}, straw * mix(0.35, 0.6, uAll));
diffuseColor.rgb = mix(mix(mix(${glsl3(REAL.dirt)} * mix(vec3(1.0), vec3(1.1, 1.09, 0.65), uAll) * uDirt, ${glsl3(TRACK_SEAT)} * 0.625, red), lawn, isGrass) * tone, g0.bbb * 0.45, isLine);
vec2 mw = vMapUv * uGrainRep * 2.4 + 0.2 * tuft, toCam = normalize(cameraPosition.xz - vMowW.xz);
float s1 = clamp(dot(toCam, vec2(0.7071, 0.7071)) * 2.0, -1.0, 1.0), s2 = clamp(dot(toCam, vec2(-0.7071, 0.7071)) * 2.0, -1.0, 1.0);
diffuseColor.rgb *= uLawn * (1.0 + mix(0.32, 0.7, uAll) * (texture2D(uGrain, vMapUv * uGrainRep).r - 0.69)) * (1.0 + uMow * isGrass * (mix(1.0, 0.3, uAll) * s1 * mowStripe((mw.x + mw.y) / 7.64) + mix(0.7, 1.0, uAll) * s2 * mowStripe((mw.x - mw.y) / 15.27)));${surf ? BLOTCH + RAKE : ''}`)
        // 가까이 보는 동안 첫째 등의 지도는 내 자리 둘레만 담는다 — 그 밖의 잔디는 지붕에 가려도 빛을 다 받아, 홈 뒤에 지도의 끝이 칼 같은 선으로 선다. 그라운드는 그 등의 그림자를 받지 않는다.
        // 둘째 등도 지붕 위 탑이면 뺀다: 지붕 앞 끝이 그라운드를 곧게 가르는데(316 · 409), 그림자가 없는 나머지 지붕 위 탑은 이미 가림 없이 비춘다 — 실제 등판은 21m 폭이라 그 선이 12~15m 로 풀린다. 벽 밑 그늘은 uShade 가 맡는다
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('receiveShadow ) ? getShadow( spotShadowMap', 'receiveShadow && uShadeOn[ i ] > 0.5 ) ? getShadow( spotShadowMap'))
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= texture2D(uShade, vMapUv).r * (1.0 - uBowl * texture2D(tBowl, vMapUv).r);');
    };
    owned.push(grain);
    roles.set(groundMat, 'field');
    Object.assign(dayU, { grain, side: rect.side });
    const ground = solid(new THREE.PlaneGeometry(rect.side, rect.side).rotateX(-Math.PI / 2), groundMat, false);
    ground.position.set(rect.x + rect.side / 2, 0, rect.z + rect.side / 2);
    // 마운드: 지름 5.48m · 높이 25cm. 투수판 둘레(0.9m 안)는 평평하고 가장자리로 완만히 내려가 바닥 밑 2cm 로 묻힌다(가장자리가 바닥과 겹쳐 깜빡이지 않게).
    // 같은 재질에 그라운드와 같은 uv 를 매겨 흙 그림이 그대로 얹힌다
    const rise = (cx, cz, R, flat, n) => {
      const m = new THREE.RingGeometry(0, R, 6 * n, n).rotateX(-Math.PI / 2).translate(cx, 0, cz), p = m.attributes.position, sm = THREE.MathUtils.smoothstep;
      for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i) - cx, p.getZ(i) - cz); p.setY(i, 0.254 * (1 - sm(r, flat, R - 0.06)) - 0.02 * sm(r, R - 0.3, R)); }
      return m;
    };
    // 잠실 불펜의 투수판 · 홈플레이트 자리 [x, z, 좌우]
    const penAt = (list) => (jamsil ? [-1, 1].flatMap((k) => list.map(([a, o]) => [k * (a + o) * Math.SQRT1_2, (o - a) * Math.SQRT1_2, k])) : []);
    const mound = mergeGeometries([rise(0, -18.44, 2.8, 0.9, 8), ...penAt(PEN.rubber).map(([x, z]) => rise(x, z, 1.5, 0.6, 4))]), mp = mound.attributes.position, muv = mound.attributes.uv;
    for (let i = 0; i < mp.count; i++) {
      const x = mp.getX(i), z = mp.getZ(i);
      muv.setXY(i, (x - rect.x) / rect.side, 1 - (z - rect.z) / rect.side);
    }
    mound.computeVertexNormals();
    // 25cm 는 60m 밖에서 화소로 안 보인다 — 음영으로 읽히게 비탈 법선만 1.8배 기울인다(탑 쪽 비탈은 밝게, 반대쪽은 어둡게. 모양은 그대로).
    // 3배는 비탈 전체가 위를 덜 보게 돼 마운드가 통째로 어두운 원반이 됐다
    const mn = mound.attributes.normal, v = new THREE.Vector3();
    for (let i = 0; i < mn.count; i++) { v.set(mn.getX(i) * 1.8, mn.getY(i), mn.getZ(i) * 1.8).normalize(); mn.setXYZ(i, v.x, v.y, v.z); }
    solid(mound, groundMat).frustumCulled = false; // 그림자에 드리우는 것 가운데 이것만 재질이 달라 깊이 셰이더가 따로 든다 — 첫 굽기에서 등 화각 밖이라 빠지면 구역에 처음 들어가는 프레임에서 지어져 멈춘다
    // 베이스·홈플레이트·투수판과 타석·포수석 분필 선: 색 지도(9cm 선이 한 화소)로는 좌석 시야에서 흐려 사라진다 — 조명 받는 흰 판으로 얹는다(그림 위 2cm)
    // 잠실은 탑 빛이 세어 실제 흰 칠(0.8)이면 베이스가 등불처럼 번진다 — 번짐 문턱 아래에서 가장 희게 두는 값(흙보다 두 배 밝다)
    const chalk = jamsil ? gray(0.26) : color('#e6eae4'), C = jamsil ? BK : M.conc, up = [0, 1, 0], Y = 0.02;
    for (const [x, z] of [[19.397, -19.397], [0, -38.795], [-19.397, -19.397]]) C.box(x, 0.04, z, 0.19, 0.04, 0.19, Math.PI / 4, chalk);
    C.flat([-0.215, Y, -0.215], [0.215, Y, -0.215], [0.215, Y, 0], [-0.215, Y, 0], up, chalk);
    C.flat([-0.215, Y, 0], [0.215, Y, 0], [0, Y, 0.215], [0, Y, 0.215], up, chalk);
    C.box(0, 0.27, -18.44, 0.305, 0.025, 0.076, 0, chalk);
    for (const [x, z, k] of penAt(PEN.rubber)) C.box(x, 0.27, z, 0.305, 0.025, 0.076, Math.atan2(-1, k), chalk);
    for (const [x, z, k] of penAt(PEN.plate)) C.box(x, 0.01, z, 0.215, 0.01, 0.215, Math.atan2(-1, k), chalk);
    // 밟혀 군데군데 끊기고 폭이 고르지 않은 분필 선: 20cm 토막마다 폭을 흔들고 몇은 비운다
    const chalkRnd = random(17), line = (x0, z0, x1, z1) => {
      const l = Math.hypot(x1 - x0, z1 - z0), n = Math.round(l / 0.2), ux = (x1 - x0) / l, uz = (z1 - z0) / l, half = Array.from({ length: n + 1 }, () => 0.022 + 0.03 * chalkRnd());
      for (let i = 0; i < n; i++) {
        const a = (i / n) * l, b = ((i + 1) / n) * l, p = half[i], q = half[i + 1];
        if (chalkRnd() > 0.1) C.flat([x0 + ux * a - uz * p, Y, z0 + uz * a + ux * p], [x0 + ux * b - uz * q, Y, z0 + uz * b + ux * q], [x0 + ux * b + uz * q, Y, z0 + uz * b - ux * q], [x0 + ux * a + uz * p, Y, z0 + uz * a - ux * p], up, chalk);
      }
    };
    const box = (x, z, w, d) => { line(x, z, x + w, z); line(x + w, z, x + w, z + d); line(x + w, z + d, x, z + d); line(x, z + d, x, z); };
    for (const sx of [-1, 1]) box(sx * 0.15 + (sx < 0 ? -1.22 : 0), -0.9, 1.22, 1.83); // 타석(그라운드 그림과 같은 자리)
    box(-0.55, 0.95, 1.1, 2.4); // 포수석
  }
  // 그라운드의 사람들(타자 · 포수 · 투수 · 야수 일곱 · 심판 넷 · 주루 코치 둘 · 대기 타자 · 더그아웃 난간에 기댄 선수): 좌석에 처음 들어갈 때 받아 메시 하나로 놓는다. 못 받으면 빈 그라운드 그대로.
  // 투명 재질이라 비행과 같은 걸음으로 나타나고 사라진다(좌석 시야에만 있다). 그라운드처럼 그림자 등에서 빼고, 접지는 모양에 든 얼룩이 맡는다. 색은 흰 옷이 번지지 않게 구장의 빛에 맞춰 낮춘다
  // 앞면만 그린다 — 양면이면 three 가 투명 재질을 프레임마다 두 번 그리고, 한 번으로 묶으면(forceSinglePass) 반쯤 비칠 때 몸 안쪽이 얼룩져 보인다
  const team = new THREE.Mesh(kitPlayers(null), new THREE.MeshLambertMaterial({ color: gray(jamsil ? PLAYER_TONE : g.dome ? 0.6 : 0.75), vertexColors: true, transparent: true }));
  team.name = 'players';
  team.renderOrder = -1; // 앞에 오는 그물 · 연무보다 먼저
  // 난반사만 — 옷에는 반사가 없고, 반사 식이 없는 셰이더라 첫 화면과 한 장이 싸다. 탑 빛이 닿지 않는 면은 환한 잔디 · 흙이 되쏘는 빛을 받는다(없으면 흰 바지 안쪽이 새까맣다)
  // capped 는 잠실만 — 처마 · 주광 · 번짐 묶기가 다른 구장에서는 모두 0 이고, 사람은 탑에서 57m 밖이라 60m 안을 누르는 몫도 5% 뿐이다. 빼면 처음 짓는 셰이더가 짧다
  team.material.customProgramCacheKey = () => `team${jamsil}`;
  team.material.onBeforeCompile = (sh) => {
    if (jamsil) capped(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 open;\nvarying vec3 vCloth;\nvarying vec4 vOpen;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = position;\nvOpen = vec4((viewMatrix * vec4(open.xyz, 0.0)).xyz, open.w);');
    // 천의 주름: 색기가 없는 옷(흰 · 회색 · 검정)에만 비스듬한 골의 명암. 군데군데 끊어 줄무늬 옷으로 읽히지 않게 한다. 한 골이 두 화소보다 작아지면 사라져 먼 야수가 자글거리지 않는다
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin).replaceAll(/RE_Direct\( directLight/g, 'directLight.color *= clamp(vOpen.w + dot(vOpen.xyz, directLight.direction), 0.0, 1.0);\nRE_Direct( directLight') // 팔 밑 · 다리 사이: 그림자 지도 없이 제 몸에 가린 탑의 빛을 뺀다
      .replace('#include <common>', '#include <common>\nvarying vec3 vCloth;\nvarying vec4 vOpen;')
      .replace('#include <opaque_fragment>', 'outgoingLight *= min(1.0, 1.0 / max(1e-4, max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b))));\n#include <opaque_fragment>') // 탑 가까이 선 흰 옷이 번짐 문턱(1.3)을 넘어 전구처럼 빛나지 않게
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(0.4, 0.38, 0.22) * (0.5 - 0.5 * dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));')
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.a = clamp(diffuseColor.a, 0.0, 1.0);
if (vColor.a < 0.99) { gl_FragColor = vec4(0.0, 0.0, 0.0, diffuseColor.a); return; }
float ply = vCloth.y * 34.0 + 9.0 * (vCloth.x + vCloth.z) + 2.4 * sin(vCloth.x * 13.0 - vCloth.y * 5.0) + 2.0 * sin(vCloth.z * 15.0 + vCloth.y * 7.0), dye = max(vColor.r, max(vColor.g, vColor.b));
diffuseColor.rgb *= 1.0 - 0.4 * pow(0.5 + 0.5 * sin(ply), 2.0) * smoothstep(-0.2, 0.9, sin(vCloth.x * 23.0 + vCloth.y * 8.0) * sin(vCloth.z * 21.0 - vCloth.y * 11.0) + 0.3 * sin(vCloth.y * 6.0)) * step(dye - min(vColor.r, min(vColor.g, vColor.b)), 0.12 * dye) * (1.0 - smoothstep(1.2, 3.0, fwidth(ply)));`); // 다중표본은 삼각형 밖에서도 값을 읽는다 — 얼룩 테의 불투명도가 0 아래로 가면 뒤가 두 배로 밝아져 점이 튄다. 발밑 그늘은 검정이라 빛을 셈하지 않는다(여러 겹이 겹친다)
  };
  team.userData.noAO = true;
  group.add(team);
  // 난간에 기댄 사람(아직 잠실만): 난간 가운데(앞선에서 1.8m)에 팔꿈치가 오게 선다. [앞벽을 따라 몫, 도는 각을 흔든 값]
  const rail = () => (jamsil ? g.dugouts : []).flatMap((d) => (d.home ? [[0.2, 0.2], [0.33, -0.15], [0.72, 0.1]] : [[0.3, -0.1], [0.62, 0.25], [0.75, -0.2]]).map(([f, turn]) => { const q = g.pointAt('infield', d.t[0] + (d.t[1] - d.t[0]) * f, -1.3); return [q.x, q.z, Math.atan2(-q.nx, -q.nz) + turn, d.home ? 'home' : 'away']; }));
  const callTeam = async () => {
    if (teamAt.state && teamAt.title === signage.title) return;
    if (!teamAt.state) teamAt.state = 'loading';
    const title = (teamAt.title = signage.title), [home, away = home] = (title || '').split(/\s+vs\s+/i).map((n) => { const c = clubOf(n).toArray(), k = Math.min(1, (0.18 + c[1]) / Math.max(...c)); return c.map((v) => v * k); }); // 센 탑 빛에서 빨간 모자가 등불처럼 튀지 않게 눌러 둔다(초록 몫이 있는 주황 · 파랑은 덜)
    const men = (lights) => loadPlayers(lineup(g.curves, rail(), g.dugouts.find((d) => d.home)?.base === '3B' ? -1 : 1), lights, (x, z) => 0.254 * (1 - THREE.MathUtils.smoothstep(Math.hypot(x, z + 18.44), 0.9, 2.74)), { home, away });
    const got = await men(posts);
    if (title !== teamAt.title) return got?.dispose(); // 받는 사이 경기를 바꿨다
    teamAt.state = got ? 'ready' : ''; // 못 받았으면 다음 좌석에서 다시
    if (!got) return;
    (teamAt.night ?? team.geometry).dispose(); // 낮에는 team.geometry 가 teamAt.day 다
    teamAt.day?.dispose();
    Object.assign(teamAt, { night: got, day: null, men });
    team.geometry = got;
    if (dayOn) dayTeam();
  };
  // 낮의 선수는 발밑 그림자가 해 쪽으로 하나다
  const dayTeam = async () => {
    const { night, men } = teamAt;
    if (!night) return;
    const made = teamAt.day ?? await men([dayKit.sun]);
    if (night !== teamAt.night) return made?.dispose();
    if (teamAt.day && teamAt.day !== made) made?.dispose(); else teamAt.day = made; // 낮 · 밤을 잇달아 바꾸면 겹쳐 짓는다 — 먼저 온 것을 쓴다
    if (dayOn && teamAt.day) { team.geometry = teamAt.day; teamAt.k = Math.min(teamAt.k, 0.99); } // k: 멈춘 화면을 한 번 더 그리게
  };
  if (!(await step(0.3))) return bail();

  // ---- 스탠드 ----
  const [rc, rx] = canvas2d(2048, 64);
  const ribbonTex = texture(rc, true);
  ribbonTex.anisotropy = 16; // 비스듬히 보는 가까운 띠의 글자가 얼룩으로 뭉개지지 않게
  ribbonTex.repeat.x *= 2; // 캔버스 폭은 2048 까지 — 같은 글자 크기로 절반 길이를 그려 두 번 되풀이한다
  drawRibbon(rx, 2048, 64, signage);
  const lowest = g.tiers.filter((t) => t.curve === 'infield').sort((a, b) => a.bands[0].d[0] - b.bands[0].d[0])[0];
  // 외벽 한 구간(바깥 자리 out, 높이 top): 땅에서 꼭대기까지 막힌 중성 회색 콘크리트(M.face — 광장 가로등 빛을 꼭짓점마다 받아 아래쪽이 밝고 위로 가라앉는다) + 2m 마다 세로 리브(8m 마다 굵은 기둥)
  // + 층마다 내민 슬래브 턱과 그 위로 건물을 끊김 없이 두르는 가는 빛줄 + 턱 사이 칸마다 어두운 유리(skybox 면 맨 위 칸은 불 켜진 스카이박스 창)
  // + 24m 마다 오목한 출입문(문설주 · 처마 · 따뜻한 안쪽 빛 — 문 자리는 doors 에 모아 광장 바닥에 새는 빛을 그린다)과 그 양옆 매점 창 + 꼭대기 난간(rail)
  const wallLit = []; // 외벽 유리가 앞 바닥에 흘리는 빛의 자리 [x, z, 따뜻한 로비인지]
  const doors = [], STRIP = KIND.strip[1].clone().multiplyScalar(2.2), GLASS = [[0.008, 0.012, 0.022], [0.012, 0.018, 0.03], [0.006, 0.009, 0.016], [0.01, 0.015, 0.026], [0.03, 0.027, 0.022]].map((c) => new THREE.Color(...c));
  const WARM = [[0.26, 0.16, 0.07], [0.17, 0.1, 0.045], [0.32, 0.2, 0.09], [0.02, 0.018, 0.016], [0.22, 0.14, 0.065]].map((c) => new THREE.Color(...c)); // 안의 따뜻한 불빛(칸마다 조금씩, 꺼진 칸도 섞인다)
  const GATE = new THREE.Color(1.3, 0.84, 0.46), WALL_LINE = new THREE.Color(0.95, 0.82, 0.62), LOBBY = [new THREE.Color(0.3, 0.22, 0.13), new THREE.Color(0.2, 0.15, 0.09)];
  // 구장마다 얼굴: 문 연 해로 세 갈래 — 1990 전 콘크리트에 낮은 창띠, 2000년대 따뜻한 돌색에 칸마다 끊긴 창, 2010년 뒤 밝은 금속 판에 층을 거의 다 덮는 유리 벽(층도 하나 더).
  // 꼭대기에는 홈 구단 색으로 칠한 처마 띠. 벽 색은 KIND 색에 곱한다
  const era = model.data.opened < 1990 ? 0 : model.data.opened < 2010 ? 1 : 2;
  const tint = [gray(1), new THREE.Color(1.12, 0.97, 0.82), new THREE.Color(1.32, 1.36, 1.44)][era], FACE = KIND.facade[1].clone().multiply(tint), LEDGE = KIND.ledge[1].clone().multiply(tint), RIB = KIND.column[1].clone().multiply(tint);
  if (jamsil) for (const c of [FACE, LEDGE, RIB]) c.copy(JAM.white); // 흰 콘크리트. 밤 화면에서 그라운드보다 어둡게 보이는 값이다
  const CROWN = clubOf(model.data.clubs?.[0]), hsl = CROWN.getHSL({}, THREE.SRGBColorSpace);
  CROWN.setHSL(hsl.h, hsl.s, Math.max(hsl.l, 0.25), THREE.SRGBColorSpace); // sRGB 명도 하한 — 띠가 안 보이는 KT 검정(0.15) · 롯데 남색(0.2)만 받치고 나머지 홈 구단 색(0.27 이상)은 그대로
  if (jamsil) CROWN.copy(FACE); // 잠실 벽에는 구단 색 띠가 없다
  const facade = (curve, t0, t1, out, top, skybox, rail) => {
    if (t1 - t0 < 1e-4) return;
    const ts = tSamples(g, curve, t0, t1, out, 2), bay = (k) => Math.floor(k / 4), w = out - 0.45;
    const n = (top > 13 ? 3 : 2) + (era === 2 ? 1 : 0), yAt = (i) => 1.2 + ((top - 1.2) * i) / (n + 1), GH = 3.4, lip = 0.6; // 턱은 리브보다 앞이라 빛줄이 리브에 끊기지 않는다
    // 주 출입구: 홈 뒤(내야 곡선 t 0.5 자리에서 벽을 따라 ±16m — t 는 바깥으로 갈수록 홈 뒤에서 성기다) — 땅에서 꼭대기 밑까지 불 켜진 유리 로비, 6m 높이의 큰 처마
    const hc = g.pointAt(curve, 0.5, out), mainK = ts.map((t) => curve === 'infield' && !g.dome && Math.hypot(g.pointAt(curve, t, out).x - hc.x, g.pointAt(curve, t, out).z - hc.z) < 16);
    const main = (k) => !!(mainK[k] && mainK[k + 1]);
    // 돔 구장은 외벽이 돔 1층 유리 안에 들어 있어 밖으로 내미는 문이 없다
    const gate = (k) => !g.dome && !main(k) && bay(k) % 3 === 1 && (k % 4 === 1 || k % 4 === 2), shop = (k) => !g.dome && !main(k) && bay(k) % 3 === 1 && (k % 4 === 0 || k % 4 === 3);
    // 벽 줄: 땅 · 처마 높이 · 층 턱마다, 4m 넘는 줄은 더 나눈다(빛을 꼭짓점마다 구우니 높이로 고르게 나뉘어야 한다)
    const Y = [0];
    for (const y of [Math.min(GH + 0.2, top), ...Array.from({ length: n }, (_, i) => yAt(i + 1)), top]) {
      const a = Y[Y.length - 1], m = Math.ceil((y - a) / 4);
      if (y > a + 0.5) for (let j = 1; j <= m; j++) Y.push(a + ((y - a) * j) / m);
    }
    const notMain = (c) => (k) => (main(k) ? null : c);
    const segs = Y.slice(1).map((y, j) => ({ a: [w, y], b: [w, Y[j]], kind: 'facade', col: FACE }));
    // 낮은 벽(외야)은 첫 턱 밑면이 출입문 · 매점 창 높이(GH)에 걸린다 — 그 칸에서는 턱과 빛줄을 끊는다
    const door = (k) => gate(k) || shop(k);
    const ledge = (y) => [[[w, y - 0.2], [w + lip, y - 0.2]], [[w + lip, y - 0.2], [w + lip, y - 0.75]], [[w + lip, y - 0.75], [w, y - 0.75]]].map(([a, b]) => ({ a, b, kind: 'ledge', col: LEDGE }));
    for (let i = 1; i <= n; i++) {
      const y = yAt(i), cut = y - 0.75 < GH + 0.3;
      segs.push(...ledge(y).map((f) => ({ ...f, on: (k) => (cut && door(k) ? null : LEDGE) })));
      // 창: 옛 구장은 턱 밑 1.3m 띠, 2000년대는 8m 칸의 가운데 두 칸만, 2010년 뒤는 턱 사이를 거의 다(스카이박스는 턱 밑 2.2m 띠)
      const g1 = y - 0.85, g0 = skybox && i === n ? Math.max(g1 - 2.2, yAt(i - 1) + 0.6) : era === 0 ? Math.max(g1 - 1.3, yAt(i - 1) + 0.6) : i === 1 ? GH + 0.6 : yAt(i - 1) + (era === 2 ? 0.1 : 0.6);
      const pane = (k) => era !== 1 || (skybox && i === n) || k % 4 === 1 || k % 4 === 2;
      if (!jamsil && g1 - g0 > 1.2) segs.push({ a: [w + 0.03, g1], b: [w + 0.03, g0], kind: 'strip', on: (k) => (main(k) || !pane(k) ? null : skybox && i === n ? WARM[(k * 3 + bay(k)) % WARM.length] : GLASS[(bay(k) * 7 + i * 3) % GLASS.length]) });
    }
    // 턱 앞을 끊김 없이 두르는 가는 빛줄 — 층마다 하나. 잠실은 턱 사이를 채운 어두운 유리 한 장(세로 칸은 2m 리브가 나눈다)과 맨 위 복도 바닥 끝의 빛줄이 더 있다(맨 위 유리는 처마 띠 밑에서 멈춘다)
    for (let i = 1; i <= (jamsil ? n + 1 : n); i++) {
      const y = i > n ? top + 0.5 : yAt(i), free = (k) => !main(k) && !(door(k) && (jamsil ? i === 1 : y - 0.75 < GH + 0.3));
      if (jamsil) segs.push({ a: [w + 0.03, i > n ? top - 1.15 : y - 0.8], b: [w + 0.03, yAt(i - 1) + 0.05], kind: 'strip', on: (k) => (free(k) ? GLASS[0] : null) });
      if (i > n) segs.push(...ledge(y));
      segs.push({ a: [w + lip + 0.02, y - 0.4], b: [w + lip + 0.02, y - 0.58], kind: 'strip', on: (k) => (free(k) ? WALL_LINE : null) });
    }
    segs.push({ a: [w + 0.03, GH], b: [w + 0.03, 0], kind: 'strip', on: (k) => (gate(k) ? GATE : null) }, { a: [w + 0.03, 2.7], b: [w + 0.03, 1.0], kind: 'strip', on: (k) => (shop(k) ? WARM[(k + bay(k)) % 3] : null) });
    if (rail) segs.push(...rect(w - 0.1, top + 1.05, 0.06, 0.06, 'rail'));
    segs.push({ a: [w + 0.04, top - 0.25], b: [w + 0.04, top - 1.15], kind: 'facade', on: notMain(CROWN) }); // 구단 색으로 칠한 처마 띠(빛나지 않는다 — 광장 빛을 받는 외벽 면)
    // 주 출입구: 유리 로비(층 턱 뒤 — 층마다 슬래브가 비친다) · 큰 처마(윗면 · 앞 · 밑면)
    const onMain = (c) => (k) => (main(k) ? c : null);
    segs.push(
      { a: [w + 0.02, top - 1.4], b: [w + 0.02, 0.2], kind: 'strip', on: (k) => (main(k) ? LOBBY[k % 2] : null) }, // 층 턱이 앞을 가로지른다
      { a: [w, 6.6], b: [w + 3.2, 6.6], kind: 'ledge', on: onMain(LEDGE) }, { a: [w + 3.2, 6.6], b: [w + 3.2, 6.1], kind: 'ledge', on: onMain(LEDGE) }, { a: [w + 3.2, 6.1], b: [w, 6.1], kind: 'ledge', on: onMain(LEDGE) },
    );
    sweep(M, g, curve, ts, segs);
    const crest = top;
    if (!g.dome) for (let k = 1; k < ts.length; k += 2) { const q = g.pointAt(curve, ts[k], out + 4); wallLit.push([q.x, q.z, main(k)]); }
    for (let k = 0; k < ts.length; k++) {
      const q = g.pointAt(curve, ts[k], out - 0.2), post = k % 4 === 0, yaw = Math.atan2(q.nx, q.nz), Up = (y) => y + g.lift(curve, ts[k], out, y), top = Up(crest), rows = Y.slice(1).map((y, j) => [Up(Y[j]), Up(y), y]);
      for (const [a, b, y] of rows) if (!(gate(k) && gate(k - 1) && y <= GH + 0.2)) M.face.box(q.x, (a + b) / 2, q.z, post ? 0.26 : 0.08, (b - a) / 2, post ? 0.38 : 0.3, yaw, RIB); // 문 가운데에는 리브가 없다
      if (rail && k % 2 === 0) M.steel.beam([q.x - q.nx * 0.35, top, q.z - q.nz * 0.35], [q.x - q.nx * 0.35, top + 1.05, q.z - q.nz * 0.35], 0.05, KIND.rail[1]);
      if (k % 4 !== 2 || k + 1 >= ts.length) continue;
      // 8m 칸 가운데(ts[k])가 문이면 처마
      const c = (d) => g.pointAt(curve, ts[k], d);
      if (gate(k)) {
        const e = c(out + 0.9);
        M.face.box(e.x, Up(GH) + 0.2, e.z, 2.3, 0.2, 1.3, yaw, LEDGE);
        doors.push([q.x, q.z, q.nx, q.nz]);
      }
    }
  };
  // 틀 있는 광고판: 곡선 t 자리의 벽면(d) 앞 8cm 에 폭 w · 아래 높이 y 로 붙인다. 그림은 광고 8종 가운데 k 번(가로세로 4:1)
  const signBoard = (curve, t, d, y, w, k) => {
    const q = g.pointAt(curve, t, d), h = w / 4, P = (s, yy, o) => [q.x - q.nx * o - q.nz * s, yy, q.z - q.nz * o + q.nx * s], u = (k % 2) / 2, v = 1 - (Math.floor(k / 2) + 1) / 4;
    M.steel.box(q.x - q.nx * 0.04, y + h / 2, q.z - q.nz * 0.04, w / 2 + 0.09, h / 2 + 0.09, 0.07, Math.atan2(q.nx, q.nz), KIND.roofUnder[1]);
    // 판 위로 내민 등 셋: 벽에서 나온 팔 끝의 갓(그림의 밝은 얼룩과 같은 자리)
    for (const f of [-0.335, 0, 0.335]) { M.steel.beam(P(w * f, y + h + 0.02, 0), P(w * f, y + h + 0.24, 0.5), 0.035, KIND.rail[1]); M.steel.beam(P(w * f - 0.2, y + h + 0.24, 0.52), P(w * f + 0.2, y + h + 0.24, 0.52), 0.1, KIND.rail[1]); }
    M.sign.flat(P(-w / 2, y, 0.13), P(w / 2, y, 0.13), P(w / 2, y + h, 0.13), P(-w / 2, y + h, 0.13), [-q.nx, 0, -q.nz], gray(1), [[u, v], [u + 0.5, v], [u + 0.5, v + 0.25], [u, v + 0.25]]);
  };
  // 잠실 내야 외벽(항공 · 바깥 사진): 흰 콘크리트 띠 둘과 그 사이 뚫린 틈을 8m 마다 갈비가 바깥에서 물고, 띠 밑에서 비스듬히 들어가 복도의 기둥으로 선다. 복도 아래는 보통 외벽(facade).
  // top: 지붕 윗면 높이 · d0, back: 지붕 앞 끝과 뒷벽 자리. 갈비와 같은 줄로 지붕 위 이음도 놓는다. '야구장' 글자판은 홈 뒤 세 칸
  let signGeo = null;
  const jamWall = (curve, t0, t1, out, top, d0, back) => {
    const { white, upper, gap, lower, slope, deep, deck } = JAM, w = out - 0.45, ts = tSamples(g, curve, t0, t1, out, 2), wall = (a, b, col = white) => ({ a, b, kind: 'facade', col });
    facade(curve, t0, t1, out, deck, false, false);
    sweep(M, g, curve, ts, [
      wall([w, top], [w, top - upper]), wall([w, top - upper], [w - 0.35, top - upper]), wall([w - 0.35, top - gap], [w, top - gap]), wall([w, top - gap], [w, top - lower]), wall([w - 0.35, top - lower], [w - 0.35, top - gap]),
      wall([w - 0.2, deck], [w - 0.2, deck + 1.1]), wall([w - 0.2, deck + 1.1], [w, deck + 1.1]), wall([w, deck + 1.1], [w, deck]), // 복도 난간벽
      { a: [back, top + 0.01], b: [w, top + 0.01], kind: 'roofSkin', v: [0.501, 0.5012] }, // 골판 지붕
      // 복도 바닥: 난간벽 쪽이 옅게 밝고 안쪽으로 갈수록 그늘에 잠긴다
      ...Array.from({ length: 10 }, (_, i) => { const d = (k) => out - 0.5 - deep + ((deep - 0.15) * k) / 10; return { a: [d(i), deck + 0.03], b: [d(i + 1), deck + 0.03], kind: 'strip', col: new THREE.Color(0.055, 0.043, 0.031).multiplyScalar(0.08 + 0.92 * ((i + 0.5) / 10) ** 1.8) }; }),
      { a: [out - 0.5 - deep + 0.04, deck + 2.8], b: [out - 0.5 - deep + 0.04, deck + 0.4], kind: 'strip', on: (k) => (k % 4 ? WARM[4] : null) }, // 복도 안쪽의 불 켜진 띠: 한 색으로 이어지고 8m 마다 기둥 자리만 비운다
    ]);
    const RIDGE = new THREE.Color(0.05, 0.062, 0.075); // 지붕보다 한 단 밝을 뿐이다. 빛을 받지 않는다 — 조명탑 바로 앞의 이음 하나가 하얗게 뜬다
    for (let k = 0; k < ts.length; k += 4) {
      const q = g.pointAt(curve, ts[k], 0), Q = (d, y, side) => [q.x + q.nx * d + q.nz * side, y, q.z + q.nz * d - q.nx * side], W = (P) => P.map(([d, y]) => [w + d, top + y]);
      M.face.prism(Q, W([[-0.4, 0.5], [0.3, 0.5], [1.1, -lower - 0.05], [-4.2, -8.6], [-4.2, -7.3], [-0.4, -lower]]), -0.3, 0.3, white);
      for (const e of [-0.95, 0.3]) M.face.prism(Q, W([[-0.2, 0.02], [0.22, 0.02], [0.22, -2.15], [-0.2, -2.15]]), e, e + 0.65, white);
      M.face.prism(Q, [[w - 5.05, deck], [w - 5.05, top - 7.6], [w - 4.15, top - 7.6], [w - 4.15, deck]], -0.35, 0.35, white);
      M.glow.prism(Q, [[d0 + 1.6, top - 0.02], [d0 + 1.6, top + 0.3], [w - 0.4, top + 0.3], [w - 0.4, top - 0.02]], -0.18, 0.18, RIDGE); // 처마에서 1.6m 물린다 — 구역 보기에서 올려다보면 앞 마구리가 처마 위에 뜬 파란 상자로 보인다
    }
    // 복도 양 끝을 막는 벽
    for (const t of [t0, t1]) { const q = g.pointAt(curve, t, 0); M.face.prism((d, y, side) => [q.x + q.nx * d + q.nz * side, y, q.z + q.nz * d - q.nx * side], [[w - 0.1, deck], [w - 0.1, top - lower], [w - deep, top - lower - (deep - 0.1) * slope], [w - deep, deck]], -0.15, 0.15, white); }
    // 글자판: 홈 뒤 가운데 세 칸. 흰 판은 외벽과 같은 빛을 받고 글자는 그 위에 얹는다(밖에서 읽는 방향 — readSign 은 안에서 볼 때의 방향)
    const mid = ts.reduce((m, t, k) => (Math.abs(t - 0.5) < Math.abs(ts[m] - 0.5) ? k : m), 0), k0 = Math.round((mid - 6) / 4) * 4, S = ts.slice(k0, k0 + 13), y1 = top - 8.4, y0 = y1 - 4.2, f = w + 0.45;
    sweep(M, g, curve, S, [wall([w - 0.05, y1], [f, y1]), wall([f, y1], [f, y0]), wall([f, y0], [w - 0.05, y0]), wall([w - 0.05, y0], [w - 0.05, y1])]);
    const sign = mesher(), away = -readSign(g, curve, 0.5), P = (k, y) => F(curve, S[k], f + 0.02, y), U = (k) => (away > 0 ? k / 12 : 1 - k / 12);
    for (let k = 0; k < 12; k++) { const q = g.pointAt(curve, S[k], 0); sign.flat(P(k, y0), P(k + 1, y0), P(k + 1, y1), P(k, y1), [q.nx, 0, q.nz], gray(1), [[U(k), 0], [U(k + 1), 0], [U(k + 1), 1], [U(k), 1]]); }
    signGeo = sign.geometry();
  };
  const fixtures = []; // 뒤쪽 지붕 기구 {pos, aim} — 가장 가까운 하나가 실제 스포트(wallSpot)가 된다
  const drops = []; // 지붕 기구 전부 [자리, 비추는 방향] — 그 밑 좌석에 떨어지는 빛(aLit.y)을 셈한다
  const girders = []; // 지붕 상자보 모형 — 지붕 밑 뼈대(truss)와 함께 숨기고 보인다
  for (const tier of [...g.tiers, ...fills.map((f) => f.tier)]) {
    const front = tier.bands[0].d[0], cn = tier.canopy, back = tier.back, outer = tier.fill ? tier.rim : isOuter(tier);
    const inner = g.tiers.filter((o) => o !== tier && o.curve === tier.curve && o.back.d < front);
    const innerBack = Math.max(...inner.map((o) => o.back.d));
    // 내민 앞벽은 앞 층 뒷벽 안쪽 면까지만(앞 층 좌석을 덮지 않는다)
    const ledge = jamsil ? 0 : THREE.MathUtils.clamp(front - 0.3 - innerBack, 0.6, 1.6);
    const segs = tierProfile(tier, inner.length ? Math.max(...inner.map((o) => o.back.y + WALL)) : null, innerBack, jamsil ? tier !== lowest && tier.curve === 'infield' && 'wall' : tier.curve === 'infield', tier === lowest, ledge, outer, low && cn ? cn.d[0] : Infinity, jamsil && cn && { y: cn.y + ROOF_LIFT + 0.3 - JAM.lower, slope: JAM.slope, deep: JAM.deep, deck: JAM.deck });
    const fw = front - 0.3, top0 = tier.bands[0].y[0] + 0.75, roofY = cn ? cn.y + ROOF_LIFT : 0;
    // 잠실 앞벽의 광고: 벽을 왼쪽 폴부터 1.04m 토막으로 펴고 다섯 토막에 한 판씩. 되풀이 그림에 넣지 않는 까닭: 더그아웃 옆벽과 불펜 끝 벽에 글자가 끊긴다(전에는 VIOLINK · STRIKO)
    if (jamsil && tier === lowest) {
      const ts = tSamples(g, 'infield', tier.spans[0][0], tier.spans[0][1], fw, 1.04), P = (i, y) => { const q = g.pointAt('infield', ts[i], fw - 0.04); return [q.x, y, q.z]; };
      for (const [s, k] of WALL_ADS) for (let j = 0; j < 5; j++) {
        const q = g.pointAt('infield', (ts[s + j] + ts[s + j + 1]) / 2, fw), u = (n) => (k % 2) / 2 + (5 - n) / 10, v = 1 - (Math.floor(k / 2) + 1) / 4; // 그라운드에서 보면 t 가 작은 쪽이 오른쪽
        M.ad.flat(P(s + j, 0.3), P(s + j + 1, 0.3), P(s + j + 1, 1.85), P(s + j, 1.85), [-q.nx, 0, -q.nz], gray(1), [[u(j), v], [u(j + 1), v], [u(j + 1), v + 0.25], [u(j), v + 0.25]]);
      }
    }
    for (const [t0, t1] of tier.spans) {
      const ts = tSamples(g, tier.curve, t0, t1, back.d, 2);
      if (real && tier !== lowest && tier.curve === 'infield') { // 콘코스 바닥: 4m 마다 신축 줄눈, 앞쪽 배수 도랑의 쇠 덮개, 기둥 줄마다 분리수거함
        const y = lowest.back.y + WALL, a = innerBack + 0.55, P = (i, d, k = 0) => { const q = g.pointAt(tier.curve, ts[i], d); return [q.x + q.nz * k, y + 0.01, q.z - q.nx * k]; };
        for (let i = 0; i + 1 < ts.length; i++) {
          M.conc.flat(P(i, a + 0.5), P(i + 1, a + 0.5), P(i + 1, a + 0.8), P(i, a + 0.8), up, KIND.dugout[1]);
          if (i % 2 === 0) M.conc.flat(P(i, a, -0.04), P(i, a, 0.04), P(i, fw + 2, 0.04), P(i, fw + 2, -0.04), up, KIND.dugout[1]);
          // 아래층 끝 줄 뒤의 쇠 난간(2m 마다 기둥)과 바닥의 점자블록 줄
          for (const h of [0.55, 1]) M.truss.beam(P(i, a - 0.1).map((v, n) => v + (n === 1 ? h : 0)), P(i + 1, a - 0.1).map((v, n) => v + (n === 1 ? h : 0)), 0.045, KIND.rail[1]);
          M.truss.beam(P(i, a - 0.1), P(i, a - 0.1).map((v, n) => v + (n === 1 ? 1 : 0)), 0.045, KIND.rail[1]);
          M.face.flat(P(i, a + 1.5), P(i + 1, a + 1.5), P(i + 1, a + 1.8), P(i, a + 1.8), up, color('#8a6a1c').multiplyScalar(0.2));
          if (i % 12 === 5) for (const [k, c] of [[-0.45, '#2c5a86'], [0.05, '#3f6b45'], [0.55, '#7a7d80']]) { const q = g.pointAt(tier.curve, ts[i], fw - 0.45); M.face.box(q.x + q.nz * k, y + 0.42, q.z - q.nx * k, 0.21, 0.42, 0.2, Math.atan2(q.nx, q.nz), color(c).multiplyScalar(0.4)); }
        }
      }
      sweep(M, g, tier.curve, ts, segs);
      // 외야가 끝나는 옆면은 바닥처럼 어둡다(밝으면 칼로 자른 회색 단면이나 전광판 틈의 고리로 뜬다). 잠실 폴 쪽 끝은 계단이 잇는다
      for (const [t, k] of [[t0, -1], [t1, 1]]) endCap(M, g, tier.curve, t, k, segs, tier.curve === 'outfield' && (!jamsil || (t > 0.1 && t < 0.9)) ? KIND.deck[1] : undefined);
      // 층 앞 난간: 난간 벽 위에 바로 얹힌 강철 손잡이(더 높이면 앞줄 눈높이에서 그라운드를 가린다). 1층은 실물 난간 모형 가운데 낮은 것 — 0.50m 짜리는 1열에서 전광판을 가린다
      if (!(kit && tier === lowest)) sweep(M, g, tier.curve, ts, rect(fw + 0.15, top0 + 0.04, 0.07, 0.07, tier === lowest ? 'rimtop' : 'rail')); // 난간 모형이 없는 휴대폰의 1층은 어두운 손잡이로 — 강철로 두면 좌석 시야를 흰 줄이 가로지른다
      // 가로 통로 뒤(윗 밴드 첫 줄 앞)의 유리 난간: 통로 바닥에서 첫 줄 디딤판 위 0.95m 까지 + 강철 손잡이, 세로 통로 자리는 비운다.
      // 잠실 2018 사진(Commons 'Doosan Bears vs LG Twins (1)')의 블록 번호판 붙은 유리 난간. 다른 구장의 유무·높이는 미확인 — 같은 꼴을 쓴다
      tier.bands.forEach((band, b) => {
        if (!b) return;
        const pb = tier.bands[b - 1], yw = pb.y[0] + (pb.rowTo - pb.rowFrom + 1) * tier.rise, yt = band.y[0] + 0.95, gd = band.d[0] - 0.03;
        const gs = tSamples(g, tier.curve, t0, t1, gd, 1); // 1m 간격 — 통로 폭(1.3m)의 반을 표본 간격의 0.65 배로 잡는다
        const open = (k) => { const w = 0.65 * (gs[k + 1] - gs[k]); return band.aisles.some((a) => a > gs[k] - w && a < gs[k + 1] + w); };
        if (!low) sweep(M, g, tier.curve, gs, [{ a: [gd, yw], b: [gd, yt], kind: 'glass', on: (k) => (open(k) ? null : KIND.glass[1]) }]);
        sweep(M, g, tier.curve, gs, rect(gd, yt + 0.025, 0.05, 0.05, 'glassCap').map((r) => ({ ...r, on: (k) => (open(k) ? null : KIND.glassCap[1]) })));
      });
      // 뒷벽 윗면(테)
      if (outer) {
        const open = (c) => (k) => (cn && ts[k] >= cn.t[0] && ts[k] < cn.t[1] ? null : c(k)), o = segs.out, y = segs.top;
        // 안쪽 그늘에서 시작하는 바닥(3m 마다 이음매) + 허리 높이의 어두운 바깥 난간벽 + 난간벽 안쪽에 24m 마다 붙은 등
        sweep(M, g, tier.curve, ts, [
          { a: [o - RIM + 0.15, y + 0.03], b: [o - 0.35, y + 0.03], kind: 'deck', step: 2 / 3, on: open(() => KIND.deck[1]) }, // step: ts 한 칸(2m)에 이음매 2/3 — 등(k % 12)과 바닥의 빛이 같은 자리에 온다
          ...rect(o - 0.17, y + 0.5, 0.36, 1, 'strip').map((f) => ({ ...f, on: open(() => CURB) })),
          { a: [o - 0.6, y + 0.8], b: [o - 0.36, y + 0.8], kind: 'strip', on: open((k) => (k % 12 === 6 ? WALK_LAMP : null)) },
        ]);
      }
      // 잠실 위층 앞벽: 띠 전광판 대신 틀 있는 광고판을 26m 안팎마다 한 장
      if (inner.length && jamsil) tSamples(g, tier.curve, t0, t1, fw, 26).slice(0, -1).forEach((t, k, a) => signBoard(tier.curve, (t + (a[k + 1] ?? t1)) / 2, fw, tier.bands[0].y[0] - 1.12, 6.4, [0, 6, 3, 7, 1, 4][k % 6]));
      // 잠실 2층 앞벽 밑으로 들어간 복도: 4m 마다 천장 등과 뒷벽의 빛 웅덩이(진짜 광원은 아니다)
      if (inner.length && jamsil && !low) {
        const y0 = Math.max(...inner.map((o) => o.back.y + WALL)), y1 = tier.bands[0].y[0] - 1.3, ls = tSamples(g, tier.curve, t0, t1, fw, 4);
        for (let k = 0; k + 1 < ls.length; k++) {
          const tm = (ls[k] + ls[k + 1]) / 2, w = (ls[k + 1] - ls[k]) / 2, q = g.pointAt(tier.curve, tm, 0), A = (t, d, y) => F(tier.curve, t, d, y), h = Math.abs((Math.sin(k * 12.9898) * 43758.5453) % 1);
          M.glow.flat(A(tm - w * 0.16, fw + 0.8, y1 - 0.02), A(tm + w * 0.16, fw + 0.8, y1 - 0.02), A(tm + w * 0.16, fw + 1.1, y1 - 0.02), A(tm - w * 0.16, fw + 1.1, y1 - 0.02), [0, -1, 0], lamp);
          M.pool.flat(A(tm - 1.35 * w, fw + ROOM - 0.03, y0), A(tm + 1.35 * w, fw + ROOM - 0.03, y0), A(tm + 1.35 * w, fw + ROOM - 0.03, y1), A(tm - 1.35 * w, fw + ROOM - 0.03, y1), [-q.nx, 0, -q.nz], gray(0.75 + 0.25 * h), [[0, 0.1], [1, 0.1], [1, 0.85], [0, 0.85]]);
          if (k % 2) drops.push([A(tm, fw + 0.9, y1), [-q.nx * 0.6, -0.8, -q.nz * 0.6], 20, 0.1, 0.8]); // 아래층 맨 윗줄들에 떨어지는 몫
        }
      }
      // 층 사이 방의 칸막이(4m 마다)
      if (segs.room) for (let k = 0; k < ts.length; k += 2) {
        const r = segs.room, q = g.pointAt(tier.curve, ts[k], (r.d[0] + r.d[1]) / 2);
        M.conc.box(q.x, (r.y[0] + r.y[1]) / 2, q.z, 0.07, (r.y[1] - r.y[0]) / 2, ROOM / 2, Math.atan2(q.nx, q.nz), KIND.panel[1]);
      }
      // 외벽: 지붕이 덮는 구간은 지붕 높이까지
      if (outer && !tier.fill) {
        const cuts = cn ? [t0, THREE.MathUtils.clamp(cn.t[0], t0, t1), THREE.MathUtils.clamp(cn.t[1], t0, t1), t1] : [t0, t1];
        for (let i = 0; i + 1 < cuts.length; i++) { const roofed = cn && cuts.length > 2 && i === 1; if (jamsil && roofed) jamWall(tier.curve, cuts[i], cuts[i + 1], segs.out + 0.5, roofY + 0.3, cn.d[0], back.d); else facade(tier.curve, cuts[i], cuts[i + 1], segs.out + 0.5, roofed ? roofY : segs.top, tier.curve === 'infield', !roofed); }
      }
    }
    for (const band of tier.bands) {
      const n = band.rowTo - band.rowFrom + 1, dep = tier.rowDepth, rise = tier.rise, along = -readSign(g, tier.curve, 0.5) / g.curves[tier.curve].length; // 통로 옆으로 1m 가면 바뀌는 t
      // 출입구: 줄이 8 넘는 밴드의 세로 통로 하나 걸러 하나에, 통로 폭의 낮은 상자(계단실 머리)와 불 켜진 문.
      // 높이는 의자 등받이(0.88m)만큼만 — 사람 키로 세우면 옆·뒷자리 좌석 시야에서 그라운드를 통째로 가린다(상자 윗면이 눈높이 바로 밑에서 6m 를 뻗는다)
      const HB = 0.9, RISER = STEP_RISER;
      band.aisles.forEach((a, ai) => {
        const q = g.pointAt(tier.curve, a, 0), fn = [-q.nx, 0, -q.nz], r0 = vomitoryRow(n, rise, ai);
        const P = (d, y, side) => [q.x + q.nx * d + q.nz * side, y + g.lift(tier.curve, a + along * side, d, y), q.z + q.nz * d - q.nx * side];
        // 통로 계단: 한 줄에 반 단씩 두 칸(밝은 디딤판, 조금 어두운 챌판). uv.x 에 그 줄의 지붕 그늘을 싣는다(좌석 aLit.x 와 같은 식 — 통로가 좌석보다 밝게 뜨지 않게)
        // 잠실은 맨 앞줄 칸을 뺀다 — 면을 앞으로 당겨 그려(polygonOffset) 낮은 데서 보면 앞 담장의 글자 위로 흰 줄이 비친다
        for (let r = +(jamsil && tier === lowest && band === tier.bands[0]); r < n; r++) {
          const d = band.d[0] + r * dep, y = band.y[0] + r * rise, H = 0.65;
          const sh = cn && a >= cn.t[0] && a <= cn.t[1] ? 1 - 0.7 * THREE.MathUtils.smoothstep(d + dep / 2 - cn.d[0], 0, 6) : 1, U4 = [[sh, 0], [sh, 1], [sh, 1], [sh, 0]]; // uv.y: 통로를 가로지르는 자리 0~1 — 전체 보기에서 한쪽에 옆 의자의 그늘을 진다
          M.aisle.flat(P(d, y - rise / 2, -H), P(d, y - rise / 2, H), P(d, y, H), P(d, y, -H), fn, RISER, U4);
          M.aisle.flat(P(d, y, -H), P(d, y, H), P(d + dep / 2, y, H), P(d + dep / 2, y, -H), up, AISLE, U4);
          M.aisle.flat(P(d + dep / 2, y, -H), P(d + dep / 2, y, H), P(d + dep / 2, y + rise / 2, H), P(d + dep / 2, y + rise / 2, -H), fn, RISER, U4);
          M.aisle.flat(P(d + dep / 2, y + rise / 2, -H), P(d + dep / 2, y + rise / 2, H), P(d + dep, y + rise / 2, H), P(d + dep, y + rise / 2, -H), up, AISLE, U4);
        }
        // 통로 가운데 손잡이(다섯 줄에 세 줄 길이, 사이는 건너는 틈) — 잠실 아래층 통로에도 있다(Commons 'Doosan v LG Audience' 2008)
        if (!(kit && railFits(tier))) for (let r = 1; r + 3 < n; r += 5) {
          if (jamsil && railCuts(r, r0)) continue; // 출입구를 가로지르는 것은 뺀다
          const [a0, a1] = [r, r + 3].map((k) => { const p = P(band.d[0] + (k + 0.5) * dep, band.y[0] + k * rise, 0); return [p[0], p[1] + 0.95, p[2]]; });
          M.steel.beam(a0, a1, 0.05, KIND.rail[1]);
          for (const e of [a0, a1]) M.steel.beam([e[0], e[1] - 0.95, e[2]], e, 0.04, KIND.rail[1]);
        }
        if (r0 < 0) return;
        if (jamsil) {
          // 잠실: 단을 따라 세 줄을 오르는 크림색 옆벽 둘 + 셋째 줄의 어두운 입구와 그 머리(항공 사진). 문이 아니라 계단이 내려가는 구멍이라 불빛이 없다.
          // 윗면은 그 줄 디딤판 위 0.9m 아래(뒷자리 시야). 옆벽 사이로 통로 계단이 보인다
          const d0 = band.d[0] + r0 * dep, y0 = band.y[0] + r0 * rise, D = 3 * dep, y2 = 2 * rise, T = y2 + 0.898, s = rise / dep, h = 0.896 - rise;
          const Q = (d, y, side) => { const f = d > dep ? y2 : 0, p = P(d0 + d, y0 + f, side); p[1] += y - f; return p; }; // 밑의 디딤판(첫 줄 · 셋째 줄)이 오른 만큼만 올린다 — 폴 쪽에서도 머리는 바닥 위 0.9m
          for (const [a, b] of [[-0.62, -0.5], [0.5, 0.62]]) M.conc.prism(Q, [[0, 0], [dep, 0], [D, y2], [D, h + s * D], [0, h]], a, b, CREAM, 0.025);
          M.conc.prism(Q, [[D - 0.6, T - 0.14], [D - 0.6, T], [D, T], [D, y2], [D - 0.42, y2], [D - 0.42, T - 0.14]], -0.62, 0.62, CREAM, 0.025);
          M.conc.flat(Q(D - 0.46, y2, -0.51), Q(D - 0.46, y2, 0.51), Q(D - 0.46, T - 0.13, 0.51), Q(D - 0.46, T - 0.13, -0.51), fn, KIND.screen[1]);
          for (const e of [-0.47, 0.47]) M.truss.beam(Q(0.06, h - 0.05, e), Q(D - 0.57, h + s * (D - 0.63) - 0.05, e), 0.03, KIND.rail[1]);
          return;
        }
        const dA = band.d[0] + r0 * dep, dB = dA + (HB / rise) * dep, yA = band.y[0] + r0 * rise, top = yA + HB, H = 0.62, col = KIND.box[1];
        M.conc.flat(P(dA, yA, -H), P(dA, yA, H), P(dA, top, H), P(dA, top, -H), fn, col);
        M.conc.flat(P(dA - 0.2, top, -H), P(dA - 0.2, top, H), P(dB, top, H), P(dB, top, -H), up, KIND.cap[1]);
        for (const s of [-1, 1]) M.conc.flat(P(dA, yA, s * H), P(dB, yA, s * H), P(dB, top, s * H), P(dA, top, s * H), [q.nz * s, 0, -q.nx * s], col);
        // 어두운 상자 앞면의 작은 문: 안쪽 불빛이 은은한 문짝 + 문 위의 가는 등
        M.glow.flat(P(dA - 0.06, yA + 0.08, -0.3), P(dA - 0.06, yA + 0.08, 0.3), P(dA - 0.06, top - 0.24, 0.3), P(dA - 0.06, top - 0.24, -0.3), fn, DOOR_LOW);
        M.glow.flat(P(dA - 0.06, top - 0.17, -0.3), P(dA - 0.06, top - 0.17, 0.3), P(dA - 0.06, top - 0.1, 0.3), P(dA - 0.06, top - 0.1, -0.3), fn, DOOR);
      });
    }
    // ---- 지붕: 짙은 색유리 판(위에서는 아래 좌석이 한 단 어둡게 비친다) + 밑면(아래에서는 막힌 천장) + 앞 테두리 보
    //      + 지붕 밑 뼈대(도리 · 서까래 트러스 · 기둥 · 등 기구 — truss 메시) + 지붕 양 끝을 막는 벽 ----
    if (!cn) continue;
    const d0 = cn.d[0], d1 = outer ? back.d + RIM : cn.d[1], depth = back.d - d0, wallY = back.y + WALL;
    const under = (d) => (jamsil ? roofY - ((roofY - back.y - JAM.eave) * (d - d0)) / depth : roofY), pierY = under(back.d) - 1; // 밑면 높이 · 잠실 기둥 머리(보의 굵기 1m 아래)
    const ts = tSamples(g, tier.curve, cn.t[0], cn.t[1], d1, 2);
    sweep(M, g, tier.curve, ts, [
      jamsil ? { a: [back.d + 0.9, under(back.d + 0.9)], b: [d0, roofY], kind: 'roofUnder' } : { a: [d1, roofY], b: [d0, roofY], kind: 'roofUnder' },
      { a: [d0, roofY + 0.3], b: [d1, roofY + 0.3], kind: 'roofTop', v: [0.5, 0.501] }, // v 의 끝 1/1000 은 골판의 처마 0 ~ 뒤 1(seamed)
      { a: [d1, roofY + 0.3], b: [d1, roofY - 0.3], kind: 'beam' },
      ...(kit ? [] : [0.04, 0.36, 0.68].flatMap((f) => rect(d0 + depth * f + 0.3, under(d0 + depth * f + 0.3) - 0.14, 0.16, 0.26, 'purlin'))),
      // 뒷벽 위쪽(지붕 밑까지): 기구의 빛 웅덩이가 떨어지는 밝은 판. 잠실은 낮은 벽 위가 트인 틈이라 0.9m 안쪽이 어둡고, 기둥 머리를 크림색 보가 잇는다
      ...(jamsil ? [{ a: [back.d + 0.9, wallY], b: [back.d + 0.9, under(back.d + 0.9)], kind: 'screen' }, ...rect(back.d + 0.35, pierY - 0.15, 0.4, 0.3, 'cream')] : [{ a: [back.d, wallY], b: [back.d, roofY], kind: 'panel' }]),
    ]);
    // 앞 테: 0.7m 마다 나눠 매끈하게 돌고, 앞 · 윗면은 스스로 어두운 색이다(탑 빛을 받으면 좌석 시야의 하늘에 흰 띠로 뜬다). 지붕 밑에서 보이는 뒷면 · 아랫면은 뼈대 쪽으로
    sweep(M, g, tier.curve, tSamples(g, tier.curve, cn.t[0], cn.t[1], d0, 0.7), rect(d0 - 0.12, roofY + 0.05, 0.3, 0.6, 'strip').map((f, k) => (k === 1 || k === 2 ? { ...f, kind: 'purlin' } : { ...f, col: ROOF_LIP })));
    for (const t of cn.t) {
      const q = g.pointAt(tier.curve, t, 0);
      M.conc.flat(F(tier.curve, t, back.d, wallY), F(tier.curve, t, d1, wallY), F(tier.curve, t, d1, roofY), F(tier.curve, t, back.d, roofY), [q.nz, 0, -q.nx], KIND.facade[1]);
      if (jamsil) M.conc.tri(F(tier.curve, t, d0, roofY), F(tier.curve, t, back.d, roofY), F(tier.curve, t, back.d, under(back.d)), [q.nz, 0, -q.nx], KIND.roofUnder[1]); // 기운 밑면과 지붕 사이의 옆 틈
    }
    // 3루 쪽 두 탑 사이 지붕의 태양광 판 여덟 묶음(항공 사진): 검푸른 판과 알루미늄 틀, 뒤가 들려 있다. 지붕처럼 스스로 어두운 색이다
    if (real) for (let k = 0; k < 8; k++) for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
      const P = (u, v, y = 0) => F('infield', 0.15 + 0.0195 * (k + (0.86 * u) / 6), d0 + 5 + v * 1.7, roofY + 0.5 + 0.22 * v + y), tone = 0.8 + 0.5 * Math.abs((Math.sin((k * 18 + i * 3 + j) * 12.9898) * 43758.5453) % 1);
      M.glow.flat(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), up, new THREE.Color(0.1, 0.105, 0.11));
      M.glow.flat(P(i + 0.05, j + 0.04, 0.02), P(i + 0.95, j + 0.04, 0.02), P(i + 0.95, j + 0.96, 0.02), P(i + 0.05, j + 0.96, 0.02), up, new THREE.Color(0.012 * tone, 0.022 * tone, 0.052 * tone));
    }
    if (kit) girders.push(kitSoffit(jamsil ? kit : { ...kit, roof_deck: {} }, g, tier, ts, under, { steel: jamsil ? kitMats.roof : kitMats.trim })); // 지붕 바로 위에 탑이 없는 구장은 지붕 위 빛을 가르는 셰이더(kitUnder)를 따로 짓지 않는다 — 처음 여는 화면이 늦는다. 골판(세모 2만)도 잠실만 — 다른 구장의 좌석에서는 있으나 없으나 같아 보인다
    for (let k = 0; k < ts.length; k += 4) {
      const t = ts[k], P = (d, y) => F(tier.curve, t, d, y), col = KIND.beam[1], q = g.pointAt(tier.curve, t, 0), yaw = Math.atan2(q.nx, q.nz);
      const T = (f) => P(d0 + 0.5 + (back.d - 0.2 - d0 - 0.5) * f, roofY - 0.28), B = (f) => P(d0 + 0.5 + (back.d - 0.2 - d0 - 0.5) * f, roofY - 0.5 - 1.9 * f);
      const head = real ? pierY : under(back.d) + 0.05;
      if (jamsil) M.conc.prism((d, y, side) => [q.x + q.nx * d + q.nz * side, y, q.z + q.nz * d - q.nx * side], [[back.d - 0.04, back.y], [back.d - 0.04, head], [back.d + 0.74, head], [back.d + 0.74, back.y]], -0.4, 0.4, KIND.cream[1], 0.03); // 보를 받는 콘크리트 기둥. 보 모형이 없는 화면에서는 밑면까지 올린다
      else {
        if (!kit) {
          M.truss.beam(T(0), P(d1 - 0.2, roofY - 0.28), 0.16, col);
          M.truss.beam(B(0), B(1), 0.16, col);
          for (let i = 0; i < 6; i++) {
            M.truss.beam(T(i / 6), B((i + 1) / 6), 0.09, col);
            M.truss.beam(B((i + 1) / 6), T((i + 1) / 6), 0.09, col);
          }
        }
        M.truss.beam(P(back.d - 0.2, back.y), P(back.d - 0.2, roofY - 0.2), 0.3, col);
      }
      // 잠실 지붕 밑의 설비(사진 09 의 배관과 스피커): 보를 가로질러 이어지는 소화 배관 · 전선 받침, 세 칸마다 보에 매단 스피커 둘 — 같은 판이 되풀이되는 천장으로 보이지 않게
      if (real) {
        const D = (f, y = 0) => [d0 + depth * f, under(d0 + depth * f) - 0.62 - y];
        if (k + 4 < ts.length) for (const [f, r, c] of [[0.2, 0.09, '#7c2a22'], [0.23, 0.05, '#6f747a'], [0.54, 0.16, '#50555c']]) for (let i = 0; i < 4; i++) M.truss.beam(F(tier.curve, ts[k + i], ...D(f)), F(tier.curve, ts[k + i + 1], ...D(f)), r, color(c));
        if (k % 12 === 4) for (const e of [-0.62, 0.62]) {
          const [d, y] = D(0.13, 0.75), o = P(d, y), at = (h) => [o[0] + q.nz * e, h, o[2] - q.nx * e];
          M.face.box(...at(y), 0.34, 0.55, 0.32, yaw, color('#121417')); M.truss.beam(at(y + 0.5), at(y + 1.3), 0.05, col);
        }
      }
      // 뒷벽에 떨어진 기구 빛(기구마다 하나 — 실제 스포트는 가까운 하나뿐이라 나머지는 벽에 얹은 빛 얼룩으로 그린다)
      if (!jamsil && k >= 3 && k + 3 < ts.length) for (let j = -3; j < 3; j++) {
        // 기구마다 크기(70~100%)와 밝기(0.35~0.85)가 다르다 — 같은 타원을 줄지어 붙인 무늬로 읽히지 않게
        const A = (i, y) => F(tier.curve, ts[k + i], back.d - 0.06, y), h = (n) => (Math.sin(k * n) * 43758.5453) % 1, sz = 0.85 + 0.15 * h(12.9898), u = (i) => 0.5 + ((j + i) / 6) / sz, v = (y) => 0.275 + (y - 0.275) / sz;
        M.pool.flat(A(j, wallY - 1), A(j + 1, wallY - 1), A(j + 1, roofY), A(j, roofY), [-q.nx, 0, -q.nz], gray(0.35 + 0.5 * h(78.233) ** 2), [[u(0), v(-0.25)], [u(1), v(-0.25)], [u(1), v(0.8)], [u(0), v(0.8)]]);
      }
      // 잠실은 뒷벽 위의 어두운 안쪽 벽에 떨어진다 — 구역 보기에서 2층 위쪽이 까만 띠로 남지 않게
      if (jamsil && !low && k >= 3 && k + 3 < ts.length) for (let j = -3; j < 3; j++) {
        const A = (i, y) => F(tier.curve, ts[k + i], back.d + 0.86, y), y1 = under(back.d + 0.86), n = Math.abs((Math.sin(k * 78.233) * 43758.5453) % 1);
        M.pool.flat(A(j, wallY), A(j + 1, wallY), A(j + 1, y1), A(j, y1), [-q.nx, 0, -q.nz], gray(0.9 + 0.4 * n), [[(j + 3) / 6, 0.1], [(j + 4) / 6, 0.1], [(j + 4) / 6, 0.85], [(j + 3) / 6, 0.85]]);
      }
      // 뒷벽 판 이음 띠(4m 마다) — 빛 웅덩이가 떨어지는 면에 결을 준다
      if (!jamsil && k + 2 < ts.length) M.conc.beam(F(tier.curve, ts[k + 2], back.d - 0.04, wallY), F(tier.curve, ts[k + 2], back.d - 0.04, roofY - 0.1), 0.12, KIND.slab[1]);
      // 등 기구 둘: 앞쪽은 줄 위를, 뒤쪽은 뒷벽과 윗줄을 비춘다. 몸통 상자와 아래로 빛나는 렌즈
      for (const f of [0.3, 0.72]) {
        const c = P(d0 + depth * f, roofY - 0.72), y = jamsil ? under(d0 + depth * f) - 0.36 - 0.9 * f : c[1]; // 잠실의 기구는 보 밑에 붙는다. 빛 셈(c)은 두고 보이는 몸통만 내린다
        M.truss.beam(P(d0 + depth * f, under(d0 + depth * f) - 0.3), P(d0 + depth * f, y), 0.05, col);
        M.truss.box(c[0], y, c[2], 0.3, 0.09, 0.2, yaw, KIND.roofUnder[1]);
        const L = (sx, sz) => [c[0] + q.nz * sx + q.nx * sz, y - 0.1, c[2] - q.nx * sx + q.nz * sz];
        M.glow.flat(L(-0.17, -0.1), L(0.17, -0.1), L(0.17, 0.1), L(-0.17, 0.1), down, lamp);
        const aim = f > 0.5 ? P(back.d - 1.5, back.y + 1.2) : [c[0], 0, c[2]], len = Math.hypot(aim[0] - c[0], aim[1] - c[1], aim[2] - c[2]);
        drops.push([c, aim.map((v, i) => (v - c[i]) / len)]);
        if (f > 0.5) fixtures.push({ pos: c, aim });
      }
    }
  }
  if (!(await step(0.35))) return bail(); // 여기와 아래 0.64 · 0.66: 느린 휴대폰에서 로딩이 0.4초 넘게 굳던 두 토막을 나눈다
  // 폴 옆 이음(잠실): 위층 지붕의 두꺼운 앞 테가 끊기지 않고 폴을 지나 외야석 뒤 48m 까지 완만하게 낮아지고, 그 밑으로 어두운 틈과 광고 띠가 나란히 따라간다. 띠는 전광판 옆까지 이어진다.
  // 그 앞 — 아래층 끝과 외야 첫 줄 사이는 폭 4m 안팎의 콘크리트 계단이다.
  // Commons 'Doosan Bears vs LG Twins (1)' · 'Jamsil Baseball Stadium Seoul'(하늘) 에서 본 짜임. 치수는 양쪽 스탠드 끝에 맞춘 값
  for (const j of g.joins ?? []) {
    const U = g.tiers.find((t) => t.canopy), O = g.tiers.find((t) => t.curve === 'outfield'), mix = THREE.MathUtils.lerp, side1 = +(j.outfield > 0.5);
    const deck = lowest.back.y + WALL, AD = 1.6, end = j.merge + (side1 ? -0.2 : 0.2), yO = (t) => O.back.y + WALL + g.lift('outfield', t, O.back.d, O.back.y), wJ = (t) => yO(mix(j.outfield, j.merge, Math.max(0, (t - 0.6) / 0.4))); // 외야 뒷벽 꼭대기(폴 쪽이 높다) · 이음 곡선에서 나란한 자리의 값
    // w: 그 자리 외야 뒷벽 꼭대기(이음 곡선에서는 나란한 자리의 값) · u: 위층 지붕 끝 0 ~ 테가 광고 띠 뒤로 물러나 외야 테 위 길에 스며드는 자리 1(UJ 는 이음 곡선의 몫). 벽 꼭대기 · 바깥 모서리 · 내민 폭 · 앞 테 두께 · 띠의 아래 높이
    const UJ = 0.56, fas = (u) => Math.min(0.6 + 5 * u, 1.3, 0.3 + 4 * (1 - u)), sink = (u) => THREE.MathUtils.smoothstep(u, 0.85, 1), top = (s) => mix(s.w + (AD + fas(s.u)) * (1 - sink(s.u)), U.canopy.y + ROOF_LIFT + 0.3, (1 - s.u) ** 2.8), topOut = (s) => mix(top(s), s.w, THREE.MathUtils.smoothstep(s.u, 0.6, 1));
    const over = (u) => mix(0.3 + (U.back.d - U.canopy.d[0]) * (1 - u) ** 1.3, -0.2, THREE.MathUtils.smoothstep(u, 0.7, 0.85)), yB = (s) => Math.max(s.w, top(s) - fas(s.u) - 2.4 - AD); // 외야가 시작하는 자리(u 0.34)부터는 띠가 끝 줄 바로 위를 따라가고, 앞 테도 띠에 붙듯 내려온다(사진 11: 폴 옆의 어두운 틈이 띠 높이 하나쯤)
    const run = (c, d, t0, t1, u) => { const ts = tSamples(g, c, Math.min(t0, t1), Math.max(t0, t1), d, 2 / 3); return (t0 < t1 ? ts : ts.reverse()).map((t) => ({ c, d, t, u: u(t), w: c === 'outfield' ? yO(t) : wJ(t) })); };
    const path = [run(j.curve, 0, 0, 1, (t) => t * UJ), run('outfield', O.back.d, j.merge, end, (t) => mix(UJ, 1, (t - j.merge) / (end - j.merge))), run('outfield', O.back.d, end, O.spans[side1][1 - side1], () => 1)];
    const quad = (mesh, a, b, c, d, nrm, kind) => mesh.flat(a, b, c, d, nrm, KIND[kind][1]);
    const floor = (t) => mix(deck, O.back.y, THREE.MathUtils.clamp((t - 0.45) / 0.15, 0, 1)), P = (s, d, y) => F(s.c, s.t, s.d + d, y);
    const curb = (s) => 0.25 + 0.75 * s.u, oTs = tSamples(g, 'outfield', ...O.spans[side1], O.back.d, 2), slab = (t) => { const k = Math.min(oTs.length - 2, Math.max(0, oTs.findIndex((v) => v > t) - 1)); return ((k + (t - oTs[k]) / (oTs[k + 1] - oTs[k])) * 2) / 3; }; // slab: 외야 테 위 길(sweep 의 step)과 같은 이음매 자리
    let n = 0;
    for (const [part, ss] of path.entries()) for (let k = 0; k + 1 < ss.length; k++, n++) {
      const [a, b] = [ss[k], ss[k + 1]], q = g.pointAt(a.c, (a.t + b.t) / 2, a.d), out = [q.nx, 0, q.nz], inn = [-q.nx, 0, -q.nz];
      const [ta, tb, ba, bb] = [top(a), top(b), yB(a), yB(b)], [ca, cb] = [Math.max(ta - fas(a.u), ba + AD), Math.max(tb - fas(b.u), bb + AD)], cut = (y) => [Math.max(ta + y, ba + AD), Math.max(tb + y, bb + AD)]; // cut: 테의 앞면은 광고 띠 위로만 그린다 — 앞으로 당겨 그리는 재질(glow)이라 띠 뒤로 내려간 몫이 비친다
      // 광고 띠: 어두운 판 위에 지어낸 상호의 광고를 48m 한 줄(72칸)씩 잇는다. 휴대폰은 판만
      const pa = P(a, -0.06, ba), pb = P(b, -0.06, bb), rise = (p) => [p[0], p[1] + AD, p[2]], right = (pb[2] - pa[2]) * q.nx - (pb[0] - pa[0]) * q.nz > 0, v = 1 - ((Math.floor(n / 72) + 2 * side1) % 4) / 4, uu = (i) => (right ? i / 72 : 1 - i / 72);
      if (real) M.rimAd.flat(pa, pb, rise(pb), rise(pa), inn, gray(1), [[uu(n % 72), v - 0.25], [uu((n % 72) + 1), v - 0.25], [uu((n % 72) + 1), v], [uu(n % 72), v]]);
      else quad(M.steel, pa, pb, rise(pb), rise(pa), inn, 'roofUnder');
      quad(M.steel, rise(pa), rise(pb), P(b, 0.15, bb + AD), P(a, 0.15, ba + AD), up, 'roofUnder');
      if (tb < bb + AD || part === 2) quad(M.steel, P(a, 0.15, ba), P(b, 0.15, bb), P(b, 0.15, bb + AD), P(a, 0.15, ba + AD), out, 'roofUnder');
      if (part === 2) continue;
      // 띠 밑의 크림색 벽(이음 쪽은 구멍이 있어 아래에서 따로 깐다), 띠 위의 어두운 틈(1.5m 안쪽 벽과 바닥), 틈을 덮는 테의 밑면과 두꺼운 앞면(탑 빛을 받으면 회색 띠로 떠서 스스로 어두운 색으로 두고, 윗선만 지붕 앞 보와 같은 색으로 잇는다)
      const [fa, fb] = part ? [a.w, b.w] : [floor(a.t), floor(b.t)];
      if (part && (ba > fa || bb > fb)) quad(M.conc, P(a, 0, fa), P(b, 0, fb), P(b, 0, bb), P(a, 0, ba), inn, 'cream');
      if (ca > ba + AD || cb > bb + AD) {
        quad(M.conc, P(a, 1.5, ba + AD), P(b, 1.5, bb + AD), P(b, 1.5, cb), P(a, 1.5, ca), inn, 'screen');
        quad(M.conc, P(a, 0.15, ba + AD), P(b, 0.15, bb + AD), P(b, 1.5, bb + AD), P(a, 1.5, ba + AD), up, 'screen');
        quad(M.steel, P(a, -over(a.u), ca), P(b, -over(b.u), cb), P(b, 1.5, cb), P(a, 1.5, ca), down, 'roofUnder');
      }
      const [la, lb] = cut(-0.3), [ha, hb] = cut(0.15);
      if (la > ca || lb > cb) M.glow.flat(P(a, -over(a.u), ca), P(b, -over(b.u), cb), P(b, -over(b.u), lb), P(a, -over(a.u), la), inn, FASCIA);
      if (ha > la || hb > lb) M.glow.flat(P(a, -over(a.u), la), P(b, -over(b.u), lb), P(b, -over(b.u), hb), P(a, -over(a.u), ha), inn, ROOF_LIP);
      const [ka, kb] = [a, b].map((s) => 0.5 * THREE.MathUtils.smoothstep(s.u, UJ, 1)), [ua, ub] = part ? [slab(a.t), slab(b.t)] : [n, n + 1];
      M.deck.flat(P(a, -over(a.u), ta), P(b, -over(b.u), tb), P(b, RIM, topOut(b)), P(a, RIM, topOut(a)), up, KIND.roofSkin[1].clone().lerp(KIND.deck[1], a.u), [[ua, 0.5 - ka], [ub, 0.5 - kb], [ub, 0.5 + kb], [ua, 0.5 + ka]]); // 항공 사진: 지붕이 좁아지며 외야 테로 이어지는 한 판. 골판 결이 이어지고 색 · 난간 그늘 · 이음매는 외야 테 위 길로 옮겨 간다
      for (const [d0, d1, y0, y1, nrm] of [[RIM - 0.36, RIM - 0.36, 0, 1, inn], [RIM - 0.36, RIM, 1, 1, up], [RIM, RIM, 1, 0, out]]) M.glow.flat(P(a, d0, topOut(a) + y0 * curb(a)), P(b, d0, topOut(b) + y0 * curb(b)), P(b, d1, topOut(b) + y1 * curb(b)), P(a, d1, topOut(a) + y1 * curb(a)), nrm, CURB); // 바깥 난간벽: 외야 쪽으로 갈수록 허리 높이까지 오른다
      // 외벽의 흰 띠 둘이 낮아지는 벽을 따라 외야까지 이어진다(항공 사진). 벽과 틈은 띠보다 0.35 안쪽이고, 외벽 꼭대기(wall — 이음 쪽은 아래 facade 의 높이)에 닿으면 아래 띠부터 사라진다
      const { upper, gap, lower, white } = JAM, W = RIM + 0.05, V = W - 0.35, wall = (s) => (part ? s.w : yO(j.merge)), lv = (s, h) => Math.max(wall(s), topOut(s) - h);
      for (const [h0, h1, d, col] of [[0, upper, W, white], [upper, gap, V, KIND.facade[1]], [gap, lower, W, white], [lower, 99, V, KIND.facade[1]]]) if (lv(a, h0) > wall(a)) M.face.flat(P(a, d, lv(a, h1)), P(b, d, lv(b, h1)), P(b, d, lv(b, h0)), P(a, d, lv(a, h0)), out, col);
      for (const [h, nrm] of [[upper, down], [gap, up], [lower, down], [99, up]]) M.face.flat(P(a, V, lv(a, h)), P(b, V, lv(b, h)), P(b, W, lv(b, h)), P(a, W, lv(a, h)), nrm, white);
      if (part) continue;
      // 콘코스 바닥: 아래층 뒷벽을 따라가다(0.45 까지) 계단 위를 건너(0.6 까지) 외야 뒷벽을 따라간다
      const edge = (t) => (t < 0.45 ? F('infield', mix(j.upper, j.lower, t / 0.45), lowest.back.d + 0.4, floor(t)) : t < 0.6 ? [0, 1, 2].map((i) => mix(A(lowest.back.d + 0.4, floor(t))[i], B(O.back.d, floor(t))[i], (t - 0.45) / 0.15)) : F('outfield', mix(j.outfield, j.merge, (t - 0.6) / 0.4), O.back.d, floor(t)));
      quad(M.conc, edge(a.t), edge(b.t), P(b, 0, fb), P(a, 0, fa), up, 'walk');
    }
    // 크림색 벽의 계단: 벽에서 0.5m 내민 난간벽이 콘코스로 비스듬히 내려오고, 그 밑을 따라 윗변이 꺾인 구멍 하나가 뚫려 있다. 안은 2.4m 물린 복도로, 아래 계단의 난간벽이 가로지른다(사진 01 · 11).
    // x 는 위층 끝에서 잰 거리(m), p · q 는 x 에서의 [d, 높이]
    const strip = (x0, x1, p, q, nrm, kind) => {
      for (let i = 0, m = Math.ceil((x1 - x0) / 2); i < m; i++) {
        const [a, b] = [mix(x0, x1, i / m), mix(x0, x1, (i + 1) / m)], n = g.pointAt(j.curve, (a + b) / 120, 0), W = (x, v) => F(j.curve, x / 60, ...v);
        quad(M.conc, W(a, p(a)), W(b, p(b)), W(b, q(b)), W(a, q(a)), nrm ?? [-n.nx, 0, -n.nz], kind);
      }
    };
    const X0 = 4, XK = 17, X1 = 28, DEEP = 2.4, line = (x, xk, y) => y - Math.max(0, x - xk) * ((14.4 - deck) / 14), T = (x) => line(x, XK, 14.4), foot = (x) => floor(x / 60) - 0.05, wallTop = (x) => [0, yB({ u: (x / 60) * UJ, w: wJ(x / 60) })];
    const parapet = (x0, x1, xk, y, h, d, w, up1 = 0) => { for (const [a, b] of [[x0, xk], [xk, x1]]) { const lo = (x) => Math.max(deck, line(x, xk, y)), hi = (x) => line(x, xk, y) + h; strip(a, b, (x) => [d, lo(x)], (x) => [d, hi(x)], null, 'cream'); strip(a, b, (x) => [d, hi(x)], (x) => [d + w, hi(x) + up1], up1 ? null : up, 'cream'); strip(a, b, (x) => [d, lo(x)], (x) => [d + w, lo(x)], down, 'cream'); } };
    for (const [a, b, lo] of [[0, X0, foot], [X0, XK, T], [XK, X1, T], [X1, 60, foot]]) strip(a, b, (x) => [0, lo(x)], wallTop, null, 'cream');
    for (const [a, b] of [[X0, XK], [XK, X1]]) {
      strip(a, b, (x) => [0, T(x)], (x) => [0.35, T(x)], down, 'cream'); // 벽 두께
      strip(a, b, (x) => [0.35, T(x) + 0.5], (x) => [DEEP, T(x) + 0.5], down, 'hall');
      strip(a, b, () => [DEEP, deck], (x) => [DEEP, T(x) + 0.5], null, 'hall');
      strip(a, b, () => [-0.15, deck + 0.02], () => [DEEP, deck + 0.02], up, 'walk'); // 콘코스 바닥 위로 조금 겹친다(나눈 자리가 달라 실금이 비친다)
    }
    for (const [x, k] of [[X0, 1], [X1, -1]]) {
      const q = g.pointAt(j.curve, x / 60, 0), o = g.pointAt(j.curve, x / 60 + 0.01, 0), l = Math.hypot(o.x - q.x, o.z - q.z) * k, W = (d, y) => F(j.curve, x / 60, d, y);
      for (const [d0, d1, h, kind] of [[0, 0.35, 0, 'cream'], [0.35, DEEP, 0.5, 'hall']]) quad(M.conc, W(d0, deck), W(d1, deck), W(d1, T(x) + h), W(d0, T(x) + h), [(o.x - q.x) / l, 0, (o.z - q.z) / l], kind);
    }
    parapet(1, 36, XK, 14.4, 1.9, -0.5, 0.5, 0.3); // 윗면은 벽 쪽으로 비스듬히 올라붙고 벽과 같은 빛을 받는다 — 평평하면 구역 보기에 어두운 점선으로 비친다
    parapet(X0, 18, 9, 11.2, 1.3, 1.1, 0.25);
    // 안쪽의 빛은 2층 앞벽 밑 복도와 같은 등(4m 마다)과 빛 웅덩이 그림이다(진짜 광원은 아니다). 그림의 가운데 줄만 써서 천장 밑이 옅게 밝고 아래로 고르게 스러진다
    if (!low) for (let x = X0; x < X1; x += 2) {
      const q = g.pointAt(j.curve, (x + 1) / 60, 0), W = (dx, d, y) => F(j.curve, (x + dx) / 60, d, y), Y = (dx) => T(x + dx) + 0.48, y0 = (dx) => Math.max(deck, Y(dx) - 4), v = (dx) => 0.85 - (0.75 * (Y(dx) - y0(dx))) / 4;
      if (x % 4 === 0) M.glow.flat(W(1.7, 1.5, Y(1.7)), W(2, 1.5, Y(2)), W(2, 1.8, Y(2)), W(1.7, 1.8, Y(1.7)), down, lamp);
      M.pool.flat(W(0, DEEP - 0.05, y0(0)), W(1.95, DEEP - 0.05, y0(2)), W(1.95, DEEP - 0.05, Y(2)), W(0, DEEP - 0.05, Y(0)), [-q.nx, 0, -q.nz], gray(0.06 + 0.05 * Math.abs((Math.sin(x * 78.233) * 43758.5453) % 1)), [[0.5, v(0)], [0.5, v(2)], [0.5, 0.85], [0.5, 0.85]]);
    }
    // 벽에 실제로 붙는 것: 지붕 물을 내리는 홈통(받침 쇠 2m 마다), 띠 밑을 따라가는 전선관과 갈래 상자, 복도 천장의 배관 둘과 비상구 유도등
    if (real) {
      const W = (x, d, y) => F(j.curve, x / 60, d, y), PIPE = KIND.mast[1];
      for (const x of [2.2, 36, 50]) {
        const y1 = wallTop(x)[1], y0 = foot(x);
        M.steel.beam(W(x, -0.14, y0), W(x, -0.14, y1), 0.14, PIPE);
        for (let y = y0 + 0.6; y < y1; y += 2) M.steel.beam(W(x - 0.17, -0.1, y), W(x + 0.17, -0.1, y), 0.07, KIND.rail[1]);
      }
      for (let x = 1; x < 58; x += 3) {
        M.steel.beam(W(x, -0.05, wallTop(x)[1] - 0.55), W(x + 3, -0.05, wallTop(x + 3)[1] - 0.55), 0.06, PIPE);
        if (x % 4 === 0) { const q = g.pointAt(j.curve, x / 60, 0), p = W(x, -0.08, wallTop(x)[1] - 0.55); M.steel.box(...p, 0.16, 0.2, 0.08, Math.atan2(q.nx, q.nz), KIND.rail[1]); }
      }
      for (let x = X0; x < X1 - 1; x += 2) for (const [d, h, w] of [[DEEP - 0.2, -0.35, 0.18], [DEEP - 0.2, -0.65, 0.1]]) M.steel.beam(W(x, d, T(x) + h), W(x + 2, d, T(x + 2) + h), w, PIPE);
      const q = g.pointAt(j.curve, 11 / 60, 0);
      M.glow.flat(W(10.6, 1.2, T(11) - 0.25), W(11.4, 1.2, T(11) - 0.25), W(11.4, 1.2, T(11) + 0.1), W(10.6, 1.2, T(11) + 0.1), [-q.nx, 0, -q.nz], new THREE.Color(0.006, 0.1, 0.04));
    }
    facade(j.curve, 0, 1, RIM + 0.5, yO(j.merge), false, false);
    function A(d, y) { return F('infield', j.lower, d, y); }
    function B(d, y) { return F('outfield', j.outfield, d, y); }
    // 계단: 아래층 줄 높이로 오르며 아래층 끝과 외야 끝 사이를 채운다(외야 줄에 맞추면 2m 가까이 높아 아래층 끝자리에서 외야가 가린다). 맨 앞은 땅까지, 맨 뒤는 콘코스까지 막는다
    const R = O.rows, b0 = O.bands[0], a0 = lowest.bands[0].d[0], da = (r) => mix(a0, lowest.back.d + 0.4, r / R), db = (r) => b0.d[0] + r * O.rowDepth, side = g.pointAt('infield', j.lower, 0), along = Math.sign((B(0, 0)[0] - A(0, 0)[0]) * side.nz - (B(0, 0)[2] - A(0, 0)[2]) * side.nx);
    const face = [-side.nx, 0, -side.nz], wall = [side.nz * along, 0, -side.nx * along], y = (r) => (r < 0 ? 0 : mix(lowest.bands[0].y[0], lowest.back.y, r / (R - 1)) - 0.1);
    for (let r = 0; r < R; r++) {
      quad(M.conc, A(da(r), y(r - 1)), B(db(r), y(r - 1)), B(db(r), y(r)), A(da(r), y(r)), face, 'stairFace'); // 위에서 빛을 받는 디딤판보다 밝은 색이라야 흰 줄무늬가 서지 않는다
      quad(M.conc, A(da(r), y(r)), B(db(r), y(r)), B(db(r + 1), y(r)), A(da(r + 1), y(r)), up, 'stair');
    }
    quad(M.conc, A(da(R), y(R - 1)), B(db(R), y(R - 1)), B(db(R), O.back.y), A(da(R), deck), face, 'cream');
    // 아래층 끝을 막는 크림색 옆벽(계단보다 0.6m 높다 — 앉은 눈높이 1.2m 밑). 두께 0.15m 는 계단 쪽으로 준다 — 아래층 끝면(endCap)과 한 자리에 서면 두 면이 얼룩진다
    const S = (d, y, k) => A(d, y).map((v, i) => v + wall[i] * 0.15 * k), [h0, h1] = [y(0) + 0.6, y(R - 1) + 0.6];
    for (const k of [0, 1]) quad(M.conc, S(a0, 0, k), S(da(R), 0, k), S(da(R), h1, k), S(a0, h0, k), wall.map((v) => (k ? v : -v)), 'cream');
    quad(M.conc, S(a0, h0, 0), S(da(R), h1, 0), S(da(R), h1, 1), S(a0, h0, 1), up, 'cream');
    quad(M.conc, S(a0, 0, 0), S(a0, 0, 1), S(a0, h0, 1), S(a0, h0, 0), face, 'cream');
    // 계단 가운데 손잡이
    const rail = [0, R / 2, R - 1].map(Math.floor).map((r) => A(da(r), y(r)).map((v, i) => mix(v, B(db(r), y(r))[i], 0.5) + (i === 1 ? 0.95 : 0)));
    M.steel.beam(rail[0], rail[2], 0.05, KIND.rail[1]);
    for (const p of rail) M.steel.beam([p[0], p[1] - 0.95, p[2]], p, 0.05, KIND.rail[1]);
    for (const [t, y, d, k] of [[0.17, 5.55, -0.85, 5], [0.48, 4.25, 0, 2]]) signBoard(j.curve, t, d, deck + y, 6.4, k);
  }
  // 끝벽: 스탠드 끝(t)에 줄 경사를 따라 내려오는 0.3m 벽 — 디딤판에서 0.9m(앉은 눈높이 1.2m 아래). way 는 바깥이 t 가 커지는 쪽이면 1
  const endWall = (tr, t, way, col, rail) => {
    const q = g.pointAt(tr.curve, t, 0), q1 = g.pointAt(tr.curve, t + (t < 0.5 ? 0.01 : -0.01), 0), w = Math.sign(((q1.x - q.x) * q.nz - (q1.z - q.z) * q.nx) * (t < 0.5 ? 1 : -1)) * way, d0 = tr.bands[0].d[0] - 0.3;
    const P = (d, y, side) => [q.x + q.nx * d + q.nz * side, y, q.z + q.nz * d - q.nx * side], top = [[d0, tr.bands[0].y[0] + 0.75], ...tr.bands.flatMap((b) => [[b.d[0], b.y[0] + 0.9], [b.d[1], b.y[1] + 0.9]]), [tr.back.d + 0.5, tr.back.y + WALL]];
    M.face.prism(P, [[d0, 0], ...top, [tr.back.d + 0.5, 0]], Math.min(0, 0.3 * w), Math.max(0, 0.3 * w), col);
    if (rail) for (let i = 0; i + 1 < top.length; i++) M.steel.beam(P(top[i][0], top[i][1] + 0.04, 0.15 * w), P(top[i + 1][0], top[i + 1][1] + 0.04, 0.15 * w), 0.08, rail);
  };
  const pe = model.data.poleEnd ?? {}, SCREEN = 0.9; // 1루 폴 옆 가림벽(대구) — 1.8m 면 1층 끝 구역의 그라운드를 3% 가린다
  // 폴 옆(잠실 밖 여덟 구장): 내야 앞벽이 폴로 가며 외야 담장 높이까지 비스듬히 올라 담장과 만나 닫히고, 그 뒤 빈터는 1층 앞 통로에서 외야로 오르는 경사 바닥과 뒤 난간벽이 막는다
  // (대전 · 창원 · 광주 양쪽 폴 사진에서 본 앞벽의 꼴. 바닥은 1층 줄과 외야 첫 줄보다 낮아 좌석 시야에 걸리지 않는다)
  for (const { curve, e, infield, outfield, tier, fill } of g.corners ?? []) {
    const O = tierById[tier], H = g.fence.h[e ? g.fence.h.length - 1 : 0], y0 = lowest.bands[0].y[0], fw = lowest.bands[0].d[0] - 0.3, mix = THREE.MathUtils.lerp;
    const yO = Math.min(O.bands[0].y[0], H - 0.9), yB = Math.max(lowest.back.y / 2, yO + 0.8), TH = 0.3; // 외야 쪽 바닥 · 뒤 난간벽 앞 바닥 · 벽 두께
    const e0 = F('infield', infield, 0, 0), e1 = F('infield', e, 0, 0), short = Math.hypot(e0[0] - e1[0], e0[2] - e1[2]) < 1; // 사직: 1층이 폴 옆 끝까지 와 있어 벽을 올리면 첫 줄 앞을 가린다. 대전 우측(담장 8m)은 폴 가까이에서야 오른다 — 고르게 오르면 1층 끝 구역의 그라운드를 1% 넘게 가린다
    // 앞 가장자리: 1층 끝 → 내야 곡선 끝(여기까지 새로 세우는 앞벽) → 폴 → 외야 스탠드 끝(있던 담장)
    const wall = tSamples(g, 'infield', infield, e, 0, 2).map((t, i, a) => { const f = i / (a.length - 1); return [F('infield', t, fw * (1 - f), 0), y0 + 0.75 + (short ? 0 : (H - y0 - 0.75) * (H > 5 ? f * f : f))]; });
    const line = [...wall.map(([p]) => p), ...tSamples(g, 'outfield', e, outfield, 0, 2).map((t) => F('outfield', t, 0, 0))].filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[2] - a[i - 1][2]) > 1e-3);
    const len = line.reduce((l, p, i) => [...l, i ? l[i - 1] + Math.hypot(p[0] - line[i - 1][0], p[2] - line[i - 1][2]) : 0], []), us = len.map((l) => l / len[len.length - 1]);
    const G = (i, v) => { const a = line[i], b = F(curve, us[i], 0, 0); return [mix(a[0], b[0], v), mix(mix(y0, yO, us[i]), yB, v), mix(a[2], b[2], v)]; }, lift = (p, y) => [p[0], y, p[2]];
    if (fill) { // 이은 토막은 스탠드 반복문이 그렸다 — 여기서는 담장과 첫 줄 앞벽 사이 바닥과 토막 사이 벽만
      const front = (u) => { const b = fill.find((f) => u <= f.tier.spans[0][1] + 1e-6).tier; return F(b.curve, u, b.bands[0].d[0] - 0.3, 0); };
      for (let i = 0; i + 1 < line.length; i++) M.conc.flat(lift(line[i], y0), lift(line[i + 1], y0), lift(front(us[i + 1]), y0), lift(front(us[i]), y0), up, KIND.walk[1]);
      if (fill[2]) endWall(fill[2].tier, fill[2].tier.spans[0][0], -1, KIND.end[1]);
      else endWall(O, outfield, e ? 1 : -1, KIND.end[1]); // 사직: 한 단 높은 외야의 옆면
      // 뒤 통로: 짧은 토막의 뒷벽에서 바깥 난간까지 한 바닥으로 메운다. 외야 토막의 테(RIM) 앞에서 멎는다
      const [A, B] = fill, end = B.tier.spans[0][1], yT = (u) => mix(A.tier.back.y, (fill[2] ?? A).tier.back.y, u) + WALL, R = (u, d, y) => F(`rim${e}`, u, d, y);
      for (const { tier: b } of [A, B]) for (let k = 0; k < 4; k++) {
        const [u, v] = [k, k + 1].map((i) => mix(b.spans[0][0], b.spans[0][1], i / 4)), S = (t, y) => F(b.curve, t, b.back.d, y), q = g.pointAt(`rim${e}`, (u + v) / 2, 0), out = [q.nx, 0, q.nz], inn = [-q.nx, 0, -q.nz], w = 1; // w: 난간벽 높이
        M.deck.flat(S(u, yT(u)), S(v, yT(v)), R(v, 0, yT(v)), R(u, 0, yT(u)), up, KIND.deck[1], [[u * 8, 0.3], [v * 8, 0.3], [v * 8, 1], [u * 8, 1]]);
        if (b === B.tier) M.conc.flat(S(u, b.back.y), S(v, b.back.y), S(v, yT(v)), S(u, yT(u)), inn, KIND.wall[1]);
        M.conc.flat(R(u, 0, yT(u)), R(v, 0, yT(v)), R(v, 0, yT(v) + w), R(u, 0, yT(u) + w), inn, KIND.wall[1]);
        M.conc.flat(R(u, 0, yT(u) + w), R(v, 0, yT(v) + w), R(v, TH, yT(v) + w), R(u, TH, yT(u) + w), up, KIND.cap[1]);
        M.face.flat(R(u, TH, 0), R(v, TH, 0), R(v, TH, yT(v) + w), R(u, TH, yT(u) + w), out, KIND.facade[1]);
      }
      const m = B.tier.spans[0][0], Z = (d, y) => F(B.tier.curve, m, d, y), q = g.pointAt(B.tier.curve, m, 0), z = g.pointAt(B.tier.curve, m - 0.02, 0), l = Math.hypot(z.x - q.x, z.z - q.z);
      M.conc.flat(Z(B.tier.back.d, B.tier.back.y), Z(A.tier.back.d, B.tier.back.y), Z(A.tier.back.d, yT(m)), Z(B.tier.back.d, yT(m)), [(z.x - q.x) / l, 0, (z.z - q.z) / l], KIND.wall[1]); // 줄 수가 줄어드는 자리에서 통로 바닥 밑이 비어 보이지 않게 막는 옆벽
      if (fill[2]) M.conc.tri(F(B.tier.curve, end, B.tier.back.d, yT(end)), R(end, 0, yT(end)), F(B.tier.curve, end, fill[2].tier.back.d + RIM, yT(end)), up, KIND.wall[1]); // 통로 끝과 외야 토막 옆면 사이의 쐐기
    } else for (let i = 0; i + 1 < line.length; i++) {
      // 바닥은 두 단: 담장을 따라 외야로 오르는 앞 통로와 한 단 높은 뒤 통로. 사이의 옹벽 위에 난간, 1층 쪽 옹벽에 어두운 출입구 하나(창원 · 대구 사진의 꼴. 문 안쪽은 짐작이라 검게만). 이음 줄은 외야 테 위 길과 같은 재질
      const W = (k, y) => lift(G(k, 0.45), y), yF = (k) => mix(y0, yO, us[k]), yU = (k) => mix(Math.min(yB, lowest.back.y / 2), yB, us[k]), [ua, ub] = [len[i] / 3, len[i + 1] / 3], q0 = g.pointAt(curve, (us[i] + us[i + 1]) / 2, 0), face = [-q0.nx, 0, -q0.nz], hR = 0.95;
      M.deck.flat(lift(line[i], yF(i)), lift(line[i + 1], yF(i + 1)), W(i + 1, yF(i + 1)), W(i, yF(i)), up, KIND.deck[1], [[ua, 0.85], [ub, 0.85], [ub, 0.1], [ua, 0.1]]);
      if (pe.lawn && e) M.conc.flat(W(i, yU(i)), W(i + 1, yU(i + 1)), lift(G(i + 1, 1), yU(i + 1)), lift(G(i, 1), yU(i)), up, KIND.lawn[1]);
      else M.deck.flat(W(i, yU(i)), W(i + 1, yU(i + 1)), lift(G(i + 1, 1), yU(i + 1)), lift(G(i, 1), yU(i)), up, KIND.deck[1], [[ua, 0.85], [ub, 0.85], [ub, 0.1], [ua, 0.1]]);
      M.conc.flat(W(i, yF(i)), W(i + 1, yF(i + 1)), W(i + 1, yU(i + 1)), W(i, yU(i)), face, KIND.wall[1]);
      for (const h of [0.5, hR]) M.steel.beam(W(i, yU(i) + h), W(i + 1, yU(i + 1) + h), h === hR ? 0.07 : 0.04, KIND.rail[1]);
      if (!(i % 2)) M.steel.beam(W(i, yU(i)), W(i, yU(i) + hR), 0.05, KIND.rail[1]);
      if (us[i] < 0.2 && us[i + 1] >= 0.2) {
        const c = W(i, 0), b = W(i + 1, 0), l = Math.hypot(b[0] - c[0], b[2] - c[2]), X = (s, y) => [c[0] + ((b[0] - c[0]) * s) / l - q0.nx * 0.05, y, c[2] + ((b[2] - c[2]) * s) / l - q0.nz * 0.05], h = Math.min(2.2, yU(i) - yF(i) - 0.25);
        M.conc.flat(X(l / 2 - 0.8, yF(i)), X(l / 2 + 0.8, yF(i)), X(l / 2 + 0.8, yF(i) + h), X(l / 2 - 0.8, yF(i) + h), face, KIND.screen[1]);
      }
      const u = (us[i] + us[i + 1]) / 2, q = g.pointAt(curve, u, 0), out = [q.nx, 0, q.nz], P = (k, d, y) => F(curve, us[k], d, y), T = 1.1;
      M.conc.flat(P(i, 0, yU(i)), P(i + 1, 0, yU(i + 1)), P(i + 1, 0, yU(i + 1) + T), P(i, 0, yU(i) + T), out.map((v) => -v), KIND.wall[1]);
      M.conc.flat(P(i, 0, yU(i) + T), P(i + 1, 0, yU(i + 1) + T), P(i + 1, TH, yU(i + 1) + T), P(i, TH, yU(i) + T), up, KIND.cap[1]);
      M.face.flat(P(i, TH, yU(i) + T), P(i + 1, TH, yU(i + 1) + T), P(i + 1, TH, 0), P(i, TH, 0), out, KIND.facade[1]);
    }
    for (let i = 0; i + 1 < wall.length; i++) {
      const [[a, ya], [b, yb]] = [wall[i], wall[i + 1]], l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (l < 1e-3) continue;
      const q = g.pointAt('infield', mix(infield, e, (i + 0.5) / (wall.length - 1)), 0), inn = [-q.nx, 0, -q.nz], B = (p, y) => [p[0] + q.nx * TH, y, p[2] + q.nz * TH], [ua, ub] = [i, i + 1].map((k) => (k * l) / PERIOD.pad);
      M.fence.flat(a, b, lift(b, yb), lift(a, ya), inn, gray(1), [[ua, 0], [ub, 0], [ub, 1], [ua, 1]]);
      M.conc.flat(lift(a, ya), lift(b, yb), B(b, yb), B(a, ya), up, KIND.parapet[1]);
      M.conc.flat(B(a, y0 - 0.1), B(b, y0 - 0.1), B(b, yb), B(a, ya), [q.nx, 0, q.nz], KIND.wall[1]);
      if (e && pe.screen) M.face.flat(B(a, ya), B(b, yb), B(b, yb + (SCREEN * (i + 1)) / (wall.length - 1)), B(a, ya + (SCREEN * i) / (wall.length - 1)), inn, color(pe.screen));
    }
    if (pe.wall && !fill) endWall(lowest, infield, e ? 1 : -1, color(pe.wall), pe.rail && color(pe.rail));
    const a = F('infield', e, 0, 0), b = F('outfield', e, 0, 0), l = Math.hypot(b[0] - a[0], b[2] - a[2]), ux = (b[0] - a[0]) / l, uz = (b[2] - a[2]) / l, sd = Math.sign(uz * a[0] - ux * a[2]); // 폴 옆 가로 토막과 그 그라운드 쪽
    const inn = [-uz * sd, 0, ux * sd], D = (k, y) => [a[0] + ux * (l / 2 + k) + inn[0] * 0.04, y, a[2] + uz * (l / 2 + k) + inn[2] * 0.04];
    if (pe.door) M.conc.flat(D(-0.8, 0.05), D(0.8, 0.05), D(0.8, 2.3), D(-0.8, 2.3), inn, KIND.screen[1]);
    if (pe.hut && e) { // 뒤 통로 위의 앞이 트인 매점: 얇은 지붕 · 기둥 넷 · 낮은 판매대 · 어두운 안쪽
      const q = g.pointAt(curve, 0.55, -4), yaw = Math.atan2(q.nx, q.nz), P = (s, d, y) => [q.x + q.nz * s + q.nx * d, yB + y, q.z - q.nx * s + q.nz * d], box = (d, y, hx, hy, hz, col) => M.face.box(...P(0, d, y), hx, hy, hz, yaw, col);
      box(1.1, 1.4, 4.4, 1.4, 1.2, HUT);
      box(-0.3, 2.9, 4.9, 0.12, 2.9, HUT);
      box(-1.6, 0.5, 3.8, 0.5, 0.12, KIND.end[1]);
      for (const s of [-4.5, -1.5, 1.5, 4.5]) M.steel.beam(P(s, -2.8, 0), P(s, -2.8, 2.8), 0.16, KIND.rail[1]);
    }
  }
  // ---- 구장마다 실물에서 가장 눈에 띄는 구조물(평가서 7). 실물 사진으로 확인한 것만 ----
  let roofRet = null; // 고유 지붕을 전체 보기에서 걷는 정도(0 덮음 ~ 1 걷음) — update 가 domeK 를 따라 움직인다
  const landmarks = {
    // 광주: 내야 위층 전체를 덮는 넓은 흰 지붕 막이 말굽을 따라 한 몸으로 이어지고, 양 끝 40m 에서 서서히 솟아(0→18m) 뾰족한 뿔로 끝난다.
    // 안쪽 끝은 흰 테, 바깥 면은 짙은 띠, 8m 마다 어두운 갈빗대(항공 사진). 기존 유리 지붕 바로 위에 불투명 막을 덮는다.
    // 전체 보기에서는 위층 좌석을 고를 수 있게 막을 바깥 테 쪽으로 85% 걷는다(돔 껍질과 같은 생각 — 꼭짓점을 aDir 만큼 바깥으로 민다). 솟은 뿔도 그만큼 눕힌다 — 걷어서 가늘어진 채 서 있으면 철사로 읽힌다
    gwangju() {
      const tier = g.tiers.find((t) => t.canopy && t.curve === 'infield');
      if (!tier) return;
      const cn = tier.canopy, curve = tier.curve, roofY = cn.y + ROOF_LIFT, D0 = cn.d[0] - 0.35, D1 = isOuter(tier) ? tier.back.d + RIM : cn.d[1];
      const ts = tSamples(g, curve, cn.t[0], cn.t[1], D0, 2), sl = [0];
      for (let k = 1; k < ts.length; k++) { const a = g.pointAt(curve, ts[k - 1], D0), b = g.pointAt(curve, ts[k], D0); sl.push(sl[k - 1] + Math.hypot(b.x - a.x, b.z - a.z)); }
      const total = sl[sl.length - 1], sm = THREE.MathUtils.smoothstep, HORN = 40;
      // 단면 k: 안쪽 끝 dIn · 바깥 끝 dOut · 윗면 yT · 밑면 yB(유리 지붕 바로 위 두께 0.45m 판). 끝 55m 부터 폭이 먼저 좁아지고(85%), 끝 40m 에서 판이 통째로 18m 까지 휘어 올라
      // 뿔이 된다 — 밑을 채운 덩어리는 좌석 시야에서 흰 벽·상자로 읽혔다. 끝 15m 는 경기장 쪽으로 감긴다
      const sec = ts.map((t, k) => {
        const e = Math.min(sl[k], total - sl[k]), h = 1 - sm(e, 0, HORN), hn = 1 - sm(e, 10, 55), curl = 5 * (1 - sm(e, 0, 15)), w = D1 - D0;
        const dIn = D0 + w * (0.85 * hn + 0.13 * (1 - sm(e, 0, 6))) - curl, dOut = D1 - curl * 0.6, L = 18 * h * h * (3 - 2 * h);
        return { t, s: sl[k], L, dIn, dInT: dIn, dOut, yT: roofY + 0.6 + L, yB: roofY + 0.15 + L };
      });
      const WHITE = color('#c4c9d2'), BAND = color('#1c2436');
      // 면 하나: 단면마다 두 점(across 0 바깥 ~ 1 안쪽)을 잇는 띠. 법선은 곡면대로(computeVertexNormals)
      const surface = (pick, col) => {
        const pos = [], dir = [], aS = [], idx = [];
        for (const c of sec) {
          const o = g.pointAt(curve, c.t, c.dOut), i = g.pointAt(curve, c.t, c.dIn);
          for (const [d, y, across] of pick(c)) {
            const q = g.pointAt(curve, c.t, d);
            pos.push(q.x, y, q.z);
            dir.push((o.x - i.x) * 0.85, -c.L, (o.z - i.z) * 0.85);
            aS.push(c.s, across);
          }
        }
        for (let k = 0; k + 1 < sec.length; k++) idx.push(2 * k, 2 * k + 2, 2 * k + 1, 2 * k + 1, 2 * k + 2, 2 * k + 3);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3));
        geo.setAttribute('aS', new THREE.Float32BufferAttribute(aS, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: pos.length / 3 }, () => [col.r, col.g, col.b]).flat(), 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        return geo.toNonIndexed();
      };
      // 끝면(뿔 끝): 마지막 단면의 네 점
      const cap = (c) => {
        const P = (d, y) => { const q = g.pointAt(curve, c.t, d); return [q.x, y, q.z]; }, o = g.pointAt(curve, c.t, c.dOut), i = g.pointAt(curve, c.t, c.dIn);
        const v = [P(c.dIn, c.yB - 0.4), P(c.dOut, c.yB), P(c.dOut, c.yT), P(c.dIn, c.yB - 0.4), P(c.dOut, c.yT), P(c.dInT, c.yT)], across = [1, 0, 0, 1, 0, 1];
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3));
        geo.setAttribute('aDir', new THREE.Float32BufferAttribute(v.map(() => [(o.x - i.x) * 0.85, -c.L, (o.z - i.z) * 0.85]).flat(), 3));
        geo.setAttribute('aS', new THREE.Float32BufferAttribute(across.map((a) => [c.s, a]).flat(), 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(v.map(() => [WHITE.r, WHITE.g, WHITE.b]).flat(), 3));
        geo.computeVertexNormals();
        return geo;
      };
      const geo = mergeGeometries([
        surface((c) => [[c.dOut, c.yT, 0], [c.dInT, c.yT, 1]], WHITE), // 윗면
        surface((c) => [[c.dOut, c.yB, 0], [c.dIn, c.yB, 1]], WHITE), // 밑면(경기장 빛을 받는 쪽)
        surface((c) => [[c.dIn, c.yB - 0.4, 1], [c.dInT, c.yT, 1]], WHITE), // 안쪽 흰 테(판 두께 + 아래로 0.4m)
        surface((c) => [[c.dOut, c.yB, 0], [c.dOut, c.yT, 0]], BAND), // 바깥 짙은 띠
        cap(sec[0]), cap(sec[sec.length - 1]),
      ]);
      roofRet = { value: 1 };
      const mat = standard({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uRet = roofRet;
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec3 aDir;\nattribute vec2 aS;\nuniform float uRet;\nvarying vec2 vS;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += aDir * uRet * vec3(aS.y, 1.0, aS.y);\nvS = aS;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vS;')
          // 갈빗대: 8m 마다 폭 0.5m 의 어두운 선(화소보다 가늘어지면 평균으로 풀린다)
          .replace('#include <color_fragment>', `#include <color_fragment>
float rd = abs(fract(vS.x / 8.0 + 0.5) - 0.5) * 8.0, rw = fwidth(vS.x);
diffuseColor.rgb *= 1.0 - 0.5 * (1.0 - smoothstep(0.25 - rw, 0.25 + rw, rd)) * (1.0 - smoothstep(0.3, 1.2, rw));`);
      };
      roles.set(mat, 'canopy');
      const mesh = solid(geo, mat, false); // 그림자는 내지 않는다 — 전체 보기에서 걷은 막의 그림자가 좌석에 남는다
      mesh.userData.noAO = true;
    },
  };
  landmarks[model.id]?.();
  const plainSlope = (l, kind, yFront, into = M) => {
    const dark = into === M && kind === 'screen', segs = [], col = dark ? KIND.deck[1] : into === M ? undefined : gray(0.007); // dark: 다른 구장의 중견수 뒤 판 — 빛을 받지 않는 고른 어두운 색(칠은 탑 빛에 회색 판으로 뜬다). 잠실 백스크린의 검은 칠: 사진(2017)에서 잔디 밝기의 0.1 배
    let cur = [l.d[0] - 0.3, 0];
    const to = (d, y, k) => { segs.push({ a: cur, b: [d, y], kind: dark ? 'strip' : k, col: dark || k === 'screen' ? col : undefined }); cur = [d, y]; };
    to(cur[0], yFront, 'wall');
    to(l.d[0], yFront, 'cap');
    to(l.d[0], l.y[0], 'riser');
    to(l.d[1], l.y[1], kind);
    if (kind !== 'lawn') to(l.d[1], l.y[1] + 1.3, into === M ? 'wall' : 'screen'); // 잠실 백스크린: 마지막 열 뒤에서 전광판 틀 밑까지 검게 선다
    if (kind !== 'lawn') to(l.d[1] + 0.5, l.y[1] + 1.3, into === M ? 'cap' : 'screen');
    else to(l.d[1] + 0.5, l.y[1], kind);
    to(l.d[1] + 0.5, 0, 'wall');
    sweep(into, g, l.curve, tSamples(g, l.curve, l.t[0], l.t[1], l.d[1], 2), segs);
    // 잔디 언덕의 양옆은 벽으로 자르지 않고 땅까지 흘러내린다 — 액자에 끼운 판으로 읽히지 않게. 이웃 스탠드에 닿는 쪽은 그 밑으로 들어간다
    if (kind === 'lawn') {
      for (const [t, k] of [[l.t[0], -1], [l.t[1], 1]]) {
        const q = g.pointAt(l.curve, t, l.d[1]), e = [-q.nz * k, 0, q.nx * k], P = (d, y, out) => { const p = F(l.curve, t, d, y); return [p[0] + e[0] * out, y, p[2] + e[2] * out]; };
        const up = [e[0], 1, e[2]], a = P(l.d[0], l.y[0], 0), b = P(l.d[1] + 0.5, l.y[1], 0);
        into.conc.flat(a, b, P(l.d[1] + 0.5, 0, l.y[1] * 1.3), P(l.d[0], 0, l.y[0] * 1.3), up, KIND.lawn[1]);
      }
      return;
    }
    endCap(into, g, l.curve, l.t[0], -1, segs, col);
    endCap(into, g, l.curve, l.t[1], 1, segs, col);
  };
  for (const l of g.lawns) plainSlope(l, 'lawn', l.y[0] + 0.3);
  if (g.backscreen) {
    const b = g.backscreen;
    plainSlope({ curve: 'outfield', t: b.t, d: [b.d[0] + 0.3, b.d[1]], y: [3, b.y] }, 'screen', 3, jamsil ? { ...M, conc: BK, face: BK } : M);
  }
  // 더그아웃: 모델 자리(앞선 아래)에서 지붕을 그라운드 쪽으로 1.9m 내민 열린 칸 — 지붕 판(윗면 · 앞 띠 · 밑면), 안쪽의 어두운 바닥과 뒷벽, 긴 벤치,
  // 앞쪽 기댐 난간(0.92m)과 2.5m 마다 지붕 기둥. 앞을 막지 않아 낮은 자리에서는 지붕 밑 안이 들여다보인다(실제는 바닥이 그라운드보다 1m 낮다 — 그라운드 판을 뚫지 않고 어두운 바닥으로 대신한다)
  // 지붕을 0.5m 올리고(잠실 사진: 밑면이 그라운드에서 2.1m — 앞줄 앞을 가리지 않는 만큼만) 지붕 · 안쪽을 짙은 남색으로 칠한다. 앞 테 · 형광등 · 난간 · 긴 의자는 모형. 뒷벽은 앞벽 완충재(0.275)보다 앞에 세운다
  const dugUp = 0.5, dugBack = 0.2, DG = { ...M, conc: BK, steel: BK, face: BK }, [dugIn, dugRoof] = [color('#0c1220'), color('#141b2e')];
  for (const dg of g.dugouts) {
    const ts = tSamples(g, 'infield', dg.t[0], dg.t[1], -1.9, 1);
    sweep(DG, g, 'infield', ts, [
      { a: [-1.9, 0.01], b: [0.3, 0.01], kind: 'dugout' },
      { a: [dugBack, 0], b: [dugBack, 0.95 + dugUp], kind: 'box', col: dugIn },
      { a: [0.3, 0.95 + dugUp], b: [-1.9, 0.95 + dugUp], kind: 'roofUnder', col: dugIn },
      { a: [-1.9, 0.95 + dugUp], b: [-1.9, 1.2 + dugUp], kind: 'cap', col: dugRoof },
      ...(kit ? [] : [{ a: [-0.15, 0], b: [-0.15, 0.42], kind: 'box' }, ...rect(0.05, 0.44, 0.42, 0.05, 'slab'), ...rect(-1.8, 0.92, 0.06, 0.06, 'rail')]),
    ]);
    // 지붕 윗면(잠실 2016 해 질 녘 사진): 푸른 기 도는 회색 판을 두 줄로 잇고 이음매가 옅게 밝다. 색조는 같은 사진의 앞벽 콘크리트에 견주어 재고, 밤의 탑 빛 아래에서 희게 뜨지 않게 절반 안팎으로 낮춘다. 이음매는 겹쳐 얹지 않고 면을 나눈다 — 먼 자리에서 깜빡이지 않게
    {
      const rt = tSamples(g, 'infield', dg.t[0], dg.t[1], -0.8, 2.5), e = (0.03 * (rt[1] - rt[0])) / 2.5, y = 1.2 + dugUp, sheet = [0.58, 0.5, 0.63, 0.54, 0.46].map((k) => new THREE.Color(0.117, 0.133, 0.146).multiplyScalar(k)), seam = new THREE.Color(0.1, 0.108, 0.112), on = (k) => (k % 2 ? seam : sheet[(k / 2) % 5]); // 판마다 바랜 정도가 다르다
      sweep(DG, g, 'infield', rt.flatMap((t, i) => (i && i < rt.length - 1 ? [t - e, t + e] : [t])), [{ a: [-1.9, y], b: [-0.83, y], kind: 'wall', on }, { a: [-0.83, y], b: [-0.77, y], kind: 'wall', col: seam }, { a: [-0.77, y], b: [0.3, y], kind: 'wall', on }]);
      for (const t of rt.slice(1, -1)) { const [a, b] = [-1.88, 0.28].map((d) => g.pointAt('infield', t, d)); BK.beam([a.x, y + 0.012, a.z], [b.x, y + 0.012, b.z], 0.05, seam); } // 이음매를 누르는 쇠
    }
    if (!kit) for (let k = 0; k < ts.length; k += 3) { const q = g.pointAt('infield', ts[k], -1.82); M.steel.beam([q.x, 0, q.z], [q.x, 0.95 + dugUp, q.z], 0.07, KIND.rail[1]); }
    // 천장 형광등(지붕 밑 가운데 줄, 차가운 흰빛)과 그 빛이 뒷벽·벤치에 떨어진 자국(3m 마다 옅은 빛 웅덩이) — 밤 더그아웃은 안이 밝은 띠로 보인다
    if (!real) sweep(M, g, 'infield', ts, [{ a: [-0.6, 0.94 + dugUp], b: [-0.75, 0.94 + dugUp], kind: 'strip', col: new THREE.Color(1.05, 1.15, 1.25) }]);
    for (let k = 0; k + 3 < ts.length; k += 3) {
      const A = (i, d, y) => F('infield', ts[k + i], d + dugBack - 0.3, y), q = g.pointAt('infield', ts[k], 0);
      M.dpool.flat(A(0, 0.27, 0), A(3, 0.27, 0), A(3, 0.27, 0.93), A(0, 0.27, 0.93), [-q.nx, 0, -q.nz], gray(0.22), [[0, -0.2], [1, -0.2], [1, 1.0], [0, 1.0]]);
    }
    // 두 끝은 막지 않는다(잠실 2015 · 2017 · 2018 사진): 얇은 지붕 밑이 트여 안이 들여다보이고, 허리 높이 완충 벽 두 토막 위에 틀을 두른 그물이 선다. 앞 난간은 모서리 기둥에서 끝난다
    for (const [t, way] of [[dg.t[0], -1], [dg.t[1], 1]]) {
      const q = g.pointAt('infield', t, 0), top = 0.95 + dugUp, P = (d, y, side) => { const p = g.pointAt('infield', t, d); return [p.x - q.nz * side * way * turn, y, p.z + q.nx * side * way * turn]; };
      const a = g.pointAt('infield', Math.max(0, t - 1e-3), 0), b = g.pointAt('infield', Math.min(1, t + 1e-3), 0), turn = Math.sign((b.z - a.z) * q.nx - (b.x - a.x) * q.nz) || 1; // side + 가 더그아웃 바깥쪽
      const slab = (d0, d1, y0, y1, s0, s1, col) => BK.prism(P, [[d0, y0], [d1, y0], [d1, y1], [d0, y1]], s0, s1, col), post = color('#0f141f');
      const soft = (d0, d1, y0, y1, s0, s1, col, r) => BK.prism(P, [[d0, y0], [d1, y0], [d1, y1], [d0, y1]], s0, s1, col, r), roll = (d0, d1, r, col) => BK.prism((side, y, d) => P(d, y, side), Array.from({ length: 8 }, (_, k) => [-0.07 + r * Math.cos((k + 0.5) * Math.PI / 4), 0.9 + r * Math.sin((k + 0.5) * Math.PI / 4)]), d0, d1, col, 0.02);
      // 처마: 지붕 판이 옆판보다 12cm 나오고 끝에 물끊기 쇠를 둘렀다
      slab(-1.9, 0.3, top, 1.15 + dugUp, -0.02, 0.02, dugRoof);
      slab(-1.9, 0.3, 1.14 + dugUp, 1.2 + dugUp, 0, 0.12, dugRoof);
      soft(-1.98, 0.3, 1.13 + dugUp, 1.235 + dugUp, 0.1, 0.14, color('#383c44'), 0.012);
      // 허리 높이 완충 벽: 콘크리트 턱 위에 위아래 두 칸으로 누빈 완충재, 위에는 띠로 묶은 둥근 덮개
      slab(-1.9, 0.24, 0, 0.12, -0.17, 0.03, color('#30343c'));
      for (const [d0, d1] of [[-1.7, -0.75], [-0.73, 0.22]]) for (const [y0, y1] of [[0.12, 0.47], [0.475, 0.84]]) soft(d0, d1, y0, y1, -0.14, 0, color('#1b2540'), 0.03);
      roll(-1.72, 0.22, 0.085, color('#22304f'));
      for (let d = -1.5; d < 0.2; d += 0.41) roll(d, d + 0.045, 0.092, post);
      soft(-1.89, -1.71, 0, 0.985, -0.14, 0.04, post, 0.025); // 난간의 굵은 덮개가 여기서 끝난다
      for (let k = 0; k < 4; k++) { const y = 0.2 + 0.085 * k; BK.flat(P(-1.86, y, 0.043), P(-1.74, y + 0.07, 0.043), P(-1.74, y + 0.11, 0.043), P(-1.86, y + 0.04, 0.043), P(0, 0, 1).map((v, i) => v - P(0, 0, 0)[i]), color('#8c1f2a')); } // 모서리 기둥의 빗금
      for (const d of [-1.84, -0.76]) slab(d, d + 0.06, 0.92, top, -0.1, -0.04, post);
      // 안쪽: 난간에 세워 둔 방망이(밤 경기 사진)와 뒷벽의 헬멧 선반(자리와 크기는 사진으로 확인하지 못한 짐작)
      for (const y of [0.93, 1.2]) slab(-0.02, dugBack, y, y + 0.02, -2.5, -0.5, color('#3a3f49'));
      for (let k = 0; k < 7; k++) { soft(0, 0.18, 0.95, 1.11, -0.85 - 0.26 * k, -0.65 - 0.26 * k, k % 3 ? color('#2a2f3c') : color('#6e1a22'), 0.045); if (k < 5) BK.beam(P(-1.5, 0, -0.7 - 0.17 * k), P(-1.7, 0.84, -0.72 - 0.17 * k), 0.045, color(k % 2 ? '#2b2422' : '#7a5a34')); }
      slab(-1.8, 0.2, top - 0.06, top, -0.1, -0.04, post);
      M.net.flat(P(-1.8, 0.92, -0.07), P(0.2, 0.92, -0.07), P(0.2, top, -0.07), P(-1.8, top, -0.07), P(0, 0, 1).map((v, i) => v - P(0, 0, 0)[i]), gray(0.5), [[0, 0], [2 / PERIOD.net, 0], [2 / PERIOD.net, (top - 0.92) / PERIOD.net], [0, (top - 0.92) / PERIOD.net]]);
    }
  }
  const { lamp: tube, ...edge } = kit?.dugout_edge ?? {}; // 형광등 모형은 잠실에만: 다른 구장은 위의 빛나는 띠를 쓴다(셰이더 하나를 아낀다)
  if (kit) group.add(kitDugout(real ? kit : { ...kit, dugout_edge: edge }, g, dugUp, { ...kitMats, steel: kitMats.trim, steel_dark: kitMats.cover, rubber: kitMats.cover })); // 지붕 앞 테는 어두운 은색 — 철골 색이면 앞줄에서 번짐 문턱의 세 배로 탄다
  // 홈 뒤 그물: 가장 앞 내야 층의 앞벽 위, 양쪽 더그아웃 사이(잠실은 더그아웃의 홈 쪽 끝까지). 5cm 눈의 옅은 그물 면(높이 5.5m) + 양 끝 기둥(사이 기둥은 좌석 시야를 세로로 가르고, 맨 위 줄은 하늘을 가른다 — 둘 다 두지 않는다)
  const SILVER = color('#aeb6c4'); // 그물 줄·기둥: 조명을 받는 은회색(검은 줄은 하늘에 걸린 전선으로 읽혔다)
  if (lowest && g.dugouts.length) {
    const fw = lowest.bands[0].d[0] - 0.3, y0 = lowest.bands[0].y[0] + 0.75, NH = 5.5;
    // 끝 기둥은 통로에 선다(잠실은 더그아웃의 홈 쪽 끝, 2017 · 2018 사진. 다른 구장은 바깥 끝). 좌석 앞에 세우면 그 앞줄 화면의 40% 를 덮는다
    const aisle = (t) => lowest.bands[0].aisles.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a)), [d0, d1] = g.dugouts;
    const t0 = aisle(jamsil ? d0.t[1] : Math.min(...g.dugouts.map((d) => d.t[0])));
    const t1 = aisle(jamsil ? d1.t[0] : Math.max(...g.dugouts.map((d) => d.t[1])));
    if (t1 > t0) {
      const ts = tSamples(g, 'infield', t0, t1, fw, 2), netD = kit ? fw + 0.05 : fw - 0.06; // 모형 기둥은 난간 벽 가운데에 서고 그물은 그 앞면에 붙는다
      sweep(M, g, 'infield', ts, [{ a: [netD, y0], b: [netD, y0 + NH], kind: 'net', v: [0, NH / PERIOD.net] }]); // 맨 위 줄은 두지 않는다 — 1열에서 밝은 하늘을 끝에서 끝까지 가르는 선만 남았다
      if (real) group.add(kitNet(kit, g, lowest, ts, kitMats));
      else for (const k of [0, ts.length - 1]) { const q = g.pointAt('infield', ts[k], kit ? fw + 0.15 : fw - 0.1); M.steel.beam([q.x, y0 - 0.3, q.z], [q.x, y0 + NH + 0.1, q.z], kit ? 0.07 : 0.05, kit ? color('#1d2430') : SILVER); } // 다른 구장은 기둥의 모양과 자리를 사진으로 확인하지 못했다 — 사다리 달린 굵은 기둥으로 옆자리의 홈 쪽을 가리지 않는다
    }
  }
  // 불펜(파울 지역, 폴 가까이 — 마운드 둘은 그라운드 그림에 있다): 파울선에서 1.4m 바깥에 1.6m 그물 울타리(4m 마다 기둥, 위 난간)
  // 잠실은 PEN 자리에 그라운드 쪽과 더그아웃 쪽을 그물 울타리로, 외야 쪽 끝을 남색 완충 벽으로 막고 앞벽에 긴 의자를 붙인다. 더그아웃과 불펜 사이(사진기자석) 앞도 울타리로 잇는다. 토막 = [along, off, along, off]
  for (const k of [-1, 1]) {
    const ux = k * Math.SQRT1_2, uz = -Math.SQRT1_2, nx = k * Math.SQRT1_2, nz = Math.SQRT1_2; // 파울선 방향 · 바깥(파울 쪽)
    const P = (along, off, y) => [ux * along + nx * off, y, uz * along + nz * off], { a: [a0, a1], off, wall, gate } = PEN;
    for (const [a, o, b, e] of jamsil ? [[a0, off, a1, off], [a0, off, a0, wall[0]], [...gate, a0, off]] : [[56, 1.4, 76, 1.4]]) {
      const L = Math.hypot(b - a, e - o), U = (b - a) / L, V = (e - o) / L;
      M.net.flat(P(a, o, 0), P(b, e, 0), P(b, e, 1.6), P(a, o, 1.6), [V * ux - U * nx, 0, V * uz - U * nz], gray(0.5), [[0, 0], [L / PERIOD.net, 0], [L / PERIOD.net, 1.6 / PERIOD.net], [0, 1.6 / PERIOD.net]]);
      if (real) continue;
      M.steel.beam(P(a, o, 1.6), P(b, e, 1.6), 0.06, KIND.rail[1]);
      for (let s = 0; s <= L; s += 4) M.steel.beam(P(a + U * s, o + V * s, 0), P(a + U * s, o + V * s, 1.62), 0.07, KIND.rail[1]);
    }
    if (!jamsil) continue;
    // 울타리의 굵은 위 덮개는 덮개 씌운 기둥에서 끝나고 꺾인다(2015 불펜 · 2022 더그아웃 사진) — 토막의 기둥은 끝에서 0.7m 안쪽이라 관 끝이 떠 보였다
    if (real) for (const [a, o, b, e] of [[...gate, a0, off], [a0, off, a1, off], [a0, off + 4, a0, wall[0]]]) { const c = P(a, o, 0), n = P(b, e, 0), yaw = Math.atan2(-(n[2] - c[2]), n[0] - c[0]); BK.box(c[0], 0.47, c[2], 0.045, 0.47, 0.045, yaw, color('#0f141f')); BK.box(c[0], 1.285, c[2], 0.1, 0.345, 0.1, yaw, color('#1b2540')); }
    // 울타리와 벽 사이의 문(2015 불펜 사진: 남색 틀에 가림막): 위아래 가로대 · 아래 가림막 · 벽 쪽 틀. 울타리 쪽은 위의 덮개 씌운 기둥이 받친다
    if (real) {
      const mid = (off + 4 + wall[0]) / 2, half = (wall[0] - off - 4) / 2;
      for (const [o, y, hx, hy, hz] of [[mid, 0.1, half, 0.025, 0.02], [mid, 0.59, half, 0.39, 0.004], [mid, 1.585, half, 0.03, 0.03], [wall[0] - 0.04, 0.8, 0.03, 0.8, 0.03]]) BK.box(...P(a0, o, y), hx, hy, hz, Math.atan2(-nz, nx), color('#1a2233'));
    }
    const w = wall[1] - off, T = 0.12, uv = [[0, 0], [w / PERIOD.pad, 0], [w / PERIOD.pad, 1], [0, 1]];
    for (const [a, s] of [[a1 - T, -1], [a1 + T, 1]]) M.fence.flat(P(a, off, 0), P(a, wall[1], 0), P(a, wall[1], 1.62), P(a, off, 1.62), [s * ux, 0, s * uz], gray(0.4), uv);
    M.fence.flat(P(a1 - T, off, 1.62), P(a1 - T, wall[1], 1.62), P(a1 + T, wall[1], 1.62), P(a1 + T, off, 1.62), [0, 1, 0], gray(0.4), uv);
    M.fence.flat(P(a1 - T, off, 0), P(a1 + T, off, 0), P(a1 + T, off, 1.62), P(a1 - T, off, 1.62), [-nx, 0, -nz], gray(0.4), [[0.1, 0], [0.105, 0], [0.105, 1], [0.1, 1]]);
    M.ad.flat(P(a1 - T - 0.02, off + 0.12, 0.62), P(a1 - T - 0.02, wall[1] - 0.12, 0.62), P(a1 - T - 0.02, wall[1] - 0.12, 1.25), P(a1 - T - 0.02, off + 0.12, 1.25), [-ux, 0, -uz], gray(1), [[k < 0 ? 0.5 : 0, 0.5], [k < 0 ? 0 : 0.5, 0.5], [k < 0 ? 0 : 0.5, 0.75], [k < 0 ? 0.5 : 0, 0.75]]); // 끝 벽의 글자(해 질 녘 사진) — 홈에서 보면 3루는 울타리가 오른쪽, 1루는 왼쪽
    BK.beam(P(a1, off, 1.66), P(a1, wall[1], 1.66), 0.16, color('#1b2540'));
    const tilt = (wall[1] - wall[0]) / (a1 - a0), mid = 35, at = wall[0] + tilt * (mid - a0) - 0.2, yaw = Math.atan2(-(uz + tilt * nz), ux + tilt * nx); // 앞벽은 외야 쪽으로 갈수록 파울선에 다가온다
    for (const [da, y, hx, hy, hz] of [[0, 0.44, 2.5, 0.025, 0.18], [-2.2, 0.21, 0.04, 0.21, 0.15], [0, 0.21, 0.04, 0.21, 0.15], [2.2, 0.21, 0.04, 0.21, 0.15]]) { const c = P(mid + da, at + tilt * da, y); M.steel.box(c[0], c[1], c[2], hx, hy, hz, yaw, KIND.rail[1]); }
  }

  // ---- 땅·광장: 땅은 거의 검은 남색 한 장(지평선까지 — 그림 밖은 가장자리 색이 이어진다). 둘레의 길 · 주차장 · 숲은 jamsil-around.js 와 town-around.js 가 그린다.
  //      광장에는 조명탑 빛이 닿지 않으므로 포장 밝기·웅덩이·출입문 빛·경기장 그림자를 모두 발광 지도 한 장에 그린다 ----
  const lampPts = []; // 가로등 머리 자리(돔 외피가 이 빛을 받는다)
  let far = null; // 잠실의 먼 땅
  {
    const R = 380, BIG = 6500, N = low ? 1024 : 2048;
    const [pv, c0] = canvas2d(N, N), rl = random(57);
    let c = c0; // 지금 칠하는 그림
    const trace = (off) => { c.beginPath(); for (let i = 0; i < NA; i++) { const p = round(i, off); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); } c.closePath(); };
    c.setTransform(N / (2 * R), 0, 0, N / (2 * R), ((R - center[0]) * N) / (2 * R), ((R - center[2]) * N) / (2 * R));
    c.fillStyle = '#050a1b'; // 불빛이 없는 땅도 완전한 검정이 아니라 아주 어두운 남색
    c.fillRect(center[0] - R, center[2] - R, 2 * R, 2 * R);
    const pool = (px, pz, r, rgb, a) => {
      const gr = c.createRadialGradient(px, pz, 0, px, pz, r);
      gr.addColorStop(0, `rgba(${rgb},${a})`);
      gr.addColorStop(0.45, `rgba(${rgb},${a * 0.45})`);
      gr.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = gr;
      c.fillRect(px - r, pz - r, 2 * r, 2 * r);
    };
    const clump = (trees, u, off) => { for (let k = 0; k < 3; k++) { const p = round(u + (k - 1) * 0.9 + 0.5 * rl(), off + 5 * (rl() - 0.5)); trees.push([p[0], p[1], [3.3, 2.5, 2.9][k] + 0.4 * (rl() - 0.5)]); } };
    // 내야 스탠드 양 끝에서 뒤로 60m 의 광장 테에 나무 줄 — 구역 보기에서 스탠드 끝 옆으로 트인 시선이 닿는 자리라 도시의 밑동을 가린다
    const hedge = (trees) => {
      const ends = g.tiers.filter((t) => t.curve === 'infield').flatMap((t) => t.spans.flat().map((x) => { const q = g.pointAt('infield', x, t.back.d), a = Math.atan2(q.x - center[0], q.z - center[2]); return (a / TAU) * NA; }));
      for (const [u, k] of [[Math.min(...ends), -1], [Math.max(...ends), 1]]) for (let i = 0; i < 5; i++) clump(trees, u + k * (0.7 - 1.8 * i), PLAZA - 4);
    };
    // 실제 둘레(잠실) · 지어낸 거리(나머지 여덟)
    const { lamps: posts, cars, lights, meshes = [], trees } = jamsil ? jamsilAround({ c, rnd: rl, low, R, center, pool, beyond, round, NA, face: M.face, col: KIND.facade[1] }) : townAround({ town, c, low, R, center, pool, beyond, round, NA }), lit = posts.filter((l) => l.on);
    dayU.land = { R, N, cars, posts, draw: (c) => (jamsil ? jamsilAround({ c, rnd: random(57), low, R, center, pool() {}, beyond, round, NA, face: mesher(), col: KIND.facade[1] }) : townAround({ town: townPlan(model.id, random, center, round, NA), c, low, R, center, pool() {}, beyond, round, NA })) }; // 낮의 땅은 같은 길과 주차장을 낮 색으로 한 번 더 그린다
    if (town) {
      hedge(trees);
      const near = low ? [] : trees.filter(([x, z]) => beyond(x, z) < 45);
      meshes.push(...grove(near, trees.filter((t) => !near.includes(t)), posts, rl));
      for (const l of posts) M.steel.beam([l.x, 0, l.z], [l.x, l.h, l.z], 0.09, KIND.dugout[1]);
    }
    lampPts.push(...lit.flatMap((l) => [l.x, l.h + 0.2, l.z]));
    const lampCol = lit.flatMap((l) => l.rgb.map((v) => (v / 255) ** 2.2 * l.on));
    group.add(...meshes);
    dayU.lit = [M.glow.count]; // 스스로 빛나는 메시에서 차와 차의 등이 차지하는 토막 — 낮에는 햇빛을 받는 차로 바꾼다
    carPark(M.glow, cars, lit, beyond);
    // 달리는 차의 전조등과 후미등: 위에서도 보이게 살짝 누인 판
    const eyes = (out, list) => { for (const [x, z, u, v] of list) for (const [d, h, c] of [[2.25, 0.35, HEAD], [-2.25, 0.25, TAIL]]) for (const e of [-0.65, 0.65]) {
      const P = (s, y, o) => [x + u * (d + o) - v * (e + s), y, z + v * (d + o) + u * (e + s)], o = Math.sign(d) * h;
      out.flat(P(-0.22, 0.62, o), P(0.22, 0.62, o), P(0.22, 0.95, -o), P(-0.22, 0.95, -o), [0, 1, 0], c);
    } };
    eyes(M.glow, lights);
    dayU.lit.push(M.glow.count);
    for (const [dx, dz, nx, nz] of doors) { pool(dx + nx * 2.5, dz + nz * 2.5, 4, '255,184,112', 0.55); pool(dx + nx * 4, dz + nz * 4, 8, '255,170,96', 0.22); } // 출입문 안 따뜻한 불빛이 문턱과 앞 바닥에 샌다
    // 경기장이 광장에 드리운 그림자: 달빛이 가는 쪽으로 30m 밀린 윤곽(반대쪽은 건물 안에 묻힌다)을 어둡게 얹는다 — 가로등 빛 속에서도 읽힌다
    c.save();
    c.translate(22, 20);
    c.fillStyle = 'rgba(2,4,10,0.16)';
    for (let off = -4; off >= -16; off -= 3) { trace(off); c.fill(); }
    c.restore();
    // 외벽 유리와 빛줄이 바로 앞 바닥에 번진다(실제 벽 선을 따라 4m 마다, 벽에서 멀수록 옅게. 로비 앞은 따뜻하고 더 밝다). 돔은 1층 유리 띠를 따라
    if (g.dome) for (let i = 0; i < NA; i += 2) wallLit.push([...round(i, 5), false]);
    c.globalCompositeOperation = 'lighter';
    // 구장에서 넘쳐 나온 빛: 벽 밑이 밝고 60m 밖까지 서서히 잦아든다 — 검은 판에 놓인 모형이 아니라 켜진 구장으로 읽힌다
    c.fillStyle = 'rgba(222,208,184,0.012)';
    for (let k = 1; k <= 12; k++) { trace(62 * (k / 12) ** 1.6); c.fill(); }
    for (const [x, z, warm] of wallLit) warm ? pool(x, z, 17, '226,178,112', 0.16) : pool(x, z, 17, '224,206,174', jamsil && z < -70 ? 0.03 : 0.085); // 잠실 외야 뒤는 유리 없는 숲 쪽이다
    c.globalCompositeOperation = 'source-over';
    const pools = texture(pv);
    pools.repeat.set(BIG / R, BIG / R);
    pools.offset.set(0.5 - BIG / R / 2, 0.5 - BIG / R / 2);
    const land = new THREE.Mesh(new THREE.CircleGeometry(BIG, 96).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x0a0e18, emissiveMap: pools, emissive: new THREE.Color(0.72, 0.76, 0.8) }));
    ground = land.material;
    roles.set(ground, 'land');
    land.position.set(center[0], -0.06, center[2]);
    land.receiveShadow = true;
    group.add(land);
    // 잠실의 먼 땅(전체 보기에만): 올림픽로가 다리로 탄천을 건너 화면 끝까지 이어지게 640m 까지 한 장 더 그려, 좁은 그림이 어두워지기 전(277~304m)에 바꿔 잇는다
    if (jamsil) {
      const W = 640, n = low ? 640 : 2048, [cv, x] = canvas2d(n, n), k = n / (2 * W), out = mesher(), all = [center[0] - W, center[2] - W, 2 * W, 2 * W];
      x.setTransform(k, 0, 0, k, (W - center[0]) * k, (W - center[2]) * k);
      x.fillStyle = '#12151a'; x.fillRect(...all);
      x.fillRect = () => {}; dayU.land.draw(x); delete x.fillRect; // 네모(바탕 · 가장자리 어둠)는 좁은 그림의 크기라 건너뛴다
      c = x;
      const run = jamsilBeyond({ c, rnd: random(59), R, W, center, pool, lamps: posts, lights });
      const edge = c.createRadialGradient(center[0], center[2], W * 0.86, center[0], center[2], W * 0.985); edge.addColorStop(0, 'rgba(5,10,27,0)'); edge.addColorStop(1, 'rgba(5,10,27,1)'); c.fillStyle = edge; c.fillRect(...all);
      carPark(out, run.cars, lit, beyond);
      eyes(out, run.lights);
      far = { on: { value: 1 }, geo: out.geometry(), cars: null };
      const map = texture(cv);
      owned.push(map);
      ground.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, { uFar: far.on, uWide: { value: map } });
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFar;\nuniform sampler2D uWide;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (uFar > 0.0) {
  vec2 at = vEmissiveMapUv - 0.5;
  totalEmissiveRadiance = mix(totalEmissiveRadiance, emissive * texture2D(uWide, 0.5 + at * ${(R / W).toFixed(5)}).rgb, uFar * smoothstep(0.73, 0.8, 2.0 * length(at)));
}`);
      };
    }
    // 램프 머리: 작고 또렷한 점(번짐은 점 지름의 두 배 안)
    const heads = glowPoints(lampPts, 5, new THREE.Color(1.5, 1.6, 1.85).multiplyScalar(2), glowTex);
    heads.geometry.setAttribute('color', new THREE.Float32BufferAttribute(lampCol, 3));
    heads.material.vertexColors = true;
    group.add(heads);
  }

  // 광장 가로등이 면에 주는 빛을 꼭짓점마다 구해 aPlaza 로 둔다: Σ n·l / (d² + 9)(60m 밖은 뺀다) + more(x, y, z, nx, ny, nz)(다른 등 몫). 돔 외피와 스탠드 외벽이 쓴다
  const plazaLit = (geo, more) => {
    const P = geo.attributes.position, Nn = geo.attributes.normal, lit = new Float32Array(P.count);
    for (let v = 0; v < P.count; v++) {
      const x = P.getX(v), y = P.getY(v), z = P.getZ(v), nx = Nn.getX(v), ny = Nn.getY(v), nz = Nn.getZ(v);
      let e = more ? more(x, y, z, nx, ny, nz) : 0;
      for (let l = 0; l < lampPts.length; l += 3) {
        const dx = lampPts[l] - x, dy = lampPts[l + 1] - y, dz = lampPts[l + 2] - z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 3600) continue;
        const c = (dx * nx + dy * ny + dz * nz) / Math.sqrt(d2);
        if (c > 0) e += c / (d2 + 9);
      }
      lit[v] = e;
    }
    geo.setAttribute('aPlaza', new THREE.BufferAttribute(lit, 1));
  };

  if (!(await step(0.4))) return bail();

  // ---- 돔(고척): 불투명한 은색 금속 판 돔 ----
  //   바깥  1층은 안으로 물린 불 켜진 유리 띠와 기둥(높이 BASE), 그 위로 은색 판이 배처럼 부풀어(rimY 에서 가장 넓다) 납작한 지붕으로 이어진다.
  //         판은 가로로 겹친 띠(띠마다 아래 끝이 살짝 들려 빛을 달리 받는다)와 세로 이음, 꼭대기의 밝은 타원 덮개. 금속 반사는 돔 전용 환경 그림(아래쪽 둘레가 광장 빛)에서,
  //         광장 가로등이 외벽 아래쪽을 비추는 빛은 등 자리에서 꼭짓점마다 구해 둔다(aPlaza — 위로 갈수록 멀어져 가라앉는다)
  //   안    천장 막(밝은 회색, 막 이음 격자) + 방사형 주 트러스와 가운데 고리 + 고리 모양 캣워크와 거기 달린 등
  //   전체 보기  껍질·천장·사이 트러스를 같은 식(domeCut)으로 걷어 안의 좌석을 보인다 — 카메라에서 먼 쪽 지붕은 남고, 걷은 자리에도 갈빗대·고리·등은 이어진다. 걷은 테두리는 밝은 단면
  if (g.dome) {
    const { apexY } = g.dome, rimY = g.dome.rimY + 6, OFF = 2, BASE = 9, BULGE = 2.5, SKIN = 3.4, Rm = (i) => softAt(i) + OFF;
    // 바깥 껍질 단면: [반지름(R 에 대한 식), 높이]. 벽(BASE~rimY — rimY 는 모델 값보다 6m 위, 실물은 배 부분이 높이의 절반을 넘는다)은 0.5m 에서 0.5+BULGE 까지 부풀고(그 자리에서 곧게 선다),
    // 지붕은 초타원(지수 3 — 어깨가 둥글고 위가 납작하다)
    const KW = 10, KC = 30, E = 2 / 3;
    const prof = [];
    for (let k = 0; k <= KW; k++) prof.push({ s: 1, d: 0.5 + BULGE * Math.sin((Math.PI / 2) * (k / KW)), y: BASE + ((rimY - BASE) * k) / KW });
    for (let k = 1; k <= KC; k++) {
      const th = (k / KC) * (Math.PI / 2), c = Math.cos(th) ** E;
      prof.push({ s: c, d: (0.5 + BULGE) * c, y: rimY + (apexY - rimY) * Math.sin(th) ** E });
    }
    const at = (i, p, R = Rm(i)) => { const a = (i / NA) * TAU, r = R * p.s + p.d; return [center[0] + Math.sin(a) * r, p.y, center[2] + Math.cos(a) * r]; };
    // 단면 위의 길이(m) — 판 띠·이음을 길이로 매긴다(꼭대기 납작한 곳에서도 띠 간격이 고르다)
    const R0 = Rm(0), arc = [0];
    for (let k = 1; k < prof.length; k++) { const a = at(0, prof[k - 1], R0), b = at(0, prof[k], R0); arc.push(arc[k - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])); }
    const ARC = arc[arc.length - 1];
    // 격자 메시 하나(열 NA+1 × 행 rows) — 감김을 바깥(또는 안)을 보게 맞춘다
    const grid = (rows, pt, uvAt, inward) => {
      const pos = [], uv = [], idx = [];
      for (let k = 0; k < rows; k++) for (let i = 0; i <= NA; i++) { pos.push(...pt(i, k)); uv.push(...uvAt(i, k)); }
      for (let k = 0; k + 1 < rows; k++) for (let i = 0; i < NA; i++) {
        const a = k * (NA + 1) + i, b = a + 1, c = a + NA + 2, d = a + NA + 1;
        idx.push(a, b, c, a, c, d);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const n = geo.attributes.normal, j = NA + 1 + 7; // 둘째 행의 한 점으로 안·밖을 가린다
      if ((n.getX(j) * (pos[j * 3] - center[0]) + n.getZ(j) * (pos[j * 3 + 2] - center[2]) > 0) === !!inward) {
        for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
        geo.setIndex(idx);
        geo.computeVertexNormals();
      }
      return geo;
    };
    const skinGeo = grid(prof.length, (i, k) => at(i, prof[k]), (i, k) => [i / NA, arc[k]]);
    // 외피가 받는 빛(꼭짓점마다 한 번 구해 둔다): 광장 가로등(사방으로, n·l / d²)과 벽 앞 4m 바닥에 6m 마다 묻은 위로 비추는 등(위쪽 원뿔 — 벽을 타고 오르며 옅어진다).
    // 벽 아래쪽이 등 자리마다 밝고 위로 갈수록, 지붕으로 갈수록 가라앉는다
    const ups = [];
    for (let i = 0; i < NA; i += 3) ups.push(at(i + 0.5, { s: 1, d: 4, y: 0.3 }));
    plazaLit(skinGeo, (x, y, z, nx, ny, nz) => {
      let e = 0;
      for (const u of ups) {
        const dx = u[0] - x, dy = u[1] - y, dz = u[2] - z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 3600 || dy > 0) continue;
        const dl = Math.sqrt(d2), c = (dx * nx + dy * ny + dz * nz) / dl, cone = (-dy / dl) ** 3; // 위로 겨눈 등: 곧게 위일수록 세다
        if (c > 0) e += (24 * c * cone) / (d2 + 4);
      }
      return e;
    });
    group.add(glowPoints(ups.flat(), 1.6, new THREE.Color(1.1, 1.12, 1.2), glowTex)); // 바닥에 묻은 위로 비추는 등(작은 점)
    // 안쪽 면: 1층 바닥에서 rimY 까지 곧은 안벽(관중석 뒤), 그 위로 바깥 지붕에서 법선을 따라 SKIN 만큼 안쪽(지붕 트러스 깊이)의 천장 막.
    // 초타원 (A cos^E, H sin^E) 의 바깥 법선은 (H cos^(2-E), A sin^(2-E)) 쪽이다
    const A = R0 + 0.5 + BULGE, Hc = apexY - rimY;
    const inAt = (f, off) => {
      const th = f * (Math.PI / 2), c = Math.cos(th) ** E, nr = Hc * Math.cos(th) ** (2 - E), ny = A * Math.sin(th) ** (2 - E), nl = Math.hypot(nr, ny);
      return { s: c, d: (0.5 + BULGE) * c - (off * nr) / nl, y: rimY + Hc * Math.sin(th) ** E - (off * ny) / nl };
    };
    const inProf = [{ s: 1, d: 0.5 + BULGE - SKIN, y: 0 }, ...Array.from({ length: KC + 1 }, (_, k) => inAt(k / KC, SKIN))];
    const innerGeo = grid(inProf.length, (i, k) => at(i, inProf[k]), (i, k) => [i / NA, inProf[k].y], true); // 천장 무늬는 높이로 매긴다
    // 천장 트러스·캣워크 자리: 천장 막에서 off 만큼 더 안쪽(f 는 rimY 0 → 꼭대기 1)
    const ceilAt = (i, f, off = 0) => at(i, inAt(f, SKIN + off));

    // 자르는 식(전체 보기). 열림 o = max(전체 보기 몫 uOpen, 카메라 높이 몫) — 들어오는 비행에서 모드가 먼저 바뀌어도 카메라가 껍질 밑으로 내려오기 전에는 닫히지 않는다
    // 전체 보기에서 걷는 것은 둘 다에 드는 껍질뿐이다: ① 배가 가장 부푼 높이에서 12m 위(어깨가 안으로 말려 드는 것까지 남는다) ② 카메라에서 그 점을 지나는 시선이 좌석 그릇 안(맨 윗줄 높이 24m 에서 반지름 WIN)으로 떨어지는 것.
    // 그래서 카메라가 어느 쪽에 있든 먼 쪽 지붕은 은색 돔으로 남고 좌석은 하나도 가리지 않는다. ②는 카메라가 꼭대기보다 60m 위로 물러나며 걸린다 — 드나드는 비행이 지나가는 동안은 ①만 남아 지붕이 앞을 막지 않는다
    const f1 = (v) => v.toFixed(2), WIN = (soft.reduce((a, v) => a + v, 0) / NA + OFF) * 0.98;
    const CUT = `smin(p.y - mix(${f1(apexY + 2)}, ${f1(rimY + 12)}, o), mix(1000.0, ${f1(WIN)} - length(q), smoothstep(${f1(apexY)}, ${f1(apexY + 60)}, cameraPosition.y)), 8.0)`;
    const CLIP = `
uniform float uOpen;
varying vec3 vDW;
float domeOpen() { return max(uOpen, smoothstep(${f1(apexY - 14)}, ${f1(apexY - 4)}, cameraPosition.y)); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; } // 두 자름이 만나는 모서리를 둥글린다
float domeCut(vec3 p) {
  float o = domeOpen();
  vec2 q = cameraPosition.xz + (p.xz - cameraPosition.xz) * (cameraPosition.y - 24.0) / max(cameraPosition.y - p.y, 0.5) - vec2(${f1(center[0])}, ${f1(center[2])});
  return ${CUT};
}`;
    const clip = (mat, key, extra) => {
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uOpen = domeOpen;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDW;').replace('#include <project_vertex>', '#include <project_vertex>\nvDW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + CLIP).replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfloat cutD = domeCut(vDW);\nif (cutD > 0.0) discard;\nfloat cutEdge = domeOpen() * (1.0 - smoothstep(0.9, 0.9 + 2.0 * fwidth(cutD), -cutD));');
        extra?.(sh);
      };
      mat.customProgramCacheKey = () => 'dome-' + key; // 같은 onBeforeCompile 글을 쓰는 재질끼리 프로그램이 섞이지 않게
      return mat;
    };
    // 단면 색: 잘린 틈으로 보이는 바깥 껍질의 뒷면(속을 채운 단면처럼)과 잘린 테두리 띠(차분한 중간 회색 — 화면에서 가장 흰 띠가 되지 않게)
    const SECTION = 'vec3(0.78, 0.8, 0.84)', EDGE = 'vec3(0.17, 0.175, 0.19)';

    // 바깥 껍질: 은색 금속 판(metalness 0.55 · 거칠기 0.42). 벽은 4.6m 마다 가로 이음, 지붕은 겹친 판 세 단(위 판의 아래 끝이 들려 밑 빛을 받고 그 밑에 그늘 줄)과 옅은 방사 이음,
    // 꼭대기는 조금 밝은 타원 덮개. 이음은 색을 낮추고 거칠기를 올린다
    const skinEnv = environmentMap([{ dir: new THREE.Vector3(-190, 200, -170).normalize(), intensity: 0.45 }], 0.5); // 달 자리의 좁은 반사 — 둥근 면을 따라 한 줄로 선다
    owned.push(skinEnv);
    const WTOP = arc[KW], STEPS = [0.3, 0.55, 0.76].map((f) => f1(WTOP + (ARC - WTOP) * f));
    const skinMat = clip(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.76, 0.77, 0.78), metalness: 0.65, roughness: 0.36, envMap: skinEnv, side: THREE.DoubleSide }), 'skin', (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aPlaza;\nvarying float vPlaza;\nvarying vec2 vSk;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvPlaza = aPlaza;\nvSk = uv;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying float vPlaza;
varying vec2 vSk;
float seam(float x, float w) { float d = abs(fract(x) - 0.5); return 1.0 - smoothstep(w, w + fwidth(x) * 1.5, 0.5 - d); }
// 겹친 판 한 단: 단 자리 s 바로 아래 0.6m 는 그늘(-1), 바로 위 0.7m 는 들린 끝(+1)
float lap(float y, float s) { float d = y - s, w = fwidth(y); return smoothstep(-0.7 - w, -0.7, d) * (1.0 - smoothstep(-w, w, d)) * -1.0 + smoothstep(-w, w, d) * (1.0 - smoothstep(0.7, 0.7 + w, d)); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
float onCap = smoothstep(${f1(WTOP)}, ${f1(WTOP + 1)}, vSk.y), top = smoothstep(${f1(ARC * 0.9)}, ${f1(ARC * 0.9 + 0.4)}, vSk.y);
float laps = lap(vSk.y, ${STEPS[0]}) + lap(vSk.y, ${STEPS[1]}) + lap(vSk.y, ${STEPS[2]}) + lap(vSk.y, ${f1(ARC * 0.9)});
float joint = max(seam(vSk.y / 4.6, 0.035) * (1.0 - onCap), 0.4 * seam(vSk.x * 48.0, 0.008) * onCap * (1.0 - top) * (1.0 - smoothstep(${f1(ARC * 0.7)}, ${f1(ARC * 0.88)}, vSk.y)));
diffuseColor.rgb *= (1.0 - mix(0.22, 0.6, onCap) * joint) * mix(0.6, 1.0, onCap) * (1.0 + 0.1 * top) * (1.0 + 0.35 * min(laps, 0.0)) * (0.98 + 0.04 * fract(sin(floor(vSk.y / 4.6) * 17.3 + floor(vSk.x * 48.0) * 3.1) * 4375.5));`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.7, joint);')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), T = upV - normal * dot(upV, normal);
  if (dot(T, T) > 1e-4) normal = normalize(normal + normalize(T) * 0.6 * max(laps, 0.0)); } // 들린 끝은 아래·바깥을 본다 — 밑의 등 빛을 받아 선으로 빛난다`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
reflectedLight.directDiffuse += material.diffuseContribution * vPlaza * vec3(0.95, 0.97, 1.0) * 14.0 * (1.0 + 2.0 * max(laps, 0.0));
reflectedLight.directDiffuse += material.diffuseContribution * vec3(1.0, 1.0, 1.02) * 2.8 * pow(max(dot(normal, normalize((viewMatrix * vec4(-190.0, 200.0, -170.0, 0.0)).xyz)), 0.0), 4.0); // 달 쪽 하늘빛: 밝은 도장 판이라 지붕 전체가 은백색으로 뜨고, 달을 등진 벽으로 돌아가며 어두워진다`)
        .replace('#include <opaque_fragment>', `if (!gl_FrontFacing) outgoingLight = ${SECTION} * 0.55 * domeOpen();
outgoingLight = mix(outgoingLight, ${EDGE}, cutEdge);
#include <opaque_fragment>`);
    });
    const skin = new THREE.Mesh(skinGeo, skinMat);
    skin.userData.noAO = true; // AO 패스는 덮어쓰기 재질이라 domeCut 의 discard 가 안 먹는다 — 전체 보기에서 걷은 껍질이 AO 깊이에 남지 않게
    group.add(skin);
    // 천장 막: 밝은 회색 막에 막 이음 격자. 등 고리(캣워크) 둘레가 등마다 밝고(uLit — 좌석 시야 1 · 구역·전체 보기 0.6) 꼭대기로 갈수록 가라앉는다
    const RING = 0.74; // 캣워크 자리(th 비율) — 그라운드 가장자리 위(고리 반지름이 돔의 0.55 안팎)
    const ringY = ceilAt(0, RING)[1], NL = 42, WALLY = rimY - 9.8; // WALLY: 안벽 등 높이
    const innerMat = clip(standard({ color: new THREE.Color(0.42, 0.45, 0.5), side: THREE.FrontSide }), 'ceil', (sh) => {
      sh.uniforms.uLit = domeK;
      sh.uniforms.uBounce = domeBounce;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSk;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvSk = uv;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform float uLit, uBounce;
varying vec2 vSk;
float seam(float x, float w) { float d = abs(fract(x) - 0.5); return 1.0 - smoothstep(w, w + fwidth(x) * 1.5, 0.5 - d); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
float ceil0 = smoothstep(${f1(rimY - 0.5)}, ${f1(rimY + 0.5)}, vSk.y);
diffuseColor.rgb *= mix(vec3(0.23), vec3(1.0), ceil0) * (1.0 - 0.35 * ceil0 * max(seam(vSk.x * 72.0, 0.03), seam(vSk.y / 3.2, 0.04)))
  * (1.0 - 0.45 * (1.0 - ceil0) * max(seam(vSk.x * ${NA}.0, 0.015), seam(vSk.y / 2.4, 0.03))); // 안벽(스탠드 위 띠)은 천장 막보다 어둡고 판 이음(세로 한 칸 · 가로 2.4m)이 있다`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
// 그라운드가 되쏘는 빛(uBounce — 천장 등 세기를 따른다): 아래를 볼수록, 그라운드 높이에 가까울수록 더 받는다. 안벽 위쪽과 천장 아랫부분이 은은하고 꼭대기는 가라앉는다
float dy = (vSk.y - ${f1(ringY)}) / 6.0, faceDown = clamp(0.5 - 0.5 * dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)), 0.0, 1.0);
totalEmissiveRadiance += diffuseColor.rgb * (uBounce * 0.45 * faceDown * (1.0 - 0.6 * smoothstep(${f1(rimY)}, ${f1(apexY)}, vSk.y))
  + mix(0.5, 1.0, uLit) * uBounce * ceil0 * (0.5 * exp(-dy * dy) * (0.6 + 0.4 * cos(vSk.x * 6.2832 * ${NL}.0)) // 캣워크 등 둘레의 막(등 자리마다 밝다)
  + 0.7 * exp(-0.3 * dy * dy) * pow(max(cos((vSk.x - 0.0476 * step(0.583, vSk.x) * step(vSk.x, 0.762)) * 6.2832 * 6.0), 0.0), 12.0))); // 투광기 여섯(x = k/6 자리) 둘레는 더 넓게 밝다
{ // 안벽 등 40개가 벽에 번진 빛: 등에서 가장 밝고 거리의 제곱으로 준다(전체 보기에서는 뺀다. 구역 보기 1.1 · 좌석 0.66 — 구역 보기는 화면 위쪽을 화면 글자용 그늘이 덮는다)
  vec2 wd = vec2((abs(fract(vSk.x * 40.0 + 0.5) - 0.5)) * 18.0, vSk.y - ${f1(WALLY)});
  totalEmissiveRadiance += vec3(0.8, 0.9, 1.05) * 1.1 * (1.6 - uLit) * (1.0 - domeOpen()) * max(1.0 / (1.0 + dot(wd, wd) / 3.0) - 0.06, 0.0);
}`)
        .replace('#include <opaque_fragment>', `outgoingLight = mix(outgoingLight, ${EDGE}, cutEdge);
#include <opaque_fragment>`);
    });
    const inner = new THREE.Mesh(innerGeo, innerMat);
    inner.userData.noAO = true; // 껍질과 같은 까닭
    group.add(inner);

    // 천장 뼈대: 방사형 주 트러스 24(윗줄은 막 바로 밑, 아랫줄은 3.2m → 가운데로 1.6m 깊이) + 가운데 고리 + 막 밑 둘레 보 다섯 줄 + 캣워크(바닥 판 · 난간)와 거기 달린 등 NL 개
    const ROOF = mesher(), SUB = mesher(), THIN = mesher(), LAMP = mesher(), steelC = color('#8c96a8'), END = 0.86;
    const ribs = 24;
    // 막을 걷어도 갈빗대 열둘 · 가운데 고리 · 캣워크와 등은 끝까지 이어진 채 남는다(돔의 윤곽과 '등이 저기 매달려 있다'가 읽힌다). 사이 갈빗대와 둘레 보는 막과 같이 걷는다 — 다 남기면 그라운드와 좌석이 살로 덮인다
    for (let r = 0; r < ribs; r++) {
      const i = (r * NA) / ribs, n = 14, T = r % 2 ? THIN : ROOF, W = r % 2 ? THIN : SUB; // SUB: 남는 갈빗대의 아랫줄과 사재
      for (let k = 0; k < n; k++) {
        const f0 = (k / n) * END, f1_ = ((k + 1) / n) * END, dep = (f) => 0.4 + 3.2 - 1.6 * (f / END);
        const T0 = ceilAt(i, f0, 0.4), T1 = ceilAt(i, f1_, 0.4), B0 = ceilAt(i, f0, dep(f0)), B1 = ceilAt(i, f1_, dep(f1_));
        T.beam(T0, T1, 0.45, steelC);
        W.beam(B0, B1, 0.45, steelC);
        W.beam(k % 2 ? T0 : B0, k % 2 ? B1 : T1, 0.22, steelC);
        W.beam(B1, T1, 0.18, steelC);
      }
    }
    for (let i = 0; i < NA; i++) {
      ROOF.beam(ceilAt(i, END, 0.4), ceilAt(i + 1, END, 0.4), 0.6, steelC);
      ROOF.beam(ceilAt(i, END, 2.0), ceilAt(i + 1, END, 2.0), 0.45, steelC);
      for (const f of [0.14, 0.28, 0.56, 0.7]) THIN.beam(ceilAt(i, f, 0.5), ceilAt(i + 1, f, 0.5), 0.22, steelC);
      // 캣워크: 트러스 아랫줄 밑에 매단 1.6m 바닥 판과 바깥·안 난간
      const w0 = ceilAt(i, RING, 5.2), w1 = ceilAt(i + 1, RING, 5.2), rad = (p, s) => { const dx = p[0] - center[0], dz = p[2] - center[2], l = Math.hypot(dx, dz); return [p[0] + (dx / l) * s, p[1], p[2] + (dz / l) * s]; };
      ROOF.flat(rad(w0, -0.8), rad(w1, -0.8), rad(w1, 0.8), rad(w0, 0.8), down, KIND.mast[1]);
      for (const s of [-0.8, 0.8]) ROOF.beam(rad([w0[0], w0[1] + 1.1, w0[2]], s), rad([w1[0], w1[1] + 1.1, w1[2]], s), 0.06, steelC);
    }
    const lampAt = [];
    for (let i = 0; i < NA; i += 2) {
      const p = at(i, { s: 1, d: 0.5 + BULGE - SKIN - 0.05, y: rimY - 2.5 }), v = at(i + 1, { s: 1, d: 0.5 + BULGE - SKIN - 0.05, y: rimY - 6 });
      const yaw = Math.atan2(center[0] - p[0], center[2] - p[2]), cs = Math.cos(yaw), sn = Math.sin(yaw), L = (sx, sz, y) => [p[0] + sx * cs + sz * sn, p[1] + y, p[2] - sx * sn + sz * cs];
      ROOF.box(p[0], p[1] + 0.1, p[2], 0.45, 0.12, 0.2, yaw, KIND.roofUnder[1]);
      LAMP.flat(L(-0.6, 0, -0.03), L(0.6, 0, -0.03), L(0.6, 0.45, -0.14), L(-0.6, 0.45, -0.14), [sn * 0.5, -0.86, cs * 0.5], LENS);
      ROOF.box(v[0], v[1], v[2], 1.1, 0.55, 0.12, Math.atan2(center[0] - v[0], center[2] - v[2]), KIND.dugout[1]);
    }
    // 안벽 등: 맨 위층 뒤 벽에 세 칸(18m 안팎)마다 — 구역 보기에서 스탠드 바로 위에 보이는 등이고, 벽에 번짐(innerMat)을, 그 밑 좌석 윗면에 빛 자리(drops)를 떨어뜨린다
    const wallAt = [];
    for (let i = 0; i < NA; i += 3) {
      const p = at(i, { s: 1, d: 0.5 + BULGE - SKIN - 1, y: WALLY }), yaw = Math.atan2(center[0] - p[0], center[2] - p[2]), cs = Math.cos(yaw), sn = Math.sin(yaw), L = (sx, sz, y) => [p[0] + sx * cs + sz * sn, p[1] + y, p[2] - sx * sn + sz * cs];
      ROOF.box(p[0], p[1] + 0.3, p[2], 0.8, 0.2, 0.5, yaw, KIND.roofUnder[1]);
      LAMP.flat(L(-0.7, -0.3, -0.05), L(0.7, -0.3, -0.05), L(0.7, 0.55, 0.3), L(-0.7, 0.55, 0.3), [sn * 0.5, -0.86, cs * 0.5], LENS.clone().multiplyScalar(2));
      wallAt.push(...L(0, 0.7, 0));
      // 내야만, 30m 안팎까지만 — 그 아래층은 위층 바닥에 가린다. 외야는 좌석 글자가 이미 밝다
      if (p[2] > center[2]) { const v = [sn * 14, -10, cs * 14], n = Math.hypot(...v); drops.push([p, v.map((x) => x / n), 120, 0.8, 0.98, 0]); }
    }
    for (let l = 0; l < NL; l++) {
      const i = (l * NA) / NL, p = ceilAt(i, RING, 5.9), dx = center[0] - p[0], dz = center[2] - p[2], yaw = Math.atan2(dx, dz);
      ROOF.box(p[0], p[1] + 0.25, p[2], 0.7, 0.25, 0.45, yaw, KIND.roofUnder[1]);
      // 렌즈는 아래·그라운드 쪽으로 숙인 판
      const cs = Math.cos(yaw), sn = Math.sin(yaw), L = (sx, sz, y) => [p[0] + sx * cs + sz * sn, p[1] + y, p[2] - sx * sn + sz * cs];
      LAMP.flat(L(-0.6, -0.3, -0.02), L(0.6, -0.3, -0.02), L(0.6, 0.4, -0.12), L(-0.6, 0.4, -0.12), [sn * 0.4, -0.92, cs * 0.4], LENS);
      lampAt.push(p[0] + sn * 0.2, p[1] - 0.3, p[2] + cs * 0.2);
      // 셋에 하나는 스탠드(고리에서 바깥으로 28m · 높이 14m)를 겨눈다 — 그 밑 좌석에 등마다 빛 자리가 진다(drops)
      if (l % 3 === 0) { const v = [-sn * 28, 14 - p[1], -cs * 28], n = Math.hypot(...v); drops.push([p, v.map((x) => x / n), 800, 0.92, 0.99]); }
    }
    // 탑 스포트 여섯(posts)을 캣워크 등 일곱 개마다 하나의 자리로: 그 자리는 큰 투광기(몸통 + 숙인 렌즈). 겨눈 자리(aim)를 넓게(33°, 반그림자는 원뿔 전체) 겨눠
    // 원뿔이 서로 겹쳐 그라운드가 고르게 밝다(가운데 한 점에 모으면 웅덩이가 진다)
    // 왼쪽 외야의 하나(k 4)는 등 두 칸만큼 3루 쪽으로 — 전체 보기에서 빛기둥이 외야 좌석 글자의 첫 글자를 덮지 않게(천장 막의 밝은 자리도 같이 옮긴다)
    const floodAt = [];
    posts.forEach((p, k) => {
      const i = ((k === 4 ? 30 : k * 7) * NA) / NL, q = ceilAt(i, RING, 6.2), dx = center[0] - q[0], dz = center[2] - q[2], yaw = Math.atan2(dx, dz), cs = Math.cos(yaw), sn = Math.sin(yaw);
      const inw = q[2] > center[2] ? 0.35 : 0.2; // 스탠드 위에 걸린 홈 쪽 셋은 그라운드 쪽으로 당기고, 외야 위 셋은 담장 앞 잔디를 겨눈다 — 등마다 잔디에 제 웅덩이가 있고 가운데는 겹친 자락으로 이어진다
      Object.assign(p, { x: q[0], y: q[1], z: q[2], aim: [q[0] + (fc[0] - q[0]) * inw, 0, q[2] + (fc[1] - q[2]) * inw] });
      ROOF.box(q[0], q[1] + 0.3, q[2], 1.8, 0.35, 0.8, yaw, KIND.roofUnder[1]);
      const L = (sx, sz, y) => [q[0] + sx * cs + sz * sn, q[1] + y, q[2] - sx * sn + sz * cs];
      LAMP.flat(L(-1.6, -0.6, -0.08), L(1.6, -0.6, -0.08), L(1.6, 0.7, -0.3), L(-1.6, 0.7, -0.3), [sn * 0.4, -0.92, cs * 0.4], LENS);
      floodAt.push(...L(0, 0.05, -0.6));
    });
    towers.forEach((l, i) => place(l, posts[i]));
    // 뼈대가 받는 등 빛(꼭짓점마다 한 번): 가까운 캣워크 등과 투광기에서 거리의 제곱으로 준다 — 고리 둘레가 밝고 벽 쪽 · 꼭대기 쪽으로 가라앉는다. 전체 보기(uOpen)에서만 얹는다
    const roofGeo = ROOF.geometry(), ribGeo = mergeGeometries([roofGeo, SUB.geometry()]), rp = ribGeo.attributes.position.array, ribLit = new Float32Array(rp.length / 3), src = [...lampAt, ...floodAt, ...floodAt, ...floodAt];
    for (let v = 0; v < ribLit.length; v++) {
      if (v % 16384 === 0 && !(await step(0.45))) return bail();
      for (let l = 0; l < src.length; l += 3) ribLit[v] += 1 / (12 + (src[l] - rp[v * 3]) ** 2 + (src[l + 1] - rp[v * 3 + 1]) ** 2 + (src[l + 2] - rp[v * 3 + 2]) ** 2);
    }
    ribGeo.setAttribute('aLamp', new THREE.BufferAttribute(ribLit, 1));
    ribGeo.setAttribute('aSub', new THREE.BufferAttribute(ribLit.map((_, v) => +(v >= roofGeo.attributes.position.count)), 1));
    const ribMat = standard({ vertexColors: true, roughness: 0.55, metalness: 0.3, transparent: true }); // 전체 보기에서 카메라 쪽 갈빗대는 윗줄 하나만 남아 고리에서 테두리까지 가는 한 줄로 이어진다(아랫줄과 사재 aSub 만 갈빗대째로 걷는다)
    ribMat.onBeforeCompile = (sh) => {
      sh.uniforms.uOpen = domeOpen;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLamp, aSub;\nvarying float vLamp, vFront;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvLamp = aLamp;\nvec2 cc = vec2(${f1(center[0])}, ${f1(center[2])});\nvFront = aSub * dot(normalize(position.xz - cc + 1e-3), normalize(cameraPosition.xz - cc + 1e-3));`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uOpen;\nvarying float vLamp, vFront;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= 1.0 - uOpen * smoothstep(0.1, 0.4, vFront);')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (length(vViewPosition) < 10.0) discard; // 드나드는 비행이 뼈대 사이를 지날 때 보 하나가 화면을 가르지 않게')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uOpen * vec3(1.05, 1.0, 0.96) * (0.1 + 9.0 * clamp(vLamp, 0.0, 0.4));');
    };
    ribMat.customProgramCacheKey = () => 'dome-rib';
    for (const m of [new THREE.Mesh(ribGeo, ribMat), new THREE.Mesh(THIN.geometry(), clip(standard({ vertexColors: true, roughness: 0.55, metalness: 0.3 }), 'roof'))]) {
      m.userData.noAO = true; // 껍질과 같은 까닭
      group.add(m);
    }
    group.add(new THREE.Mesh(LAMP.geometry(), basic({ vertexColors: true })));
    // 투광기 여섯에서 겨눈 자리로 내려가는 빛기둥(전체 보기에서만): 렌즈에서 밝고, 같은 자리를 겨눈 스포트의 웅덩이까지 옅게 닿는다. 윤곽 쪽을 죽여 갓이 아니라 번진 빛으로 보인다
    const shafts = posts.map((p) => {
      const a = new THREE.Vector3(p.x, p.y - 0.5, p.z), dir = new THREE.Vector3(...p.aim).sub(a), L = dir.length();
      return new THREE.CylinderGeometry(1.2, L * 0.32, L, 24, 1, true).translate(0, -L / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize())).translate(a.x, a.y, a.z);
    });
    const shaft = new THREE.Mesh(mergeGeometries(shafts), new THREE.ShaderMaterial({
      uniforms: { uOpen: domeOpen }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: `varying float vDown; varying vec3 vN; varying vec3 vV;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vDown = uv.y; vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uOpen; varying float vDown; varying vec3 vN; varying vec3 vV;
        void main() { float a = clamp(vDown, 0.0, 1.0), e = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(vec3(0.8, 0.9, 1.0) * 0.36 * uOpen * (0.2 * smoothstep(0.0, 0.3, a) + 0.8 * a * a) * smoothstep(0.0, 0.9, e) * e, 1.0); }`,
    }));
    shaft.userData.noAO = true;
    group.add(shaft);
    const halo = glowPoints(lampAt, 3.2, new THREE.Color(1.2, 1.28, 1.5), glowTex), floodHalo = glowPoints(floodAt, 10, new THREE.Color(1.1, 1.18, 1.4), glowTex); // 투광기 여섯은 크게 번진다 — 천장의 광원으로 읽히게
    // 전체 보기에서는 위에서 내려다봐 등 몸통이 렌즈를 가린다 — 번짐만 카메라 쪽으로 3m 당기고 키워 등이 켜져 있는 것이 보이게 한다
    for (const h of [halo, floodHalo]) h.material.onBeforeCompile = (sh) => {
      sh.uniforms.uOpen = domeOpen;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uOpen;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nmvPosition.xyz *= 1.0 - 3.0 * uOpen / max(length(mvPosition.xyz), 6.0);\ngl_Position = projectionMatrix * mvPosition;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\ngl_PointSize *= 1.0 + 0.7 * uOpen;');
    };
    const wallHalo = glowPoints(wallAt, 6, new THREE.Color(1.9, 2.0, 2.3), glowTex);
    wallHalo.material.onBeforeCompile = (sh) => {
      sh.uniforms.uOpen = domeOpen;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uOpen;').replace('#include <fog_vertex>', '#include <fog_vertex>\ngl_PointSize *= 1.0 - uOpen;');
    };
    group.add(halo, floodHalo, wallHalo);

    // 1층: 은색 판 밑으로 물린 불 켜진 유리 띠와 기둥(8m 마다 굵은 기둥), 판 아랫면, 판 아래 끝의 가는 빛 줄
    for (let i = 0; i < NA; i++) {
      const R = Rm(i), Rn = Rm(i + 1), g0 = at(i, { s: 1, d: -1.5, y: 0 }, R), g1 = at(i + 1, { s: 1, d: -1.5, y: 0 }, Rn);
      const nn = [(g0[0] + g1[0]) / 2 - center[0], 0, (g0[2] + g1[2]) / 2 - center[2]], warm = LOBBY[0].clone().multiplyScalar(i % 10 === 4 ? 2 : 0.8 + 0.12 * ((i * 7) % 5)); // 로비 불빛 한 가지 색 — 칸마다 색이 다르면 색종이 띠로 읽힌다
      M.glow.flat([g0[0], 0.3, g0[2]], [g1[0], 0.3, g1[2]], [g1[0], BASE - 0.6, g1[2]], [g0[0], BASE - 0.6, g0[2]], nn, warm);
      const c0 = at(i, { s: 1, d: 0, y: 0 }, R);
      M.conc.box(c0[0], BASE / 2, c0[2], 0.45, BASE / 2, 0.45, Math.atan2(nn[0], nn[2]), KIND.column[1]);
      const s0 = at(i, { s: 1, d: -1.6, y: BASE }, R), s1 = at(i + 1, { s: 1, d: -1.6, y: BASE }, Rn), e0 = at(i, prof[0], R), e1 = at(i + 1, prof[0], Rn);
      M.conc.flat(s0, s1, e1, e0, down, KIND.facade[1]);
      const l0 = at(i, { s: 1, d: 0.62, y: BASE + 0.25 }, R), l1 = at(i + 1, { s: 1, d: 0.62, y: BASE + 0.25 }, Rn);
      M.glow.flat([l0[0], l0[1] - 0.08, l0[2]], [l1[0], l1[1] - 0.08, l1[2]], [l1[0], l1[1] + 0.08, l1[2]], [l0[0], l0[1] + 0.08, l0[2]], nn, low ? KIND.strip[1] : STRIP);
    }
    // 천장 등 빛이 안벽을 타고 내려오는 띠(rimY 에서 밝고 26m 아래에서 사라진다 — update 가 uLit 만큼만 켠다)
    const wash = [], washC = [];
    for (let i = 0; i < NA; i++) {
      const wa = at(i, { s: 1, d: 0.5 + BULGE - SKIN - 0.1, y: 0 }), wb = at(i + 1, { s: 1, d: 0.5 + BULGE - SKIN - 0.1, y: 0 }), y0 = rimY - 26;
      wash.push(wa[0], y0, wa[2], wb[0], y0, wb[2], wb[0], rimY, wb[2], wa[0], y0, wa[2], wb[0], rimY, wb[2], wa[0], rimY, wa[2]);
      washC.push(0, 0, 0, 0, 0, 0, 0.096, 0.115, 0.154, 0, 0, 0, 0.096, 0.115, 0.154, 0.096, 0.115, 0.154);
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wash, 3));
    wg.setAttribute('color', new THREE.Float32BufferAttribute(washC, 3));
    domeWash = new THREE.Mesh(wg, clip(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }), 'wash'));
    domeWash.visible = false;
    group.add(domeWash);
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
    const yellow = color('#d9b93a'), segs = []; // segs: [x, z, 높이, 그라운드 쪽 법선, 시작 길이, 길이]
    let len = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az, ah] = pts[i], [bx, bz, bh] = pts[i + 1], l = Math.hypot(bx - ax, bz - az);
      if (l < 1e-6) continue;
      // 그라운드 쪽 법선
      let nx = -(bz - az), nz = bx - ax;
      if (nx * -ax + nz * -az < 0) { nx = -nx; nz = -nz; }
      const nn = [nx / l, 0, nz / l], u0 = -len / PERIOD.pad, u1 = -(len += l) / PERIOD.pad;
      M.fence.flat([ax, 0, az], [bx, 0, bz], [bx, bh - 0.14, bz], [ax, ah - 0.14, az], nn, gray(1), [[u0, 0], [u1, 0], [u1, 1], [u0, 1]]);
      segs.push([ax, az, ah, nn, len - l, l]);
      M.conc.flat([ax, ah - 0.14, az], [bx, bh - 0.14, bz], [bx, bh, bz], [ax, ah, az], nn, yellow);
    }
    const at = (sl) => { const sg = segs.find((q) => sl <= q[4] + q[5]) ?? segs[segs.length - 1], f = THREE.MathUtils.clamp((sl - sg[4]) / sg[5], 0, 1), nx = segs[segs.indexOf(sg) + 1] ?? sg; return [sg[0] + (nx[0] - sg[0]) * f, sg[1] + (nx[1] - sg[1]) * f, sg[2] + (nx[2] - sg[2]) * f, sg[3]]; };
    // 거리 숫자 자리 — 잠실은 폴 앞의 것을 폴에 가리지 않게 안쪽으로 2.5m 옮긴다(나머지 2m 는 폴 부채꼴이 t 에서 차지하는 몫)
    // 나머지 구장은 담장이 꺾이는 모서리나 폴에 걸리면 숫자판(반폭 ph)이 한 면 안에 들어올 때까지 담장을 따라 옮긴다(가운데 쪽 먼저)
    const marks = g.distanceMarkers.map((mk) => {
      if (jamsil) { const e = 4.5 / oo.length, t = THREE.MathUtils.clamp(mk.t, e, 1 - e), q = g.pointAt('outfield', t, 0); return { ...q, label: mk.label, h: H[Math.round(t * (H.length - 1))] ?? 3, ph: 0.6, off: 0.08 }; }
      const s0 = segs.reduce((m, q) => { const d = Math.hypot(q[0] - mk.x, q[1] - mk.z); return d < m[0] ? [d, q[4]] : m; }, [Infinity, 0])[1], inward = s0 < len / 2 ? 1 : -1;
      let best;
      for (let n = 0; n < 60; n++) {
        const s = s0 + inward * (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.25, [x, z, h0, nn] = at(s), ph0 = Math.min(2.8, (h0 - 0.16) * 0.7), span = [-4, -3, -2, -1, 1, 2, 3, 4].map((f) => at(s + (f / 4) * (ph0 + 0.3)));
        const h = Math.min(h0, ...span.map((q) => q[2])), out = Math.max(...span.map((q) => (q[0] - x) * nn[0] + (q[1] - z) * nn[2])), turn = Math.min(...span.map((q) => q[3][0] * nn[0] + q[3][2] * nn[2])); // 담장이 숫자판 앞으로 나온 만큼 · 가장 크게 꺾인 면
        if (!best || turn > best.turn + 1e-3) best = { x, z, nx: -nn[0], nz: -nn[2], label: mk.label, h, ph: Math.min(2.8, (h - 0.16) * 0.7), off: Math.max(0.08, out + 0.03), turn };
        if (best.turn > 0.99) break;
      }
      return best;
    });
    // 광고판: 7.25m 마다(판 사이 1.25m) 6m × 1.5m 판(지어낸 광고 8종을 돌려 가며), 패드 앞 4cm. 판이 거리 숫자판에 닿으면 비우고, 폴 쪽 끝은 1.5m 만 비운다(폴 옆 담장이 빈 검은 면으로 남지 않게). 판은 조명을 받는 면이라 탑을 등지면 어둡다
    for (let s0 = 1.5, i = 0; s0 + 6 <= len - 1.5; s0 += 7.25) {
      const mid = at(s0 + 3);
      if (marks.some((mk) => Math.hypot(mk.x - mid[0], mk.z - mid[1]) < (jamsil ? 3.9 : mk.ph + 3.1))) continue;
      const k = (i++ * 3) % AD_COUNT, u0 = (k % 2) / 2, v0 = 1 - (Math.floor(k / 2) + 1) / 4, yc = Math.max(0.95, (mid[2] - 0.14) / 2);
      for (let j = 0; j < 6; j++) {
        const a = at(s0 + j), b = at(s0 + j + 1), P = (q, y) => [q[0] + q[3][0] * 0.04, y, q[1] + q[3][2] * 0.04];
        M.ad.flat(P(a, yc - 0.75), P(b, yc - 0.75), P(b, yc + 0.75), P(a, yc + 0.75), a[3], gray(1), [[u0 + j / 12, v0], [u0 + (j + 1) / 12, v0], [u0 + (j + 1) / 12, v0 + 0.25], [u0 + j / 12, v0 + 0.25]]);
      }
    }
    // 거리 숫자: 담장 높이에 맞춰 크게(높이의 70%, 최대 2.8m)
    for (const mk of marks) {
      const [c, x] = canvas2d(256, 128), map = texture(c), draw = () => {
        x.fillStyle = NAVY; // 패드 색 바탕 — 숫자가 색 판(광고 자리)과 겹쳐 읽히지 않는 일이 없게
        x.fillRect(0, 0, 256, 128);
        x.fillStyle = '#ffffff';
        x.font = `700 124px ${NUM}`;
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillText(jamsil ? `${mk.label} m` : mk.label, 128, 70, 248);
      };
      draw();
      if (document.fonts?.status !== 'loaded') document.fonts?.ready.then(() => { draw(); map.needsUpdate = true; }); // 글꼴이 늦게 실리면 다시 그린다
      const { h, ph, off } = mk; // 잠실은 담장 위쪽의 작은 '100 m'
      const m = new THREE.Mesh(new THREE.PlaneGeometry(ph * 2, ph), standard({ map, roughness: 0.7 }));
      m.position.set(mk.x - mk.nx * off, jamsil ? h - 0.75 : (h - 0.16) / 2, mk.z - mk.nz * off);
      m.rotation.y = Math.atan2(-mk.nx, -mk.nz);
      m.name = 'fenceMark';
      m.receiveShadow = true;
      group.add(m);
    }
  }
  if (!(await step(0.6))) return bail();

  // ---- 전광판 ----
  const board = { tex: null, ctx: null, W: 0, H: 0 };
  {
    const s = g.scoreboard;
    board.W = 1536;
    board.H = Math.min(1024, Math.round((1536 * s.height) / s.width));
    const [c, x] = canvas2d(board.W, board.H);
    board.ctx = x;
    board.tex = texture(c);
    c.height = board.H += CLOCK;
    board.draw = (sg) => drawScoreboard(x, board.W, board.H, sg, (n) => CLUB[Object.keys(CLUB).find((k) => n.startsWith(k))] ?? '#1b2c52');
    board.draw(signage);
    const sbg = new THREE.Group();
    const screen = new THREE.PlaneGeometry(s.width, s.height);
    // 검은 틀(잠실 32 × 13m, 화면 밖으로 옆 2 · 위 1.3 · 밑 1.7) 위에 점검 통로와 시계 칸, 깃대 셋. 틀 옆은 크림색 판(잠실만), 밑은 기둥 넷이 받친다(잠실 2018 사진). 다른 구장은 같은 짜임을 화면 폭에 맞춘다(f). 돔 안에는 깃발을 달지 않는다
    const cs = Math.cos(s.yaw), sn = Math.sin(s.yaw), k = CLOCK / board.H, W = (x, y, z) => [s.x + x * cs + z * sn, y, s.z - x * sn + z * cs];
    const put = (x0, x1, y0, y1, z0, z1, c) => { const p = W((x0 + x1) / 2, 0, (z0 + z1) / 2); BK.box(p[0], (y0 + y1) / 2, p[2], (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, s.yaw, color(c)); };
    const half = s.width / 2 + (jamsil ? 2 : 0.9), f = half / 16, bot = s.y - (jamsil ? 1.7 : 0.9), top = s.y + s.height + (jamsil ? 1.3 : 0.9), INK = '#16191f', RIM = '#2a2f38';
    put(-half, half, bot, top, -1.4, 0.8, INK);
    put(0.2 - half, -7.8 * f, top, top + 1.9, -1.2, 0.5, RIM);
    put(-4.2, half, top, top + 2.1, -1.2, 0.5, RIM);
    put(-3, 2.2, top + 0.1, top + 1.7, 0.5, 0.75, INK);
    put(-7.8 * f, -4.2, top + 0.85, top + 0.95, 0.3, 0.4, RIM);
    for (const e of [-1, 1]) put(e * (half + 0.15) - 0.15, e * (half + 0.15) + 0.15, bot + 0.3, top - 0.1, -1.5, 0.6, jamsil ? '#b9b29a' : RIM);
    for (const x of [-13.5, -4.8, 4.8, 13.5]) put(x * f - 0.6, x * f + 0.6, 0, bot, -1.2, 0, INK);
    put(-13.5 * f, 13.5 * f, bot - 2.4, bot - 1.8, -0.9, -0.3, INK);
    if (!g.dome) for (const [x0, h] of [[-12, 5.2], [-0.8, 7.6], [12.2, 5.8]]) {
      const x = x0 * f;
      M.steel.beam(W(x, top, -0.6), W(x, top + h, -0.6), 0.1, color('#aeb6c4'));
      BK.flat(W(x, top + h - 0.1, -0.6), W(x - 1.5, top + h - 0.75, -0.3), W(x - 1.5, top + h - 1.8, -0.3), W(x, top + h - 1.2, -0.6), [sn, 0, cs], color('#9aa1ab'));
    }
    // 거르지 않는다: 전체 보기의 그림자 범위 밖이라 빠지면, 외야로 날아가는 도중에 처음 그려져 멈칫한다
    // 잠실 밖은 모형과 같은 셰이더(한 개짜리 인스턴스 · 앞면만)로 그린다 — 양면 셰이더를 따로 지으면 처음 여는 화면이 0.1초 늦는다
    const paint = Object.assign(kit && !jamsil ? kitMat([1, 1, 1], { roughness: 0.85 }) : standard({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), { onBeforeCompile: matte });
    const frame = kit && !jamsil ? new THREE.InstancedMesh(BK.geometry(), paint, 1) : new THREE.Mesh(BK.geometry(), paint);
    if (frame.isInstancedMesh) frame.setMatrixAt(0, new THREE.Matrix4());
    Object.assign(frame, { name: 'board_frame', frustumCulled: false, castShadow: true, receiveShadow: true });
    group.add(frame);
    // 화면과 시계는 한 그림: 시계 줄은 캔버스 맨 아래 CLOCK
    const clock = new THREE.PlaneGeometry(3.2, 3.2 / 3).translate(-0.4, top + 0.9 - s.y - s.height / 2, 0), a = screen.attributes.uv, b = clock.attributes.uv;
    for (let i = 0; i < 4; i++) { a.setY(i, k + a.getY(i) * (1 - k)); b.setXY(i, (b.getX(i) * 3 * CLOCK) / board.W, b.getY(i) * k); }
    const plate = mergeGeometries([screen, clock]);
    const face = new THREE.Mesh(plate, basic({ map: board.tex, color: new THREE.Color(1.5, 1.5, 1.5) }));
    board.face = face.material;
    face.position.z = 0.95; // 틀 앞면에서 15cm — 좌석 시야(가까운 면 0.1m)에서 150m 밖 깊이 정밀도로도 틀과 겹쳐 깜빡이지 않는다
    sbg.add(face);
    sbg.position.set(s.x, s.y + s.height / 2, s.z);
    sbg.rotation.y = s.yaw;
    group.add(sbg);
  }

  // ---- 조명탑: 격자 기둥(네 다리 + 가로대 + 엇갈린 사재)과 램프 판. 램프는 그라운드 쪽에서만 빛나고, 번짐은 작게 + 연무에 번진 큰 빛무리 ----
  if (g.lights.length) {
    const LAMP = new THREE.Color(5.76, 5.94, 6.48); // 하얗게 타는 램프(더 올리면 번짐이 가까운 탑 둘레 하늘을 뿌옇게 덮는다)
    const heads = [], fronts = [], glows = [], faces = [], cones = [];
    burn = (k, tower) => { for (const m of burn.mats) m.color.copy(LAMP).multiplyScalar(m === kitMats?.lamp ? k : tower); };
    burn.mats = [];
    // lightStyle 'pole': 격자 탑 대신 굵은 기둥과 작은 램프 판(램프 자리 lamps 는 조명을 지을 때 정했다)
    const pole = model.data.lightStyle === 'pole', col = KIND.mast[1];
    for (const l of lamps) {
      const { x, z, H, base, on } = l;
      const hw = pole ? 4 : 5.5, hh = pole ? 2.4 : 3.2, top = H - 2.6;
      if (pole) M.steel.beam([x, base, z], [x, top, z], 0.8, col);
      else if (!real) {
        const W = on ? 0.7 : 1.1, cs = Math.cos(l.yaw), sn = Math.sin(l.yaw), n = Math.max(2, Math.round((top - base) / 2.6));
        const leg = (i, y) => { const [a, b] = [[-W, -W], [W, -W], [W, W], [-W, W]][i % 4]; return [x + a * cs + b * sn, y, z - a * sn + b * cs]; };
        for (let i = 0; i < 4; i++) M.steel.beam(leg(i, base), leg(i, top), 0.2, col);
        for (let k = 0; k < n; k++) for (let i = 0; i < 4; i++) {
          const y0 = base + ((top - base) * k) / n, y1 = base + ((top - base) * (k + 1)) / n;
          M.steel.beam(leg(i, y1), leg(i + 1, y1), 0.1, col);
          M.steel.beam(leg(i + (k % 2), y0), leg(i + 1 - (k % 2), y1), 0.1, col);
        }
      }
      // 탑 머리: 철골 틀에 램프 그림과 같은 자리(가로 10 × 세로 6)로 등갓을 매단다 — 통짜 판이면 뒤에서 볼 때(전체 보기의 1루 쪽 탑) 새까만 판이 좌석을 가린다
      const w = hw * 2 - 0.6, h = hh * 2 - 0.6, box = (a, b, c, u, v, d) => new THREE.BoxGeometry(a, b, c).translate(u, v, d);
      const rows = Array.from({ length: 6 }, (_, j) => ((j + 0.5) / 6 - 0.5) * h), cols = Array.from({ length: 10 }, (_, i) => ((i + 0.5) / 10 - 0.5) * w);
      const head = mergeGeometries([
        ...[-1, 1].flatMap((k) => [box(0.3, hh * 2, 0.5, k * (hw - 0.15), 0, 0), box(hw * 2, 0.3, 0.5, 0, k * (hh - 0.15), 0)]),
        ...[-0.25, 0.25].map((k) => box(0.2, hh * 2, 0.2, k * w, 0, -0.35)),
        ...rows.flatMap((v) => [box(w, 0.1, 0.1, 0, v, -0.2), ...cols.map((u) => box(w / 17, h / 11, 0.4, u, v, 0.05))]),
      ]).translate(0, 0, -0.9).rotateX(0.36).translate(0, H, 0); // 광원(탑 자리)보다 뒤로 — 틀 안에 두면 틀 안쪽이 코앞의 빛에 하얗게 탄다
      const front = new THREE.PlaneGeometry(hw * 2 - 0.6, hh * 2 - 0.6).translate(0, 0, -0.6).rotateX(0.36).translate(0, H, 0);
      for (const geo of [head, front]) geo.rotateY(l.yaw).translate(x, 0, z);
      if (!real) {
        heads.push(head); fronts.push(front);
        // 등갓 윗면에 맺힌 빛: 뒤에서 내려다보는 탑도 등이 줄지어 달린 틀로 읽힌다(VISOR)
        const cs = Math.cos(l.yaw), sn = Math.sin(l.yaw), P = (u, v, e) => { const y = v * Math.cos(0.36) - e * Math.sin(0.36), f = v * Math.sin(0.36) + e * Math.cos(0.36); return [x + u * cs + f * sn, H + y, z - u * sn + f * cs]; };
        for (const v of rows) for (const u of cols) M.glow.flat(P(u - w / 34, v + h / 21, -0.25), P(u + w / 34, v + h / 21, -0.25), P(u + w / 34, v + h / 21, -0.6), P(u - w / 34, v + h / 21, -0.6), [0, 1, 0], VISOR);
      }
      glows.push(x + Math.sin(l.yaw) * 1.2, H - 0.3, z + Math.cos(l.yaw) * 1.2);
      faces.push(Math.sin(l.yaw), 0, Math.cos(l.yaw));
      // 연무 속 빛 원뿔: 스포트와 같은 쪽(탑 → 겨눈 자리. 조명 담당이 탑마다 겨눈 자리를 posts[i].aim 에 넣으면 그것을 따른다)으로 짧게. 램프 판 크기에서 시작해 28m 에서 사라진다
      const post = posts.find((p) => p.x === x && p.z === z), to = post?.aim ?? [x + (fc[0] - x) * TOWER.aim, 0, z + (fc[1] - z) * TOWER.aim];
      const dir = new THREE.Vector3(to[0] - x, to[1] - H, to[2] - z).normalize();
      const cone = new THREE.CylinderGeometry(hw * 0.8, hw * 0.8 + 7, 28, 20, 1, true).translate(0, -14, 0)
        .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir)).translate(x + dir.x * 0.6, H + dir.y * 0.6, z + dir.z * 0.6), cuv = cone.attributes.uv;
      if (jamsil) for (let k = 0; k < cuv.count; k++) cuv.setX(k, +on); // 지붕 위 탑인가 — 원뿔을 지붕 위에서 끊을지(uLid)
      cones.push(cone);
    }
    if (real) {
      kitMats.lamp.color.copy(LAMP);
      const lamp = kitMats.lamp.clone(); // 더그아웃 등과 나눈다
      burn.mats.push(kitMats.lamp, lamp);
      group.add(kitTowers(kit, lamps, { ...kitMats, lamp }));
      // 외야 탑의 기둥 셋 사이마다 세로 광고판(7 × 9m) 하나씩(앞면만 — 뒤에서 보는 화면이 없다)
      const boards = lamps.filter((l) => !l.on).flatMap((l, i) => [-3.83, 3.83].map((dx, j) => {
        const geo = new THREE.PlaneGeometry(6.9, 8.9), uv = geo.attributes.uv;
        for (let k = 0; k < 4; k++) uv.setX(k, (((i * 2 + j) % 4) + uv.getX(k)) / 4);
        return geo.translate(dx, -6.8, 0.25).rotateY(l.yaw).translate(l.x, l.H, l.z);
      }));
      if (boards.length) group.add(Object.assign(new THREE.Mesh(mergeGeometries(boards), basic({ map: towerAds(), color: gray(0.5) })), { name: 'tower_board' }));
      // 지붕 위 탑의 다리 셋: 사진처럼 아래로 벌어지는 격자(폭 0.55 → 1.1m, 지붕 윗면 0.1m 밑까지)와 셋을 잇는 보. 제 등에서 새는 빛으로 밤하늘보다 밝다(등에서 멀수록 어둡다) — 빛무리는 하늘과 다리에 똑같이 얹혀, 다리가 어두우면 묻히고 등이 떠 보인다
      // 위에서 내려다보면 등 뒤라 그 밝기가 흰 막대로 읽힌다 — 따로 세워 전체 보기에서는 어두운 쇠로 낮춘다(legMat). 등마다 윗갓이 받는 빛 한 줄은 위에서만 보인다
      for (const l of lamps) if (l.on) {
        const cs = Math.cos(l.yaw), sn = Math.sin(l.yaw), N = 6, P = (x, y, z) => [l.x + x * cs + z * sn, l.H + y, l.z - x * sn + z * cs], lit = (k) => new THREE.Color(1, 1, 1.04).multiplyScalar(TOWER_LEG[0] + ((TOWER_LEG[1] - TOWER_LEG[0]) * k) / N);
        for (const x of LEG_X) {
          const at = (i, k) => { const r = 0.275 + (0.275 * k) / N, [a, b] = [[-r, -r], [r, -r], [r, r], [-r, r]][i % 4]; return P(x + a, LEG_TOP - (5.85 * k) / N, b - 0.45); };
          for (let k = 0; k < N; k++) for (let i = 0; i < 4; i++) {
            legs.beam(at(i, k), at(i, k + 1), 0.2, lit(k + 0.5));
            legs.beam(at(i + (k % 2), k), at(i + 1 - (k % 2), k + 1), 0.11, lit(k + 0.5));
          }
        }
        for (const y of [-4.5, -5.1]) legs.beam(P(LEG_X[0], y, -0.45), P(LEG_X[2], y, -0.45), 0.24, lit(3.3));
        for (const [x, y] of ROOF) M.glow.flat(P(x - 0.27, y + 0.31, 0.62), P(x + 0.27, y + 0.31, 0.62), P(x + 0.27, y + 0.36, 0.2), P(x - 0.27, y + 0.36, 0.2), [0, 1, 0], VISOR);
      }
    } else {
      solid(mergeGeometries(heads), standard({ color: gray(0.4), roughness: 0.6 })).name = 'lamp_rack'; // 아연 도금한 철
      burn.mats.push(basic({ map: lampTexture(), color: LAMP }));
      group.add(Object.assign(new THREE.Mesh(mergeGeometries(fronts), burn.mats[0]), { name: 'lamp_panel' }));
    }
    const facing = (pts, size, c) => {
      const halo = glowPoints(pts, size, c, glowTex);
      halo.geometry.setAttribute('facing', new THREE.Float32BufferAttribute(faces, 3));
      halo.material.onBeforeCompile = (sh) => {
        sh.uniforms.uHalo = haloRoot;
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec3 facing;\nvarying float vFace;')
          // 점은 가운데가 화면을 벗어나면 통째로 잘린다 — 비행이 곁을 스치는 가까운 탑(90m 안)은 화면 끝에 닿기 전에 서서히 끈다
          .replace('#include <project_vertex>', '#include <project_vertex>\nfloat edgeK = 1.0 - smoothstep(0.6, 0.98, max(abs(gl_Position.x), abs(gl_Position.y)) / max(gl_Position.w, 0.001)) * (1.0 - smoothstep(90.0, 130.0, gl_Position.w));\nvFace = smoothstep(-0.25, 0.55, dot(normalize(cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz), facing)) * edgeK;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vFace;\nuniform float uHalo;')
          .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor *= vFace * uHalo;');
      };
      return halo;
    };
    // 연무에 번진 큰 빛무리: 가우스 감쇠(끝에서 0 으로 매끈히 — 선형 기울기 그림은 끝 테두리가 원판으로 보여 달처럼 읽힌다)
    const haze = paint(128, 128, (x) => {
      const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      for (let i = 0; i <= 16; i++) gr.addColorStop(i / 16, `rgba(255,255,255,${Math.exp(-7 * (i / 16) ** 2) * (1 - i / 16)})`);
      x.fillStyle = gr;
      x.fillRect(0, 0, 128, 128);
    });
    const big = facing(glows, 65, new THREE.Color(...REAL.haze));
    big.material.map = haze;
    owned.push(haze);
    // 전체 보기·구역 보기(skyK 0.5 아래)에서는 옛 반경(130)과 옛 세기로 — 멀리서 탑 머리가 점으로 줄면 '빛이 저기서 온다'가 안 읽힌다.
    // 반경 절반은 좌석 시야(대구 '달')를 위한 것이다. 어느 보기에서도 화면 지름 40px(빛무리가 눈에 띄는 폭 20px 남짓) 밑으로는 줄지 않는다
    const haloCompile = big.material.onBeforeCompile;
    big.material.onBeforeCompile = (sh, r) => {
      haloCompile(sh, r);
      sh.uniforms.uHaze = skyK;
      sh.uniforms.uPx = { value: px };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uHaze, uPx;\nvarying float vNear;')
        .replace('#include <fog_vertex>', `#include <fog_vertex>
vNear = smoothstep(0.5, 1.0, uHaze);
vFace = max(vFace, 0.62 * (1.0 - vNear) * edgeK); // 등지고 선 탑도 제 빛에 둘레 공기가 뜬다(좌석 시야는 그대로). 화면 끝에서 끄는 몫은 남긴다
gl_PointSize = max(gl_PointSize * (2.0 - vNear), 40.0 * uPx);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vNear;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.25 - 0.25 * vNear;');
    };
    group.add(facing(glows, 16, new THREE.Color(1.0, 1.05, 1.2)), big);
    // 빛 원뿔: 근원이 밝고 끝으로 사라지며, 원뿔 면을 비스듬히 보는 윤곽 쪽이 옅다(마주 볼 때는 거의 사라지고 머리의 둥근 번짐이 그 몫을 한다 — 가장자리를 덜 죽이면 가까운 원뿔이 곧은 띠로 선다). 좌석 시야(skyK 1)에서만 보인다 — 전체 보기(0.4)·구역 보기(0.25)에서는 위에서 내려다본 원뿔이 빛이 아니라 반투명 갓으로 읽힌다
    const beam = new THREE.Mesh(mergeGeometries(cones), new THREE.ShaderMaterial({
      // uLid: 잠실은 탑 넷이 지붕 위라 원뿔이 지붕을 지난다 — 램프에서 지붕 윗면까지 사라져, 지붕 밑에서 볼 때 밑면 앞에 찢어진 조각처럼 겹치지 않는다. 외야 탑은 자르지 않는다.
      // 가까운 탑(68~139m)은 머리가 지붕이나 화면 끝에 가리고 빛줄기만 하늘에 띠로 뜬다(301 · 330) — 100m 안은 그리지 않는다. 머리가 화면에 드는 탑은 모두 141m 밖이다. 다른 구장은 0(그대로)
      uniforms: { uHaze: skyK, uHalo: haloRoot, uLid: { value: jamsil ? g.tiers.find((t) => t.canopy).canopy.y + ROOF_LIFT + 0.3 : 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: `varying float vAlong; varying float vEdge; varying float vY; varying float vOn; varying float vFar;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vY = (modelMatrix * vec4(position, 1.0)).y;
          vAlong = 1.0 - uv.y;
          vOn = uv.x;
          vFar = length(mv.xyz);
          vEdge = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform float uHaze, uHalo, uLid; varying float vAlong; varying float vEdge; varying float vY; varying float vOn; varying float vFar;
        void main() { float a = clamp(1.0 - vAlong, 0.0, 1.0), lid = uLid > 0.0 ? mix(1.0, smoothstep(uLid, uLid + 7.2, vY), vOn) * smoothstep(100.0, 140.0, vFar) : 1.0; gl_FragColor = vec4(vec3(0.86, 0.93, 1.0) * 0.3 * uHalo * uHalo * smoothstep(0.5, 1.0, uHaze) * a * a * lid * smoothstep(0.15, 0.75, vEdge), 1.0); }`, // pow 는 음수 밑에서 NaN 이 되고 번짐이 그것을 화면 전체로 키운다 — 보간 끝에서 1 - vAlong 이 -0 아래로 샌다
    }));
    beam.userData.noAO = true;
    group.add(beam);
  }

  // ---- 모은 면을 메시로 ----
  // 바탕색: 색 표(KIND)는 예전 남색 밤에 맞춘 짙은 남회색(실제의 20분의 1)이라, 밝기 차례만 남기고 실제 반사율로 옮긴다. 흰 선 · 노란 기둥처럼 밝은 칠은 그대로
  // 그림자 지도가 없는 탑은 지붕과 의자를 뚫고 들어온다 — 그 탑들의 빛에만 가림 값 k 를 곱한다(지붕 기구 · 달빛 · 그림자를 드리우는 탑은 그대로).
  // 탑을 바꿔 꽂느라 그림자를 잠깐 푸는 동안(shadowIntensity 0)은 그림자 탑도 같은 가림을 받아, 꽂는 프레임에 밝기가 이어진다. 등 차례는 three 가 그림자 등을 앞으로 모은 뒤 장면에 넣은 순서(탑 → 지붕 스포트)다
  // 탑에서 60m 안쪽은 60m 에 있는 만큼만 받는다 — 잠실은 탑이 3층 끝에서 23m 라 그 앞 콘크리트와 의자가 하얗게 타서 번진다. 그 밖은 그대로고, 감쇠가 없는 돔(decay 0)은 늘 1 이다
  // 잠실 좌석 시야에서 카메라 20~45m 안: 그림자 탑의 빛이 6 에 못 미치는 자리는 거기까지(많아야 5.5배) 올린다 — 폴 옆(101 · 120)은 주광이 150m 밖에서 와 1.7 뿐이라 앞쪽이 고르게 어둡고 그늘이 읽히지 않았다. 104 는 4.4 · 411 은 11.
  // 그늘을 셈하기 전의 양으로 정하니 그늘은 그늘로 남고, 이미 밝은 자리는 그대로다. 반사광(directSpecular)은 올리지 않는다 — 팔걸이가 하얗게 번진다. own 은 재질마다 더 올려 받는 몫, take 는 그 뒤에 덜어 내는 몫(밝은 콘크리트는 그냥 두면 흰 벽 · 흰 계단이 된다 — 104 · 118)
  // 거는 만큼(uKey)은 그림자 세기가 아니라 탑의 p.key 를 따른다 — 다른 자리로 날며 그림자를 풀었다 거는 동안 앞 의자와 벽이 번쩍이지 않는다. 그림자 자리에서 밀려난 탑도 0.35초에 걸쳐 내려놓으므로 여섯 탑 모두에 건다
  const leak = (k, own = '1.0', take = '1.0') => THREE.ShaderChunk.lights_fragment_begin.replace(/(getSpotLightInfo[^;]*;\nif [^{]*\{)([\s\S]*?)(RE_Direct\([^;]*;)/, `$1
#if ( UNROLLED_LOOP_INDEX < ${towers.length} )
keyK = 1.0;
if ( uKey[ i ] > 0.0 ) keyK = mix( 1.0, mix( 1.0, clamp( 6.0 / max( directLight.color.g, 0.01 ), 1.0, 5.5 ), ${own} ) * ${take}, uKey[ i ] * (1.0 - smoothstep( 20.0, 45.0, length( geometryPosition ) )) );
keySpec = reflectedLight.directSpecular;
#endif
$2#if ( UNROLLED_LOOP_INDEX < ${towers.length} )
directLight.color *= pow( min( 1.0, length( spotLight.position - geometryPosition ) / 60.0 ), spotLight.decay );
directLight.color *= keyK;
if ( uEaveOn > 0.0 ) directLight.color *= underEave( inverseTransformDirection( directLight.direction, viewMatrix ), length( spotLight.position - geometryPosition ), length( geometryPosition ), uEave[ i ] );
#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
directLight.color *= mix(${k}, 1.0, spotLightShadows[ i ].shadowIntensity);
#else
directLight.color *= ${k};
#endif
#endif
$3
#if ( UNROLLED_LOOP_INDEX < ${towers.length} )
if ( keyK > 1.0 ) reflectedLight.directSpecular = keySpec + (reflectedLight.directSpecular - keySpec) / keyK;
#endif`);
  // 지붕 그늘(처마에서 들어간 깊이)은 머리 위에서 오는 빛에만 — 맞은편 탑의 낮은 빛(높이각 17° 아래)은 처마 밑으로 그대로 들어오고 30° 를 넘으면 다 가린다
  const roofK = (v) => `mix(1.0, ${v}, smoothstep(0.3, 0.5, inverseTransformDirection(directLight.direction, viewMatrix).y))`;
  // 좌석 줄 사이 바닥(위를 보는 짙은 디딤판)은 앞뒤 의자에 가려 낮은 각의 탑 빛을 거의 못 받는다(여섯 등이 다 그림자를 드리울 때의 밝기에 맞춘 값)
  const TREAD = KIND.tread[1].r * 0.2126 + KIND.tread[1].g * 0.7152 + KIND.tread[1].b * 0.0722; // 디딤판 색의 밝기 — 이보다 어두운 바닥만 고른다
  const shut = (take) => `float openK = 1.0 - ${low ? '0.4' : '0.62'} * (1.0 - smoothstep(${(TREAD * 1.03).toFixed(5)}, ${(TREAD * 1.08).toFixed(5)}, cl)) * step(0.7, inverseTransformDirection(normal, viewMatrix).y);\n` + leak('openK', '1.0', take);
  const seatPaint = (mat, key, body, light) => {
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\nvec3 c0 = max(diffuseColor.rgb, vec3(0.0));\nfloat cl = dot(c0, vec3(0.2126, 0.7152, 0.0722));\ndiffuseColor.rgb = mix(c0, ${body}, 1.0 - smoothstep(0.2, 0.4, cl));`);
      leaky(sh, light);
    };
    mat.customProgramCacheKey = () => key;
    return mat;
  };
  const conc = seatPaint(standard({ vertexColors: true, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), 'conc', `c0.g > 1.5 * max(c0.r, c0.b) ? ${glsl3(REAL.grass)} * cl / 0.154 : ${glsl3(REAL.conc)} * min(1.0, sqrt(cl / 0.07)) * mix(mix(1.0, uPale, smoothstep(${(TREAD * 1.03).toFixed(5)}, ${(TREAD * 1.08).toFixed(5)}, cl)), 1.0, max(uFocus, uAll))`, shut(`mix(1.0, 0.25, smoothstep(${(TREAD * 1.03).toFixed(5)}, ${(TREAD * 1.08).toFixed(5)}, cl))`)); // 밝은 콘크리트만 주광을 덜 받는다 — 난간 강철은 그대로
  { // uPale: 전체 보기에서만 통로와 벽의 콘크리트를 가라앉힌다(좌석 줄 바닥은 뺀다) — 의자 줄보다 먼저 보이는 흰 띠가 되지 않게
    const paint = conc.onBeforeCompile;
    conc.onBeforeCompile = (sh) => {
      paint(sh);
      Object.assign(sh.uniforms, { uFocus: U.uFocus, uAll: U.uAll, uPale: { value: 0.22 } });
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFocus, uAll, uPale;')
        // 구역 보기: 벽과 층 앞 띠가 고른 구역의 의자보다 밝지 않게(좌석 줄의 디딤판은 아래 uGate 가 맡는다). 좌석 시야(uAll)는 절반 — 출입구 벽이 의자 사이의 흰 조각으로 뜬다(317). 휴대폰은 때와 얼룩을 입히는 표면 결이 없어 둘레의 난간벽과 발밑이 희게 뜬다 — 가까운 콘크리트를 한 번 더 낮춘다(잔디 언덕은 빼고)
        .replace('#include <lights_physical_fragment>', `diffuseColor.rgb *= 1.0 - (0.68 * uFocus + 0.5 * uAll) * smoothstep(${(TREAD * 1.03).toFixed(5)}, ${(TREAD * 1.08).toFixed(5)}, cl);\nfloat gateD = length(vViewPosition); // 출입구 옆벽: 바로 옆은 콘크리트로 읽히게 밝힌다. 20~105m 는 의자 사이의 흰 조각으로 뜨지 않게 묻고, 건너편은 출입구로 읽히게 밝힌다\ndiffuseColor.rgb *= 1.0 + (1.95 - 2.5 * smoothstep(8.0, 20.0, gateD) + 4.55 * smoothstep(105.0, 130.0, gateD)) * uAll * step(distance(c0, ${glsl(CREAM)}), 0.002);\n${low ? '\ndiffuseColor.rgb *= 1.0 - 0.7 * uAll * step(c0.g, 1.5 * max(c0.r, c0.b)) * (1.0 - smoothstep(20.0, 45.0, length(vViewPosition)));' : ''}\n#include <lights_physical_fragment>`);
    };
  }
  if (surf) {
    const paint = conc.onBeforeCompile;
    conc.onBeforeCompile = (sh) => {
      paint(sh);
      sh.uniforms.uBowl = bowlK;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBowl;\nvarying float vBowl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBowl = aBowl;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uBowl;\nvarying float vBowl;').replace('#include <lights_physical_fragment>', 'diffuseColor.rgb *= 1.0 - uBowl * vBowl;\n#include <lights_physical_fragment>');
      wearConc(sh, surf.u, 'sweep');
      // 구역 보기의 크림색 벽과 콘코스 바닥: 54~86m 앞의 지붕 끝이 칼 같은 선으로 가로지른다(317) — 그라운드(uShadeOn)와 같은 까닭으로 실제 등판이면 십수 m 로 풀릴 선이다.
      // 그늘 지도 대신 고른 값(0.6 = 볕과 그늘의 사이)을 준다. 의자 밑 디딤판은 그대로 그늘을 받는다. isCream 은 wearConc 의 것
      sh.uniforms.uWallShade = wallShade;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uWallShade;')
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\nbool openWall = isCream > 0.5 || distance(c0, ${glsl(KIND.walk[1])}) < 0.002;`)
        .replace('( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap', 'openWall && uWallShade[ i ] < 0.5 ? mix( 1.0, 0.6, spotLightShadow.shadowIntensity ) : ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap');
    };
  }
  {
    // 의자 밑과 뒤(좌석 줄의 디딤판 · 챌판 — 푸르고 디딤판보다 밝지 않은 것)는 앞뒤 의자에 가려 어둡다: 가까이 볼 때 0.35 배, 전체 보기 0.4 배(줄 사이가 골로 파여 관중석이 칠한 판으로 읽히지 않는다). 발밑(8~20m)은 그대로
    const paint = conc.onBeforeCompile;
    conc.onBeforeCompile = (sh) => {
      paint(sh);
      sh.uniforms.uGate = U.uGate;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGate;')
        .replace('#include <roughnessmap_fragment>', `diffuseColor.rgb *= 1.0 - max(0.65 * uGate * smoothstep(8.0, 20.0, length(vViewPosition)), 0.6 * (1.0 - max(uFocus, uAll))) * step(c0.g * 1.15, c0.b) * step(cl, ${(TREAD * 1.03).toFixed(5)});\n#include <roughnessmap_fragment>`);
    };
  }
  // 파울 폴: 바로 뒤에 좌석이 있어 둥근 기둥으로 세우고, 노란 칠을 가라앉혀 탑 빛에 하얗게 타서 번지지 않게 한다
  {
    // 기둥 둘레로 밝은 쪽과 그늘진 쪽이 있고(u), 밑동은 흙과 공에 닳았다(v 는 높이, 4m 마다 판을 이은 자리). 광고판과 셰이더를 나눠 쓴다 — 폴 하나 때문에 따로 지으면 첫 화면이 늦는다
    const skin = (h) => paint(64, 1024, (x) => {
      const m = 1024 / h, g0 = x.createLinearGradient(0, 0, 64, 0);
      [[0, 0.5], [0.16, 0.95], [0.3, 1], [0.5, 0.62], [0.72, 0.3], [0.86, 0.34], [1, 0.5]].forEach(([u, v]) => g0.addColorStop(u, `hsl(0 0% ${100 * Math.sqrt(v)}%)`));
      x.fillStyle = g0; x.fillRect(0, 0, 64, 1024);
      const g1 = x.createLinearGradient(0, 1024, 0, 1024 - 2.4 * m); g1.addColorStop(0, 'rgba(60,40,24,0.75)'); g1.addColorStop(0.3, 'rgba(60,44,30,0.3)'); g1.addColorStop(1, 'rgba(60,44,30,0)');
      x.fillStyle = g1; x.fillRect(0, 0, 64, 1024);
      for (let y = 4; y < h; y += 4) { x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(0, 1024 - y * m, 64, 2); x.fillStyle = 'rgba(255,255,255,0.3)'; x.fillRect(0, 1026 - y * m, 64, 1); }
    }, false);
    for (const fp of g.foulPoles) {
      const map = skin(fp.height), yaw = Math.atan2(fc[0] - fp.x, fc[1] - fp.z) + (fp.x < 0 ? 1 : -1), y = g.fence.h.at(fp.x < 0 ? 0 : -1);
      owned.push(map);
      // 기둥 + 담장 위아래를 무는 띠 둘 + 밑의 플랜지. 콘크리트 받침은 흙 위로 조금만 나온다
      const mat = standard({ map, color: color('#e8b52c').multiplyScalar(0.46), roughness: 0.42 }), ring = (r, h, at) => solid(new THREE.CylinderGeometry(r, r, h, 20).rotateY(yaw).translate(fp.x, at, fp.z), mat);
      ring(0.14, fp.height, fp.height / 2).frustumCulled = false; // three 는 그림자 재질 하나를 나눠 써서, 모형(인스턴스) 다음에 처음 오는 보통 메시가 바뀌면 셰이더가 새로 걸린다 — 고척은 전체 보기에서 폴이 빠졌다가 구역으로 날아가는 도중에 멈칫한다
      ring(0.165, 0.1, y - 0.3); ring(0.165, 0.1, y + 0.3); ring(0.24, 0.05, 0.12);
      M.conc.box(fp.x, 0.05, fp.z, 0.34, 0.05, 0.34, yaw, KIND.stair[1]);
    }
  }
  solid(surf ? bowled(M.conc.geometry()) : M.conc.geometry(), conc).name = 'conc';
  if (!(await step(0.64))) return bail();
  // 외벽 콘크리트: 광장 가로등 빛(aPlaza — 벽 아래쪽이 등 자리마다 밝고 위로 가라앉는다)과 1.5m 마다 거푸집 줄눈(세로 면만)
  const faceGeo = M.face.geometry();
  plazaLit(faceGeo, jamsil && ((x, y, z, nx, ny) => (y > 13 && Math.abs(ny) < 0.8 ? 0.0022 : 0))); // 잠실 위 띠 · 갈비 · 글자판은 복도와 관람석에서 새는 빛을 받는다(가로등에서 멀다)
  if (!(await step(0.66))) return bail();
  const faceMat = standard({ vertexColors: true, color: gray(0.65), roughness: 0.9, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  faceMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPlaza;\nvarying float vPlaza;\nvarying vec2 vFy;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlaza = aPlaza;\nvFy = vec2((modelMatrix * vec4(position, 1.0)).y, abs(normal.y));');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vPlaza;\nvarying vec2 vFy;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat jd = abs(fract(vFy.x / 1.5) - 0.5) * 1.5;\ndiffuseColor.rgb *= 1.0 - 0.25 * (1.0 - smoothstep(0.015, 0.015 + 1.5 * fwidth(vFy.x), jd)) * step(vFy.y, 0.5);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse += material.diffuseContribution * vPlaza * vec3(0.95, 0.97, 1.0) * 180.0;');
  };
  faceMat.customProgramCacheKey = () => 'face';
  solid(faceGeo, faceMat);
  if (signGeo) group.add(new THREE.Mesh(signGeo, standard({ transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, map: paint(1024, 176, (x) => {
    x.fillStyle = '#1d3a78'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '900 118px "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
    [...'야구장'].forEach((c, i) => x.fillText(c, (i * 2 + 1) * 170.7, 68));
    x.font = '700 24px Arial, sans-serif'; x.fillText('BASEBALL  STADIUM', 512, 152);
  }) })));
  const iron = (key, light = shut()) => { const mat = seatPaint(standard({ vertexColors: true, roughness: 0.5, shadowSide: THREE.DoubleSide }), key, 'vec3(max(cl, 0.16))', light), paint = mat.onBeforeCompile; mat.onBeforeCompile = (sh) => { paint(sh); dull(sh); }; return mat; }, steel = iron('steel');
  // 잠실 지붕 밑면(골판)은 번들거리지 않는다 — 매끈한 한 장으로 두면 건너편 탑이 스치듯 비춘 정반사가 휴대폰 301 의 왼쪽 위를 하얗게 태운다(모형이 없는 화면에서만 보인다)
  const steelPaint = steel.onBeforeCompile;
  steel.onBeforeCompile = (sh) => {
    steelPaint(sh);
    sh.uniforms.uMatte = { value: +jamsil };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uMatte;')
      .replace('#include <lights_physical_fragment>', 'roughnessFactor = max(roughnessFactor, uMatte * step(0.7, -inverseTransformDirection(normal, viewMatrix).y));\n#include <lights_physical_fragment>');
  };
  solid(M.steel.geometry(), steel).name = 'steel';
  // 잠실은 탑이 지붕 바로 위에 있다 — 그림자를 드리우지 않는 탑의 빛이 지붕을 뚫지 않게, 8~13도보다 높은 데서 오는 탑 빛을 뺀다(맞은편과 외야의 탑은 그보다 낮아 그대로 받는다). 모형(kitMats.roof)은 밑면의 기울기로 더 곧게 가른다
  const truss = solid(M.truss.geometry(), jamsil ? iron('under', leak('(1.0 - smoothstep(0.14, 0.22, inverseTransformDirection(directLight.direction, viewMatrix).y))')) : steel, false);
  truss.name = 'truss';
  if (girders.length) group.add(...girders);
  if (kit) group.add(kitRails(kit, g, kitMats, jamsil));
  if (kit) group.add(kitFront(kit, g, lowest, kitMats));
  if (real) group.add(kitBullpen(kit, { steel_dark: kitMats.cover, rubber: kitMats.cover, concrete: kitMats.steel_dark })); // 밤 사진의 불펜 울타리는 덮개도 밑단도 짙은 남색이다
  // 통로 계단은 전체 보기에서 스스로 빛나 그릇의 방사형 짜임이 흰 선으로 읽힌다
  // 좌석·통로 셰이더가 같은 탑 자리·겨냥으로 빛 받는 만큼을 셈한다(towerKey). 세기는 합이 1 이 되게 나눠 탑 수가 달라도 같은 눈금이고(돔은 모든 면이 천장 등을 마주 봐 값이 커서 0.85 로 맞춘다), 빈 칸은 0. 돔 블록이 탑 자리를 옮길 수 있어 그 뒤(재질을 짓기 직전)에 읽는다
  const towerU = {
    uTowerP: { value: [...Array(6)].map((_, i) => (posts[i] ? new THREE.Vector4(posts[i].x, posts[i].y, posts[i].z, (posts[i].w / posts.reduce((t, p) => t + p.w, 0)) * (g.dome ? 0.85 : 1)) : new THREE.Vector4(0, 1, 0, 0))) },
    uTowerA: { value: [...Array(6)].map((_, i) => new THREE.Vector3(...(posts[i]?.aim ?? [0, 0, 0]))) },
    uCone: { value: g.dome ? new THREE.Vector2(-0.3, 0.95) : new THREE.Vector2(0.7, 0.97) },
    uBowl: bowlK,
  };
  // 통로 계단이 받는 빛은 좌석과 같다: 제 색 × 전체 세기(uGlow — emissiveIntensity 로 넘긴다) × 탑 빛(계단 면의 법선으로) × 지붕 그늘(uv.x), 같은 거리 규칙
  const CONC = `${glsl3(REAL.conc)} * mix(diffuseColor.g / ${AISLE.g.toFixed(4)}, 1.0, uFocus)`; // 구역 보기에서는 챌판도 디딤판과 같은 콘크리트다 — 색까지 다르면 검은 줄과 흰 줄이 번갈아 선다(고척 207)
  const aisleMat = standard({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, emissive: 0xffffff, emissiveIntensity: GLOW * (low ? 1.4 : 1) }); // low 는 번짐이 약해 좌석 면이 어둡게 나온다 — 같은 밝기로 보이게 올린다
  aisleMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, towerU, { uFocus: U.uFocus, uDeep: U.uDeep, uAll: U.uAll, uStep: { value: 0.18 }, uStepNear: { value: jamsil ? new THREE.Vector2(0.25, 0.25) : new THREE.Vector2(0.055, 0.024) } }); // uStep: 계단 밝기 — 콘크리트 중간 회색(좌석 시야에는 0.6, 구역 보기는 uStepNear = 챌판 · 디딤판), 챌판도 덜 어두워 디딤판 끝이 흰 줄로 서지 않는다. 잠실 밖은 의자가 한 색이라 계단이 먼저 읽힌다 — 옆 의자보다 어둡게, 위에서 빛을 받는 디딤판을 더 낮춰 줄무늬를 없앤다
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBowl;\nvarying float vKey, vDeep, vSide;\nuniform float uDeep;' + TOWER_GLSL).replace('#include <begin_vertex>', '#include <begin_vertex>\nvKey = towerKey((modelMatrix * vec4(position, 1.0)).xyz, normalize(mat3(modelMatrix) * normal)) * uv.x;\nvSide = uv.y;\nvDeep = ' + deep('uv.x', 'position', 'distance((modelMatrix * vec4(position, 1.0)).xyz, cameraPosition)', '1.5', '2.6') + ' * bowlLit(aBowl);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vKey, vDeep, vSide;\nuniform float uFocus, uAll, uStep;\nuniform vec2 uStepNear;')
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat cutK = mix(mix(0.5, 1.25, step(0.7, diffuseColor.g / ${AISLE.g.toFixed(4)})) * (0.35 + 0.65 * smoothstep(0.1, 0.6, vSide)), 1.0, max(uFocus, uAll)); // 전체 보기: 챌판과 디딤판을 갈라 단이 보이고, 한쪽은 옆 의자의 그늘에 잠겨 파인 골로 읽힌다\ndiffuseColor.rgb = cutK * ${CONC} * mix(mix(uStep, 0.6, uAll), mix(uStepNear.x, uStepNear.y, step(0.7, diffuseColor.g / ${AISLE.g.toFixed(4)})), uFocus) * vDeep * (1.0 - ${low ? '0.75 * uAll' : '0.5 * uEaveOn'} * (1.0 - smoothstep(20.0, 45.0, length(vViewPosition))));`) // 콘크리트 색. 구역 보기에서는 흰 줄로 서지 않게, 잠실 좌석 시야의 가까운 계단은 흰 조각으로 타지 않게(104) 한 단 어둡게
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb * smoothstep(25.0, 90.0, length(vViewPosition)) * vKey;');
    leaky(sh, leak('1.0', '1.0', '0.3'));
    if (surf) wearConc(sh, surf.u, 'aisle', 'diffuseColor.rgb');
  };
  solid(bowled(M.aisle.geometry()), aisleMat, false);
  const padMats = [M.pad, M.fence].map((o, i) => solid(o.geometry(), standard({ map: padTexture(i > 0 || jamsil), roughness: jamsil ? 0.5 : 0.7, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })).material);
  const hushed = (sh) => { // 구역 보기: 담장 광고의 흰 글자와 흰 판을 낮춘다 — 짙은 바탕은 그대로 두고 고른 구역보다 먼저 읽히지 않게
    Object.assign(sh.uniforms, { uHush: U.uFocus, uAll: U.uAll, uCap: { value: jamsil ? 0 : 1 } });
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHush, uAll, uCap;')
      // 잠실 밖의 좌석 시야: 탑이 바로 뒤에 선 담장의 흰 판이 등처럼 타서 번지지 않게 밝기를 묶는다(대구 V1)
      .replace('#include <opaque_fragment>', 'outgoingLight /= mix(1.0, max(1.0, max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)) / 0.8), uAll * uCap);\n#include <opaque_fragment>')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 1.0 - 0.65 * uHush * smoothstep(0.1, 0.4, dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));');
  };
  const sheen = glossed(jamsil ? 0.25 : 1); // 스치는 탑 빛의 반사가 잠실의 남색 벽을 연보라로 띄운다(밤 · 흐린 날 사진의 앞벽은 짙은 남색)
  for (const mat of padMats) mat.onBeforeCompile = (sh) => { sheen(sh); hushed(sh); }; // 잠실 밖의 내야 앞벽은 광고가 패드 그림에 들어 있다
  const adMat = M.ad.count ? solid(M.ad.geometry(), standard({ map: adAtlas(true), roughness: jamsil ? 0.5 : 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), false).material : null;
  if (adMat) adMat.onBeforeCompile = padMats[0].onBeforeCompile;
  // 잠실 구역 번호판(0.56 × 0.72m): 앞 밴드는 앞벽 안쪽에 좌석을 보고, 가로 통로 뒤 밴드는 유리 난간에 통로를 보고 붙는다. 벽과 난간보다 낮아 앞을 더 가리지 않는다.
  // 외야(4xx)는 근거 사진이 없어 달지 않는다. 자리는 구역마다 홈에 가까운 쪽 통로 옆 — 폴 쪽 끝은 벽이 둥글게 말린다(유리는 통로 자리가 비어 2m 떨어진다)
  let blockMat = null;
  if (jamsil && !low) { // low 는 글자 그림(1024 × 1600)과 그리기 한 번을 아낀다
    const list = model.sections.filter((s) => s.kind === 'seats' && g.sections[s.id].curve === 'infield'), { map, uv } = blockPlates(list), B = mesher();
    list.forEach((s, k) => {
      const sh = g.sections[s.id], band = tierById[sh.tier].bands[sh.band], glass = sh.band > 0, d = band.d[0] + (glass ? -0.06 : 0.02), y = band.y[0] + (glass ? 0.18 : 0.03);
      const off = glass ? 2 : 0.35, e = +(sh.t[0] + sh.t[1] < 1), a = g.pointAt(sh.curve, sh.t[e], d);
      let dt = (e ? -off : off) / g.curves[sh.curve].length, q;
      for (let i = 0; i < 3; i++) { q = g.pointAt(sh.curve, sh.t[e] + dt, d); dt *= off / Math.hypot(q.x - a.x, q.z - a.z); } // 홈 뒤 부채꼴에서는 t 가 거리에 비례하지 않는다
      const f = glass ? -1 : 1, N = [q.nx * f, 0, q.nz * f];
      const face = (n, off, cell) => { // n 쪽에서 보아 글자가 바로 읽힌다
        const P = (r, h) => [q.x + n[2] * r + n[0] * off, y + h, q.z - n[0] * r + n[2] * off], [u0, v0, u1, v1] = uv(cell);
        B.flat(P(-0.28, 0), P(0.28, 0), P(0.28, 0.72), P(-0.28, 0.72), n, gray(1), [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
      };
      face(N, 0.01, k);
      face([-N[0], 0, -N[2]], 0.01, list.length);
    });
    blockMat = standard({ map, roughness: 0.6 });
    blockMat.onBeforeCompile = capped;
    solid(B.geometry(), blockMat, false).name = 'block_plate';
  }
  if (M.rimAd.count) solid(M.rimAd.geometry(), standard({ map: rimAds(), roughness: 0.6 }), false).name = 'rim_ribbon';
  const signMat = M.sign.count ? solid(M.sign.geometry(), standard({ map: adAtlas(), roughness: 0.6 }), false).material : null;
  const glowMat = basic({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  if (jamsil) { // 앉은 자리에서는 머리 위 지붕 기구의 렌즈(이 메시에서 1.5 를 넘는 색은 렌즈와 탑 등갓에 맺힌 빛뿐)를 절반 밝기로 — 번짐이 그라운드보다 먼저 보이지 않게. 구역 보기는 그대로다
    glowMat.onBeforeCompile = (sh) => {
      sh.uniforms.uAll = U.uAll;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uAll;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= (1.0 - 0.5 * uAll * step(1.5, vColor.g)) * (1.0 + 1.5 * uAll * step(abs(vColor.b - 1.04 * vColor.g), 0.001) * step(abs(vColor.r - vColor.g), 0.001)); // 뒤의 것은 탑 다리(TOWER_LEG 의 색조) — 등 둘레의 공기보다 밝아야 받침으로 읽힌다');
    };
    glowMat.customProgramCacheKey = () => 'lens';
  }
  group.add(new THREE.Mesh(M.glow.geometry(), glowMat));
  if (far) group.add(far.cars = new THREE.Mesh(far.geo, glowMat));
  const legMat = legs.count ? Object.assign(glowMat.clone(), { onBeforeCompile: glowMat.onBeforeCompile, customProgramCacheKey: glowMat.customProgramCacheKey }) : null;
  if (legMat) group.add(Object.assign(new THREE.Mesh(legs.geometry(), legMat), { name: 'tower_leg' }));
  const ribbonMat = basic({ map: ribbonTex, color: gray(1.5) });
  // 띠 높이가 13화소 아래로 내려가면(화소 하나에 그림 5점, 8.5점에서 온전히) 글자를 낱말 크기의 흐린 빛으로 뭉갠다 — 바탕은 어두운 채 대비만 낮아, 깨진 흰 조각도 흰 띠도 되지 않는다
  ribbonMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `float rh = length(vec2(dFdx(vMapUv.y), dFdy(vMapUv.y))) * 64.0;
diffuseColor *= mix(texture2D(map, vMapUv), 0.3 * textureLod(map, vMapUv, 7.0) + 0.36 * textureLod(map, vMapUv, 3.5), smoothstep(5.0, 8.5, rh));`);
  };
  group.add(new THREE.Mesh(M.ribbon.geometry(), ribbonMat));
  const ROOM_LIT = new THREE.Color(1.2, 1.08, 0.9), roomMat = basic({ map: roomTexture(), color: ROOM_LIT.clone() });
  if (M.room.count) group.add(new THREE.Mesh(M.room.geometry(), roomMat));
  // 기구 빛 자국: 위 가운데(기구 바로 밑)가 가장 밝고 아래로 부채꼴로 퍼지며 거리의 제곱으로 옅어진다. 윗선은 기구 원뿔이 벽을 자른 곡선(가운데가 높고 옆으로 처진다)
  const poolTex = paint(64, 128, (x) => {
    const img = x.createImageData(64, 128), S = THREE.MathUtils.smoothstep;
    const wide = jamsil ? 0.045 : 0.025; // 번지는 넓이: 잠실은 벽을 타고 넓게 내려온다
    for (let j = 0; j < 128; j++) for (let i = 0; i < 64; i++) {
      const u = (i + 0.5) / 64 - 0.5, v = 1 - (j + 0.5) / 128, dy = 0.84 - v;
      img.data[(j * 64 + i) * 4 + 3] = 255 * S(dy - Math.hypot(u, 0.08), -0.15, 0.3) * (wide / (u * u + dy * dy + wide)) * S(0.5 - Math.abs(u), 0, jamsil ? 0.3 : 0.18) * S(v, 0, 0.25);
    }
    img.data.forEach((_, n) => { if (n % 4 < 3) img.data[n] = 255; });
    x.putImageData(img, 0, 0);
  }, false);
  owned.push(poolTex);
  if (M.pool.count) group.add(new THREE.Mesh(M.pool.geometry(), basic({ map: poolTex, vertexColors: true, color: jamsil ? new THREE.Color(1.5, 1.2, 0.86) : new THREE.Color(0.95, 1.08, 1.4), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  // 더그아웃 형광등 빛 자국은 줄 빛이라 둥근 번짐(glowTex) 그대로
  if (M.dpool.count) group.add(new THREE.Mesh(M.dpool.geometry(), basic({ map: glowTex, vertexColors: true, color: new THREE.Color(0.95, 1.08, 1.4), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  // 골판과 바닥판의 이음매: uv.x 정수마다 한 줄(화소보다 가늘어지면 옅어진다). uv.y 는 길의 안쪽 0 ~ 바깥 난간 1 — 안쪽 광고판과 난간벽 밑이 어둡고, 난간의 등(24m 마다) 밑이 옅게 밝다. 지붕의 v 는 0.5 ~ 0.5012 에 몰아 두고(처마 0.5 → 뒤 0.501, 뒷벽 바깥 0.5012) 셰이더가 rd 로 펴서 골 · 겹침 · 탑 빛을 입힌다
  const seamed = (mat) => {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, towerU);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSeam;\nvarying vec3 vTopP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeam = uv;\nvTopP = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSeam;\nvarying vec3 vTopP;\nuniform vec4 uTowerP[6];\nuniform vec3 uTowerA[6];\nfloat sheetH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }').replace('#include <color_fragment>', `#include <color_fragment>
float sw = fwidth(vSeam.x), seam = smoothstep(0.88 - 2.0 * sw, 1.0, abs(fract(vSeam.x) - 0.5) * 2.0) * min(1.0, 0.12 / max(sw, 1e-4));
diffuseColor.rgb *= 1.0 - 0.45 * seam;
diffuseColor.a = mix(diffuseColor.a, 1.0, 0.3 * seam);
diffuseColor.rgb *= mix(0.25, 1.0, smoothstep(0.0, 0.3, vSeam.y)) * mix(0.5, 1.0, smoothstep(0.0, 0.15, 1.0 - vSeam.y));
vec2 ld = vec2((fract(vSeam.x / 8.0) - 0.5) * 24.0, (1.0 - vSeam.y) * 7.5);
diffuseColor.rgb += vec3(0.05, 0.034, 0.018) * exp(-dot(ld, ld) / 14.0) * smoothstep(0.5, 0.7, vSeam.y);
float rd = (vSeam.y - 0.5) * 1000.0;
if (rd > -0.01 && rd < 1.21) { // 지붕(항공 사진): 1.4m 마다 솟은 이음, 판마다 다른 바랜 정도, 앞뒤로 겹친 자리. 탑 빛은 골의 탑을 보는 쪽만 스친다
  float rx = vSeam.x / 2.0, rw = fwidth(rx), rib = (smoothstep(0.32 - rw, 0.5, abs(fract(rx) - 0.5)) - 0.18) * (1.0 - smoothstep(0.3, 0.8, rw)), row = floor(rd * 3.0), lw = fwidth(rd * 3.0), lap = (1.0 - smoothstep(0.0, 0.03 + lw, fract(rd * 3.0))) * step(0.5, row);
  float worn = 0.82 + 0.36 * sheetH(vec2(floor(rx / 6.0), row)), lit = 0.0;
  for (int i = 0; i < 6; i++) {
    vec3 D = uTowerP[i].xyz - vTopP; float d = length(D);
    vec3 A = normalize(uTowerA[i] - uTowerP[i].xyz);
    lit += uTowerP[i].w * (1.3 * exp(-d * d / 420.0) + smoothstep(0.55, 0.95, dot(-D / d, A)) * (0.10 + 1.4 * max(D.y / d, 0.0)) * 90.0 / max(d, 45.0)); // 제 등 둘레로 새는 빛 + 맞은편 탑이 스치는 빛
  }
  float roofK = 1.0;
#ifdef USE_COLOR
  roofK -= smoothstep(0.0, 0.55, distance(vColor.rgb, ${glsl(KIND.roofSkin[1])}) / ${KIND.roofSkin[1].clone().sub(KIND.deck[1]).toArray().reduce((n, v) => Math.hypot(n, v), 0).toFixed(5)}); // 지붕이 외야 테로 이어지는 판은 색이 바닥판으로 옮겨 가는 만큼 풀리고, v 가 0.5 를 지나는 다른 바닥판에는 걸리지 않는다
#endif
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.135, 0.165) * worn * (1.0 + 0.55 * rib) * (1.0 - 0.35 * lap) * (0.13 + 1.5 * lit), roofK);
}`);
    };
    mat.customProgramCacheKey = () => 'seam';
    return mat;
  };
  if (M.deck.count) group.add(Object.assign(new THREE.Mesh(M.deck.geometry(), seamed(basic({ vertexColors: true }))), { name: 'deck' }));
  if (M.roofTop.count) {
    // 청회색 골판: 좌석 위는 비쳐서 구역이 보인다(잠실의 뒷벽 바깥은 jamWall 이 막힌 판을 깐다). 빛을 받지 않는 재질이다 — 바로 위 조명탑의 스포트가 얇은 판에 흰 얼룩으로 맺힌다
    const top = roofTop = new THREE.Mesh(M.roofTop.geometry(), seamed(basic({ color: new THREE.Color(0.009, 0.02, 0.038), transparent: true, opacity: 0.88, depthWrite: false })));
    top.renderOrder = 3;
    group.add(top);
  }
  // 유리 난간(밤): 몸체는 거의 검은 판(뒤가 아주 조금 어두워진다), 판 1.5m 마다 이음매, 아래 10cm 어두운 받침 — 그림 한 장(가로 = 판 하나, u 는 sweep 이 1.5m 로 잰다).
  // 비스듬히 볼수록 하늘이 비쳐 밝아진다(프레넬 F = 0.04 + 0.96(1 − |N·V|)^5) — 정면에서는 거의 안 보이고 좌석 시야처럼 비껴 볼 때만 옅은 막이 된다. 윗선은 밝은 강철 갓(glassCap)
  if (M.glass.count) {
    const glassMat = basic({ map: paint(64, 64, (x) => {
      x.fillStyle = 'rgba(6,8,12,0.07)';
      x.fillRect(0, 0, 64, 64);
      x.clearRect(0, 0, 1, 64);
      x.fillStyle = 'rgba(4,5,8,0.6)';
      x.fillRect(0, 0, 1, 64);
      x.clearRect(0, 59, 64, 5);
      x.fillStyle = 'rgba(8,10,14,0.95)';
      x.fillRect(0, 59, 64, 5);
    }), transparent: true, depthWrite: false, side: THREE.DoubleSide });
    glassMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGN; varying vec3 vGV;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvGN = normalize(normalMatrix * normal); vGV = -mvPosition.xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGN; varying vec3 vGV;')
        .replace('#include <opaque_fragment>', 'float F = 0.04 + 0.96 * pow(max(1.0 - abs(dot(normalize(vGN), normalize(vGV))), 0.0), 5.0);\noutgoingLight += vec3(0.22, 0.28, 0.4) * F;\ndiffuseColor.a = max(diffuseColor.a, 0.55 * F);\n#include <opaque_fragment>');
    };
    const glass = new THREE.Mesh(M.glass.geometry(), glassMat);
    glass.renderOrder = 2;
    roles.set(glassMat, 'glass');
    group.add(glass);
  }
  if (M.net.count) {
    // 그물: 한 장(0.1m)에 두 눈, 한 칸 0.4mm. 실은 눈 폭의 1/16(3mm) — 앞 열 바로 앞에서도 가장자리가 번지지 않는 가는 실로 읽히고 멀리서는 옅은 막(평균 5% 남짓)이 된다.
    // 실은 조명을 받는 은회색(검은 실은 밤하늘에 묻혀 면이 안 보이고 윗줄만 전선처럼 남았다)
    const netMap = paint(256, 256, (x) => {
      x.strokeStyle = 'rgba(255,255,255,0.85)';
      x.lineWidth = 8;
      for (const i of [4, 132]) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.moveTo(0, i); x.lineTo(256, i); x.stroke(); }
    });
    netMap.repeat.setScalar(8); // uv 는 0.8m 를 1 로 센다(PERIOD.net)
    netMat = standard({ color: SILVER, map: netMap, transparent: true, opacity: 0.65, depthWrite: false, side: THREE.DoubleSide });
    // 불펜 울타리(색 0.5 로 표시)는 세 배 짙게 — 옅으면 난간만 남아 잔디 위에 뜬 틀로 보인다. 잠실 홈 뒤 그물(uEven 1)은 어느 자리에서나 같은 짙은 회색이다:
    // 실은 둥근데 면의 법선으로 빛을 받으면 탑을 마주 보는 109 · 112 구역 앞만 하얀 창살이 된다(110 구역의 서너 배에서 스무 배) — 탑 빛 대신 110 구역에서 받는 만큼을 고르게 준다. 1열에서는 실이 또렷해진 만큼 0.68 배로 낮춘다(하늘 앞에서 튀지 않게)
    netMat.onBeforeCompile = (sh) => {
      sh.uniforms.uEven = { value: +jamsil };
      sh.uniforms.uAll = U.uAll;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 color;\nvarying float vThick;\nvarying vec3 vEye;').replace('#include <project_vertex>', '#include <project_vertex>\nvEye = (modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvThick = 1.0 + 2.0 * step(color.r, 0.75);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uEven, uAll;\nvarying float vThick;\nvarying vec3 vEye;').replace('#include <map_fragment>', `#include <map_fragment>
diffuseColor.a = min(1.0, diffuseColor.a * vThick);
// 좌석 시야: 눈은 그물 너머에 초점을 맞춘다 — 실을 반쯤 고른 막으로 풀어 화소와 엇갈린 점무늬를 없애고, 하늘과 등 앞에서는 거의 지운다. 어두운 스탠드 앞에서만 살짝 비친다
if (vThick < 2.0) {
  float el = vEye.y / length(vEye.xz);
  diffuseColor.a = mix(diffuseColor.a, mix(diffuseColor.a, 0.1 * opacity, 0.5) * mix(mix(0.22, 0.5, smoothstep(-0.05, 0.0, el)), 0.04, smoothstep(0.05, 0.14, el)), uAll);
}`)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nif (vThick < 2.0) { float even = max(uEven, uAll); reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, diffuseColor.rgb * 0.16 * mix(0.68, 1.0, smoothstep(2.5, 8.0, fwidth(vMapUv.x) * 256.0)), even); reflectedLight.directSpecular *= 1.0 - even; }');
    };
    group.add(new THREE.Mesh(M.net.geometry(), netMat));
  }
  if (!(await step(0.7))) return bail();

  // ---- 좌석: 전부 인스턴스 의자 ----
  const N = model.sections.length;
  const sectionIndex = new Map(model.sections.map((s, i) => [s.id, i]));
  // 구역 상태(r 가리킴, g 열린 구역, b 등급 고르기: 0 어둡게 · 128 그대로 · 255 밝게)
  const secData = new Uint8Array((N + 1) * 4); // 끝의 한 칸(N)은 구역이 없는 의자(폴 옆을 잇는 토막) — 가리킴 · 열림이 켜지지 않는다
  for (let i = 0; i <= N; i++) secData[i * 4 + 2] = 128;
  const secTex = new THREE.DataTexture(secData, N + 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  secTex.needsUpdate = true;
  owned.push(secTex);
  // 좌석 글자: 외야 스탠드의 긴 좌석 구간에 구장 영문 이름을 좌석 색으로. 외야가 8줄이 안 되는 구장(광주)은 두지 않는다 — 3루 위층에 옮겨 쓰면 전체 보기에서 옆으로 누워 흰 점선 무리로 읽힌다
  const wordText = model.data.seatWord || model.id.toUpperCase();
  let wordTier = null, wordT = null;
  for (const t of g.tiers) {
    if (t.curve !== 'outfield' || t.rows < 8) continue;
    // 좌측 외야(기본 전체 보기에서 가로로 누운 스탠드)를 먼저 — 우측은 세로로 서서 읽기 어렵다
    const score = (sp) => (sp[1] - sp[0]) * ((sp[0] + sp[1]) / 2 < 0.45 ? 1 : 0.4);
    for (const sp of t.spans) if (!wordT || score(sp) > score(wordT)) { wordTier = t; wordT = sp; }
  }
  if (wordT) {
    // 글자 한 자에 13m 안팎(잠실은 구간 끝까지)이 되게 구간 가운데를 잘라 쓴다. [글자 왼쪽 끝 t, 오른쪽 끝 t] — 그라운드에서 볼 때 왼쪽→오른쪽
    const c = g.curves[wordTier.curve], mid = (wordT[0] + wordT[1]) / 2;
    const half = Math.min((wordT[1] - wordT[0]) / 2 - 0.012, (wordText.length * (jamsil ? 14 : 13)) / c.length / 2);
    wordT = readSign(g, wordTier.curve, mid) > 0 ? [mid - half, mid + half] : [mid + half, mid - half];
  }
  const wordPx = drawWord(wordText).getContext('2d').getImageData(0, 0, 512, 64).data;

  const U = { uSecTex: { value: secTex }, uRest: { value: 0 }, uFocus: { value: 0 }, uSeat: { value: -1 }, uGlow: { value: GLOW * (low ? 1.4 : 1) }, uDim: { value: 1 }, uGate: { value: 0 }, uClose: { value: 0 }, uDeep: { value: 0 }, uAll: inSeat, uStage: { value: new THREE.Vector2(...STAGE) }, uAside: { value: 0.8 }, uPool: { value: new THREE.Vector4(0, 0, 0, 1) }, ...towerU };
  const seatMat = standard({ vertexColors: true, roughness: 0.55, side: low ? THREE.DoubleSide : THREE.FrontSide });
  seatMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aSeat;\nattribute vec2 aLit;\nattribute float aBowl, aShade, aPan;\nuniform sampler2D uSecTex;\nuniform float uRest, uFocus, uSeat, uGlow, uDim, uGate, uClose, uDeep;\nuniform vec4 uPool;\nuniform vec2 uStage;\nuniform float uAll, uAside;\nvarying vec3 vGlow;\nvarying vec3 vRow;' + TOWER_GLSL)
      .replace('#include <color_vertex>', '#include <color_vertex>\n' + SEAT_VERT.replace('SHADE_END', low ? '10.0' : '16.0'))
      // 좌석 시야: 먼 의자(판 윗면의 네 귀가 이 자리인 것은 이 모양뿐)는 넷에 셋이 판을 접는다. 뒤 끝을 올리고 앞 끝을 내려 판 윗면이 앞을 본다(거꾸로 접으면 뒤집힌 면이 된다) — 가까운 의자와 같은 모습이고, 줄 끝마다 같은 판이 되풀이되지 않는다
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nfloat fold = uAll * step(aSeat.y, 0.5) * step(fract(fract(aSeat.z * 0.7549) * 97.31), 0.75) * step(abs(position.y - 0.45), 0.0005) * step(abs(abs(position.x) - 0.21), 0.0005) * step(abs(abs(position.z - 0.045) - 0.195), 0.0005);\nobjectNormal = mix(objectNormal, vec3(0.0, 0.2, 0.98), fold * step(0.99, normal.y));\nfloat droop = aPan * (0.06 * fract(sin(aSeat.z * 39.425) * 43758.5453) + 0.4 * pow(fract(sin(aSeat.z * 63.137) * 43758.5453), 6.0)); // 접힌 판이 덜 올라간 만큼(기울기). 더 벌리면 판 윗면이 등을 되비쳐 흰 조각으로 튄다\nobjectNormal = normalize(objectNormal + vec3(0.0, droop * objectNormal.z, 0.0));')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.yz = mix(transformed.yz, position.z > 0.0 ? vec2(0.46, -0.1) : vec2(0.7, -0.15), fold);\ntransformed.z += droop * max(position.y - 0.38, 0.0);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlow;\nvarying vec3 vRow;\nuniform float uFocus;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + rowShade('0.46', '0.86', ' + 0.8 * smoothstep(0.845, 0.865, vRow.x)') + (low ? '\nrowS *= gl_FrontFacing ? 1.0 : 0.5; // 한 장짜리 등받이의 뒷면(가까운 의자 뒷면에 구운 밝기와 같다)' : '') + '\ndiffuseColor.rgb = clamp(diffuseColor.rgb, 0.0, 1.0) * rowS;') // 묶는 까닭: 화소보다 작은 삼각형은 보간값이 꼭짓점 범위 밖으로 튄다(다중 표본) — 비행 가운데 흰 점으로 반짝인다
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += clamp(vGlow, 0.0, 12.0) * rowS;')
      // 플라스틱 윤은 남기되 멀리서 좌석 색이 흰 반사로 바래지 않게 정반사를 줄인다(붉은 의자가 분홍으로 바래지 않게 하고, 가까운 의자의 윗모서리에만 짧은 반사를 남긴다). 스치는 각의 반사(F90)도 같이 줄인다 — 빼면 맞은편 탑 빛이 등판을 스칠 때 하얗게 덮는다
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\nfloat gloss = 0.105 + ${low ? '0.0' : '0.9'} * (1.0 - smoothstep(15.0, 40.0, length(vViewPosition))) * smoothstep(0.82, 0.86, vRow.x);\nmaterial.specularColor *= gloss;\nmaterial.specularColorBlended *= gloss;\nmaterial.specularF90 *= gloss;`);
    leaky(sh, leak(roofK('vRow.z'), '(1.0 - smoothstep(0.5, 0.8, vRow.x))')); // 좌석 시야의 지붕 그늘. 등받이 위쪽은 이미 밝아 주광을 더 올리지 않는다
  };
  const chairs = new THREE.InstancedMesh(seatShade(chairGeometry(low)), seatMat, Math.max(1, chairCount));
  chairs.count = chairCount;
  chairs.name = 'chairs';
  chairs.castShadow = chairs.receiveShadow = true;
  const seatAttr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, chairCount) * 4), 4);
  chairs.geometry.setAttribute('aSeat', seatAttr);
  // 좌석이 받는 빛 가운데 자리로 정해지는 몫(한 번만 셈한다): x = 지붕 그늘(처마 끝에서 6m 들어가면 탑 빛의 30% 만 남는다 — 지붕이 높은 각의 빛을 막고 맞은편 탑의 낮은 빛만 들어온다),
  // y = 지붕 기구에서 떨어진 빛(기구마다 원뿔 안에서, 거리의 제곱으로 줄어든다 — 기구 바로 밑 윗줄에 웅덩이가 생기고 기구 사이와 아랫줄은 가라앉는다)
  const litAttr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, chairCount) * 2), 2);
  chairs.geometry.setAttribute('aLit', litAttr);
  const bowlAttr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, chairCount)), 1);
  chairs.geometry.setAttribute('aBowl', bowlAttr);
  {
    const m4 = new THREE.Matrix4(), c = new THREE.Color(), hsl = {}, rs = random(77);
    let luma = 0;
    // 의자마다 색을 다르게: k(부르는 쪽의 난수, 1 둘레 ±5% · 흰 글자는 0.94~1)에, 같은 때 갈아 끼운 아홉 자리 묶음(lot -1~1, 거의 0)의 명도 · 색조 — 낱개로 크게 흩으면 멀리서 자글거리고 얼룩으로 읽힌다. 아래 명도 하한 · 상한(SEAT_L_MIN · GRAY_L_MAX)은 흔들기 전의 값에 건다
    const hash = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
    const jit = (o, k, i, r) => { const lot = (2 * hash(Math.floor((i + 9 * hash(r, 0)) / 9), r) - 1) ** 3; return c.setHSL(o.h + 0.012 * lot, o.s, o.l * k * (1 + 0.24 * lot), THREE.SRGBColorSpace); };
    // 밤 보정(아홉 구장 같은 규칙): 채도 ×0.8 · 명도 ×0.85, 명도 하한 SEAT_L_MIN(남색이 검게 죽지 않고 남색으로 읽히는 가장 낮은 값 — 탑 빛이 바뀌면 이 값만 다시 본다),
    // 무채색(채도 0.15 미만)은 명도 상한 GRAY_L_MAX — 회색 좌석이 그라운드보다 밝은 흰 판으로 뜨지 않게(화면에서 가장 밝은 넓은 면은 그라운드)
    const night = (h) => { const o = color(h).getHSL({}, THREE.SRGBColorSpace); return { h: o.h, s: o.s * 0.8, l: Math.min(Math.max(o.l * 0.85, SEAT_L_MIN), o.s < 0.15 ? GRAY_L_MAX : 1) }; };
    // 좌석 글자: 글자판이 놓인 자리(글자 층 · 글자 구간)에 걸리는 좌석 색 가운데 (밤 보정 뒤) 가장 밝은 색이 글자, 가장 어두운 색이 바탕 — 실제 구장도 그 블록 의자 색으로 글자를 짠다.
    // 둘의 명도 차가 0.15 아래이거나 한 색뿐이면 흰 글자, 한 색뿐이면 바탕은 그 색을 한 단 어둡게. 규칙 없는 구장은 지금대로(흰 글자, 바탕 그대로)
    const onBox = (r) => wordT && (r.tier === undefined || r.tier === wordTier.id) && !(Math.max(...wordT) < (r.from ?? 0) || Math.min(...wordT) > (r.to ?? 1));
    const shades = [...new Set((model.data.seatColors ?? []).filter(onBox).map((r) => r.color))].map(night).sort((a, b) => a.l - b.l);
    const wordBg = shades.length > 1 ? shades[0] : shades.length ? { ...shades[0], l: shades[0].l * 0.7 } : null;
    const wordFg = shades.length > 1 && shades.at(-1).l - shades[0].l >= 0.15 ? shades.at(-1) : null;
    model.sections.forEach((s, si) => {
      const sh = g.sections[s.id];
      if (!sh || s.kind !== 'seats') return;
      const tier = tierById[sh.tier], rows = s.rows.length, half = tier.rowDepth / 2, tone = 0.92 + 0.16 * rs(), cn = tier.canopy, tm = (sh.t[0] + sh.t[1]) / 2;
      // 실제 의자 색(데이터 seatColors — 처음 맞는 규칙)을 밤 보정(night)해 쓴다. 규칙이 없는 구장은 파랑 한 계열
      const rule = model.data.seatColors?.find((r) => (r.tier === undefined || r.tier === tier.id) && (r.band === undefined || r.band === sh.band) && !(tm < (r.from ?? 0) || tm > (r.to ?? 1)));
      if (rule) Object.assign(hsl, night(rule.color));
      // 좌석 글자 가림판에서 이 좌석 자리를 읽는다: 구역의 첫 열·끝 열 길이로 열마다 좌석의 가로 자리를 구한다
      const len = (d) => { let L = 0, p = g.pointAt(sh.curve, sh.t[0], d); for (let k = 1; k <= 24; k++) { const q = g.pointAt(sh.curve, sh.t[0] + ((sh.t[1] - sh.t[0]) * k) / 24, d); L += Math.hypot(q.x - p.x, q.z - p.z); p = q; } return L; };
      const lenF = len(sh.d[0] + half), lenB = len(sh.d[1] - half);
      const W = wordT && tier === wordTier ? [(sh.t[0] - wordT[0]) / (wordT[1] - wordT[0]), (sh.t[1] - wordT[0]) / (wordT[1] - wordT[0])] : null;
      const onWord = W && Math.max(...W) > 0 && Math.min(...W) < 1, v0 = tier.bands[sh.band].rowFrom / tier.rows;
      for (let r = 0, k = 0; r < rows; r++) {
        const m = s.rows[r], rowLen = lenF + (lenB - lenF) * (rows > 1 ? r / (rows - 1) : 0), start = rowLen / 2 - (m - 1) * 0.25;
        const under = cn ? sh.d[0] + (r + 0.5) * tier.rowDepth - cn.d[0] : 0;
        for (let q = 0; q < m; q++, k++) {
          const i = s.firstSeatIndex + k;
          let word = false, box = false;
          if (onWord) {
            const u = W[0] + (W[1] - W[0]) * ((start + q * 0.5) / rowLen), v = v0 + (r + 0.5) / tier.rows;
            box = u >= 0 && u <= 1;
            word = box && wordPx[(Math.min(63, Math.floor((1 - v) * 64)) * 512 + Math.min(511, Math.floor(u * 512))) * 4] > 127;
          }
          // 규칙 없는 구장: 파랑 한 계열, 구역마다 농도가 조금 다르고 좌석마다 ±4%. 난수 쓰는 횟수는 갈래마다 같다(뒤에 놓이는 것들의 자리가 바뀌지 않게)
          if (word) wordFg ? jit(wordFg, 0.94 + 0.06 * rs(), i, r) : c.copy(SEAT.word).multiplyScalar(0.94 + 0.06 * rs());
          else if (box && wordBg) jit(wordBg, 0.95 + 0.1 * rs(), i, r);
          else if (rule) jit(hsl, 0.95 + 0.1 * rs(), i, r);
          else c.setHSL(0.548 + (rs() - 0.5) * 0.012, 0.82, 0.34 * tone * (0.96 + 0.08 * rs()), THREE.SRGBColorSpace);
          chairs.setColorAt(i, c);
          luma += c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
          seatPose(sb, i, m4);
          chairs.setMatrixAt(i, m4);
          seatAttr.array.set([si, 0, i, +word + (0.5 * (tier.bands[sh.band].rowFrom + r)) / tier.rows], i * 4);
          const st = sh.t[0] + (sh.t[1] - sh.t[0]) * ((start + q * 0.5) / rowLen), x = sb[i * 4], y = sb[i * 4 + 1] + 0.6, z = sb[i * 4 + 2], nx = 0.8 * Math.sin(sb[i * 4 + 3]), nz = 0.8 * Math.cos(sb[i * 4 + 3]);
          litAttr.array[i * 2] = cn && st >= cn.t[0] && st <= cn.t[1] ? 1 - 0.7 * THREE.MathUtils.smoothstep(under, 0, 6) : 1;
          let pool = 0;
          for (const [o, dir, ref = 49, c0 = 0.75, c1 = 0.96, face = 1] of drops) { // ref: 빛이 절반이 되는 거리의 제곱, c0·c1: 원뿔 가장자리·안쪽의 코사인, face 0: 좌석 뒤에서 와서 윗면만 받는 빛
            const lx = o[0] - x, ly = o[1] - y, lz = o[2] - z, d2 = lx * lx + ly * ly + lz * lz;
            if (d2 > ref * 8.2) continue;
            const d = Math.sqrt(d2);
            pool += THREE.MathUtils.smoothstep(-(lx * dir[0] + ly * dir[1] + lz * dir[2]) / d, c0, c1) * Math.max(0, ((lx * nx + lz * nz) * face + ly * 0.6) / d) / (1 + d2 / ref);
          }
          litAttr.array[i * 2 + 1] = POOL * pool;
          bowlAttr.array[i] = bowl(x, y, z);
        }
      }
    });
    if (!jamsil) U.uAside.value = Math.min(0.8, 0.045 / (luma / Math.max(1, seatCount) || 1)); // 고르지 않은 구역의 의자: 잠실은 층마다 색이 달라 0.8 로도 갈린다. 의자가 한 색인 구장은 옅을수록 더 낮춘다(고척의 회색 0.46 · 대전의 남색 0.8)
    // 폴 옆을 잇는 의자: 색은 이은 스탠드 끝 구역의 것, 지붕 밖이라 그늘도 기구 빛도 없다
    const jr = random(78);
    let i = seatCount;
    for (const f of fills) {
      const rule = model.data.seatColors?.find((r) => (r.tier === undefined || r.tier === f.like) && !(f.at < (r.from ?? 0) || f.at > (r.to ?? 1))), o = night(rule?.color ?? '#1f5fbf');
      for (const s of f.sections) { const b = f.tier.bands[f.shapes[s.id].band]; s.rows.forEach((m, r) => { for (let q = 0; q < m; q++, i++) {
        chairs.setColorAt(i, jit(o, 0.95 + 0.1 * jr(), i, r));
        chairs.setMatrixAt(i, seatPose(sb, i, m4));
        seatAttr.array.set([N, 0, i, (0.5 * (b.rowFrom + r)) / f.tier.rows], i * 4);
        litAttr.array[i * 2] = 1;
        bowlAttr.array[i] = bowl(sb[i * 4], sb[i * 4 + 1] + 0.6, sb[i * 4 + 2]);
      } }); }
    }
  }
  chairs.computeBoundingSphere();
  group.add(chairs);
  // 가까운 의자: view 뒤 update 가 (날아가는 도중에) 한 번, 내 자리 둘레(구역 보기는 고른 구역과 카메라 앞) 좌석(NEAR 개까지. low 는 덜 — fillNear)을 이 메시로 옮기고 먼 의자 메시에서는 0 크기로 숨긴다. 좌석 시야에서는 줄마다 디딤판 앞 모서리에 밝은 콘크리트 띠(nearEdge)
  const NEAR = low ? 1536 : 5632; // 하나에 128삼각형. 가까운 1536석 다음은 앞쪽에서 내려다보이는 것만 95m 까지 고른다(fillNear) — 먼 의자는 위에서 비스듬히 보면 납작한 조각으로 흩어진다(2층에서 본 옆 내야석)
  const NEAR_SECTION = 768; // 구역 보기의 몫: 고른 구역(가장 큰 것이 504석)과 카메라 앞 — 44m 안이면 화면에서 의자가 14화소를 넘고(900 높이), 그런 의자가 구역마다 1000~1300석쯤이다. 1024 면 잠실 101 의 한 장이 v0.2.11 보다 1ms 넘게 느리다
  const nearMat = low ? seatMat : seatMat.clone(), seatBase = seatMat.onBeforeCompile; // 플라스틱 결: 좌석 시야에서는 가까운 의자에만, 구역 보기에서는 고른 구역과 바로 옆에만(clone 은 onBeforeCompile 을 옮기지 않는다)
  if (surf) {
    const worn = (k) => (sh) => { seatBase(sh); wearSeat(sh, surf.u, k); }; // 같은 함수라야 three 가 셰이더 하나로 본다
    nearMat.onBeforeCompile = worn(1);
    seatMat.onBeforeCompile = worn(0);
  }
  const near = new THREE.InstancedMesh(seatShade(nearChairGeometry()), nearMat, NEAR);
  const nearSeat = new THREE.InstancedBufferAttribute(new Float32Array(NEAR * 4), 4);
  near.geometry.setAttribute('aSeat', nearSeat);
  const nearLit = new THREE.InstancedBufferAttribute(new Float32Array(NEAR * 2), 2);
  near.geometry.setAttribute('aLit', nearLit);
  const nearBowl = new THREE.InstancedBufferAttribute(new Float32Array(NEAR), 1);
  near.geometry.setAttribute('aBowl', nearBowl);
  near.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(NEAR * 3), 3);
  // 띠: 좌석 칸 폭(0.5m) · 디딤판 앞 끝 4cm 윗면 + 챌판 위 3cm(좌석 자리는 열 가운데라 앞 끝이 +0.425 — 열 간격 0.9 인 층은 2.5cm 안쪽 윗면만 보인다)
  const nearEdge = new THREE.InstancedMesh(mergeGeometries([new THREE.PlaneGeometry(0.5, 0.04).rotateX(-Math.PI / 2).translate(0, 0.004, 0.405), new THREE.PlaneGeometry(0.5, 0.03).translate(0, -0.015, 0.426)]), standard({ vertexColors: true, color: 0x8a93a8, roughness: 0.85 }), NEAR);
  nearEdge.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(nearEdge.geometry.attributes.position.count * 3).fill(1), 3)); // 흰 꼭짓점 색: 모형 재질과 셰이더를 나눠 쓴다
  nearEdge.material.onBeforeCompile = glossed(1);
  near.count = nearEdge.count = 0;
  near.castShadow = near.receiveShadow = nearEdge.receiveShadow = true;
  nearEdge.visible = !low;
  near.name = 'near';
  group.add(near, nearEdge);
  let nearIdx = [], nearMore = []; // 가까운 의자로 옮긴 좌석, 아직 옮길 좌석
  const kitRoof = { value: 1 }; // 의자 받침에는 좌석마다의 지붕 그늘이 없다 — 둘레 12m 에 내 자리의 값을 같이 쓴다
  const ks = kit && kitSeats(kit, model, chairs, { seat_plastic: nearMat, steel: kitSteel(kitRoof), plate: kitMats.plate }), kitAt = { me: -1, near: new Set(), dirty: false, open: false, next: null }; // 내 자리 둘레 12m 는 실물 모형(좌석 시야에서만)
  if (ks) group.add(ks.group);
  // 모형 의자 등받이의 번호 딱지(그림이 온 뒤에만 보인다)
  const plate = ks && new THREE.InstancedMesh(plateGeometry(CAP.near + CAP.mid), standard({ map: surf.u.tPlate.value, roughness: 0.45 }), CAP.near + CAP.mid), seatNo = plate && new Float32Array(seatCount);
  if (plate) {
    for (const s of model.sections) if (s.kind === 'seats') { let i = s.firstSeatIndex; for (const n of s.rows) for (let k = 1; k <= n; k++) seatNo[i++] = k; }
    plate.material.onBeforeCompile = (sh) => { plateVert(sh); sh.uniforms.uRoof = kitRoof; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRoof;'); leaky(sh, leak(roofK('uRoof'))); };
    plate.count = 0;
    plate.visible = false;
    plate.frustumCulled = false; // 늘 나를 둘러싸고 있다
    plate.receiveShadow = true;
    group.add(plate);
  }
  // 모형을 내 좌석(me) 둘레에 놓고(-1 이면 치운다) 그 자리의 near 의자를 숨긴다
  const placeKit = (me) => {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0), m4 = new THREE.Matrix4();
    kitAt.near = new Set(ks.place(me));
    kitAt.me = me;
    if (me >= 0) kitRoof.value = litAttr.array[me * 2];
    kitAt.dirty = false;
    nearIdx.forEach((i, k) => near.setMatrixAt(k, kitAt.near.has(i) ? zero : atSeat(i)));
    near.instanceMatrix.needsUpdate = true;
    plate.count = 0;
    for (const i of kitAt.near) {
      plate.geometry.attributes.aNo.setX(plate.count, seatNo[i]);
      plate.setMatrixAt(plate.count++, atSeat(i));
    }
    plate.instanceMatrix.needsUpdate = plate.geometry.attributes.aNo.needsUpdate = true;
  };
  // 색 없는 부품의 그림자를 첫 그림자 굽기에서 한 번 그려 둔다(크기 0 하나) — 이런 그림자가 달리 없는 구장(수원 · 사직 등 여섯)에서는 첫 좌석 비행 도중에 처음 그려진다
  const bare = ks?.group.children.find((o) => !o.instanceColor);
  if (bare) { bare.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0)); bare.count = 1; }
  const pose = chairs.instanceMatrix.array.slice(), nearM = new THREE.Matrix4(), atSeat = (i) => nearM.fromArray(pose, i * 16); // 처음 놓은 자세 — 나는 도중에 수천 석을 다시 셈하지 않는다
  // 둘레의 자세한 의자를 모두 치우고 먼 의자를 되돌린다(전체 보기로 나갈 때)
  const clearNear = () => {
    for (const i of nearIdx) chairs.setMatrixAt(i, atSeat(i));
    nearIdx = [];
    nearMore = [];
    near.count = nearEdge.count = 0;
    chairs.instanceMatrix.needsUpdate = true;
    if (ks) placeKit(-1);
  };
  // 좌석 시야(me ≥ 0): 내 자리 q 둘레 — 실물 모형이 놓이는 MID 안은 모두(빠지면 먼 의자가 모형과 겹친다), 그 밖은 앞을 먼저, 등 뒤는 두 배 멀리 있는 셈으로, 1536석을 채운 뒤와 40m 밖은 앞쪽 66도 안에서 내려다보이는 것만. 구역 보기: 고른 구역 si 전부, 남는 몫은 카메라 q 가 보는 쪽(dir 에서 40도 안)의 가까운 자리부터 — 화면에 크게 보이는 의자들이다
  const fillNear = (q, me, si, dir) => {
    const R = me < 0 ? 44 : low ? 10 : 40, rank = [], f = dir ?? new THREE.Vector3(Math.sin(sb[me * 4 + 3]), 0, Math.cos(sb[me * 4 + 3])); // 휴대폰은 앞 몇 줄만, 구역 보기에서는 고른 구역만
    for (const i of nearIdx) chairs.setMatrixAt(i, atSeat(i));
    for (let i = 0; i < chairCount; i++) {
      const [x, y, z] = [sb[i * 4] - q[0], sb[i * 4 + 1] - q[1], sb[i * 4 + 2] - q[2]], d2 = x * x + y * y + z * z, ahead = x * f.x + y * f.y + z * f.z;
      if (me < 0 && seatAttr.array[i * 4] === si) rank.push([0, i]);
      else {
        const down = me >= 0 && !low && d2 < 95 * 95 && ahead > 0.4 * Math.sqrt(d2) && y < -0.1 * Math.sqrt(d2);
        if (down || (d2 < R * R && (me >= 0 || (!low && ahead > 0.77 * Math.sqrt(d2))))) rank.push([me >= 0 && ahead < 0 && d2 >= MID * MID ? d2 * 4 : d2, i, down]);
      }
    }
    nearIdx = [];
    nearMore = rank.sort((a, b) => a[0] - b[0]).filter((r, k) => k < (me < 0 ? NEAR_SECTION : 1536) || r[2]).slice(0, NEAR).map((r) => r[1]);
    moveNear(1536);
    if (me < 0) nearEdge.count = 0; // 디딤판 앞의 밝은 띠는 좌석 시야에서만 — 구역 보기의 줄 사이는 어둡다
    if (ks) placeKit(me);
  };
  // 옮길 좌석을 가까운 것부터 n 개 옮긴다. 95m 까지의 몫(1536 다음)은 그림자를 굽고 난 뒤 update 가 여러 장에 나눠 부른다 — 한꺼번에 놓으면 굽는 한 장이 지도 두 장에 5632석을 다 그려 317 로 나는 길이 끊긴다
  const moveNear = (n) => {
    const c = new THREE.Color(), zero = new THREE.Matrix4().makeScale(0, 0, 0), from = nearIdx.length;
    nearMore.splice(0, n).forEach((i, j) => {
      const k = from + j;
      nearIdx.push(i);
      near.setMatrixAt(k, atSeat(i));
      nearEdge.setMatrixAt(k, nearM.makeRotationY(sb[i * 4 + 3]).setPosition(sb[i * 4], sb[i * 4 + 1], sb[i * 4 + 2])); // 디딤판은 의자처럼 틀어지지 않는다
      chairs.setMatrixAt(i, zero);
      chairs.getColorAt(i, c);
      near.setColorAt(k, c);
      nearSeat.array.set(seatAttr.array.subarray(i * 4, i * 4 + 4), k * 4);
      nearLit.array.set(litAttr.array.subarray(i * 2, i * 2 + 2), k * 2);
      nearBowl.array[k] = bowlAttr.array[i];
    });
    near.count = nearEdge.count = nearIdx.length;
    for (const a of [chairs.instanceMatrix, near.instanceMatrix, nearEdge.instanceMatrix, near.instanceColor, nearSeat, nearLit, nearBowl]) a.needsUpdate = true;
    near.computeBoundingSphere();
    nearEdge.computeBoundingSphere();
  };
  if (!(await step(0.85))) return bail();

  const hl = { hover: -1, open: -1, zone: null, rest: false };
  const cur = { mode: null, viewP: null, viewF: null, focus: 0, seat: 0, seatT: 0, tone: 0, toneT: 0, dim: 1, swapIn: 0, rank: '', narrow: false, dip: false, shade: 1, snap: false, spot: 0, wide: 0, wideTo: 0, lit: false, slide: 1, away: Infinity, goal: '', left: 0, rate: 1 };
  // 구역 빛이 갈 자리 [빛, 자리, 겨눈 점] — 가까이 보는 자리끼리 옮길 때(cur.lit)는 껐다 켜지 않고 update 가 카메라와 같은 걸음(cur.slide, FLY)으로 거기까지 옮긴다
  const spots = [areaSpot, wallSpot].map((l) => [l, l.position.clone(), l.target.position.clone()]); // 처음에는 제자리 — 지붕 기구가 없는 구장의 wallSpot 은 끝까지 여기 머문다
  const snap = ([l, at, to]) => { l.position.copy(at); l.target.position.copy(to); };
  const FLY = 0.9; // 장면의 시계에서 비행 한 번의 길이. 여기 적힌 초(swapIn · 그림자를 푸는 0.2초 …)는 모두 이 시계의 것이고, 나는 동안 update 가 진짜 비행 시간(look 의 sec)에 맞춰 늦춘다
  const seatIndexOf = (h) => {
    const s = h && model.sectionById[h.sectionId];
    if (!s || !(h.row < s.rows.length) || !(h.seat < s.rows[h.row])) return -1;
    let k = h.seat;
    for (let r = 0; r < h.row; r++) k += s.rows[r];
    return s.firstSeatIndex + k;
  };

  // ---- 구역 대리 메시(집기) ----
  const proxyPos = [], proxyIdx = [], triSec = [];
  const net = (sh, si) => {
    const ts = tSamples(g, sh.curve, sh.t[0], sh.t[1], sh.d[1], 1.5);
    const base = proxyPos.length / 3;
    for (const t of ts) {
      const f = g.pointAt(sh.curve, t, sh.d[0]), b = g.pointAt(sh.curve, t, sh.d[1]);
      proxyPos.push(f.x, sh.y[0] + 0.5, f.z, b.x, sh.y[1] + g.lift(sh.curve, t, sh.d[1], sh.y[1]) + 0.5, b.z);
    }
    for (let k = 0; k + 1 < ts.length; k++) {
      const a = base + 2 * k;
      proxyIdx.push(a, a + 1, a + 3, a, a + 3, a + 2);
      triSec.push(si, si);
    }
  };
  model.sections.forEach((s, si) => g.sections[s.id] && net(g.sections[s.id], si));
  for (const f of fills) for (const sh of Object.values(f.shapes)) net(sh, -1); // 고를 수 없는 토막: 뒤에 비치는 구역이 집히지 않게 막기만 한다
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
  // 그 모드의 그림자·지붕 스포트·지붕 밑 뼈대. 그림자를 드리우는 두 등(towers 앞의 둘)은 그 자리 좌석이 마주 보는 탑에, 전체 보기에서는 가장 깊은 외야의 두 탑에 붙인다(지붕 위 탑에 붙이면 제 지붕의 그늘이 내야를 반으로 가른다)
  const rankNow = () => {
    const P = cur.mode === 'section' || cur.mode === 'seat' ? cur.viewP : null;
    // 가까이 보는 두 보기: 내 자리 · 고른 구역에 가장 센 두 탑 — update 가 켜는 빛 그대로 셈한다(세기 wSeat × 원뿔 × 감쇠 × 한계 거리). ref 안쪽의 가까움에는 점수를 더 주지 않는다 — 코앞의 탑은 그늘 탑의 1.5배까지 받으면 좌석을 하얗게 태운다. 지붕에 가린 탑은 맨 뒤로 — 내 쪽 지붕 위의 탑이 뽑히면 앞좌석이 통째로 그늘이다
    // 탑을 실제 자리에 둔 구장의 좌석 시야(빛이 1.8배)에서는 60m 안의 탑도 뒤로 미룬다 — 외야 407~415 는 39~53m 뒤의 탑이 뽑혀, 앞 의자와 담장 밖 잔디가 뿌옇게 바랬다
    const skipNear = cur.mode === 'seat' && model.data.lights.at;
    const reach = (p) => {
      const from = new THREE.Vector3(p.x, p.y, p.z), dir = new THREE.Vector3(...P).sub(from), D = dir.length(), cone = dir.normalize().dot(new THREE.Vector3(...p.aim).sub(from).normalize());
      const hidden = roofTop && new THREE.Raycaster(from, dir, 0, D).intersectObject(roofTop).length;
      const wide = TOWER.angle * D2R;
      return p.wSeat * THREE.MathUtils.smoothstep(cone, Math.cos(wide), Math.cos(wide * 0.4)) * Math.max(D, TOWER.ref) ** -(g.dome ? 0 : TOWER.decay) * Math.max(0, 1 - (D / towers[0].distance) ** 4) ** 2 * (hidden ? 0.01 : 1) * (skipNear && D < 60 ? 0.1 : 1);
    };
    return posts.map((p, i) => [P ? reach(p) : g.dome ? p.w : -p.z, i]).sort((a, b) => b[0] - a[0]).map((r) => r[1]);
  };
  const aim = (spotsOnly) => {
    const near = cur.mode === 'section' || cur.mode === 'seat', P = near ? cur.viewP : null, f = cur.viewF, rank = rankNow();
    if (!spotsOnly && (near || cur.narrow || rank.slice(0, 2).join() !== cur.rank)) {
      cur.rank = rank.slice(0, 2).join();
      cur.narrow = near && cur.mode; // 좁힌 지도를 어느 보기에서 구웠는지 — 의자 모양이 보기마다 달라 구역과 오갈 때도 풀었다 건다
      shadeOn.value.set(+!(jamsil && near), +!(jamsil && near && posts[rank[1]].roof)); // 그림자가 풀린 장(shade 0)에 바뀐다
      if (cur.mode === 'section') wallShade.value.copy(shadeOn.value); else wallShade.value.set(1, 1);
      if (near) seatAim.position.set(...P);
      if (dayOn) dayKit.aim(P);
      seatAim.updateMatrixWorld();
      rank.forEach((pi, li) => { place(towers[li], posts[pi]); eave.p.value[li].set(...(posts[pi].eave || [0, 0, -99, 0])); });
      handle.shadowDirty = true;
    }
    for (const o of [truss, ...girders]) o.visible = near;
    const lit = cur.lit;
    cur.lit = near;
    placeSpots(P, f, lit);
  };
  // 구역 빛이 놓일 자리. 전체 보기에서 들어갈 때는 look 이 먼저 부른다 — 빛은 꺼져 있어도 의자의 빛 웅덩이(uPool)가 이 자리를 읽어, 늦게 옮기면 밝기가 한 프레임에 튄다
  const placeSpots = (P, f, lit) => {
    cur.spot = 0;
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
  };

  for (const [role, ...mats] of [['conc', conc], ['face', faceMat], ['iron', steel, truss.material], ['aisle', aisleMat], ['glow', glowMat, legMat], ['led', ribbonMat], ['room', roomMat], ['sheet', roofTop?.material], ['net', netMat], ['seat', seatMat, nearMat], ['screen', board.face], ['lens', kitMats?.lamp, ...(burn?.mats ?? [])]]) for (const m of mats) if (m) roles.set(m, role);
  const handle = {
    group,
    environment,
    shadowDirty: true,
    get busy() { return !!surf?.busy || cur.left > 0 || cur.slide < 1 || teamAt.state === 'loading' || (teamAt.state === 'ready' && teamAt.k < 1); }, // 뒤늦게 오는 그림이 있거나 섞는 값이 남아 update 를 더 불러야 한다
    // 공기에 번지는 등(stage 의 air): 잠실 밖은 외야에 탑이 네댓 개 한꺼번에 보여 절반씩 — 더하면 하늘이 통째로 뿌옇다
    air: lamps.length ? lamps.map((l) => [l.x, l.H, l.z, jamsil ? 0.55 : 0.3]) : posts.map((p) => [p.x, p.y, p.z, 0.4]),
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
            if (lean) for (const [nx, ny, e] of BACK_CUT) { // 등받이(누운 상자)의 둥근 위 모서리
              const f = nx * D[0] + ny * D[1], t = (e - nx * O[0] - ny * O[1]) / f;
              if (f > 0) t1 = Math.min(t1, t); else t0 = Math.max(t0, t);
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
      if (next.zone !== hl.zone) { model.sections.forEach((s, i) => { secData[i * 4 + 2] = next.zone ? (s.zoneId === next.zone ? 255 : 0) : 128; }); secData[N * 4 + 2] = next.zone ? 0 : 128; }
      secTex.needsUpdate = true;
      U.uSeat.value = seatIndexOf(seat?.sectionId ? seat : null);
      Object.assign(hl, next);
    },

    setSeatStates(id, arr) {
      const s = model.sectionById[id];
      if (!s || s.kind !== 'seats' || arr.length !== s.seatCount) return;
      const at = (k) => (s.firstSeatIndex + k) * 4 + 1;
      // 둘레 12m 의 좌석 상태가 바뀌면 다음 update 에서 모형을 다시 놓는다. 펼침 · 접힘까지 바뀌었을 때만 그림자를 다시 굽는다
      if (kitAt.me >= 0) for (const i of kitAt.near) {
        const k = i - s.firstSeatIndex;
        if (k < 0 || k >= arr.length || arr[k] === seatAttr.array[at(k)]) continue;
        kitAt.dirty = true;
        kitAt.open ||= i !== kitAt.me && arr[k] > 0 !== seatAttr.array[at(k)] > 0;
      }
      for (let k = 0; k < arr.length; k++) seatAttr.array[at(k)] = arr[k];
      seatAttr.addUpdateRange(s.firstSeatIndex * 4, arr.length * 4);
      seatAttr.needsUpdate = true;
      if (nearIdx.length) {
        nearIdx.forEach((i, k) => { nearSeat.array[k * 4 + 1] = seatAttr.array[i * 4 + 1]; });
        nearSeat.needsUpdate = true;
      }
    },

    setSignage(s) {
      signage = s;
      board.draw(s);
      board.tex.needsUpdate = true;
      drawRibbon(rx, 2048, 64, s);
      ribbonTex.needsUpdate = true;
      if (teamAt.state) callTeam(); // 옷을 그 경기의 두 팀으로
    },

    view(mode, p, aspect, clear = 1) { // clear: 옆 패널이 덮고 남은 폭의 몫(구역 보기)
      const s = model.sectionById[p.sectionId];
      if (!s || s.kind !== 'seats') return null;
      if (mode === 'seat') {
        const q = model.seatPosition(s.id, p.row, p.seat);
        if (!q) return null;
        surf?.load();
        callTeam();
        kitAt.next = [q, seatIndexOf(p)]; // 둘레의 의자는 update 가 옮긴다 — 가까이 보던 자리에서 떠날 때는 날아가는 도중에
        cur.viewP = q;
        cur.viewF = model.seatFacing(s.id, p.row, p.seat);
        // 그라운드 가운데보다 조금 위를 본다 — 앞좌석이 화면을 덜 차지하고 스탠드 위 연무 띠가 들어온다.
        // 보는 점은 마운드와 2루 사이(가운데보다 12m 뒤) — 홈이 화면에 남으면서 조명탑이 하나 더 들어온다
        // 지붕 밑 좌석은 처마가 화면 위 6분의 1 쯤에 걸리게 시선을 더 든다(머리 위 지붕 밑면·트러스·기구가 들어온다 — 수평에서 8° 위까지만. 처마가 머리 바로 위인 앞쪽 줄은 그대로 둔다)
        const f = model.focus, dist = Math.hypot(q[0] - f[0], q[2] - f[2]), eye = q[1] + 1.15;
        const sh = g.sections[s.id], tier = tierById[sh.tier], cn = tier.canopy, d = sh.d[0] + (p.row + 0.5) * tier.rowDepth, tm = (sh.t[0] + sh.t[1]) / 2;
        // 앞쪽 줄은 눈이 낮아 시선이 들리고 화면 절반이 빈 하늘이 된다 — 수평에서 1.7° 아래를 넘지 않게
        let ty = Math.min(f[1] + dist * 0.06, eye - dist * 0.03);
        const up = cn && tm >= cn.t[0] && tm <= cn.t[1] && d > cn.d[0] ? Math.atan2(cn.y + ROOF_LIFT - eye, d - cn.d[0]) - 22 * D2R : 1;
        // 홈플레이트(원점)는 화면 높이의 76% 위에 남긴다 — 3층 뒷줄에서 8° 를 다 들면 홈이 아래 글자에 가리고 화면 절반이 하늘이다
        // 세로 화면은 폭이 좁아 내야석 넷에 셋은 홈이 옆으로 벗어난다 — 조금 넓게 보고, 홈이 화면 반폭의 80% 안에 들 때까지 시선을 홈 쪽으로 돌린다(중앙값 5°)
        const tall = aspect < 1, fov = tall ? 64 : 58, half = Math.tan((fov / 2) * D2R), run = Math.hypot(f[0] - q[0], f[2] - 12 - q[2]);
        let yaw = Math.atan2(f[0] - q[0], f[2] - 12 - q[2]);
        if (tall) { const off = Math.atan2(-q[0], -q[2]) - yaw, by = Math.atan2(Math.sin(off), Math.cos(off)); yaw += Math.sign(by) * Math.max(0, Math.abs(by) - Math.atan(0.8 * half * aspect)); }
        const ux = run * Math.sin(yaw), uz = run * Math.cos(yaw), home = run * Math.tan(Math.atan(0.517 * half) - Math.atan2(eye, -(q[0] * ux + q[2] * uz) / run)); // 0.517: 화면 가운데에서 76% 높이까지
        if (up < 12 * D2R) ty = Math.max(ty, eye + Math.min(dist * Math.tan(Math.min(8 * D2R, up)), home));
        return { position: [q[0], eye, q[2]], target: [q[0] + ux, ty, q[2] + uz], fov, look: true };
      }
      // 구역 보기: 그라운드 쪽에서 구역을 정면에서 옆으로 12° 비껴 본다(계단 선이 모이고 띠 전광판이 기운다). 고른 구역이 화면 가운데에 오고, 높이가 화면의 30% 가 되게 다가간다(폭은 16~45%, 세로 화면은 절반)
      const mid = Math.floor(s.rows.length / 2);
      const [fx, fz] = model.seatFacing(s.id, mid, Math.floor(s.rows[mid] / 2));
      const [cx, cy, cz] = s.center, { y: [y0, y1], curve, d, t: [ta, tb] } = g.sections[s.id], sy = [y0, y1 + g.lift(curve, (ta + tb) / 2, d[1], y1)];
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
      const el = (open ? 24 : cy > 10 ? 5 : backed ? 8 : 10) * D2R, fov = !open && cy > 10 ? 44 : 40, th = Math.tan((fov * D2R) / 2);
      const wDist = (f) => (w1 - w0) / f / 2 / (th * aspect);
      const hDist = ((sy[1] - sy[0]) * Math.cos(el) + (d1 - d0) * Math.sin(el)) / (!open && cy > 10 && aspect >= 1 ? 0.35 : 0.3) / 2 / th; // 위층은 조금 더 다가간다 — 멀면 위는 지붕 판, 아래는 빈 콘코스가 화면을 차지한다
      let dist = THREE.MathUtils.clamp(aspect >= 1 ? THREE.MathUtils.clamp(hDist, wDist(0.45), wDist(0.16)) : wDist(0.5), 24, 80);
      // 내려다보는 각은 둘 중 작은 쪽: 구역 맨 뒷줄이 화면 위 70% 선(세로 화면은 위 글자 줄을 피해 60%)에 닿는 각, 담장 밑이 화면 아래 30% 선에 닿는 각. 높은 스탠드는 둘이 함께 들어올 때까지 물러난다.
      // 세로 화면은 뒷줄 각만 쓴다 — 구역을 위에 붙여야 아래에서 올라오는 좌석 시트에 덜 가린다(잔디는 긴 화면 아래쪽에 어차피 든다)
      const pitch = (D) => [Math.atan2(cy + D * Math.sin(el) - sy[1], D * Math.cos(el) - d0) + Math.atan((aspect < 1 ? 0.6 : 0.7) * th), Math.atan2(cy + D * Math.sin(el), D * Math.cos(el) - d1 - sh.d[0]) - Math.atan(0.3 * th)];
      if (open && aspect >= 1) while (dist < 80 && pitch(dist)[0] < pitch(dist)[1]) dist *= 1.03;
      const hd = dist * Math.cos(el), py = cy + dist * Math.sin(el);
      const LOW = 0.36; // 가로 화면: 맨 앞줄이 화면 높이의 68% 에 온다 — 빈 잔디가 줄고 위층과 지붕 밑면이 들어온다. 더 내리면 앞벽 광고 글자가 아래 구역 이름(84%) 뒤로 지나간다. 화면을 거의 채우는 큰 구역은 뒷줄이 위 14% 를 넘지 않는 데까지만
      // 옆으로 비낀 자리에서 파울 폴대가 고른 구역 좌석의 5% 넘게 가리면 반대쪽으로 비낀다 — 폴대 바로 뒤 구역(잠실·사직의 1루 쪽 끝)
      // 스탠드 끝이 가까우면 카메라를 바깥쪽으로 돌려 세운다 — 바깥(밤 풍경 · 스탠드 옆면) 대신 안쪽 스탠드가 배경이 된다.
      // 끝에서 멀어질수록 0 으로 이어져(끝 구역 → 둘째 → 셋째) 이웃 구역 사이에서 카메라가 한 번에 튀지 않는다. 내려다보는 외야(open)는 뺀다
      const span = here.spans.find(([a, b]) => tm >= a && tm <= b) ?? sh.t, dm = (sh.d[0] + sh.d[1]) / 2, hf = dist * th * aspect;
      const arc = (ta, tb) => { let L = 0, p = g.pointAt(sh.curve, ta, dm); for (let k = 1; k <= 8; k++) { const q = g.pointAt(sh.curve, ta + ((tb - ta) * k) / 8, dm); L += Math.hypot(q.x - p.x, q.z - p.z); p = q; } return L; };
      const cap = Math.max(0, 0.6 * hf - (w1 - w0) / 2), need = (gap) => (open || !cap ? 0 : cap * THREE.MathUtils.clamp(1 - gap / (hf - (w1 - w0) / 2), 0, 1)), pa = g.pointAt(sh.curve, sh.t[0], dm), pb = g.pointAt(sh.curve, sh.t[1], dm);
      const up = (pb.x - pa.x) * -fz + (pb.z - pa.z) * fx > 0, nLo = need(arc(span[0], Math.min(...sh.t))), nHi = need(arc(Math.max(...sh.t), span[1]));
      const nM = up ? nLo : nHi; // 화면 -쪽 바깥이 넘치는 폭
      const at = (sg) => { const a = SIDE * sg; return [cx + (fx * Math.cos(a) - fz * Math.sin(a)) * hd, cz + (fz * Math.cos(a) + fx * Math.sin(a)) * hd]; };
      const sg0 = cap > 0 ? 1 - (2 * nM) / cap : 1;
      const cut = ([px, pz]) => { // 폴대(반지름 0.14)에 가리는 좌석(폭 0.5)의 몫
        let n = 0;
        s.rows.forEach((count, r) => { for (let q = 0; q < count; q++) {
          const e = model.seatPosition(s.id, r, q), dx = e[0] - px, dz = e[2] - pz, D2 = dx * dx + dz * dz;
          if (g.foulPoles.some((fp) => { const u = ((fp.x - px) * dx + (fp.z - pz) * dz) / D2; return u > 0 && u < 1 && Math.abs((fp.x - px) * dz - (fp.z - pz) * dx) / Math.sqrt(D2) < 0.14 + 0.25 * u; })) n++;
        } });
        return n / s.seatCount;
      };
      // 폴 옆이 이어진 구장(joins)의 아래층 끝 구역은 늘 안쪽으로 비낀다 — 바깥쪽에 서면 이어진 외야석이 화면 앞을 채우고 폴대가 좌석을 가른다
      const lo = Math.min(...sh.t) - span[0] < 1e-6, hi = span[1] - Math.max(...sh.t) < 1e-6, inner = g.joins && sh.curve === 'infield' && !here.canopy && lo !== hi;
      const sg1 = inner ? (lo === up ? 1 : -1) : cut(at(sg0)) > 0.05 && cut(at(-sg0)) < cut(at(sg0)) ? -sg0 : sg0;
      // 코앞(32m 안)의 폴대는 화면을 위아래로 가르는 굵은 기둥이 된다 — 없애지 않고 비켜선다: 옆으로 더 돌거나(36° 까지) 옆을 겨누어(pan, 화면 반폭의 몫) 폴대를 화면 끝 0.86 너머로 보낸다. 가장 덜 움직이는 자리를 고른다.
      const across = (sg, x0, z0) => { const [x, z] = at(sg), ux = (cx - x) / hd, uz = (cz - z) / hd, a = x0 - x, b = z0 - z, f = a * ux + b * uz; return f > 0.3 ? (b * ux - a * uz) / f / (th * aspect) : 9; };
      const seen = (sg) => g.foulPoles.filter((fp) => { const [x, z] = at(sg); return Math.hypot(fp.x - x, fp.z - z) < 32; }).map((fp) => across(sg, fp.x, fp.z)).filter((v) => Math.abs(v) < 1.2);
      let turn = sg1, pan = 0;
      // 아래층 끝 구역(inner), 가로 화면: 끝 좌석을 화면 끝 가까이(0.94 — 의자가 다 들어오고 누를 여유가 남는다) 붙인다 — 폴대와 그 옆의 빈 모서리(스탠드 끝의 계단과 벽)가 화면 밖으로 빠지고 안쪽 스탠드가 화면을 채운다.
      // 옆 패널이 열리면 남은 폭(clear)의 끝에 맞춘다. 폴대를 다 못 빼면 화면 끝(0.86)에 걸치게 둔다 — 좌석이 다 보이는 쪽이 먼저다
      const w = th * aspect, tilt = (v, q) => (v + q) / (1 - v * q * w * w); // 바깥(+)으로 q 만큼 비켜 겨눈 뒤의 화면 자리
      const turns = inner && aspect >= 1.2 ? [...Array(25).keys()].map((k) => (k % 2 ? 1 : -1) * Math.ceil(k / 2)).map((k) => { // 덜 도는 것부터: 0 · 3° · −3° · 6° …
        const sg = sg1 + (k * 3 * D2R) / SIDE, far = Math.max(...s.rows.flatMap((n, r) => [0, n - 1].map((q) => { const e = model.seatPosition(s.id, r, q); return across(sg, e[0], e[2]) * sg1; })));
        const q = THREE.MathUtils.clamp((0.94 * clear - far) / (1 + 0.94 * clear * far * w * w), 0, 0.56);
        return [sg, -sg1 * q, Math.min(...seen(sg).map((v) => Math.abs(tilt(v * sg1, q))), 9)];
      }) : [], edge = turns.find((t) => t[2] > 1.02) ?? turns.find((t) => t[2] > 0.86);
      if (edge) [turn, pan] = edge;
      else if (seen(sg1).some((v) => Math.abs(v) < 0.86)) for (let k = -12, best = 1.6; k <= 12; k++) for (let p = -0.24; p < 0.25; p += 0.04) {
        const cost = Math.abs(k) / 12 + Math.abs(p) / 0.48, sg = sg1 + (k * 3 * D2R) / SIDE;
        if (cost < best && seen(sg).every((v) => Math.abs(v - p) >= 0.86)) [best, turn, pan] = [cost, sg, p];
      }
      const [px, pz] = at(turn), aside = pan * th * aspect, lean = 1 / Math.hypot(1, aside); // 겨누는 자리를 화면 오른쪽(+)으로 옮기는 몫, 그만큼 비낀 구역이 앞뒤로 가까워지는 비
      surf?.load(); // 바닥 · 콘크리트 결은 구역 보기에서도 보인다
      kitAt.next = [[px, py, pz], -1, model.sections.indexOf(s), new THREE.Vector3(cx - px, cy - py, cz - pz).normalize()]; // 고른 구역과 양옆은 가까운 의자로
      cur.viewP = s.center;
      cur.viewF = [fx, fz];
      cur.open = open;
      return {
        position: [px, py, pz],
        target: [cx - (cz - pz) * aside, open ? py - Math.tan(aspect < 1 ? pitch(dist)[0] : Math.min(...pitch(dist))) * hd : aspect < 1 ? cy + dist * (cy <= 10 && backed ? 0.07 : cy > 10 ? -0.1 : -0.065) : py - Math.tan(Math.min(Math.atan2(py - sy[0], (hd - d1) * lean) - Math.atan(LOW * th), Math.atan2(py - sy[1] - 1, (hd - d0) * lean) + Math.atan(0.72 * th))) * (hd / lean), cz + (cx - px) * aside], fov, look: false, // 세로 화면은 아래에서 올라오는 시트를 피해 조금 위에 놓는다(위층을 올려다보는 아래층은 가운데보다 조금 아래)
      };
    },

    // 모드에 들어갈 때마다 stage 가 부른다 — 화면 톤을 돌려주고, 그 모드의 그림자 범위·지붕 스포트를 맞춘다.
    // 그림자 범위는 날아가는 도중에 바꾼다 — 가까이 보는 자리로는 비행의 44%, 전체 보기로는 61% 에서(카메라가 그라운드 위를 낮게 지나는 동안 바꾸면 화면 가득한 잔디에 스탠드 그림자가 한 프레임에 생긴다). 처음이거나 바로 옮기는(instant) 때는 곧바로
    look(mode, instant, sec = FLY) { // sec: 이번 비행이 걸리는 시간(초)
      cur.rate = FLY / sec;
      const first = cur.mode === null;
      cur.mode = mode;
      if (first || instant) { cur.swapIn = 0; cur.lit = false; cur.away = Infinity; U.uGate.value = +(mode === 'section' || mode === 'seat'); if (U.uGate.value) U.uDim.value = +(mode === 'seat'); domeOpen.value = +(mode === 'overview' || mode === 'preview'); aim(); cur.snap = true; cur.seatT = +(mode === 'seat'); cur.toneT = +(mode === 'seat' || mode === 'section'); cur.shade = 1; for (const l of towers) l.userData.p.key = +l.castShadow; } else { // 날지 않고 바로 옮겨질 때는 거리 문턱(uGate · uDim)도 바로 그 모드 값으로
        cur.swapIn = mode === 'section' || mode === 'seat' ? 0.4 : 0.55; // 카메라가 가장 빠를 무렵(FLY 의 가운데쯤)
        const two = (r) => (cur.narrow ? r.slice(0, 2) : r.slice(0, 2).sort()).join(); // 가까이 볼 때는 순서도 본다 — 좁힌 그림자 지도는 첫째 등에만 있다
        cur.dip = two(rankNow()) !== two(cur.rank.split(',').map(Number)) || ((mode === 'section' || mode === 'seat') && mode) !== cur.narrow || (cur.narrow && seatAim.position.distanceTo(new THREE.Vector3(...cur.viewP)) > 10); // 옆자리로 옮길 때는 그림자가 그대로라 풀지 않는다
        if (cur.lit && (mode === 'section' || mode === 'seat')) { cur.slide = 0; aim(true); } // 가까이 보는 자리끼리: 구역 빛은 지금부터 옮기고 탑 바꿔 꽂기만 0.4초 뒤에
        else if (mode === 'section' || mode === 'seat') placeSpots(cur.viewP, cur.viewF, false);
      }
      skyFog.set((LOOKS[mode] ?? LOOKS.overview).fog[0]);
      return handle.tone(mode);
    },
    tone: (mode) => (dayOn ? dayKit.look(mode) : g.dome && mode === 'seat' ? { ...LOOKS.seat, exposure: 1.75, contrast: 1.08 } : !jamsil && mode === 'seat' ? { ...LOOKS.seat, bloom: [0.15, 0.55, 1.3] } : LOOKS[mode] ?? LOOKS.overview), // 지금 낮 · 밤에서 그 모드의 톤(보기는 바꾸지 않는다). 돔은 천장 등이 고르게 비춰 이미 밝다 — 노출을 올리지 않는다. 잠실 밖 야외 구장은 외야 탑 네댓의 등판이 정면으로 보여, 번짐이 잠실만 하면 하늘이 통째로 뜬다(하늘 ÷ 잔디 0.69)

    // 구도는 구장마다 저절로: 가로 화면은 경기장 + 광장 둘레가, 세로 화면은 경기장 건물이 화면 폭에 들게(좌석 면은 fill 로 묶지 않는다)
    overview: (aspect) => (aspect < 1 ? { elevation: 70 * D2R, fill: 0.99, xfill: 0.98, azimuth: 0, frame: hull } : { elevation: 48 * D2R, fill: 0.99, xfill: 0.8, lift: 0.05, frame: ring(PLAZA + (g.dome ? 14 : 0)) }), // 돔은 남은 지붕 꼭대기까지 화면에 들게 조금 더 물러난다

    update(dt, _t, landed = true) { // landed: 카메라가 내려 있다(stage 가 준다)
      if (!landed) dt *= cur.rate; // 빛 · 색 · 의자 · 탑이 카메라와 같이 가고 같이 닿는다
      const k = cur.snap ? 1 : 1 - Math.exp((-dt * 5) / FLY), mode = cur.mode ?? 'overview'; // 날지 않고 바로 옮겨진 뒤 첫 프레임은 서서히 따라가지 않고 곧장 그 모드의 값이다
      cur.snap = false;
      if (cur.swapIn > 0 && (cur.swapIn -= dt) <= 0) aim();
      cur.focus += ((mode === 'section' ? 1 : 0) - cur.focus) * k;
      U.uFocus.value = cur.focus;
      U.uDim.value += ((mode === 'section' ? 0 : 1) - U.uDim.value) * k; // 구역에서 전체 보기로 나갈 때도 좌석에서 나갈 때처럼, 가리킨 구역 색을 카메라가 벗어난 뒤에 켠다(도착한 전체 보기는 uGate 가 0 이라 걸리지 않는다)
      // 가까이 보는 모드를 떠나 비행이 끝날 만큼 지나면 도착한 것이다 — 거리로 거르던 것을 푼다(uGate)
      cur.away = mode === 'seat' || mode === 'section' ? 0 : cur.away + dt;
      // 가까이 보던 자리(cur.lit)에서 떠날 때는 눈앞의 의자를 첫 프레임에 바꾸지 않고 카메라가 가장 빠른 때에 바꾼다. 한 프레임에 몰리지 않게 나눈다: 의자 0.05초 앞 → 탑 바꿔 꽂기 · 그림자 굽기(aim)
      const close = mode === 'seat' || mode === 'section', chairsNow = !cur.lit || cur.swapIn <= 0.05;
      if (kitAt.next && (!close || chairsNow)) {
        if (close) fillNear(...kitAt.next);
        kitAt.next = null;
      }
      if (nearMore.length && (landed || (cur.swapIn <= 0 && !handle.shadowDirty))) moveNear(landed ? NEAR : 1024);
      if (nearIdx.length && !close && chairsNow) clearNear();
      if (kitAt.dirty) {
        placeKit(kitAt.me);
        if (kitAt.open && cur.swapIn <= 0) handle.shadowDirty = true; // 날아가는 중이면 곧 aim 이 굽는다
        kitAt.open = false;
      }
      U.uGate.value += ((cur.away > FLY + 0.2 ? 0 : 1) - U.uGate.value) * k;
      const rest = hl.rest && hl.hover >= 0 && mode === 'overview' ? 1 : 0;
      U.uRest.value += (rest - U.uRest.value) * k;
      // 좌석 시야 몫: 비행(FLY)과 같은 걸음으로 — 앞질러 바뀌면 아직 자리에 앉은 채 그라운드 색이 뒤집힌다. uDim·uGate 는 도착할 때까지 붙들려 있어 쓰지 않는다
      cur.seatT = THREE.MathUtils.clamp(cur.seatT + (mode === 'seat' ? dt : -dt) / FLY, 0, 1);
      cur.seat = U.uAll.value = ease(cur.seatT);
      if (netMat) netMat.opacity = 0.65 - 0.2 * cur.seat; // 노출이 높은 만큼 실을 옅게 — 하얀 창살이 되지 않게
      burn?.(1 + cur.seat, (1 + cur.seat) * (1 - 0.8 * cur.focus)); // 사진의 등은 낱개가 아니라 하얗게 탄 덩어리다. 구역 보기의 탑은 번짐 문턱(1.3) 밑으로 — 번짐은 화소 폭이 정해져 있어, 낮은 화면(667x375)에서 구석에 든 탑 하나가 화면 절반을 뿌옇게 덮는다. 노출이 높아 등은 그대로 하얗다
      haloRoot.value = 1 - 0.75 * cur.seat; // 좌석 시야의 빛무리는 stage 의 air 가 그린다
      if (kit) eave.on.value = cur.seat; // 가까운 철물의 번쩍임을 묶는다(dull). 등이 지붕 위에 있는 구장(잠실 · 광주)은 제 지붕이 그 빛을 가리고, 나머지는 eave 가 비어 그대로 지나간다. 20m 안 통로 계단도 이 값으로 어둡게 한다(aisleMat)
      if (real) U.uDeep.value = cur.seat;
      // 가까이 보는 몫: 색과 빛은 세 보기가 같고, 그림자를 드리우는 두 등이 앞서는 것만 가까이 볼 때의 일이다
      cur.toneT = THREE.MathUtils.clamp(cur.toneT + (mode === 'seat' || mode === 'section' ? dt : -dt) / FLY, 0, 1);
      cur.tone = ease(cur.toneT);
      bowlK.value = 1 - (1 - BOWL_NEAR) * cur.tone;
      bowlG.value = THREE.MathUtils.lerp(bowlK.value, 0.75, cur.seat);
      U.uClose.value = (low ? 0.6 : 1) * cur.tone; // 먼 스탠드의 줄 그늘도 비행과 같은 걸음으로
      if (teamAt.state === 'ready') teamAt.k = Math.min(1, teamAt.k + dt / 0.5); // 늦게 온 것도 서서히
      team.visible = (team.material.opacity = cur.seat * teamAt.k) > 0; // 좌석 시야에만 — 구역 보기의 카메라는 그라운드 안이라 선수가 좌석 앞을 가린다
      cur.dim += ((DIM[mode] ?? 1) * (mode === 'section' ? (g.dome ? 0.7 : 1 - 0.55 * cur.wideTo) : 1) - cur.dim) * k; // 외야 구역은 탑을 마주 봐 디딤판이 흰 줄로 타고, 돔은 천장 등이 바로 위라 회색 의자가 하얗게 뜬다
      if (surf) {
        surf.step(dt, Math.max(cur.seat, 0.5 * cur.tone), landed); // 구역 보기는 절반만 — 다 걸면 벽의 물 자국이 때처럼 보인다
        nearEdge.visible = surf.u.uSurf.value < 0.5; // 디딤판 앞의 밝은 띠는 사진에 없다 — 바닥 그림의 닳은 모서리가 대신한다
        if (plate) { plate.visible = surf.k > 0; plate.material.map = surf.u.tPlate.value; }
      }
      // 탑을 바꿔 꽂거나 그림자 범위를 바꾸는 프레임(swapIn 0)에는 그림자가 풀려 있게 — 앞 0.2초에 풀고 뒤 0.25초에 다시 건다. 스탠드 그늘이 한 프레임에 생기거나 사라지지 않는다
      cur.shade = cur.swapIn > 0 && cur.dip ? Math.min(cur.shade, cur.swapIn / 0.2) : Math.min(1, cur.shade + dt / 0.25);
      const boost = model.data.lights.at ? 1 + (low ? 0.3 : 0.8) * cur.seat : 1; // 탑을 실제 자리에 둔 구장의 좌석 시야: 화면 밝기를 야간 경기 사진(평균 0.31~0.49) 가까이로. 구역 보기는 그대로다. 폰은 원래 더 밝아 조금만 올린다(더 올리면 홈플레이트가 하얗게 번진다)
      for (const [i, l] of towers.entries()) {
        const p = l.userData.p;
        p.key = THREE.MathUtils.clamp(p.key + (l.castShadow ? dt : -dt) / 0.35, 0, 1);
        if (real) eave.key.value[i] = cur.seat * p.key;
        if (l.castShadow) l.shadow.intensity = cur.shade;
        l.intensity = TOWER.power * THREE.MathUtils.lerp(l.userData.w, l.userData.wSeat, cur.tone) * boost * cur.dim * TOWER.ref ** l.decay * (1 + (low ? -0.3 : 0.9 * p.key - 0.4) * cur.tone); // 가까이 볼 때는 그림자를 드리우는 두 등이 앞서야 의자 사이 그늘이 읽힌다. 전체 보기는 탑마다 고르다 — 그라운드가 한쪽으로 치우치지 않는다
      }
      legMat?.color.setScalar(0.14 + 0.86 * cur.tone);
      if (far) { far.on.value = 1 - cur.tone; far.cars.visible = cur.tone < 1 && !dayOn; far.cars.position.y = -3 * cur.tone; } // 구역과 좌석에서는 먼 불빛이 시야에 걸리지 않게 끈다. 차는 땅 밑으로 다 내려간 뒤에 꺼서 한 장에 사라지지 않게
      ground.emissiveIntensity = 1 - 0.45 * cur.tone; // 광장의 밝기는 위에서 볼 때의 것이다 — 가까이 볼 때는 스탠드 너머가 그라운드와 다투지 않게
      hemi.intensity += ((HEMI[mode] ?? 0.16) - hemi.intensity) * k;
      roomMat.color.copy(ROOM_LIT).multiplyScalar((1 - 0.82 * cur.focus) * (1 - 0.65 * cur.seat)); // 층 사이 방 창: 구역 보기 0.18 배 · 좌석 시야 0.35 배 — 좌석 줄보다 밝은 흰 띠로 뜨지 않게
      ribbonMat.color.setRGB(1, 1.08, 1.2).multiplyScalar(THREE.MathUtils.lerp(0.36 + 2.2 * Math.max(0, cur.dim - 0.5), 0.18, cur.focus)); // 띠 전광판: 구역 보기 0.18(노출이 두 배라 전체 보기의 0.4 쯤 — 켜진 글씨로 읽히되 고른 구역보다 튀지 않게) · 좌석과 전체 0.9
      downLight.intensity += ((DOWN[mode] ?? 0) - downLight.intensity) * k;
      // 전체 보기를 오갈 때만 구역 빛을 껐다가 새 자리에서 켠다. 가까이 보는 자리끼리는 켜 둔 채 옛 자리에서 새 자리로 옮긴다(껐다 켜면 비행 가운데에서 장면 전체가 어두워진다)
      const off = cur.swapIn > 0 && !(cur.lit && (mode === 'section' || mode === 'seat'));
      // 섞는 값의 목표가 바뀔 때마다 k 로 섞는 값이 가라앉는 시간(움직인 폭의 0.3% 만 남는 FLY x 1.15)을 다시 센다 — 끝나야 stage 가 다듬고 멈춘다(busy). 모드 말고 다른 것으로 목표가 바뀌는 값을 새로 섞으면 goal 에도 넣는다
      const goal = [mode, off, cur.away > FLY + 0.2, rest, cur.wideTo].join();
      cur.left = goal === cur.goal ? cur.left - dt : k === 1 ? 0 : 1.15 * FLY;
      cur.goal = goal;
      let ks = k; // 옮겨 가는 동안은 세기도 같은 걸음으로 — 시간으로만 바꾸면 아직 보고 있는 옛 구역이 먼저 어두워진다
      if (cur.slide < 1) {
        const e0 = ease(cur.slide), e1 = ease((cur.slide = Math.min(1, cur.slide + dt / FLY)));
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
      // 지붕은 좌석이 겨우 비칠 만큼 짙다 — 지붕 밑 구역을 가리킬 때만 옅어져 그 구역이 보인다
      if (roofTop) roofTop.material.opacity += ((mode === 'overview' && hl.hover >= 0 && tierById[g.sections[model.sections[hl.hover].id]?.tier]?.canopy ? 0.6 : 0.88) - roofTop.material.opacity) * kr;
      wallSpot.intensity += ((off ? 0 : cur.spot * (mode === 'section' ? 80 : 240)) - wallSpot.intensity) * ks;
      cur.wide += (cur.wideTo - cur.wide) * ks;
      lawn.value += ((LAWN[mode] ?? LAWN.overview) * (mode === 'section' ? 1 - 0.45 * cur.wideTo : 1) - lawn.value) * ks; // 외야 구역은 구역 빛이 넓어 앞 잔디까지 닿는다
      U.uPool.value.set(...areaSpot.position, areaSpot.position.distanceTo(areaSpot.target.position));
      areaSpot.intensity += ((off ? 0 : (AREA[mode] ?? 0) * (1 + 0.7 * cur.wideTo)) - areaSpot.intensity) * ks;
      areaSpot.angle += ((AREA_ANGLE[mode] ?? 1.05) - areaSpot.angle) * ks;
      skyK.value += ((SKY[mode] ?? 0.25) - skyK.value) * k;
      domeK.value += ((mode === 'seat' ? 1 : mode === 'section' || g.dome ? 0.6 : 0) - domeK.value) * k; // 돔은 전체 보기에서도 천장 등이 안벽을 타고 내려온다
      if (domeWash) domeWash.visible = (domeWash.material.opacity = domeK.value) > 0.004;
      if (roofRet) roofRet.value = 1 - THREE.MathUtils.smoothstep(domeK.value, 0.05, 0.6); // 고유 지붕: 전체 보기에서 걷고 구역·좌석 보기에서 덮는다
      domeBounce.value = cur.dim; // 돔 천장 막이 받는 그라운드 되쏨 = 천장 등(탑 스포트) 세기
      domeOpen.value += ((mode === 'overview' || mode === 'preview' ? 1 : 0) - domeOpen.value) * k;
      mow.value += ((mode === 'seat' ? 0.5 : mode === 'section' ? 0.2 : 0) - mow.value) * k;
      board.face.color.setScalar(1.5 - (0.8 - 0.4 * cur.wide) * cur.focus); // 구역 보기에서 전광판이 고른 구역보다 밝지 않게(지붕 없는 스탠드에서는 덜 줄인다 — 바로 옆에 서 있어 검게 죽는다)
      // 구역 보기에서는 스탠드 너머 도시가 좌석보다 튀지 않게 가라앉힌다. low 는 불빛을 가려 줄 건물 상자가 없어 좌석 시야의 지평선이 불빛 띠가 되므로 더 낮춘다
      city.gain.value += ((mode === 'section' ? 0.3 : mode === 'seat' ? (low ? 0.3 : 0.6) : jamsil ? 1 : 0.5) - city.gain.value) * k;
      city.dots.opacity = 1 - Math.max(cur.seat, jamsil ? 0 : 0.85 * cur.focus); // 옥상 불빛 점: 낮은 눈높이에서는 건물 윗변의 끊긴 푸른 선으로 읽힌다
      for (const m of [adMat, blockMat, signMat, ...padMats]) m?.color.setScalar(1 - (m === blockMat || m === signMat ? 0.65 : 0.5) * cur.focus); // 구역 보기: 담장 광고와 번호판이 빈 좌석보다 먼저 보이지 않게(광고 바탕이 패드 색이라 패드와 같이 낮춘다)
      city.near.value = jamsil ? cur.focus : Math.max(cur.focus, cur.seat);
      city.seat.value = cur.seat;
      city.points.visible = !(g.dome && cur.seat > 0.97); // 돔 안에 앉으면 바깥 건물이 반투명한 벽에 얼룩으로 비친다
      city.single.opacity = city.gain.value;
    },

    // 낮(4월 중순 오후 2시): 재질 · 빛 · 하늘을 낮의 것으로 갈아 끼운다. 재료는 처음 부를 때 만들어, 밤만 보는 사람은 값을 치르지 않는다. 돔은 낮과 밤이 같아 없다
    day: g.dome ? null : async () => {
      const { buildDay } = await import('./ballpark-day.js');
      dayKit ??= await buildDay({ model, group, low, center, radius, surf, U, SEAT, lids, lidAt, lidTop, LID, LN, roles, dayU, mesher, beyond, cars: carPark, blocks: jamsil ? jamsilBlocks : [], town, roofRet, night: [...towers, moon, hemi, downLight, wallSpot, areaSpot] });
    },
    setTime(t) {
      dayOn = t === 'day' && !!dayKit;
      dayKit?.set(dayOn);
      if (dayOn) { dayKit.aim(cur.narrow ? cur.viewP : null); dayTeam(); } else if (teamAt.night) team.geometry = teamAt.night;
      handle.environment = dayOn ? dayKit.environment : environment;
      handle.shadowDirty = true;
    },

    dispose,
  };
  document.fonts?.ready.then(() => handle.setSignage(signage)); // 글꼴이 늦게 실리면 전광판·띠 전광판을 다시 그린다
  return handle;
}
