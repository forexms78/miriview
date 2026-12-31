// 야구장 장면이 쓰는 캔버스 그림 — 그라운드 색 지도, 전광판·띠 전광판 글자, 좌석 글자 가림판, 패드·램프 무늬.
// 밝기는 여기서 굽지 않는다(색과 무늬만). 빛은 ballpark-scene.js 의 조명이 만든다.
import { canvas2d, texture, random, FONT } from './util.js';

const D2R = Math.PI / 180;
export const NUM = '"Barlow Condensed", "Arial Narrow", ' + FONT;

// ---- 그라운드 그림 ----

// 잠실의 붉은 우레탄 길: 색 지도 색과 좌석 시야의 반사율(사진에서 잔디 · 흙과 견줘 잰 값에서 채도만 낮췄다 — 넓은 단색 판으로 떠 보였다), 길이 끝나는 내야 곡선 t.
const RED = '#7d2a19', RED_T = 0.41;
export const TRACK_SEAT = [0.16, 0.066, 0.036];
// 잠실 불펜: 더그아웃 끝에서 외야 쪽으로 앞벽에 붙은 흙 칸(파울선에서 잰 자리, m). a 홈에서 파울선을 따라 가까운 끝 · 먼 끝, off 울타리, gate 더그아웃 앞 모서리(여기서 울타리까지가 사진기자석 앞), wall 두 끝의 앞벽, rubber · plate 투수판과 홈플레이트 두 벌의 [along, off]
// 자리와 길이는 실제와 같다(항공 사진 23~47m). 실제는 폭 6.5m 로 스탠드를 파고든 한 단 낮은 칸이다(2022 전경 · 2015 불펜 사진). 좌석을 비우지 않으려고 앞벽 앞에, 그라운드 판을 뚫지 않으려고 같은 높이에 둔다
export const PEN = { a: [23, 47], off: 9.3, gate: [16.8, 13.1], wall: [14.52, 11.64], rubber: [[25.8, 12.5], [25.8, 10.9]], plate: [[44.24, 11.1], [44.24, 10.1]] };

