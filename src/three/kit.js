// 구장 모형 묶음(kit.bin)을 읽어 좌석 시야에 놓는다. 부품의 원점 · 치수 · 색은 모형을 만들 때 정했다: 단위 m, Y 위, 의자는 +Z 를 본다.
// 재질은 모두 부르는 쪽이 준다(vertexColors 를 켠 것 — 볼트 · 닳은 자리가 꼭짓점 색에 있다). 치우기는 util 의 disposeTree 가 맡는다
import * as THREE from 'three';
import { PEN } from './ballpark-paint.js';

// 형식: 'MKIT' · 머리글 길이 · 머리글(JSON) · 부품마다 위치 int16×4(넷째는 색 번호) · 법선 int8×4(넷째는 uv 를 펴는 축) · 삼각형 uint16 · (있으면) 제 몸에 가린 빛 int8×4
export function readKit(buf) {
  const n = new DataView(buf).getUint32(4, true), text = (o, l) => new TextDecoder().decode(new Uint8Array(buf, o, l)), kit = {};
  if (text(0, 4) !== 'MKIT') throw new Error('kit.bin 형식이 아니다');
  for (const { n: name, m, v, i, c, s, k: pal, o } of JSON.parse(text(8, n))) {
    const q = new Int16Array(buf, 8 + n + o[0], v * 4), r = new Int8Array(buf, 8 + n + o[1], v * 4), P = new Float32Array(v * 3), N = new Float32Array(v * 3), U = new Float32Array(v * 2), C = new Float32Array(v * 3), g = new THREE.BufferGeometry();
    for (let k = 0; k < v; k++) {
      for (let a = 0; a < 3; a++) { P[k * 3 + a] = (q[k * 4 + a] / 32767) * s + c[a]; N[k * 3 + a] = r[k * 4 + a] / 127; C[k * 3 + a] = pal[q[k * 4 + 3]][a]; }
      const [x, y, z] = P.subarray(k * 3, k * 3 + 3), d = r[k * 4 + 3];
      U[k * 2] = d ? x : z; U[k * 2 + 1] = d === 1 ? -z : y;
    }
    for (const [key, a, w] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['color', C, 3]]) g.setAttribute(key, new THREE.BufferAttribute(a, w));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, 8 + n + o[2], i), 1));
    if (o.length > 3) g.setAttribute('open', new THREE.BufferAttribute(Float32Array.from(new Int8Array(buf, 8 + n + o[3], v * 4), (q) => q / 100), 4)); // 쪽 d 의 빛이 닿는 몫 = w + xyz·d
    g.name = `${name}.${m}`;
    (kit[name] ??= {})[m] = g;
  }
  return kit;
}

// 못 읽으면(끊긴 망 · 깨진 파일) null — 부르는 쪽은 지금 의자 · 난간 · 탑을 그대로 쓰거나 그 물건 없이 그린다. 받은 것은 기억해 구장을 바꿔도 다시 받지 않는다(실패하면 비워 다음에 다시 받는다)
const files = {};
async function load(url, make = (kit) => kit) {
  try {
    files[url] ??= fetch(url, { signal: AbortSignal.timeout(8000) }).then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    });
    return make(readKit(await files[url]));
  } catch (e) {
    delete files[url];
    console.warn('모형 묶음을 못 읽어 기본 모양으로 그린다', e);
    return null;
  }
}
export const loadKit = () => load(new URL('./kit.bin', import.meta.url));

