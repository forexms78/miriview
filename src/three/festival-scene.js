// 페스티벌 장면 — 밤의 야외 행사장. 돌려주는 것의 모양은 stage.js 맨 위 주석이 정본이다.
// 좌표: 메인 무대 앞면 가운데가 원점, 무대는 +Z 를 본다. 형상은 model.geo = {ground, stages, areas}(src/model/festival.js 맨 위 주석).
//
// 보이는 것의 원칙(SPEC 5.1·5.6): 무대가 빛의 주인공이고 나머지는 어둠에 가라앉는다. 색은 페스티벌마다 두 가지(data.lights)와 천막의 따뜻한 전구뿐.
// 그리기 묶음(드로콜 수십 개 안):
//   바닥(바탕 그림 × 빛 그림 × 잔결) · 둘레 바닥 · 하늘
//   움직이지 않는 물체는 재질별 한 덩어리 — solid(조명 받는 면) · lit(스스로 빛나는 면) · truss(격자 뼈대) · screen(LED 화면, 셰이더로 움직인다)
//   사람은 전부 한 벌 — 카메라를 보는 납작한 판에 사람 윤곽 그림(머리·어깨·팔)을 입히고 무대 빛을 가장자리에 얹는다. 삼각형 둘이라 수만 명을 그린다
//   돗자리·나무·빛줄기는 인스턴스 한 벌씩 · 불빛 점 몇 벌(멀어도 한 점 크기는 남긴다)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createMirror, MIRROR_GLSL } from './mirror.js';
import { FONT, canvas2d, texture, random, disposeTree } from './util.js';
import { buildFx } from './festival-fx.js';

const D2R = Math.PI / 180;
const col = (h) => new THREE.Color(h);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
// 화면 모양(가운데가 원점, 폭 w · 높이 h): 양끝이 둥근 길쭉한 판, 위가 뾰족한 탑
const pill = (w, h) => { const s = new THREE.Shape(); s.absarc(w / 2 - h / 2, 0, h / 2, -Math.PI / 2, Math.PI / 2); s.absarc(h / 2 - w / 2, 0, h / 2, Math.PI / 2, Math.PI * 1.5); return new THREE.ShapeGeometry(s, 10); };
const spire = (w, h) => new THREE.ShapeGeometry(new THREE.Shape([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2 - w * 0.8], [0, h / 2], [-w / 2, h / 2 - w * 0.8]].map(([x, y]) => new THREE.Vector2(x, y))));
const ICE = new THREE.Color(0.32, 0.72, 1.0);
const WHITE = new THREE.Color(1, 0.96, 0.9);
const WARM = new THREE.Color(1, 0.6, 0.26);
const C = {
  deck: col('#0b0d13'), black: col('#040507'), roof: col('#161b28'), speaker: col('#07080b'), metal: col('#2b3140'),
  fence: col('#59616f'), counter: col('#1d1812'), vipDeck: col('#15131a'), table: col('#8f96a6'), toilet: col('#1c2634'), rail: col('#3c4454'),
};
const ROW = 384; // LED 글자 묶음 그림에서 한 줄의 높이(px) — 왼쪽 1536px 가운데 화면, 오른쪽 512px 옆 화면
const CELL = [256, 512], COLS = 8, ROWS = 2, PXM = CELL[1] / 2.3; // 사람 그림 한 칸 = 폭 1.15m × 높이 2.3m

// ---- 다각형 ----

function inPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function bbox(poly) {
  const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
}

function polyArea(poly) {
  let a = 0;
  poly.forEach(([x0, z0], i) => { const [x1, z1] = poly[(i + 1) % poly.length]; a += x0 * z1 - x1 * z0; });
  return Math.abs(a) / 2;
}

// 다각형 변까지 가장 가까운 거리
function edgeDist(x, z, poly) {
  let d = Infinity;
  poly.forEach(([ax, az], i) => {
    const [bx, bz] = poly[(i + 1) % poly.length];
    const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    d = Math.min(d, Math.hypot(x - ax - t * dx, z - az - t * dz));
  });
  return d;
}

// 위에서 본 다각형 [x,z][] → 바닥 면(y 높이)
function floor(outline, y) {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z)));
  return new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2).translate(0, y, 0);
}

// 선형 색 → 캔버스 색 글자
const css = (c, a = 1) => `rgba(${[c.r, c.g, c.b].map((v) => Math.round(255 * clamp(v, 0, 1) ** (1 / 2.2))).join(',')},${a})`;

// ---- 그림(캔버스) ----

// 가운데가 밝은 동그란 번짐
function dotTexture() {
  const [c, x] = canvas2d(64, 64);
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.08, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.24, 'rgba(255,255,255,0.2)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.045)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// 바닥 잔결: R 낟알(풀·자갈), G 큰 얼룩. 이어 붙여도 이음매가 없다
function detailTexture(rnd) {
  const [c, x] = canvas2d(256, 256);
  x.fillStyle = '#000080';
  x.fillRect(0, 0, 256, 256);
  x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 70; i++) {
    const px = rnd() * 256, py = rnd() * 256, r = 14 + rnd() * 40, v = Math.round(rnd() * 70);
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
      const g = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r);
      g.addColorStop(0, `rgba(0,${v},0,1)`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(px + ox - r, py + oy - r, r * 2, r * 2);
    }
  }
  const img = x.getImageData(0, 0, 256, 256), d = img.data;
  for (let i = 0; i < d.length; i += 4) { d[i] = 40 + rnd() * rnd() * 215; d[i + 3] = 255; }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// 격자 뼈대 한 칸: 위아래 굵은 줄 + 세로대 + 지그재그 대각선. 바탕은 비운다
function trussTexture() {
  const [c, x] = canvas2d(128, 64);
  x.strokeStyle = '#ffffff';
  x.lineWidth = 8;
  x.beginPath();
  x.moveTo(0, 5); x.lineTo(128, 5); x.moveTo(0, 59); x.lineTo(128, 59);
  x.stroke();
  x.lineWidth = 4.5;
  x.beginPath();
  x.moveTo(0, 59); x.lineTo(64, 5); x.lineTo(128, 59);
  x.moveTo(1, 0); x.lineTo(1, 64); x.moveTo(64, 0); x.lineTo(64, 64); x.moveTo(127, 0); x.lineTo(127, 64);
  x.stroke();
  return texture(c, true);
}

// 고층 건물 창: 어두운 벽에 불 켜진 창이 드문드문(층마다 조금씩 다르게)
function windowTexture(rnd) {
  const [c, x] = canvas2d(256, 512);
  x.fillStyle = '#04060b';
  x.fillRect(0, 0, 256, 512);
  for (let j = 0; j < 64; j++) {
    const floorLit = rnd() < 0.06 ? 0.9 : 0.12 + rnd() * 0.16;
    for (let i = 0; i < 32; i++) {
      if (i % 8 === 7 || rnd() > floorLit) continue;
      const r = rnd();
      x.fillStyle = r < 0.55 ? `rgba(196,216,255,${0.45 + rnd() * 0.5})` : r < 0.9 ? `rgba(255,214,160,${0.4 + rnd() * 0.5})` : 'rgba(120,150,210,0.3)';
      x.fillRect(i * 8 + 1.5, j * 8 + 2, 5, 4);
    }
  }
  return texture(c, true);
}

// 먼 산 윤곽(위는 비운다)
function ridgeTexture(rnd, height) {
  const [c, x] = canvas2d(2048, 256);
  const ph = [rnd() * 6, rnd() * 6, rnd() * 6];
  const g = x.createLinearGradient(0, 256 - height, 0, 256);
  g.addColorStop(0, '#040915');
  g.addColorStop(1, '#02040a');
  x.fillStyle = g;
  x.beginPath();
  x.moveTo(0, 256);
  for (let i = 0; i <= 2048; i += 4) {
    const a = (i / 2048) * Math.PI * 2;
    const h = 0.5 + 0.28 * Math.sin(a * 3 + ph[0]) + 0.14 * Math.sin(a * 7 + ph[1]) + 0.06 * Math.sin(a * 19 + ph[2]) + 0.02 * Math.sin(a * 53);
    x.lineTo(i, 256 - h * height);
  }
  x.lineTo(2048, 256);
  x.fill();
  return texture(c, true);
}

// 돗자리 무늬: 줄무늬, 구김, 가장자리 그림자(색은 돗자리마다 곱한다)
function matTexture(rnd) {
  const [c, x] = canvas2d(128, 128);
  x.fillStyle = '#b0b0b0';
  x.fillRect(0, 0, 128, 128);
  x.fillStyle = 'rgba(255,255,255,0.28)';
  for (let i = 8; i < 128; i += 24) { x.fillRect(i, 0, 6, 128); x.fillRect(0, i, 128, 3); }
  for (let i = 0; i < 14; i++) {
    x.strokeStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.12)';
    x.lineWidth = 1 + rnd() * 2;
    x.beginPath();
    x.moveTo(rnd() * 128, rnd() * 128);
    x.lineTo(rnd() * 128, rnd() * 128);
    x.stroke();
  }
  const g = x.createRadialGradient(64, 64, 38, 64, 64, 92);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.65)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return texture(c);
}

// 사람 윤곽 하나. P(가로 m, 높이 m) → 그림 좌표. 뒤에서 본 모습(좌우 대칭이라 앞에서 봐도 같다)
// f = {pose 'stand'|'sit'|'chair'|'empty', sh 어깨 반폭, arms [왼,오], hair}
function drawFigure(x, px, P, f) {
  const line = (w, ...pts) => {
    x.lineWidth = w * PXM;
    x.beginPath();
    pts.forEach(([a, b], i) => (i ? x.lineTo(...P(a, b)) : x.moveTo(...P(a, b))));
    x.stroke();
  };
  const blob = (mx, my, rx, ry) => { x.beginPath(); x.ellipse(...P(mx, my), rx * PXM, ry * PXM, 0, 0, 7); x.fill(); };
  const body = (...pts) => {
    x.lineWidth = 0.05 * PXM;
    x.beginPath();
    pts.forEach(([a, b], i) => (i ? x.lineTo(...P(a, b)) : x.moveTo(...P(a, b))));
    x.closePath();
    x.fill();
    x.stroke();
  };
  const sh = f.sh ?? 0.2;
  let top = 1.42; // 어깨 높이
  if (f.pose === 'chair' || f.pose === 'empty') {
    // 접이식 의자: 등판과 다리
    top = 1.0;
    line(0.035, [-0.2, 0.46], [-0.21, 0.02]);
    line(0.035, [0.2, 0.46], [0.21, 0.02]);
    line(0.04, [-0.21, 0.46], [0.21, 0.46]);
    body([-0.2, 0.9], [0.2, 0.9], [0.2, 0.6], [-0.2, 0.6]);
    if (f.pose === 'empty') return;
    body([-sh + 0.03, top], [sh - 0.03, top], [sh * 0.88, 0.78], [-sh * 0.88, 0.78]);
  } else if (f.pose === 'sit') {
    // 바닥에 앉음: 넓게 퍼진 다리 위에 몸통
    top = 0.6;
    blob(0, 0.1, 0.34, 0.1);
    body([-sh + 0.03, top], [sh - 0.03, top], [sh * 0.9, 0.3], [0.2, 0.08], [-0.2, 0.08], [-sh * 0.9, 0.3]);
  } else {
    line(0.13, [-0.078, 0.92], [-0.082, 0.5], [-0.075, 0.07]);
    line(0.13, [0.078, 0.92], [0.082, 0.5], [0.075, 0.07]);
    blob(-0.085, 0.035, 0.065, 0.035);
    blob(0.085, 0.035, 0.065, 0.035);
    body([-0.07, top + 0.045], [0.07, top + 0.045], [sh - 0.025, top - 0.035], [sh * 0.86, 1.1], [sh * 0.8 + 0.01, 0.88], [-sh * 0.8 - 0.01, 0.88], [-sh * 0.86, 1.1], [-sh + 0.025, top - 0.035]);
  }
  const hx = f.hx ?? 0; // 머리가 비낀 정도
  line(0.085, [0, top], [hx, top + 0.12]);
  blob(hx, top + 0.2, 0.084, 0.104);
  if (f.hair === 'long') { line(0.19, [hx, top + 0.2], [hx * 0.5, top + 0.0]); blob(hx, top + 0.2, 0.1, 0.116); }
  if (f.hair === 'bob') blob(hx, top + 0.17, 0.108, 0.112);
  if (f.hair === 'pony') line(0.055, [hx, top + 0.24], [hx + 0.03, top + 0.0]);
  if (f.hair === 'hood') { blob(hx, top + 0.19, 0.112, 0.125); line(0.24, [hx, top + 0.1], [0, top + 0.03]); }
  (f.arms ?? ['down', 'down']).forEach((arm, k) => {
    const g = k ? 1 : -1, a = [g * sh, top - 0.03];
    if (arm === 'none') return;
    if (arm === 'down') {
      if (f.pose === 'sit') line(0.08, a, [g * (sh + 0.08), top - 0.3], [g * (sh + 0.13), 0.06]);
      else line(0.08, [g * (sh - 0.005), top - 0.06], [g * (sh + 0.03), top - 0.32], [g * (sh + 0.015), top - 0.62]);
    } else if (arm === 'bent') {
      line(0.08, a, [g * (sh + 0.06), top - 0.3], [g * (sh - 0.03), top - 0.17]);
    } else {
      // 든 팔: up 곧게, wide 벌려서, clap 머리 위로 모아, phone 휴대폰을 들고
      const [e, h] = {
        up: [[sh + 0.1, 0.2], [sh + 0.06, 0.48]],
        wide: [[sh + 0.17, 0.16], [sh + 0.27, 0.4]],
        clap: [[sh + 0.08, 0.26], [0.04, 0.52]],
        phone: [[sh + 0.09, 0.12], [sh + 0.02, 0.36]],
      }[arm];
      line(0.074, a, [g * e[0], top + e[1]]);
      line(0.054, [g * e[0], top + e[1]], [g * h[0], top + h[1]]);
      blob(g * h[0], top + h[1] + 0.035, 0.03, 0.05);
      if (arm === 'phone') {
        const [qx, qy] = P(g * h[0] - 0.04, top + h[1] + 0.21);
        x.fillRect(qx, qy, 0.08 * PXM, 0.15 * PXM);
        px.fillRect(qx + 2, qy + 2, 0.08 * PXM - 4, 0.15 * PXM - 4);
      }
    }
  });
}

const FIGURES = [
  { pose: 'stand', sh: 0.2, hx: 0.012 },
  { pose: 'stand', sh: 0.17, hair: 'long', hx: -0.02 },
  { pose: 'stand', sh: 0.18, hair: 'bob', arms: ['down', 'bent'], hx: 0.025 },
  { pose: 'stand', sh: 0.2, arms: ['up', 'down'], hx: -0.015 },
  { pose: 'stand', sh: 0.17, hair: 'long', arms: ['wide', 'wide'] },
  { pose: 'stand', sh: 0.19, arms: ['phone', 'down'], hx: 0.02 },
  { pose: 'stand', sh: 0.21, hair: 'hood', hx: -0.01 },
  { pose: 'stand', sh: 0.175, hair: 'pony', arms: ['down', 'up'], hx: 0.018 },
  { pose: 'sit', sh: 0.2 },
  { pose: 'sit', sh: 0.18, hair: 'long' },
  { pose: 'sit', sh: 0.185, hair: 'pony', arms: ['none', 'none'] },
  { pose: 'chair', sh: 0.2 },
  { pose: 'sit', sh: 0.19, hair: 'bob', arms: ['down', 'none'] },
  { pose: 'chair', sh: 0.18, hair: 'long' },
  { pose: 'empty' },
  { pose: 'stand', sh: 0.2, hair: 'bob', arms: ['clap', 'clap'] },
];
const STAND_CALM = [0, 1, 2, 6, 0, 1], STAND_UP = [3, 4, 5, 7, 15, 5], SIT = [8, 9, 10, 12], CHAIR = [11, 13];

// 사람 묶음 그림: A 윤곽 · R 가장자리 빛(위·옆에서 받는 역광 — 머리·어깨·든 팔의 테두리) · G 몸의 밝기(위가 밝다) · B 휴대폰 화면
function crowdAtlas() {
  const W = CELL[0] * COLS, H = CELL[1] * ROWS;
  const [c, x] = canvas2d(W, H), [, px] = canvas2d(W, H);
  x.fillStyle = x.strokeStyle = px.fillStyle = '#fff';
  x.lineCap = x.lineJoin = 'round';
  FIGURES.forEach((f, i) => {
    const cx = ((i % COLS) + 0.5) * CELL[0], base = (Math.floor(i / COLS) + 1) * CELL[1] - 8;
    drawFigure(x, px, (mx, my) => [cx + mx * PXM, base - my * PXM], f);
  });
  const img = x.getImageData(0, 0, W, H), d = img.data, ph = px.getImageData(0, 0, W, H).data;
  // 역광은 위에서 온다: 바로 위가 비어 있는 곳(머리·어깨·든 팔의 윗가장자리)만 빛난다. 옆 가장자리는 위가 몸이라 빛나지 않는다
  const R = 9, a = new Float32Array(W * H);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255;
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) {
    const k = y * W + i;
    if (!a[k]) continue; // 비친 자리(알파 0)는 색을 적어도 캔버스가 버린다
    let up = 0;
    for (let q = 1; q <= R; q++) up += y >= q ? a[k - q * W] / R : 0;
    const my = (CELL[1] - 8 - (y % CELL[1])) / PXM;
    // 역광은 위에서 온다: 머리·어깨·든 팔에 또렷하고 허리 아래로는 사라진다
    const f = FIGURES[Math.floor(y / CELL[1]) * COLS + Math.floor(i / CELL[0])], h = f.pose === 'sit' ? 0.9 : f.pose === 'stand' ? 1.7 : 1.25;
    const rim = a[k] * (1 - up) ** 1.5 * clamp((my - h * 0.45) / (h * 0.35), 0, 1);
    d[k * 4] = 255 * rim;
    d[k * 4 + 1] = 255 * clamp(0.18 + 0.5 * my, 0, 1);
    d[k * 4 + 2] = ph[k * 4 + 3];
  }
  x.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 8;
  return tex;
}

// LED 글자 묶음: 줄마다 무대 하나(마지막 줄은 입구 간판). R 흰 글자, G 강조색 글자·선
// aspects[i] = [가운데 화면 가로/세로, 옆 화면 가로/세로] — 칸에 맞춰 늘어나도 글자 비율이 맞게 미리 눌러 그린다
function drawScreenText(ctx, stages, aspects, signage) {
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 2048, ROW * (stages.length + 1));
  ctx.globalCompositeOperation = 'lighter';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fit = (text, weight, size, width) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    const w = ctx.measureText(text).width;
    if (w > width) ctx.font = `${weight} ${Math.floor((size * width) / w)}px ${FONT}`;
  };
  const cell = (x0, w, y0, aspect, draw) => {
    const H = ROW, W = H * aspect; // 실제 비율의 그림 크기
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, w, ROW);
    ctx.clip();
    ctx.translate(x0, y0);
    ctx.scale(w / W, 1);
    draw(W, H);
    ctx.restore();
  };
  const title = signage.title || '';
  stages.forEach((st, i) => {
    const y0 = i * ROW;
    cell(0, 1536, y0, aspects[i][0], (W, H) => {
      ctx.fillStyle = '#f00';
      fit(title, 900, H * 0.3, W * 0.84);
      ctx.fillText(title, W / 2, H * 0.43);
      ctx.fillStyle = '#0f0';
      ctx.fillRect(W * 0.5 - H * 0.16, H * 0.64, H * 0.32, H * 0.012);
      fit(st.name, 700, H * 0.115, W * 0.7);
      ctx.fillText(st.name, W / 2, H * 0.755);
      if (st.role === 'main' && signage.lines?.length) {
        ctx.fillStyle = '#900';
        fit(signage.lines.join('  ·  '), 500, H * 0.062, W * 0.8);
        ctx.fillText(signage.lines.join('  ·  '), W / 2, H * 0.9);
      }
    });
    cell(1536, 512, y0, aspects[i][1], (W, H) => {
      const words = st.name.split(' ');
      ctx.fillStyle = '#f00';
      words.forEach((wd, k) => {
        fit(wd, 900, H * 0.2, W * 0.8);
        ctx.fillText(wd, W / 2, H * (0.42 - (words.length - 1) * 0.1 + k * 0.2));
      });
      ctx.fillStyle = '#0f0';
      ctx.fillRect(W * 0.1, H * 0.12, W * 0.8, H * 0.008);
      ctx.fillRect(W * 0.1, H * 0.88, W * 0.8, H * 0.008);
      fit(title, 600, H * 0.06, W * 0.78);
      ctx.fillText(title, W / 2, H * 0.78);
    });
  });
  cell(0, 1536, stages.length * ROW, aspects[stages.length][0], (W, H) => {
    ctx.fillStyle = '#f00';
    fit(title, 800, H * 0.5, W * 0.9);
    ctx.fillText(title, W / 2, H * 0.52);
  });
}

// ---- 재질 ----