export function drawGround(model, size) {
  const g = model.geo, field = model.data.field;
  const io = g.curves.infield, oo = g.curves.outfield;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const c of [io, oo]) for (let i = 0; i < c.x.length; i++) {
    x0 = Math.min(x0, c.x[i]); x1 = Math.max(x1, c.x[i]); z0 = Math.min(z0, c.z[i]); z1 = Math.max(z1, c.z[i]);
  }
  const side = Math.max(x1 - x0, z1 - z0) + 6;
  const rect = { x: (x0 + x1) / 2 - side / 2, z: (z0 + z1) / 2 - side / 2, side };
  const [cv, ctx] = canvas2d(size, size);
  const s = size / side;
  ctx.setTransform(s, 0, 0, s, -rect.x * s, -rect.z * s); // 이제 단위가 m, 원점이 홈

  const fieldPath = () => {
    ctx.beginPath();
    ctx.moveTo(oo.x[0], oo.z[0]);
    for (let i = 1; i < oo.x.length; i++) ctx.lineTo(oo.x[i], oo.z[i]);
    for (let i = io.x.length - 1; i >= 0; i--) ctx.lineTo(io.x[i], io.z[i]);
    ctx.closePath();
  };
  const polyline = (c) => {
    ctx.beginPath();
    ctx.moveTo(c.x[0], c.z[0]);
    for (let i = 1; i < c.x.length; i++) ctx.lineTo(c.x[i], c.z[i]);
  };
  const dir = (deg, r) => [Math.sin(deg * D2R) * r, -Math.cos(deg * D2R) * r];
  const foul = (draw) => { for (const k of [-1, 1]) { ctx.save(); ctx.transform(k * Math.SQRT1_2, -Math.SQRT1_2, k * Math.SQRT1_2, Math.SQRT1_2, 0, 0); draw(); ctx.restore(); } }; // 3루 · 1루 쪽에 한 번씩: x = 파울선을 따라 홈에서, y = 파울선 바깥으로

  // 초록(인조 잔디는 조금 더 푸르다), 탁한 붉은 갈색 흙, 또렷한 흰 선 — 조명이 밝기를 만든다
  // 셰이더(surface.js 의 soil)가 이 초록과 흙색을 섞은 몫을 되읽어 잔디와 흙을 가른다 — 두 색을 바꾸면 그 식의 수도 바꾼다. 붉은 길(RED)과 모래 띠는 흙보다 붉거나 밝은 쪽이다
  const turf = field.turf === 'artificial', GRASS = turf ? '#0a885c' : '#0a8856', DIRT = '#43291f', TRACK = '#38241b', LINE = '#f3f6f1';
  // 잠실: 파울 지역 관중석 앞은 붉은 우레탄 길, 외야 담장 밑은 폭 2m 의 옅은 모래 띠, 홈 뒤는 잔디 그대로(Commons 야간 경기 사진 셋). 길은 폴 밑 담장 모서리에서 더그아웃 앞까지다
  const jamsil = model.id === 'jamsil', span = (c, a, b) => { ctx.beginPath(); if (!a) ctx.lineTo(oo.x[0], oo.z[0]); c.t.forEach((t, i) => { if (t >= a && t <= b) ctx.lineTo(c.x[i], c.z[i]); }); if (a) ctx.lineTo(oo.x.at(-1), oo.z.at(-1)); ctx.stroke(); };

  // 깎은 결: 3루 선에 나란한 줄무늬(폭 2.7m)와 1루 선 쪽 줄이 아주 옅게(밝기 차 3~5%) 겹친다 — 밝고 어두움은 조명이 만든다
  const stripes = (rot, rgb, alpha, w) => {
    const [c, x] = canvas2d(64, 1), img = x.createImageData(64, 1);
    for (let i = 0; i < 32; i++) img.data.set([...rgb, 255 * alpha * Math.min(1, (Math.min(i, 31 - i) + 0.5) / 3)], i * 4);
    x.putImageData(img, 0, 0);
    const pat = ctx.createPattern(c, 'repeat');
    pat.setTransform(new DOMMatrix().rotateSelf(rot).scaleSelf((2 * w) / 64, 1));
    ctx.fillStyle = pat;
    ctx.fillRect(rect.x, rect.z, side, side);
  };
  const mow = () => {
    ctx.fillStyle = GRASS;
    ctx.fillRect(rect.x, rect.z, side, side);
    stripes(-45, [70, 235, 150], 0.05, 2.7);
    stripes(45, [0, 18, 8], 0.06, 5.4);
  };

  ctx.save();
  fieldPath();
  ctx.clip();
  mow();
  // 결 위의 잔 얼룩(작은 무늬를 반복)
  const [nc, nx] = canvas2d(128, 128);
  const img = nx.createImageData(128, 128);
  const rnd = random(9);
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = img.data[i + 1] = img.data[i + 2] = rnd() * 255;
    img.data[i + 3] = 24;
  }
  nx.putImageData(img, 0, 0);
  const pat = ctx.createPattern(nc, 'repeat');
  pat.setTransform(new DOMMatrix().scale(1 / s * 1.5));
  ctx.fillStyle = pat;
  ctx.globalCompositeOperation = 'overlay';
  ctx.fillRect(rect.x, rect.z, side, side);
  ctx.globalCompositeOperation = 'source-over';

  // 워닝 트랙(담장 안쪽 흙 띠)과 관중석 앞 흙 띠
  ctx.strokeStyle = jamsil ? '#6b4a35' : TRACK;
  ctx.lineJoin = 'round';
  ctx.lineWidth = jamsil ? 4.4 : 9.4;
  polyline(oo);
  ctx.stroke();
  if (jamsil) {
    // 벽 앞의 길은 더그아웃 끝에서 불펜 울타리 바깥으로 비켜 돈다(울타리와 길 사이는 잔디 0.4m, 코치 박스에는 닿지 않는다)
    ctx.strokeStyle = RED;
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.z, side, side);
    foul(() => { ctx.moveTo(18.5, 10.1); ctx.lineTo(PEN.a[0], PEN.off - 1.4); ctx.lineTo(PEN.a[0] + 3, PEN.off - 1.5); ctx.lineTo(PEN.a[1] + 1, PEN.off - 1.5); ctx.lineTo(PEN.a[1] + 1, 20); ctx.lineTo(18.5, 20); ctx.closePath(); });
    ctx.clip('evenodd');
    ctx.lineWidth = 9;
    span(io, 0, RED_T);
    span(io, 1 - RED_T, 1);
    ctx.restore();
    ctx.lineWidth = 2;
    foul(() => { ctx.beginPath(); ctx.moveTo(12, 12.5); ctx.bezierCurveTo(18, 11.9, 18, 7.9, 25, 7.9); ctx.lineTo(44, 7.9); ctx.bezierCurveTo(49, 7.9, 50, 8.2, 55, 8.2); ctx.stroke(); });
  } else {
    ctx.lineWidth = 4.4;
    polyline(io);
    ctx.stroke();
  }

  // 흙의 결: 고르게 간 흙 위에 물이 덜 마른 넓은 자리와 잔 알갱이만 옅게 얹는다. 밟힌 자국은 wear 가 뒤에 덮는다
  const rd = random(31), fleck = random(32); // fleck: 흙의 잔 얼룩만
  const [gc, gx] = canvas2d(64, 64), gimg = gx.createImageData(64, 64);
  for (let i = 0; i < gimg.data.length; i += 4) { gimg.data[i] = gimg.data[i + 1] = gimg.data[i + 2] = rd() * 255; gimg.data[i + 3] = 80; }
  gx.putImageData(gimg, 0, 0);
  const grit = ctx.createPattern(gc, 'repeat');
  grit.setTransform(new DOMMatrix().scale(0.12)); // 알갱이 한 칸 12cm
  // 가운데가 진하고 가장자리로 풀리는 얼룩. 천 개쯤 찍으니 색마다 한 번 그려 둔 그림을 눌러 찍는다(찍을 때마다 그러데이션을 만들면 첫 화면이 늦는다)
  const dabs = {};
  const spot = (x, z, rx, rz, rgb, a, rot = 0) => {
    if (!dabs[rgb]) {
      const [c, q] = canvas2d(64, 64), gr = q.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, `rgb(${rgb})`);
      gr.addColorStop(0.35, `rgba(${rgb},0.8)`);
      gr.addColorStop(1, `rgba(${rgb},0)`);
      q.fillStyle = gr;
      q.fillRect(0, 0, 64, 64);
      dabs[rgb] = c;
    }
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(rot);
    ctx.globalAlpha = a;
    ctx.drawImage(dabs[rgb], -rx, -rz, 2 * rx, 2 * rz);
    ctx.restore();
  };
  const SOIL = '67,41,31', soft = turf ? 0.12 : 0.45; // soft: 흙가루가 잔디 위로 엷게 번진 폭(m) — 인조 잔디는 칼로 잘라 깐 가장자리에 흙만 조금 튄다
  // 곧은 가장자리에 번진 흙가루: 넓고 엷은 띠를 겹쳐 바깥으로 갈수록 옅어진다
  const dust = (...pts) => {
    ctx.strokeStyle = `rgba(${SOIL},0.16)`;
    for (const w of [2, 1.4, 0.8, 0.4]) { ctx.lineWidth = w * soft; ctx.beginPath(); for (const p of pts) ctx.lineTo(...p); ctx.stroke(); }
  };
  const dirt = (x, z, r) => {
    const edge = ctx.createRadialGradient(x, z, r - 0.1, x, z, r + soft);
    edge.addColorStop(0, DIRT);
    edge.addColorStop(0.35, `rgba(${SOIL},0.4)`);
    edge.addColorStop(1, `rgba(${SOIL},0)`);
    ctx.fillStyle = edge;
    ctx.beginPath();
    ctx.arc(x, z, r + soft, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, z, r - 0.1, 0, Math.PI * 2);
    ctx.clip();
    for (let i = Math.round(r * r * 0.12); i > 0; i--) { // 물 뿌린 자리(진하다)와 먼저 마른 자리
      const a = rd() * Math.PI * 2, d = r * Math.sqrt(rd()), e = 1.2 + rd() * 3.2, wet = rd() < 0.55;
      spot(x + Math.cos(a) * d, z + Math.sin(a) * d, e, e * (0.4 + rd() * 0.5), wet ? '20,11,8' : '112,78,58', (wet ? 0.12 : 0.1) + rd() * 0.1, rd() * 3.14);
    }
    for (let i = Math.round(r * r * 0.8); i > 0; i--) { // 잔 얼룩(0.3~1.6m): 멀어서 알갱이가 뭉개지는 흙도 한 장으로 칠한 것처럼 보이지 않게
      const a = fleck() * Math.PI * 2, d = r * Math.sqrt(fleck()), e = 0.3 + fleck() * 1.3, dry = fleck() < 0.5;
      spot(x + Math.cos(a) * d, z + Math.sin(a) * d, e, e * (0.5 + fleck() * 0.5), dry ? '112,78,58' : '20,11,8', (dry ? 0.1 : 0.14) + fleck() * 0.12, fleck() * 3.14);
    }
    ctx.fillStyle = grit;
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillRect(x - r, z - r, 2 * r, 2 * r);
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  };
  // 밟힌 자국: 마르고 다져져 둘레 흙보다 15~20% 밝고 덜 붉은 흙(가운데가 진하고 가장자리로 풀린다). 크기는 받은 값의 1.5배
  const wear = (x, z, rx, rz, a, rot = 0) => spot(x, z, rx * 1.5, rz * 1.5, '104,72,54', Math.min(0.75, a * 1.1), rot);
  // 발자국: 어두운 자국과 밀려 올라온 밝은 흙이 짝으로
  const steps = (x, z, r, n) => {
    for (let i = 0; i < n; i++) {
      const a = rd() * Math.PI * 2, d = r * Math.sqrt(rd()), t = rd() * 3.14, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      spot(px, pz, 0.24, 0.13, '12,6,4', 0.3 + 0.2 * rd(), t);
      spot(px + 0.14, pz + 0.05, 0.18, 0.1, '140,104,80', 0.25, t);
    }
  };

  // 워닝 트랙·관중석 앞 흙 띠에도 같은 알갱이
  ctx.globalCompositeOperation = 'overlay';
  ctx.strokeStyle = grit;
  ctx.lineWidth = jamsil ? 4.4 : 9.4;
  polyline(oo);
  ctx.stroke();
  if (!jamsil) {
    ctx.lineWidth = 4.4;
    polyline(io);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';

  // 내야 흙: 투수판 중심 반지름 28.96m 호(파울라인 조금 바깥까지)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 3);
  ctx.lineTo(...dir(-47.5, 48));
  ctx.lineTo(0, -60);
  ctx.lineTo(...dir(47.5, 48));
  ctx.closePath();
  ctx.clip();
  dirt(0, -18.44, 28.96);
  // 내야수가 서는 자리(유격수 · 2루수 · 1·3루수 뒤)
  for (const [deg, r] of [[-19, 42], [19, 42], [-38, 33], [38, 33]]) wear(...dir(deg, r), 2.4, 1.8, 0.22, deg * D2R);
  // 갈퀴질 결: 마운드를 도는 가는 고랑(밝고 어두운 줄이 번갈아)
  ctx.lineWidth = 0.22;
  for (let r = 3.2, k = 0; r < 29; r += 0.45, k++) {
    ctx.strokeStyle = k % 2 ? 'rgba(255,214,170,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.beginPath();
    ctx.arc(0, -18.44, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  // 내야 잔디(베이스 길 안쪽)
  ctx.save();
  ctx.beginPath();
  const c = -19.4, hd = 17.4;
  ctx.moveTo(0, c + hd); ctx.lineTo(hd, c); ctx.lineTo(0, c - hd); ctx.lineTo(-hd, c); ctx.closePath();
  ctx.clip();
  mow();
  ctx.restore();
  dust([0, c + hd], [hd, c], [0, c - hd], [-hd, c], [0, c + hd]);
  dust(dir(-47.5, 48), [0, 3], dir(47.5, 48)); // 파울 쪽 흙 끝
  // 홈~1·3루 주로(원보다 먼저 — 원의 결이 주로 끝을 덮는다)
  ctx.strokeStyle = DIRT;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(...dir(-45, 27.4)); ctx.lineTo(0, 0); ctx.lineTo(...dir(45, 27.4));
  ctx.stroke();
  dirt(0, 0, 3.96); // 홈 둘레
  dirt(0, -18.44, 2.74); // 마운드(높이는 장면이 따로 올린다)
  // 마운드: 다져 올린 흙이라 내야 흙보다 조금 밝다
  spot(0, -18.44, 3.4, 3.4, '140,104,80', 0.22);
  for (const deg of [45, -45]) dirt(...dir(deg, 27.432), 2.2);
  // 밟힌 자국: 타석 둘(타자 발자리), 포수석, 마운드 투수판 앞 디딤발 자리와 뒤, 베이스 둘레(주자·수비가 밟는 쪽)
  for (const sx of [-1, 1]) wear(sx * 0.85, -0.1, 0.75, 1.1, 0.4);
  wear(0, 1.6, 0.9, 0.6, 0.3);
  wear(0, -18.44 + 1.5, 0.55, 0.85, 0.45);
  wear(0, -18.44 - 0.6, 0.8, 0.45, 0.25);
  for (const p of [dir(45, 27.432), [0, -38.795], dir(-45, 27.432)]) wear(p[0], p[1], 1.5, 1.5, 0.28);
  for (const deg of [45, -45]) wear(...dir(deg, 24), 0.5, 2.2, 0.18, deg * D2R); // 1·3루 앞 주로
  for (const [x, z, r, n] of [[0, 0.6, 2.4, 46], [0, -17.2, 1.5, 26], [...dir(45, 27.4), 2, 26], [0, -38.8, 2.2, 26], [...dir(-45, 27.4), 2, 26], ...[-38, -19, 19, 38].map((d) => [...dir(d, d % 2 ? 42 : 33), 2.6, 22])]) steps(x, z, r, n);
  for (const [x, z] of [[-0.75, -0.3], [-0.8, 0.45], [0.75, -0.3], [0.8, 0.45], [0, -17.05], [0.1, -18.25]]) spot(x, z, 0.42, 0.3, '14,8,5', 0.42); // 타자 뒷발 · 디딤발이 판 구덩이

  // 닳아서 누렇게 뜬 잔디(천연만): 파울선 옆과 흙에 닿는 가장자리에만 작게. 색 지도에는 흙을 옅게 섞어 두고, 풀 다발 크기로 갈라지는 것은 셰이더가 한다
  if (!turf) {
    const worn = (x, z, rx, rz, a) => { for (let i = 0; i < 5; i++) spot(x + (rd() - 0.5) * 2 * rx, z + (rd() - 0.5) * 2 * rz, rx * (0.4 + 0.5 * rd()), rz * (0.4 + 0.5 * rd()), SOIL, a * (0.5 + 0.5 * rd())); };
    foul(() => {
      for (let a = 7; a < 90; a += 5) worn(a + 3 * rd(), a < 34 ? 2.4 + 0.4 * rd() : 0.5 * rd(), 1.2, 0.35, 0.2 + 0.25 * rd());
      worn(29, 5, 1.2, 0.5, 0.35); // 코치 자리
    });
  }

  // 잠실 불펜: 울타리와 앞벽 사이가 모두 흙(벽 밖은 그라운드 윤곽이 자른다), 투수판 둘레는 다져 올린 밝은 흙
  if (jamsil) foul(() => {
    const [a, b] = PEN.a;
    ctx.beginPath();
    ctx.rect(a, PEN.off, b - a, 9);
    ctx.clip();
    dirt((a + b) / 2, 11, 14);
    for (const [x, y] of PEN.rubber) {
      ctx.fillStyle = 'rgba(140,104,80,0.14)';
      ctx.beginPath();
      ctx.arc(x, y, 1.5, 0, Math.PI * 2);
      ctx.fill();
      wear(x + 1.5, y, 0.85, 0.5, 0.4);
    }
    for (const [x, y] of PEN.plate) wear(x + 0.8, y, 0.7, 0.5, 0.3);
  });
  // 불펜(파울 지역, 폴 가까이): 작은 마운드
  else for (const deg of [-45, 45]) {
    const k = deg > 0 ? 1 : -1;
    for (const along of [62, 70]) {
      const [x, z] = dir(deg, along);
      dirt(x + k * 3.2 * Math.SQRT1_2, z + 3.2 * Math.SQRT1_2, 1.6); // 결 있는 흙(맨 칠은 좌석 시야에서 검은 원반으로 보였다)
      ctx.fillStyle = 'rgba(140,104,80,0.14)'; // 본 마운드처럼 다져 올린 밝은 흙
      ctx.beginPath();
      ctx.arc(x + k * 3.2 * Math.SQRT1_2, z + 3.2 * Math.SQRT1_2, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 선: 파울라인, 타석, 포수석, 코치 박스, 대기 타석
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 0.15;
  ctx.beginPath();
  ctx.moveTo(...dir(-45, field.left)); ctx.lineTo(0, 0); ctx.lineTo(...dir(45, field.right));
  ctx.stroke();
  ctx.lineWidth = 0.09;
  for (const sx of [-1, 1]) ctx.strokeRect(sx * 0.15 + (sx < 0 ? -1.22 : 0), -0.9, 1.22, 1.83);
  ctx.strokeRect(-0.55, 0.95, 1.1, 2.4);
  for (const deg of [-45, 45]) {
    const k = Math.sign(deg);
    ctx.save();
    ctx.rotate(deg * D2R);
    ctx.strokeRect(k * 3.5 + (k < 0 ? -3 : 0), -27.4 - 3, 3, 6.1);
    ctx.restore();
  }
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(sx * 11.5, 4.5, 0.76, 0, Math.PI * 2); ctx.stroke(); }
  // 베이스·홈플레이트·투수판
  ctx.fillStyle = LINE;
  for (const p of [dir(45, 27.432), [0, -38.795], dir(-45, 27.432)]) {
    ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(Math.PI / 4); ctx.fillRect(-0.21, -0.21, 0.42, 0.42); ctx.restore();
  }
  ctx.beginPath();
  ctx.moveTo(-0.215, -0.215); ctx.lineTo(0.215, -0.215); ctx.lineTo(0.215, 0); ctx.lineTo(0, 0.215); ctx.lineTo(-0.215, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(-0.305, -18.52, 0.61, 0.16);

  ctx.restore();
  return { canvas: cv, rect };
}

// ---- 글자 캔버스 ----

// 전광판(잠실 2018 사진의 짜임, 아홉 구장이 함께 쓴다): 위에 이닝 점수판과 볼 카운트, 양옆에 타순 자리, 가운데에 두 팀. 경기 전이라 이닝은 비고 이름 자리는 빈 칸이다(선수 이름 · 상표를 쓰지 않는다).
// 캔버스 아래 CLOCK 줄은 틀 위 시계의 그림이다. club(팀 이름) 은 구단 색
export const CLOCK = 64;
export function drawScoreboard(ctx, W, H, signage, club) {
  const S = H - CLOCK, [home, away] = (signage.title || '').split(/\s+vs\s+/i), lines = signage.lines ?? [], time = lines.join(' ').match(/\d{1,2}:\d{2}/)?.[0] ?? '';
  const box = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x * W, y * S, w * W, h * S); };
  const text = (t, x, y, size, c, max = 1, font = FONT) => { ctx.fillStyle = c; ctx.font = `700 ${size * S}px ${font}`; ctx.fillText(t, x * W, y * S, max * W); };
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#04060b';
  ctx.fillRect(0, 0, W, H);
  if (away) {
    const col = (i) => 0.105 + 0.0445 * (i + 0.5);
    box(0, 0, 0.815, 0.105, '#17328c');
    text('TEAM', 0.052, 0.056, 0.07, '#e8eefc', 0.09, NUM);
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', 'R', 'H', 'E', 'B'].forEach((t, i) => text(t, col(i), 0.056, 0.08, '#e8eefc', 0.04, NUM));
    [away, home].forEach((t, k) => {
      const y = 0.155 + 0.085 * k;
      text(t.split(/\s+/)[0], 0.052, y, 0.08, '#f2f6ff', 0.095);
      for (let i = 12; i < 16; i++) text('0', col(i), y, 0.085, i === 12 ? '#ff4a3d' : '#ffd23c', 0.04, NUM);
    });
    for (let i = 0; i <= 16; i++) box(0.105 + 0.0445 * i - 0.0006, 0, 0.0012, 0.285, '#5f74a8');
    // 볼 · 스트라이크 · 아웃(모두 꺼짐)
    [['B', 3], ['S', 2], ['O', 2]].forEach(([t, n], k) => {
      const y = 0.052 + 0.09 * k;
      text(t, 0.835, y, 0.08, '#e8eefc', 0.03, NUM);
      for (let i = 0; i < n; i++) { ctx.fillStyle = '#39414f'; ctx.beginPath(); ctx.arc((0.862 + 0.027 * i) * W, y * S, Math.min(0.033 * S, 0.012 * W), 0, Math.PI * 2); ctx.fill(); }
      text(['H', 'E', 'FC'][k], 0.965, y, 0.08, '#8794ad', 0.04, NUM);
    });
    // 타순 자리: 번호 · 빈 이름 칸 · 수비 자리
    const pos = [['CF', 'SS', 'LF', 'DH', 'RF', '3B', 'C', '2B', '1B', ''], ['3B', 'DH', 'RF', 'LF', 'C', '1B', '2B', 'SS', 'CF', '']];
    [0, 0.855].forEach((x, k) => pos[k].forEach((p, i) => {
      const y = 0.335 + 0.07 * i;
      text(i < 9 ? `${i + 1}` : 'P', x + 0.013, y, 0.064, '#e8eefc', 0.02, NUM);
      box(x + 0.027, y - 0.026, 0.084, 0.052, i === 9 ? '#2347b8' : '#152449');
      text(p, x + 0.128, y, 0.06, '#c9d6f2', 0.03, NUM);
    }));
    // 가운데: 두 팀(구단 색 바탕), 그 사이 시각, 밑줄에 날짜와 구장
    [[away, 0.155, '원정'], [home, 0.555, '홈']].forEach(([t, x, side]) => {
      const [name, ...rest] = t.split(/\s+/);
      box(x, 0.3, 0.29, 0.56, club(t));
      text(side, x + 0.145, 0.365, 0.06, '#e8eefc');
      text(name, x + 0.145, 0.55, 0.27, '#ffffff', 0.27);
      text(rest.join(' '), x + 0.145, 0.765, 0.09, '#ffffff', 0.27);
    });
    box(0.45, 0.3, 0.1, 0.56, '#0c1c52');
    text('경기 시작', 0.5, 0.42, 0.05, '#9fd8e8', 0.09);
    text(time, 0.5, 0.58, 0.15, '#ffffff', 0.09, NUM);
    box(0.155, 0.875, 0.69, 0.125, '#0f1f4d');
    text(lines.join('  ·  '), 0.5, 0.94, 0.075, '#f2f6ff', 0.66);
  } else {
    text(signage.title || '', 0.5, 0.44, 0.3, '#f2f6ff', 0.9);
    text(lines.join('  ·  '), 0.5, 0.75, 0.1, '#c9d6f2', 0.9);
  }
  // LED 알갱이(가까이서만 보이게 옅게)
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  for (let x = 0; x < W; x += 4) ctx.fillRect(x, 0, 1, H);
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
  ctx.fillStyle = '#ffd9d2';
  ctx.font = `700 ${CLOCK * 0.95}px ${NUM}`;
  ctx.fillText(time, CLOCK * 1.5, S + CLOCK * 0.54);
}

// 띠 전광판: 검은 바탕에 흰 굵은 폭 좁은 글자가 가운뎃점으로 나뉘어 이어진다
export function drawRibbon(ctx, W, H, signage) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#060c1c';
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${H * 0.6}px ${NUM}`;
  ctx.setTransform(0.8, 0, 0, 1, 0, 0);
  const parts = [signage.title, ...(signage.lines ?? []), '미리뷰'].filter(Boolean);
  // 되풀이되는 그림이라 끝에서 글자가 잘리지 않게: 폭에 온전히 드는 만큼만 넣고(적어도 한 바퀴의 첫 글) 남는 폭은 글 사이 틈에 고르게 나눈다
  const need = (t) => ctx.measureText(t).width + H * 1.6, full = W / 0.8, fit = [];
  let left = full;
  for (let i = 0; !fit.length || need(parts[i % parts.length]) <= left; i++) { fit.push(parts[i % parts.length]); left -= need(fit[i]); }
  const gap = H * 1.6 + left / fit.length;
  let x = gap * 0.8;
  for (const t of fit) {
    const w = ctx.measureText(t).width;
    ctx.fillStyle = '#e9eef8';
    ctx.fillText(t, x, H * 0.54);
    ctx.fillStyle = '#7f8db0';
    ctx.fillText('·', x - gap / 2, H * 0.54); // 점은 글 앞에 — 그림이 되풀이되는 자리에서도 빠지지 않는다
    x += w + gap;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// 좌석 글자(구장 영문 이름) 가림판 — 흰 글자. 좌석 하나가 한 점이 되게 좌석 가운데에서 읽는다
export function drawWord(word) {
  const W = 512, H = 64, [c, x] = canvas2d(W, H);
  x.fillStyle = '#000';
  x.fillRect(0, 0, W, H);
  x.fillStyle = '#fff';
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  // 좌석 한 줄이 글자 높이의 10% 안팎(외야 10~11열)이라 획과 틈이 두 줄씩은 되어야 읽힌다 — 굵고 넓은 글꼴의 대문자 높이를 판 높이에 꼭 맞추고,
  // 글자 사이를 넓혀 E 의 열린 쪽이 옆 글자에 붙어 B 처럼 닫히지 않게 한다
  x.font = `900 100px "Arial Black", "Helvetica Neue", ${NUM}`;
  x.letterSpacing = '28px';
  const m = x.measureText(word), h = m.actualBoundingBoxAscent + Math.max(0, m.actualBoundingBoxDescent), sy = H / h;
  x.setTransform(Math.min(1.5, (W * 0.96) / m.width), 0, 0, sy, W / 2, m.actualBoundingBoxAscent * sy);
  x.fillText(word, 14, 0);
  x.setTransform(1, 0, 0, 1, 0, 0);
  return c;
}

// ---- 텍스처 그림(구조물) ----

export function paint(w, h, draw, repeat = true) {
  const [c, x] = canvas2d(w, h);
  draw(x);
  return texture(c, repeat);
}


// 담장·앞벽 패드: 짙은 남색 완충재와 이음매(2.4m 마다 어두운 골 + 옆의 밝은 턱). 48m 를 한 장으로 되풀이한다.
// plain: 패드와 이음매만(광고는 adAtlas 를 따로 붙인다). 아니면(잠실 밖의 내야 앞벽) 광고 다섯을 패드 위에 찍는다(2048×128 — 광고 글자가 읽히게)
export const padTexture = (plain = false) => paint(plain ? 1024 : 2048, plain ? 64 : 128, (x) => {
  if (!plain) x.scale(2, 2);
  x.fillStyle = NAVY;
  x.fillRect(0, 0, 1024, 64);
  for (let i = 0; i < 20; i++) {
    x.fillStyle = 'rgba(0,0,0,0.5)';
    x.fillRect(i * 51.2, 0, 2, 64);
    x.fillStyle = 'rgba(150,200,210,0.2)';
    x.fillRect(i * 51.2 + 2, 0, 1.5, 64);
  }
  { // 완충재의 두께: 윗변은 둥글어 빛을 받고 아래로 갈수록 가라앉는다
    const v = x.createLinearGradient(0, 0, 0, 64);
    [[0, 'rgba(170,190,230,0.22)'], [0.1, 'rgba(170,190,230,0)'], [0.85, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.4)']].forEach((c) => v.addColorStop(...c));
    x.fillStyle = v;
    x.fillRect(0, 0, 1024, 64);
    // 판마다 가운데가 부풀어 빛을 받고 이음 쪽은 꺼진다. 아래에는 흙물이 튀고, 스파이크와 공에 긁힌 자국이 있다
    let n = 7; const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 20; i++) {
      const g0 = x.createLinearGradient(i * 51.2, 0, (i + 1) * 51.2, 0), t = rnd();
      [[0, 'rgba(0,0,0,0.4)'], [0.07, 'rgba(0,0,0,0.08)'], [0.4, `rgba(170,190,230,${0.02 + 0.05 * t})`], [0.92, 'rgba(0,0,0,0.08)'], [1, 'rgba(0,0,0,0.4)']].forEach((c) => g0.addColorStop(...c));
      x.fillStyle = g0; x.fillRect(i * 51.2, 0, 51.2, 64);
    }
    for (let i = 0; i < 260; i++) { const h = 14 * rnd() ** 2; x.fillStyle = `rgba(150,104,66,${0.05 + 0.13 * rnd()})`; x.fillRect(rnd() * 1024, 64 - h, 2 + 9 * rnd(), h); }
    for (let i = 0; i < 70; i++) { x.strokeStyle = `rgba(190,200,225,${0.05 + 0.12 * rnd()})`; x.lineWidth = 0.4 + 0.5 * rnd(); const X = rnd() * 1024, Y = 14 + 46 * rnd(); x.beginPath(); x.moveTo(X, Y); x.lineTo(X + 10 * rnd() - 5, Y + 6 * rnd() - 3); x.stroke(); }
  }
  if (plain) return;
  const m = 1024 / 48, ads = adCanvas(true);
  [[2.5, 0], [12.5, 3], [22.5, 5], [32.5, 6], [42, 1]].forEach(([at, k]) => x.drawImage(ads, (k % 2) * 1024, Math.floor(k / 2) * 256, 1024, 256, at * m, 9, 5.2 * m, 46));
});

// 외야 광고판 8종(지어낸 이름 · 도형 로고 · 굵은 글자, 실제 상표 없음) — 2048×1024 한 장에 2열 4줄, 한 칸 1024×256(가로세로 4:1 = 담장 판 6m × 1.5m).
// k 번 칸의 uv 는 [k % 2 / 2, 1 - (floor(k / 2) + 1) / 4] 부터 [1/2, 1/4] 크기(캔버스 위가 v 1)
export const AD_COUNT = 8;
export const NAVY = '#18203a';
const CREAM = '#e9e3cf'; // 잠실 담장(Commons 'Doosan Bears vs LG Twins' 2018 사진에서 잰 색)
// navy: 판 없이 남색 바탕에 크림색 이름과 도형만(잠실 담장)
const adCache = []; // [틀 있는 색 판, 틀 없는 색 판, , 남색] 캔버스는 한 번씩만 그린다(내야 앞벽 패드가 같은 그림을 옮겨 쓴다)
function adCanvas(navy = false, plain = navy) { // plain: 틀 · 얼룩 없는 판(담장 패드에 찍는 남색, 조명탑의 세로 광고판이 마크만 떼어 쓰는 것)
  const key = 2 * navy + plain;
  if (adCache[key]) return adCache[key];
  const W = 1024, H = 256, [c, x] = canvas2d(2048, 1024);
  const ads = [
    { bg: '#f2f4f6', fg: '#1d4fa8', name: '다솜우유', sub: '아침마다 한 잔', logo: (cx, cy) => { x.beginPath(); x.moveTo(cx, cy - 70); x.bezierCurveTo(cx + 62, cy + 5, cx + 50, cy + 70, cx, cy + 70); x.bezierCurveTo(cx - 50, cy + 70, cx - 62, cy + 5, cx, cy - 70); x.fill(); } },
    { bg: '#0b2a6b', fg: '#ffffff', name: 'VIOLINK', sub: '5G 데이터 무제한', logo: (cx, cy) => { x.lineWidth = 16; x.strokeStyle = navy ? CREAM : '#4fd1ff'; for (let k = 0; k < 3; k++) { x.beginPath(); x.arc(cx - 40, cy + 40, 30 + k * 34, -Math.PI / 2, 0); x.stroke(); } } },
    { bg: '#f07a1a', fg: '#2a1204', name: '바삭골 치킨', sub: '배달 1588-0000', logo: (cx, cy) => { x.beginPath(); x.arc(cx, cy, 72, 0, Math.PI * 2); x.fill(); x.fillStyle = navy ? NAVY : '#f07a1a'; x.beginPath(); x.arc(cx + 18, cy - 14, 26, 0, Math.PI * 2); x.fill(); } },
    { bg: '#111317', fg: '#ffd21f', name: 'STRIKO', sub: 'SPORTS GEAR', logo: (cx, cy) => { x.beginPath(); x.moveTo(cx - 80, cy + 60); x.lineTo(cx - 20, cy - 70); x.lineTo(cx + 20, cy - 70); x.lineTo(cx - 40, cy + 60); x.fill(); x.beginPath(); x.moveTo(cx - 5, cy + 60); x.lineTo(cx + 55, cy - 70); x.lineTo(cx + 85, cy - 70); x.lineTo(cx + 25, cy + 60); x.fill(); } },
    { bg: '#0f7a4a', fg: '#ffffff', name: '솔모은행', sub: '함께 자라는 저축', logo: (cx, cy) => { x.beginPath(); x.moveTo(cx, cy - 75); x.lineTo(cx + 70, cy + 55); x.lineTo(cx - 70, cy + 55); x.closePath(); x.fill(); x.fillStyle = navy ? NAVY : '#0f7a4a'; x.fillRect(cx - 8, cy - 10, 16, 66); } },
    { bg: '#c8202e', fg: '#ffffff', name: '모아카드', sub: '쓸 때마다 쌓이는 적립', logo: (cx, cy) => { x.save(); x.translate(cx, cy); x.rotate(-0.25); x.fillRect(-80, -50, 160, 100); x.fillStyle = navy ? NAVY : '#c8202e'; x.fillRect(-80, -22, 160, 18); x.restore(); } },
    { bg: '#0c8c8c', fg: '#ffffff', name: 'RUNNA', sub: '이온 음료', logo: (cx, cy) => { x.beginPath(); x.moveTo(cx + 20, cy - 80); x.lineTo(cx - 45, cy + 10); x.lineTo(cx - 2, cy + 10); x.lineTo(cx - 22, cy + 80); x.lineTo(cx + 48, cy - 12); x.lineTo(cx + 6, cy - 12); x.closePath(); x.fill(); } },
    { bg: '#e9e2d0', fg: '#14234a', name: '하늘결 항공', sub: '제주 매일 40편', logo: (cx, cy) => { x.beginPath(); x.moveTo(cx - 85, cy + 10); x.lineTo(cx + 85, cy - 40); x.lineTo(cx - 10, cy + 25); x.lineTo(cx - 30, cy + 70); x.lineTo(cx - 45, cy + 22); x.closePath(); x.fill(); } },
  ];
  ads.forEach((ad, k) => {
    if (navy) Object.assign(ad, { bg: NAVY, fg: ad.name === 'STRIKO' ? ad.fg : CREAM });
    const ox = (k % 2) * W, oy = Math.floor(k / 2) * H;
    x.save();
    x.translate(ox, oy);
    x.beginPath();
    x.rect(0, 0, W, H);
    x.clip();
    x.fillStyle = ad.bg;
    x.fillRect(0, 0, W, H);
    if (!plain) { // 인쇄한 천을 틀에 메운 옥외 광고: 오른쪽에 비스듬히 갈라진 짙은 면과 크게 깔린 마크, 잔 글줄. 단색 판에 글자만 얹으면 소품으로 보인다
      x.fillStyle = 'rgba(0,0,0,0.2)';
      x.beginPath(); x.moveTo(790, 0); x.lineTo(W, 0); x.lineTo(W, H); x.lineTo(700, H); x.fill();
      x.fillStyle = ad.fg;
      x.save(); x.globalAlpha = 0.2; x.translate(890, H / 2 + 10); x.scale(1.75, 1.75); ad.logo(0, 0); x.restore();
      x.globalAlpha = 0.62;
      for (const [k, w] of [150, 118, 136].entries()) x.fillRect(W - 24 - w, H - 74 + k * 18, w, 7);
      x.globalAlpha = 1;
    }
    x.fillStyle = ad.fg;
    ad.logo(150, H / 2);
    x.fillStyle = ad.fg;
    x.textBaseline = 'middle';
    x.textAlign = 'left';
    x.font = `800 ${navy ? 150 : 112}px ${FONT}`;
    x.fillText(ad.name, 270, H * (navy ? 0.52 : 0.44), W - (plain ? 310 : 490));
    if (navy) return x.restore();
    x.globalAlpha = 0.8;
    x.font = `600 40px ${FONT}`;
    x.fillText(ad.sub, 274, H * 0.8, W - (plain ? 310 : 560));
    if (plain) return x.restore();
    x.globalAlpha = 1;
    // 위 등 셋이 비춘 얼룩, 아래로 갈수록 가라앉는 빛, 천을 이은 자리와 물때, 알루미늄 틀
    for (const cx of [170, 512, 854]) { const gr = x.createRadialGradient(cx, -10, 10, cx, -10, 250); gr.addColorStop(0, 'rgba(255,246,225,0.42)'); gr.addColorStop(1, 'rgba(255,246,225,0)'); x.fillStyle = gr; x.fillRect(0, 0, W, H); }
    const fall = x.createLinearGradient(0, 0, 0, H); fall.addColorStop(0.2, 'rgba(0,0,0,0)'); fall.addColorStop(1, 'rgba(0,0,0,0.42)'); x.fillStyle = fall; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(20,18,14,${0.03 + 0.05 * ((i * 7) % 5) / 5})`; x.fillRect((i * 397 + k * 61) % W, 0, 3 + (i % 4) * 3, H * (0.3 + 0.7 * ((i * 13) % 9) / 9)); }
    for (const sx of [341, 683]) { x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(sx, 0, 3, H); x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(sx + 3, 0, 2, H); }
    x.lineWidth = 14; x.strokeStyle = '#74777a'; x.strokeRect(7, 7, W - 14, H - 14); x.lineWidth = 3; x.strokeStyle = 'rgba(0,0,0,0.55)'; x.strokeRect(15, 15, W - 30, H - 30);
    x.restore();
  });
  if (document.fonts?.status === 'loaded') adCache[key] = c; // 글꼴이 실리기 전에 그린 것은 남기지 않는다(다음 장면에서 제 글꼴로 다시 그린다)
  return c;
}
export const adAtlas = (navy = false) => texture(adCanvas(navy));
// 외야 조명탑 기둥 사이의 세로 광고판 넷(한 칸 256 × 330) — 같은 광고의 그림과 이름을 위아래로 옮겨 놓는다
export const towerAds = () => paint(1024, 330, (x) => {
  const c = adCanvas(false, true);
  [0, 5, 7, 1].forEach((k, i) => {
    const ox = (k % 2) * 1024, oy = Math.floor(k / 2) * 256;
    x.drawImage(c, ox + 2, oy + 2, 4, 4, i * 256, 0, 256, 330); // 바탕색
    x.drawImage(c, ox + 40, oy + 10, 220, 236, i * 256 + 48, 30, 160, 172);
    x.drawImage(c, ox + 262, oy + 40, 520, 200, i * 256 + 16, 214, 230, 88);
  });
});