// 그라운드의 사람들(players.bin): 홈플레이트 원점, -Z 가 중견수. 홈 팀이 치고 원정 팀이 지킨다. [모형, x, z, 도는 각, 발밑 높이, 키, 옷(home · away · ump), 좌우 뒤집기]
// 야수 일곱은 자세 둘(fielder 는 낮게, ready 는 한 발을 앞에 디디고 조금 선 채)을 섞어 세우고 방향과 키를 흔든다. 뒤집으면 왼손잡이라 1루수와 외야수만 — 2루 · 유격 · 3루는 왼손잡이가 서지 않는다. 외야는 그 구장 담장까지의 거리에서 셈한다(잠실 88 · 98m 안팎)
// 투수는 던지기 직전 — 뒷발은 투수판 앞 모서리, 앞발은 홈 쪽으로 1.2m 내디뎌 비탈에 닿는다. 발밑 높이는 두 발이 딛는 높이(0.254 · 0.22)의 가운데
const FIELDERS = [['ready', 37, 32, -8, 1, 1], ['fielder', 16, 42, -14, 0.98], ['fielder', -16, 42, 16, 1.01], ['ready', -37, 32, 10, 1.02], ['ready', -27, 0.77, 12, 0.98, 1], ['ready', 0, 0.78, -16, 1.02], ['fielder', 27, 0.77, -8, 0.99, 1]]; // [모형, 홈에서 본 각(°, + 는 1루 쪽), 거리(m, 1 아래는 담장까지의 몫), 흔든 각(°), 키, 뒤집기]
export function lineup({ outfield: { x, z } }, rail = [], side = 1) { // rail: 홈 팀과 원정 팀의 더그아웃 난간에 기댄 사람 [[x, z, 도는 각, 옷]…], side: 홈 팀 더그아웃이 1루면 1, 3루면 -1
  const fence = (a) => { let best = 0, gap = 9; for (let i = 0; i < x.length; i++) { const e = Math.abs(Math.atan2(x[i], -z[i]) - a); if (e < gap) { gap = e; best = Math.hypot(x[i], z[i]); } } return best; };
  const facing = (px, pz, turn = 0) => Math.atan2(-px, -pz) + (turn * Math.PI) / 180; // 홈을 본다
  return [
    ['batter', -0.82, -0.1, Math.PI / 2, 0, 1, 'home'], ['catcher', 0, 1.4, Math.PI, 0, 1, 'away'], ['umpire', -0.28, 2.3, Math.PI, 0, 1, 'ump'], ['pitcher', 0, -17.84, -Math.PI / 2, 0.235, 1, 'away'],
    ...FIELDERS.map(([name, deg, r, turn, tall, flip]) => { const a = (deg * Math.PI) / 180, d = r < 1 ? r * fence(a) : r, px = d * Math.sin(a), pz = -d * Math.cos(a); return [name, px, pz, facing(px, pz, turn), 0, tall, 'away', flip]; }),
    // 누심 셋(1루 · 3루는 파울라인 바로 밖, 2루는 유격수 쪽으로 비켜) · 주루 코치 둘(코치 박스) · 대기 타석(그라운드 그림의 원)
    ['stand', 23.6, -22.2, facing(23.6, -22.2, 6), 0, 1.01, 'ump'], ['umpire', -5.5, -47, facing(-5.5, -47), 0, 1, 'ump'], ['stand', -23.6, -22.2, facing(-23.6, -22.2, -10), 0, 0.99, 'ump', 1],
    ['stand', 22.9, -15.9, facing(22.9, -15.9, -14), 0, 0.98, 'home', 1], ['stand', -22.9, -15.9, facing(-22.9, -15.9, 8), 0, 1, 'home'],
    ['deck', side * 11.5, 4.5, facing(side * 11.5, 4.5, -side * 30), 0, 1.01, 'home', +(side < 0)],
    ...rail.map(([px, pz, yaw, who], k) => ['lean', px, pz, yaw, 0, 1 - 0.015 * (k % 3), who, k % 2]),
  ];
}
// 부위 색(선형): 홈은 위아래 흰색, 원정은 구단 색을 어둡게 한 셔츠에 회색 바지. 모자 · 소매 끝 · 보호대도 club(구단 색 [r, g, b]) 에서 온다. 타자의 장갑은 검정. 0 셔츠 1 바지 2 살 3 머리카락 4 모자 5 신발 6 받쳐 입은 소매 7 방망이 · 글러브 8 보호대 · 장갑 9 허리띠 10 소매 끝
const SKIN = [0.42, 0.24, 0.16], CLOTH = { home: [0.52, 0.52, 0.51], away: [0.36, 0.36, 0.37] }, UMP = { 0: [0.17, 0.175, 0.19], 1: [0.09, 0.09, 0.1], 4: [0.04, 0.04, 0.045], 7: [0.05, 0.05, 0.055], 8: [0.02, 0.02, 0.02], 10: [0.05, 0.052, 0.06] };
const zoneColor = (z, name, who, club) => (z === 2 ? SKIN : z === 3 ? [0.03, 0.025, 0.022] : z === 5 ? [0.045, 0.045, 0.05] : z === 9 ? [0.03, 0.03, 0.034] : who === 'ump' ? (UMP[z] ?? SKIN) : z === 6 ? [0.03, 0.03, 0.036] : z === 0 && who === 'away' ? club[who].map((v) => v * 0.55 + 0.022) : z === 8 && (name === 'batter' || name === 'deck') ? [0.045, 0.045, 0.05] : z === 8 ? club[who].map((v) => v * 0.9 + 0.05) : z < 2 ? CLOTH[who] : z === 7 ? (name === 'batter' || name === 'deck' ? [0.42, 0.24, 0.1] : [0.1, 0.055, 0.03]) : club[who]);
// 메시 하나로 합친 모양(위치 · 법선 · 색 rgba). lights 는 조명탑 자리 [{x, y, z}], ground(x, z) 는 바닥 높이, club 은 { home, away } 구단 색. kit 이 없으면 셰이더만 데울 빈 모양
export function kitPlayers(kit, men, lights = [], ground = () => 0, club = {}) {
  const P = [], N = [], C = [], O = [], I = [], v = new THREE.Vector3();
  const put = (m4, n, p, nor, col, idx, open) => {
    const k0 = P.length / 3;
    for (let k = 0; k < n; k++) { v.fromArray(p, k * 3).applyMatrix4(m4); P.push(v.x, v.y, v.z); v.fromArray(nor, k * 3).transformDirection(m4); N.push(v.x, v.y, v.z); const c = col(k); C.push(c[0], c[1], c[2], c[3]); if (open) { const l = v.fromArray(open, k * 4).length(); v.transformDirection(m4).multiplyScalar(l); O.push(v.x, v.y, v.z, open[k * 4 + 3]); } else O.push(0, 0, 0, 1); }
    for (const i of idx) I.push(k0 + i);
  };
  if (!kit) put(new THREE.Matrix4(), 1, [0, -1, 0], [0, 1, 0], () => [0, 0, 0, 0], [0, 0, 0]);
  else for (const pass of [0, 1]) for (const [nth, [name, x, z, yaw, y, tall, who, flip]] of men.entries()) { // 얼룩을 모두 먼저 — 투명 재질은 삼각형 차례로 겹친다
    const { position, normal, color } = kit[name].cloth.attributes, idx = kit[name].cloth.index.array, p = position.array, m4 = at(x, y, z, yaw).scale(v.set(flip ? -tall : tall, tall, tall));
    if (pass) { // 묶음의 정점 색은 [부위, 어둠] 이다
      const paint = Array.from({ length: 11 }, (_, z) => zoneColor(z, name, who, club)), shed = name === 'lean' && Array.from({ length: position.count * 4 }, (_, k) => [0, -0.12, 0.2, 0][k % 4]); // 더그아웃 지붕 밑은 앞에서 낮게 드는 탑 빛만 받는다(그림자 지도가 없어 셰이더는 모른다)
      put(m4, position.count, p, normal.array, (k) => { const a = color.array[k * 3 + 1] * (shed ? 0.6 : 1), c = paint[color.array[k * 3]]; return [c[0] * a, c[1] * a, c[2] * a, 1]; }, flip ? idx.map((_, k) => idx[k - (k % 3) + 2 - (k % 3)]) : idx, shed || kit[name].cloth.attributes.open?.array);
      continue;
    }
    // 그늘 두 가지: 탑마다 몸 윤곽을 바닥에 눕힌 옅은 그림자(짙기는 그 탑이 바닥에 주는 빛의 몫, 멀어질수록 풀린다), 그 위에 발마다 맞닿는 어둠. 등이 하나뿐이면(낮의 해) 끝까지 고르게 짙다. 더그아웃 지붕 밑에는 탑 그림자가 없다. 겹쳐도 깜빡이지 않게 분필 선(2cm) 위에서 한 겹에 5mm 씩 올리고, 이웃한 사람끼리는 그 사이로 엇갈린다
    const body = [], shoe = []; let lift = 0.025 + (nth % 4) * 0.00125;
    for (let k = 0; k < p.length; k += 3) { v.fromArray(p, k).applyMatrix4(m4); if (k % 9 === 0) body.push([v.x - x, v.y - y, v.z - z]); if (v.y - y < 0.1) shoe.push([v.x - x, v.z - z]); } // 윤곽은 세 점에 하나면 된다
    const lay = (rows, close) => { // rows: [[옆으로, 앞으로, 짙기]…] 를 줄마다 이은 천
      const n = rows[0].length, bp = [], ba = [], bi = [];
      for (const row of rows) for (const [dx, dz, a] of row) { bp.push(x + dx, ground(x + dx, z + dz) + lift, z + dz); ba.push(a); }
      for (let r = 0; r + 1 < rows.length; r++) for (let k = 0; k + 1 < n + close; k++) { const a = r * n + k, b = r * n + ((k + 1) % n); for (const t of [[a, b, a + n], [b, b + n, a + n]]) { if (t.every((q) => !ba[q])) continue; const [e, f, h] = t.map((q) => q * 3); if ((bp[f + 2] - bp[e + 2]) * (bp[h] - bp[e]) < (bp[f] - bp[e]) * (bp[h + 2] - bp[e + 2])) t.reverse(); bi.push(...t); } }
      put(new THREE.Matrix4(), bp.length / 3, bp, bp.map((_, k) => +(k % 3 === 1)), (k) => [0, 0, 0, ba[k]], bi);
      lift += 0.005;
    };
    const rays = (name === 'lean' ? [] : lights).map((l) => { const dx = x - l.x, dz = z - l.z, d = Math.hypot(dx, dz); return { ux: dx / d, uz: dz / d, run: d / l.y, e: l.y / Math.hypot(d, l.y) ** 3 }; }), sum = rays.reduce((n, r) => n + r.e, 0);
    const cell = p.length > 9000 ? 0.11 : 0.24; // 가까이 서는 사람은 다리 사이가 갈라져 보이게 잘게
    for (const { ux, uz, run, e } of rays) { // 몸을 바닥에 눕혀 칸에 담고 이웃과 섞는다. 탑이 넓어 발에서 멀수록 더 풀린다
      const flat = body.map(([a, h, b]) => [a * ux + b * uz + h * run, b * ux - a * uz]), [s0, w0] = [0, 1].map((k) => Math.min(...flat.map((q) => q[k])) - 2 * cell), [ns, nw] = [s0, w0].map((o, k) => Math.ceil((Math.max(...flat.map((q) => q[k])) - o) / cell) + 3);
      const mix = (g) => g.map((_, k) => { const c = Math.floor(k / nw), w = k % nw; if (!c || !w || c === ns - 1 || w === nw - 1) return 0; let t = 0; for (const [i, a] of [[-1, 1], [0, 2], [1, 1]]) t += a * (g[k + i * nw - 1] + 2 * g[k + i * nw] + g[k + i * nw + 1]); return t / 16; });
      const on = new Float32Array(ns * nw); for (const [s, w] of flat) on[Math.round((s - s0) / cell) * nw + Math.round((w - w0) / cell)] = 1;
      const near = mix(on), far = mix(mix(near)), many = rays.length > 1, dark = many ? Math.min(0.42, 1.8 * (e / sum)) : 0.82;
      lay(Array.from({ length: ns }, (_, c) => Array.from({ length: nw }, (_, w) => { const s = s0 + c * cell, o = w0 + w * cell, f = many ? c / ns : 0, k = c * nw + w; return [s * ux - o * uz, s * uz + o * ux, dark * (1 - 0.6 * f * f) * Math.min(1, 1.5 * (near[k] + (far[k] - near[k]) * f))]; })), 0);
    }
    const two = [shoe[0], shoe.reduce((m, q) => (Math.hypot(q[0] - shoe[0][0], q[1] - shoe[0][1]) > Math.hypot(m[0] - shoe[0][0], m[1] - shoe[0][1]) ? q : m))]; // 두 발로 가른다
    const feet = two.map((c, k) => shoe.filter((q) => (Math.hypot(q[0] - c[0], q[1] - c[1]) < Math.hypot(q[0] - two[1 - k][0], q[1] - two[1 - k][1]))));
    for (const list of feet) { // 신발이 닿는 자리: 신발 방향으로 누운 좁고 짙은 그늘과 그 둘레의 옅은 그늘. 두 발을 한 얼룩으로 잇지 않는다
      const n = list.length, [mx, mz] = [0, 1].map((k) => list.reduce((t, q) => t + q[k], 0) / n), [xx, zz, xz] = list.reduce(([a, b, c], [x, z]) => [a + (x - mx) ** 2, b + (z - mz) ** 2, c + (x - mx) * (z - mz)], [0, 0, 0]), th = 0.5 * Math.atan2(2 * xz, xx - zz), [cs, sn] = [Math.cos(th), Math.sin(th)];
      const [ra, rb] = [[cs, sn], [-sn, cs]].map(([a, b]) => Math.max(...list.map(([x, z]) => Math.abs((x - mx) * a + (z - mz) * b))));
      for (const [pad, dark] of [[0.12, 0.2], [0.03, 0.88]]) lay([[0, 1], [0.7, 0.9], [0.86, 0.45], [1, 0]].map(([r, a]) => Array.from({ length: 16 }, (_, k) => { const u = r * (ra + pad) * Math.cos(k * Math.PI / 8), v = r * (rb + pad) * Math.sin(k * Math.PI / 8); return [mx + u * cs - v * sn, mz + u * sn + v * cs, a * dark]; })), 1);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [key, a, w] of [['position', P, 3], ['normal', N, 3], ['color', C, 4], ['open', O, 4]]) g.setAttribute(key, new THREE.Float32BufferAttribute(a, w));
  g.setIndex(I);
  g.computeBoundingSphere();
  return g;
}
export const loadPlayers = (...at) => load(new URL('./players.bin', import.meta.url), (kit) => kitPlayers(kit, ...at));

// 의자 하나의 자리. 스프링과 볼트가 저마다 달라 조금씩 틀어져 있다(옆으로 1.1도 · 앞뒤로 0.6도 · 기울기 0.4도까지 — 더 틀면 등받이가 팔걸이에서 떨어져 부러진 의자로 보인다) — 자로 잰 듯 같으면 한 의자를 복사한 것으로 읽힌다.
// 좌석 번호로만 정해 먼 의자 · 가까운 의자 · 실물 모형 · 번호 딱지가 늘 같은 자세다
const tilt = new THREE.Euler(0, 0, 0, 'YXZ');
export const seatPose = (sb, i, m = new THREE.Matrix4()) => {
  const r = (k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v) - 0.5; };
  return m.makeRotationFromEuler(tilt.set(0.02 * r(1), sb[i * 4 + 3] + 0.04 * r(2), 0.014 * r(3))).setPosition(sb[i * 4], sb[i * 4 + 1], sb[i * 4 + 2]);
};
const at = (x, y, z, yaw) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);