// 셰이더 재질 공통: 안개 + 톤매핑·색공간(후처리 없이 바로 그릴 때만 작동한다)
function shaderMat({ uniforms = {}, vertex, fragment, ...rest }) {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms },
    vertexShader: `#include <common>\n#include <fog_pars_vertex>\n${vertex}`,
    fragmentShader: `#include <common>\n#include <fog_pars_fragment>\n${fragment}`,
    fog: true,
    ...rest,
  });
}
// 전체 보기 정도(0 눈높이 … 1 전체 보기): 카메라가 3m 에서 12m 로 뜨는 동안 바닥·관객·도시 불빛이 전체 보기 톤으로 넘어간다. 눈높이 시야는 건드리지 않는다
// 눈높이 모습 ↔ 전체 보기 모습은 카메라 높이로 가른다. 눈높이(단 포함 2.65m) 바로 위에서 바뀌어야 한다 —
// 눈높이 모습(구운 빛)은 위에서 내려다보면 관객과 바닥이 하얗게 타서, 화면 사이를 날아갈 때 그 높이를 오래 지나면 화면이 튄다
const OV_LO = 3, OV_HI = 12;
const OVER = `smoothstep(${OV_LO}.0, ${OV_HI}.0, abs(cameraPosition.y))`; // 땅에 비친 눈(mirror.js)은 같은 높이만큼 땅 밑에 있다
const overAt = (y) => { const t = clamp((y - OV_LO) / (OV_HI - OV_LO), 0, 1); return t * t * (3 - 2 * t); };
// 전체 보기 모습은 수백 m 밖에서 빛나는 덩어리로 읽히게 맞춘 밝기라, 가까이(화면 사이를 날며 관객 바로 위를 지날 때) 화면을 채우면 하얗게 튄다 —
// 낮게 뜬 동안은 눈이 밝기에 맞추듯 한 단 낮춘다. 쉬는 전체 보기는 가장 당겨도 nearHi 위라 그대로다(가장 작은 행사장을 끝까지 당기고 끝까지 눕힌 53m 에서만 14% 낮다).
// nearHi 는 화면 모양에 따라 overview() 가 정한다 — 세로 화면은 전체 보기가 훨씬 멀고(가장 당겨도 130m 위) 좁은 화면을 구역이 가득 채워 더 높이까지 낮춰야 한다
const NEAR_K = 0.3, nearHi = { value: 64 };
const NEAR = `mix(${NEAR_K}, 1.0, pow(smoothstep(${OV_HI}.0, nearHi, abs(cameraPosition.y)), 2.0))`;
const nearAt = (y) => { const t = clamp((y - OV_HI) / (nearHi.value - OV_HI), 0, 1); return NEAR_K + (1 - NEAR_K) * (t * t * (3 - 2 * t)) ** 2; };
// 두 얼굴 재질: 눈높이에서는 칠한 색 그대로(빛을 받지 않는다 — 구운 그림), 전체 보기에서는 albedo(GLSL 식)를 면의 색으로 실제 조명·그림자를 받는다.
// glow 는 전체 보기에서도 스스로 빛나는 몫(창 불빛 등)
function dual(m, albedo, glow = 'vec3(0.0)') {
  m.customProgramCacheKey = () => albedo + glow;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.nearHi = nearHi;
    sh.fragmentShader = 'uniform float nearHi;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `vec3 eyeC = diffuseColor.rgb * vColor.rgb;\ndiffuseColor.rgb = ${albedo};`)
      .replace('#include <opaque_fragment>', `outgoingLight = mix(eyeC, (outgoingLight + ${glow}) * ${NEAR}, ${OVER});\n#include <opaque_fragment>`);
  };
  return m;
}
const END = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>`;

// ---- 지오메트리 ----

// 꼭짓점 색을 칠하고 인덱스를 풀어 둔다(재질별로 한 덩어리로 합치려면 속성이 같아야 한다). c 는 색 또는 (x,y,z) → 색
function paint(geo, c) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  const p = g.attributes.position, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = typeof c === 'function' ? c(p.getX(i), p.getY(i), p.getZ(i)) : c;
    a[i * 3] = k.r; a[i * 3 + 1] = k.g; a[i * 3 + 2] = k.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

// 격자 뼈대 상자: 면마다 uv 를 길이에 맞춰 늘려 격자 칸이 되풀이되게(칸 길이 = 굵기의 두 배, 긴 쪽으로 흐른다)
function trussBox(w, h, d) {
  const g = box(w, h, d), uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [a, b] = dims[f], t = Math.min(a, b);
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k, u = uv.getX(i), v = uv.getY(i);
      if (a >= b) uv.setXY(i, (u * a) / (t * 2), v); else uv.setXY(i, (v * b) / (t * 2), u);
    }
  }
  return g;
}

// 바닥 위 선분 위에 놓인 가는 상자(LED 띠)
function strip(ax, az, bx, bz, y, t) {
  const L = Math.hypot(bx - ax, bz - az);
  return box(L, t, t).rotateY(Math.atan2(-(bz - az), bx - ax)).translate((ax + bx) / 2, y, (az + bz) / 2);
}

// ---- 장면 ----

export async function buildScene(model, { quality, signage, step, reducedMotion = false }) {
  const g = model.geo;
  const low = quality === 'low';
  const group = new THREE.Group();
  const bail = () => { disposeTree(group); return null; };
  let rnd = random(model.id.split('').reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 11));
  const pick1 = (list) => list[Math.floor(rnd() * list.length)];
  const outline = g.ground.outline;
  const [gx0, gz0, gx1, gz1] = bbox(outline);
  const center = [(gx0 + gx1) / 2, 0, (gz0 + gz1) / 2];
  const radius = Math.max(gx1 - gx0, gz1 - gz0) / 2;
  const surround = g.ground.surround ?? 'city';
  // 행사장 가장자리: 자료의 다각형은 변이 곧아 판처럼 보인다 — 변을 잘게 나눠 바깥으로 들쭉날쭉 밀어 굽은 선으로 쓴다(바닥이 어둠으로 스며드는 선, 테두리 등, 강가)
  const edge = [];
  {
    const ccw = outline.reduce((a, [x, z], i) => { const [x2, z2] = outline[(i + 1) % outline.length]; return a + x * z2 - x2 * z; }, 0) > 0 ? 1 : -1;
    let s = 0;
    outline.forEach(([ax, az], i) => {
      const [bx, bz] = outline[(i + 1) % outline.length], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 8));
      for (let k = 0; k < n; k++, s += len / n) {
        const o = ccw * (8 + 5 * Math.sin(s * 0.021 + 1.3) + 3 * Math.sin(s * 0.057 + 4));
        edge.push([ax + ((bx - ax) * k) / n + ((bz - az) / len) * o, az + ((bz - az) * k) / n - ((bx - ax) / len) * o]);
      }
    });
  }
  const grass = g.ground.surface !== 'paved';
  const [L1, L2] = (model.data.lights ?? ['#4a9dff', '#ff4f8a']).map(col);
  const dj = model.data.act === 'dj';
  const rock = model.data.genre === '록'; // 록 무대 화면은 제목 카드 대신 공연 중계 영상(무늬 5 가운데 · 6 옆)
  const dotTex = dotTexture();
  const time = { value: 0 };
  const vh = { value: 900 }; // 그리는 화면 높이(px) — 불빛 점 크기 계산용. 바닥이 그려질 때 갱신한다

  // 무대 틀: 앞면 가운데 기준 지역 좌표(u 옆, v 관객 쪽) → 세계 좌표. 무대마다 조명 색 둘(메인은 lights 그대로, 다음 무대는 뒤집어서 …)
  const HUES = [[L1, L2], [L2, L1], [L1.clone().lerp(WHITE, 0.45), L2], [L1.clone().lerp(L2, 0.5), L1]];
  const stages = g.stages.map((st, i) => {
    const r = st.facingDeg * D2R, f = [Math.sin(r), Math.cos(r)], s = [Math.cos(r), -Math.sin(r)];
    const deckH = Math.min(2.2, 1.1 + st.width * 0.018);
    const [hue, hue2] = HUES[i % HUES.length];
    // EDM 무대의 장치(자료의 fx — 없으면 주 무대는 전부, 다른 무대는 레이저만). delay 는 딜레이 타워 자리 [옆으로, 무대에서]
    const fx = dj ? st.fx ?? (st.role === 'main' ? 'laser fire co2 strobe firework tower' : 'laser') : '';
    return {
      ...st, i, f, s, deckH, hue, hue2, fx, cat: dj && st.role === 'main' && (st.form ?? 'wings') === 'wings' ? Math.min(16, st.width * 0.22) : 0, delay: fx.includes('tower') ? [st.width * 0.3, Math.min(45, st.width * 0.75) + st.width * 0.45] : null, T: st.width > 30 ? 1.0 : 0.6, power: st.role === 'main' ? 1 : 0.7,
      M: new THREE.Matrix4().makeRotationY(r).setPosition(st.pos[0], 0, st.pos[1]),
      at: (u, v) => [st.pos[0] + s[0] * u + f[0] * v, st.pos[1] + s[1] * u + f[1] * v],
      // 시야가 바라보는 점: 가운데 화면
      look: [st.pos[0] - f[0] * st.depth * 0.8, deckH + (st.height - deckH) * 0.5, st.pos[1] - f[1] * st.depth * 0.8],
      foh: st.width >= 40 ? Math.min(45, st.width * 0.75) : 0, // 큰 무대만 음향·조명 탑
    };
  });
  const stageById = Object.fromEntries(stages.map((s) => [s.id, s]));
  const areas = model.sections.map((s) => ({ s, a: g.areas[s.id], poly: s.outline, st: stageById[g.areas[s.id]?.stage] }));
  // 음향·조명 탑 자리: 그 무대의 조종대(FOH) 구역이 있으면 그 가운데 거리, 없으면 정한 거리에서 데크(VIP 등)와 겹치지 않게 앞뒤로 민다
  // ponytail: 옆으로는 늘 무대 가운데(u=0) — 지금 자료의 FOH 는 모두 가운데다. 옆으로 비낀 FOH 가 생기면 fohU 를 더한다
  const decks = areas.filter(({ a }) => a?.deck > 0).map(({ poly }) => poly);
  for (const st of stages) {
    const fa = areas.find(({ s, st: o }) => o === st && s.id === 'FOH');
    if (fa) st.foh = (fa.s.center[0] - st.pos[0]) * st.f[0] + (fa.s.center[2] - st.pos[1]) * st.f[1];
    else if (st.foh) {
      const hit = (v) => decks.some((p) => [-3.8, 0, 3.8].some((u) => [-3.4, 0, 3.4].some((w) => inPoly(...st.at(u, v + w), p))));
      const v0 = st.foh;
      for (let d = 1; d < 60 && hit(st.foh); d++) st.foh = v0 - d > 8 && !hit(v0 - d) ? v0 - d : v0 + d;
    }
  }

  // 무대 불빛이 닿는 정도 → [r,g,b]. 바닥 빛 그림과 사람 색을 같은 식으로 굽는다(무대 앞이 밝고 뒤·옆·멀리는 어둡다, 두 색이 줄무늬로 섞인다)
  const sl = [0, 0, 0];
  const stageLight = (x, z) => {
    sl[0] = sl[1] = sl[2] = 0;
    for (const st of stages) {
      const dx = x - st.pos[0], dz = z - st.pos[1], v = dx * st.f[0] + dz * st.f[1];
      if (v <= 0) continue;
      const u = dx * st.s[0] + dz * st.s[1], d = Math.hypot(u, v);
      const k = 1.35 * st.power * (v / d) ** 1.5 * Math.exp(-d / (st.width * 2.4)) * (0.9 + 0.14 * Math.sin(u * 0.083 + v * 0.051 + st.i) * Math.sin(v * 0.067 - u * 0.02));
      const m = (0.5 + 0.5 * Math.sin((u / st.width) * 7 + st.i * 2)) ** 2 * 0.6;
      // 짙은 색 조명은 어둡게만 보인다 — 흰빛을 조금 섞어 밝기를 준다
      const r = st.hue.r * (1 - m) + st.hue2.r * m, gg = st.hue.g * (1 - m) + st.hue2.g * m, b = st.hue.b * (1 - m) + st.hue2.b * m;
      const w = (0.3 * r + 0.5 * gg + 0.2 * b) * 0.6;
      sl[0] += (r * 0.75 + w) * k;
      sl[1] += (gg * 0.75 + w) * k;
      sl[2] += (b * 0.75 + w) * k;
    }
    return sl;
  };
  // 사람을 둘 수 없는 곳: 무대 몸체와 그 앞 울타리 안쪽, 음향·조명 탑 둘레
  const blocked = (x, z) => stages.some((st) => {
    const dx = x - st.pos[0], dz = z - st.pos[1];
    const v = dx * st.f[0] + dz * st.f[1], u = dx * st.s[0] + dz * st.s[1];
    if (Math.abs(u) < st.width / 2 + 7 && v > -st.depth - 2 && v < 3.8) return true;
    if (st.cat && Math.abs(u) < 2.4 && v < st.cat + 0.8) return true; // 관객 사이로 뻗은 캣워크
    if (st.delay && Math.abs(Math.abs(u) - st.delay[0]) < 2.4 && Math.abs(v - st.delay[1]) < 2.4) return true;
    return st.foh && Math.abs(u) < 3.8 && Math.abs(v - st.foh) < 3.4;
  });

  // ---- 빛 ----
  // 늘 켜진 것: 어두운 하늘빛(그늘이 새까맣지 않게) + 무대마다 안에서 번지는 색.
  // 전체 보기에서만 켜지는 것(카메라 높이를 따라 세기를 옮긴다 — 눈높이 시야는 구운 빛 그대로다): 달빛(방향광 + 그림자)과 무대가 관객 쪽으로 쏟는 스포트.
  // 바닥·나무·천막·돗자리·구조물이 이 빛을 받고, 관객(납작한 판)은 같은 식(spotAt)으로 미리 매긴 밝기를 쓴다 — 바닥과 관객이 같은 원뿔을 따른다
  group.add(new THREE.HemisphereLight(0x4f6cc0, 0x04050a, 0.55));
  const inner = stages.map((st) => {
    const l = new THREE.PointLight(st.hue.clone().lerp(WHITE, 0.35), st.width * st.width * 0.1, st.width * 3, 1.6);
    const [lx, lz] = st.at(0, 3);
    l.position.set(lx, st.height * 0.8, lz);
    group.add(l);
    return l;
  });
  const main = stages.find((st) => st.role === 'main') ?? stages[0];
  // 달: 무대 뒤 옆 하늘, 고도 36° — 전체 보기에서 비스듬한 역광이라 나무·천막 윗가장자리에 빛이 걸리고 그림자가 보는 쪽으로 길게 떨어진다(강물의 달빛 띠도 보는 쪽에 선다)
  const ma = Math.atan2(main.f[0], main.f[1]) + 2.8, me = 36 * D2R, MOON = 2.0;
  const moonDir = new THREE.Vector3(Math.sin(ma) * Math.cos(me), Math.sin(me), Math.cos(ma) * Math.cos(me));
  const moon = new THREE.DirectionalLight(new THREE.Color(0.6, 0.75, 1), MOON);
  moon.position.set(center[0], 0, center[2]).addScaledVector(moonDir, radius * 3);
  moon.target.position.set(center[0], 0, center[2]);
  if (!low) {
    // 그림자 지도 2048²(넘기지 않는다): 행사장과 둘레 나무 띠 안쪽까지. 한 칸이 0.3~0.4m 라 번짐을 조금 준다
    const R = radius + 70;
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    Object.assign(moon.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: radius * 3 + R * 2 });
    moon.shadow.bias = -0.0004;
    moon.shadow.normalBias = 0.35;
    moon.shadow.radius = 2;
  }
  group.add(moon, moon.target);
  const spots = stages.flatMap((st) => (st.role === 'main' ? [[-0.22, st.hue], [0.22, st.hue2]] : [[0, st.hue]]).map(([u, c]) => {
    // 앞 보 위에서 관객 쪽 바닥으로. 메인 무대는 두 색을 좌우로 하나씩. 세기는 원뿔 가운데 바닥이 받는 빛이 무대 크기와 무관하게 같도록 거리로 맞춘다
    const W = st.width, [px, pz] = st.at(u * W, 2), [tx, tz] = st.at(u * W * 2.2, W * 0.95), hy = st.height * 1.1;
    const l = new THREE.SpotLight(c.clone().lerp(WHITE, 0.12), 0, W * 5.5, 0.85, 0.9, 1);
    l.position.set(px, hy, pz);
    l.target.position.set(tx, 0, tz);
    const d0 = l.position.distanceTo(l.target.position);
    l.intensity = l.userData.full = (5 * st.power * d0) / (hy / d0);
    if (!low && st === main && u < 0) {
      // 메인 무대의 한 대만 그림자를 드리운다(2048²) — 음향 탑·천막·나무의 그림자가 관객 쪽 바닥에 떨어져 무대 빛의 방향이 읽힌다
      l.castShadow = true;
      l.shadow.mapSize.set(2048, 2048);
      l.shadow.camera.near = 4;
      l.shadow.bias = -0.0006;
      l.shadow.normalBias = 0.25;
      l.shadow.radius = 2;
    }
    group.add(l, l.target);
    return l;
  }));
  // 관객 판은 그림자 지도를 받지 못한다 — 그 스포트와 관객 사이를 메인 무대의 음향 탑(상자로 본다)이 가리는지 직접 잰다
  const toMain = (x, z) => [(x - main.pos[0]) * main.s[0] + (z - main.pos[1]) * main.s[1], (x - main.pos[0]) * main.f[0] + (z - main.pos[1]) * main.f[1]];
  const behindTower = (l, x, y, z) => {
    const [u0, v0] = toMain(x, z), [u1, v1] = toMain(l.position.x, l.position.z);
    let t0 = 0, t1 = 1;
    for (const [a, b, lo, hi] of [[u0, u1, -2.9, 2.9], [v0, v1, main.foh - 2.4, main.foh + 2.4], [y, l.position.y, 0, 4.6]]) {
      if (Math.abs(b - a) < 1e-6) { if (a < lo || a > hi) return false; continue; }
      const ta = (lo - a) / (b - a), tb = (hi - a) / (b - a);
      t0 = Math.max(t0, Math.min(ta, tb));
      t1 = Math.min(t1, Math.max(ta, tb));
    }
    return t0 < t1;
  };
  // 스포트가 위를 보는 면에 주는 빛(three 의 스포트 식 그대로: 거리 감쇠 × 원뿔 가장자리 × 기운 정도) → [r,g,b]
  const se = [0, 0, 0], sd = new THREE.Vector3(), sa = new THREE.Vector3();
  const spotAt = (x, y, z) => {
    se[0] = se[1] = se[2] = 0;
    for (const l of spots) {
      if (l.castShadow && main.foh && behindTower(l, x, y, z)) continue;
      sd.set(l.position.x - x, l.position.y - y, l.position.z - z);
      const d = sd.length(), cosA = -sd.dot(sa.subVectors(l.target.position, l.position).normalize()) / d;
      const c0 = Math.cos(l.angle), c1 = Math.cos(l.angle * (1 - l.penumbra)), t = clamp((cosA - c0) / (c1 - c0), 0, 1);
      const k = (l.userData.full * t * t * (3 - 2 * t) * clamp(1 - (d / l.distance) ** 4, 0, 1) ** 2 * Math.max(0, sd.y / d)) / Math.max(d ** l.decay, 0.01);
      se[0] += l.color.r * k; se[1] += l.color.g * k; se[2] += l.color.b * k;
    }
    return se;
  };

  // ---- 모으는 통 ----
  const parts = { solid: [], lit: [], cloth: [], truss: [], screen: [] }; // cloth: 천막 지붕 — 눈높이는 칠한 색, 전체 보기는 달빛을 받는 흰 천
  const shades = []; // low 에서 바닥에 그려 넣을 어둠 [x, z, 반지름]
  const add = (bucket, geo, c, M) => { const p = paint(geo, c); if (M) p.applyMatrix4(M); parts[bucket].push(p); };
  const pts = { fix: [[], []], warm: [[], []], haze: [[], []], wash: [[], []], phone: [[], []], band: [[], []], city: [[], []], festoon: [[], []], flare: [[], []] }; // [자리, 색]
  const glow = (name, x, y, z, c, k = 1) => { pts[name][0].push(x, y, z); pts[name][1].push(c.r * k, c.g * k, c.b * k); };
  const pools = []; // 바닥 빛 웅덩이 [x, z, 반지름, 색, 세기]
  const masts = []; // 관객이 받는 등 빛 [x, z, 반지름] — 아래 lamps 와 같은 등
  // 전체 보기 바닥의 빛 웅덩이를 내는 등: [머리 x, z, 높이, 색(선형), 세기, 비추는 쪽 x, z, 늘임].
  // 웅덩이는 그 높이에서 바닥으로 떨어진 빛(거리 제곱·기운 정도)이라 높은 등은 넓고 옅게, 낮은 등은 좁고 진하게 떨어진다. 기운 등(조명 탑)은 비추는 쪽으로 길게 늘어난다
  const lamps = [];
  const hash = (x, z) => Math.abs((Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1); // 자리마다 정해진 값(본 흐름의 난수를 건드리지 않는다)
  const festoons = []; // 전구 줄이 걸린 자리 [ax, az, bx, bz]
  const beams = []; // {o:[x,y,z], st, kind, ph, u, c}
  // 순간 효과(EDM): 늘 만들어 두고 박자표(update)가 켜고 끈다 — 조작 중에 새로 만들지 않는다
  const fxq = { position: [], off: [], uv: [], inf: [] }; // 판: 밑 가운데, 거기서 벗어난 만큼, uv, [종류(0 불기둥·1 CO2·2 번쩍임 등·3 물대포), 어긋남, 물줄기가 닿는 곳 x, z]
  const fxQuad = (b, ax, w, h, kind, ph) => {
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      fxq.position.push(b.x, b.y, b.z); fxq.off.push(ax[0] * (u - 0.5) * w, v * h, ax[1] * (u - 0.5) * w); fxq.uv.push(u, v); fxq.inf.push(kind, ph, 0, 0);
    }
  };
  const sparks = { position: [], dir: [], color: [], ph: [] }; // 불꽃놀이 불티: 터지는 자리, 날아가는 쪽 × 거리, 색, 터지는 박
  const fxP = new THREE.Vector4(0, 1e6, 0, 1), fxC = new THREE.Color(0, 0, 0); // 순간 효과가 내는 빛: 자리(w 는 닿는 거리)와 색 — 관객·바닥이 같은 값을 받는다
  let fxLight = null;
  const crowd = []; // 사람마다 [x,y,z, 크기, 그림 칸, 박자, 들썩임, 빛 r,g,b, 무대 쪽 x,z, 옷 밝기]
  const mats = [];  // 돗자리 [x, z, w, d, yaw, r, g, b]
  const V = new THREE.Vector3();

  // 사람 하나. kind 'stand'|'sit'|'chair'|'empty'. st 는 바라보는 무대, extra 는 그 자리의 다른 빛(천막 전구 등)
  const person = (x, y, z, kind, st, extra, cellFixed) => {
    const l = stageLight(x, z);
    const lv = rock ? 0.65 + 0.7 * hash(x * 0.93, z * 1.07) : 1; // 록: 사람마다 무대 빛 세기를 흔든다(자리에서 나온 값, 난수 흐름은 그대로) — 관객이 한 덩어리로 칠해지지 않게. 무대를 보는 관객만, 무대에서 멀수록(e 가 작을수록) 빨강을 더하고 초록을 빼 보라 쪽으로 식는다
    let e = 0, fx = rnd() - 0.5, fz = rnd() - 0.5;
    if (st) {
      fx = st.look[0] - x; fz = st.look[2] - z;
      e = Math.exp(-Math.hypot(fx, fz) / (st.width * 0.9));
    }
    const fl = Math.hypot(fx, fz) || 1;
    const cell = cellFixed ?? (kind === 'stand' ? pick1(rnd() < 0.08 + e * 0.5 ? STAND_UP : STAND_CALM) : kind === 'sit' ? pick1(SIT) : kind === 'chair' ? pick1(CHAIR) : 14);
    crowd.push(x, y, z, 0.9 + rnd() * 0.2, cell, rnd() * 6.283, kind === 'stand' ? (st ? 0.25 + e : -0.25) : 0, // 들썩임이 음수면 무대 없이 오가는 사람(전체 보기에서 밝히지 않는다)
      l[0] * lv * (rock && st ? 1 + 0.8 * (1 - e) : 1) + (extra?.r ?? 0), l[1] * lv * (rock && st ? 1 - 0.35 * (1 - e) : 1) + (extra?.g ?? 0), l[2] * lv + (extra?.b ?? 0), fx / fl, fz / fl, 0.5 + rnd() * 1.1);
    if (kind === 'stand' && rnd() < (cell === 5 ? 0.25 : 0.006)) glow('phone', x, y + 1.98, z, ICE, 0.5 + rnd() * 0.7);
    // EDM: 다섯에 하나는 무대 색으로 켜지는 손목 밴드 — 든 팔이면 머리 위, 아니면 가슴께. 박자에 맞춰 같이 숨 쉰다(show)
    if (dj && st && kind === 'stand' && rnd() < 0.2) glow('band', x + (rnd() - 0.5) * 0.3, y + (STAND_UP.includes(cell) ? 2.0 : 1.5), z, rnd() < 0.5 ? st.hue : st.hue2, 1.3);
  };

  // ---- 무대 ----
  const aspects = [];
  // LED 화면 한 장: uv 글자 묶음의 칸, aux (화면 안 가로, 세로, 무늬 번호, 가로/세로), color·tint2 무대 색 둘. face 는 네모가 아닌 화면 모양. span [가로 시작, 폭, 세로 시작, 높이, 벽 가로/세로] 을 주면 화면 안 자리 대신 벽 전체 안의 자리를 든다(여러 장에 한 영상이 이어진다)
  const screen = (w, h, rect, st, style, M, span, face) => {
    const geo = (face ?? new THREE.PlaneGeometry(w, h)).toNonIndexed(), uv = geo.attributes.uv, pos = geo.attributes.position, n = uv.count;
    const aux = new Float32Array(n * 4), c1 = new Float32Array(n * 3), c2 = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = pos.getX(i) / w + 0.5, v = pos.getY(i) / h + 0.5;
      aux.set(span ? [span[0] + u * span[1], span[2] + v * span[3], style, span[4]] : [u, v, style, w / h], i * 4);
      c1.set([st.hue.r, st.hue.g, st.hue.b], i * 3);
      c2.set([st.hue2.r, st.hue2.g, st.hue2.b], i * 3);
      uv.setXY(i, rect[0] + u * (rect[2] - rect[0]), rect[1] + v * (rect[3] - rect[1]));
    }
    geo.setAttribute('aux', new THREE.BufferAttribute(aux, 4));
    geo.setAttribute('color', new THREE.BufferAttribute(c1, 3));
    geo.setAttribute('tint2', new THREE.BufferAttribute(c2, 3));
    parts.screen.push(geo.applyMatrix4(M));
  };
  const rows = stages.length + 1;
  const rect = (row, right) => [right ? 0.75 : 0, 1 - (row + 1) / rows, right ? 1 : 0.75, 1 - row / rows];
  const T4 = new THREE.Matrix4(), I4 = new THREE.Matrix4(), K = new THREE.Color();
  const local = (M, x, y, z, ry = 0) => T4.makeRotationY(ry).setPosition(x, y, z).premultiply(M).clone();

  for (const st of stages) {
    const { width: W, depth: D, height: H, deckH, M, hue, hue2, T, fx } = st;
    const RH = clamp(H * 0.15, 2.4, 3.6); // 디제이 단 높이
    const P = (x, y, z) => V.set(x, y, z).applyMatrix4(M);
    // 바닥(단)·앞 띠·무대 위(화면 쪽이 밝다)·뒷벽·옆 가림막
    add('solid', box(W + T * 2, deckH, D).translate(0, deckH / 2, -D / 2), C.deck, M);
    add('lit', box(W, 0.14, 0.06).translate(0, deckH - 0.12, 0.04), hue.clone().multiplyScalar(1.3), M);
    add('lit', new THREE.PlaneGeometry(W - 1, D - 1, 1, 4).rotateX(-Math.PI / 2).translate(0, deckH + 0.03, -D / 2),
      (x, y, z) => hue.clone().multiplyScalar(0.03 + 0.3 * clamp(-z / D, 0, 1) ** 2), M);
    if (!dj) add('solid', box(W, H - deckH, 0.4).translate(0, (H + deckH) / 2, -D + 0.2), C.black, M);
    // 무대 뒤: 비계와 작업등 — 뒤에서 봐도 검은 상자가 아니라 무대 뒷면으로 읽힌다
    if (!dj) add('lit', new THREE.PlaneGeometry(W, H - deckH, 1, 6).rotateY(Math.PI).translate(0, (H + deckH) / 2, -D - 0.05), (x, y) => WARM.clone().lerp(ICE, 0.5).multiplyScalar(0.012 + 0.1 * clamp(1 - y / (H * 0.7), 0, 1) ** 2), M);
    if (!dj) add('truss', trussBox(W + 2 * T, H, 1.6).translate(0, H / 2, -D - 0.8), C.metal, M);
    for (let i = 0; i < 3; i++) {
      P((i - 1) * W * 0.32, 3.2, -D - 2);
      glow('warm', V.x, V.y, V.z, WARM, 1.6);
      pools.push([V.x, V.z, 11, WARM, 0.45]);
    }
    if (!dj) for (const sx of [-1, 1]) add('solid', box(0.3, H - deckH, D * 0.55).translate(sx * (W / 2 - 0.15), (H + deckH) / 2, -D * 0.72), C.black, M);
    let ca; // 가운데 화면 가로/세로(글자 비율용)
    if (dj) {
      // EDM 무대: 지붕이 없고 전면이 LED 화면이다. 영상은 벽 전체에 한 장으로 이어진다. 생김새(자료의 form)는 셋 —
      // wings 가운데가 가장 높고 양옆으로 계단처럼 낮아지며 오므린 날개 · ring 가운데 둥근 화면과 양옆 길쭉한 화면 · spires 높낮이 다른 뾰족한 탑 무리와 둥근 화면 둘
      const form = st.form ?? 'wings', y0 = deckH + 0.5, zb = -D * 0.62, cols = []; // 화면 [x, z, 돌림, 폭, 높이, 모양(0 네모·1 뾰족·2 원·3 길쭉), 밑 높이, 제목을 얹는 가운데 화면인가]
      if (form === 'ring') {
        const r = Math.min(W * 0.1, (H - y0 - RH) * 0.36), pw = W * 0.29, ph = Math.min((H - y0) * 0.5, pw * 0.5);
        cols.push([0, zb, 0, r * 2, r * 2, 2, H - 1.8 - r * 2, true]);
        for (const sx of [-1, 1]) cols.push([sx * (r + 1.4 + pw / 2), zb + 0.6, -sx * 0.16, pw, ph, 3, y0 + (H - y0) * 0.5 - ph / 2], [sx * W * 0.465, zb + D * 0.3, -sx * 0.3, W * 0.07, (H - y0) * 0.92, 0, y0]);
      } else if (form === 'spires') {
        const n = W > 60 ? 11 : 9, mid = (n - 1) / 2, tw = W / n, r = Math.min(W * 0.075, (H - y0) * 0.2);
        for (let i = 0; i < n; i++) {
          const k = Math.abs(i - mid);
          cols.push([(i - mid) * tw, zb - (k % 2) * 1.2, 0, tw * (k % 2 ? 0.7 : 0.92), (H - y0) * [1, 0.6, 0.84, 0.52, 0.72, 0.46][k], 1, y0]);
        }
        for (const sx of [-1, 1]) cols.push([sx * W * 0.15, zb + 1.2, 0, r * 2, r * 2, 2, y0 + (H - y0) * 0.34]);
      } else {
        const n = W > 40 ? 9 : W > 26 ? 7 : 5, mid = (n - 1) / 2, wc = W * 0.3, ws = (W - wc) / (n - 1);
        for (let i = 0; i < n; i++) {
          const t = (i - mid) / mid, a = Math.abs(t), c = i === mid;
          cols.push([Math.sign(t) * (wc / 2 + ws * (Math.abs(i - mid) - 0.5)), zb + a ** 1.5 * D * 0.42, -t * 0.32, (c ? wc : ws) - 0.6, (H - y0) * (c ? 1 : 0.9 - 0.4 * a), 0, y0, c]);
        }
      }
      // 꼭대기 조명 하나: 받침 상자, 렌즈, 하늘로 또는 관객 쪽으로 빛줄기
      const fixture = (Mc, u, yt, i, k, x) => {
        const col = [hue, hue2, WHITE, hue2, hue][(k * 2 + i) % 5];
        add('solid', box(0.42, 0.5, 0.42).translate(u, yt, 0), C.black, Mc);
        add('lit', new THREE.CircleGeometry(0.17, 8).translate(u, yt + 0.05, 0.23), col.clone().multiplyScalar(2.2), Mc);
        V.set(u, yt + 0.1, 0.3).applyMatrix4(Mc);
        glow('fix', V.x, V.y, V.z, col, 0.9);
        if ((k + i) % 2 === 0) beams.push({ o: V.toArray(), st, kind: 0, ph: rnd() * 6.28, u: (x + u) / W, c: col });
        else if (Math.abs(x) < W * 0.4) beams.push({ o: V.toArray(), st, kind: 1, ph: rnd() * 6.28, u: (x + u) / W, c: col });
      };
      // 화면마다: 뒤 비계, 바탕(원은 금속 테), 화면, 가장자리 빛 띠, 꼭대기 조명
      cols.forEach(([x, z, ry, w, h, shape, yb, c], i) => {
        const Mc = local(M, x, 0, z, ry), top = yb + h, th = shape > 1 ? yb + h * 0.75 : top + 0.8;
        const face = shape === 2 ? new THREE.CircleGeometry(w / 2, 40) : shape === 3 ? pill(w, h) : shape === 1 ? spire(w, h) : null;
        add('truss', trussBox(shape > 1 ? w * 0.5 : w + 0.5, th, 1.6).translate(0, th / 2, -1), C.metal, Mc);
        if (face) add('solid', face.clone().scale(1 + 1.0 / w, 1 + 1.0 / h, 1).translate(0, yb + h / 2, -0.06), shape === 2 ? C.metal : C.black, Mc);
        else add('solid', box(w + 0.3, h + 0.3, 0.3).translate(0, yb + h / 2, -0.16), C.black, Mc);
        const hb = c && !shape ? Math.min(RH + 2.4, h * 0.6) : 0; // 가운데 네모 화면 아래쪽은 디제이 뒤 — 영상 대신 고른 빛 판(그 앞에 디제이가 윤곽으로 선다). 글자는 그 위에만 얹는다
        screen(w, h - hb, c ? rect(st.i, false) : [0, 0, 0, 0], st, 4, local(Mc, 0, yb + hb + (h - hb) / 2, 0), [(x - w / 2) / W + 0.5, w / W, (yb + hb) / H, (h - hb) / H, W / H], face);
        if (c) ca = w / (h - hb);
        if (hb) add('lit', new THREE.PlaneGeometry(w, hb).translate(0, yb + hb / 2, 0.02), (px, py) => hue2.clone().lerp(WHITE, 0.4).multiplyScalar(0.12 + 0.5 * clamp(1 - (py - yb) / hb, 0, 1) ** 2), Mc);
        if (shape > 1) return;
        const eh = shape ? h - w * 0.8 : h, nt = shape ? 1 : Math.max(2, Math.round(w / 1.7)), yt = top + 0.55;
        for (const sx of [-1, 1]) add('lit', box(0.14, eh, 0.14).translate(sx * (w / 2 + 0.2), yb + eh / 2, 0.05), (i % 2 ? hue : hue2).clone().multiplyScalar(1.6), Mc);
        for (let k = 0; k < nt; k++) fixture(Mc, nt > 1 ? (k / (nt - 1) - 0.5) * (w - 0.8) : 0, yt, i, k, x);
        if (shape) add('lit', box(0.1, h * 0.12, 0.1).translate(0, yt + 0.3 + h * 0.06, 0), hue2.clone().multiplyScalar(1.2), Mc); // 탑 꼭대기 첨탑
        V.set(0, yt + 0.45, 0.3).applyMatrix4(Mc);
        if (!shape && fx.includes('strobe')) fxQuad(V, st.s, w * 0.8, 0.35, 2, i);
      });
      ca ??= 1;
      if (form === 'ring') {
        // 위를 가로지르는 조명 보, 디제이 단 위의 반원 아치
        const nt = Math.round(W / 3.2), Mt = local(M, 0, 0, zb);
        add('truss', trussBox(W * 0.86, 1.2, 1.2).translate(0, H - 0.6, -0.8), C.metal, Mt);
        for (let k = 0; k < nt; k++) fixture(Mt, (k / (nt - 1) - 0.5) * W * 0.82, H + 0.3, 1, k, 0);
        add('solid', new THREE.TorusGeometry(Math.min(9, W * 0.2) / 2 + 2.2, 0.22, 6, 24, Math.PI).translate(0, deckH + RH, 2.6), C.metal, Mt);
      }
      // 월디페꼴 주 무대: 앞 가운데에서 관객 사이로 뻗은 캣워크
      if (st.cat) {
        add('solid', box(3.2, deckH, st.cat).translate(0, deckH / 2, st.cat / 2), C.deck, M);
        for (const sx of [-1, 1]) add('lit', box(0.08, 0.08, st.cat).translate(sx * 1.6, deckH + 0.02, st.cat / 2), hue.clone().multiplyScalar(0.9), M);
      }
      if (fx.includes('laser')) for (const sx of [-1, 1]) for (let k = 0; k < 6; k++) {
        P(sx * W * 0.09, H + 1.0, zb + 0.4);
        beams.push({ o: V.toArray(), st, kind: 3, ph: k, u: sx, c: hue2 });
      }
      // 장치: 무대 앞에서 솟는 불기둥·CO2, 기둥 꼭대기의 번쩍임 등, 무대 위 하늘의 불꽃놀이
      if (fx.includes('fire')) for (let i = 0; i < 6; i++) {
        P((i / 5 - 0.5) * W * 0.84, deckH + 0.2, -1.2);
        for (const ax of [st.s, st.f]) fxQuad(V, ax, 4.4, 10, 0, i * 1.7);
        glow('flare', V.x, V.y + 5, V.z, WARM);
      }
      if (fx.includes('co2')) for (let i = 0; i < 5; i++) {
        P((i / 4 - 0.5) * W * 0.68, deckH + 0.2, -0.5);
        for (const ax of [st.s, st.f]) fxQuad(V, ax, 5, 13, 1, i * 2.3);
      }
      // 물대포: 무대 앞에서 관객 위로 부채꼴 포물선 — 여섯 마디로 꺾은 띠(휘는 것은 셰이더가)
      if (fx.includes('water')) for (let i = 0; i < 7; i++) {
        const a = (i / 6 - 0.5) * 1.3, R = W * 0.55, dx = (st.f[0] * Math.cos(a) + st.s[0] * Math.sin(a)) * R, dz = (st.f[1] * Math.cos(a) + st.s[1] * Math.sin(a)) * R;
        P((i / 6 - 0.5) * W * 0.5, deckH + 0.6, 0.5);
        for (let k = 0; k < 6; k++) for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
          fxq.position.push(V.x, V.y, V.z); fxq.off.push(st.s[0] * (u - 0.5) * 2.4, 0, st.s[1] * (u - 0.5) * 2.4); fxq.uv.push(u, (k + v) / 6); fxq.inf.push(3, i * 1.3, dx, dz);
        }
      }
      if (fx.includes('firework')) for (let k = 0; k < 4; k++) {
        const R = 20 + rnd() * 12, tint = [WHITE, hue2, WARM, hue][k].clone().lerp(WHITE, 0.3);
        P((k / 3 - 0.5) * W * 0.9, H + 26 + rnd() * 16, -D * 1.6);
        for (let i = 0; i < (low ? 60 : 130); i++) {
          const a = rnd() * 6.283, y = rnd() * 2 - 1, r = Math.sqrt(1 - y * y) * R * (0.86 + 0.14 * rnd());
          sparks.position.push(V.x, V.y, V.z); sparks.dir.push(Math.cos(a) * r, y * R, Math.sin(a) * r); sparks.color.push(tint.r, tint.g, tint.b); sparks.ph.push(k * 1.5);
        }
      }
      if (st === main && fx.includes('fire')) {
        P(0, H * 0.7, 2);
        fxP.set(V.x, V.y, V.z, W);
        fxLight = new THREE.PointLight(0xffffff, 0, W * 4, 1.6);
        fxLight.position.copy(V);
        group.add(fxLight);
      }
      // 딜레이 타워: 관객 한가운데 선 뼈대 탑 둘 — 뒤쪽 관객을 향한 스피커 줄, 기둥을 따라 빛 띠, 꼭대기에서 하늘로 빛줄기
      // 그 무대를 보는 서는 구역 안에 드는 쪽만 세운다(관객 없는 잔디에는 세우지 않는다). 안 세운 쪽도 난수는 같은 수만큼 쓴다 — 뒤의 관객·나무 자리가 밀리지 않게
      if (st.delay) st.towerSides = [-1, 1].filter((sx) => areas.some(({ s, st: o, poly }) => o === st && s.zoneId === 'standing' && inPoly(...st.at(sx * st.delay[0], st.delay[1]), poly)));
      if (st.delay) for (const sx of [-1, 1]) {
        if (!st.towerSides.includes(sx)) { rnd(); rnd(); continue; }
        const Mt = local(M, sx * st.delay[0], 0, st.delay[1]), th = H * 0.55;
        add('truss', trussBox(1.8, th, 1.8).translate(0, th / 2, 0), C.metal, Mt);
        add('solid', box(2.8, 0.25, 2.8).translate(0, th + 0.12, 0), C.deck, Mt);
        for (let b = 0; b < 6; b++) add('solid', box(1.25, 0.38, 0.8).rotateX(-b * 0.05).translate(0, th - 0.5 - b * 0.42, 1.45 - b * b * 0.014), C.speaker, Mt);
        for (const lx of [-1, 1]) {
          add('lit', box(0.12, th - 0.6, 0.12).translate(lx * 0.98, th / 2, -0.98), hue2.clone().multiplyScalar(1.4), Mt);
          add('solid', box(0.42, 0.5, 0.42).translate(lx * 0.8, th + 0.5, 0), C.black, Mt);
          V.set(lx * 0.8, th + 0.8, 0).applyMatrix4(Mt);
          glow('fix', V.x, V.y, V.z, lx * sx > 0 ? hue : WHITE, 0.9);
          beams.push({ o: V.toArray(), st, kind: 0, ph: rnd() * 6.28, u: sx * 0.12 + lx * 0.1, c: lx * sx > 0 ? hue : WHITE });
        }
      }
      // 무대 바닥 앞쪽에서 벽 앞으로 솟는 빛줄기
      const nf = Math.max(3, Math.round(W / 6));
      for (let i = 0; i < nf; i++) {
        const u = (i / (nf - 1) - 0.5) * W * 0.8;
        add('lit', new THREE.CircleGeometry(0.2, 8).rotateX(-Math.PI / 2).translate(u, deckH + 0.5, -2), hue.clone().multiplyScalar(2), M);
        P(u, deckH + 0.5, -2);
        beams.push({ o: V.toArray(), st, kind: 2, ph: rnd() * 6.28, u: u / W, c: i % 2 ? hue : hue2 });
      }
    } else {
      // 뼈대: 기둥 넷 + 지붕 테두리(앞 보는 두껍다) + 세로보 + 덮개(앞이 높다)
      for (const sx of [-1, 1]) {
        for (const z of [-T / 2, -D + T / 2]) add('truss', trussBox(T, H + T, T).translate(sx * (W / 2 + T / 2), (H + T) / 2, z), C.metal, M);
        add('truss', trussBox(T, T, D).translate(sx * (W / 2 + T / 2), H + T / 2, -D / 2), C.metal, M);
      }
      add('truss', trussBox(W + 2 * T, T * 1.5, T).translate(0, H + T * 0.75, -T / 2), C.metal, M);
      add('truss', trussBox(W + 2 * T, T, T).translate(0, H + T / 2, -D + T / 2), C.metal, M);
      const nb = Math.max(2, Math.round(W / 9));
      for (let i = 1; i < nb; i++) add('truss', trussBox(T * 0.7, T * 0.7, D).translate((i / nb - 0.5) * W, H + T * 0.5, -D / 2), C.metal, M);
      add('solid', box(W + 2 * T + 1.2, 0.3, D + 1.6).rotateX(-0.05).translate(0, H + T * 1.5 + 0.45, -D / 2), C.roof, M);

      // 조명 줄 셋(앞 보 밑, 가운데, 뒤): 기구 몸통 + 빛나는 렌즈 + 번짐. 앞줄은 관객 쪽으로, 지붕 위에서는 하늘로 빛줄기
      const spill = []; // 조명 기구 자리와 색(록 무대 지붕 밑면 빛)
      [[-T / 2, H - 0.45], [-D * 0.42, H - 1.5], [-D * 0.74, H - 1.0]].forEach(([z, y], ri) => {
        if (ri) add('truss', trussBox(W - 2, T * 0.6, T * 0.6).translate(0, y + T * 0.3 + 0.28, z), C.metal, M);
        const n = Math.max(4, Math.round(W / (ri ? 2.6 : 1.9)));
        for (let i = 0; i < n; i++) {
          const u = (i / (n - 1) - 0.5) * (W - 3);
          const c = (i + ri) % 4 === 0 ? WHITE : (i + ri) % 2 ? hue : hue2;
          add('solid', box(0.42, 0.5, 0.42).translate(u, y, z), C.black, M);
          add('lit', new THREE.CircleGeometry(0.17, 8).rotateX(0.5).translate(u, y - 0.12, z + 0.23), c.clone().multiplyScalar(2.2), M);
          P(u, y - 0.1, z + 0.3);
          glow('fix', V.x, V.y, V.z, c, 0.9);
          spill.push([u, z, c]);
          if (ri === 0 && i % 3 === 1) beams.push({ o: V.toArray(), st, kind: 1, ph: rnd() * 6.28, u: u / W, c });
          if (ri === 0 && i % 3 === 0) { P(u, H + T * 1.5 + 0.8, -T); beams.push({ o: V.toArray(), st, kind: 0, ph: rnd() * 6.28, u: u / W, c: i % 6 === 0 ? WHITE : i % 4 ? hue : hue2 }); }
        }
      });
      // 록 무대: 지붕 밑면이 바로 밑 조명 줄의 새는 빛과 뒤 LED 화면 빛을 받는다 — 조명 옆인데 검게 남지 않게(밑면에 얇게 붙인 빛 판, 지붕과 같은 기울기)
      if (rock) add('lit', new THREE.PlaneGeometry(W + 2 * T, D, Math.round(W), Math.round(D)).rotateX(Math.PI / 2 - 0.05).translate(0, H + T * 1.5 + 0.28, -D / 2), (x, y, z) => {
        const k = hue.clone().multiplyScalar(0.012 + 0.05 * Math.exp(-(((z + D * 0.85) / 4) ** 2))); // 뒤 화면 쪽이 조금 더 밝다
        for (const [u, w, c] of spill) { const e = Math.exp(-((x - u) ** 2 + (z - w) ** 2) / 3); if (e > 0.01) k.add(K.copy(c).multiplyScalar(0.07 * e)); }
        return k;
      }, M);
      // 눈부심 등(따뜻한 흰빛 두 줄 묶음)
      for (const sx of [-0.3, -0.1, 0.1, 0.3]) {
        add('lit', box(0.9, 0.45, 0.1).translate(sx * W, H + T * 0.75, 0.06), WHITE.clone().lerp(WARM, 0.35).multiplyScalar(4.5), M);
        P(sx * W, H + T * 0.75, 0.2);
        glow('fix', V.x, V.y, V.z, WARM, 0.7);
      }
      // 무대 바닥 뒤쪽에서 위로 퍼지는 빛줄기
      const nf = Math.max(3, Math.round(W / 6));
      for (let i = 0; i < nf; i++) {
        const u = (i / (nf - 1) - 0.5) * W * 0.8;
        add('lit', new THREE.CircleGeometry(0.2, 8).rotateX(-Math.PI / 2).translate(u, deckH + 0.5, -D + 2.2), hue.clone().multiplyScalar(2), M);
        P(u, deckH + 0.5, -D + 2.2);
        beams.push({ o: V.toArray(), st, kind: 2, ph: rnd() * 6.28, u: u / W, c: i % 2 ? hue : hue2 });
      }

      // LED 화면: 가운데 큰 화면 + 양옆 세로 기둥 화면(둘씩) + 바깥 옆 화면
      const sh = (H - deckH) * 0.74, sw = Math.min(W * 0.52, sh * 2.5), sy = deckH + (H - deckH) * 0.5 + 0.2;
      const cw = Math.min(W * 0.075, 3), gap = W * 0.03;
      screen(sw, sh, rect(st.i, false), st, rock ? 5 : 0, local(M, 0, sy, -D + 0.5));
      for (const sx of [-1, 1]) for (const k of [0, 1]) {
        const cx = sw / 2 + gap + cw / 2 + k * (cw + gap);
        if (cx + cw / 2 < W / 2 - 0.6) screen(cw, sh * (k ? 0.82 : 1), [0, 0, 0, 0], st, 1, local(M, sx * cx, sy, -D + 0.5));
      }
      ca = sw / sh;
    }
    const ww = Math.max(3.4, W * 0.17), wh = ww * 1.25, wy = Math.max(deckH + wh / 2 + 0.8, H * 0.52);
    aspects[st.i] = [ca, ww / wh];
    for (const sx of [-1, 1]) {
      const wx = sx * (W / 2 + T + 2.4 + ww / 2);
      screen(ww, wh, rect(st.i, true), st, rock ? 6 : 2, local(M, wx, wy, -0.5, -sx * 0.2));
      add('solid', box(ww + 0.5, wh + 0.5, 0.35).rotateY(-sx * 0.2).translate(wx, wy, -0.75), C.black, M);
      for (const lx of [-1, 1]) add('truss', trussBox(T * 0.6, wy + wh / 2 + 0.6, T * 0.6).translate(wx + lx * (ww / 2 + 0.1), (wy + wh / 2 + 0.6) / 2, -1.3), C.metal, M);
      // 줄지어 매단 스피커(아래로 갈수록 안으로 굽는다)와 받침 보, 바닥 우퍼
      const px = sx * (W / 2 + T + 0.95), nBox = Math.round(clamp(H * 0.55, 5, 12));
      add('truss', trussBox(T * 0.6, T * 0.6, 3.2).translate(px, H + T * 0.3, 0.4), C.metal, M);
      if (dj) add('truss', trussBox(T * 0.6, H + T * 0.3, T * 0.6).translate(px, (H + T * 0.3) / 2, -0.9), C.metal, M); // 지붕 없는 EDM 무대: 받침 보를 땅에서 받치는 기둥(스피커 줄 뒤)
      for (let b = 0; b < nBox; b++) add('solid', box(1.25, 0.38, 0.8).rotateX(b * 0.05).translate(px, H - 0.5 - b * 0.42, 1.2 - b * b * 0.014), C.speaker, M);
    }
    const ns = Math.round(W / 3.4);
    for (let i = 0; i < ns; i++) add('solid', box(1.5, 0.95, 1.0).translate((i / (ns - 1) - 0.5) * (W - 4), 0.48, 1.3), C.speaker, M);
    // 관객을 막는 울타리(무대 앞을 가로지르고 양옆으로 꺾인다)
    add('solid', box(W + 14, 1.15, 0.12).translate(0, 0.58, 3.6), C.rail, M);
    for (const sx of [-1, 1]) add('solid', box(0.12, 1.15, 5).translate(sx * (W / 2 + 7), 0.58, 1.1), C.rail, M);

    // 무대 위: 밴드면 드럼 단·앰프·모니터, 디제이면 부스. 연주자 윤곽 몇
    // 록 무대 연주자는 스스로 빛나는 흰 인형이 아니라 앞 트러스 조명을 머리·어깨로 받고 뒤 화면에 테가 서는 사람 — 흰빛을 줄이고 무대 색을 섞는다
    const actLight = rock ? WARM.clone().multiplyScalar(0.06).add(hue.clone().multiplyScalar(0.16)) : WHITE.clone().multiplyScalar(0.9).add(hue.clone().multiplyScalar(0.5));
    const onStage = (u, v, cell, dy = 0) => {
      const [x, z] = st.at(u, v), n = crowd.length;
      person(x, deckH + dy + (cell === 8 ? 0.6 : 0), z, 'stand', null, null, cell);
      crowd.splice(n + 6, 6, 0.15, actLight.r, actLight.g, actLight.b, st.f[0], st.f[1]); // 관객 쪽을 보고 선다, 무대 조명을 정면으로 받는다
    };
    if (dj) {
      // 부스는 가운데 화면 앞 단 위에 올린다(앞면도 화면) — 뒤쪽 관객에게도 디제이가 보인다
      const bw = Math.min(9, W * 0.2), bz = -D * 0.62 + 2.6, by = deckH + RH;
      add('solid', box(bw + 3, RH, 3.4).translate(0, deckH + RH / 2, bz - 0.4), C.black, M);
      screen(bw + 3, RH - 0.2, [0, 0, 0, 0], st, 1, local(M, 0, deckH + RH / 2, bz + 1.32));
      add('solid', box(bw, 1.1, 1.4).translate(0, by + 0.55, bz), C.black, M);
      add('lit', box(bw * 0.7, 0.05, 0.6).translate(0, by + 1.13, bz), hue.clone().multiplyScalar(0.8), M);
      onStage(0, bz - 1.1, 4, RH);
      for (let k = 7; k < 10; k++) crowd[crowd.length - 13 + k] *= 0.2; // 디제이는 뒤 빛 판 앞의 윤곽 — 정면 빛은 조금만
    } else {
      add('solid', box(3.2, 0.5, 2.6).translate(0, deckH + 0.25, -D * 0.6), C.black, M);
      add('solid', new THREE.CylinderGeometry(0.32, 0.32, 0.45, 10).rotateX(Math.PI / 2).translate(0, deckH + 0.85, -D * 0.6 + 0.9), C.rail, M);
      for (const sx of [-1, 1]) {
        add('solid', new THREE.CylinderGeometry(0.28, 0.28, 0.02, 10).translate(sx * 0.9, deckH + 1.7, -D * 0.6 + 0.3), C.table, M);
        for (const k of [0.15, 0.24]) add('solid', box(1.5, 1.5, 0.7).translate(sx * W * k, deckH + 0.75, -D * 0.68), C.speaker, M);
      }
      for (let i = 0; i < 5; i++) add('solid', box(0.75, 0.32, 0.5).translate((i / 4 - 0.5) * W * 0.5, deckH + 0.16, -1.2), C.speaker, M);
      onStage(0, -D * 0.25, 3);
      onStage(-W * 0.13, -D * 0.32, 0);
      onStage(W * 0.13, -D * 0.32, 1);
      onStage(-W * 0.25, -D * 0.45, 2);
      onStage(0, -D * 0.6, 8);
    }

    // 무대를 감싸는 연무(큰 번짐 점): 지붕 안과 앞 허공
    for (let i = 0; i < Math.round(W / 5) + 3; i++) {
      P((rnd() - 0.5) * W, deckH + 2 + rnd() * (H - deckH), -D * 0.8 + rnd() * D);
      glow('haze', V.x, V.y, V.z, rnd() < 0.3 ? hue2 : hue, 0.5 * st.power);
    }
    for (let i = 0; i < Math.round(W / 4); i++) {
      P((rnd() - 0.5) * W * 1.1, 0.5 + rnd() * (deckH + 3), 0.5 + rnd() * 3);
      glow('haze', V.x, V.y, V.z, rnd() < 0.3 ? hue2 : hue, 0.45 * st.power);
    }
    // 관객 위로 퍼지는 빛(전체 보기에서 무대가 빛을 쏟는 것으로 읽힌다. 눈높이에서는 눈앞을 가리므로 가까우면 사라진다)
    for (let i = 0; i < 14; i++) {
      const v = 4 + rnd() * W * 1.1;
      P((rnd() - 0.5) * (W + v * 0.8), 3 + rnd() * H * 0.5, v);
      glow('wash', V.x, V.y, V.z, rnd() < 0.25 ? hue2 : hue, st.power * W / 30 * Math.exp(-v / W));
    }
    // 무대 위 연무 덩어리: 멀리서도 '저기가 무대'로 읽히는 큰 빛
    for (const [u, y, v, k] of [[0, H * 0.9, -D * 0.3, 1.6], [-W * 0.3, H * 1.4, 2, 0.9], [W * 0.3, H * 1.4, 2, 0.9], [0, H * 0.5, W * 0.5, 1.0]]) {
      P(u, y, v);
      glow('wash', V.x, V.y, V.z, hue.clone().lerp(WHITE, 0.25), (k * st.power * W) / 30);
    }
    // 음향·조명 탑(FOH): 트러스 다리 넷, 낮은 단, 뿔 천막 지붕, 콘솔 불빛, 처마 등
    if (st.foh) {
      const z = st.foh;
      for (const sx of [-2.7, 2.7]) for (const sz of [-2.2, 2.2]) {
        add('truss', trussBox(0.4, 3.9, 0.4).translate(sx, 1.95, z + sz), C.metal, M);
        P(sx, 3.3, z + sz);
        glow('warm', V.x, V.y, V.z, WARM, 0.8);
      }
      add('solid', box(5.6, 0.25, 4.6).translate(0, 0.4, z), C.deck, M);
      // 지붕은 꼭대기로 갈수록 밝은 천막 — 위에서 봐도 검은 판이 아니라 천막으로 읽힌다
      add('cloth', new THREE.ConeGeometry(1, 1.1, 4, 1, true).rotateY(Math.PI / 4).scale(4.5, 1, 3.8).translate(0, 4.0, z), (x, y) => hue.clone().lerp(WHITE, 0.7).multiplyScalar(0.02 + 0.1 * clamp((y - 3.45) / 1.1, 0, 1)), M);
      add('lit', box(3.6, 0.1, 0.9).translate(0, 1.5, z - 1.0), hue.clone().lerp(ICE, 0.6).multiplyScalar(0.5), M);
      const [gx, gz] = st.at(0, z);
      pools.push([gx, gz, 9, WARM, 0.35]);
      for (let i = 0; i < 4; i++) { const [x, zz] = st.at(-1.5 + i, z - 0.4 + (i % 2) * 0.6); person(x, 0.55, zz, 'stand', null, WARM.clone().multiplyScalar(0.12), 0); }
    }
  }
  if (!(await step(0.15))) return bail();

  // ---- 구역마다 놓이는 것 ----
  const budget = low ? 12000 : 34000;
  const totalCap = areas.reduce((n, { s }) => n + (['standing', 'picnic', 'seated', 'vip', 'wheelchair'].includes(s.zoneId) ? s.seatCount : 0), 0);
  const per = Math.min(1, budget / Math.max(1, totalCap)); // 화면에 그리는 사람 수 / 수용 인원
  // 다각형 안에 점 n 개
  const scatter = (poly, n) => {
    const [ax0, az0, ax1, az1] = bbox(poly), out = [];
    for (let t = 0; t < n * 14 && out.length < n; t++) {
      const px = ax0 + rnd() * (ax1 - ax0), pz = az0 + rnd() * (az1 - az0);
      if (inPoly(px, pz, poly) && !blocked(px, pz)) out.push([px, pz]);
    }
    return out;
  };
  // 다각형의 가장 긴 변 방향 틀: [u 축, v 축, u·v 범위]
  const frame = (poly) => {
    let best = [poly[0], poly[1]], bl = 0;
    poly.forEach((p0, i) => { const p1 = poly[(i + 1) % poly.length], l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]); if (l > bl) { bl = l; best = [p0, p1]; } });
    const cu = [(best[1][0] - best[0][0]) / bl, (best[1][1] - best[0][1]) / bl], cv = [-cu[1], cu[0]];
    const us = poly.map(([x, z]) => x * cu[0] + z * cu[1]), vs = poly.map(([x, z]) => x * cv[0] + z * cv[1]);
    return { cu, cv, u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs), yaw: Math.atan2(-cu[1], cu[0]) };
  };
  // 줄 전구: 두 점 사이에 처진 줄을 따라 전구(주황이 아니라 따뜻한 흰빛 — 채도 높은 색은 무대 색 둘뿐이다)
  const BULB = WARM.clone().lerp(WHITE, 0.6);
  const string = (ax, az, bx, bz, y, sag = 0.5, every = 0.9) => {
    const n = Math.max(2, Math.round(Math.hypot(bx - ax, bz - az) / every));
    // sag 가 음수면 처지지 않고 끝으로 갈수록 낮아진다(가운데 기둥에서 내려오는 줄)
    for (let i = 0; i <= n; i++) { const t = i / n; glow('warm', ax + (bx - ax) * t, y - (sag < 0 ? -sag * 4 * t : sag * 4 * t * (1 - t)), az + (bz - az) * t, BULB, 0.8 + rnd() * 0.5); }
  };
  // 고를 수 있는 구역의 둘레: 낮은 바리케이드(어두운 금속 판 1.1m)와 윗모서리의 옅은 청록 띠 등 — 가리키기가 없는 화면에서도 '여기가 구역'이 읽히게.
  // 단 위 구역은 이미 난간이 있어 난간 위에 띠 등만 얹는다. 띠 등은 아래 '구역 집기·강조'에서 구역별로 한 덩어리에 모아 그린다(가리키거나 고르면 밝아진다)
  const LED = new THREE.Color(0.25, 0.62, 0.78), ledSeg = new Map(); // 구역 id → [ax, az, bx, bz, 높이][]
  for (const { s, a, poly } of areas) {
    if (!s.viewable) continue;
    const deck = a?.deck ?? 0;
    ledSeg.set(s.id, poly.map(([ax, az], i) => {
      const [bx, bz] = poly[(i + 1) % poly.length];
      if (!deck) add('solid', box(Math.hypot(bx - ax, bz - az), 1.04, 0.06).rotateY(Math.atan2(-(bz - az), bx - ax)).translate((ax + bx) / 2, 0.52, (az + bz) / 2), C.rail);
      return [ax, az, bx, bz, deck + 1.1];
    }));
  }
  const ledFloor = (cx) => {
    cx.lineCap = 'butt';
    for (const [w, k] of [[5, 0.03], [2.4, 0.055], [1, 0.085]]) {
      cx.lineWidth = w;
      cx.strokeStyle = css(LED.clone().multiplyScalar(k));
      for (const segs of ledSeg.values()) for (const [ax, az, bx, bz] of segs) { cx.beginPath(); cx.moveTo(ax, az); cx.lineTo(bx, bz); cx.stroke(); }
    }
  };
  const MAT = ['#3d5a8a', '#8a6a3a', '#7a3a3f', '#2f6a66', '#9a9484', '#4b4270', '#465a3a'].map((h) => col(h).lerp(col('#3a4048'), 0.65));

  for (const { s, a, poly, st } of areas) {
    const type = s.zoneId, deck = a?.deck ?? 0;
    const n = Math.round(s.seatCount * per);
    if (type === 'standing') {
      // 흔들어 놓은 격자(어깨가 닿는 간격)에서 무대 가까이는 거의 다 채우고 뒤로 갈수록 성기게. 채운 수가 n 에 맞게 확률을 고른다
      const [ax0, az0, ax1, az1] = bbox(poly), sp = 0.62, cells = [];
      let sum = 0;
      for (let px = ax0; px < ax1; px += sp) for (let pz = az0; pz < az1; pz += sp) {
        if (!inPoly(px, pz, poly) || blocked(px, pz)) continue;
        const d = st ? Math.hypot(px - st.pos[0], pz - st.pos[1]) : 0;
        // 뒤쪽은 무리 지어 선다(빈 터와 무리가 번갈아)
        const w = Math.exp(-d / ((st?.width ?? 30) * 0.85)) + 0.16 * (0.6 + 0.8 * Math.sin(px * 0.23 + pz * 0.11) * Math.sin(pz * 0.19 - px * 0.07)) ** 2;
        cells.push(px, pz, w);
        sum += w;
      }
      const k = n / Math.max(1, sum);
      for (let i = 0; i < cells.length; i += 3) {
        if (rnd() < cells[i + 2] * k) person(cells[i] + (rnd() - 0.5) * sp * 0.8, 0, cells[i + 1] + (rnd() - 0.5) * sp * 0.8, 'stand', st);
      }
    } else if (type === 'picnic') {
      // 돗자리 격자(흔들어 놓기) 위에 앉은 사람 1~3명, 몇 곳은 작은 등
      const nm = Math.max(3, n / 2.2), sp = Math.max(2.6, Math.sqrt(polyArea(poly) / nm));
      const [ax0, az0, ax1, az1] = bbox(poly);
      for (let mx = ax0 + sp / 2; mx < ax1; mx += sp) for (let mz = az0 + sp / 2; mz < az1; mz += sp) {
        const px = mx + (rnd() - 0.5) * sp * 0.55, pz = mz + (rnd() - 0.5) * sp * 0.55;
        if (!inPoly(px, pz, poly) || blocked(px, pz) || rnd() < 0.12) continue;
        const yaw = (st ? Math.atan2(st.look[0] - px, st.look[2] - pz) : 0) + (rnd() - 0.5) * 0.5;
        const lamp = rnd() < 0.3, extra = lamp ? WARM.clone().multiplyScalar(0.35) : null;
        const l = stageLight(px, pz), c = pick1(MAT);
        const b = 0.05 + (lamp ? 0.12 : 0);
        mats.push(px, pz, 1.8 + rnd() * 0.8, 1.4 + rnd() * 0.6, yaw, c.r * (b + l[0] * 0.6), c.g * (b + l[1] * 0.6), c.b * (b + l[2] * 0.6));
        if (lamp) {
          glow('warm', px + 0.6, 0.28, pz + 0.3, WARM, 1.3);
          pools.push([px + 0.6, pz + 0.3, 2.6, WARM, 0.5]);
          add('lit', new THREE.CylinderGeometry(0.06, 0.08, 0.2, 6).translate(px + 0.6, 0.14, pz + 0.3), (x, y) => WARM.clone().lerp(WHITE, 0.25).multiplyScalar(0.35 + 3.2 * (y - 0.04))); // 아래는 어둡고 위가 밝은 종이 등
        }
        const m = 1 + Math.floor(rnd() * 3);
        for (let i = 0; i < m; i++) {
          const ox = (i - (m - 1) / 2) * 0.62, oz = (rnd() - 0.5) * 0.5;
          person(px + ox * Math.cos(yaw) + oz * Math.sin(yaw), 0.02, pz - ox * Math.sin(yaw) + oz * Math.cos(yaw), 'sit', st, extra);
        }
      }
    } else if (type === 'seated' && st) {
      // 무대를 향한 의자 줄(줄 간격 1m, 의자 간격 0.6m, 가운데 통로), 일부는 빈 의자
      const [ax0, az0, ax1, az1] = bbox(poly);
      const far = Math.max(...[[ax0, az0], [ax1, az0], [ax0, az1], [ax1, az1]].map(([px, pz]) => Math.hypot(px - st.pos[0], pz - st.pos[1])));
      for (let v = 2; v < far; v += 1.0) for (let u = -far; u < far; u += 0.6) {
        const [px, pz] = st.at(u, v);
        if (!inPoly(px, pz, poly) || blocked(px, pz) || edgeDist(px, pz, poly) < 0.5) continue;
        person(px, 0, pz, rnd() < 0.72 ? 'chair' : 'empty', st);
      }
    } else if (type === 'vip' || type === 'wheelchair') {
      // 단: 다각형을 올리고 가장자리에 LED 띠와 난간(기둥, 가로대 둘). 윗면은 그 자리에 닿는 무대 빛으로 굽고, 등 밑에는 따뜻한 빛웅덩이를 얹는다
      const shape = new THREE.Shape(poly.map(([px, pz]) => new THREE.Vector2(px, pz)));
      const edge = type === 'vip' ? WARM : ICE, area = polyArea(poly);
      const top = (x, y, z) => { const l = stageLight(x, z); return K.setRGB(0.012 + l[0] * 0.1, 0.012 + l[1] * 0.1, 0.017 + l[2] * 0.1); };
      const lamp = (px, pz, r, k) => add('lit', new THREE.CircleGeometry(r, 14).rotateX(-Math.PI / 2).translate(px, deck + 0.04, pz), (x, y, z) => {
        const a = k * Math.max(0, 1 - Math.hypot(x - px, z - pz) / r) ** 2;
        top(x, y, z);
        return K.setRGB(K.r + WARM.r * a, K.g + WARM.g * a, K.b + WARM.b * a);
      });
      add('solid', new THREE.ExtrudeGeometry(shape, { depth: deck, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, deck - 0.06, 0), C.vipDeck);
      add('lit', new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2).translate(0, deck, 0), top);
      poly.forEach(([ax, az], i) => {
        const [bx, bz] = poly[(i + 1) % poly.length], np = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 2.2));
        add('lit', strip(ax, az, bx, bz, deck + 0.03, 0.08), (x, y, z) => edge.clone().multiplyScalar(0.16 * (st ? clamp(1.3 - Math.hypot(x - st.look[0], z - st.look[2]) / 80, 0.5, 1) : 0.75))); // 단 가장자리 LED — 낮게, 무대에서 멀수록 더 옅게(고르게 밝으면 무대 빛과 상관없는 베이지 띠로 읽힌다)
        for (const h of [1.05, 0.55]) add('solid', strip(ax, az, bx, bz, deck + h, 0.05), C.rail);
        for (let j = 0; j < np; j++) add('solid', box(0.06, 1.05, 0.06).translate(ax + ((bx - ax) * j) / np, deck + 0.52, az + ((bz - az) * j) / np), C.rail);
      });
      pools.push([s.center[0], s.center[2], Math.sqrt(area) * 0.9, edge, 0.25]);
      let bar = null; // 바 [x, z, 돌린 각, 길이, 안쪽 부호] — 그 자리엔 탁자·사람을 두지 않는다
      const inBar = (px, pz) => {
        if (!bar) return false;
        const dx = px - bar[0], dz = pz - bar[1], lz = (dx * Math.sin(bar[2]) + dz * Math.cos(bar[2])) * bar[4];
        return Math.abs(dx * Math.cos(bar[2]) - dz * Math.sin(bar[2])) < bar[3] / 2 + 0.4 && lz > -1.3 && lz < 0.9;
      };
      if (type === 'vip') {
        // 넓은 단은 무대에서 가장 먼 변에 바: 불 켠 진열장 앞 카운터와 바텐더, 위에 얕은 지붕
        if (area > 200 && st) {
          let far = null;
          poly.forEach(([ax, az], i) => {
            const [bx, bz] = poly[(i + 1) % poly.length], d = Math.hypot((ax + bx) / 2 - st.look[0], (az + bz) / 2 - st.look[2]);
            if (Math.hypot(bx - ax, bz - az) >= 6 && Math.hypot((ax + bx) / 2 - s.center[0], (az + bz) / 2 - s.center[2]) > 6 && (!far || d > far[0])) far = [d, ax, az, bx, bz];
          });
          if (far) {
            const [, ax, az, bx, bz] = far, len = Math.min(10, Math.hypot(bx - ax, bz - az) - 2), mx = (ax + bx) / 2, mz = (az + bz) / 2;
            const ang = Math.atan2(-(bz - az), bx - ax), nx = Math.sin(ang), nz = Math.cos(ang), sg = Math.sign(nx * (s.center[0] - mx) + nz * (s.center[2] - mz)) || 1;
            bar = [mx + nx * sg * 1.3, mz + nz * sg * 1.3, ang, len, sg];
            const Mb = local(I4, bar[0], deck, bar[1], ang);
            add('solid', box(len, 1.1, 0.6).translate(0, 0.55, 0), C.counter, Mb);
            add('lit', box(len, 0.05, 0.05).translate(0, 1.0, sg * 0.31), WARM.clone().multiplyScalar(0.9), Mb);
            add('lit', box(len, 1.3, 0.1).translate(0, 1.45, -sg * 1.1), WARM.clone().multiplyScalar(0.12), Mb);
            for (let j = 0; j < len * 3; j++) {
              V.set((j / (len * 3) - 0.5) * len + 0.15, 1.05 + (j % 3) * 0.38, -sg * 1.0).applyMatrix4(Mb);
              glow('warm', V.x, V.y, V.z, [WARM, WHITE, edge][j % 3], 0.5);
            }
            add('solid', box(len + 1.2, 0.1, 2.6).translate(0, 2.9, -sg * 0.3), C.vipDeck, Mb);
            for (const px of [-1, 1]) for (const pz of [-1.2, 1.2]) add('solid', box(0.08, 2.9, 0.08).translate(px * (len / 2 + 0.5), 1.45, -sg * 0.3 + pz), C.metal, Mb);
            V.set(0, 0, sg * 0.8).applyMatrix4(Mb);
            lamp(V.x, V.z, 4.5, 0.16);
            V.set(len * 0.2, 0, -sg * 0.55).applyMatrix4(Mb);
            person(V.x, deck, V.z, 'stand', st, WARM.clone().multiplyScalar(0.2));
          }
        }
        for (let [px, pz] of scatter(poly, Math.max(2, area / 22))) {
          if (inBar(px, pz)) continue;
          // 눈높이 카메라는 단 가운데에 선다 — 그 바로 앞(무대 쪽 8m, 옆 3.5m)의 소파·탁자는 카메라 뒤쪽으로 접는다(앞을 가리는 검은 덩어리가 된다)
          if (st) {
            const fx = st.look[0] - s.center[0], fz = st.look[2] - s.center[2], fl = Math.hypot(fx, fz) || 1, dx = px - s.center[0], dz = pz - s.center[2];
            const a = (dx * fx + dz * fz) / fl, qx = px - (2 * a * fx) / fl, qz = pz - (2 * a * fz) / fl;
            if (a > 0 && a < 8 && Math.abs(dx * fz - dz * fx) / fl < 3.5 && inPoly(qx, qz, poly)) { px = qx; pz = qz; }
          }
          if (area > 80 && rnd() < 0.35) {
            // 소파 자리: 무대를 보는 낮은 소파와 탁자, 앉은 두 사람
            const Ms = local(I4, px, deck, pz, st ? Math.atan2(st.look[0] - px, st.look[2] - pz) : 0);
            const seat = (x, y, z) => K.copy(WARM).lerp(WHITE, 0.55).multiplyScalar(0.01 + 0.035 * clamp(y / 0.8, 0, 1) * clamp(1.2 + z, 0, 1)); // 탁자 등 쪽(앞·위)이 밝다
            add('lit', box(2.1, 0.42, 0.8).translate(0, 0.21, 0), seat, Ms);
            add('lit', box(2.1, 0.5, 0.18).translate(0, 0.62, -0.42), seat, Ms);
            add('lit', box(1.0, 0.38, 0.5).translate(0, 0.19, 1.0), seat, Ms);
            V.set(0, 0.5, 1.0).applyMatrix4(Ms);
            glow('warm', V.x, V.y, V.z, WARM, 1.4);
            lamp(V.x, V.z, 1.9, 0.2);
            for (const sx of [-0.5, 0.5]) {
              V.set(sx, 0, 0.1).applyMatrix4(Ms);
              person(V.x, deck, V.z, 'chair', st, WARM.clone().multiplyScalar(0.12));
            }
          } else {
            add('solid', new THREE.CylinderGeometry(0.36, 0.36, 0.05, 16).translate(px, deck + 1.05, pz), C.table);
            add('solid', new THREE.CylinderGeometry(0.04, 0.04, 1.05, 5).translate(px, deck + 0.52, pz), C.metal);
            glow('warm', px, deck + 1.18, pz, WARM, 1.4);
            lamp(px, pz, 1.6, 0.14);
          }
        }
      }
      for (const [px, pz] of scatter(poly, Math.max(n, 6))) if (!inBar(px, pz)) person(px, deck, pz, type === 'vip' ? 'stand' : 'chair', st, edge.clone().multiplyScalar(0.1));
    } else if (type === 'food' || type === 'md' || type === 'camping') {
      // 천막 줄: 긴 변을 따라 마주 보는 두 줄 사이가 골목. 안에서 불이 새어 나오는 흰 천막, 처마의 줄 전구, 골목 위로 건너가는 전구 줄, 앞에 선 사람
      const fr = frame(poly), { cu, cv } = fr;
      const lit = type === 'camping' ? 0.25 : 1;
      const toward = (center[0] - s.center[0]) * cv[0] + (center[2] - s.center[2]) * cv[1] >= 0 ? 1 : -1;
      const rowsV = []; // [v, 앞 방향 ±1]
      if (fr.v1 - fr.v0 < 15) rowsV.push([(fr.v0 + fr.v1) / 2 - toward * 1.2, toward]);
      else for (let v = fr.v0 + 2.5; v < fr.v1 - 1; v += 15) { rowsV.push([v, 1]); if (v + 11 < fr.v1 - 1) rowsV.push([v + 11, -1]); }
      for (const [v, dir] of rowsV) {
        let prev = null;
        for (let u = fr.u0 + 2; u < fr.u1 - 1.5; u += 3.3) {
          const px = cu[0] * u + cv[0] * v, pz = cu[1] * u + cv[1] * v;
          if (!inPoly(px, pz, poly) || rnd() < 0.06) { prev = null; continue; }
          // 앞(+Z)이 골목 쪽을 보게
          const M = new THREE.Matrix4().makeRotationY(Math.atan2(cv[0] * dir, cv[1] * dir)).setPosition(px, 0, pz);
          const tone = WHITE.clone().lerp(WARM, rnd() < 0.2 ? 0.4 : 0.25).multiplyScalar(lit * (0.75 + rnd() * 0.4));
          const cloth = col('#aab4c8').multiplyScalar(tone.r); // 지붕 천은 밤하늘 아래 찬 회색 — 따뜻한 빛은 앞면과 전구에서만 샌다
          let vi = 0; // 뿔 지붕은 면마다 삼각형 하나(꼭짓점 셋) — 면 번호로 밝기를 가른다
          add('cloth', new THREE.ConeGeometry(2.25, 1.5, 4, 1, true).rotateY(Math.PI / 4).translate(0, 3.2, 0), (x, y) => cloth.clone().multiplyScalar([1, 0.5, 0.75, 0.35][Math.floor(vi++ / 3) % 4] * (0.035 + 0.22 * clamp((3.95 - y) / 1.5, 0, 1) ** 2)), M);
          add('cloth', box(3.16, 0.16, 3.16).translate(0, 2.4, 0), cloth.clone().multiplyScalar(0.2), M);
          shades.push([px, pz, 2.4]);
          add('lit', new THREE.PlaneGeometry(3.1, 2.2).translate(0, 1.1, -1.55), (x, y) => tone.clone().multiplyScalar(0.1 + 0.16 * y), M);
          for (const sx of [-1, 1]) add('lit', new THREE.PlaneGeometry(3.1, 2.2).rotateY(Math.PI / 2).translate(sx * 1.55, 1.1, 0), (x, y) => tone.clone().multiplyScalar(0.06 + 0.1 * y), M);
          add('lit', new THREE.PlaneGeometry(2.5, 0.6).translate(0, 1.85, -1.5), tone.clone().multiplyScalar(1.25), M);
          add('solid', box(2.9, 0.95, 0.5).translate(0, 0.48, 1.3), C.counter, M);
          const fx = px + cv[0] * dir * 1.62, fz = pz + cv[1] * dir * 1.62; // 처마 앞 가운데
          if (lit === 1) {
            string(fx - cu[0] * 1.55, fz - cu[1] * 1.55, fx + cu[0] * 1.55, fz + cu[1] * 1.55, 2.2, 0.12, 1.03);
            pools.push([px + cv[0] * dir * 3.2, pz + cv[1] * dir * 3.2, 4.6, WARM, 0.3]);
            if (prev && rowsV.length > 1 && rnd() < 0.22) string(fx, fz, fx + cv[0] * dir * 8, fz + cv[1] * dir * 8, 3.6, 0.7, 1.0);
            for (let i = 0; i < 3; i++) {
              if (rnd() < 0.62) person(px + cv[0] * dir * (2.3 + rnd() * 3) + cu[0] * (rnd() - 0.5) * 3, 0, pz + cv[1] * dir * (2.3 + rnd() * 3) + cu[1] * (rnd() - 0.5) * 3, 'stand', null, WARM.clone().multiplyScalar(0.16));
            }
          }
          prev = true;
        }
      }
    } else if (type === 'gate') {
      // 입구: 격자 기둥 둘과 가로 보, 그 아래 불 켜진 간판, 보를 따라 전구, 줄 선 사람
      const fr = frame(poly), Rg = clamp((fr.u1 - fr.u0) / 2 - 0.5, 5, 11);
      const M = new THREE.Matrix4().makeRotationY(fr.yaw).setPosition(s.center[0], 0, s.center[2]);
      for (const sx of [-Rg, Rg]) add('truss', trussBox(0.9, 6.6, 0.9).translate(sx, 3.3, 0), C.metal, M);
      add('truss', trussBox(Rg * 2 + 0.9, 0.9, 0.9).translate(0, 7.0, 0), C.metal, M);
      const gw = Rg * 1.7, gh = 1.5;
      aspects[stages.length] = [gw / gh, 1];
      for (const sz of [-1, 1]) screen(gw, gh, rect(stages.length, false), stages[0], 3, local(M, 0, 5.6, sz * 0.5, sz < 0 ? Math.PI : 0));
      add('solid', box(gw + 0.3, gh + 0.3, 0.8).translate(0, 5.6, 0), C.black, M);
      for (let i = 0; i <= 12; i++) { V.set((i / 12 - 0.5) * Rg * 2, 7.6, 0).applyMatrix4(M); glow('warm', V.x, V.y, V.z, WHITE, 1.2); }
      for (let i = -2; i <= 2; i++) add('solid', box(0.1, 1.05, 3).translate((i / 2.5) * Rg, 0.52, 0), C.rail, M);
      pools.push([s.center[0], s.center[2], Rg * 1.8, WHITE, 0.8]);
      for (const [px, pz] of scatter(poly, 14)) person(px, 0, pz, 'stand', null, WHITE.clone().multiplyScalar(0.3));
    } else if (type === 'toilet') {
      const fr = frame(poly);
      for (let u = fr.u0 + 1; u < fr.u1 - 1; u += 1.35) for (const v of [fr.v0 + 1.2, fr.v1 - 1.2]) {
        const px = fr.cu[0] * u + fr.cv[0] * v, pz = fr.cu[1] * u + fr.cv[1] * v;
        if (inPoly(px, pz, poly)) add('solid', box(1.2, 2.3, 1.2).rotateY(fr.yaw).translate(px, 1.15, pz), C.toilet);
      }
      glow('fix', s.center[0], 4.5, s.center[2], WHITE, 0.5);
      pools.push([s.center[0], s.center[2], 9, WHITE, 0.4]);
    } else if (s.id !== 'FOH') { // 조종대 구역은 음향·조명 탑이 차지한다(무대 짓기에서 세운다)
      // 쉼터·라운지: 머리 위로 건너가는 전구 줄, 파라솔 탁자, 앉아 쉬는 사람
      const fr = frame(poly), { cu, cv } = fr;
      add('solid', new THREE.CylinderGeometry(0.1, 0.14, 7, 6).translate(s.center[0], 3.5, s.center[2]), C.metal);
      poly.forEach(([ax, az], i) => {
        const [bx, bz] = poly[(i + 1) % poly.length];
        for (const [qx, qz] of [[ax, az], [(ax + bx) / 2, (az + bz) / 2]]) {
          const ex = s.center[0] + (qx - s.center[0]) * 0.92, ez = s.center[2] + (qz - s.center[2]) * 0.92;
          string(s.center[0], s.center[2], ex, ez, 6.9, -0.8, 1.5);
          add('solid', new THREE.CylinderGeometry(0.05, 0.07, 3.7, 5).translate(ex, 1.85, ez), C.metal);
        }
      });
      pools.push([s.center[0], s.center[2], Math.sqrt(polyArea(poly)) * 0.8, WARM, 0.3]);
      for (const [px, pz] of scatter(poly, Math.max(3, polyArea(poly) / 40))) {
        add('solid', new THREE.ConeGeometry(1.6, 0.6, 8).translate(px, 2.5, pz), col(rnd() < 0.5 ? '#2a2824' : '#182a30'));
        add('solid', new THREE.CylinderGeometry(0.04, 0.04, 2.3, 4).translate(px, 1.15, pz), C.metal);
        add('solid', new THREE.CylinderGeometry(0.45, 0.45, 0.05, 8).translate(px, 0.72, pz), C.table);
        for (let i = 0; i < 3; i++) if (rnd() < 0.6) person(px + Math.cos(i * 2.1) * 0.85, 0, pz + Math.sin(i * 2.1) * 0.85, rnd() < 0.5 ? 'chair' : 'stand', null, WARM.clone().multiplyScalar(0.3));
      }
    }
  }
  // 구역 밖을 오가는 사람: 길과 빈 터에 드문드문(둘셋씩)
  for (let t = 0, made = 0; t < 4000 && made < (low ? 250 : 700); t++) {
    const px = gx0 + rnd() * (gx1 - gx0), pz = gz0 + rnd() * (gz1 - gz0);
    if (!inPoly(px, pz, outline) || edgeDist(px, pz, outline) < 6 || blocked(px, pz) || areas.some(({ poly }) => inPoly(px, pz, poly))) continue;
    const m = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < m; i++) person(px + (rnd() - 0.5) * 1.4, 0, pz + (rnd() - 0.5) * 1.4, 'stand', null, null, pick1(STAND_CALM));
    made += m;
  }
  // 행사장 테두리: 낮은 울타리 대신 작은 흰 등이 띄엄띄엄 돈다
  {
    let run = 0, busy = false;
    edge.forEach(([ax, az], i) => {
      const [bx, bz] = edge[(i + 1) % edge.length], len = Math.hypot(bx - ax, bz - az);
      for (; run < len; run += busy ? 9 + rnd() * 8 : 18 + rnd() * 40) {
        const t = run / len, px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        // 입구·먹거리·굿즈 가까이는 촘촘하고 밝게, 그 밖은 띄엄띄엄(고른 점선 고리로 보이지 않게)
        busy = areas.some(({ s }) => ['gate', 'food', 'md'].includes(s.zoneId) && Math.hypot(s.center[0] - px, s.center[2] - pz) < 55);
        const cx = center[0] - px, cz = center[2] - pz, cl = Math.hypot(cx, cz) || 1, in0 = 5 + rnd() * 9, k = (busy ? 1.1 : 0.45) + rnd() * 0.9;
        const lx = px + (cx / cl) * in0, lz = pz + (cz / cl) * in0, hx = lx + (cx / cl) * 0.7, hz = lz + (cz / cl) * 0.7; // 팔이 행사장 안쪽으로
        add('solid', new THREE.CylinderGeometry(0.07, 0.1, 5, 5).translate(lx, 2.5, lz), C.metal);
        add('solid', strip(lx, lz, hx, hz, 5.0, 0.08), C.metal);
        glow('warm', hx, 4.95, hz, ICE.clone().lerp(WHITE, 0.6), 1.5 * k);
        pools.push([hx, hz, 10, ICE.clone().lerp(WHITE, 0.5), 0.3 * k, true]);
        lamps.push([hx, hz, 5, ICE.clone().lerp(WHITE, 0.55), 0.07 * k, 0, 0, 1]);
      }
      run -= len;
    });
  }
  if (!(await step(0.35))) return bail();

  // ---- 둘레 배경 ----
  const RS = Math.max(1600, radius * 7); // 둘레 바닥 반지름
  const trees = []; // [x, z, 크기]
  const rides = []; // 놀이기구·큰 건물 자리 [x, z, 반지름] — 둘레 나무와 빈 터 채우기가 피한다
  let hillAt = () => 0; // 둘레 산의 높이(나무를 그 위에 세운다)
  const gates = []; // 입구에서 밖으로 뻗는 길 [x, z, 바깥 방향 x, z] — 길과 주차장 자리에는 나무를 심지 않는다
  const walk = [];  // 둘레길 [x, z][]
  // 입구 길(폭 m)과 그 양옆 주차장 자리인가
  const lot = (px, pz, m) => gates.some(([gx, gz, dx, dz]) => { const u = (px - gx) * dx + (pz - gz) * dz, v = Math.abs((pz - gz) * dx - (px - gx) * dz); return u > 0 && (v < 4 + m || (u > 80 - m && u < 230 + m && v < 116 + m)); });
  const grid = 0.32; // 도시 격자가 돌아간 각
  const gu = [Math.cos(grid), Math.sin(grid)], gv = [-Math.sin(grid), Math.cos(grid)];
  const [scv, sx2] = canvas2d(low ? 1024 : 2048, low ? 1024 : 2048);
  let waterTex = null; // 강이면 물 자리 그림(흰 곳이 물) — 전체 보기에서 물만 어둡고 매끄럽게 비춘다
  let lake = null; // 리조트 호수 [x, z][] — 나무를 심지 않는다
  {
    const SZ = scv.width, kk = SZ / (2 * RS), x = sx2;
    x.setTransform(kk, 0, 0, kk, (RS - center[0]) * kk, (RS - center[2]) * kk);
    const disk = (r, fill) => { x.fillStyle = fill; x.beginPath(); x.arc(center[0], center[2], r, 0, Math.PI * 2); x.fill(); };
    const ring = (scale) => {
      x.beginPath();
      edge.forEach(([px, pz], i) => {
        const qx = center[0] + (px - center[0]) * scale, qz = center[2] + (pz - center[2]) * scale;
        if (i) x.lineTo(qx, qz); else x.moveTo(qx, qz);
      });
      x.closePath();
    };
    // 가로등 하나: 기둥, 머리의 불빛 점, 그 밑 바닥에 떨어진 빛(둘레 바닥 그림에 바로 얹는다 — 행사장 바닥의 등과 같은 식, 높이 r/1.8).
    // 등마다 세기가 조금씩 달라 같은 점이 줄지어 찍히지 않는다. pole false 는 기둥 없는 등(바닥 조명·궤도 전구)
    const lamp = (lx, lz, c, k, r = 9, pole = true) => {
      k *= 0.65 + 0.7 * hash(lx, lz);
      glow('city', lx, 8, lz, c, k);
      if (pole) add('solid', new THREE.CylinderGeometry(0.08, 0.12, 8, 5).translate(lx, 4, lz), C.metal);
      r *= 2.2;
      const gr = x.createRadialGradient(lx, lz, 0, lx, lz, r);
      for (let q = 0; q <= 4; q += 0.5) gr.addColorStop(q / 4, css(c.clone().multiplyScalar(0.13 * k * (1 + q * q) ** -1.5 * (1 - (q / 4) ** 2) ** 2)));
      x.globalCompositeOperation = 'lighter';
      x.fillStyle = gr;
      x.fillRect(lx - r, lz - r, r * 2, r * 2);
      x.globalCompositeOperation = 'source-over';
    };
    // 건물: 창 그림(층 3m · 창 칸 1.4m)을 벽 크기에 맞춰 되풀이한 상자, 지붕은 어둡다. 모두 모아 한 덩어리로 그린다. 높은 것은 꼭대기에 붉은 등
    const win = windowTexture(random(91)), bs = [];
    const tower = (bx, bz, w, d, h, yaw, k = 1) => {
      const geo = box(w, h, d), uv = geo.attributes.uv, colr = new Float32Array(72);
      const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]], o = rnd();
      for (let f = 0; f < 6; f++) for (let q = 0; q < 4; q++) {
        const vi = f * 4 + q, lit = f === 2 || f === 3 ? 0.02 : (0.55 + (f % 2) * 0.3) * k;
        uv.setXY(vi, (uv.getX(vi) * dims[f][0]) / 44 + o, (uv.getY(vi) * dims[f][1]) / 190 + o * 3);
        colr.set([lit, lit, lit * 1.05], vi * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
      bs.push(geo.rotateY(yaw).translate(bx, h / 2, bz));
      if (h > 110) glow('fix', bx, h + 2, bz, col('#ff2a1a'), 1.2);
    };
    // 도시 불빛: 격자 블록마다 길가 가로등(푸른 흰빛)과 블록 안 건물(창 불빛이 든 덩어리 — 멀리서 점 줄로 보이지 않게). keep(x,z,거리) 가 참인 곳에만
    const cityDots = (r0, r1, keep, dens = 1) => {
      const B = 96, n = Math.ceil(r1 / B);
      for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
        const bx = center[0] + gu[0] * i * B + gv[0] * j * B, bz = center[2] + gu[1] * i * B + gv[1] * j * B;
        const r = Math.hypot(bx - center[0], bz - center[2]);
        if (r < r0 || r > r1 || !keep(bx, bz, r)) continue;
        const fade = (1 - ((r - r0) / (r1 - r0)) * 0.75) * dens;
        const at = (u, v) => [bx + gu[0] * u + gv[0] * v, bz + gu[1] * u + gv[1] * v];
        for (let t = 0; t < B; t += 24) {
          if (rnd() < fade) { const [px, pz] = at(t, 0); glow('city', px, 8, pz, ICE.clone().lerp(WHITE, 0.55), 0.3 + 0.3 * fade); }
          if (rnd() < fade) { const [px, pz] = at(0, t); glow('city', px, 8, pz, ICE.clone().lerp(WHITE, 0.55), 0.3 + 0.3 * fade); }
        }
        // 블록 안: 빈 블록(공원·공터)도 있다
        if (rnd() > 0.92 * dens * (0.45 + 0.55 * fade)) continue;
        x.fillStyle = `rgba(70,110,190,${0.03 + 0.04 * fade})`;
        x.beginPath(); x.moveTo(...at(8, 8)); x.lineTo(...at(B - 8, 8)); x.lineTo(...at(B - 8, B - 8)); x.lineTo(...at(8, B - 8)); x.fill();
        // 블록마다 판 모양 동 두세 채가 나란히(아파트 단지) 또는 낮은 건물 여럿(상가·주택). 먼 블록일수록 낮고 창이 덜 켜졌다
        const alongU = rnd() < 0.5, flats = rnd() < 0.55, yaw = -grid + (alongU ? 0 : Math.PI / 2);
        const n0 = flats ? 2 + Math.floor(rnd() * 2) : 3 + Math.floor(rnd() * 4);
        for (let k = 0; k < n0; k++) {
          const q = 14 + ((B - 28) * (k + 0.5)) / n0, t = 22 + rnd() * (B - 44), [px, pz] = alongU ? at(t, q) : at(q, t);
          if (flats) tower(px, pz, 30 + rnd() * 16, 12 + rnd() * 3, (25 + rnd() * rnd() * 70) * (0.55 + 0.45 * fade), yaw, 0.6 + 0.4 * fade);
          else tower(px, pz, 10 + rnd() * 14, 8 + rnd() * 8, 6 + rnd() * rnd() * 22, yaw, 0.5 + 0.5 * fade);
        }
      }
    };
    const nearVenue = (px, pz, m) => inPoly(px, pz, outline) || edgeDist(px, pz, outline) < m;

    if (surround === 'river') {
      // 강: 물, 섬 둘레 숲 띠, 건너편 강가의 마을 불빛
      disk(RS, '#070b14');
      const blue = radius * 1.95; // 물빛이 푸른 반지름의 기준
      // 물은 섬 둘레에서만 푸르고 멀어질수록 어둠에 스민다 — 물이 끝나는 선을 그리지 않는다(둥근 원판 끝이 행성 가장자리처럼 보였다)
      const water = x.createRadialGradient(center[0], center[2], radius * 0.8, center[0], center[2], blue * 1.5);
      water.addColorStop(0, '#0f2342');
      water.addColorStop(0.45, '#0b1a33');
      water.addColorStop(1, '#070b14');
      disk(blue * 1.5, water);
      // 잔물결: 강이 흐르는 한 방향으로 짧은 줄(섬을 도는 동심 줄이 아니다)
      for (let i = 0; i < 1400; i++) {
        const a = rnd() * Math.PI * 2, r = radius * 1.05 + rnd() * (blue * 1.2 - radius * 1.05), len = 4 + rnd() * 14;
        const px = center[0] + Math.sin(a) * r, pz = center[2] + Math.cos(a) * r;
        x.strokeStyle = `rgba(120,165,235,${(0.04 + rnd() * 0.1) * (1 - r / (blue * 1.3))})`;
        x.lineWidth = 0.5 + rnd() * 0.9;
        x.beginPath();
        x.moveTo(px, pz);
        x.lineTo(px + gu[0] * len, pz + gu[1] * len + (rnd() - 0.5) * 1.5);
        x.stroke();
      }
      // 강가: 강은 한 방향(gu)으로 흐르고 뭍은 양옆에 곧게 놓인다(섬을 원으로 두르면 물 끝이 행성 가장자리처럼 보인다).
      // 메인 무대 뒤쪽 뭍이 가까워 전체 보기의 배경이 되고, 반대쪽 뭍은 멀다. q = 강을 가로지르는 거리, t = 흐르는 쪽 거리
      const m = stages.find((st) => st.role === 'main') ?? stages[0], back = m.f[0] * gv[0] + m.f[1] * gv[1] > 0 ? -1 : 1;
      const reach = (sd) => Math.max(...outline.map(([px, pz]) => sd * ((px - center[0]) * gv[0] + (pz - center[2]) * gv[1])));
      const banks = [[back, reach(back) + 100], [-back, reach(-back) + 380]]; // [쪽, 강가까지 거리]
      const bankAt = ([sd, q0], t) => { const q = sd * (q0 + 16 * Math.sin(t * 0.009 + sd) + 7 * Math.sin(t * 0.027 + 2)); return [center[0] + gv[0] * q + gu[0] * t, center[2] + gv[1] * q + gu[1] * t]; };
      const [wcv, wx] = canvas2d(512, 512);
      wx.fillStyle = '#fff';
      wx.fillRect(0, 0, 512, 512);
      wx.setTransform(256 / RS, 0, 0, 256 / RS, ((RS - center[0]) * 256) / RS, ((RS - center[2]) * 256) / RS);
      wx.fillStyle = '#000';
      wx.beginPath();
      for (const [px, pz] of edge) wx.lineTo(px, pz);
      wx.fill();
      waterTex = new THREE.CanvasTexture(wcv);
      for (const bk of banks) {
        wx.beginPath();
        for (let t = -RS; t <= RS; t += 30) wx.lineTo(...bankAt(bk, t));
        wx.lineTo(center[0] + gv[0] * bk[0] * RS * 1.5 + gu[0] * RS, center[2] + gv[1] * bk[0] * RS * 1.5 + gu[1] * RS);
        wx.lineTo(center[0] + gv[0] * bk[0] * RS * 1.5 - gu[0] * RS, center[2] + gv[1] * bk[0] * RS * 1.5 - gu[1] * RS);
        wx.fill();
        x.beginPath();
        for (let t = -RS; t <= RS; t += 30) x.lineTo(...bankAt(bk, t));
        x.strokeStyle = 'rgba(120,150,200,0.16)'; // 물가
        x.lineWidth = 5;
        x.stroke();
        x.lineTo(center[0] + gv[0] * bk[0] * RS * 1.5 + gu[0] * RS, center[2] + gv[1] * bk[0] * RS * 1.5 + gu[1] * RS);
        x.lineTo(center[0] + gv[0] * bk[0] * RS * 1.5 - gu[0] * RS, center[2] + gv[1] * bk[0] * RS * 1.5 - gu[1] * RS);
        x.fillStyle = '#0b1222';
        x.fill();
      }
      // 건너편 강변길의 가로등, 입구에서 뭍으로 건너가는 다리
      for (let t = -800; t < 800; t += 30) { const [px, pz] = bankAt([back, banks[0][1] + 26], t); lamp(px, pz, WARM.clone().lerp(WHITE, 0.5), 0.8); }
      for (const { s } of areas) {
        if (s.zoneId !== 'gate') continue;
        const gx = s.center[0], gz = s.center[2], dl = Math.hypot(gx - center[0], gz - center[2]) || 1, dx = (gx - center[0]) / dl, dz = (gz - center[2]) / dl;
        x.strokeStyle = '#222a38';
        x.lineWidth = 9;
        x.beginPath();
        x.moveTo(gx, gz);
        x.lineTo(gx + dx * 520, gz + dz * 520);
        x.stroke();
        for (let u = 22; u < 520; u += 22) for (const v of [-5, 5]) lamp(gx + dx * u - dz * v, gz + dz * u + dx * v, WARM.clone().lerp(WHITE, 0.5), 0.9, 8);
      }
      for (let i = 0; i < 900; i++) {
        // 뭍의 마을 불빛(무리 지어). 물에 비친 것은 반사(mirror.js)가 내고, 반사가 없는 low 에는 없다(그려 넣던 줄은 휴대폰에서 눕히고 돌려 봐도 보이지 않아 지웠다)
        const bk = banks[rnd() < 0.6 ? 0 : 1], t = (rnd() * 2 - 1) * 800, deep = 8 + rnd() * rnd() * 300;
        if (Math.sin(t * 0.011 + bk[0] * 2) < -0.3 && rnd() < 0.8) continue;
        const [bx, bz] = bankAt([bk[0], bk[1] + deep], t);
        const c = rnd() < 0.6 ? WARM.clone().lerp(WHITE, 0.4) : ICE.clone().lerp(WHITE, 0.5);
        // 물가에서 떨어진 자리 셋 중 하나는 낮은 집(창 불빛이 든 덩어리), 나머지는 길가 등
        if (deep > 25 && hash(bx, bz) < 0.35) tower(bx, bz, 8 + rnd() * 8, 7 + rnd() * 5, 4 + rnd() * rnd() * 9, rnd() * 3.14, 0.9);
        else glow('city', bx, 3 + rnd() * 14, bz, c, 0.6 + rnd() * 0.8);
      }
      ring(1.1);
      x.lineJoin = 'round';
      x.strokeStyle = 'rgba(70,100,150,0.18)'; // 얕은 물가
      x.lineWidth = 16;
      x.stroke();
      x.fillStyle = '#10192f';
      x.fill();
    } else {
      disk(RS, { park: '#0e172b', city: '#0e1420', themepark: '#10141e' }[surround] ?? '#0e1420');
      if (surround !== 'park') {
        // 가까운 둘레: 도시가 바로 붙지 않고 공원 땅이 두르고, 입구마다 길·가로등·주차장·줄 선 사람들이 이어진다(세로 화면의 위아래를 채운다)
        const land = x.createRadialGradient(center[0], center[2], radius * 0.8, center[0], center[2], radius + 280);
        land.addColorStop(0, '#15223d');
        land.addColorStop(1, 'rgba(21,34,61,0)');
        disk(radius + 280, land);
        // 둘레길: 행사장을 한 바퀴 도는 산책로와 줄지은 가로등
        walk.push(...edge.filter((_, i) => i % 3 === 0).map(([px, pz]) => { const l = Math.hypot(px - center[0], pz - center[2]); return [px + ((px - center[0]) / l) * 62, pz + ((pz - center[2]) / l) * 62]; }));
        x.beginPath();
        walk.forEach(([px, pz], i) => (i ? x.lineTo(px, pz) : x.moveTo(px, pz)));
        x.closePath();
        x.lineJoin = 'round';
        x.strokeStyle = '#1b2230';
        x.lineWidth = 7;
        x.stroke();
        let run = 0;
        walk.forEach(([ax, az], i) => {
          const [bx, bz] = walk[(i + 1) % walk.length], len = Math.hypot(bx - ax, bz - az);
          for (; run < len; run += 26) lamp(ax + ((bx - ax) * run) / len + ((bz - az) / len) * 5, az + ((bz - az) * run) / len - ((bx - ax) / len) * 5, ICE.clone().lerp(WHITE, 0.6), 1.1);
          run -= len;
        });
        for (const { s } of areas) {
          if (s.zoneId !== 'gate') continue;
          const gx = s.center[0], gz = s.center[2], dl = Math.hypot(gx - center[0], gz - center[2]) || 1, dx = (gx - center[0]) / dl, dz = (gz - center[2]) / dl;
          const at = (u, v) => [gx + dx * u - dz * v, gz + dz * u + dx * v]; // u 바깥쪽, v 옆
          gates.push([gx, gz, dx, dz]);
          x.strokeStyle = '#1e2634';
          x.lineWidth = 12;
          x.beginPath();
          x.moveTo(gx, gz);
          x.lineTo(...at(420, 0));
          x.stroke();
          for (let u = 24, i = 0; u < 420; u += 28, i++) lamp(...at(u, i % 2 ? 8 : -8), WARM.clone().lerp(WHITE, 0.5), 1.0);
          // 입구로 걸어오는 사람들: 줄이 아니라 둘셋씩 무리 지어
          for (let i = 0; i < 16; i++) {
            const u = 10 + rnd() * 70, v = (rnd() - 0.5) * 9;
            for (let k = 0; k < 1 + Math.floor(rnd() * 3); k++) { const [px, pz] = at(u + rnd() * 1.4, v + rnd() * 1.4); if (!inPoly(px, pz, outline)) person(px, 0, pz, 'stand', null, WARM.clone().multiplyScalar(0.1), pick1(STAND_CALM)); }
          }
          for (const side of [-1, 1]) {
            // 주차장: 어두운 포장, 드문드문 등, 줄지어 선 차(셋째 줄마다 통로)
            x.fillStyle = '#181e2a';
            x.beginPath();
            x.moveTo(...at(80, side * 16));
            x.lineTo(...at(230, side * 16));
            x.lineTo(...at(230, side * 116));
            x.lineTo(...at(80, side * 116));
            x.fill();
            for (let u = 100; u < 230; u += 40) for (let v = 30; v < 116; v += 36) lamp(...at(u, side * v), ICE.clone().lerp(WHITE, 0.6), 0.6, 11);
            for (let v = 21, row = 0; v < 114; v += 6, row++) {
              if (row % 3 === 2) continue;
              for (let u = 84; u < 228; u += 2.9) {
                const [cx, cz] = at(u, side * v);
                if (rnd() < 0.4 || nearVenue(cx, cz, 30)) continue;
                add('solid', box(1.8, 1.35, 4.3).rotateY(Math.atan2(-dz, dx)).translate(cx, 0.6, cz), col(pick1(['#20242c', '#5c626c', '#101216', '#8a8f98', '#2a2f3a', '#3e434c', '#6a3a36']))); // 밤의 차는 어둡다 — 흰 차가 많으면 위에서 흰 점선 줄로 보인다
              }
            }
          }
        }
      }
      if (surround === 'park') {
        // 공원: 잔디마당을 두른 숲, 그 너머는 도시
        disk(radius + 200, '#0d1628');
        // 숲속 산책로를 따라 가로등이 띄엄띄엄(나무 사이로 새어 보인다)
        for (const [k, e] of [[1.2, 0.1], [1.42, -0.12], [1.65, 0.08]]) for (let a = 0; a < 6.283; a += 16 / (radius * k)) {
          if (Math.sin(a * 3 + k * 9) < -0.7) continue;
          const r = radius * k * (1 + e * Math.sin(a * 2 + k * 5));
          glow('city', center[0] + Math.sin(a) * r, 9, center[2] + Math.cos(a) * r, WARM.clone().lerp(WHITE, 0.5), 1.2);
        }
        cityDots(0, RS * 0.95, (px, pz) => !nearVenue(px + gu[0] * 48 + gv[0] * 48, pz + gu[1] * 48 + gv[1] * 48, 190)); // 숲 띠 바로 밖부터(중심 거리로 자르면 좁은 쪽에 빈 고리가 남는다)
      } else if (surround === 'resort') {
        // 리조트(영종도 인스파이어 쪽): 메인 무대 뒤로 호텔 탑 셋과 낮은 몰, 그 옆 유리 돔, 행사장 앞(아래쪽) 너머에 호수. 둘레는 듬성한 섬 마을.
        // 안내도에 방위가 없어 자리는 어림이다(사진 구도 — 잔디 언덕 너머로 호텔과 돔이 보인다)
        const m = stages.find((st) => st.role === 'main') ?? stages[0], bk = [-m.f[0], -m.f[1]], sd = [m.f[1], -m.f[0]];
        const back = (u, v) => [m.pos[0] + bk[0] * u + sd[0] * v, m.pos[1] + bk[1] * u + sd[1] * v];
        cityDots(radius + 220, RS * 0.9, (px, pz) => !nearVenue(px, pz, 220) && !lot(px, pz, 60), 0.35);
        const yaw = Math.atan2(sd[0], sd[1]) - Math.PI / 2;
        for (const [v, h] of [[-70, 92], [0, 104], [70, 88]]) tower(...back(178, v), 46, 20, h, yaw, 1.1);
        tower(...back(140, 0), 210, 50, 22, yaw, 0.8);
        for (let v = -90; v <= 90; v += 30) rides.push([...back(140, v), 27], [...back(178, v), 24]); // 건물 자리에는 나무를 심지 않는다
        // 호텔 외벽의 색 조명(2025 공식 야간 사진: 초록·청록): 밑에서 위로 쏜 투광등이 벽을 타고 올라가며 옅어진다. 창 불빛 위에 더해 그린다
        const wash = [];
        for (const [v, h, c] of [[-70, 92, '#19e0b8'], [0, 104, '#2fd6ff'], [70, 88, '#19e0b8']]) {
          const [wx, wz] = back(178, v), cc = col(c);
          wash.push(paint(new THREE.BoxGeometry(46.6, h, 20.6, 1, 16, 1).rotateY(yaw).translate(wx, h / 2, wz), (px, py) => cc.clone().multiplyScalar(0.45 * Math.exp(-py / 9) * (1 - py / h))));
          lamp(...back(167, v), cc.clone().lerp(WHITE, 0.3), 1.4, 12, false);
        }
        group.add(new THREE.Mesh(mergeGeometries(wash), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
        for (const w of wash) w.dispose();
        // 유리 돔: 반구, 안에서 켠 불이 위로 갈수록 옅어진다. 판 이음이 읽히게 판마다 밝기를 조금씩 달리 한다
        const dm = back(190, 175);
        let fi = 0;
        add('lit', new THREE.SphereGeometry(36, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(dm[0], 0, dm[1]),
          (x, y) => L1.clone().lerp(WHITE, 0.5).multiplyScalar((0.025 + 0.12 * clamp(1 - y / 36, 0, 1)) * (0.8 + 0.05 * ((Math.floor(fi++ / 3) * 7) % 5))));
        for (let i = 0; i < 10; i++) lamp(dm[0] + Math.sin(i * 0.628) * 44, dm[1] + Math.cos(i * 0.628) * 44, WHITE, 0.9, 10, false);
        for (let v = -130; v <= 130; v += 26) lamp(...back(150, v), WARM.clone().lerp(WHITE, 0.5), 1.0);
        // 호수: 행사장 앞쪽 테두리에서 70m 떨어진 물. 둘레 물가 산책로에 등
        const lc = m.at(0, Math.max(...outline.map(([px, pz]) => (px - m.pos[0]) * m.f[0] + (pz - m.pos[1]) * m.f[1])) + 230);
        lake = Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * Math.PI * 2, r = 1 + 0.12 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5); return [lc[0] + Math.sin(a) * 260 * r, lc[1] + Math.cos(a) * 150 * r]; });
        x.beginPath();
        for (const [px, pz] of lake) x.lineTo(px, pz);
        x.closePath();
        x.fillStyle = '#0a1426';
        x.fill();
        x.strokeStyle = 'rgba(120,150,200,0.16)';
        x.lineWidth = 5;
        x.stroke();
        lake.forEach(([px, pz], i) => { if (i % 2) return; const dl = Math.hypot(px - lc[0], pz - lc[1]); lamp(px + ((px - lc[0]) / dl) * 12, pz + ((pz - lc[1]) / dl) * 12, WARM.clone().lerp(WHITE, 0.45), 0.9); });
        const [wcv, wx] = canvas2d(512, 512);
        wx.setTransform(256 / RS, 0, 0, 256 / RS, ((RS - center[0]) * 256) / RS, ((RS - center[2]) * 256) / RS);
        wx.fillStyle = '#fff';
        wx.beginPath();
        for (const [px, pz] of lake) wx.lineTo(px, pz);
        wx.fill();
        waterTex = new THREE.CanvasTexture(wcv);
      } else if (surround === 'city') {
        cityDots(0, RS * 0.95, (px, pz) => !nearVenue(px + gu[0] * 48 + gv[0] * 48, pz + gu[1] * 48 + gv[1] * 48, 190) && !lot(px + gu[0] * 48 + gv[0] * 48, pz + gu[1] * 48 + gv[1] * 48, 70));
      } else {
        // 놀이공원: 산 쪽(무대 뒤)은 어둡고 앞쪽에만 주차장·길 불빛
        cityDots(radius + 60, RS * 0.9, (px, pz, r) => pz - center[2] > r * 0.25, 0.7);
        // 공원 안 시설(매표소·식당·놀이 시설 건물): 낮고 넓은 건물에 창 불빛, 지붕 가장자리를 두른 전구
        for (let i = 0; i < 34; i++) {
          const a = rnd() * 6.283, r = radius * 1.12 + rnd() * 250;
          let ox = center[0] + Math.sin(a) * r, oz = center[2] + Math.cos(a) * r;
          const bv = (ox - main.pos[0]) * main.f[0] + (oz - main.pos[1]) * main.f[1];
          if (bv < -20) { ox -= 2 * bv * main.f[0]; oz -= 2 * bv * main.f[1]; } // 무대 뒤는 산이다 — 무대 앞쪽으로 접는다
          if (nearVenue(ox, oz, 40)) continue;
          const w = 16 + rnd() * 26, d = 10 + rnd() * 14, h = 6 + rnd() * 9, yaw = rnd() * 3.14, c = pick1([WARM, WARM, L1, L2, WHITE]).clone().lerp(WHITE, 0.6);
          tower(ox, oz, w, d, h, yaw, 1.2);
          const cs = Math.cos(yaw), sn = Math.sin(yaw), corner = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [ox + u * cs + v * sn, oz - u * sn + v * cs]);
          // 앞면 처마에만 전구 한 줄(네 변을 두르면 위에서 빛나는 액자로 보였다)
          const [[ax, az], [bx, bz]] = [corner[2], corner[3]], n = Math.round(Math.hypot(bx - ax, bz - az) / 2.2);
          for (let j = 0; j <= n; j++) glow('city', ax + ((bx - ax) * j) / n, h - 0.4, az + ((bz - az) * j) / n, c, 0.45 + rnd() * 0.3);
          lamp(ox + sn * (d / 2 + 6), oz + cs * (d / 2 + 6), WARM.clone().lerp(WHITE, 0.5), 1.2, 13);
          // 밑동: 뒤쪽 마당에도 기둥 없는 등 하나 — 건물 앞뒤 땅에 빛이 떨어져 검은 땅 위에 떠 보이지 않는다
          lamp(ox - sn * (d / 2 + 5), oz - cs * (d / 2 + 5), WARM.clone().lerp(WHITE, 0.6), 0.7, 12, false);
        }
      }
    }
    const fade = x.createRadialGradient(center[0], center[2], RS * 0.55, center[0], center[2], RS);
    fade.addColorStop(0, 'rgba(4,7,16,0)');
    fade.addColorStop(1, 'rgba(4,7,16,1)');
    x.fillStyle = fade;
    x.fillRect(center[0] - RS, center[2] - RS, RS * 2, RS * 2);

    // 나무: 행사장 밖 띠(공원은 두꺼운 숲, 섬은 강가 띠, 도심·놀이공원은 드문드문)
    const band = { park: 170, river: radius * 0.13, city: 150, themepark: 120, resort: 140 }[surround] ?? 150;
    const want = { park: 1400, river: 520, city: 900, themepark: 800, resort: 900 }[surround] ?? 900, wantK = low ? 0.5 : 1; // 낮은 품질은 숲을 절반
    const span = radius + band + 20;
    for (let t = 0; t < want * 12 && trees.length / 3 < want * wantK; t++) {
      const px = center[0] + (rnd() * 2 - 1) * span * 1.25, pz = center[2] + (rnd() * 2 - 1) * span * 1.25;
      if (inPoly(px, pz, outline)) continue;
      const d = edgeDist(px, pz, outline);
      if (d < 4 || d > band || (surround === 'park' && rnd() < (d / band) ** 3)) continue;
      // 도심·놀이공원은 띠를 고르게 두르지 않고 무리 지어 선다
      if (surround !== 'park' && surround !== 'river' && Math.sin(px * 0.035 + 1) * Math.sin(pz * 0.041 + 2) + 0.5 * Math.sin((px + pz) * 0.09) < 0.05) continue;
      if (lot(px, pz, 6) || rides.some(([rx, rz, rr]) => Math.hypot(px - rx, pz - rz) < rr) || (lake && inPoly(px, pz, lake)) || (walk.length && edgeDist(px, pz, walk) < 8)) continue;
      trees.push(px, pz, surround === 'park' ? 3.2 + rnd() * 3.6 : 2.8 + rnd() * 2.4);
    }
    for (let i = 0; i < trees.length; i += 3) {
      shades.push([trees[i], trees[i + 1], trees[i + 2]]);
      if (!low) continue;
      // low 는 그림자가 없다 — 둘레 바닥에도 나무 밑 어둠을 그려 넣는다
      x.fillStyle = 'rgba(0,0,0,0.35)';
      x.beginPath();
      x.arc(trees[i] - moonDir.x * trees[i + 2] * 0.5, trees[i + 1] - moonDir.z * trees[i + 2] * 0.5, trees[i + 2] * 1.2, 0, Math.PI * 2);
      x.fill();
    }

    if (surround === 'city') {
      // 고층 건물: 격자 블록에 나란히 선 판 모양 동(아파트 단지)과 따로 선 높은 탑
      const B = 96;
      for (let t = 0, made = 0; t < 900 && made < 44; t++) {
        const i = Math.floor((rnd() * 2 - 1) * 14), j = Math.floor((rnd() * 2 - 1) * 14);
        const bx = center[0] + gu[0] * (i + 0.5) * B + gv[0] * (j + 0.5) * B, bz = center[2] + gu[1] * (i + 0.5) * B + gv[1] * (j + 0.5) * B;
        const r = Math.hypot(bx - center[0], bz - center[2]);
        if (nearVenue(bx, bz, 210) || lot(bx, bz, 60) || r > radius * 3.2 || rnd() < (r / (radius * 3.2)) ** 2) continue;
        made++;
        const cap = Math.min(100, edgeDist(bx, bz, outline) * 0.22);
        const turn = rnd() < 0.5, nt = 2 + Math.floor(rnd() * 3), h0 = Math.min(cap, 55 + rnd() * rnd() * 130);
        if (rnd() < 0.18) { tower(bx, bz, 30 + rnd() * 8, 30 + rnd() * 8, Math.min(cap, 150 + rnd() * 110), -grid + (turn ? Math.PI / 2 : 0)); continue; }
        for (let k = 0; k < nt; k++) {
          const o = (k - (nt - 1) / 2) * 26, [ox, oz] = turn ? [gu[0] * o, gu[1] * o] : [gv[0] * o, gv[1] * o];
          tower(bx + ox, bz + oz, 34 + rnd() * 22, 13 + rnd() * 4, h0 * (0.85 + rnd() * 0.3), -grid + (turn ? Math.PI / 2 : 0));
        }
      }
    }
    if (bs.length) {
      const merged = mergeGeometries(bs);
      for (const b of bs) b.dispose();
      // 건물 벽도 전체 보기에서는 달빛을 받는다(달 쪽 벽이 밝다). 창 불빛은 그대로 빛난다
      group.add(new THREE.Mesh(merged, dual(new THREE.MeshStandardMaterial({ map: win, vertexColors: true, roughness: 0.8, metalness: 0 }), 'vec3(0.1, 0.11, 0.13)', 'eyeC')));
    } else win.dispose();
    if (surround === 'river' || surround === 'themepark') {
      // 먼 산 윤곽(먼 띠). 뒤에 있는 먼 불빛은 가린다
      const R = Math.max(1500, radius * 7), H = surround === 'river' ? 330 : 260;
      const band2 = new THREE.Mesh(
        new THREE.CylinderGeometry(R, R, H, 96, 1, true),
        new THREE.MeshBasicMaterial({ map: ridgeTexture(rnd, 230), side: THREE.BackSide, alphaTest: 0.5, fog: false }),
      );
      band2.material.map.repeat.set(2, 1);
      band2.position.set(center[0], H / 2 - 5, center[2]);
      band2.renderOrder = -5;
      band2.userData.noAO = true;
      group.add(band2);
    }
    // 놀이기구(서울랜드·리조트가 같이 쓴다). 모두 행사장 바닥이나 둘레에 서서 달빛·그림자를 받고, 전구가 형상을 따라 빛난다
    // 관람차: 두 다리(A자) 위의 바퀴, 바큇살, 테두리에 매단 칸, 테두리 전구. yaw = 바퀴 면이 보는 쪽
    const wheel = (cx, cz, R, yaw, c) => {
      const M = new THREE.Matrix4().makeRotationY(yaw).setPosition(cx, 0, cz), hub = R + 3, steel = col('#262b33'); // 밤의 놀이기구는 어두운 강철 위에 점 전구
      add('solid', new THREE.TorusGeometry(R, 0.35, 5, 48).translate(0, hub, 0), steel, M);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        add('solid', box(0.18, R, 0.18).translate(0, R / 2, 0).rotateZ(a).translate(0, hub, 0), steel, M);
        add('solid', box(1.6, 1.8, 1.6).translate(Math.sin(a) * R, hub - Math.cos(a) * R - 1.4, 0), C.metal, M);
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('solid', box(0.4, hub * 1.04, 0.4).translate(0, -hub * 0.52, 0).rotateZ(sx * 0.32).rotateX(sz * 0.12).translate(0, hub, sz * 1.2), steel, M);
      const P = new THREE.Vector3();
      // 전구: 테두리에 띄엄띄엄, 바큇살 끝과 바퀴 가운데
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        P.set(Math.sin(a) * (R + 0.4), hub - Math.cos(a) * (R + 0.4), 0).applyMatrix4(M);
        glow('warm', P.x, P.y, P.z, i % 2 ? c : WHITE, 0.9);
      }
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        P.set(Math.sin(a) * R * 0.5, hub - Math.cos(a) * R * 0.5, 0.2).applyMatrix4(M);
        glow('warm', P.x, P.y, P.z, c, 0.6);
      }
      P.set(0, hub, 0.3).applyMatrix4(M);
      glow('warm', P.x, P.y, P.z, WHITE, 1.4);
      lamp(cx, cz, c.clone().lerp(WHITE, 0.5), 1.2, 14, false);
      rides.push([cx, cz, R * 0.4 + 4]);
    };
    // 롤러코스터: 오르내리는 닫힌 궤도(흰 강철 두 줄), 받침 기둥, 궤도를 따라 전구
    const coaster = (cx, cz, ca, h) => {
      const path = [];
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        path.push(new THREE.Vector3(cx + Math.cos(a) * ca * 0.7 + Math.sin(a * 2) * ca * 0.12, 5 + h * (0.5 + 0.5 * Math.sin(a * 3)) + (i < 10 ? i * 1.6 : 0), cz + Math.sin(a) * ca));
      }
      const curve = new THREE.CatmullRomCurve3(path, true), steel = col('#262b33');
      for (const o of [-0.6, 0.6]) add('solid', new THREE.TubeGeometry(curve, 320, 0.22, 5, true).translate(o, 0, 0), steel);
      for (let i = 0; i < 64; i++) {
        const q = curve.getPointAt(i / 64);
        if (i % 3 === 0) add('solid', box(0.5, q.y, 0.5).translate(q.x, q.y / 2, q.z), steel); // 받침은 성기게(촘촘하면 위에서 회색 격자로 보인다)
        if (i % 8 === 0) lamp(q.x, q.z, WHITE, 0.9, 12, false);
      }
      for (let i = 0; i < 44; i++) {
        const q = curve.getPointAt(i / 44);
        glow('warm', q.x, q.y + 0.6, q.z, i % 4 ? WHITE : L2, 0.8);
      }
      rides.push([cx, cz, ca + 4]);
    };
    if (surround === 'themepark') {
      // 서울랜드(2026 안내도·항공 사진): 무대 구역 왼쪽 아래 귀퉁이 밖에 롤러코스터, 공원 안에 나무 궤도 롤러코스터·관람차, 웰컴 스테이지 옆에 지구 모양 조형물.
      // 자리는 주 무대 틀(옆 u, 앞 v)로 적은 어림이다. 무대 뒤는 곧바로 숲 우거진 산
      const m = main, P = (u, v) => m.at(u, v);
      coaster(...P(-88, 158), 21, 12);
      coaster(...P(-72, 224), 22, 9);
      wheel(...P(44, 196), 15, -m.facingDeg * D2R + 0.5, L1.clone().lerp(WHITE, 0.4));
      // 지구 모양 조형물: 낮은 받침 위의 흰 지오데식 공. 바닥 등이 아래에서 비춰 아래가 밝고, 삼각 판마다 밝기가 조금씩 달라 판 이음이 읽힌다
      const gl = P(13, 265);
      let fi = 0;
      add('lit', new THREE.IcosahedronGeometry(13, 3).translate(gl[0], 15, gl[1]),
        (x, y) => WHITE.clone().multiplyScalar((0.05 + 0.34 * clamp((27 - y) / 24, 0, 1) ** 1.6) * (0.72 + 0.07 * ((Math.floor(fi++ / 3) * 7) % 5))));
      add('solid', new THREE.CylinderGeometry(9, 10.5, 3, 20).translate(gl[0], 1.5, gl[1]), C.metal);
      for (let i = 0; i < 6; i++) lamp(gl[0] + Math.sin(i * 1.047) * 17, gl[1] + Math.cos(i * 1.047) * 17, WHITE, 1.2, 12, false);
      rides.push([gl[0], gl[1], 18]);
      // 무대 뒤 산: 구역 뒤 30m 에서 솟아 150m 쯤에서 75m 높이, 옆과 먼 쪽으로 스러진다. 숲이 덮는다(나무는 이 높이에 선다)
      const ss = (a, b, t) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
      const W = 330, H = 75, hill = (u, v) => H * ss(30, 160, -v) * (1 - ss(300, 430, -v)) * (1 - ss(W * 0.55, W, Math.abs(u))) * (0.85 + 0.15 * Math.sin(u * 0.021 + 1.3));
      const fr = (x, z) => [(x - m.pos[0]) * m.s[0] + (z - m.pos[1]) * m.s[1], (x - m.pos[0]) * m.f[0] + (z - m.pos[1]) * m.f[1]];
      hillAt = (x, z) => hill(...fr(x, z));
      const hg = new THREE.PlaneGeometry(W * 2, 420, low ? 24 : 48, low ? 14 : 28).rotateX(-Math.PI / 2).translate(0, 0, -230), hp = hg.attributes.position;
      for (let i = 0; i < hp.count; i++) {
        const u = hp.getX(i), v = hp.getZ(i), [wx, wz] = m.at(u, v);
        hp.setXYZ(i, wx, hill(u, v), wz);
      }
      hg.computeVertexNormals();
      const hm = new THREE.Mesh(paint(hg, (x, y) => K.setRGB(0.004 + y * 0.0001, 0.008 + y * 0.0002, 0.008 + y * 0.0002).clone()), dual(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }), 'vec3(0.02, 0.035, 0.03)'));
      hm.receiveShadow = true; // 드리우지는 않는다(달이 산 뒤에 있으면 무대 구역이 통째로 그늘진다)
      group.add(hm);
      // 산을 덮는 숲(자리에서 나온 값으로 — 본 흐름의 난수를 건드리지 않는다)
      const gap = low ? 28 : 19; // 산 숲은 멀리서 덩어리로만 읽힌다 — 성기게 크게(삼각형 수를 행사장 숲만큼만)
      for (let u = -W; u < W; u += gap) for (let v = -40; v > -420; v -= gap) {
        const j = hash(u, v), uu = u + (j - 0.5) * gap, vv = v + (hash(v, u) - 0.5) * gap;
        if (hill(uu, vv) < 4) continue;
        const [wx, wz] = m.at(uu, vv);
        if (!inPoly(wx, wz, outline)) trees.push(wx, wz, 4.2 + 3.4 * j);
      }
    }
    if (surround === 'resort') {
      // 리조트 안 관람차(공식 소개의 '놀이기구' — 자리는 어림): 원형 광장과 입구 사이 빈 잔디
      const pl = areas.find(({ s }) => s.zoneId === 'gate')?.s.center;
      if (pl) wheel(pl[0] - 52, pl[2] + 4, 14, 0.4, L2.clone().lerp(WHITE, 0.4));
    }
  }
  if (!(await step(0.5))) return bail();

  // ---- 바닥: 바탕 그림(풀·흙·길) × 빛 그림(무대 빛·웅덩이) × 잔결 ----
  const detail = detailTexture(rnd);
  // over(전체 보기 빛 그림)가 있으면 카메라가 높이 뜰수록 바닥을 매끈한 남청색으로 바꾸고 빛 그림을 over 로 갈아 쓴다 — 눈높이 시야의 바닥은 그대로다
  // 바닥 재질(행사장 바닥과 둘레 바닥이 같이 쓴다): 표준 재질에 두 얼굴을 얹는다.
  //   눈높이 — 구운 빛 그대로(바탕 그림 × 빛 그림 × 잔결). 전과 같다
  //   전체 보기 — 실제 조명과 그림자를 받는 면. 행사장 바닥(over 가 있다)은 매끈한 한 색 + 그려 넣은 작은 빛(over: 가로등 점·구역 테두리·길),
  //               둘레 바닥은 바탕 그림이 그대로 면의 색이 되고 그 절반은 스스로 빛난다(그려 넣은 가로등·도시 빛이 그늘에서도 남게)
  // 물대포를 쏘는 물 축제(S2O)의 젖는 바닥: 메인 무대 앞 [가운데 x, z, 반지름]. 반사는 젖은 바닥이나 물이 있는 곳만 그린다
  const wetAt = model.id === 's2o' ? new THREE.Vector3(main.pos[0] + main.f[0] * main.width * 0.7, main.pos[1] + main.f[1] * main.width * 0.7, main.width * 0.75) : null;
  const mir = wetAt || (!low && surround === 'river') ? createMirror(0.34, low ? 2 : 4) : null; // 리조트 호수와 low 의 강은 처음 보이는 전체 보기에서 켜도 그림이 같아 뺐다
  const groundMat = (map, light, gain, amb, wet = 0, mask = null, over = null, water = null) => {
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0, transparent: !!mask });
    m.uniforms = { light: { value: light }, detail: { value: detail }, gain: { value: gain }, amb: { value: amb }, wet: { value: wet }, mask: { value: mask }, over: { value: over }, water: { value: water }, lum0: { value: 1 }, wetAt: { value: wetAt }, ...mir?.uniforms }; // dispose 가 여기 든 그림까지 버린다
    const puddle = mir && wetAt && over, shine = mir && (water || puddle); // shine 이 열쇠에 들어야 한다 — 물은 있고 반사는 없는 리조트에서 강으로 바꿀 때 옛 셰이더를 물려받지 않게
    m.customProgramCacheKey = () => `ground${!!mask}${!!over}${!!water}${!!shine}`;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, m.uniforms, { nearHi, fxP: { value: fxP }, fxC: { value: fxC } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D light, detail, mask, over, water; uniform float gain, wet, nearHi, lum0; uniform vec3 amb, fxC; uniform vec4 fxP; uniform vec3 wetAt; varying vec3 vW;' + (shine ? MIRROR_GLSL : ''))
        .replace('#include <map_fragment>', `
        vec3 alb = texture2D(map, vMapUv).rgb, li = texture2D(light, vMapUv).rgb;
        vec3 fd = fxP.xyz - vW; // 순간 효과의 빛(눈높이 얼굴 — 전체 보기는 같은 자리의 점광이 낸다)
        li += fxC * min(4.0, fxP.w * fxP.w / (dot(fd, fd) + 0.02 * fxP.w * fxP.w)) * 0.06 * clamp(fd.y / length(fd) * 4.0, 0.0, 1.0);
        float fine = texture2D(detail, vW.xz * 0.31).r;
        // 큰 얼룩은 크기가 다른 두 겹을 엇갈려 겹친다(한 겹이면 되풀이가 점 격자로 보인다)
        float blot = texture2D(detail, vW.xz * 0.0137).g + texture2D(detail, vW.zx * 0.0071 + 0.37).g;
        // 눈높이: 색 조명 아래서도 바닥이 빛 색으로 살아나게 바탕색을 조금 빼고 비춘다
        vec3 eyeC = (0.45 + 1.1 * fine) * (0.85 + 0.3 * blot) * (alb * amb + mix(alb, vec3(dot(alb, vec3(0.3, 0.5, 0.2))), 0.65) * li * gain);
        eyeC += li * li * wet * (0.25 + 1.6 * blot * fine);
        eyeC *= mix(0.12, 1.0, smoothstep(4.0, 30.0, distance(vW, cameraPosition))); // 눈 가까운 발치는 앞사람 몸에 가려 어둡다
        ${puddle ? `// 물대포에 젖은 포장: 낮은 자리마다 물이 얇게 고여 무대가 또렷이 비치고, 나머지 젖은 바닥은 거칠어 불빛이 길게 번질 뿐이다
        if (cameraPosition.y < ${OV_HI}.0) {
        float damp = 1.0 - smoothstep(0.6, 1.0, distance(vW.xz, wetAt.xy) / wetAt.z);
        float pool = smoothstep(0.0, 0.09, texture2D(detail, vW.xz * 0.06).g * 0.6 + texture2D(detail, vW.zx * 0.021 + 0.4).g * 0.4 + (texture2D(detail, vW.zx * 0.17).g + texture2D(detail, vW.xz * 0.47).g - 0.2) * 0.45 - 0.1) * damp; // 잔 얼룩을 섞어 가장자리를 흩는다
        vec2 rip = vec2(texture2D(detail, vW.xz * 0.9).g, texture2D(detail, vW.zx * 0.9 + 0.3).g) - 0.2;
        float fres = min(1.0, 2.0 * (0.04 + 0.96 * pow(1.0 - normalize(cameraPosition - vW).y, 5.0)));
        eyeC = eyeC * (1.0 - 0.25 * damp - 0.4 * pool) + fres * mix(mirror(rip * 0.1, 0.16, 3.0) * 0.3 * damp * (0.5 + fine), mirror(rip * vec2(0.03, 0.06), 0.03, 0.5) * 0.55, pool);
        }` : ''}
        ${over
    ? `// 잔디는 깎은 자국(7m 띠)이 큰 얼룩에 묻혀 겨우 보이게, 포장 바닥은 큰 얼룩만
        float grain = wet > 0.5 ? 0.86 + 0.14 * blot : (0.93 + 0.14 * smoothstep(-0.3, 0.3, sin(dot(vW.xz, vec2(0.83, 0.56)) * 0.45))) * (0.82 + 0.18 * blot);
        // 바탕 그림의 밝기(맨 잔디·맨 포장 = 1): 밟아 난 길은 밝고 빽빽이 선 자리 발밑은 어둡다. 달빛 아래 남색 면에도 옅게, 등 빛 아래서는 그대로 드러난다
        float rel = dot(alb, vec3(0.3, 0.5, 0.2)) / lum0;
        diffuseColor.rgb = vec3(0.028, 0.044, 0.096) * grain * mix(1.0, rel, 0.6); // 달빛을 받는 바닥(밤의 포장·잔디는 어둡다)
        // 등이 비춘 자리는 바탕의 제 색이 조금 살아난다(잔디는 푸르게, 길은 흙빛으로)
        vec3 glowC = texture2D(over, vMapUv).rgb * mix(vec3(rel), alb / lum0, 0.35) * grain * (0.8 + 0.4 * fine);`
    : `// 울타리 밖은 거의 검다 — 그려 넣은 불빛만 남는다
        diffuseColor.rgb = min(alb * 2.0, vec3(0.3)) * (0.4 + 0.12 * blot);
        vec3 glowC = alb * (0.1 + 1.0 * smoothstep(0.04, 0.25, max(alb.r, max(alb.g, alb.b)))) + vec3(0.0, 0.001, 0.0045);`}
        ${water ? `// 물: 어둡고 매끄러운 면 — 달빛과 무대 빛이 잔물결에 부서져 띠로 비친다
        float wat = texture2D(water, vMapUv).r * ${OVER};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.004, 0.012, 0.03), wat);
        glowC *= 1.0 - 0.35 * wat;
        ${shine ? `// 건너편 불빛이 물결에 부서져 길게 비친다. 점으로 그린 등은 실제 등보다 훨씬 어두워 그만큼(26배) 키운다
        vec2 rip = vec2(texture2D(detail, vW.xz * vec2(0.07, 0.19)).g, texture2D(detail, vW.zx * vec2(0.16, 0.06) + 0.3).g) - 0.2;
        glowC += wat * 26.0 * mirror(rip * vec2(0.04, 0.1), 0.14, 1.0) * (0.04 + 0.96 * pow(1.0 - normalize(cameraPosition - vW).y, 5.0));` : ''}` : ''}
        ${mask ? `vec4 mk = texture2D(mask, vMapUv);
        diffuseColor.a = mk.r;
        diffuseColor.rgb *= min(1.0, mk.g / max(mk.r, 0.05)); // 그림자가 없는 low 에서 그려 넣은 나무·천막 밑 어둠(high 는 g = r 이라 1)
        diffuseColor.rgb *= 1.0 + (1.0 - min(1.0, mk.b / max(mk.r, 0.05))) * vec3(2.6, 1.9, 0.6); // 사람이 많이 다녀 닳은 자국은 흙빛으로 조금 밝다` : ''}`)
        .replace('#include <opaque_fragment>', `outgoingLight = mix(eyeC, (outgoingLight + glowC) * ${NEAR}, ${OVER});\n#include <opaque_fragment>`);
      if (water) sh.fragmentShader = sh.fragmentShader
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.4, wat);')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 wob = vec2(texture2D(detail, vW.xz * vec2(0.07, 0.19)).g, texture2D(detail, vW.zx * vec2(0.16, 0.06) + 0.3).g) - 0.5; // 잔물결(몇 m 크기, 한쪽으로 길쭉하게)
        normal = normalize(normal + (viewMatrix * vec4(wob.x, 0.0, wob.y, 0.0)).xyz * 0.55 * wat);`)
        // 하늘빛이 비친 옅은 윤기: 비스듬히 볼수록, 잔물결을 따라
        .replace('outgoingLight = mix(eyeC,', 'glowC += wat * vec3(0.004, 0.014, 0.045) * (0.5 + 1.5 * pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 2.0));\noutgoingLight = mix(eyeC,');
    };
    return m;
  };
  const margin = 48;
  const x0 = gx0 - margin, z0 = gz0 - margin, L = Math.max(gx1 - gx0, gz1 - gz0) + margin * 2;
  {
    const S = 2048, k = S / L; // 2048 을 넘기지 않는다(GPU 메모리)
    const [cv, x] = canvas2d(S, S);
    x.setTransform(k, 0, 0, k, -x0 * k, -z0 * k);
    const path = (poly) => { x.beginPath(); poly.forEach(([px, pz], i) => (i ? x.lineTo(px, pz) : x.moveTo(px, pz))); x.closePath(); };
    const blotch = (px, pz, rx, rz, fill) => { x.fillStyle = fill; x.beginPath(); x.ellipse(px, pz, rx, rz, rnd() * 3, 0, Math.PI * 2); x.fill(); };
    x.fillStyle = grass ? '#2a5230' : '#3a4150';
    x.fillRect(x0, z0, L, L);
    if (grass) {
      // 풀: 크고 작은 얼룩, 마른 자리
      for (let i = 0; i < 900; i++) blotch(x0 + rnd() * L, z0 + rnd() * L, 4 + rnd() * 22, 3 + rnd() * 14, pick1(['rgba(60,120,66,0.09)', 'rgba(14,36,20,0.12)', 'rgba(90,112,56,0.08)', 'rgba(20,48,28,0.12)']));
      for (let i = 0; i < (low ? 8000 : 24000); i++) {
        x.fillStyle = pick1(['rgba(78,140,80,0.25)', 'rgba(12,30,18,0.3)', 'rgba(120,124,70,0.16)']);
        x.fillRect(x0 + rnd() * L, z0 + rnd() * L, 0.3 + rnd() * 1.2, 0.3 + rnd() * 0.7);
      }
    } else {
      // 포장: 놀이공원 광장의 판석 — 폭이 다른 줄(1.2~4m)마다 길이가 다른 판(1.5~6m)이 엇갈려 놓이고 판마다 밝기가 조금 다르다.
      // 줄눈은 아주 옅다(고른 격자로 그으면 위에서 바둑판으로 읽혔다). 난수는 따로 — 본 흐름을 건드리지 않는다
      const prnd = random(model.id.length * 131 + 7);
      for (let v = z0, row = 0; v < z0 + L; row++) {
        const h = 1.2 + prnd() * prnd() * 2.8;
        for (let u = x0 - prnd() * 4; u < x0 + L; ) {
          const w = 1.5 + prnd() * 4.5, t = Math.round(prnd() * 18 - 9);
          x.fillStyle = t > 0 ? `rgba(80,88,104,${t * 0.006})` : `rgba(6,8,12,${-t * 0.008})`;
          x.fillRect(u + 0.06, v + 0.06, w - 0.12, h - 0.12);
          u += w;
        }
        v += h;
      }
      for (let i = 0; i < 700; i++) blotch(x0 + rnd() * L, z0 + rnd() * L, 2 + rnd() * 12, 1.5 + rnd() * 7, pick1(['rgba(8,9,13,0.1)', 'rgba(60,66,82,0.1)', 'rgba(10,12,18,0.12)']));
    }
    // 길: 입구·먹거리·쉼터에서 무대 앞으로 밟아 난 길(가운데가 닳았다)
    const hub = [center[0], center[2]], paths = []; // paths: 전체 보기 빛 그림에 다시 그을 길 곡선
    x.lineCap = x.lineJoin = 'round';
    for (const [w, a] of [[11, 0.22], [6.5, 0.4], [3, 0.35]]) {
      x.strokeStyle = grass ? `rgba(110,98,70,${a})` : `rgba(88,94,110,${a})`;
      x.lineWidth = w;
      for (const { s, st } of areas) {
        if (!['gate', 'food', 'md', 'etc', 'toilet'].includes(s.zoneId)) continue;
        const to = st ? st.at(st.width * 0.75, st.width * 0.55) : hub;
        const cq = [(hub[0] + s.center[0] + to[0]) / 3, (hub[1] + s.center[2] + to[1]) / 3];
        x.beginPath();
        x.moveTo(s.center[0], s.center[2]);
        x.quadraticCurveTo(...cq, ...to);
        x.stroke();
        if (w !== 11) continue;
        paths.push([s.center[0], s.center[2], ...cq, ...to]);
        // 길가 등: 길을 따라 양쪽으로 번갈아
        const len = Math.hypot(to[0] - s.center[0], to[1] - s.center[2]);
        for (let d = 12, i = 0; d < len - 8; d += 17, i++) {
          const t = d / len, o = i % 2 ? 5 : -5;
          const qx = (1 - t) ** 2 * s.center[0] + 2 * t * (1 - t) * cq[0] + t * t * to[0] + (o * (to[1] - s.center[2])) / len;
          const qz = (1 - t) ** 2 * s.center[2] + 2 * t * (1 - t) * cq[1] + t * t * to[1] - (o * (to[0] - s.center[0])) / len;
          if (!inPoly(qx, qz, outline) || blocked(qx, qz) || areas.some(({ poly }) => inPoly(qx, qz, poly) || edgeDist(qx, qz, poly) < 3)) continue;
          // 길가 등: 기둥에서 길 쪽으로 뻗은 팔 끝의 등. 등마다 세기가 조금씩 다르고 가끔 흐린 등이 있다(전구가 낡았다)
          const hx = qx - (o * 0.18 * (to[1] - s.center[2])) / len, hz = qz + (o * 0.18 * (to[0] - s.center[0])) / len, hv = hash(qx, qz);
          const tone = WARM.clone().lerp(WHITE, 0.35 + 0.25 * hv), lk = hv < 0.08 ? 0.35 : 0.8 + 0.4 * hv;
          add('solid', new THREE.CylinderGeometry(0.06, 0.09, 4.2, 5).translate(qx, 2.1, qz), C.metal);
          add('solid', strip(qx, qz, hx, hz, 4.2, 0.07), C.metal);
          glow('warm', hx, 4.1, hz, tone, 1.1 * lk);
          pools.push([hx, hz, 9, tone, 0.15 * lk, true]); // 길 하나에 등이 줄지어 서서 웅덩이가 이어지면 굵은 빛 띠가 된다 — 하나하나는 옅게
          lamps.push([hx, hz, 4.2, tone, 0.08 * lk, 0, 0, 1]);
          masts.push([hx, hz, 9 * Math.sqrt(lk)]);
        }
      }
    }
    // 잔디 위 동선 매트: 큰길 가운데에 깐 밝은 회색 플라스틱 판(2.4m 폭, 판 이음이 2m 마다) — 등 빛 아래서 길이 밝게 읽힌다
    if (grass) {
      x.lineCap = 'butt';
      x.lineWidth = 2.4;
      x.setLineDash([1.9, 0.12]);
      x.strokeStyle = 'rgba(150,152,146,0.32)';
      for (const [ax, az, qx, qz, bx, bz] of paths) { x.beginPath(); x.moveTo(ax, az); x.quadraticCurveTo(qx, qz, bx, bz); x.stroke(); }
      x.setLineDash([]);
      x.lineCap = 'round';
    }
    // 밟힌 자국: 서는 구역은 흙빛으로 닳았다(무대 앞일수록 더). 그 밖의 구역은 아주 조금 밝게만
    for (const { s, poly, st } of areas) {
      path(poly);
      if (s.zoneId === 'standing' && grass) {
        x.save();
        x.clip();
        const [ax0, az0, ax1, az1] = bbox(poly);
        x.fillStyle = 'rgba(18,16,12,0.45)'; // 빽빽이 선 사람들 발밑은 어둡다
        x.fillRect(ax0, az0, ax1 - ax0, az1 - az0);
        for (let i = 0; i < polyArea(poly) / 8; i++) {
          const px = ax0 + rnd() * (ax1 - ax0), pz = az0 + rnd() * (az1 - az0);
          const near = st ? Math.exp(-Math.hypot(px - st.pos[0], pz - st.pos[1]) / st.width) : 0.3;
          blotch(px, pz, 1.5 + rnd() * 5, 1 + rnd() * 3.5, rnd() < 0.3 + near * 0.6 ? 'rgba(120,104,72,0.22)' : 'rgba(34,70,40,0.25)');
        }
        x.restore();
      } else {
        x.fillStyle = 'rgba(190,215,255,0.045)';
        x.fill();
      }
    }
    const albedo = texture(cv);
    albedo.anisotropy = 16;

    if (!(await step(0.55))) return bail();
    // 빛 그림: 무대 빛(사람 색과 같은 식)을 낮은 해상도로 굽고 웅덩이를 더한다
    const N = 384, [lc, lx] = canvas2d(1024, 1024), [sc0, sx0] = canvas2d(N, N);
    const img = sx0.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const l = stageLight(x0 + ((i + 0.5) / N) * L, z0 + ((j + 0.5) / N) * L), o = (j * N + i) * 4;
      for (let q = 0; q < 3; q++) img.data[o + q] = 255 * clamp(l[q] * 0.5, 0, 1) ** (1 / 2.2);
      img.data[o + 3] = 255;
    }
    sx0.putImageData(img, 0, 0);
    lx.drawImage(sc0, 0, 0, 1024, 1024);
    lx.setTransform(1024 / L, 0, 0, 1024 / L, (-x0 * 1024) / L, (-z0 * 1024) / L);
    lx.globalCompositeOperation = 'lighter';
    ledFloor(lx);
    for (const [px, pz, r, c, a] of pools) {
      const gr = lx.createRadialGradient(px, pz, 0, px, pz, r);
      gr.addColorStop(0, css(c, a));
      gr.addColorStop(0.4, css(c, a * 0.4));
      gr.addColorStop(1, css(c, 0));
      lx.fillStyle = gr;
      lx.fillRect(px - r, pz - r, r * 2, r * 2);
    }
    // 무대 바로 앞: 흰빛이 섞인 밝은 띠, 옆 화면 밑의 번짐
    for (const st of stages) {
      lx.save();
      lx.translate(...st.at(0, 3));
      lx.rotate(-st.facingDeg * D2R);
      lx.scale(1, 0.45);
      const gr = lx.createRadialGradient(0, 0, 0, 0, 0, st.width * 0.75);
      gr.addColorStop(0, css(st.hue.clone().lerp(WHITE, 0.5), 0.8 * st.power));
      gr.addColorStop(1, css(st.hue, 0));
      lx.fillStyle = gr;
      lx.fillRect(-st.width, -st.width, st.width * 2, st.width * 2);
      lx.restore();
    }
    // ---- 빈 터를 채우는 것들(실제 행사장에 있는 것): 울타리 · 입구 줄 칸막이 · 화장실 줄 · 푸드트럭 · 깃발 기둥 · 조명 탑. 모두 달빛과 그림자를 받는다 ----
    // 난수는 따로 쓴다 — 본 흐름의 난수를 쓰면 이 뒤에 정해지는 것(나무 모양 등)이 달라진다
    {
      const keep = rnd;
      rnd = random(model.id.length * 977 + 5);
      const FESTOON = col('#ff8420'); // 전구 줄은 파란 바닥 위에서 희게 뜨지 않게 짙은 주황
      const free = (px, pz, m = 3) => inPoly(px, pz, outline) && !blocked(px, pz) && !rides.some(([rx, rz, rr]) => Math.hypot(px - rx, pz - rz) < rr + m) && !areas.some(({ poly }) => inPoly(px, pz, poly) || edgeDist(px, pz, poly) < m);
      const out = ({ s }) => { const dl = Math.hypot(s.center[0] - center[0], s.center[2] - center[2]) || 1; return [(s.center[0] - center[0]) / dl, (s.center[2] - center[2]) / dl]; };
      const gateAreas = areas.filter(({ s }) => s.zoneId === 'gate');
      // 푸드트럭 한 대: 몸통·운전석·차양·불 켠 창구, 창구 앞 손님. M 의 앞(+Z)이 창구
      const truck = (M, px, pz) => {
        add('solid', box(5.4, 2.4, 2.3).translate(-0.6, 1.6, 0), col(pick1(['#8d939c', '#59616f', '#7b6f60'])), M);
        add('solid', box(1.7, 1.8, 2.1).translate(3.0, 1.3, 0), C.metal, M);
        add('cloth', box(3.4, 0.08, 1.3).rotateX(0.25).translate(-0.6, 2.7, 1.7), col('#aab4c8').multiplyScalar(0.2), M);
        add('lit', new THREE.PlaneGeometry(3.0, 0.9).translate(-0.6, 2.0, 1.16), WARM.clone().lerp(WHITE, 0.3).multiplyScalar(0.9), M);
        V.set(-0.6, 2.4, 1.9).applyMatrix4(M);
        glow('warm', V.x, V.y, V.z, WARM, 1.2);
        pools.push([V.x, V.z, 5, WARM, 0.35]);
        shades.push([px, pz, 2.8, true]);
        for (let i = 0; i < 3; i++) { V.set(-2 + rnd() * 3, 0, 2.6 + rnd() * 2.5).applyMatrix4(M); person(V.x, 0, V.z, 'stand', null, WARM.clone().multiplyScalar(0.16)); }
      };
      // 울타리: 행사장 변을 따라 철망 판. 입구에서 밖으로 나가는 길 앞은 비운다
      outline.forEach(([ax, az], i) => {
        const [bx, bz] = outline[(i + 1) % outline.length], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 6));
        for (let k = 0; k < n; k++) {
          const px = ax + ((bx - ax) * (k + 0.5)) / n, pz = az + ((bz - az) * (k + 0.5)) / n;
          if (gateAreas.some((ga) => { const [dx, dz] = out(ga), ex = px - ga.s.center[0], ez = pz - ga.s.center[2]; return ex * dx + ez * dz > -8 && Math.abs(ez * dx - ex * dz) < 11; })) continue;
          add('solid', box(len / n, 1.9, 0.08).rotateY(Math.atan2(-(bz - az), bx - ax)).translate(px, 0.95, pz), C.fence);
        }
      });
      for (const ga of gateAreas) {
        // 입구 밖: 줄 서는 칸막이 여섯 줄과 줄 선 사람
        const [dx, dz] = out(ga), [gx, , gz] = ga.s.center, yaw = Math.atan2(dx, dz);
        for (let j = -3; j <= 3; j++) add('solid', box(0.08, 1.05, 11).rotateY(yaw).translate(gx + dx * 14 - dz * j * 1.7, 0.52, gz + dz * 14 + dx * j * 1.7), C.rail);
        for (let i = 0; i < 26; i++) { const j = Math.floor(rnd() * 6) - 2.5, u = 9 + rnd() * 10; person(gx + dx * u - dz * j * 1.7, 0, gz + dz * u + dx * j * 1.7, 'stand', null, null, pick1(STAND_CALM)); }
      }
      for (const { s, poly } of areas) {
        if (s.zoneId === 'toilet') {
          // 화장실 줄: 행사장 안쪽으로 한 줄
          const [dx, dz] = out({ s }), r = Math.sqrt(polyArea(poly)) / 2 + 1.5;
          for (let i = 0; i < 9; i++) { const px = s.center[0] - dx * (r + i * 0.9) + (rnd() - 0.5) * 0.4, pz = s.center[2] - dz * (r + i * 0.9) + (rnd() - 0.5) * 0.4; if (free(px, pz, 0.5)) person(px, 0, pz, 'stand', null, null, pick1(STAND_CALM)); }
        } else if (s.zoneId === 'food') {
          // 푸드트럭: 먹거리 구역 둘레의 빈 터에, 창구가 구역을 보게
          const R = Math.sqrt(polyArea(poly)) / 2 + 12, a0 = rnd() * 6.28;
          for (let k = 0, made = 0; k < 12 && made < 5; k++) {
            const a = a0 + (k / 12) * 6.283, px = s.center[0] + Math.sin(a) * R, pz = s.center[2] + Math.cos(a) * R;
            if (!free(px, pz, 5) || edgeDist(px, pz, outline) < 6 || shades.some(([qx, qz, , truck]) => truck && Math.hypot(qx - px, qz - pz) < 10)) continue;
            truck(new THREE.Matrix4().makeRotationY(a + Math.PI).setPosition(px, 0, pz), px, pz); // 앞(+Z)이 구역 쪽
            made++;
          }
        } else if (s.zoneId === 'standing') {
          // 조명 탑: 스탠딩 구역의 무대에서 먼 두 모서리 바깥에, 무대를 보는 등
          const st = stageById[g.areas[s.id]?.stage];
          if (!st) continue;
          const far = poly.map(([px, pz]) => [(px - st.pos[0]) * st.f[0] + (pz - st.pos[1]) * st.f[1], px, pz]).sort((a, b) => b[0] - a[0]).slice(0, 2);
          for (const [, cx, cz] of far) {
            const dl = Math.hypot(cx - s.center[0], cz - s.center[2]) || 1, px = cx + ((cx - s.center[0]) / dl) * 4, pz = cz + ((cz - s.center[2]) / dl) * 4;
            if (!free(px, pz, 1.5)) continue;
            const M = new THREE.Matrix4().makeRotationY(Math.atan2(st.look[0] - px, st.look[2] - pz)).setPosition(px, 0, pz);
            add('truss', trussBox(1.1, 11, 1.1).translate(0, 5.5, 0), C.metal, M);
            add('solid', box(2.4, 0.9, 0.6).translate(0, 11.4, 0), C.black, M);
            add('lit', new THREE.PlaneGeometry(2.0, 0.5).translate(0, 11.4, 0.31), st.hue.clone().lerp(WHITE, 0.6).multiplyScalar(2.2), M);
            glow('fix', px, 11.4, pz, st.hue.clone().lerp(WHITE, 0.6), 0.9);
            shades.push([px, pz, 1.5]);
            masts.push([px, pz, 30]);
            lamps.push([px, pz, 6, st.hue.clone().lerp(WHITE, 0.6), 0.05, 0, 0, 1]); // 무대를 보는 등이라 발밑에는 새는 빛만
          }
        }
      }
      // 조명 탑(발전기 달린 이동식): 사람이 다니는 곳만 밝힌다 — 밟아 난 길가와 먹거리·굿즈·화장실·입구·쉼터 둘레에, 서로 35m 넘게 띄워.
      // 탑마다 높이·색이 조금씩 다르고, 등 네 개를 단 판이 길·시설 쪽으로 기울어 웅덩이가 그쪽으로 길게 떨어진다. 머리의 불빛은 전체 보기에서만 그린다
      const route = []; // 길 위의 점
      for (const [ax, az, qx, qz, bx, bz] of paths) for (let t = 0; t <= 1; t += 0.04) route.push([(1 - t) ** 2 * ax + 2 * t * (1 - t) * qx + t * t * bx, (1 - t) ** 2 * az + 2 * t * (1 - t) * qz + t * t * bz]);
      // 넓은 빈 터: 구역·길에서 떨어진 큰 빈 땅마다 실제 행사장에 있는 것 하나 — 푸드트럭 줄(처마 전구 줄), 간이 화장실 줄, 쉼터(긴 탁자·전구 줄).
      // 놀이공원 안은 행사 시설 대신 공원 그대로의 나무 덩이. 놓은 자리는 rides 에 적어 아래 조명 탑·깃발이 피한다
      {
        const [fx0, fz0, fx1, fz1] = bbox(outline), Q = 44;
        let made = 0;
        for (let gx = fx0 + Q / 2; gx < fx1; gx += Q) for (let gz = fz0 + Q / 2; gz < fz1; gz += Q) {
          const px = gx + (rnd() - 0.5) * 14, pz = gz + (rnd() - 0.5) * 14;
          if (made >= 14 || !free(px, pz, 16) || edgeDist(px, pz, outline) < 14 || route.some(([rx, rz]) => Math.hypot(rx - px, rz - pz) < 12)) continue;
          // 무리의 긴 쪽은 가장 가까운 길과 나란히
          let near = null, bd = Infinity;
          for (const [rx, rz] of route) { const d = Math.hypot(rx - px, rz - pz); if (d < bd) { bd = d; near = [rx, rz]; } }
          const yaw = near ? Math.atan2(near[0] - px, near[1] - pz) : rnd() * 6.28, M = new THREE.Matrix4().makeRotationY(yaw).setPosition(px, 0, pz); // 앞(+Z)이 길 쪽
          const kind = surround === 'themepark' ? 3 : Math.floor(hash(px, pz) * 3);
          made++;
          rides.push([px, pz, 14]);
          if (kind === 0) {
            // 푸드트럭 넷이 길을 보고 한 줄, 그 앞에 처마 전구 줄
            for (let i = 0; i < 4; i++) { const T = new THREE.Matrix4().makeTranslation((i - 1.5) * 7.2, 0, 0).premultiply(M); truck(T, px, pz); }
            const P0 = new THREE.Vector3(-14, 0, 3.2).applyMatrix4(M), P1 = new THREE.Vector3(14, 0, 3.2).applyMatrix4(M);
            string(P0.x, P0.z, P1.x, P1.z, 3.6, 0.35);
            festoons.push([P0.x, P0.z, P1.x, P1.z]);
          } else if (kind === 1) {
            // 간이 화장실 열 칸 한 줄과 줄 선 사람, 끝에 등 하나
            for (let i = 0; i < 10; i++) {
              add('solid', box(1.2, 2.3, 1.25).translate((i - 4.5) * 1.35, 1.15, 0), col(i % 5 === 4 ? '#5b6270' : '#2c4a78'), M);
              add('solid', box(1.3, 0.08, 1.35).translate((i - 4.5) * 1.35, 2.34, 0), col('#8a93a3'), M);
            }
            for (let i = 0; i < 12; i++) { V.set(-6 + i * 1.1 + (rnd() - 0.5) * 0.4, 0, 1.6 + (rnd() - 0.5) * 0.6).applyMatrix4(M); person(V.x, 0, V.z, 'stand', null, null, pick1(STAND_CALM)); }
            V.set(7.6, 0, 0.8).applyMatrix4(M);
            add('solid', new THREE.CylinderGeometry(0.06, 0.09, 4.2, 5).translate(V.x, 2.1, V.z), C.metal);
            glow('warm', V.x, 4.2, V.z, ICE.clone().lerp(WHITE, 0.6), 1.1);
            lamps.push([V.x, V.z, 4.2, ICE.clone().lerp(WHITE, 0.6), 0.08, 0, 0, 1]);
            pools.push([V.x, V.z, 7, WHITE, 0.3, true]);
            shades.push([px, pz, 6]);
          } else if (kind === 2) {
            // 쉼터: 긴 탁자(의자 둘) 여섯과 그 위를 가로지르는 전구 줄 둘, 앉은 사람
            for (let i = 0; i < 6; i++) {
              const u = ((i % 3) - 1) * 6, v = (Math.floor(i / 3) - 0.5) * 5;
              add('solid', box(2.4, 0.06, 0.8).translate(u, 0.76, v), C.table, M);
              for (const o of [-0.7, 0.7]) add('solid', box(2.4, 0.05, 0.3).translate(u, 0.45, v + o), C.table, M);
              for (const o of [-0.7, 0.7]) if (rnd() < 0.7) { V.set(u + (rnd() - 0.5) * 1.8, 0, v + o).applyMatrix4(M); person(V.x, 0, V.z, 'sit', null, WARM.clone().multiplyScalar(0.12)); }
            }
            for (const v of [-2.5, 2.5]) {
              const P0 = new THREE.Vector3(-10, 0, v).applyMatrix4(M), P1 = new THREE.Vector3(10, 0, v).applyMatrix4(M);
              for (const P of [P0, P1]) add('solid', new THREE.CylinderGeometry(0.05, 0.07, 4, 5).translate(P.x, 2, P.z), C.metal);
              string(P0.x, P0.z, P1.x, P1.z, 3.9, 0.5);
              festoons.push([P0.x, P0.z, P1.x, P1.z]);
            }
            pools.push([px, pz, 10, WARM, 0.3]);
          } else {
            // 공원 안 나무 덩이(놀이공원 길가의 숲)
            for (let i = 0; i < 9; i++) { const a = rnd() * 6.28, r = rnd() * 12; trees.push(px + Math.sin(a) * r, pz + Math.cos(a) * r, 2.6 + rnd() * 2.4); }
          }
        }
        // 좁은 틈: 큰 시설이 들어가지 않는 길 사이 바닥에 작은 것을 흩는다 — 둘러앉은 무리와 돗자리, 쓰레기통·분리수거대 묶음, 깃발 기둥 셋
        const SQ = 16;
        let small = 0;
        for (let gx = fx0 + SQ / 2; gx < fx1; gx += SQ) for (let gz = fz0 + SQ / 2; gz < fz1; gz += SQ) {
          const hv = hash(gx, gz), px = gx + (hash(gz, gx) - 0.5) * 8, pz = gz + (hv - 0.5) * 8;
          if (small >= 40 || surround === 'themepark' || hv > 0.55 || !free(px, pz, 4) || edgeDist(px, pz, outline) < 8 || route.some(([rx, rz]) => Math.hypot(rx - px, rz - pz) < 4)) continue;
          small++;
          rides.push([px, pz, 4]);
          const kind = Math.floor(hash(px, pz) * 3), yaw = hv * 6.28;
          if (kind === 0) {
            // 둘러앉은 무리(5~8명)와 그 밑 돗자리 둘 — 돗자리는 채도 낮은 색
            const n = 5 + Math.floor(hash(pz, px) * 4);
            for (let i = 0; i < 2; i++) mats.push(px + Math.sin(yaw + i * 2) * 0.8, pz + Math.cos(yaw + i * 2) * 0.8, 1.5, 1.5, yaw + i, 0.16 + 0.05 * i, 0.15, 0.13 - 0.03 * i);
            for (let i = 0; i < n; i++) { const a = yaw + (i / n) * 6.283; person(px + Math.sin(a) * 1.5, 0, pz + Math.cos(a) * 1.5, 'sit', null, WARM.clone().multiplyScalar(0.05)); }
          } else if (kind === 1) {
            // 쓰레기통·분리수거대: 색 통 넷과 뒤 판
            const M = new THREE.Matrix4().makeRotationY(yaw).setPosition(px, 0, pz);
            ['#2f4f7a', '#3d6a3f', '#8a7a3a', '#4a4f58'].forEach((c, i) => add('solid', box(0.7, 1.0, 0.7).translate((i - 1.5) * 0.8, 0.5, 0), col(c), M));
            add('solid', box(3.4, 1.6, 0.06).translate(0, 0.8, -0.45), C.rail, M);
          } else {
            // 깃발 기둥 셋: 무대 색 천
            for (let i = 0; i < 3; i++) {
              const qx = px + Math.cos(yaw) * (i - 1) * 3, qz = pz - Math.sin(yaw) * (i - 1) * 3;
              add('solid', new THREE.CylinderGeometry(0.04, 0.06, 6, 5).translate(qx, 3, qz), C.metal);
              add('solid', box(0.8, 2.6, 0.05).translate(0.45, 4.5, 0).rotateY(yaw).translate(qx, 0, qz), (i % 2 ? main.hue2 : main.hue).clone().lerp(WHITE, 0.25).multiplyScalar(0.45));
            }
          }
        }
      }
      const towers = [];
      const [bx0, bz0, bx1, bz1] = bbox(outline);
      // 두 번 돈다: 먼저 길가·시설 둘레, 다음에 그래도 60m 안에 등이 하나도 없는 빈 잔디(넓은 터가 통째로 검지 않게 — 더 띄엄띄엄, 가까운 구역 쪽으로)
      for (const pass of [0, 1]) for (let gx = bx0 + 15; gx < bx1; gx += 30) for (let gz = bz0 + 15; gz < bz1; gz += 30) {
        const px = gx + (rnd() - 0.5) * 20, pz = gz + (rnd() - 0.5) * 20;
        if (!free(px, pz, 6) || edgeDist(px, pz, outline) < 12 || towers.some(([qx, qz]) => Math.hypot(qx - px, qz - pz) < (pass ? 55 : 35))) continue;
        // 비출 곳: 가장 가까운 길 점, 없으면 가까운 시설
        let aim = null, best = 20;
        if (pass) {
          if (lamps.some(([qx, qz, h]) => h > 4 && Math.hypot(qx - px, qz - pz) < 60)) continue;
          best = Infinity;
          for (const { s } of areas) { const d = Math.hypot(s.center[0] - px, s.center[2] - pz); if (d < best) { best = d; aim = [s.center[0], s.center[2]]; } }
        } else {
          for (const [rx, rz] of route) { const d = Math.hypot(rx - px, rz - pz); if (d < best) { best = d; aim = [rx, rz]; } }
          if (!aim) for (const { s, poly } of areas) { const d = edgeDist(px, pz, poly); if (d < (s.viewable ? 12 : 18) && d < best + 10) { best = d; aim = [s.center[0], s.center[2]]; } } // 시설 둘레, 구역 바깥 가장자리
        }
        if (!aim) continue;
        towers.push([px, pz]);
        const hv = hash(px, pz), h = 7.5 + 2.5 * hv, al = Math.hypot(aim[0] - px, aim[1] - pz) || 1, ax = (aim[0] - px) / al, az = (aim[1] - pz) / al;
        const M = new THREE.Matrix4().makeRotationY(Math.atan2(ax, az)).setPosition(px, 0, pz); // 앞(+Z)이 비출 쪽
        add('solid', box(1.3, 1.1, 2.4).translate(0, 0.75, -0.6), col('#3a4048'), M); // 발전기 수레
        add('solid', new THREE.CylinderGeometry(0.08, 0.12, h, 5).translate(0, h / 2, 0), C.metal, M);
        add('solid', box(1.5, 0.06, 0.06).translate(0, h - 0.15, 0), C.metal, M);
        for (const [u, v] of [[-0.5, 0], [0.5, 0], [-0.5, -0.45], [0.5, -0.45]]) add('solid', box(0.42, 0.36, 0.14).rotateX(0.6).translate(u, h + v, 0.08), C.black, M);
        const c = ICE.clone().lerp(WHITE, 0.55 + 0.35 * hash(pz, px)), k = 0.1 + 0.08 * hv;
        V.set(0, h - 0.2, 0.2).applyMatrix4(M);
        glow('festoon', V.x, V.y, V.z, c, 3);
        lamps.push([px + ax * h * 0.5, pz + az * h * 0.5, h, c, k, ax, az, 1.7]);
        masts.push([px + ax * h * 0.6, pz + az * h * 0.6, h * 2.4]);
        shades.push([px, pz, 1.2]);
      }
      // 깃발 기둥: 밟아 난 길을 따라 한 줄로. 깃발 천은 무대 색 둘
      paths.forEach(([ax, az, qx, qz, bx, bz], k) => {
        const len = Math.hypot(qx - ax, qz - az) + Math.hypot(bx - qx, bz - qz);
        let prev = null;
        for (let d = 16, i = 0; d < len - 14; d += 22, i++) {
          const t = d / len, u = 1 - t, tx = 2 * u * (qx - ax) + 2 * t * (bx - qx), tz = 2 * u * (qz - az) + 2 * t * (bz - qz), tl = Math.hypot(tx, tz) || 1, o = 6;
          const px = u * u * ax + 2 * u * t * qx + t * t * bx - (tz / tl) * o, pz = u * u * az + 2 * u * t * qz + t * t * bz + (tx / tl) * o;
          if (!free(px, pz, 1)) { prev = null; continue; }
          add('solid', new THREE.CylinderGeometry(0.05, 0.07, 7, 5).translate(px, 3.5, pz), C.metal);
          // 전구 줄: 기둥에서 기둥으로 길을 가로질러 처진다(전체 보기에서만 그린다 — 눈높이 그림은 그대로 둔다)
          if (prev) {
            const n = Math.round(Math.hypot(px - prev[0], pz - prev[1]) / 1.5);
            for (let j = 1; j < n; j++) glow('festoon', prev[0] + ((px - prev[0]) * j) / n, 6.8 - (6 * j * (n - j)) / (n * n), prev[1] + ((pz - prev[1]) * j) / n, FESTOON);
            festoons.push([...prev, px, pz]);
          }
          prev = [px, pz];
          add('solid', box(0.9, 3.2, 0.05).translate(0.5, 5.2, 0).rotateY(Math.atan2(-tz, tx)).translate(px, 0, pz), ((i + k) % 2 ? main.hue2 : main.hue).clone().lerp(WHITE, 0.25).multiplyScalar(0.45));
        }
      });
      rnd = keep;
    }
    // 전체 보기의 바닥 빛 지도: 울타리 안을 채운 남색 빛 · 조명 탑의 넓은 웅덩이 · 고를 수 있는 구역의 파란 채움 · 전구 줄과 가로등 발밑의 빛.
    // 무대 앞을 밝히는 것은 그림이 아니라 스포트 조명이다
    const [oc, ox] = canvas2d(1024, 1024);
    ox.fillRect(0, 0, 1024, 1024);
    ox.setTransform(1024 / L, 0, 0, 1024 / L, (-x0 * 1024) / L, (-z0 * 1024) / L);
    ox.lineCap = ox.lineJoin = 'round';
    // 울타리 안 바닥은 남색 빛이 옅게 차 있다
    ox.beginPath();
    outline.forEach(([px, pz], i) => (i ? ox.lineTo(px, pz) : ox.moveTo(px, pz)));
    ox.closePath();
    ox.fillStyle = 'rgb(4,9,26)'; // 등 빛이 닿지 않는 자리와 웅덩이의 차이가 읽히게 옅게
    ox.fill();
    ox.globalCompositeOperation = 'lighter';
    // 등마다 바닥에 떨어진 빛: 높이 h 의 등 밑에서 r 만큼 떨어진 바닥이 받는 빛은 (1 + (r/h)²)^-1.5 — 등 바로 밑이 가장 밝고 높이의 세 배쯤에서 스러진다.
    // 이 그림은 바닥이 받는 빛이고, 바닥 셰이더가 잔디·길의 바탕색을 곱해 그린다(웅덩이 안에서 깎은 줄무늬와 길이 드러난다)
    // 선형 값으로 더한 뒤 한 번에 옮긴다(캔버스 그라데이션은 sRGB 로 섞이고 더해져 웅덩이 끝이 원판처럼 잘려 보였다). 꼬리는 높이의 네 배에서 0 으로 닫는다
    {
      const S = 1024, acc = new Float32Array(S * S * 3), px2m = L / S;
      for (const [n, [px, pz, h, c, k, ax, az, st]] of lamps.entries()) {
        if (n % 40 === 0 && !(await step(0.6))) return bail();
        const R = h * 4, ex = R * Math.max(st, 1);
        const i0 = Math.max(0, Math.floor((px - ex - x0) / px2m)), i1 = Math.min(S - 1, Math.ceil((px + ex - x0) / px2m));
        const j0 = Math.max(0, Math.floor((pz - ex - z0) / px2m)), j1 = Math.min(S - 1, Math.ceil((pz + ex - z0) / px2m));
        const dx = ax || 1, dz = az;
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const wx = x0 + (i + 0.5) * px2m - px, wz = z0 + (j + 0.5) * px2m - pz;
          const qq = ((wx * dx + wz * dz) / st) ** 2 + (wz * dx - wx * dz) ** 2, q = Math.sqrt(qq) / h;
          if (q >= 4) continue;
          const e = k * (1 + q * q) ** -1.5 * (1 - (q / 4) ** 2) ** 2, o = (j * S + i) * 3;
          acc[o] += c.r * e; acc[o + 1] += c.g * e; acc[o + 2] += c.b * e;
        }
      }
      const [pc, pxc] = canvas2d(S, S), pimg = pxc.createImageData(S, S);
      for (let i = 0, n = S * S; i < n; i++) {
        if (i % (n / 4) === 0 && !(await step(0.65))) return bail();
        for (let q = 0; q < 3; q++) pimg.data[i * 4 + q] = 255 * Math.min(1, acc[i * 3 + q]) ** (1 / 2.2);
        pimg.data[i * 4 + 3] = 255;
      }
      pxc.putImageData(pimg, 0, 0);
      ox.save();
      ox.setTransform(1, 0, 0, 1, 0, 0);
      ox.drawImage(pc, 0, 0);
      ox.restore();
    }
    // 바리케이드 띠 등이 바로 아래 바닥에 떨군 빛: 띠를 따라 양옆 몇 m 로 옅게 번진다(구역을 칠한 채움이 아니라 띠 등의 빛)
    ledFloor(ox);
    // 울타리 쪽으로 스르르 어두워지고 밖은 검다(겹쳐 그은 선이 쌓여 흐려진다)
    ox.globalCompositeOperation = 'source-over';
    ox.beginPath();
    outline.forEach(([px, pz], i) => (i ? ox.lineTo(px, pz) : ox.moveTo(px, pz)));
    ox.closePath();
    ox.strokeStyle = 'rgba(0,0,0,0.2)';
    for (let w = 56; w >= 8; w -= 8) { ox.lineWidth = w; ox.stroke(); }
    ox.globalCompositeOperation = 'lighter';
    // 전구 줄 밑으로 번진 따뜻한 빛 — 전구가 한 픽셀이어도 줄이 빛의 선으로 읽힌다
    ox.strokeStyle = 'rgb(6,3,0)'; // 옅게 세 겹(파란 바닥에 주황을 세게 더하면 회보라 띠가 된다)
    ox.lineCap = 'butt'; // 이음매가 겹쳐 덩어리로 밝아지지 않게
    for (const w of [10, 6, 3]) {
      ox.lineWidth = w;
      for (const [ax, az, bx, bz] of festoons) { ox.beginPath(); ox.moveTo(ax, az); ox.lineTo(bx, bz); ox.stroke(); }
    }
    for (const [px, pz, r0, c, a, isLamp] of pools) {
      if (isLamp) continue; // 등은 위에서 그렸다
      const r = Math.min(r0, 6), cw = c.clone().lerp(WHITE, 0.3).multiplyScalar(0.3), gr = ox.createRadialGradient(px, pz, 0, px, pz, r);
      gr.addColorStop(0, css(cw, Math.min(1, a * 2.2)));
      gr.addColorStop(0.3, css(cw, Math.min(1, a * 2.2) * 0.4));
      gr.addColorStop(1, css(cw, 0));
      ox.fillStyle = gr;
      ox.fillRect(px - r, pz - r, r * 2, r * 2);
    }
    // 가림 그림: 굽은 가장자리 안은 1, 밖으로 30m 에 걸쳐 0 으로(겹쳐 그은 선이 쌓여 흐려진다) — 바닥이 판으로 잘리지 않고 어둠으로 스며든다
    const [mc, mx] = canvas2d(512, 512);
    mx.fillRect(0, 0, 512, 512);
    mx.setTransform(512 / L, 0, 0, 512 / L, (-x0 * 512) / L, (-z0 * 512) / L);
    mx.lineJoin = 'round';
    mx.beginPath();
    edge.forEach(([px, pz], i) => (i ? mx.lineTo(px, pz) : mx.moveTo(px, pz)));
    mx.closePath();
    mx.fillStyle = '#fff';
    mx.fill();
    mx.strokeStyle = 'rgba(255,255,255,0.14)';
    for (let w = 60; w >= 4; w -= 4) { mx.lineWidth = w; mx.stroke(); }
    mx.globalCompositeOperation = 'multiply';
    // 닳은 자국(b 채널에만): 밟아 난 길과 무대 앞
    mx.lineCap = 'round';
    for (const [w, c] of [[20, 'rgb(255,255,228)'], [9, 'rgb(255,255,205)']]) {
      mx.strokeStyle = c;
      mx.lineWidth = w;
      for (const [ax, az, qx, qz, bx, bz] of paths) { mx.beginPath(); mx.moveTo(ax, az); mx.quadraticCurveTo(qx, qz, bx, bz); mx.stroke(); }
    }
    mx.fillStyle = 'rgb(255,255,205)';
    for (const { s, poly } of areas) {
      if (s.zoneId !== 'standing') continue;
      mx.beginPath();
      poly.forEach(([px, pz], i) => (i ? mx.lineTo(px, pz) : mx.moveTo(px, pz)));
      mx.fill();
    }
    // low 는 그림자가 없다 — 나무·천막 밑에 옅은 어둠을 g 채널에만 그려 넣는다(달 반대쪽으로 조금 밀어서)
    for (const [px, pz, r] of low ? shades : []) {
      const cx = px - moonDir.x * r * 0.5, cz = pz - moonDir.z * r * 0.5, gr = mx.createRadialGradient(cx, cz, r * 0.3, cx, cz, r * 1.5);
      gr.addColorStop(0, 'rgb(255,140,255)');
      gr.addColorStop(1, 'rgb(255,255,255)');
      mx.fillStyle = gr;
      mx.fillRect(cx - r * 1.5, cz - r * 1.5, r * 3, r * 3);
    }
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(L, L).rotateX(-Math.PI / 2).translate(x0 + L / 2, 0, z0 + L / 2),
      groundMat(albedo, texture(lc), grass ? 10 : 6, new THREE.Color(0.26, 0.32, 0.5), grass ? 0 : 1.6, new THREE.CanvasTexture(mc), texture(oc)),
    );
    const a0 = col(grass ? '#2a5230' : '#3a4150'); // 바탕 그림의 맨바닥 색(위에서 칠한 첫 색)
    ground.material.uniforms.lum0.value = 0.3 * a0.r + 0.5 * a0.g + 0.2 * a0.b;
    ground.renderOrder = -1; // 반투명 가장자리가 불빛·빛줄기보다 먼저 그려지게
    ground.receiveShadow = true;
    ground.onBeforeRender = (renderer, scene, cam) => {
      vh.value = renderer.getRenderTarget()?.height ?? renderer.domElement.height;
      // 달빛과 스포트는 전체 보기에서만(다음 프레임부터 반영된다). 무대 안의 빛은 전체 보기에서 더 세게 — 앞 트러스와 지붕 밑면이 무대 색을 받아 몸체가 덩어리로 읽힌다
      const ov = overAt(cam.position.y);
      moon.intensity = MOON * ov;
      for (const l of spots) l.intensity = l.userData.full * ov;
      inner.forEach((l, i) => { l.intensity = stages[i].width ** 2 * 0.1 * (1 + 1.2 * ov); });
    };
    group.add(ground);

    const plane = new THREE.Mesh(new THREE.CircleGeometry(RS, 64).rotateX(-Math.PI / 2), groundMat(texture(scv), albedo, 0, new THREE.Color(1, 1, 1), 0, null, null, waterTex));
    plane.position.set(center[0], -0.15, center[2]);
    plane.receiveShadow = true;
    group.add(plane);
  }
  if (!(await step(0.7))) return bail();

  // ---- 하늘: 채도 있는 밤 파랑, 지평선 쪽이 뿌옇다. 별 조금 ----
  {
    const [c, x] = canvas2d(4, 512);
    const gr = x.createLinearGradient(0, 0, 0, 512);
    [[0, '#02040f'], [0.22, '#04102e'], [0.38, '#08225c'], [0.47, '#14397f'], [0.497, '#2c5598'], [0.505, '#0c1830'], [0.56, '#05080f'], [1, '#05080f']]
      .forEach(([t, h]) => gr.addColorStop(t, h));
    x.fillStyle = gr;
    x.fillRect(0, 0, 4, 512);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(7000, 32, 24), new THREE.MeshBasicMaterial({ map: texture(c), side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.position.set(center[0], 0, center[2]);
    sky.renderOrder = -10;
    sky.userData.noAO = true;
    if (wetAt) mir?.seen(sky); // 물에는 불빛만 — 하늘빛은 바닥 셰이더의 윤기가 낸다
    group.add(sky);
    const srnd = random(7);
    for (let i = 0; i < 220; i++) {
      const a = srnd() * Math.PI * 2, e = 0.12 + Math.asin(srnd()) * 0.95;
      glow('city', center[0] + Math.cos(e) * Math.sin(a) * 6500, Math.sin(e) * 6500, center[2] + Math.cos(e) * Math.cos(a) * 6500, ICE.clone().lerp(WHITE, 0.6), 0.25 + srnd() * 0.5);
    }
  }

  // ---- 덩어리 메시 ----
  const mats3 = {
    solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.15 }),
    lit: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    cloth: dual(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 }), 'vec3(0.4, 0.42, 0.46)', 'vec3(0.07, 0.04, 0.014)'), // 전체 보기: 달빛을 받는 흰 천 + 안에서 비치는 따뜻한 빛
    truss: new THREE.MeshStandardMaterial({ vertexColors: true, map: trussTexture(), alphaTest: 0.3, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.5 }),
  };
  // 검은 무대 구조물과 금속 트러스는 빛을 받아도 검다 — 전체 보기에서만 바탕색을 조금 올리고 금속성을 빼 윗면·빛 쪽 면이 읽히게 한다(눈높이는 그대로)
  mats3.solid.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb += vec3(0.07, 0.08, 0.1) * ${OVER};`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - ${OVER};`);
  };
  // 은색 트러스: 쇠는 둘레를 비춰야 쇠로 보이는데 눈높이에는 비칠 둘레가 없어 밤하늘에 묻혔다 — 줄지어 매달린 찬 등 · 더운 등이 스치는 자리를 바로 셈해 얹는다. 등은 위에 있으니 낮은 쇠(무대 밑 버팀 · 조정실 다리)는 검은 채로 둔다(환경 그림을 쓰면 셰이더를 더 짓는다)
  const metal = mats3.solid.onBeforeCompile;
  mats3.truss.onBeforeCompile = (sh) => {
    metal(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `vec3 rf = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
      outgoingLight += 3.0 * (1.0 - ${OVER}) * smoothstep(6.0, 11.0, cameraPosition.y - (vec4(vViewPosition, 0.0) * viewMatrix).y) * diffuseColor.rgb * mix(vec3(0.55, 0.65, 1.0), vec3(1.0, 0.85, 0.7), 0.5 + 0.5 * sin(6.0 * atan(rf.z, rf.x))) * (0.35 + exp(-3.0 * rf.y * rf.y));
      #include <opaque_fragment>`);
  };
  const [tcv, tx] = canvas2d(2048, Math.min(2048, ROW * rows));
  tx.scale(1, tcv.height / (ROW * rows)); // 무대가 다섯 이상이면 줄을 눌러 2048 안에 넣는다(글자 줄 높이만 줄어든다)
  aspects[stages.length] ??= [4, 1];
  let sig = signage;
  drawScreenText(tx, stages, aspects, sig);
  const textTex = texture(tcv);
  // LED 화면: 움직이는 바탕(무늬 0 가운데 — 퍼지는 빛살과 고리, 1 기둥 — 오르내리는 막대, 2 옆 — 흐르는 빗금, 3 간판, 4 EDM 벽, 5·6 록 가운데·옆 — 공연 중계) 위에 글자, LED 알갱이
  mats3.screen = shaderMat({
    uniforms: { map: { value: textTex }, time, calm: { value: reducedMotion ? 1 : 0 } }, // calm: 움직임 줄이기 — 영상은 느리게 흐르고 박자에 번쩍이지 않는다
    vertex: `
      attribute vec4 aux; attribute vec3 color; attribute vec3 tint2;
      varying vec2 vUv; varying vec4 vAux; varying vec3 vA; varying vec3 vB;
      void main() {
        vUv = uv; vAux = aux; vA = color; vB = tint2;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragment: `
      uniform sampler2D map; uniform float time, calm;
      varying vec2 vUv; varying vec4 vAux; varying vec3 vA; varying vec3 vB;
      float hash1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
      float sdBox(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
      // 사람 윤곽 거리(원점 = 어깨 가운데, s = 어깨 반폭): 머리 · 목 · 비탈진 어깨 · 몸 · 다리
      float body(vec2 p, float s) {
        p /= s;
        float d = min(length(p - vec2(0.0, 0.74)) - 0.38, sdBox(p - vec2(0.0, 0.3), vec2(0.17, 0.2)));
        d = min(d, (length((p + vec2(0.0, 0.1)) / vec2(0.8, 0.4)) - 1.0) * 0.4);
        return min(d, min(sdBox(p - vec2(0.0, -1.0), vec2(0.74, 0.9)) - 0.05, sdBox(p - vec2(0.0, -2.4), vec2(0.5, 0.6)))) * s;
      }
      // 윤곽 안을 빛 방향대로 칠한다: 머리는 공, 몸은 세운 원통으로 본 법선에 key 빛(l 쪽에서 옴) + 위 가장자리에 뒤에서 오는 테 빛(rc)
      vec3 lit(vec2 p, float s, float d, vec3 cloth, vec3 key, vec3 l, vec3 rc) {
        vec2 h = (p - vec2(0.0, 0.74 * s)) / (0.38 * s);
        bool head = dot(h, h) < 1.0;
        vec3 n = head ? vec3(h, sqrt(max(0.0, 1.0 - dot(h, h)))) : vec3(clamp(p.x / s, -0.95, 0.95), 0.0, sqrt(max(0.0, 1.0 - min(0.9, p.x * p.x / (s * s)))));
        vec3 alb = head ? vec3(0.02) : cloth; // 화면 속 사람은 무대 빛을 등진 실루엣 — 얼굴을 칠하지 않는다
        float rw = head ? dot(h, vec2(0.6, 0.8)) + 0.1 : n.x * 0.6 + p.y / s * 0.8; // 테 빛은 뒤 오른쪽 위에서 — 그쪽 가장자리만 밝다
        return alb * (0.05 + key * max(dot(n, l), 0.0)) + rc * smoothstep(-max(0.07 * s, 2.0 * fwidth(d)), 0.0, d) * clamp(rw, 0.0, 1.0); // 테는 멀리서도 두 화소 이상 — 작은 사람도 하나하나 떨어져 읽힌다
      }
      // 록 무대 중계 카메라: 16박마다 컷이 바뀐다 — 0 가수 가까이(뒤 무대 빛에 테가 선 실루엣) · 1 무대 전경(트러스 조명 줄, 밴드 넷, 앞 관객 뒤통수) · 2 무대에서 본 관객(빛줄기가 넘어가는 연무 앞 실루엣)
      // 옆 화면(세로)은 늘 가수 가까이 — 넓은 컷을 세로로 자르면 가장자리에 잘린 사람이 걸린다
      vec3 rockCam(vec2 p, float asp, float side, float beat, float calm) {
        float t = beat / 16.0, shot = side > 0.5 ? 0.0 : mod(floor(t), 3.0);
        vec2 q = vec2((p.x - 0.5) * asp, p.y);
        q = (q - vec2(0.0, 0.5)) * (1.0 - 0.08 * fract(t)) + vec2(0.0, 0.5); // 컷 안에서 천천히 다가간다
        q += 0.004 * vec2(sin(beat * 0.61), sin(beat * 0.83)) * (1.0 - calm); // 어깨에 멘 카메라의 흔들림
        float kick = mix(0.85 + 0.3 * pow(1.0 - fract(beat), 4.0), 1.0, calm);
        vec3 warm = vec3(1.0, 0.85, 0.68), col;
        if (shot < 0.5) {
          float x0 = asp > 1.2 ? -0.3 : 0.0, s = 0.4; // 화면 아래 1/4 은 관객 머리에 가리니 위로 잡는다
          vec2 b = vec2(x0 + 0.3, 1.2);
          float rays = pow(abs(sin(atan(q.x - b.x, b.y - q.y) * 9.0 + 0.4 * sin(beat * 0.1))), 20.0) * smoothstep(0.1, 1.0, q.y);
          col = vA * (0.05 + 0.6 * exp(-length(q - vec2(x0 + 0.22, 0.82)) * 2.6)) * kick + vB * rays * 0.45;
          vec2 o = q - vec2(x0, 0.36);
          float d = body(o, s), aa = fwidth(d) + 1e-4;
          col = mix(col, lit(o, s, d, vec3(0.025, 0.025, 0.03), warm * 0.3, normalize(vec3(-0.5, 0.35, 0.8)), (vA * 1.2 + 0.15) * kick), smoothstep(aa, -aa, d));
          // 손에 쥔 마이크
          float dm = min(length(o - vec2(0.14, 0.53) * s) - 0.08 * s, sdBox(o - vec2(0.18, 0.28) * s, vec2(0.045, 0.22) * s));
          col = mix(col, vec3(0.015), smoothstep(aa, -aa, dm));
        } else if (shot < 1.5) {
          col = vA * (0.02 + 0.14 * smoothstep(0.15, 0.9, q.y));
          for (int k = -1; k <= 1; k++) { // 트러스 조명이 무대로 내리꽂는 빛줄기(박자에 따라 천천히 기운다)
            float i = floor(q.x * 3.0 + 0.5) + float(k), dy = 0.88 - q.y, lx = (q.x - i / 3.0 - sin(i * 2.3 + beat * 0.2) * 0.18 * dy) / (0.012 + dy * 0.07);
            col += mix(vA, vB, mod(abs(i), 2.0)) * exp(-lx * lx) * step(0.0, dy) * (0.25 + 0.5 * dy) * kick;
          }
          float lx = fract(q.x * 7.0) - 0.5;
          col += mix(warm, vB, step(0.5, fract(floor(q.x * 7.0) * 0.5))) * exp(-(lx * lx / 49.0 + (q.y - 0.9) * (q.y - 0.9)) * 6000.0) * 3.0; // 트러스 등 렌즈
          col = mix(col, vec3(0.012) + vA * 0.25 * exp(-abs(q.y - 0.32) * 150.0), step(q.y, 0.32)); // 무대 바닥과 앞 턱(아래 1/4 은 관객 머리에 가린다)
          for (int k = 0; k < 4; k++) { // 밴드: 드럼(가수 오른쪽 뒤 단 위 상반신) → 드럼 단 · 큰북 → 기타 · 가수 · 베이스
            float s = k == 0 ? 0.065 : 0.085;
            vec2 o = q - (k == 0 ? vec2(0.4, 0.55) : vec2(k == 2 ? -0.12 : (float(k) - 2.0) * 0.8, 0.32 + 3.0 * s));
            float d = body(o, s);
            if (k != 2 && k != 0) { // 기타 · 베이스: 허리에 비스듬히 멘 몸통과 넥
              vec2 g = mat2(0.87, 0.5, -0.5, 0.87) * (o - vec2(0.1, -1.25) * s);
              d = min(d, min((length(g / vec2(0.75, 0.5)) - s) * 0.5, sdBox(g - vec2(-1.6, 0.0) * s, vec2(1.1, 0.09) * s)));
            }
            float aa = fwidth(d) + 1e-4;
            col = mix(col, lit(o, s, d, vec3(0.06), warm * 0.35, normalize(vec3(0.0, 0.5, 0.85)), vB * 0.8 * kick), smoothstep(aa, -aa, d));
            if (k == 0) col = mix(col, vec3(0.01) + vA * 0.3 * smoothstep(0.01, 0.0, abs(q.y - 0.44)), smoothstep(aa, -aa, min(sdBox(q - vec2(0.4, 0.38), vec2(0.3, 0.06)), length(q - vec2(0.4, 0.49)) - 0.05)));
          }
          for (int k = -1; k <= 1; k++) { // 앞 관객 뒤통수(무대 빛이 머리 위 테로만 닿는다), 몇은 손을 든다
            float c = floor(q.x * 6.0) + float(k), hs = hash1(c);
            vec2 o = q - vec2((c + 0.5) / 6.0 + (hs - 0.5) * 0.06, 0.1 + hs * 0.04);
            float d = body(o, 0.1);
            if (hs > 0.55) d = min(d, sdBox(vec2(o.x - 0.1 - 0.03 * o.y, o.y - 0.18 - 0.03 * sin(beat * 1.5708 + c)), vec2(0.016, 0.12)));
            float aa = fwidth(d) + 1e-4;
            col = mix(col, vec3(0.006) + vA * 0.5 * kick * smoothstep(-0.012, 0.0, d) * step(0.06, o.y), smoothstep(aa, -aa, d));
          }
        } else {
          col = vA * (0.03 + 0.3 * exp(-abs(q.y - 0.72) * 5.0)) * kick + vB * 0.3 * pow(abs(sin(atan(q.x, q.y + 0.3) * 5.0 + beat * 0.05)), 30.0) * smoothstep(0.3, 0.9, q.y); // 관객 뒤 연무와 머리 위로 지나가는 빛줄기
          for (int j = 0; j < 6; j++) { // 먼 줄부터 그린다
            float fj = float(j), s0 = 0.035 * (1.0 + fj * 0.75), w = s0 * 1.9, ph = hash1(fj * 3.1) * w; // 줄마다 어긋나게, 줄도 물결지게 — 좌석처럼 늘어서지 않는다
            float y = 0.6 - fj * 0.11 + 0.025 * sin(q.x * 4.0 + fj * 1.7);
            for (int k = -1; k <= 1; k++) {
              float c = floor((q.x - ph) / w) + float(k), hs = hash1(c + fj * 17.0), s = s0 * (0.8 + 0.4 * fract(hs * 13.0));
              vec2 o = q - vec2((c + 0.5) * w + ph + (hs - 0.5) * w * 0.7, y + (fract(hs * 5.3) - 0.5) * s0 * 2.5);
              float d = body(o, s);
              float da = j > 2 && hs > 0.75 ? sdBox(vec2(o.x + (hs > 0.87 ? 1.0 : -1.0) * (0.8 * s + 0.3 * (o.y - 1.4 * s)), o.y - 1.4 * s - 0.3 * s * sin(beat * 1.5708 + c)), vec2(0.09, 0.9) * s) : 1.0; // 가까운 줄 몇만 손을 든다(바깥으로 비스듬히)
              float aa = fwidth(d) + 1e-4;
              col = mix(col, lit(o, s, d, vec3(0.02), warm * 0.04, normalize(vec3(0.2, 0.35, 0.9)), (vA * 0.8 + 0.08) * kick), smoothstep(aa, -aa, d));
              col = mix(col, vec3(0.015), smoothstep(aa, -aa, da)); // 든 팔은 테 없는 어두운 실루엣 — 테를 두르면 흰 사선 막대(긁힘)로 읽힌다
            }
          }
        }
        return col;
      }
      void main() {
        vec2 p = vAux.xy; float style = vAux.z, asp = vAux.w;
        vec3 bg;
        if (style < 0.5) {
          vec2 q = vec2((p.x - 0.5) * asp, p.y + 0.08);
          float r = length(q), ang = atan(q.y, q.x);
          float rays = smoothstep(0.2, 1.0, sin(ang * 16.0 + time * 0.3) * 0.5 + 0.5);
          float rings = pow(sin(r * 16.0 - time * 1.4) * 0.5 + 0.5, 8.0);
          bg = vA * (0.05 + 0.5 * rays * exp(-r * 1.1)) + vB * rings * 0.4 * exp(-r * 0.9) + vA * 0.6 * exp(-r * 4.0);
        } else if (style < 1.5) {
          float cols = max(3.0, floor(asp * 6.0 + 0.5));
          float cidx = floor(p.x * cols);
          float h = 0.3 + 0.6 * abs(sin(cidx * 1.7 + time * (0.9 + fract(cidx * 0.37)) + vA.r * 9.0));
          float seg = step(0.25, fract(p.y * 14.0));
          bg = mix(vA, vB, p.y) * step(p.y, h) * seg * 0.9 + vA * 0.03;
        } else if (style < 2.5) {
          float s = fract((p.x * asp + p.y) * 2.5 - time * 0.1);
          bg = vA * 0.07 + vB * 0.32 * smoothstep(0.42, 0.5, s) * smoothstep(1.0, 0.92, s) * (0.4 + 0.6 * p.y);
        } else if (style < 3.5) {
          bg = vA * 0.05;
        } else if (style > 4.5) {
          bg = rockCam(p, asp, step(5.5, style), time * 2.1333 * (1.0 - 0.92 * calm), calm);
        } else {
          // EDM 벽(p 는 벽 전체 안의 자리): 128bpm 박자에 맞춰 16박마다 그림이 바뀐다 — 퍼지는 고리와 빛살 · 밀려 나오는 네모 터널 · 밀려 오르는 갈매기 무늬. 킥마다 밝아진다
          float beat = time * 2.1333 * (1.0 - 0.92 * calm), scene = mod(floor(beat / 16.0), 3.0);
          vec2 q = vec2((p.x - 0.5) * asp, p.y - 0.22);
          float r = length(q);
          if (scene < 0.5) {
            float rings = pow(sin(r * 7.0 - beat * 3.1416) * 0.5 + 0.5, 5.0);
            float rays = pow(abs(sin(atan(q.y, abs(q.x)) * 7.0 + time * 0.4)), 10.0);
            bg = mix(vA, vB, smoothstep(0.2, 1.3, r)) * rings + vB * rays * 0.5 * exp(-r * 0.8);
          } else if (scene < 1.5) {
            // 터널: 가운데서 밀려 나오는 겹겹의 네모 틀이 벽 전체를 가로지른다. 여덟 갈래로 색이 갈려 돈다
            float d = max(abs(q.x) * 0.55, abs(q.y - 0.12));
            float frame = pow(abs(sin(log(d + 0.03) * 5.0 - beat * 1.5708)), 6.0);
            bg = mix(vA, vB, step(0.5, fract(atan(q.y - 0.12, q.x) * 1.2732 + beat * 0.125))) * frame * smoothstep(0.0, 0.2, d) + vB * 0.3 * exp(-d * 6.0);
          } else {
            float ch = fract(abs(q.x) * 1.6 + q.y * 1.6 - beat * 0.5);
            bg = mix(vB, vA, step(0.5, fract(beat * 0.25 + r))) * smoothstep(0.55, 0.6, ch) * smoothstep(1.0, 0.9, ch);
          }
          bg = (bg * 0.75 + vA * 0.05) * mix(0.7 + 0.6 * pow(1.0 - fract(beat), 3.0), 1.0, calm);
        }
        vec4 t = texture2D(map, vUv);
        if (style > 3.5 && calm < 0.5) t *= smoothstep(123.0, 124.0, mod(time * 2.1333, 128.0)); // EDM 벽 · 록 중계: 글자는 1분(128박)에 한 번, 터지기 전 넉 박만 뜬다
        float tk = (style > 1.5 && style < 2.5) || style > 5.5 ? 0.5 : 1.0; // 바깥 옆 화면의 글자는 가운데 제목보다 어둡게 — 번짐(블룸)에 걸리지 않는 밝기까지만
        vec3 c = bg * (1.0 - 0.8 * t.r) + (vec3(1.15) * t.r + (vB * 0.9 + 0.25) * t.g * 1.3) * tk;
        // LED 알갱이(가까이서만 — 멀면 고르게)
        vec2 led = p * vec2(asp, 1.0) * (style > 3.5 && style < 4.5 ? 110.0 : 46.0);
        float fw = fwidth(led.y);
        vec2 cell = abs(fract(led) - 0.5);
        float dots = smoothstep(0.5, 0.3, max(cell.x, cell.y));
        c *= mix(dots * 1.35, 1.0, clamp(fw * 2.2, 0.0, 1.0)) * (0.94 + 0.06 * sin(time * 1.7 + style));
        gl_FragColor = vec4(c * 1.25, 1.0);
        ${END}
      }`,
    side: THREE.DoubleSide,
  });
  for (const [name, list] of Object.entries(parts)) {
    if (!list.length) continue;
    const merged = mergeGeometries(list);
    for (const geo of list) geo.dispose();
    const mesh = new THREE.Mesh(merged, mats3[name]);
    mesh.castShadow = name !== 'screen';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  document.fonts?.ready.then(() => { drawScreenText(tx, stages, aspects, sig); textTex.needsUpdate = true; });

  // ---- 사람: 카메라를 보는 판 한 벌 ----
  const NP = crowd.length / 13;
  const cg = new THREE.InstancedBufferGeometry();
  cg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  cg.setIndex([0, 1, 2, 0, 2, 3]);
  const cdata = new THREE.InstancedInterleavedBuffer(new Float32Array(crowd), 13);
  cg.setAttribute('iPos', new THREE.InterleavedBufferAttribute(cdata, 3, 0));
  cg.setAttribute('iInfo', new THREE.InterleavedBufferAttribute(cdata, 4, 3));
  cg.setAttribute('iLight', new THREE.InterleavedBufferAttribute(cdata, 3, 7));
  cg.setAttribute('iFace', new THREE.InterleavedBufferAttribute(cdata, 3, 10));
  // 전체 보기에서 받는 스포트 빛(어깨 높이) — 바닥과 같은 원뿔을 따른다. 바닥 빛 웅덩이 위에 선 사람은 그 빛도 받는다(빛 지도와 같은 자리·반지름)
  const cs = new Float32Array(NP * 3);
  for (let i = 0; i < NP; i++) {
    if (i % 8192 === 0 && !(await step(0.8))) return bail();
    const x = crowd[i * 13], z = crowd[i * 13 + 2], e = spotAt(x, crowd[i * 13 + 1] + 1.4, z);
    for (const [mx, mz, r] of masts) { const k = 4 * Math.max(0, 1 - Math.hypot(mx - x, mz - z) / r) ** 2; e[0] += 0.55 * k; e[1] += 0.72 * k; e[2] += k; }
    cs.set(e, i * 3);
  }
  cg.setAttribute('iSpot', new THREE.InstancedBufferAttribute(cs, 3));
  cg.instanceCount = NP;
  // 록: 등진 관객의 옷이 하늘빛·주변 빛을 조금 더 받아 사람마다 옷 밝기(iFace.z)가 갈려 보인다 — 아래쪽 관객이 한 덩어리 남색 판으로 읽히지 않게
  const crowdMat = shaderMat({
    uniforms: { map: { value: crowdAtlas() }, time, amb: { value: new THREE.Color(0.0035, 0.0055, 0.011).multiplyScalar(rock ? 2.5 : 1) }, eyeY: { value: 1.65 }, nearHi, seatP: { value: [new THREE.Vector3(1e6), new THREE.Vector3(1e6)] }, seatL: { value: [new THREE.Vector3(1e6), new THREE.Vector3(1e6)] }, back: { value: 1 }, kick: { value: 1 }, hands: { value: 0 }, fxP: { value: fxP }, fxC: { value: fxC } }, // 처음에는 먼 곳의 길이 0 인 시선(아무도 가리지 않는다)
    vertex: `
      attribute vec3 iPos; attribute vec4 iInfo; attribute vec3 iLight; attribute vec3 iFace; attribute vec3 iSpot;
      uniform float time, eyeY, back, kick, hands; uniform vec3 seatP[2], seatL[2], fxC; uniform vec4 fxP;
      varying vec2 vUv; varying vec3 vLight; varying vec3 vK; varying float vRim; varying float vNear; varying vec2 vOv; varying vec3 vSpot; varying float vY; varying vec3 vFx;
      void main() {
        float size = abs(iInfo.x), fill = step(iInfo.x, 0.0); // 크기가 음수면 눈높이 자리 둘레를 채우는 사람(전체 보기로 오르면 사라진다)
        vY = position.y;
        // 전체 보기(카메라가 높이 떴을 때)에만: x 실제 조명 값으로 바꾸는 정도, y 휴대폰 불빛으로 반짝이는 사람(무대 앞 관객 쉰에 하나)
        vOv.x = ${OVER};
        vOv.y = vOv.x * step(0.0, iInfo.w) * step(0.98, fract(iInfo.z * 5.37)) * (0.6 + 0.4 * sin(time * 2.1 + iInfo.z * 9.0));
        // 박자에 맞춰 숨 쉬는 무대 빛(kick) + 순간 효과의 빛: 무대 빛과 같은 길로 받는다(가장자리 역광, 무대 쪽·위에서 볼 때 몸)
        vec3 fd = fxP.xyz - iPos;
        vec3 fx = fxC * min(4.0, fxP.w * fxP.w / (dot(fd, fd) + 0.02 * fxP.w * fxP.w)) * 0.06;
        vSpot = iSpot * kick + fx * 20.0;
        vec3 toCam = cameraPosition - iPos;
        float dist = length(toCam);
        vec2 d = normalize(toCam.xz + 1e-5);
        float el = clamp((toCam.y - 1.7) / dist, 0.0, 1.0);
        vec3 right = vec3(d.y, 0.0, -d.x);
        // 위에서 내려다볼수록 판을 뒤로 눕혀 납작해 보이지 않게
        vec3 up = normalize(vec3(0.0, 1.0, 0.0) - vec3(d.x, 0.0, d.y) * el * 0.75);
        float amp = abs(iInfo.w), bob = amp * abs(sin(time * 2.6 + iInfo.z)) * 0.07;
        float sway = amp * sin(time * 1.3 + iInfo.z * 1.7) * 0.04 * position.y;
        float lean = (fract(iInfo.z * 3.7) - 0.5) * 0.14 * position.y * 2.3;
        vNear = smoothstep(3.0, 14.0, dist);
        float cellIdx = floor(iInfo.y + 0.5);
        // 터질 때 손 드는 사람이 는다: 가만히 선 그림(0·1·2·6)을 든 팔 그림(3·4·7)으로 바꾼다
        if ((cellIdx < 2.5 || cellIdx == 6.0) && fract(iInfo.z * 7.13) < hands) cellIdx = cellIdx == 6.0 ? 7.0 : 3.0 + step(0.5, fract(iInfo.z * 2.9));
        // 눈높이 시야: 눈 바로 둘레와, 무대 화면을 보는 시선을 머리로 가리는 앞사람은 세우지 않는다(앞사람이 무대를 다 막지 않게).
        // 자리는 둘 — 지금 자리와 바로 앞 자리(떠나는 순간 둘레 사람이 불쑥 서지 않게). 카메라가 머리 위로 오르면(전체 보기 모습으로 바뀌는 그 높이) 다시 선다.
        // 앞 자리는 떠나는 동안만 가린다 — 새 자리에 닿을 때까지 back 이 1 로 올라 다시 세운다
        float sz = 1.0;
        for (int k = 0; k < 2; k++) {
          vec2 dp = iPos.xz - seatP[k].xz, lv = seatL[k].xz - seatP[k].xz;
          float dl = max(length(lv), 1e-3), dd = length(dp), ey = seatP[k].y;
          float along = dot(dp, lv) / dl, lat = abs(dp.x * lv.y - dp.y * lv.x) / dl;
          float headTop = iPos.y + (cellIdx >= 8.0 && cellIdx != 15.0 ? 1.3 : 2.05) * size;
          float sight = ey + (seatL[k].y - ey) * along / dl - 0.6; // 화면 아래쪽을 보는 시선의 높이
          if (dd < 3.6 || (dd < 9.0 && iPos.y + 1.74 * size > ey + 0.03) || (along > 0.0 && along < dl && lat < 0.6 + along * 0.06 && headTop > sight)) sz = min(sz, k == 0 ? vOv.x : max(vOv.x, back));
        }
        sz *= size * (1.0 - fill * vOv.x);
        vec3 wp = iPos + right * (position.x * 1.15 * sz + sway + lean) + up * (position.y * 2.3 * sz) + vec3(0.0, bob, 0.0);
        vec2 cell = vec2(mod(cellIdx, ${COLS}.0), floor(cellIdx / ${COLS}.0));
        float flip = step(3.1416, iInfo.z);
        vUv = vec2((cell.x + mix(position.x + 0.5, 0.5 - position.x, flip)) / ${COLS}.0, 1.0 - (cell.y + 1.0 - position.y) / ${ROWS}.0);
        vLight = iLight * kick; vFx = fx * 4.0;
        // 위에서 볼 때 몸 전체가 무대 빛을 받는 몫은 그 자리 눈높이(eyeY)까지만 센다 — 카메라 높이 그대로 세면 날아오르는 첫 1m 에서 관객이 하얗게 탄다
        vK = vec3(clamp(dot(d, iFace.xy) * 0.5 + 0.5, 0.0, 1.0), clamp((min(cameraPosition.y, eyeY) - iPos.y - 1.7) / dist, 0.0, 1.0), iFace.z);
        vRim = clamp(dist / 250.0, 0.0, 1.0); // 멀수록 1 — 멀리서는 가장자리 빛이 잔 반짝임(잡음)이 되므로 줄이고, 윤곽을 살찌워 무리로 읽히게 한다
        vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragment: `
      uniform sampler2D map; uniform vec3 amb; uniform float nearHi;
      varying vec2 vUv; varying vec3 vLight; varying vec3 vK; varying float vRim; varying float vNear; varying vec2 vOv; varying vec3 vSpot; varying float vY; varying vec3 vFx;
      void main() {
        vec4 t = texture2D(map, vUv, -0.3);
        if (t.a < 0.2) discard;
        vec3 c = amb * vK.z * (0.4 + t.g);
        // 무대 빛: 가장자리(역광)는 늘, 몸 전체는 무대 쪽에서 볼 때와 위에서 볼 때만
        float lm = max(vLight.r, max(vLight.g, vLight.b));
        vec3 hue = vLight / max(lm, 1e-3);
        hue = max(mix(vec3(dot(hue, vec3(0.333))), hue, 1.6), 0.0); // 가장자리는 흰빛으로 타지 않고 무대 색으로 빛난다
        c += hue * min(lm, 1.0) * t.r * mix(1.5, 0.4, vRim) * mix(0.12, 1.0, vNear) * mix(0.3, 1.0, smoothstep(0.35, 0.8, vY)); // 빛은 앞 위에서 — 테두리는 머리 · 어깨 윗선에, 다리는 옅게
        // 무대 빛은 앞 위에서 온다 — 머리·어깨가 밝고 다리로 갈수록 어둡다(몸이 한 가지 밝기의 판으로 보이지 않게). 위에서 볼 때 받는 몫은 머리·어깨에만
        float top = smoothstep(0.3, 0.85, vY);
        c += vLight * t.g * (0.006 + 0.7 * vK.x * vK.x * vK.x * (0.3 + 0.7 * top) + 1.5 * vK.y * top);
        // 순간 효과(불기둥 등)의 빛: 머리 · 어깨 윗선 테두리, 몸은 무대 쪽에서 볼 때만 — 카메라 쪽 등은 밝히지 않는다
        c += vFx * (t.r * 1.2 * smoothstep(0.55, 0.9, vY) * mix(0.12, 1.0, vNear) + t.g * 0.7 * vK.x * vK.x * vK.x * top);
        // 전체 보기: 구운 빛 대신 실제 조명 값 — 스포트(자리마다 미리 매긴 값) + 달빛·하늘빛. 바닥이 어두운 곳은 관객도 어둡다. 가장자리 빛도 스포트가 닿는 곳에서만
        float ls = max(vSpot.r, max(vSpot.g, vSpot.b));
        vec3 oc = (vSpot * 0.03 + vec3(0.02, 0.045, 0.1)) * (0.25 + t.g) * (0.5 + vK.z) + vSpot / max(ls, 1e-3) * min(ls * 0.25, 1.0) * t.r * 0.4;
        c = mix(c, oc * ${NEAR}, vOv.x) + mix(vec3(0.3, 0.42, 0.6), vSpot / max(ls, 1e-3), 0.6) * 0.6 * vOv.y; // 반짝임은 무대 색 쪽으로
        c += vec3(0.7, 0.9, 1.3) * t.b * 1.6 * (1.0 - 0.7 * vOv.x);
        gl_FragColor = vec4(c, min(1.0, t.a * (1.5 + 2.5 * vRim)));
        ${END}
      }`,
    alphaToCoverage: true,
  });
  const crowdMesh = new THREE.Mesh(cg, crowdMat);
  if (!(await step(0.85))) return bail();
  // 눈높이 자리 둘레 13m: 스탠딩 구역은 뒤로 갈수록 성겨 발밑 땅이 드러난다 — 선 자리 둘레만 어깨가 닿게 더 세운다(view 가 채운다).
  // 자리 둘(지금·바로 앞)을 번갈아 써서, 떠나는 순간 둘레가 한꺼번에 비지 않게 한다. 가리는 규칙은 다른 관객과 같다
  const NF = low ? 120 : 320, fdata = new THREE.InstancedInterleavedBuffer(new Float32Array(NF * 2 * 13), 13), fg = new THREE.InstancedBufferGeometry();
  fg.setAttribute('position', cg.attributes.position);
  fg.setIndex(cg.index);
  for (const [name, n, o] of [['iPos', 3, 0], ['iInfo', 4, 3], ['iLight', 3, 7], ['iFace', 3, 10]]) fg.setAttribute(name, new THREE.InterleavedBufferAttribute(fdata, n, o));
  fg.setAttribute('iSpot', new THREE.InstancedBufferAttribute(new Float32Array(NF * 2 * 3), 3));
  fg.instanceCount = NF * 2; // 비운 칸은 크기 0 — 그려지지 않는다
  let fslot = 0;
  const fillNear = (pt, poly, st) => {
    const a = fdata.array, o0 = (fslot ^= 1) * NF * 13, list = [];
    for (let gx = -13; gx <= 13; gx += 0.66) for (let gz = -13; gz <= 13; gz += 0.66) {
      const h = hash(pt[0] + gx * 3.1, pt[1] + gz * 2.7), x = pt[0] + gx + (h - 0.5) * 0.5, z = pt[1] + gz + (hash(x, gz) - 0.5) * 0.5, r = Math.hypot(x - pt[0], z - pt[1]);
      const fx = st.look[0] - x, fz = st.look[2] - z, fl = Math.hypot(fx, fz) || 1, e = Math.exp(-fl / (st.width * 0.9));
      // 무대 앞은 이미 빽빽하다 — 뒤로 갈수록, 선 자리에 가까울수록 더 채운다
      if (r < 3.8 || r > 13 || hash(z, x) > Math.max((1 - e) * (1 - r / 16) * 0.7, r < 8 ? 0.5 : 0) || !inPoly(x, z, poly) || blocked(x, z)) continue;
      const l = stageLight(x, z), k = hash(x * 1.7, z * 1.3), lv = rock ? 0.65 + 0.7 * hash(x * 0.93, z * 1.07) : 1; // 록: 관객과 같은 흔들림
      list.push([r, x, 0, z, -(0.84 + 0.12 * k), (k < 0.1 + e * 0.5 ? STAND_UP : STAND_CALM)[Math.floor(h * 6)], k * 6.283, 0.25 + e, l[0] * lv * (rock ? 1 + 0.8 * (1 - e) : 1), l[1] * lv * (rock ? 1 - 0.35 * (1 - e) : 1), l[2] * lv, fx / fl, fz / fl, 0.5 + h * 1.1]);
    }
    // 가까운 사람부터 그린다(뒤 사람은 깊이 검사에서 걸러진다 — 화면을 크게 덮는 판이라 겹쳐 칠하는 값이 크다). 넘치면 먼 쪽을 버린다
    list.sort((p, q) => p[0] - q[0]);
    a.fill(0, o0, o0 + NF * 13);
    list.slice(0, NF).forEach((v, i) => a.set(v.slice(1), o0 + i * 13));
    fdata.needsUpdate = true;
  };
  const fillMesh = new THREE.Mesh(fg, crowdMat);
  fillMesh.frustumCulled = false;
  fillMesh.userData.noAO = true;
  group.add(fillMesh);
  crowdMesh.frustumCulled = false;
  // 앞 자리 둘레 사람: 카메라가 머리 위로 오르면 바로(이미 다 서 있는 높이), 낮게 옮겨 가면 길의 뒤쪽 절반에서 서서히 다시 세운다.
  // 관객을 그리기 직전에 정한다 — 바로 옮겨지는 이동(움직임 줄이기)의 도착 첫 프레임부터 맞게
  crowdMesh.onBeforeRender = (r, sc, cam) => {
    const { seatP: { value: [to, from] }, back } = crowdMat.uniforms;
    if (back.value === 1) return;
    const k = clamp((1 - Math.hypot(cam.position.x - to.x, cam.position.z - to.z) / Math.hypot(from.x - to.x, from.z - to.z) - 0.45) / 0.5, 0, 1);
    back.value = cam.position.y > OV_HI ? 1 : Math.max(back.value, k * k * (3 - 2 * k));
  };
  crowdMesh.userData.noAO = true; // 구석 어둠을 재는 패스는 인스턴스 자리 속성을 모른다
  group.add(crowdMesh);

  // ---- 인스턴스: 돗자리·나무 ----
  const UP = new THREE.Vector3(0, 1, 0);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), cc3 = new THREE.Color();
  if (mats.length) {
    const n = mats.length / 8;
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0.02, 0), dual(new THREE.MeshStandardMaterial({ map: matTexture(rnd), roughness: 0.9, metalness: 0 }), 'diffuseColor.rgb * vColor.rgb / max(0.02, max(vColor.r, max(vColor.g, vColor.b))) * 0.6'), n);
    for (let i = 0; i < n; i++) {
      const o = i * 8;
      im.setMatrixAt(i, m4.compose(V.set(mats[o], 0, mats[o + 1]), q4.setFromAxisAngle(UP, mats[o + 4]), s3.set(mats[o + 2], 1, mats[o + 3])));
      im.setColorAt(i, cc3.setRGB(mats[o + 5], mats[o + 6], mats[o + 7]));
    }
    im.receiveShadow = true;
    group.add(im);
  }
  if (trees.length) {
    // 수관 모양 셋: 활엽수(둥근 덩이 셋) · 침엽수(겹친 뿔) · 키 큰 기둥형(메타세쿼이아·미루나무). 둘레마다 섞는 비율이 다르다.
    // 눈높이에서는 빛을 받지 않는 어두운 윤곽(칠한 색 — 위쪽만 옅게 밝다, 무대 가까이는 무대 색이 살짝),
    // 전체 보기에서는 달빛을 받아 달 쪽 위가 밝고, 위를 보는 면은 하늘빛을, 무대를 보는 면은 그 무대 색을 받는다(거리 제곱으로 준다). 그림자를 드리운다
    const ramp = (top) => (x, y) => cc3.setScalar(0.06 + 0.94 * clamp(y / top, 0, 1) ** 2.4).clone();
    // 덩이마다 법선을 덩이 가운데에서 밖으로 향하게 다시 쓴다(공 모양 음영) — 면마다 따로 밝으면 숲이 각진 돌무더기로 읽혔다. 빛 쪽이 밝고 반대쪽이 둥글게 어둡다
    const round = (g) => {
      g.computeBoundingBox();
      const c = g.boundingBox.getCenter(new THREE.Vector3()), p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) { V.set(p.getX(i) - c.x, (p.getY(i) - c.y) * 0.8, p.getZ(i) - c.z).normalize(); n.setXYZ(i, V.x, V.y, V.z); }
      return g;
    };
    const lobe = (parts, top) => mergeGeometries(parts.map(([g, k]) => round(paint(g, (x, y, z) => ramp(top)(x, y, z).multiplyScalar(k)))));
    const shapes = [
      lobe([[1, 0, 1.15, 0, 1], [0.8, 0.7, 0.95, 0.3, 0.62], [0.74, -0.5, 1.0, -0.62, 0.8]].slice(0, low ? 2 : 3).map(([r, bx, by, bz, k]) => [new THREE.IcosahedronGeometry(r, 1).translate(bx, by, bz), k]), 2.1),
      lobe([[new THREE.ConeGeometry(1.24, 1.9, 7).translate(0, 1.25, 0), 0.75], [new THREE.ConeGeometry(0.91, 1.6, 7).translate(0, 2.2, 0), 1], ...(low ? [] : [[new THREE.ConeGeometry(0.55, 1.1, 6).translate(0, 3.0, 0), 1]])], 3.4),
      lobe([[new THREE.IcosahedronGeometry(1, 1).scale(0.55, 1.5, 0.55).translate(0, 1.9, 0), 1], ...(low ? [] : [[new THREE.IcosahedronGeometry(0.7, 1).scale(0.5, 1.1, 0.5).translate(0.15, 3.3, -0.1), 1]])], 3.9),
    ];
    // 꼭짓점을 자리마다 조금씩 밀어(같은 자리는 같은 값 — 면이 벌어지지 않는다) 매끈한 윤곽을 깬다. 세게 밀면 뾰족한 돌처럼 보인다
    for (const geo of shapes) for (let i = 0, p = geo.attributes.position; i < p.count; i++) {
      const k = 1 + 0.09 * Math.sin(p.getX(i) * 7.1 + p.getY(i) * 5.3 + p.getZ(i) * 3.7);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * (2 - k), p.getZ(i) * k);
    }
    // [활엽수, 침엽수, 기둥형] 비율. 기둥형은 15% 안팎, 18m 칸 단위로 무리 지어 선다(고르게 섞으면 둘레를 따라 같은 간격의 울타리 창처럼 보였다)
    const mix3 = { park: [0.6, 0.3, 0.1], city: [0.75, 0.1, 0.15], river: [0.85, 0, 0.15], themepark: [0.5, 0.5, 0], resort: [0.6, 0.25, 0.15] }[surround] ?? [0.75, 0.1, 0.15];
    // 무대 빛(나무만 받는 몫): 무대 앞 가운데 위의 점에서 오는 빛, 무대 폭으로 세기를 정한다
    const MS = 6, stP = [], stC = [];
    for (let i = 0; i < MS; i++) {
      const st = stages[i];
      stP.push(st ? new THREE.Vector3(st.at(0, 4)[0], st.height * 0.6, st.at(0, 4)[1]) : new THREE.Vector3(0, -1e5, 0));
      stC.push(st ? st.hue.clone().lerp(st.hue2, 0.35).lerp(WHITE, 0.2).multiplyScalar(st.power * st.width * st.width * 5) : new THREE.Color(0, 0, 0));
    }
    const treeMat = dual(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }),
      'mix(vec3(0.008, 0.026, 0.034), vec3(0.014, 0.034, 0.026), clamp((vColor.r / max(vColor.b, 1e-4) - 0.13) / 0.18, 0.0, 1.0)) * (0.2 + 2.0 * min(vColor.b / 0.032, 1.4)) * 0.75',
      'vec3(0.0, 0.001, 0.0045) + treeLight(diffuseColor.rgb, normal)'); // 그늘도 검정이 아니라 검푸르게
    const dualCompile = treeMat.onBeforeCompile;
    treeMat.customProgramCacheKey = () => 'tree';
    treeMat.onBeforeCompile = (sh) => {
      dualCompile(sh);
      Object.assign(sh.uniforms, { stP: { value: stP }, stC: { value: stC } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 tw = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\ntw = instanceMatrix * tw;\n#endif\nvTW = (modelMatrix * tw).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vTW; uniform vec3 stP[${MS}]; uniform vec3 stC[${MS}];
        vec3 treeLight(vec3 alb, vec3 nv) {
          vec3 n = transformNormalByInverseViewMatrix(nv, viewMatrix), e = vec3(0.0);
          // 거리 감쇠는 완만하게(1/(d+25)) 하되 60m 안의 나무만 — 멀리까지 묻으면 숲 전체가 무대 색 거품으로 뜬다
          for (int i = 0; i < ${MS}; i++) { vec3 d = stP[i] - vTW; float r = length(d); e += stC[i] * max(dot(n, d / r), 0.0) * 0.08 * (1.0 - smoothstep(40.0, 65.0, r)) / (r + 25.0); }
          return alb * (e + vec3(0.08, 0.11, 0.18) * pow(max(n.y, 0.0), 2.0)); // 무대 쪽 면은 무대 색, 위를 보는 면은 옅은 하늘빛(세면 윗면이 청록 거품으로 뜬다)
        }`);
    };
    const lists = [[], [], []];
    for (let i = 0; i < trees.length; i += 3) {
      const hv = hash(trees[i + 1], trees[i]) * (1 - mix3[2]), cell = hash(Math.floor(trees[i] / 18), Math.floor(trees[i + 1] / 18));
      lists[cell < mix3[2] ? 2 : hv < mix3[0] ? 0 : 1].push(i);
    }
    lists.forEach((list, kind) => {
      if (!list.length) { shapes[kind].dispose(); return; }
      const im = new THREE.InstancedMesh(shapes[kind], treeMat, list.length);
      im.castShadow = im.receiveShadow = true;
      list.forEach((i, j) => {
        const sc = trees[i + 2], l = stageLight(trees[i], trees[i + 1]), v = 0.55 + rnd() * 0.9;
        const h = (Math.sin(j * 12.9898 + kind) * 43758.5453) % 1, tone = Math.abs(h), tall = 0.75 + 0.5 * Math.abs((h * 7.31) % 1); // 나무마다 색조·키 ±25%(본 흐름의 난수는 쓰지 않는다)
        const wide = (kind ? 0.75 : 1) * (0.6 + 0.65 * Math.abs((h * 3.17) % 1)); // 침엽수·기둥형은 좁고 높다. 품 ±35% — 같은 크기 덩이가 늘어서면 뽁뽁이처럼 보이고, 작은 것 사이로 어두운 바닥이 보인다
        im.setMatrixAt(j, m4.compose(V.set(trees[i], hillAt(trees[i], trees[i + 1]), trees[i + 1]), q4.setFromAxisAngle(UP, rnd() * 6.28), s3.set(sc * wide * (0.8 + rnd() * 0.5), sc * (0.75 + rnd() * 0.5) * tall, sc * wide * (0.8 + rnd() * 0.5))));
        const tint = Math.min(0.1, 0.6 * Math.max(...l) ** 2); // 무대 빛은 가까운 나무에만 묻는다(멀리까지 묻으면 숲이 갈색으로 뜬다)
        const hue = kind === 1 ? 0.45 : kind === 2 ? 1.25 : 0.6 + 0.8 * tone; // 침엽수는 검푸르게, 기둥형은 풀빛 쪽
        im.setColorAt(j, cc3.setRGB(0.007 * v * hue + l[0] * tint, 0.015 * v + l[1] * tint, 0.032 * v + l[2] * tint));
      });
      group.add(im);
    });
  }

  // ---- 불빛 점: 크기는 m, 멀어도 minPx 는 남긴다(그만큼 어둡게). near 보다 가까우면 사라진다. lift 는 전체 보기(카메라가 높이 떴을 때)에만 더하는 밝기 ----
  const points = (name, size, minPx, opacity, twinkle = 0, near = 0, lift = 0) => {
    const [pos, cols] = pts[name];
    if (!pos.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const mesh = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { map: { value: dotTex }, time, vh, size: { value: size }, minPx: { value: minPx }, opacity: { value: opacity }, twinkle: { value: twinkle }, near: { value: near }, lift: { value: lift } },
      vertexShader: `
        attribute vec3 color;
        uniform float time, vh, size, minPx, opacity, twinkle, near, lift;
        varying vec3 vC; varying float vPx;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float px = size * projectionMatrix[1][1] * vh * 0.5 / max(0.1, -mv.z);
          float mn = minPx * vh / 900.0; // 최소 크기는 화면 높이에 비례(고해상도 화면에서도 같은 굵기)
          gl_PointSize = vPx = clamp(px, mn, vh * 0.6);
          float tw = 1.0 + twinkle * sin(time * (1.5 + fract(position.x * 0.731) * 3.0) + position.z * 3.1 + position.x);
          float small = clamp(px / mn, 0.45, 1.0);
          vC = color * opacity * tw * small * (near > 0.0 ? smoothstep(near * 0.4, near, -mv.z) : 1.0) * (1.0 + lift * ${OVER});
        }`,
      fragmentShader: `
        uniform sampler2D map; varying vec3 vC; varying float vPx;
        void main() {
          float hard = 1.0 - smoothstep(0.25, 1.0, length(gl_PointCoord - 0.5) * 2.0);
          gl_FragColor = vec4(vC * mix(hard, texture2D(map, gl_PointCoord).a, clamp((vPx - 4.0) / 8.0, 0.0, 1.0)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };
  points('fix', 1.0, 2.2, 0.7);
  points('warm', 0.6, 1.8, 0.9, 0.12, 12);
  const hazeM = points('haze', 22, 8, 0.14);
  const flareM = points('flare', 18, 8, 0);
  points('wash', 44, 8, 0.4, 0, 130, -0.6); // 전체 보기에서는 관객 위에 색 얼룩으로 뜨지 않게 줄인다(빛은 스포트가 낸다)
  const bandM = points('band', 0.2, 1.5, 0.9, 0, 3, -0.6);
  const phoneM = points('phone', 0.16, 1.4, 0.8, 0.6, 4, -0.7); // 전체 보기에서는 흰 잡음이 되지 않게 줄인다
  points('festoon', 0.5, 1.6, 0.001, 0.1, 0, 320); // ponytail: 전체 보기에서만 보이게 — 바탕 밝기를 0 에 가깝게 두고 lift 로만 켠다
  points('city', 1.8, 2.0, 0.75, 0.25, 0, 0.9); // 전체 보기에서는 도시 불빛이 또렷하게(한두 픽셀짜리 점은 가장자리가 깎여 어둡다)

  // ---- 무대 효과(빛줄기·레이저·불기둥·CO2·번쩍임 등·물대포·불꽃놀이와 박자표)는 festival-fx.js ----
  const effects = buildFx(group, { id: model.id, low, reducedMotion, dj, beams, fxq, sparks, flash: fxC, time, vh, pts: { haze: hazeM, flare: flareM } });
  if (!(await step(0.9))) return bail();

  // ---- 구역 집기·강조 ----
  // 구역 바닥 다각형을 한 지오메트리에(단 위 구역은 단 높이에) — 집기는 보이지 않는 이 메시로, 강조는 같은 점에 index 만 바꿔 그린다
  const pos = [], idx = [], triSec = [], ranges = [], lpos = [], lranges = [];
  model.sections.forEach((s, si) => {
    const y = (g.areas[s.id]?.deck ?? 0) + 0.12;
    const geo = floor(s.outline, y);
    const base = pos.length / 3, start = idx.length;
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i));
    for (const i of geo.index.array) idx.push(base + i);
    for (let t = 0; t < (idx.length - start) / 3; t++) triSec.push(si);
    ranges[si] = [start, idx.length - start];
    geo.dispose();
    lranges[si] = [lpos.length / 3, s.outline.length * 2];
    const ly = y + (s.viewable ? 0.98 : 0.03); // 고를 수 있는 구역은 바리케이드 윗모서리 높이
    s.outline.forEach(([ax, az], i) => { const [bx, bz] = s.outline[(i + 1) % s.outline.length]; lpos.push(ax, ly, az, bx, ly, bz); });
  });
  const areaGeo = new THREE.BufferGeometry();
  areaGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  areaGeo.setIndex(idx);
  areaGeo.computeBoundingSphere();
  const pick = new THREE.Mesh(areaGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); // 바닥 면이 아래를 보므로 양면으로 집는다
  pick.visible = false;
  group.add(pick);
  // 가리킨 구역: 바닥 높이에 옅은 하늘색 빛이 깔리고(사람 사이로 보인다 — 사람 위를 덮지 않아 그 구역에 떨어진 무대 빛이 그대로 남는다)
  // 바리케이드 띠 등과 윗모서리 선이 밝아진다. 평소 표시는 바리케이드와 옅은 띠 등뿐
  const hoverGeo = new THREE.BufferGeometry();
  hoverGeo.setAttribute('position', areaGeo.attributes.position);
  hoverGeo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx.length), 1));
  const hoverMat = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending };
  const hovers = [new THREE.Mesh(hoverGeo, new THREE.MeshBasicMaterial({ ...hoverMat, color: new THREE.Color(0.006, 0.08, 0.12) }))];
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lpos, 3));
  // 바리케이드 띠 등: 구역마다 이어 붙인 한 덩어리. 평소 옅게, 가리키거나 고른 구역은 같은 자리에 밝은 띠를 겹쳐 그린다
  const lp = [], li = [], ledR = [];
  model.sections.forEach((s, si) => {
    const start = li.length;
    for (const [ax, az, bx, bz, y] of ledSeg.get(s.id) ?? []) {
      const geo = strip(ax, az, bx, bz, y, 0.1), b = lp.length / 3;
      lp.push(...geo.attributes.position.array);
      for (const i of geo.index.array) li.push(b + i);
      geo.dispose();
    }
    ledR[si] = [start, li.length - start];
  });
  const ledGeo = new THREE.BufferGeometry();
  ledGeo.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  ledGeo.setIndex(li);
  const LED_K = 0.13; // 평소 띠 등은 옅게 — 실제 바리케이드에는 등이 거의 없다
  const led = new THREE.Mesh(ledGeo, new THREE.MeshBasicMaterial({ color: LED.clone().multiplyScalar(LED_K) }));
  led.frustumCulled = false; // 강조 세기를 정하는 onBeforeRender 가 늘 불리게
  group.add(led);
  const ledHiGeo = new THREE.BufferGeometry();
  ledHiGeo.setAttribute('position', ledGeo.attributes.position);
  ledHiGeo.setIndex(new THREE.BufferAttribute(new Uint32Array(li.length), 1));
  const ledHi = new THREE.Mesh(ledHiGeo, new THREE.MeshBasicMaterial({ color: LED.clone().lerp(WHITE, 0.4).multiplyScalar(1.6), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  ledHi.visible = ledHi.frustumCulled = false;
  ledHi.renderOrder = 2;
  group.add(ledHi);
  const selLineGeo = new THREE.BufferGeometry();
  selLineGeo.setAttribute('position', lineGeo.attributes.position);
  selLineGeo.setIndex(new THREE.BufferAttribute(new Uint32Array(lpos.length / 3), 1));
  const selLine = new THREE.LineSegments(selLineGeo, new THREE.LineBasicMaterial({ color: new THREE.Color(0.8, 0.92, 0.97), depthTest: false, transparent: true })); // 고른 구역 윗선은 흰빛에 가깝게
  selLine.visible = selLine.frustumCulled = false;
  selLine.renderOrder = 3;
  group.add(selLine);
  led.onBeforeRender = (r, sc, cam) => {
    const ov = overAt(cam.position.y);
    selLine.material.opacity = ov;
    selLine.visible = ov > 0 && !!model.sectionById[picked];
    // 고른 구역 표시도 높이로 켠다(모드가 바뀌는 순간에 켜면 눈높이에서 막 떠날 때 발밑이 한꺼번에 물든다).
    // 하나를 고르면 나머지 구역의 띠 등과 바닥·관객을 30% 남짓으로 낮춘다 — 색을 덮지 않고 밝기 차로 가른다(고른 구역의 띠는 ledHi 가 밝힌다)
    const on = model.sectionById[picked] ? ov : 0;
    led.material.color.copy(LED).multiplyScalar(LED_K * (1 - 0.7 * on));
    ledHi.material.color.copy(LED).lerp(WHITE, 0.4).multiplyScalar(0.25 + 1.35 * ov); // 눈높이에서는 바로 앞 띠라 옅게(밝으면 흰 막대로 번져 눈부시다), 위에서 볼 때만 또렷하게
    dimMesh.material.opacity = 0.65 * ov;
    selMesh.material.opacity = ov * nearAt(cam.position.y) ** 2; // 구역 안으로 들어설수록 표시는 모습보다 먼저 옅어진다(화면을 채우면 표시가 아니라 물든 바닥이 된다)
    selMesh.visible = dimMesh.visible = ov > 0 && !!model.sectionById[picked]; // 눈높이에서는 그리지 않는다(다음 프레임부터)
  };
  const hoverLineGeo = new THREE.BufferGeometry();
  hoverLineGeo.setAttribute('position', lineGeo.attributes.position);
  hoverLineGeo.setIndex(new THREE.BufferAttribute(new Uint32Array(lpos.length / 3), 1));
  hovers.push(new THREE.LineSegments(hoverLineGeo, new THREE.LineBasicMaterial({ color: new THREE.Color(0.35, 0.8, 0.95), depthTest: false, transparent: true })));
  hovers.forEach((h, i) => { h.visible = false; h.frustumCulled = false; h.renderOrder = 2 + i; group.add(h); });
  // 고른 구역(전체 보기에서만): 그 구역은 가리킨 것보다 한 단 낮은 청록으로 계속 밝고, 나머지 고를 수 있는 구역과 그 위 관객은 검은 막(65%)으로 어둡다
  const pickedMesh = (mat) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', areaGeo.attributes.position);
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx.length), 1));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, ...mat }));
    mesh.visible = mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };
  // 고른 구역의 빛은 가리킨 구역과 같은 바닥 높이의 빛이고 세기만 낮다(사람 위를 덮지 않는다)
  const dimMesh = pickedMesh({ color: 0x000000, opacity: 0.65 }), selMesh = pickedMesh({ color: new THREE.Color(0.009, 0.1, 0.145), blending: THREE.AdditiveBlending, depthTest: true });
  dimMesh.renderOrder = 1;
  selMesh.renderOrder = 2;
  let picked = null, eyeTo = 1.65;
  const showPicked = () => {
    const sel = selMesh.geometry.index, dim = dimMesh.geometry.index;
    let n = 0, m = 0;
    if (model.sectionById[picked]) model.sections.forEach((s, i) => {
      const part = areaGeo.index.array.subarray(ranges[i][0], ranges[i][0] + ranges[i][1]);
      if (s.id === picked) { sel.array.set(part, n); n += part.length; } else if (s.viewable) { dim.array.set(part, m); m += part.length; } // 먹거리·입구 같은 시설은 배경이라 덮지 않는다(잔디 위에 검은 판으로 뜬다)
    });
    selMesh.geometry.setDrawRange(0, n);
    dimMesh.geometry.setDrawRange(0, m);
    sel.needsUpdate = dim.needsUpdate = true;
    const si = model.sections.findIndex((s) => s.id === picked), lsel = selLineGeo.index;
    if (si >= 0) for (let k = 0; k < lranges[si][1]; k++) lsel.array[k] = lranges[si][0] + k;
    selLineGeo.setDrawRange(0, si >= 0 ? lranges[si][1] : 0);
    lsel.needsUpdate = true;
  };

  const hit = (raycaster, id) => {
    for (const h of raycaster.intersectObject(pick, false)) {
      const s = model.sections[triSec[h.faceIndex]];
      if (id ? s?.id === id : s?.viewable) return { s, point: h.point }; // 가리켜 집히는 것은 앱이 아는 구역(시야를 볼 수 있는 곳)뿐 — 먹거리·입구 같은 시설은 배경이다
    }
    return null;
  };

  // 반사에 담는 것: 등 · 불빛 점 · 빛줄기와 무대 효과 · 화면 · 무대 몸체. 관객과 관객이 든 불빛은 비싸거나 떠 보여 빼고, 트러스는 가늘어 넣어도 바닥 그림이 같아 뺀다
  if (mir) group.traverse((o) => { if (o.isLight || (o.isPoints && o !== bandM && o !== phoneM) || o.name.startsWith('fx-') || [mats3.solid, mats3.lit, mats3.screen].includes(o.material)) mir.seen(o); });
  return {
    group,
    // 젖은 바닥은 눈높이에서, 물은 전체 보기에서만 보인다 — 안 보이는 쪽에서는 그리지 않는다
    reflect: mir && ((renderer, scene, cam) => {
      if (waterTex ? cam.position.y > OV_LO : cam.position.y < OV_HI) mir.draw(renderer, scene, cam, vh);
    }),
    shadowDirty: true, // 그림자는 한 번만 굽는다(드리우는 것이 모두 서 있다)
    pickSection: (raycaster) => hit(raycaster)?.s.id ?? null,
    pickSeat: () => null,
    pickGround(raycaster, id) {
      const h = hit(raycaster, id);
      return h ? [h.point.x, h.point.z] : null;
    },
    // 가리킨 구역 + 고른 종류의 구역을 밝힌다
    // 고른 구역은 open 으로 오거나, 앱이 걸어 둔 hover(rest)로 온다 — 그때 hover 는 가리킨 것이 아니다
    setHighlight({ hover, open, zone, rest }) {
      picked = (rest ? hover : open) ?? null;
      if (rest) hover = null;
      showPicked();
      const out = hoverGeo.index, lout = hoverLineGeo.index;
      let n = 0, ln = 0;
      model.sections.forEach((s, i) => {
        if (s.id !== hover && !(zone && s.zoneId === zone)) return;
        out.array.set(areaGeo.index.array.subarray(ranges[i][0], ranges[i][0] + ranges[i][1]), n);
        n += ranges[i][1];
        for (let k = 0; k < lranges[i][1]; k++) lout.array[ln++] = lranges[i][0] + k;
      });
      for (const h of hovers) h.visible = n > 0;
      hoverGeo.setDrawRange(0, n);
      hoverLineGeo.setDrawRange(0, ln);
      out.needsUpdate = lout.needsUpdate = true;
      // 띠 등: 가리킨·고른 구역(눈높이에서도 — 내가 선 구역의 둘레가 밝다)
      const hi = ledHiGeo.index;
      let m = 0;
      model.sections.forEach((s, i) => {
        if (s.id !== hover && s.id !== picked && !(zone && s.zoneId === zone)) return;
        hi.array.set(ledGeo.index.array.subarray(ledR[i][0], ledR[i][0] + ledR[i][1]), m);
        m += ledR[i][1];
      });
      ledHi.visible = m > 0;
      ledHiGeo.setDrawRange(0, m);
      hi.needsUpdate = true;
    },
    setSeatStates() {},
    setSignage(s) {
      sig = s;
      drawScreenText(tx, stages, aspects, sig);
      textTex.needsUpdate = true;
    },
    view(mode, p, aspect = 1.6) {
      const s = model.sectionById[p.sectionId];
      if (mode !== 'section' || !s || s.kind !== 'area' || !s.viewable) return null;
      const a = g.areas[s.id], st = stageById[a.stage];
      if (!st) return null;
      // 누른 점(없으면 구역 중심). 무대·음향 탑 자리면 무대 쪽으로, 안 되면 뒤로 옮겨 빈 자리를 찾는다
      const p0 = p.point && inPoly(p.point[0], p.point[1], s.outline) ? p.point : [s.center[0], s.center[2]];
      const dl = Math.hypot(st.look[0] - p0[0], st.look[2] - p0[1]) || 1, ux = (st.look[0] - p0[0]) / dl, uz = (st.look[2] - p0[1]) / dl;
      const pt = [0, 8, 12, 16, -8, -12, -16].map((d) => [p0[0] + ux * d, p0[1] + uz * d])
        .find(([px, pz]) => inPoly(px, pz, s.outline) && !blocked(px, pz)) ?? p0;
      const [seatP, seatL] = [crowdMat.uniforms.seatP.value, crowdMat.uniforms.seatL.value];
      if (seatP[0].x !== pt[0] || seatP[0].z !== pt[1]) { // 같은 자리를 다시 열 때는 그대로 둔다
        seatP[1].copy(seatP[0]); seatL[1].copy(seatL[0]); crowdMat.uniforms.back.value = 0;
        if (s.zoneId === 'standing') fillNear(pt, s.outline, st);
      }
      seatP[0].set(pt[0], a.eye, pt[1]);
      seatL[0].fromArray(st.look);
      eyeTo = a.eye;
      // 좁은 화면(세로로 든 휴대폰, 옆 패널이 열린 화면): 넓은 화면(1.6:1, 62°)이 보여 주던 좌우 폭을 그대로 — 다만 무대(옆 화면까지)가 들어오는 만큼만 — 위아래 화각을 넓혀 맞춘다.
      // 넓힌 만큼 시선을 낮춰 무대는 화면 위쪽에, 관객은 아래에 둔다
      const dist = Math.hypot(st.look[0] - pt[0], st.look[2] - pt[1]), half = Math.min(Math.tan(31 * D2R) * 1.6, (st.width * 0.72) / dist);
      const fov = clamp((2 * Math.atan(half / aspect)) / D2R, 62, 96);
      return { position: [pt[0], a.eye, pt[1]], target: [st.look[0], st.look[1] - dist * Math.tan((fov - 62) * 0.3 * D2R), st.look[2]], fov, look: true };
    },
    // 화면 톤(SPEC 5.2): 전체 보기는 어둠 속 무대만 번지게, 눈높이 시야는 푸른 연무를 짙게
    look(mode) {
      return mode === 'section' || mode === 'seat'
        ? { exposure: 1.0, bloom: [0.85, 0.8, 0.92], fog: [0x0a1a3c, 0.0026], contrast: 1.06, saturation: 1.08, vignette: 0.5, grain: 0.02 }
        : { exposure: 1.35, bloom: [1.0, 0.6, 0.82], fog: [0x06143c, 0.0007], contrast: 1.12, saturation: 1.2, vignette: 0.45, grain: 0.02, ao: [0.7, 4] };
    },
    // 전체 보기 구도: 메인 무대가 화면 위쪽에 오고 관객이 그 앞으로 펼쳐지게 관객 쪽에서 조금 비껴 본다.
    // 세로 화면은 행사장의 긴 축을 화면 세로로 세우고 더 위에서 내려다본다(가로가 좁아 긴 축을 눕히면 행사장이 가운데 띠로 작아진다). 메인 무대가 먼 쪽(화면 위쪽)에 오는 방향에서
    overview(aspect) {
      const m = stages.find((st) => st.role === 'main') ?? stages[0];
      nearHi.value = aspect < 1 ? 130 : 64;
      let az = Math.atan2(m.f[0], m.f[1]) + 0.3;
      if (aspect < 1) {
        let sxx = 0, szz = 0, sxz = 0;
        for (const [x, z] of outline) { sxx += (x - center[0]) ** 2; szz += (z - center[2]) ** 2; sxz += (x - center[0]) * (z - center[2]); }
        const th = 0.5 * Math.atan2(2 * sxz, sxx - szz), side = (m.pos[0] - center[0]) * Math.cos(th) + (m.pos[1] - center[2]) * Math.sin(th) > 0 ? -1 : 1;
        const long = Math.atan2(Math.cos(th) * side, Math.sin(th) * side), turn = Math.atan2(Math.sin(az - long), Math.cos(az - long));
        az = Math.abs(turn) > 1 ? long + Math.sign(turn) * 0.35 : long; // 긴 축이 무대와 나란해 무대가 옆모습만 보일 곳은 무대 정면 쪽으로 20° 돌린다
      }
      return { fill: aspect < 1 ? 0.97 : 0.86, elevation: (aspect < 1 ? 52 : 32) * D2R, azimuth: az };
    },
    // 구역에서 다른 구역으로 날아갈 때 솟을 높이(m): 거리에 비례하되 무대 지붕·타워 위까지만 — 곧게 가면 관객 머리 사이와 무대 지붕 밑을 지난다
    hook: 0, // 눈높이 ↔ 전체 보기는 갈고리 없이 간다 — 관객 속에서 뒤로 물러나며 오른다(보는 쪽으로 먼저 나가면 무대 위를 넘어갔다 돌아온다)
    lift: (from, to) => Math.min(from.pos.distanceTo(to.pos) * 0.3, Math.max(...stages.map((st) => st.height)) + 12),
    update(dt, t) {
      time.value = t;
      // 그 자리 눈높이는 서서히 옮긴다(단 위 자리 ↔ 맨바닥 자리 사이를 날 때 관객 밝기가 한 프레임에 바뀌지 않게)
      crowdMat.uniforms.eyeY.value += (eyeTo - crowdMat.uniforms.eyeY.value) * Math.min(1, dt * 2.5);
      // EDM: 터지는 박(0·16박)부터 넉 박은 손 든 사람이 는다. 움직임 줄이기에서는 바꾸지 않는다
      if (dj && !reducedMotion) { const b = ((t * 128) / 60) % 32, d = Math.min(b % 16, 4.5); crowdMat.uniforms.hands.value = 0.5 * clamp(d * 4, 0, 1) * clamp((4.5 - d) * 2, 0, 1); }
      if (dj && !reducedMotion) {
        // 킥마다 숨 쉬는 관객 빛·손목 띠 — 효과 박자표(festival-fx.js show)와 같은 공식
        const beat = t * (128 / 60);
        crowdMat.uniforms.kick.value = 0.82 + 0.4 * (1 - (beat % 1)) ** 3;
        if (bandM) bandM.material.uniforms.opacity.value = 0.3 + 1.1 * (1 - (beat % 1)) ** 2;
      }
      if (rock && !reducedMotion) crowdMat.uniforms.kick.value = 0.92 + 0.3 * (1 - ((t * 128) / 60) % 1) ** 4; // 록: 관객 테 빛이 대형 화면(rockCam kick)과 같은 박자로 숨 쉰다
      effects.update(t);
      if (fxLight) { fxLight.color.copy(fxC); fxLight.intensity = fxP.w * fxP.w * 0.05; }
    },
    dispose() {
      // 셰이더 유니폼에 든 그림(바닥 그림 등)은 disposeTree 가 보지 못한다 — 여기서 먼저 버린다
      group.traverse((o) => { for (const m of [o.material].flat()) for (const u of Object.values(m?.uniforms ?? {})) if (u.value?.isTexture) u.value.dispose(); });
      mir?.dispose();
      disposeTree(group);
      group.traverse((o) => { if (o.isLight) o.dispose(); }); // 그림자 지도
    },
  };
}