// 잠실 외야 뒤 광고 띠: 지어낸 상호를 틈 없이 이은 네 줄(한 줄 2048 × 64 = 48m × 1.6m). 판마다 폭과 바탕이 다르다
const RIM_ADS = [
  [['모을빛 조명', '#17233f', '#e6e1d2', 5], ['솔모은행', '#cfccc2', '#0f7a4a', 4], ['TRENVOQ', '#16181c', '#d8d4c8', 4], ['또랑샘 생수', '#1c6a86', '#eceadf', 5], ['느루 침대', '#c9a13a', '#2a1d08', 4]],
  [['차곡 저축은행', '#cfccc2', '#1d5a40', 6], ['바로켜 전기', '#8f2330', '#efe9dc', 4], ['둥실구름 여행', '#22497f', '#efe9dc', 5], ['KOVALIN', '#d5cfbd', '#22252c', 3], ['별솔찬 대학교', '#17233f', '#e6e1d2', 5]],
  [['알밤톨톨 제과', '#6b3a22', '#efe3cc', 5], ['너울바위 건설', '#cfccc2', '#8f2330', 4], ['느루 침대', '#23355f', '#e6e1d2', 4], ['또랑샘 생수', '#d2d6d4', '#1c6a86', 5], ['TRENVOQ', '#8f2330', '#efe9dc', 4]],
  [['둥실구름 여행', '#d5cfbd', '#22497f', 5], ['모을빛 조명', '#16181c', '#d9b54a', 5], ['별솔찬 대학교', '#1d5a40', '#e6e1d2', 5], ['차곡 저축은행', '#17233f', '#e6e1d2', 5], ['바로켜 전기', '#cfccc2', '#17233f', 4]],
];
export function rimAds() {
  const draw = (x) => RIM_ADS.forEach((row, r) => {
    const k = 2048 / row.reduce((n, a) => n + a[3], 0);
    let l = 0;
    x.textBaseline = 'middle';
    x.textAlign = 'center';
    for (const [name, bg, fg, w] of row) {
      x.fillStyle = bg;
      x.fillRect(l, r * 64, w * k, 64);
      x.fillStyle = fg;
      x.font = `800 42px ${FONT}`;
      x.fillText(name, l + (w * k) / 2, r * 64 + 34, w * k - 40);
      l += w * k;
      x.fillStyle = '#0b0d12';
      x.fillRect(l - 3, r * 64, 3, 64);
    }
    x.fillRect(0, r * 64, 2048, 3);
    x.fillRect(0, r * 64 + 61, 2048, 3);
  });
  const map = paint(2048, 256, draw, false);
  if (document.fonts?.status !== 'loaded') document.fonts?.ready.then(() => { draw(map.image.getContext('2d')); map.needsUpdate = true; }); // 글꼴이 늦게 실리면 다시 그린다
  return map;
}