// 움직이지 않는 부품 한 가지를 여러 자리에. mats = { 재질 이름: 재질 }
function fixed(part, mats, list) {
  return Object.entries(part).map(([m, geo]) => {
    const mesh = new THREE.InstancedMesh(geo, mats[m], list.length);
    mesh.name = geo.name;
    list.forEach((x, k) => mesh.setMatrixAt(k, x));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    return mesh;
  });
}

const NEAR = 4;
export const MID = 12; // 내 자리에서 이 거리(m) 안은 자세한 의자, 그 밖은 중간 의자, 더 멀면 지금 의자
export const CAP = { near: 160, mid: 1100 }; // 한 번에 놓는 좌석 수의 위(아홉 구장 모든 좌석에서 넘지 않는다 — test/kit.test.js)

// 좌석 시야의 앞 의자가 고른 색 한 면으로 읽히지 않게 꼭짓점마다 굽는 그늘 aShade(밝기 배수 - 1, 좌석 셰이더가 16m 안에서만 건다): 판과 등받이가 만나는 골 · 팔걸이 밑과 옆 의자 쪽 · 등 뒤 아래가 그늘지고, 둥글게 말린 등받이 테가 빛을 받는다. 등 뒤는 그라운드의 되쏨으로 조금 뜬다(홈 뒤 자리는 앞 의자의 등만 보인다)
export function seatShade(geo) {
  const { smoothstep: ss, lerp } = THREE.MathUtils, { position: P, normal: N } = geo.attributes;
  if (!geo.attributes.aPan) geo.setAttribute('aPan', new THREE.Float32BufferAttribute(new Float32Array(P.count), 1)); // 접어 올린 판의 몫(가까운 의자만 — nearChairGeometry). 셰이더가 하나라 없는 모형에도 0 으로 단다
  return geo.setAttribute('aShade', new THREE.Float32BufferAttribute(Array.from({ length: P.count }, (_, k) => {
    const x = Math.abs(P.getX(k)), y = P.getY(k), nz = N.getZ(k);
    const nook = lerp(0.2, 1, ss(Math.hypot(y - 0.45, P.getZ(k) + 0.15), 0.02, 0.3)) * (1 - 0.55 * ss(x, 0.08, 0.22) * (1 - ss(y, 0.5, 0.7)));
    return lerp(nook, 2.1 * lerp(0.45, 1, ss(y, 0.35, 0.8)), ss(-nz, 0.3, 0.7)) * (1 + 0.7 * ss(y, 0.52, 0.6) * (1 - ss(Math.abs(nz), 0.45, 0.9))) - 1;
  }), 1));
}

