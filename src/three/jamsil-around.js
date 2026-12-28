// 잠실야구장 둘레(잠실종합운동장 단지) — 광장 · 진입로 · 주차장 · 올림픽로 · 탄천동로 · 탄천 · 숲 · 이웃 건물.
// 자리는 OpenStreetMap(© OpenStreetMap contributors, ODbL — 홈과 전체 보기 화면에 출처를 적는다: ui/common.js mapSource)의 도로 · 주차장 · 건물 윤곽과 위에서 찍은 사진(항공 사진 · 2020년 드론 사진)을 눈으로 보고 1~5m 로 어림했다. 사진은 재질로 쓰지 않는다. 북쪽 주경기장 앞은 공사 전 모습이다.
// 좌표는 장면과 같다(홈 (0, 0) · 가운데 외야 −z). 실제 방위는 −z 가 남남서라 외야 뒤가 올림픽로, +x 가 탄천, −x 가 종합운동장역이다. 1 = 1m.
import * as THREE from 'three';

const OLYMPIC = [[-900, 156], [-700, 112], [-563, 85], [-137, -130], [-19, -192], [79, -244], [310, -359], [420, -437], [600, -620], [900, -842]], OLYMPIC_FAR = [[-900, 137], [-700, 92], [-600, 66], [-491, 32], [-18, -211], [71, -259], [305, -371], [410, -452], [590, -640], [900, -865]];
const BANK = [[-100, -968], [117, -456], [196, -260], [287, -27], [392, 211], [640, 800]], EXPRESS = [[60, -968], [267, -456], [321, -289], [396, -139], [520, 150], [800, 800]]; // 탄천 왼쪽 물가 · 분당수서로
const TANCHEON = [[55, -251], [64, -213], [79, -192], [142, -37], [281, 286], [316, 387]], AVENUE = [[-178, -109], [-70, 112]], CIRCLE = [-60, 134];
// 길 [가운데 선, 폭]
const ROADS = [
  [OLYMPIC, 17], [OLYMPIC_FAR, 17], [EXPRESS, 27], [TANCHEON, 10], [[[55, -251], [27, -338], [-104, -648]], 9], [[[79, -192], [117, -144], [172, -62], [246, 55], [302, 199]], 6],
  [[[-508, 18], [-122, -184], [-60, -213]], 8], [[[-196, -145], [-294, -343], [-348, -456]], 9], [AVENUE, 21], [[[-43, 133], [7, 122], [124, 80], [152, 82]], 8], [[[7, 122], [49, 221]], 7], [[[-72, 146], [-98, 162], [-127, 200], [-179, 311]], 15],
];
const LOTS = [ // 주차장
  [[-162, 86], [-129, 71], [-172, -17], [-235, 8], [-240, 16], [-216, 65]], [[46, 107], [25, 78], [23, 61], [-30, 65], [-32, 83], [-60, 90], [-40, 123], [-21, 123]],
  [[236, 242], [158, 274], [105, 143], [160, 121], [151, 97], [173, 88]], [[180, -280], [104, -241], [354, 360], [430, 329]],
];
const LOT_ROWS = [[0.42, 0.9, 0.95], [0.97, -0.24, 0.9], [0.38, 0.92, 0.9], [0.385, 0.923, 0.8]]; // 주차장마다 차 줄의 방향과 찬 만큼
const PAVED = [ // 걷는 포장면: 지하철역 앞 광장 · 진입로 끝 광장 · 1루 쪽 진입로 가 · 체육관 앞
  [[-152, -96], [-137, -120], [-92, -130], [-52, -138], [-84, -88], [-92, -52], [-122, -40]], [[-172, 92], [-105, 72], [-60, 88], [-22, 122], [-24, 150], [-92, 192], [-140, 200], [-174, 172]],
  [[-128, -44], [-92, -52], [-88, 30], [-58, 88], [-70, 104]], [[-255, -30], [-190, -78], [-160, -58], [-178, -20], [-240, 10], [-262, -4]],
];
const WOODS = [ // 숲과 정원
  [[-46, -146], [52, -196], [66, -180], [100, -90], [128, -30], [170, 70], [122, 82], [96, 40], [104, 0], [98, -48], [66, -106], [18, -132], [-30, -134]], // 외야 · 3루 쪽을 감싸는 숲
  [[106, 31], [81, 56], [68, 81], [69, 91], [124, 67], [122, 42]], [[118, 85], [39, 118], [29, 139], [33, 157], [45, 153], [50, 168], [72, 160], [62, 133], [72, 129], [68, 117], [122, 95]],
  [[41, 235], [7, 148], [-11, 139], [-27, 146], [-28, 161], [-16, 167], [2, 238]], [[-94, 291], [-70, 214], [-62, 215], [-41, 255], [-84, 299]], [[-101, 223], [-84, 215], [-116, 283], [-134, 350], [-161, 354]],
  [[-324, 104], [-346, 73], [-356, 100], [-245, 135], [-228, 126], [-205, 150], [-176, 160], [-176, 100], [-218, 72], [-252, 88], [-285, 100]], [[-370, 190], [-360, 110], [-250, 145], [-205, 165], [-150, 200], [-185, 300], [-215, 262], [-235, 214]],
  [[-240, -44], [-232, -70], [-206, -78], [-192, -56], [-212, -42]], [[-215, -150], [-520, 0], [-560, -10], [-639, -138], [-457, -268], [-374, -228], [-267, -276]], // 아시아공원
];
const ROWS = [ // 가로수 줄 [선, 간격]
  [[[-115, 62], [-156, -22]], 7], [[[-174, -59], [-195, -77]], 8], [[[-202, -84], [-226, -76], [-366, -3], [-500, 66]], 9], [[[-150, -122], [-60, -168], [40, -222]], 9], [[[-130, -196], [-50, -236], [30, -276]], 9],
  [[[-206, -150], [-302, -343]], 8], [[[-186, -150], [-286, -343]], 8], [[[-84, 44], [-58, 88]], 10], [[[84, -204], [154, -37], [290, 280]], 8], [[[-400, 36], [-215, -58], [-40, -152]], 14],
];
// 이웃 건물 [윤곽, 높이]: 정신여고 · 여중, 아시아선수촌 쪽 아파트, 실내수영장, 보조수영장, 주경기장 앞 건물
const BLOCKS = [
  [[[-188, -271], [-220, -255], [-201, -218], [-169, -233]], 14], [[[-153, -204], [-185, -187], [-198, -214], [-166, -229]], 18], [[[-191, -340], [-124, -374], [-112, -352], [-180, -320]], 16], [[[-45, -393], [-85, -375], [-73, -346], [-33, -364]], 12],
  [[[-272, -335], [-65, -436], [-59, -424], [-266, -323]], 17], [[[-296, -381], [-238, -411], [-233, -399], [-290, -371]], 38], [[[-233, -413], [-176, -440], [-171, -428], [-228, -401]], 38],
  [[[-367, 284], [-233, 223], [-212, 267], [-204, 292], [-300, 350], [-345, 350]], 15], [[[-371, 203], [-275, 211], [-300, 240], [-354, 261]], 10], [[[-67, 192], [-32, 177], [-4, 240], [-35, 252]], 9],
];
const SAND = [[-175, -291], [-135, -210], [-27, -264], [-4, -302], [-29, -362]], GYM = [-292, 39, 41], MAIN = [31, 375, 131]; // 학교 운동장 · 학생체육관 · 주경기장 [x, z, 반지름]
const EXITS = [[-100, -121], [-130, -72], [-174, -49], [-245, -36]]; // 종합운동장역 5 · 6 · 7 · 8번 출구
const CAMPUS = [[308, 435], [273, 531], [201, 570], [46, 587], [-170, 593], [-275, 562], [-315, 516], [-522, 102], [-502, 67], [-264, -42], [54, -200], [284, 346]], SCHOOL = [[-200, -150], [-305, -350], [-350, -450], [-50, -470], [35, -300], [50, -262]];