// 잠실 구역 번호판: 한 칸 128 × 160 을 8열로. 레드석은 붉은 판, 나머지는 남색 판에 왼쪽 위 '블록 Block'(밑줄), 아래 큰 숫자(2023 · 2018 사진). 마지막 칸은 글자 없는 뒷면이다
// uv(k) 는 k 번 칸의 [왼쪽, 아래, 오른쪽, 위]
export function blockPlates(list) {
  const rows = Math.ceil((list.length + 1) / 8), H = rows * 160;
  const draw = (x) => [...list, null].forEach((s, k) => {
    x.save();
    x.translate((k % 8) * 128, Math.floor(k / 8) * 160);
    x.fillStyle = s?.zoneId === 'red' ? '#a3122c' : NAVY;
    x.fillRect(0, 0, 128, 160);
    if (s) {
      x.fillStyle = '#d9d8d6';
      x.textBaseline = 'alphabetic';
      x.textAlign = 'left';
      x.font = `700 17px ${FONT}`;
      x.fillText('블록 Block', 12, 34);
      x.fillRect(12, 40, 80, 1.5);
      x.textAlign = 'center';
      x.font = `700 92px ${FONT}`;
      x.fillText(s.label, 64, 140, 110);
    }
    x.restore();
  });
  const map = paint(1024, H, draw, false);
  if (document.fonts?.status !== 'loaded') document.fonts?.ready.then(() => { draw(map.image.getContext('2d')); map.needsUpdate = true; }); // 글꼴이 늦게 실리면 다시 그린다
  return { map, uv: (k) => [(k % 8) / 8, 1 - (Math.floor(k / 8) + 1) / rows, (k % 8 + 1) / 8, 1 - Math.floor(k / 8) / rows] };
}