// 가까운 의자. chairs = 모든 좌석의 인스턴스 메시(aSeat · aLit · instanceColor 를 여기서 옮겨 온다), mats = { seat_plastic: 좌석 셰이더, steel, plate }
// place(내 좌석 번호) 는 메시를 새로 만들지 않고 값만 바꾸며, 지금 의자를 숨길 좌석 번호를 돌려준다(-1 이면 모두 치운다). 좌석 상태가 바뀌면 같은 번호로 다시 부른다
export function kitSeats(kit, model, chairs, mats) {
  const sb = model.seatBuffer, count = model.seatCount, group = new THREE.Group(), src = { ...chairs.geometry.attributes, tint: chairs.instanceColor };
  const first = new Uint8Array(count + 1); // 줄의 첫 좌석(1). 끝에 하나 더 둔다
  for (const s of model.sections) if (s.kind === 'seats') { let i = s.firstSeatIndex; for (const m of s.rows) { first[i] = 1; i += m; } }
  first[count] = 1;

  const slot = (name, cap) => Object.entries(kit[name]).map(([m, part]) => {
    const geo = part.clone(), mesh = new THREE.InstancedMesh(geo, mats[m], cap); // 묶음은 그대로 둔다(구장을 바꿔 다시 지어도 밝기가 두 번 곱해지지 않게)
    mesh.name = part.name;
    if (m === 'seat_plastic') {
      // 좌석 셰이더는 꼭짓점 색에 구운 면 밝기(윗면 1 · 앞 0.7 · 옆 0.6 · 뒤 0.5 · 밑 0.35 — chairGeometry 와 같다)를 읽는다. 없으면 12m 밖의 지금 의자보다 두 배 밝게 갈린다
      const N = geo.attributes.normal, C = geo.attributes.color;
      for (let k = 0; k < N.count; k++) {
        const x = N.getX(k), y = N.getY(k), z = N.getZ(k), f = (x * x * 0.6 + y * y * (y > 0 ? 1 : 0.35) + z * z * (z > 0 ? 0.7 : 0.5)) / (x * x + y * y + z * z);
        C.setXYZ(k, C.getX(k) * f, C.getY(k) * f, C.getZ(k) * f);
      }
      seatShade(geo);
      for (const [key, w] of [['aSeat', 4], ['aLit', 2], ['aBowl', 1]]) geo.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array(cap * w), w));
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    }
    mesh.count = 0;
    mesh.frustumCulled = false; // 늘 나를 둘러싸고 있다. 비어 있는 동안 걸러지면 그림자 셰이더가 첫 비행 도중에 지어진다
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  });
  const put = (meshes, m4, i) => {
    for (const mesh of meshes) {
      const k = mesh.count++, { aSeat, aLit, aBowl } = mesh.geometry.attributes;
      mesh.setMatrixAt(k, m4);
      if (mesh.instanceColor) for (const [to, from] of [[aSeat, src.aSeat], [aLit, src.aLit], [aBowl, src.aBowl], [mesh.instanceColor, src.tint]]) to.copyAt(k, from, i);
    }
  };
  // [없음, 가까운 것, 중간 것]. 옆 받침은 한 줄에 좌석보다 하나 많다 — 끊긴 줄이 여럿이면 최대 좌석의 두 배
  const seat = [null, [slot('seat_folded', CAP.near), slot('seat_open', CAP.near)], [slot('seat_mid_folded', CAP.mid), slot('seat_mid_open', CAP.mid)]];
  const frame = [null, slot('seat_frame', CAP.near * 2), slot('seat_mid_frame', CAP.mid * 2)], disc = slot('seat_disc', CAP.near);

  const level = new Uint8Array(count);
  let hidden = [];
  const place = (me) => {
    for (const i of hidden) level[i] = 0;
    for (const mesh of group.children) mesh.count = 0;
    hidden = [];
    if (me >= 0) for (let i = 0; i < count; i++) {
      const d2 = (sb[i * 4] - sb[me * 4]) ** 2 + (sb[i * 4 + 1] - sb[me * 4 + 1]) ** 2 + (sb[i * 4 + 2] - sb[me * 4 + 2]) ** 2;
      if (d2 < MID * MID) { level[i] = d2 < NEAR * NEAR ? 1 : 2; hidden.push(i); }
    }
    for (const i of hidden) {
      const [x, y, z, yaw] = sb.subarray(i * 4, i * 4 + 4), cs = Math.cos(yaw), sn = Math.sin(yaw), prev = first[i] ? -1 : i - 1, next = first[i + 1] ? -1 : i + 1;
      // 팔린 자리와 내가 앉은 자리는 펼친 것, 빈자리는 접힌 것
      put(seat[level[i]][i === me || src.aSeat.getY(i) > 0.5 ? 1 : 0], seatPose(sb, i), i);
      // 좌석 번호가 커지는 쪽이 의자의 +X 인지(1) -X 인지(-1)
      const j = next >= 0 ? next : prev, dir = j < 0 ? 1 : Math.sign(((sb[j * 4] - x) * cs - (sb[j * 4 + 2] - z) * sn) * (j - i));
      // 옆 받침: 뒤 번호 쪽은 늘 내가, 앞 번호 쪽은 옆자리가 놓지 않을 때만
      for (const [o, side] of [[next, dir], [prev, -dir]]) {
        if (o < 0) {
          put(frame[level[i]], at(x + side * 0.25 * cs, y, z - side * 0.25 * sn, yaw));
          if (level[i] === 1) put(disc, at(x + side * 0.279 * cs + 0.02 * sn, y + 0.405, z - side * 0.279 * sn + 0.02 * cs, yaw)); // 줄 끝 받침 바깥 면의 블록 표시 원판
        } else if (o === next || !level[o]) {
          const w = sb[o * 4 + 3];
          put(frame[level[i] === 1 || level[o] === 1 ? 1 : 2], at((x + sb[o * 4]) / 2, y, (z + sb[o * 4 + 2]) / 2, Math.atan2(sn + Math.sin(w), cs + Math.cos(w))));
        }
      }
    }
    for (const mesh of group.children) {
      const { aSeat, aLit, aBowl } = mesh.geometry.attributes;
      for (const a of [mesh.instanceMatrix, mesh.instanceColor, aSeat, aLit, aBowl]) if (a) a.needsUpdate = true;
    }
    return hidden;
  };
  return { group, place };
}

