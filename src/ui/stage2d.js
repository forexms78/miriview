// 2D 대체 화면 — WebGL 이 안 되는 기기와 개발 확인용. Stage 약속(src/contracts.js)을 캔버스 2D 로 구현한다.
// 위에서 본 그림: 화면 x = 모델 x, 화면 y = 모델 z. 야구장은 홈이 아래·외야가 위, 페스티벌은 무대가 위.
// 끌어서 옮기고 휠로 확대한다. 손가락 두 개 확대는 없다.

const COLOR = {
  bg: '#060a14',
  ground: '#0c1a16',
  grass: '#17452c',
  dirt: '#5a4330',
  chalk: 'rgba(255,255,255,0.55)',
  stage: '#2b3346',
  // 구역은 등급 색 대신 한 계열 파랑 — 구역마다 밝기만 조금 다르다(3D 관중석과 같은 말투)
  stand: ['#123c66', '#164572', '#10365d'],
  lit: '#4cc9f5',
  zone: '#2c76b4',
  open: '#1c5d93',
  free: '#2cc3f0',
  sold: '#0c3456',
  mine: '#f4b444',
  text: 'rgba(238,242,248,0.85)',
  edge: 'rgba(255,255,255,0.9)',
};
const D2R = Math.PI / 180;

export function createStage2d(canvas, { reducedMotion = false } = {}) {
  const ctx = canvas.getContext('2d');
  const subs = {};
  const emit = (type, v) => subs[type]?.forEach((f) => f(v));

  let model = null, mode = 'preview', payload = {}, hover = null, zoneFilter = null;
  let states = new Map();
  let w = 0, h = 0, dpr = 1;
  let view = { x: 0, z: 0, s: 1 }; // 화면 가운데에 오는 모델 점과 m 당 px
  let anim = null, raf = 0, dead = false;

  // ---- 좌표 ----
  const sx = (x) => w / 2 + (x - view.x) * view.s;
  const sy = (z) => h / 2 + (z - view.z) * view.s;
  const mx = (px) => view.x + (px - w / 2) / view.s;
  const mz = (py) => view.z + (py - h / 2) / view.s;

  function boxView(x0, z0, x1, z1, fill = 0.88) {
    const s = Math.min((w * fill) / Math.max(1, x1 - x0), (h * fill) / Math.max(1, z1 - z0));
    return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, s };
  }
  function outlineBox(pts, pad = 0) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    return [x0 - pad, z0 - pad, x1 + pad, z1 + pad];
  }

  // 모드마다 카메라 자리
  function fitFor() {
    if (!model || !w) return view;
    const b = model.bounds;
    const whole = boxView(b.min[0], b.min[2], b.max[0], b.max[2], mode === 'preview' ? 0.82 : 0.9);
    const sec = model.sectionById[payload.sectionId];
    if (mode === 'section' && sec) {
      const [x0, z0, x1, z1] = outlineBox(sec.outline, 6);
      return boxView(x0, z0, x1, z1, w < 640 ? 0.8 : 0.62);
    }
    if (mode === 'seat' && sec) {
      const p = model.seatPosition(sec.id, payload.row, payload.seat);
      if (p) return { x: p[0], z: p[2], s: Math.min(w, h) / 30 };
    }
    return whole;
  }

  function moveTo(target) {
    if (reducedMotion || !w) {
      view = target;
      anim = null;
      emit('modechange', { mode, settled: true });
      return draw();
    }
    anim = { from: { ...view }, to: target, t0: performance.now(), dur: 450 };
    emit('modechange', { mode, settled: false });
    tick();
  }

  function tick() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (anim) {
        const k = Math.min(1, (performance.now() - anim.t0) / anim.dur);
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        // 확대율은 로그 공간에서 섞어야 고르게 보인다
        view = {
          x: anim.from.x + (anim.to.x - anim.from.x) * e,
          z: anim.from.z + (anim.to.z - anim.from.z) * e,
          s: Math.exp(Math.log(anim.from.s) + (Math.log(anim.to.s) - Math.log(anim.from.s)) * e),
        };
        if (k >= 1) {
          anim = null;
          emit('modechange', { mode, settled: true });
        }
      }
      paint();
      emit('frame');
      if (anim) tick();
    });
  }
  const draw = () => { if (!dead) tick(); };

  // ---- 그리기 ----
  function poly(pts) {
    ctx.beginPath();
    pts.forEach(([x, z], i) => (i ? ctx.lineTo(sx(x), sy(z)) : ctx.moveTo(sx(x), sy(z))));
    ctx.closePath();
  }

  function paintBallparkGround() {
    const f = model.data.field;
    const ang = [-45, -22.5, 0, 22.5, 45], dist = [f.left, f.leftCenter, f.center, f.rightCenter, f.right];
    const fair = [[0, 0]];
    for (let a = -45; a <= 45; a += 1.5) {
      let i = Math.min(3, Math.floor((a + 45) / 22.5));
      const k = (a - ang[i]) / 22.5;
      const r = dist[i] + (dist[i + 1] - dist[i]) * k;
      fair.push([Math.sin(a * D2R) * r, -Math.cos(a * D2R) * r]);
    }
    ctx.fillStyle = COLOR.grass;
    poly(fair);
    ctx.fill();
    // 내야 흙(투수판 중심 반지름 29m 를 파울라인 안으로)과 베이스 다이아몬드
    ctx.save();
    poly(fair);
    ctx.clip();
    ctx.fillStyle = COLOR.dirt;
    ctx.beginPath();
    ctx.arc(sx(0), sy(-18.44), 29 * view.s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const b = 27.432 * Math.SQRT1_2;
    ctx.fillStyle = COLOR.grass;
    poly([[0, -3], [b - 3, -b], [0, -2 * b + 3], [-b + 3, -b]]);
    ctx.fill();
    ctx.strokeStyle = COLOR.chalk;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx(fair[1][0]), sy(fair[1][1]));
    ctx.lineTo(sx(0), sy(0));
    ctx.lineTo(sx(fair.at(-1)[0]), sy(fair.at(-1)[1]));
    ctx.stroke();
  }

  function paintFestivalGround() {
    const { ground, stages } = model.data;
    ctx.fillStyle = ground.surface === 'paved' ? '#151a24' : COLOR.ground;
    poly(ground.outline);
    ctx.fill();
    for (const st of stages) {
      // pos 는 무대 앞면 가운데, 무대는 facingDeg 쪽을 본다 — 깊이는 그 반대쪽으로
      const a = st.facingDeg * D2R, fx = Math.sin(a), fz = Math.cos(a), rx = fz, rz = -fx;
      const [px, pz] = st.pos, hw = st.width / 2;
      const pts = [
        [px + rx * hw, pz + rz * hw], [px - rx * hw, pz - rz * hw],
        [px - rx * hw - fx * st.depth, pz - rz * hw - fz * st.depth], [px + rx * hw - fx * st.depth, pz + rz * hw - fz * st.depth],
      ];
      ctx.fillStyle = st.role === 'main' ? '#3a4560' : COLOR.stage;
      poly(pts);
      ctx.fill();
      ctx.strokeStyle = COLOR.chalk;
      ctx.stroke();
      // 무대 이름은 무대 뒤(관객 반대쪽)에 — 무대 위에 쓰면 좁은 무대에서 앞 구역 글자와 겹친다.
      // 기운 무대도 글 상자가 무대에 걸치지 않게 글 폭·높이를 무대가 보는 쪽으로 투영한 만큼 더 물린다
      ctx.font = `600 11px "Barlow Condensed", -apple-system, "Apple SD Gothic Neo", sans-serif`;
      const back = st.depth + (6 + Math.abs(fx) * ctx.measureText(st.name).width / 2 + Math.abs(fz) * 7) / view.s;
      label(st.name, px - fx * back, pz - fz * back, 11);
    }
  }

  // maxW(px) 를 주면 그 폭에 안 들어가는 글은 그리지 않는다
  function label(text, x, z, size, maxW = Infinity) {
    ctx.font = `600 ${size}px "Barlow Condensed", -apple-system, "Apple SD Gothic Neo", sans-serif`;
    if (ctx.measureText(text).width > maxW) return;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = COLOR.text;
    ctx.fillText(text, sx(x), sy(z));
  }

  const pickable = (s) => s.kind === 'seats' || s.viewable;

  function paint() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = COLOR.bg;
    ctx.fillRect(0, 0, w, h);
    if (!model) return;
    if (model.kind === 'ballpark') paintBallparkGround();
    else paintFestivalGround();

    const open = mode === 'section' || mode === 'seat' ? payload.sectionId : null;
    model.sections.forEach((s, i) => {
      const lit = hover?.sectionId === s.id && hover.row == null;
      let fill = COLOR.stand[i % 3], alpha = open ? 0.45 : 0.95;
      if (s.id === open) [fill, alpha] = [COLOR.open, 0.9];
      if (zoneFilter) [fill, alpha] = s.zoneId === zoneFilter ? [COLOR.zone, 1] : [fill, 0.35];
      if (!pickable(s)) [fill, alpha] = ['#2a2f3a', 0.5];
      if (lit) [fill, alpha] = [COLOR.lit, 1];
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      poly(s.outline);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (lit || s.id === open) {
        ctx.strokeStyle = COLOR.edge;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    });

    // 구역 번호·이름 — 글자가 들어갈 만큼 커졌을 때만
    if (!open) {
      for (const s of model.sections) {
        if (s.kind === 'seats' && view.s >= 3.2) label(s.label, s.center[0], s.center[2], 10);
        if (s.kind === 'area') {
          const [x0, , x1] = outlineBox(s.outline);
          label(s.label, s.center[0], s.center[2], 11, (x1 - x0) * view.s - 6);
        }
      }
    }

    const sec = open && model.sectionById[open];
    if (sec?.kind === 'seats') paintSeats(sec);
  }

  function paintSeats(sec) {
    const st = states.get(sec.id);
    const buf = model.seatBuffer;
    const size = Math.max(2, 0.42 * view.s);
    const color = [COLOR.free, COLOR.sold, COLOR.mine];
    for (let i = 0; i < sec.seatCount; i++) {
      const j = (sec.firstSeatIndex + i) * 4;
      ctx.fillStyle = color[st?.[i] ?? 0];
      ctx.fillRect(sx(buf[j]) - size / 2, sy(buf[j + 2]) - size / 2, size, size);
    }
    const ring = (row, seat, c, r) => {
      const p = model.seatPosition(sec.id, row, seat);
      if (!p) return null;
      ctx.strokeStyle = c;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx(p[0]), sy(p[2]), r, 0, Math.PI * 2);
      ctx.stroke();
      return p;
    };
    if (mode === 'seat') {
      const p = ring(payload.row, payload.seat, COLOR.mine, size * 1.3 + 3);
      if (p) {
        // 그 자리에서 바라보는 쪽(시야가 보는 점)으로 선
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = COLOR.mine;
        ctx.beginPath();
        ctx.moveTo(sx(p[0]), sy(p[2]));
        ctx.lineTo(sx(model.focus[0]), sy(model.focus[2]));
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (hover?.sectionId === sec.id && hover.row != null) ring(hover.row, hover.seat, COLOR.edge, size + 3);
  }

  // ---- 집기 ----
  function inside(pts, x, z) {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, zi] = pts[i], [xj, zj] = pts[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  }
  function sectionAt(x, z) {
    for (let i = model.sections.length - 1; i >= 0; i--) {
      const s = model.sections[i];
      if (pickable(s) && inside(s.outline, x, z)) return s;
    }
    return null;
  }
  function seatAt(sec, px, py) {
    let best = null, bd = Math.max(10, 0.5 * view.s) ** 2;
    let i = 0;
    sec.rows.forEach((n, row) => {
      for (let seat = 0; seat < n; seat++, i++) {
        const j = (sec.firstSeatIndex + i) * 4;
        const d = (sx(model.seatBuffer[j]) - px) ** 2 + (sy(model.seatBuffer[j + 2]) - py) ** 2;
        if (d < bd) { bd = d; best = { sectionId: sec.id, row, seat }; }
      }
    });
    return best;
  }

  // 화면 점 → {kind:'seat'|'section'|'ground', ...}
  function hit(px, py) {
    if (!model || mode === 'preview') return null;
    const x = mx(px), z = mz(py);
    const open = (mode === 'section' || mode === 'seat') && model.sectionById[payload.sectionId];
    if (open?.kind === 'seats') {
      const s = seatAt(open, px, py);
      if (s) return { kind: 'seat', ...s };
    }
    if (open?.kind === 'area' && inside(open.outline, x, z)) return { kind: 'ground', sectionId: open.id, point: [x, z] };
    const s = sectionAt(x, z);
    return s && s.id !== open?.id ? { kind: 'section', sectionId: s.id } : null;
  }

  let lastHover = '';
  function setPointerHover(hh) {
    const key = hh ? `${hh.kind}|${hh.sectionId}|${hh.row}|${hh.seat}` : '';
    if (key === lastHover) return;
    const was = lastHover.split('|')[0];
    lastHover = key;
    if (was === 'seat' && hh?.kind !== 'seat') emit('seathover', null);
    if (was === 'section' && hh?.kind !== 'section') emit('sectionhover', null);
    if (hh?.kind === 'seat') emit('seathover', { sectionId: hh.sectionId, row: hh.row, seat: hh.seat });
    if (hh?.kind === 'section') emit('sectionhover', { sectionId: hh.sectionId });
    hover = hh && hh.kind !== 'ground' ? { sectionId: hh.sectionId, row: hh.row, seat: hh.seat } : null;
    canvas.style.cursor = hh ? 'pointer' : '';
    draw();
  }

  // ---- 입력 ----
  let down = null;
  const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const onDown = (e) => {
    if (mode === 'preview') return;
    const [px, py] = local(e);
    down = { px, py, x: view.x, z: view.z, drag: false, id: e.pointerId };
  };
  const onMove = (e) => {
    const [px, py] = local(e);
    if (down && e.pointerId === down.id) {
      if (!down.drag && Math.hypot(px - down.px, py - down.py) >= 6) {
        down.drag = true;
        canvas.setPointerCapture(e.pointerId);
      }
      if (down.drag) {
        view = { ...view, x: down.x - (px - down.px) / view.s, z: down.z - (py - down.py) / view.s };
        draw();
      }
      return;
    }
    if (e.pointerType === 'mouse' && !anim) setPointerHover(hit(px, py));
  };
  const onUp = (e) => {
    const d = down;
    down = null;
    if (!d || d.drag || anim || e.pointerId !== d.id) return;
    const hh = hit(...local(e));
    if (!hh) return;
    if (hh.kind === 'seat') emit('seatclick', { sectionId: hh.sectionId, row: hh.row, seat: hh.seat });
    else if (hh.kind === 'section') emit('sectionclick', { sectionId: hh.sectionId });
    else emit('groundclick', { sectionId: hh.sectionId, point: hh.point });
  };
  const onLeave = () => { if (!down) setPointerHover(null); };
  const onWheel = (e) => {
    if (mode === 'preview' || !model) return;
    e.preventDefault();
    const [px, py] = local(e);
    const x = mx(px), z = mz(py);
    const base = fitFor().s;
    const s = Math.min(base * 8, Math.max(base * 0.6, view.s * Math.exp(-e.deltaY * 0.0015)));
    view = { s, x: x - (px - w / 2) / s, z: z - (py - h / 2) / s };
    draw();
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', () => (down = null));
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  const ro = new ResizeObserver(() => {
    dpr = Math.min(2, devicePixelRatio || 1);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    view = fitFor();
    // 움직이던 중이면 도착으로 본다 — settled:false 뒤에는 반드시 settled:true 를 낸다(3D 와 같은 약속)
    if (anim) emit('modechange', { mode, settled: true });
    anim = null;
    draw();
  });
  ro.observe(canvas);

  return {
    async setVenue(m) {
      emit('progress', 0);
      model = m;
      states = new Map();
      hover = null;
      lastHover = '';
      mode = 'preview';
      payload = {};
      view = fitFor();
      await null;
      emit('progress', 1);
      draw();
      emit('ready');
    },
    setMode(m, p = {}) {
      mode = m;
      payload = p;
      hover = null;
      lastHover = '';
      canvas.style.cursor = '';
      moveTo(fitFor());
    },
    setSeatStates(sectionId, arr) {
      states.set(sectionId, arr);
      draw();
    },
    setHover(hh) {
      hover = hh;
      draw();
    },
    setZoneFilter(z) {
      zoneFilter = z;
      draw();
    },
    setSignage() {}, // 2D 에는 전광판이 없다
    project([x, , z]) {
      const px = sx(x), py = sy(z);
      return { x: px, y: py, visible: px >= 0 && px <= w && py >= 0 && py <= h };
    },
    resetLook() {
      moveTo(fitFor());
    },
    on(type, cb) {
      (subs[type] ??= new Set()).add(cb);
      return () => subs[type].delete(cb);
    },
    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
    },
  };
}