const NEAR = 110; // 나무를 촘촘한 면으로 짓는 거리(구장 벽에서)
const inside = (poly, x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [d, e] = poly[j]; if (b > z !== e > z && x < ((d - a) * (z - b)) / (e - b) + a) c = !c; } return c; };
const off = (line, x, z) => { let m = Infinity; for (let i = 1; i < line.length; i++) { const [a, b] = line[i - 1], u = line[i][0] - a, v = line[i][1] - b, t = Math.min(1, Math.max(0, ((x - a) * u + (z - b) * v) / (u * u + v * v))); m = Math.min(m, Math.hypot(x - a - u * t, z - b - v * t)); } return m; };
const RIVER = [...BANK, ...EXPRESS.toReversed()], SHORE = [...TANCHEON, ...BANK.toReversed()]; // 하천 · 둔치(탄천동로와 물가 사이)
// 도시 건물과 창 불빛을 두지 않는 자리: 단지 · 공원 · 학교 · 하천 · 큰길
const boxed = (p, r, hit) => { const X = p.map((q) => q[0]), Z = p.map((q) => q[1]), x0 = Math.min(...X) - r, x1 = Math.max(...X) + r, z0 = Math.min(...Z) - r, z1 = Math.max(...Z) + r; return (x, z) => x > x0 && x < x1 && z > z0 && z < z1 && hit(x, z); }; // 불빛 수십만 점이 물으니 네모로 먼저 거른다
const OPEN = [...[CAMPUS, SCHOOL, WOODS.at(-1), RIVER, SHORE].map((p) => boxed(p, 1, (x, z) => inside(p, x, z))), ...[[OLYMPIC, 34], [EXPRESS, 20], [TANCHEON, 30]].map(([p, r]) => boxed(p, r, (x, z) => off(p, x, z) < r))];
export const jamsilOpen = (x, z) => OPEN.some((hit) => hit(x, z));
// 길과 길가 3m(가로등이 서는 폭)
const PIECES = ROADS.flatMap(([p, w]) => p.slice(1).map((b, i) => { const a = p[i], r = w / 2 + 3; return { p: [a, b], r, x0: Math.min(a[0], b[0]) - r, x1: Math.max(a[0], b[0]) + r, z0: Math.min(a[1], b[1]) - r, z1: Math.max(a[1], b[1]) + r }; }));
export const jamsilRoad = (x, z) => Math.abs(x) < 920 && Math.abs(z) < 980 && PIECES.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && off(q.p, x, z) < q.r); // 불빛 34만 점이 물으니 네모로 먼저 거른다