// 통로 손잡이(mats = { steel_dark }): 1층 기울기(21도 · 줄 깊이 0.85)에 맞춘 모형이라 그런 층에만 놓는다. 다섯 줄에 세 줄 길이, 챌판에서 0.24 뒤(기둥 셋이 디딤판에 선다)
export const railFits = (tier) => tier.curve === 'infield' && Math.abs(tier.rise - 0.3263) < 0.002 && Math.abs(tier.rowDepth - 0.85) < 0.002;
// n 줄 밴드에서 출입구가 서는 첫 줄(없으면 -1) — 줄이 8 넘는 밴드의 세로 통로 하나 걸러 하나
export const vomitoryRow = (n, rise, aisle) => {
  const r0 = Math.min(Math.floor(n * 0.42), n - Math.ceil(0.9 / rise) - 1);
  return n < 8 || aisle % 2 || r0 < 1 ? -1 : r0;
};
// r 줄에서 시작하는 통로 손잡이(네 줄에 걸친다)가 r0 줄에서 세 줄을 오르는 잠실 출입구를 가로지르는가
export const railCuts = (r, r0) => r0 > 0 && r <= r0 + 2 && r + 3 >= r0;
export function kitRails(kit, g, mats, vomitory) {
  const group = new THREE.Group(), list = [];
  for (const tier of g.tiers.filter(railFits)) for (const b of tier.bands) for (const [ai, t] of b.aisles.entries()) {
    const n = b.rowTo - b.rowFrom + 1;
    for (let r = 1; r + 3 < n; r += 5) {
      if (vomitory && railCuts(r, vomitoryRow(n, tier.rise, ai))) continue;
      const p = g.pointAt(tier.curve, t, b.d[0] + r * tier.rowDepth + 0.24);
      list.push(at(p.x, b.y[0] + r * tier.rise, p.z, Math.atan2(-p.nx, -p.nz)));
    }
  }
  if (list.length) group.add(...fixed(kit.rail_aisle, mats, list));
  return group;
}