// 층 사이 방의 안쪽 벽(발광 면): 천장 등이 위에서 비춘다 — 위가 밝고 아래로 가라앉는다. 길게 보면 밝기가 조금씩 다르고 꺼진 칸이 섞인다
export const roomTexture = () => paint(512, 64, (x) => {
  const rnd = random(5);
  x.fillStyle = '#05070c';
  x.fillRect(0, 0, 512, 64);
  for (let i = 0; i < 8; i++) {
    const b = rnd() < 0.2 ? 0.18 : 0.6 + rnd() * 0.4;
    const g = x.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, `rgba(170,178,192,${b})`);
    g.addColorStop(1, `rgba(52,58,70,${b * 0.8})`);
    x.fillStyle = g;
    x.fillRect(i * 64, 0, 64, 64);
    x.fillStyle = '#05070c'; // 칸 사이 벽과 창살
    x.fillRect(i * 64, 0, 4, 64);
    x.fillRect(i * 64 + 33, 0, 1.5, 64);
  }
});

// 조명탑 램프 판: 알알이 보이는 램프 격자(흰 덩어리로 뭉개지지 않게 알 사이를 어둡게 둔다)
export const lampTexture = () => paint(256, 144, (x) => {
  x.fillStyle = '#0a0d14';
  x.fillRect(0, 0, 256, 144);
  for (let i = 0; i < 10; i++) for (let j = 0; j < 6; j++) {
    const cx = 12.8 + i * 25.6, cy = 12 + j * 24, gr = x.createRadialGradient(cx, cy, 0, cx, cy, 9);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(0.5, '#dfe9ff');
    gr.addColorStop(1, 'rgba(160,190,255,0)');
    x.fillStyle = gr;
    x.fillRect(cx - 10, cy - 10, 20, 20);
  }
}, false);