// 하늘선에 솟는 실제 건물 [x, z, 폭, 높이, 깊이, 도는 각]: 탄천 건너 삼성동(트레이드타워 · 파르나스 · 아셈타워 · 아이파크), 외야 뒤 아시아선수촌, 역 쪽 잠실 아파트.
// 구장에서 올려본 각이 3도(선수촌은 2.2도)를 넘는 것만. 지도에 높이가 없으면 층수 × 3.0m(아파트) · 3.7m
const SKYLINE = [
  [-447, 414, 31, 68, 22, -0.1], [-481, 430, 25, 68, 11, 0.3], [-529, 427, 45, 60, 11, -0.1], [-627, 477, 9, 85, 37, -0.1], [-656, 489, 42, 65, 9, -0.1], [-484, 347, 34, 77, 23, -0.1], [-581, 422, 48, 60, 11, -0.1], [-542, 351, 50, 60, 13, -0.1], [-638, 414, 46, 63, 11, -0.1],
  [-613, 388, 11, 85, 43, -0.1], [-586, 349, 24, 60, 11, -0.1], [-517, 278, 34, 74, 23, -0.1], [-649, 353, 35, 63, 17, -0.1], [-608, 325, 13, 85, 41, -0.1], [-572, 278, 41, 54, 17, -0.1], [-720, 343, 27, 66, 18, -0.1], [-692, 316, 13, 77, 47, -0.1], [-1087, 507, 21, 99, 21, -0.3],
  [-611, 255, 12, 74, 37, -0.1], [-657, 272, 21, 71, 18, -0.1], [-783, 328, 31, 66, 13, -0.1], [-951, 406, 47, 74, 11, -0.1], [-757, 305, 11, 77, 46, 0], [-549, 207, 32, 71, 19, -0.1], [-1111, 464, 19, 91, 21, -0.3], [-707, 266, 25, 71, 11, 0], [-591, 209, 25, 54, 11, -0.1],
  [-1194, 466, 19, 91, 38, 0.3], [-1125, 432, 23, 83, 10, -0.4], [-830, 299, 14, 77, 45, 0], [-684, 236, 10, 71, 44, -0.1], [-1157, 421, 26, 88, 11, -0.4], [-946, 328, 38, 74, 17, -0.1], [-780, 262, 25, 71, 12, -0.1], [-904, 296, 12, 74, 45, -0.1], [-640, 193, 43, 74, 14, -0.1],
  [-1182, 392, 10, 88, 24, -0.4], [-760, 231, 12, 71, 45, 0], [-607, 174, 10, 71, 19, -0.1], [-863, 261, 22, 71, 18, -0.1], [-1164, 363, 15, 83, 23, -0.5], [-836, 237, 15, 77, 26, -0.1], [-1182, 329, 22, 91, 21, -0.3], [-600, 139, 28, 57, 20, 0.6], [-673, 158, 28, 68, 21, 0.7],
  [-750, 180, 22, 77, 23, -0.2], [-828, 195, 31, 80, 22, 0.7], [-1892, 408, 106, 149, 40, 0.4], [-1937, 336, 61, 149, 33, 0.1], [-648, 57, 45, 55, 13, 0.2], [-758, 76, 31, 61, 29, 0.3], [-666, -55, 19, 78, 34, 0.5], [-638, -224, 59, 54, 15, -0.6], [-390, -320, 59, 54, 85, -0.6],
  [-342, -300, 14, 54, 31, -0.6], [-457, -412, 58, 54, 86, -0.6], [-410, -398, 15, 54, 31, -0.5], [-465, -503, 14, 54, 31, -0.6], [-279, -451, 103, 39, 10, 0.5], [-243, -505, 11, 39, 40, 0.5], [-179, -498, 76, 39, 12, 0.5], [-156, -459, 64, 39, 12, 0.5], [-149, -553, 11, 39, 46, 0.5],
  [-124, -502, 11, 39, 41, 0.5], [255, -1150, 26, 72, 73, 0.7], [237, -726, 21, 68, 58, 0.6], [376, -813, 46, 105, 89, 0.7], [364, -495, 19, 66, 39, 0.6], [398, -504, 33, 52, 23, 0.6], [435, -529, 30, 84, 28, 0.6], [527, -627, 22, 101, 52, -0.1], [502, -594, 37, 75, 33, 0.7],
  [633, -724, 62, 118, 21, -0.1], [689, -747, 18, 71, 31, 0.7], [1089, -1111, 50, 136, 70, 0.6], [788, -825, 45, 77, 39, 0.7], [911, -899, 40, 90, 27, 0.7], [1245, -1153, 50, 152, 26, 0.7], [449, -432, 26, 62, 18, 0.6], [423, -409, 30, 69, 24, 0.6], [576, -538, 34, 86, 17, 0.7],
  [981, -836, 13, 89, 40, 0.7], [845, -660, 80, 112, 93, 0.7], [661, -517, 17, 75, 48, 0.7], [807, -608, 39, 183, 56, 0.7], [855, -523, 57, 228, 39, 0.7], [1068, -589, 34, 115, 49, 0.7], [1122, -524, 33, 118, 63, 0.7], [1253, -348, 27, 106, 66, 0.7], [1034, -273, 41, 176, 92, 0.7],
  [940, -171, 10, 94, 60, 0.7], [1028, -65, 30, 85, 40, 0.7], [1102, 8, 12, 78, 33, 0.7], [1231, 214, 30, 198, 37, -0.5], [1297, 295, 31, 200, 34, -0.5], [1227, 306, 33, 178, 34, -0.5], [610, 155, 19, 58, 32, 0.1], [761, 397, 37, 70, 22, 0.8],
];
// 이웃 건물을 도시 건물 상자 [x, z, 폭, 높이, 깊이, 도는 각] 로 — 가장 긴 변에 맞춰 감싼다. 15m 넘는 건물은 옥상에 계단실 둘이 솟는다
export const jamsilBlocks = [...SKYLINE, ...BLOCKS.flatMap(([p, h]) => {
  const edge = p.map((a, i) => { const b = p[(i + 1) % p.length]; return [b[0] - a[0], b[1] - a[1]]; }).sort((a, b) => Math.hypot(...b) - Math.hypot(...a))[0], L = Math.hypot(...edge), ux = edge[0] / L, uz = edge[1] / L;
  const U = p.map(([x, z]) => x * ux + z * uz), V = p.map(([x, z]) => z * ux - x * uz), u0 = Math.min(...U), u1 = Math.max(...U), v0 = Math.min(...V), v1 = Math.max(...V), yaw = -Math.atan2(uz, ux);
  const at = (k) => { const u = u0 + (u1 - u0) * k, v = (v0 + v1) / 2; return [u * ux - v * uz, u * uz + v * ux]; };
  return [[...at(0.5), u1 - u0, h, v1 - v0, yaw], ...(h > 15 ? [0.27, 0.71].map((k) => [...at(k), 6, h + 3.6, Math.min(5, v1 - v0), yaw]) : [])];
})];