// 조명탑(mats = { steel, concrete, lamp }): 지붕 위(on)는 강철 격자, 외야는 콘크리트 기둥 셋(모형 아래 끝 -17 에서 땅까지 잇는다). lamps = 장면의 램프 자리 { x, z, base, H, yaw, on }
// 지붕 위 탑의 다리는 7.6m 라 격자 가운데가 지붕에서 7.5m 다 — 빛 번짐 · 스포트도 towerY 를 쓴다
export const towerY = (l) => (l.on ? l.base + 7.5 : l.H);
export const ROOF = [1, 2, 3, 4, 9, 10, 11, 12, 13, 14, 18, 19, 20, 21, 22, 23, 27, 28, 29, 30].flatMap((k) => [1.19, 0.49, -0.21, -0.91].map((y) => [-11 + (k + 0.5) * 0.6875, y, 0.3]));
const UP = [0, 1, 2, 3, 4, 5, 8.7, 9.7, 10.7, 11.7, 12.7, 13.7, 17.5, 18.5, 19.5, 20.5, 21.5, 26.4, 27.4, 28.4, 29.4, 30.4, 31.4];
const OUT = [[0.23, UP], [-0.45, [...UP, 6, 7, 8, 23.4, 24.4, 25.4]]].flatMap(([y, ks]) => ks.map((k) => [-10.68 + 0.69 * k, y, 0.33]));
// 지붕 위 탑의 다리 자리와 격자 틀 바로 밑. 모형의 다리(0.36m 네모기둥)는 틀 밑에서 끊고, 그 아래는 장면이 격자로 세운다
export const LEG_X = [-6.82, 0, 6.82], LEG_TOP = -1.45;
export function kitTowers(kit, lamps, mats) {
  const group = new THREE.Group(), on = lamps.filter((l) => l.on), out = lamps.filter((l) => !l.on), m4 = (l) => at(l.x, towerY(l), l.z, l.yaw);
  if (on.length) {
    const steel = kit.tower_head.steel.clone(), p = steel.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < -7.59 && LEG_X.some((x) => Math.abs(Math.abs(p.getX(i) - x) - 0.18) < 0.005)) p.setY(i, LEG_TOP);
    group.add(...fixed({ ...kit.tower_head, steel }, mats, on.map(m4)));
  }
  if (out.length) {
    const post = new THREE.BoxGeometry(0.75, 1, 0.75).translate(0, 0.5, 0), paint = kit.tower_head_outfield.concrete.attributes.color; // 모형의 기둥과 같은 굵기 · 색
    post.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, () => [...paint.array.subarray(0, 3)]).flat(), 3));
    group.add(...fixed(kit.tower_head_outfield, mats, out.map(m4)), ...fixed({ concrete: post }, mats, out.flatMap((l) => [-7.65, 0, 7.65].map((x) => m4(l).multiply(new THREE.Matrix4().makeScale(1, l.H - 17, 1).setPosition(x, -l.H, -0.75))))));
  }
  if (lamps.length) group.add(...fixed(kit.floodlight_far, mats, lamps.flatMap((l) => (l.on ? ROOF : OUT).map((p) => m4(l).multiply(new THREE.Matrix4().setPosition(...p))))));
  return group;
}

