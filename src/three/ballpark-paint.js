// 야구장 장면이 쓰는 캔버스 그림 — 그라운드 색 지도, 전광판·띠 전광판 글자, 좌석 글자 가림판, 패드·램프 무늬.
// 밝기는 여기서 굽지 않는다(색과 무늬만). 빛은 ballpark-scene.js 의 조명이 만든다.
import { canvas2d, texture, random, FONT } from './util.js';

const D2R = Math.PI / 180;
export const NUM = '"Barlow Condensed", "Arial Narrow", ' + FONT;

// ---- 그라운드 그림 ----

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
  const circle = (x, z, r, fill) => { ctx.beginPath(); ctx.arc(x, z, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); };
  const dir = (deg, r) => [Math.sin(deg * D2R) * r, -Math.cos(deg * D2R) * r];

  // 초록(인조 잔디는 조금 더 푸르다), 탁한 붉은 갈색 흙, 또렷한 흰 선 — 조명이 밝기를 만든다
  const GRASS = field.turf === 'artificial' ? '#0a885c' : '#0a8856', DIRT = '#43291f', TRACK = '#38241b', LINE = '#f3f6f1';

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
  ctx.strokeStyle = TRACK;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 9.4;
  polyline(oo);
  ctx.stroke();
  ctx.lineWidth = 4.4;
  polyline(io);
  ctx.stroke();

  // 내야 흙: 투수판 중심 반지름 28.96m 호(파울라인 조금 바깥까지)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 3);
  ctx.lineTo(...dir(-47.5, 48));
  ctx.lineTo(0, -60);
  ctx.lineTo(...dir(47.5, 48));
  ctx.closePath();
  ctx.clip();
  circle(0, -18.44, 28.96, DIRT);
  // 갈퀴질 결: 마운드를 도는 가는 고랑(밝고 어두운 줄이 번갈아)
  ctx.lineWidth = 0.22;
  for (let r = 3.2, k = 0; r < 29; r += 0.45, k++) {
    ctx.strokeStyle = k % 2 ? 'rgba(255,214,170,0.04)' : 'rgba(0,0,0,0.07)';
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
  circle(0, 0, 3.96, DIRT); // 홈 둘레
  circle(0, -18.44, 2.74, DIRT); // 마운드
  for (const deg of [45, -45]) circle(...dir(deg, 27.432), 2.2, DIRT);
  // 홈~1·3루 주로
  ctx.strokeStyle = DIRT;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(...dir(-45, 27.4)); ctx.lineTo(0, 0); ctx.lineTo(...dir(45, 27.4));
  ctx.stroke();

  // 불펜(파울 지역, 폴 가까이): 작은 마운드
  for (const deg of [-45, 45]) {
    const k = deg > 0 ? 1 : -1;
    for (const along of [62, 70]) {
      const [x, z] = dir(deg, along);
      circle(x + k * 3.2 * Math.SQRT1_2, z + 3.2 * Math.SQRT1_2, 1.6, TRACK);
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

// 전광판: 큰 굵은 글자 '홈팀  시각  원정팀', 아래에 팀 이름과 안내 한 줄
export function drawBoard(ctx, W, H, signage) {
  const [home, away] = (signage.title || '').split(/\s+vs\s+/i);
  const lines = signage.lines ?? [];
  const time = lines.join(' ').match(/\d{1,2}:\d{2}/)?.[0] ?? '';
  ctx.fillStyle = '#03060c';
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  const u = H / 10, short = (t) => (t || '').split(/\s+/)[0];
  if (away) {
    const side = W * 0.36;
    ctx.fillStyle = '#f2f6ff';
    ctx.font = `700 ${u * 4.4}px ${NUM}`;
    ctx.fillText(short(home), W * 0.21, u * 4.3, side);
    ctx.fillText(short(away), W * 0.79, u * 4.3, side);
    ctx.fillStyle = '#9fc4ff';
    ctx.font = `700 ${u * 2.1}px ${NUM}`;
    ctx.fillText(time || 'VS', W / 2, u * 4.3, W * 0.2);
    ctx.fillStyle = '#8ea2c8';
    ctx.font = `600 ${u * 0.95}px ${FONT}`;
    ctx.fillText(home, W * 0.21, u * 7.4, side);
    ctx.fillText(away, W * 0.79, u * 7.4, side);
    ctx.fillStyle = '#5b9dff';
    ctx.fillRect(W * 0.06, u * 6.5, W * 0.3, u * 0.14);
    ctx.fillStyle = '#ffb238';
    ctx.fillRect(W * 0.64, u * 6.5, W * 0.3, u * 0.14);
  } else {
    ctx.fillStyle = '#f2f6ff';
    ctx.font = `800 ${u * 3.4}px ${FONT}`;
    ctx.fillText(signage.title || '', W / 2, u * 4.4, W * 0.9);
  }
  ctx.fillStyle = '#c9d6f2';
  ctx.font = `700 ${u * 0.95}px ${FONT}`;
  ctx.fillText(lines.join('  ·  '), W / 2, u * 1.25, W * 0.9);
  ctx.fillStyle = '#6f83ad';
  ctx.font = `700 ${u * 0.8}px ${FONT}`;
  ctx.fillText('미리뷰', W / 2, u * 9.0);
  // LED 알갱이(가까이서만 보이게 옅게)
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  for (let x = 0; x < W; x += 4) ctx.fillRect(x, 0, 1, H);
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
}

// 띠 전광판: 검은 바탕에 흰 굵은 폭 좁은 글자가 가운뎃점으로 나뉘어 흐른다
export function drawRibbon(ctx, W, H, signage) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#020409';
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${H * 0.6}px ${NUM}`;
  ctx.setTransform(0.8, 0, 0, 1, 0, 0);
  const parts = [signage.title, ...(signage.lines ?? []), '미리뷰'].filter(Boolean);
  let x = H * 0.5, i = 0;
  while (x < W / 0.8) {
    const t = parts[i % parts.length];
    ctx.fillStyle = '#e9eef8';
    ctx.fillText(t, x, H * 0.54);
    x += ctx.measureText(t).width + H * 0.7;
    ctx.fillStyle = '#7f8db0';
    ctx.fillText('·', x, H * 0.54);
    x += H * 0.9;
    i++;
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
  x.font = `700 78px ${NUM}`;
  x.letterSpacing = '6px';
  const w = x.measureText(word).width;
  x.setTransform(Math.min(1.5, (W * 0.94) / w), 0, 0, 1, W / 2, 0);
  x.fillText(word, 5, 60);
  x.setTransform(1, 0, 0, 1, 0, 0);
  return c;
}

// ---- 텍스처 그림(구조물) ----

export function paint(w, h, draw, repeat = true) {
  const [c, x] = canvas2d(w, h);
  draw(x);
  return texture(c, repeat);
}


// 담장·앞벽 패드: 어두운 청록 패드와 이음매, 색 판 몇 장(상표 없는 청록·호박색 면)
export const padTexture = () => paint(1024, 64, (x) => {
  x.fillStyle = '#081a26';
  x.fillRect(0, 0, 1024, 64);
  x.fillStyle = 'rgba(0,0,0,0.45)';
  for (let i = 0; i < 20; i++) x.fillRect(i * 51.2, 0, 2, 64);
  const m = 1024 / 48;
  for (const [at, w, c, d] of [[3, 6, '#0f8f96', '#5fd3d6'], [13.5, 5, '#b9802a', '#f0c36a'], [24, 7, '#0c6f8f', '#56b9dc'], [36.5, 5, '#0f8f96', '#5fd3d6'], [43, 3.6, '#b9802a', '#f0c36a']]) {
    x.fillStyle = c;
    x.fillRect(at * m, 10, w * m, 46);
    x.fillStyle = d;
    x.fillRect(at * m + w * m * 0.18, 27, w * m * 0.64, 6);
    x.fillRect(at * m + w * m * 0.3, 38, w * m * 0.4, 3);
  }
});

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