// 나무 묶음: near 는 54면, rest 는 15면 한 메시씩. 자리 [x, z, 반지름], 등 { x, z, on, rgb }
export function grove(near, rest, lamps, rnd) {
  // 잎: 자리마다 다른 잔 덩이(0.6m · 0.25m)로 밝기를 가르고, 옆으로 도는 가장자리는 덩이 사이를 뚫어 둥근 윤곽을 잎 뭉치로 흩는다(그림도 삼각형도 늘지 않는다)
  const leafy = new THREE.MeshBasicMaterial({ vertexColors: true });
  leafy.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLeaf, vOut;').replace('#include <begin_vertex>', `#include <begin_vertex>
vec4 lw = modelMatrix * instanceMatrix * vec4(position, 1.0);
vLeaf = lw.xyz; vOut = mat3(instanceMatrix) * normal;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vLeaf, vOut;
float leafH(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float leafN(vec3 p) { vec3 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f);
  return mix(mix(mix(leafH(i), leafH(i + vec3(1,0,0)), f.x), mix(leafH(i + vec3(0,1,0)), leafH(i + vec3(1,1,0)), f.x), f.y), mix(mix(leafH(i + vec3(0,0,1)), leafH(i + vec3(1,0,1)), f.x), mix(leafH(i + vec3(0,1,1)), leafH(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float leaf = 0.55 * leafN(vLeaf * 1.7) + 0.45 * leafN(vLeaf * 4.3), rim = abs(dot(normalize(vOut), normalize(cameraPosition - vLeaf)));
if (rim < 1.3 * (1.0 - leaf) - 0.25) discard;
diffuseColor.rgb *= mix(0.45, 1.5, smoothstep(0.25, 0.75, leaf));`);
  };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), k = new THREE.Color(), v = new THREE.Vector3();
  // 구장 둘레 NEAR m 안은 54면, 그 밖과 폰은 15면(보이지 않는 밑면은 뺐다). 자리로 가르니 비행 중에 바뀌지 않는다
  return [near, rest].filter((list) => list.length).map((list, far) => {
    const ball = new THREE.IcosahedronGeometry(1, near.length && !far ? 1 : 0).attributes.position, at = [], out = [], shade = [];
    for (let i = 0; i < ball.count; i += 3) {
      if (ball.getY(i) + ball.getY(i + 1) + ball.getY(i + 2) < -1.05) continue;
      for (let n = i; n < i + 3; n++) {
        v.fromBufferAttribute(ball, n);
        const lump = Math.sin(v.x * 4.1 + v.z * 2.3 + 0.7) * Math.cos(v.y * 3.7 - v.z * 4.3) + 0.6 * Math.sin(v.z * 6.1 - v.x * 3.3 + v.y * 2), g = (0.24 + 0.76 * Math.max(0, v.y * 0.5 + 0.5) ** 1.5) * (0.85 + 0.25 * lump); // 가지 덩이가 울퉁불퉁하고, 아래와 덩이 사이가 어둡다
        out.push(v.x, v.y, v.z); v.multiplyScalar(1 + 0.2 * lump); at.push(v.x, v.y * 0.9, v.z); shade.push(g, g, g);
      }
    }
    const crown = new THREE.BufferGeometry();
    crown.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    crown.setAttribute('normal', new THREE.Float32BufferAttribute(out, 3)); // 재질은 안 쓰지만 맞닿는 곳의 어둠(GTAO)이 읽는다 — 없으면 나무가 통째로 새까매진다
    crown.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
    const wood = new THREE.InstancedMesh(crown, leafy, list.length);
    list.forEach(([x, z, r], i) => {
      const e = [0.17, 0.2, 0.25]; // 밤하늘과 도시의 옅은 빛
      for (const l of lamps) { const d2 = (l.x - x) ** 2 + (l.z - z) ** 2; if (d2 < 1600 && l.on) for (let n = 0; n < 3; n++) e[n] += ((l.rgb[n] / 255) ** 2.2 * l.on * 32) / (d2 + 70); }
      const leaf = 0.8 + 0.5 * rnd();
      wood.setMatrixAt(i, m.compose(v.set(x, r * 1.35, z), q.setFromAxisAngle(UP, rnd() * 6.28), new THREE.Vector3(r, r * (0.9 + 0.5 * rnd()), r)));
      wood.setColorAt(i, k.setRGB(0.11 * e[0] * leaf, 0.155 * e[1] * leaf, 0.1 * e[2] * leaf));
    });
    wood.name = 'trees';
    return wood;
  });
}
// 차 한 대: 땅 그림에는 밑의 그늘만 칠하고 자리를 돌려준다(차는 carPark 가 한 메시로 세운다)
const CAR = [[0.62, 0.63, 0.63], [0.55, 0.55, 0.53], [0.6, 0.6, 0.6], [0.36, 0.37, 0.38], [0.3, 0.3, 0.31], [0.15, 0.155, 0.165], [0.13, 0.13, 0.14], [0.04, 0.04, 0.045], [0.05, 0.053, 0.06], [0.035, 0.037, 0.04], [0.05, 0.07, 0.13], [0.12, 0.03, 0.028]]; // 흰 · 은 · 회 · 검정이 거의 다다
const BODY = [[1, 1, 1], [1.04, 1.24, 1.02], [0.86, 1.05, 0.8], [1.05, 1.45, 1.12]]; // 승용차 · SUV · 경차 · 승합차 [폭, 높이, 길이]
export function parked(c, x, z, yaw, rnd) { // 줄에 맞춰 선 차도 앞뒤 · 삐딱한 정도 · 크기가 제각각이다. 후진으로 댄 차는 거꾸로 선다
  const k = rnd(), body = k < 0.52 ? 0 : k < 0.8 ? 1 : k < 0.92 ? 2 : 3, a = yaw + 0.07 * (rnd() - 0.5), s = 0.7 * (rnd() - 0.5), X = x - Math.sin(a) * s, Z = z + Math.cos(a) * s, [w, , l] = BODY[body];
  c.save(); c.translate(X, Z); c.rotate(a); c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(-1.15 * w, -2.45 * l, 2.5 * w, 5.1 * l); c.restore();
  return [X, Z, -a + (rnd() < 0.4 ? Math.PI : 0), Math.floor(rnd() * CAR.length), body];
}
// 주차장 하나(윤곽 p, 차 줄 방향 (ux, uz), 찬 만큼 full)를 칠하고 차를 cars 에, 섬의 나무를 trees 에 넣는다.
// 등을 맞댄 두 줄(폭 10.8) 사이가 차로(6.1)이고, 46m 마다 가로지르는 차로(7)가 끊는다. 두 줄의 끝마다 연석을 두른 섬이 있다
export function fillLot({ c, p, ux, uz, full, rnd, cars, trees }) {
  const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]), mx = (Math.min(...xs) + Math.max(...xs)) / 2, mz = (Math.min(...zs) + Math.max(...zs)) / 2, H = Math.hypot(Math.max(...xs) - mx, Math.max(...zs) - mz);
  const at = (u, v) => [mx + ux * u - uz * v, mz + uz * u + ux * v], fits = (u, v, m) => [-m, m].every((d) => inside(p, ...at(u, v + d))) && inside(p, ...at(u - 1.3, v)) && inside(p, ...at(u + 1.3, v));
  const stroke = (a, b, w, s) => { c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.lineWidth = w; c.strokeStyle = s; c.stroke(); }, SPAN = 46, LANE = 7, PITCH = 16.9, off = SPAN * rnd(), seed = 100 * rnd();
  const noise = (u, v) => { const h = (i, j) => { const t = Math.sin(i * 127.1 + j * 311.7 + seed) * 43758.5453; return t - Math.floor(t); }, a = u / 17, i = Math.floor(a), f = a - i; return h(i, v) * (1 - f) + h(i + 1, v) * f; }; // 줄마다 따로, 17m 결로 몰려 찬다
  c.save(); c.lineCap = 'butt';
  c.beginPath(); p.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z))); c.closePath(); c.clip();
  for (let v0 = -H; v0 < H; v0 += PITCH) {
    stroke(at(-H, v0 + 2.7), at(H, v0 + 2.7), 10.8, 'rgba(12,13,17,0.42)'); // 차가 서는 자리는 기름때로 어둡고 차로는 닳아 밝다
    stroke(at(-H, v0 + 11.1), at(H, v0 + 11.1), 3.4, 'rgba(160,160,165,0.07)');
  }
  for (let u = -H - off; u < H; u += SPAN) stroke(at(u + LANE / 2, -H), at(u + LANE / 2, H), LANE, '#212328');
  for (let v0 = -H, n = 0; v0 < H; v0 += PITCH, n++) {
    for (let u = -H - off; u < H; u += SPAN) for (const e of [LANE + 1.5, SPAN - 1.5]) { // 섬
      if (!fits(u + e, v0 + 2.7, 5.4)) continue;
      stroke(at(u + e, v0 - 2.2), at(u + e, v0 + 7.6), 2.7, '#3a3c40'); stroke(at(u + e, v0 - 1.8), at(u + e, v0 + 7.2), 1.9, '#0f1814');
      for (const d of [0.2, 5.2]) if (rnd() < 0.6) trees.push([...at(u + e, v0 + d), 1.5 + 0.9 * rnd()]);
    }
    for (const row of [0, 1]) for (let u = -H + 1.3; u < H; u += 2.6) {
      const m = (((u + H + off) % SPAN) + SPAN) % SPAN, v = v0 + 5.4 * row;
      if (m < LANE + 4.2 || m > SPAN - 4.2 || !fits(u, v, 3)) continue;
      stroke(at(u + 1.3, v - 2.4), at(u + 1.3, v + 2.4), 0.16, 'rgba(200,200,196,0.4)');
      if (rnd() > full * (0.25 + 1.25 * noise(u, n * 2 + row))) continue;
      cars.push(parked(c, ...at(u, v), Math.atan2(uz, ux), rnd));
    }
  }
  c.restore();
}
// 차 목록 [x, z, 도는 각, 색 번호]를 스스로 빛나는 메시(out)에 그대로 넣는다 — 따로 세우면 셰이더가 하나 는다. 면마다 밝기(지붕 1 · 옆 0.38 · 유리)를 두고, 가까운 가로등과 구장에서 새는 빛은 차마다 한 번 셈한다(나무와 같은 셈). 앞이 +z
const SIDE = [0.38, 0.38, 0.38], PANE = [0.09, 0.1, 0.115];
const CAR_FACES = [ // [네 점, 법선, 밝기]. 밑면은 뺀다
  ...[-1, 1].flatMap((k) => [[[[0.9 * k, 0.25, -2.2], [0.9 * k, 0.25, 2.2], [0.9 * k, 0.85, 2.2], [0.9 * k, 0.9, -2.2]], [k, 0, 0], SIDE], [[[0.86 * k, 0.9, -1.85], [0.86 * k, 0.85, 1], [0.68 * k, 1.44, 0.2], [0.68 * k, 1.44, -1.3]], [k, 0.3, 0], PANE]]),
  [[[-0.9, 0.25, 2.2], [0.9, 0.25, 2.2], [0.9, 0.85, 2.2], [-0.9, 0.85, 2.2]], [0, 0, 1], SIDE], [[[-0.9, 0.25, -2.2], [0.9, 0.25, -2.2], [0.9, 0.9, -2.2], [-0.9, 0.9, -2.2]], [0, 0, -1], SIDE],
  [[[-0.9, 0.85, 2.2], [0.9, 0.85, 2.2], [0.86, 0.87, 1], [-0.86, 0.87, 1]], [0, 1, 0], [0.85, 0.85, 0.85]], [[[-0.9, 0.9, -2.2], [0.9, 0.9, -2.2], [0.86, 0.9, -1.85], [-0.86, 0.9, -1.85]], [0, 1, 0], [0.8, 0.8, 0.8]],
  [[[-0.86, 0.87, 1], [0.86, 0.87, 1], [0.68, 1.44, 0.2], [-0.68, 1.44, 0.2]], [0, 0.7, 0.7], [0.2, 0.22, 0.26]], [[[-0.86, 0.9, -1.85], [0.86, 0.9, -1.85], [0.68, 1.44, -1.3], [-0.68, 1.44, -1.3]], [0, 0.7, -0.7], PANE],
  [[[-0.68, 1.44, 0.2], [0.68, 1.44, 0.2], [0.68, 1.44, -1.3], [-0.68, 1.44, -1.3]], [0, 1, 0], [1, 1, 1]],
];
export function carPark(out, list, lamps, beyond, plain = false) { // plain: 빛을 셈하지 않은 제 색(낮 — 햇빛이 비춘다)
  for (const [x, z, yaw, tone, body = 0] of list) {
    const leak = 0.3 * Math.exp(-Math.max(0, beyond(x, z)) / 45), e = [0.09 + leak, 0.1 + leak * 0.96, 0.125 + leak * 0.86], sn = Math.sin(yaw), cs = Math.cos(yaw), turn = ([a, h, b]) => [a * cs + b * sn, h, b * cs - a * sn];
    for (const l of lamps) { const d2 = (l.x - x) ** 2 + (l.z - z) ** 2; if (d2 < 1600 && l.on) for (let n = 0; n < 3; n++) e[n] += ((l.rgb[n] / 255) ** 2.2 * l.on * 34) / (d2 + 70); }
    if (plain) e.fill(1);
    for (const [quad, nrm, v] of CAR_FACES) out.flat(...quad.map((p) => { const [a, h, b] = turn(p.map((k, i) => k * BODY[body][i])); return [x + a, h, z + b]; }), turn(nrm), new THREE.Color(...CAR[tone].map((c, n) => c * e[n] * (plain && v === SIDE ? 1 : v[n]))));
  }
}

// 땅 그림의 붓 한 벌: 선 · 면 · 횡단보도 · 가로등 · 달리는 차. 세운 등은 lamps, 차는 cars, 차의 등 [x, z, 앞쪽 x, z]은 lights 에 쌓인다. blocked(x, z): 등을 세우지 않는 자리
const WHITE = [222, 228, 238];
export const WARM = [255, 214, 164], SODIUM = [255, 178, 104];
export function brush({ c, rnd, R, center, pool, blocked, from = 0 }) { // from: 이보다 안쪽에는 차를 두지 않는다
  const lamps = [], cars = [], lights = [];
  const path = (p, close) => { c.beginPath(); p.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z))); if (close) c.closePath(); };
  const fill = (p, s) => { path(p, true); c.fillStyle = s; c.fill(); }, line = (p, w, s, dash = []) => { path(p); c.lineWidth = w; c.strokeStyle = s; c.setLineDash(dash); c.stroke(); c.setLineDash([]); };
  // 선을 따라 every m 안팎(±spread)마다 옆으로 side m 비낀 자리
  const along = (p, every, spread, side, fn) => {
    let left = every * rnd();
    for (let i = 1; i < p.length; i++) {
      const [a, b] = p[i - 1], u = p[i][0] - a, v = p[i][1] - b, L = Math.hypot(u, v);
      for (; left < L; left += every * (1 - spread + 2 * spread * rnd())) fn(a + (u * left - v * side) / L, b + (v * left + u * side) / L, u / L, v / L);
      left -= L;
    }
  };
  const zebra = (x, z, ux, uz, len, w) => { for (let s = -len / 2; s < len / 2; s += 1.5) line([[x + ux * s - uz * w, z + uz * s + ux * w], [x + ux * s + uz * w, z + uz * s - ux * w]], 0.75, 'rgba(205,204,200,0.6)'); };
  const lamp = (x, z, h, r, a, tone, mix) => {
    if (blocked(x, z)) return;
    const on = rnd() < 0.07 ? 0 : 0.6 + 0.5 * rnd(), k = Math.min(1, Math.max(0, mix + (rnd() - 0.5) * 0.35)), rgb = tone.map((v, i) => Math.round(v * (1 - k) + WHITE[i] * k));
    lamps.push({ x, z, h, on, rgb, r, a });
    if (on && Math.hypot(x - center[0], z - center[2]) < R) { pool(x, z, r * (1.9 + 0.6 * rnd()), rgb, a * on * 0.6); pool(x, z, r * (0.65 + 0.4 * rnd()), rgb, a * on * 1.15); }
  };
  const road = (p, every, side, h, r, a, tone, mix) => along(p, every, 0.24, side, (x, z) => lamp(x, z, h, r, a, tone, mix));
  const beam = (X, Z, f, a) => {
    for (const d of [4.5, 7, 10.5]) pool(X + f[0] * d, Z + f[1] * d, d * 0.42, [255, 232, 200], a * 1.6 / d); // 전조등이 노면에 길게 깔린다
    pool(X - f[0] * 3, Z - f[1] * 3, 2, [255, 44, 26], a * 0.45);
  };
  const traffic = (p, n, lanes, a) => { let run = 0; along(p, 9, 0.5, 0, (x, z, u, v) => {
    if (rnd() < 0.12) run = rnd() < n ? 1 : 0;
    const d = Math.hypot(x - center[0], z - center[2]);
    if (!run || rnd() < 0.2 || d > R || d < from) return;
    const k = lanes[Math.floor(rnd() * lanes.length)], s = Math.sign(k), X = x - v * k, Z = z + u * k, f = [u * s, v * s]; // 오른쪽 통행: 선의 오른쪽 차로는 선을 따라, 왼쪽 차로는 거슬러 간다
    cars.push([X, Z, Math.atan2(f[0], f[1]), Math.floor(rnd() * CAR.length)]);
    lights.push([X, Z, ...f]);
    beam(X, Z, f, a);
  }); };
  return { lamps, cars, lights, path, fill, line, along, zebra, lamp, road, beam, traffic };
}

const bigRoads = (traffic) => {
  traffic(OLYMPIC, 0.85, [0.01, 3.4, 6.4], 0.8); traffic(OLYMPIC_FAR, 0.85, [-0.01, -3.4, -6.4], 0.8);
  traffic(EXPRESS, 0.9, [3, 7, 11], 0.75); traffic(EXPRESS, 0.9, [-3, -7, -11], 0.75);
};
// 전체 보기의 먼 땅: 구장에서 R 밖(W 까지)의 가로등 빛과 달리는 차, 강에 비친 길 불빛. lamps · lights 는 jamsilAround 가 세운 것 — 두 그림이 섞이는 자리는 그 빛을 다시 그린다
export function jamsilBeyond({ c, rnd, R, W, center, pool, lamps, lights }) {
  const { cars, lights: more, path, beam, traffic } = brush({ c, rnd, R: W, from: R, center, pool }), out = (x, z) => Math.hypot(x - center[0], z - center[2]) > R * 0.68, far = lamps.filter((l) => l.on && out(l.x, l.z));
  for (const l of far) { pool(l.x, l.z, l.r * 2.2, l.rgb, l.a * l.on * 0.6); pool(l.x, l.z, l.r * 0.85, l.rgb, l.a * l.on * 1.15); }
  c.globalCompositeOperation = 'lighter';
  for (const [x, z, ...f] of lights) if (out(x, z)) beam(x, z, f, 0.8);
  bigRoads(traffic);
  c.save(); path(RIVER, true); c.clip();
  for (const { x, z, rgb, on } of far) { // 물에 비친 등: 전체 보기 카메라의 발밑(147, 284) 쪽으로 길게 늘어진다. 물가에 선 등만
    const turn = Math.atan2(284 - z, 147 - x), [a, b] = [x + 20 * Math.cos(turn), z + 20 * Math.sin(turn)];
    if (!inside(RIVER, a, b) || jamsilRoad(a, b)) continue;
    c.save(); c.translate(x, z); c.rotate(turn); c.scale(1, 0.2);
    pool(25, 0, 25, rgb, 0.3 * on);
    c.restore();
  }
  c.restore();
  c.globalCompositeOperation = 'source-over';
  return { cars, lights: more };
}

// 땅 그림(발광 지도 한 장)을 c 에 그리고 가로등 · 나무 · 이웃 건물을 돌려준다. c 의 눈금은 장면의 m. beyond(x, z): 경기장 벽에서 떨어진 거리
export function jamsilAround({ c, rnd, low, R, center, pool, beyond, round, NA, face, col }) {
  const blocked = (x, z) => beyond(x, z) < 3 || BLOCKS.some(([p]) => inside(p, x, z));
  const { lamps, cars, lights, path, fill, line, along, zebra, lamp, road, traffic } = brush({ c, rnd, R, center, pool, blocked });
  c.lineJoin = c.lineCap = 'round';
  // ---- 바닥 ----
  c.fillStyle = '#12151a'; c.fillRect(center[0] - R, center[2] - R, 2 * R, 2 * R); // 길과 단지 사이의 풀밭
  line(OLYMPIC, 130, '#15181f'); fill([...TANCHEON, ...BANK.toReversed()], '#181d22'); fill(CAMPUS, '#1b1d23'); fill(SCHOOL, '#181b21'); for (const w of WOODS) fill(w, '#11181a'); fill(SAND, '#2b2a2a');
  fill(RIVER, '#0d1319'); line(BANK, 7, '#1b2027');
  c.save(); path(RIVER, true); c.clip(); line(BANK.map(([x, z]) => [x + 45, z - 17]), 78, '#081220'); c.restore(); // 물
  for (const p of PAVED) fill(p, '#29292b');
  c.beginPath(); for (let i = 0; i < NA; i++) c.lineTo(...round(i, 15)); c.closePath(); c.fillStyle = '#29292b'; c.fill(); // 구장을 두르는 보행로
  for (const p of LOTS) fill(p, '#1f2126'); // 구장보다 먼저 보이지 않게 어두운 아스팔트
  c.beginPath(); c.arc(GYM[0], GYM[1], GYM[2] + 13, 0, 7); c.fillStyle = '#1c1f27'; c.fill();
  c.beginPath(); c.arc(MAIN[0], MAIN[1], MAIN[2] + 22, 0, 7); c.fill();
  for (const [p, w] of ROADS) line(p, w + 7, '#2a2a2c'); // 보도
  for (const [p, w] of ROADS) line(p, w, w > 15 ? '#1c1d20' : '#191a1d');
  // 포장 줄눈과 얼룩
  c.save();
  c.beginPath(); for (const p of PAVED) { p.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z))); c.closePath(); } c.clip();
  for (let k = -300; k < 260; k += 5) { line([[-300, k], [40, k - 172]], 0.3, 'rgba(0,0,0,0.3)'); if (k % 10) line([[k, -160], [k + 178, 220]], 0.3, 'rgba(0,0,0,0.22)'); }
  c.restore();
  for (let i = 0; i < 2600; i++) { c.fillStyle = rnd() < 0.6 ? 'rgba(0,0,0,0.13)' : 'rgba(150,150,150,0.045)'; c.beginPath(); c.arc(center[0] + (rnd() - 0.5) * 600, center[2] + (rnd() - 0.5) * 560, 0.5 + rnd() * 2.6, 0, 7); c.fill(); }
  // 차선 · 중앙분리대 · 횡단보도 · 회전교차로
  const PAINT = 'rgba(190,190,188,0.5)';
  for (const p of [OLYMPIC, OLYMPIC_FAR]) for (const k of [-4.2, 0, 4.2]) line(p.map(([x, z]) => [x - k * 0.46, z - k * 0.89]), 0.35, PAINT, [5, 8]);
  line(EXPRESS, 0.8, 'rgba(120,126,140,0.4)'); for (const k of [-7, 7]) line(EXPRESS.map(([x, z]) => [x + k, z]), 0.35, PAINT, [6, 9]);
  line(TANCHEON, 0.35, 'rgba(170,140,70,0.35)'); line(AVENUE, 0.6, 'rgba(170,140,70,0.35)'); for (const k of [-5, 5]) line(AVENUE.map(([x, z]) => [x + k, z]), 0.3, PAINT, [4, 6]);
  for (const [x, z, ux, uz, len] of [[-172, -97, 0.9, -0.44, 22], [35, -231, -0.42, -0.9, 34], [66, -212, 0.9, -0.35, 12], [-203, -160, 0.9, -0.44, 12], [-80, 92, 0.9, -0.44, 20], [-90, 158, 0.7, 0.7, 15]]) zebra(x, z, ux, uz, len, 2);
  c.beginPath(); c.arc(...CIRCLE, 19, 0, 7); c.fillStyle = '#0d1017'; c.fill(); c.beginPath(); c.arc(...CIRCLE, 10, 0, 7); c.fillStyle = '#0c1512'; c.fill(); c.lineWidth = 0.8; c.strokeStyle = '#2a2e38'; c.stroke();
  const isles = []; // 주차장 섬의 나무
  LOT_ROWS.forEach(([ux, uz, full], k) => fillLot({ c, p: LOTS[k], ux, uz, full, rnd, cars, trees: isles }));


  // ---- 불빛: 실제로 등이 서는 길 · 광장 · 주차장 · 출구에만. 자리마다 세기 · 넓이 · 색 온도가 다르고 몇은 꺼져 있다 ----
  road(OLYMPIC, 34, 11, 11, 15, 0.42, SODIUM, 0.3); road(OLYMPIC_FAR, 37, -11, 11, 15, 0.42, SODIUM, 0.3);
  road(EXPRESS, 42, 0, 13, 14, 0.42, SODIUM, 0.15); road(TANCHEON, 33, 6.5, 8, 9, 0.24, SODIUM, 0.15); road(ROADS[4][0], 40, 6, 8, 9, 0.22, SODIUM, 0.1); road(ROADS[7][0], 32, 6, 8, 8, 0.24, SODIUM, 0.2);
  road(AVENUE, 27, -13, 9, 11, 0.34, WARM, 0.6); road(AVENUE, 31, 13, 9, 11, 0.32, WARM, 0.6); road(ROADS[9][0], 28, 6, 7, 8, 0.3, WARM, 0.3); road(ROADS[11][0], 30, 9, 8, 10, 0.28, WARM, 0.4);
  for (const [x, z, h, r, a, m] of [[-108, -96, 5, 7, 0.42, 0.4], [-84, -112, 5, 6, 0.4, 0.3], [-116, -62, 5, 8, 0.44, 0.5], [-141, -104, 5, 6, 0.36, 0.3], [-66, -128, 5, 5, 0.36, 0.2], [-102, 8, 5, 6, 0.36, 0.3], [-96, -28, 5, 7, 0.4, 0.4], [-85, 56, 5, 6, 0.36, 0.3], // 역에서 매표소로 걷는 길
    [-122, 104, 12, 19, 0.3, 0.8], [-88, 170, 12, 17, 0.28, 0.8], [-146, 158, 12, 16, 0.22, 0.7], [-38, 108, 9, 12, 0.3, 0.6], [6, 94, 9, 11, 0.3, 0.6], [-196, 40, 10, 15, 0.22, 0.2], [-172, 58, 10, 14, 0.2, 0.2], [-214, 14, 10, 13, 0.18, 0.2], // 광장 · 주차장의 높은 등
    [-244, 6, 5, 7, 0.32, 0.3], [-262, 86, 5, 6, 0.26, 0.2], [-232, 60, 5, 6, 0.26, 0.2], [-204, -34, 5, 6, 0.3, 0.3], [168, 160, 10, 15, 0.2, 0.2], [142, 206, 10, 14, 0.18, 0.2], [196, 226, 10, 14, 0.18, 0.2],
    [168, -150, 11, 18, 0.15, 0.1], [214, -40, 11, 17, 0.14, 0.1], [262, 62, 11, 18, 0.15, 0.1], [326, 214, 11, 17, 0.14, 0.1], [90, 60, 4, 5, 0.28, 0.1], [52, 146, 4, 5, 0.26, 0.1]]) lamp(x, z, h, r, a, WARM, m);
  // 주차장 안의 높은 등: 차 줄을 따라 30m 안팎마다. 화면 끝까지 켜진 주차장이라야 구장이 빈 판에 놓인 모형으로 보이지 않는다
  LOTS.forEach((p, k) => {
    const [ux, uz] = LOT_ROWS[k], xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
    for (let a = -500; a < 500; a += 31) for (let b = -500; b < 500; b += 33.8) {
      const x = ux * a - uz * b + 4 * rnd(), z = uz * a + ux * b + 4 * rnd();
      if (x > Math.min(...xs) && x < Math.max(...xs) && z > Math.min(...zs) && z < Math.max(...zs) && inside(p, x, z)) lamp(x, z, 12, 26, 0.18, WARM, 0.9);
    }
  });
  // 단지 안과 둔치의 산책로 등: 숲 · 주차장 · 길을 뺀 빈 데에 성기게
  for (let x = -520; x < 440; x += 44) for (let z = -460; z < 560; z += 44) {
    const a = x + 22 * (rnd() - 0.5), b = z + 22 * (rnd() - 0.5);
    if ((inside(CAMPUS, a, b) || inside(SHORE, a, b)) && beyond(a, b) > 34 && ![...LOTS, ...WOODS].some((p) => inside(p, a, b)) && !jamsilRoad(a, b)) lamp(a, b, 6, 17, 0.22, WARM, 0.6);
  }
  // 구장을 두르는 보행로: 1루 · 홈 뒤는 사람이 다녀 촘촘하고, 숲에 붙은 외야와 3루 쪽은 드물다
  for (let u = 0; u < NA;) { const [x, z] = round(u, 9 + 3 * rnd()), busy = x < 10 && z > -90 || z > 40; lamp(x, z, 5, busy ? 6 : 4, busy ? 0.32 : 0.2, WARM, busy ? 0.5 : 0.1); u += (busy ? 5 : 11) * (0.55 + 0.9 * rnd()); }
  for (const [x, z] of EXITS) { face.box(x, 1.6, z, 2.8, 1.5, 1.7, -0.46, col.clone().multiplyScalar(0.5)); pool(x, z, 9, WHITE, 0.3); }
  // 달리는 차: 가까운 차로는 전조등, 먼 차로는 후미등. 신호에 걸려 몰린 데가 있고 빈 데가 있다
  c.globalCompositeOperation = 'lighter';
  bigRoads(traffic); traffic(TANCHEON, 0.3, [-2.4, 2.4], 0.6); traffic(AVENUE, 0.4, [4, 8, -4, -8], 0.6);
  c.globalCompositeOperation = 'source-over';
  // 그림 끝은 불 꺼진 땅으로 잦아든다(그림 밖은 가장자리 색이 이어진다)
  const edge = c.createRadialGradient(center[0], center[2], R * 0.86, center[0], center[2], R * 0.985); edge.addColorStop(0, 'rgba(5,10,27,0)'); edge.addColorStop(1, 'rgba(5,10,27,1)'); c.fillStyle = edge; c.fillRect(center[0] - R, center[2] - R, 2 * R, 2 * R);

  // ---- 나무: 숲은 빽빽하게, 가로수는 줄로. 가까운 등의 빛을 받은 만큼 밝다(발광 지도와 같은 셈 — 등은 조명으로 켜지 않는다) ----
  const trees = [], tree = (x, z, r) => { if (beyond(x, z) > r + 6 && !ROADS.some(([p, w]) => off(p, x, z) < w / 2 + 1.5) && !blocked(x, z) && Math.hypot(x - GYM[0], z - GYM[1]) > GYM[2] + 5 && Math.hypot(x - MAIN[0], z - MAIN[1]) > MAIN[2] + 5) trees.push([x, z, r]); };
  for (const p of WOODS) {
    const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 6.4) for (let z = Math.min(...zs); z < Math.max(...zs); z += 6.4) {
      const a = x + (rnd() - 0.5) * 6, b = z + (rnd() - 0.5) * 6;
      if (rnd() < (low ? 0.5 : 0.86) && inside(p, a, b)) tree(a, b, 2.7 + 2.3 * rnd());
    }
  }
  for (const t of isles) tree(...t);
  for (const [p, every] of ROWS) along(p, every, 0.2, 0, (x, z) => tree(x, z, 2.3 + 1.2 * rnd()));
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) tree(-132 + i * 9.5 + j * 4.3, -78 - i * 4.7 + j * 9 - 14, 2 + 0.6 * rnd()); // 역 앞 광장의 나무 격자
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), near = low ? [] : trees.filter(([x, z]) => beyond(x, z) < NEAR), woods = grove(near, trees.filter((t) => !near.includes(t)), lamps, rnd);
  // ---- 가로등 기둥 ----
  const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.11, 1, 5, 1, true).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0x10131a }), lamps.length);
  lamps.forEach((l, i) => post.setMatrixAt(i, m.compose(v.set(l.x, 0, l.z), q.identity(), new THREE.Vector3(1, l.h, 1))));
  post.name = 'lamp_posts';

  // ---- 학생체육관 · 주경기장: 외벽 콘크리트에 얹는다(가까운 가로등 빛을 받는다). 나머지 이웃 건물은 jamsilBlocks ----
  const quad = (a, b, y0, y1, n, s = 1) => face.flat([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], n, col.clone().multiplyScalar(s));
  const ringAt = ([x, z], r, i, n) => [x + Math.sin((i / n) * 2 * Math.PI) * r, z + Math.cos((i / n) * 2 * Math.PI) * r];
  for (let i = 0; i < 48; i++) { // 학생체육관: 부챗살로 접힌 낮은 지붕 · 주경기장: 갈비가 선 바깥벽과 지붕 고리
    const [a, b] = [ringAt(GYM, GYM[2], i, 48), ringAt(GYM, GYM[2], i + 1, 48)], n = ringAt([0, 0], 1, i + 0.5, 48);
    quad(a, b, 0, 7, [n[0], 0, n[1]], 0.8);
    face.tri([a[0], 7, a[1]], [b[0], 7, b[1]], [GYM[0], 17, GYM[1]], [n[0] * 0.24, 0.97, n[1] * 0.24], col.clone().multiplyScalar(i % 2 ? 1.5 : 0.95));
    const [d, e, f, g] = [ringAt(MAIN, MAIN[2], i, 48), ringAt(MAIN, MAIN[2], i + 1, 48), ringAt(MAIN, 95, i + 1, 48), ringAt(MAIN, 95, i, 48)];
    quad(d, e, 0, 31, [n[0], 0, n[1]], i % 2 ? 1 : 0.7);
    face.flat([d[0], 31, d[1]], [e[0], 31, e[1]], [f[0], 27, f[1]], [g[0], 27, g[1]], [0, 1, 0], col.clone().multiplyScalar(i % 2 ? 0.9 : 0.75));
  }
  return { lamps, cars, lights, meshes: [...woods, post] };
}