// 지붕 밑면(mats = { steel }): 상자보 · 도리 · 골판. ts = 지붕을 따라 2m 마다의 자리(보는 넷에 하나), under(d) = 그 깊이의 밑면 높이 — 뒤로 가며 낮아진다.
// 보는 뒷벽 위 콘크리트 기둥(뒷벽에서 0.35 뒤)에 꽂힌다. 모형의 높이를 0.55 배로 눌러 사진의 굵기(뒤에서 1m)에 맞춘다
export function kitSoffit(kit, g, tier, ts, under, mats) {
  const d0 = tier.canopy.d[0], d1 = tier.back.d, P = (t, d, drop = 0) => { const p = g.pointAt(tier.curve, t, d); return new THREE.Vector3(p.x, under(d) - drop, p.z); };
  const put = (o, x, y, z) => new THREE.Matrix4().makeBasis(x, new THREE.Vector3(0, y, 0), z).setPosition(o), level = (v) => v.setY(0).normalize();
  const posts = ts.filter((_, k) => k % 4 === 0), beams = posts.map((t) => { const o = P(t, d0), z = o.clone().sub(P(t, d1 + 0.35)).divideScalar(10.8), n = level(z.clone()); return put(o, new THREE.Vector3(n.z, 0, -n.x), 0.55, z); });
  const mid = (a, b) => a.clone().add(b).multiplyScalar(0.5), purlins = [], decks = [];
  [...posts.slice(1), ts.at(-1)].forEach((t, k) => { // 끝 보에서 지붕 끝까지는 도리만
    for (let d = d0 + 0.5; d < d1 + 0.4; d += 1.6) { const a = P(t, d, 0.08), b = P(posts[k], d, 0.08), o = mid(a, b), z = mid(P(t, d - 1, 0.08), P(posts[k], d - 1, 0.08)).sub(o), x = a.sub(b); purlins.push(put(o, x.multiplyScalar(Math.sign(x.x * z.z - x.z * z.x)), 1, z)); }
  });
  // 골판은 폭 1m 안팎: 앞뒤 가운데 넓은 쪽에 맞추고, 좁은 쪽에서는 한 장 걸러 1cm 낮춰 겹친다
  ts.slice(1).forEach((t, k) => [[ts[k], (ts[k] + t) / 2], [(ts[k] + t) / 2, t]].forEach((pair, i) => {
    const [f0, f1, b0, b1] = [d0, d1 + 0.9].flatMap((d) => pair.map((u) => P(u, d, 0.02 + 0.01 * i)));
    const o = mid(f0, f1), z = o.clone().sub(mid(b0, b1)).divideScalar(11), [f, b] = [f1.sub(f0), b1.sub(b0)], x = f.length() > b.length() ? f : b;
    decks.push(put(o, x.multiplyScalar(Math.sign(x.x * z.z - x.z * z.x)), 1, z)); // 뒤집힌 짜임이면 앞뒷면이 바뀐다
  }));
  const thin = [...fixed(kit.roof_purlin, mats, purlins), ...fixed(kit.roof_deck, mats, decks)];
  for (const m of thin) m.castShadow = false; // 그늘은 바로 위의 막힌 밑면이 드리운다
  return new THREE.Group().add(...fixed(kit.roof_girder, mats, beams), ...thin);
}

// 층 앞 난간(mats = { steel_dark }): 난간 벽 윗면 가운데에 곡선을 따라 이어 놓는다. 높이 0.11 — 실물의 0.50 은 1열에서 전광판을 가린다
export function kitFront(kit, g, tier, mats) {
  const d = tier.bands[0].d[0] - 0.15, y = tier.bands[0].y[0] + 0.75, len = 2, list = [];
  for (const [t0, t1] of tier.spans) {
    const P = Array.from({ length: 1201 }, (_, k) => g.pointAt(tier.curve, t0 + ((t1 - t0) * k) / 1200, d)), L = [0];
    for (let k = 1; k < P.length; k++) L.push(L[k - 1] + Math.hypot(P[k].x - P[k - 1].x, P[k].z - P[k - 1].z));
    const n = Math.max(1, Math.round(L.at(-1) / len)), cut = (i) => P[L.findIndex((v) => v >= (L.at(-1) * i) / n - 1e-9)];
    for (let i = 0; i < n; i++) {
      const a = cut(i), b = cut(i + 1);
      list.push(at((a.x + b.x) / 2, y, (a.z + b.z) / 2, Math.atan2(a.z - b.z, b.x - a.x)).multiply(new THREE.Matrix4().makeScale(Math.hypot(b.x - a.x, b.z - a.z) / len, 1, 1)));
    }
  }
  return new THREE.Group().add(...fixed(kit.rail_front_low, mats, list));
}

// 홈 뒤 그물의 기둥(mats = { steel_dark }): ts = 그물 면을 만든 자리(2m 마다). 양 끝에만 사다리 달린 큰 기둥 — 홈 뒤에 사이 기둥을 세우면 좌석 시야 한가운데를 가른다.
// 난간 벽 위에 세우고 모형의 콘크리트 받침은 뺀다(첫 줄 의자 자리와 겹친다). 그물 면은 기둥 앞 0.10, 곧 첫 줄 앞 끝에서 0.25 앞이다
export function kitNet(kit, g, tier, ts, mats) {
  const d = tier.bands[0].d[0] - 0.15, y = tier.bands[0].y[0] + 0.75, end = ts.length - 1, p = (t) => g.pointAt(tier.curve, t, d);
  const mast = (t, next) => { const q = p(t), o = p(next); return at(q.x, y, q.z, Math.atan2(-q.nx, -q.nz) + ((o.x - q.x) * q.nz - (o.z - q.z) * q.nx > 0 ? Math.PI : 0)); }; // 사다리(-X)는 그물 바깥쪽으로
  return new THREE.Group().add(...fixed({ steel_dark: kit.net_mast.steel_dark }, mats, [mast(ts[0], ts[1]), mast(ts[end], ts[end - 1])]));
}

// 불펜 울타리(mats = { steel_dark, rubber, concrete }): 4m 짜리를 그라운드 쪽에 여섯 장, 더그아웃 쪽 끝을 가로질러 한 장(벽까지 남는 1m 는 문), 사진기자석 앞을 비스듬히 두 장(PEN.gate — 더그아웃 앞 모서리까지). 그물 면은 장면의 것을 그대로 쓴다
export function kitBullpen(kit, mats) {
  const h = Math.SQRT1_2;
  return new THREE.Group().add(...fixed(kit.bullpen_fence, mats, [-1, 1].flatMap((k) => {
    const put = (a, o, yaw) => at(k * h * (a + o), 0, h * (o - a), yaw), [a0, a1] = PEN.a, list = [put(a0, PEN.off + 2, Math.atan2(-1, k))];
    for (let a = a0 + 2; a < a1; a += 4) list.push(put(a, PEN.off, Math.atan2(-k, -1)));
    const [ga, go] = PEN.gate, da = a0 - ga, dn = PEN.off - go, L = Math.hypot(da, dn), yaw = Math.atan2(k * (dn - da), -(da + dn));
    for (const f of [0.25, 0.75]) list.push(put(ga + da * f, go + dn * f, yaw).multiply(new THREE.Matrix4().makeScale(L / 8, 1, 1)));
    return list;
  })));
}

// 잠실 더그아웃(mats = { steel_dark, steel, lamp, rubber, wood }): 앞벽을 따라 2.5m 토막으로 지붕 앞 테 · 형광등, 앞 난간, 긴 의자. up = 지붕을 올린 높이
export function kitDugout(kit, g, up, mats) {
  const low = [], high = [];
  for (const { t } of g.dugouts) {
    const [a, b] = t.map((u) => g.pointAt('infield', u, 0)), L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.round(L / 2.5);
    for (let i = 0; i < n; i++) for (const [list, y] of [[low, 0], [high, up]]) {
      const f = (i + 0.5) / n;
      list.push(at(a.x + (b.x - a.x) * f, y, a.z + (b.z - a.z) * f, Math.atan2(-a.nx, -a.nz)).multiply(new THREE.Matrix4().makeScale(L / n / 2.5, 1, 1)));
    }
  }
  return new THREE.Group().add(...fixed(kit.dugout_edge, mats, high), ...fixed(kit.dugout_rail, mats, low), ...fixed(kit.dugout_bench, mats, low.map((m) => m.clone().multiply(at(0, 0, 0.12, 0))))); // 등받이가 뒷벽에 묻히지 않게
}
