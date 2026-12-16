// 페스티벌 모델 — data.areas 를 서서 보는 구역(kind 'area')으로 옮긴다. 순수 계산.
// 좌표: 메인 무대 앞면 가운데가 원점, 무대는 +Z 를 본다. 단위 m.
//
// zones      구역 종류(area.type)마다 하나 — {id: type, name, color, price: null}. 가격은 data.tickets
// sections   area 마다 하나 — id·label·area = area.id·area.name·area.name, zoneId = type, seatCount = capacity,
//            rows [] · firstSeatIndex -1 · tierLabel '' · center = 바닥 다각형 무게중심(y 0) · outline = 바닥 다각형
// seatCount  구역 수용 인원 합(좌석은 없다 — seatBuffer 길이 0, seatPosition·seatFacing 은 null)
// focus      메인 무대 바닥 가운데 높이 6m
// geo        {ground, stages, areas}
//            ground·stages 는 data 의 것을 그대로.
//            areas[id] = {stage, deck, eye}
//              stage  이 구역이 바라보는 무대 id — 구역 무게중심이 앞에 있는 무대 가운데 '거리 / 정면과 이루는 각의 cos' 가 가장 작은 것.
//                     메인 무대는 그 값에 0.6 을 곱해 앞세운다(메인 잔디 옆 피크닉이 옆 무대로 가지 않게). 세컨드 무대 바로 앞 구역은 세컨드 무대를 본다
//              deck   바닥에서 올린 단 높이(m). VIP 덱 1.0, 휠체어석 0.5, 나머지 0
//              eye    눈높이(바닥 기준, 단 포함). 서 있으면 1.65, 피크닉(돗자리)은 0.85, 의자는 1.15, 휠체어 1.2

const TYPES = {
  standing: ['스탠딩', '#3f8cff'],
  picnic: ['피크닉', '#3fae6a'],
  seated: ['좌석', '#8b7cf6'],
  vip: ['VIP', '#e0a530'],
  wheelchair: ['휠체어석', '#4fc3d9'],
  food: ['푸드', '#d9714f'],
  md: ['굿즈', '#c75fa8'],
  toilet: ['화장실', '#8a94a6'],
  gate: ['입구', '#a3a9b5'],
  camping: ['캠핑', '#6f9e3f'],
  etc: ['기타', '#7d8596'],
};

const DECK = { vip: 1.0, wheelchair: 0.5 };
const EYE = { picnic: 0.85, camping: 0.85, seated: 1.15, wheelchair: 1.2 };

// 구역이 바라보는 무대: 앞에 있는 무대 가운데 거리 / cos(정면과의 각)이 가장 작은 것(뒤에 있으면 크게 밀린다). 메인 무대는 0.6 배로 앞세운다
function facingStage(stages, [cx, cz]) {
  let best = null, bestScore = Infinity;
  for (const st of stages) {
    const r = (st.facingDeg * Math.PI) / 180;
    const dx = cx - st.pos[0], dz = cz - st.pos[1], d = Math.hypot(dx, dz) || 1e-6;
    const cos = (dx * Math.sin(r) + dz * Math.cos(r)) / d;
    const score = (cos > 0 ? d / Math.max(cos, 0.05) : 1e6 + d) * (st.role === 'main' ? 0.6 : 1);
    if (score < bestScore) { bestScore = score; best = st.id; }
  }
  return best;
}

// 다각형 무게중심(넓이 가중). 넓이가 0 이면 꼭짓점 평균
function centroid(pts) {
  let a = 0, cx = 0, cz = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % pts.length];
    const k = x0 * z1 - x1 * z0;
    a += k; cx += (x0 + x1) * k; cz += (z0 + z1) * k;
  }
  if (Math.abs(a) < 1e-9) return pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length], [0, 0]);
  return [cx / (3 * a), cz / (3 * a)];
}

export function buildFestival(data) {
  const sections = data.areas.map((a) => {
    const [cx, cz] = centroid(a.outline);
    return {
      id: a.id,
      label: a.name,
      kind: 'area',
      zoneId: a.type,
      area: a.name,
      tierLabel: '',
      rows: [],
      seatCount: a.capacity,
      firstSeatIndex: -1,
      center: [cx, 0, cz],
      outline: a.outline.map(([x, z]) => [x, z]),
      viewable: a.viewable,
      ticketed: a.ticketed,
    };
  });
  const zones = [...new Set(data.areas.map((a) => a.type))].map((type) => {
    const [name, color] = TYPES[type] ?? TYPES.etc;
    return { id: type, name, color, price: null };
  });

  const main = data.stages.find((s) => s.role === 'main') ?? data.stages[0];
  const rad = (main.facingDeg * Math.PI) / 180;
  // 무대가 보는 방향 [sin, cos] 의 반대쪽으로 깊이 절반 — pos 는 무대 앞면 가운데
  const focus = [main.pos[0] - (Math.sin(rad) * main.depth) / 2, 6, main.pos[1] - (Math.cos(rad) * main.depth) / 2];

  const xs = data.ground.outline.map((p) => p[0]), zs = data.ground.outline.map((p) => p[1]);
  const bounds = {
    min: [Math.min(...xs), 0, Math.min(...zs)],
    max: [Math.max(...xs), Math.max(...data.stages.map((s) => s.height)), Math.max(...zs)],
  };

  return {
    id: data.id,
    kind: 'festival',
    data,
    zones,
    sections,
    sectionById: Object.fromEntries(sections.map((s) => [s.id, s])),
    seatCount: sections.reduce((n, s) => n + s.seatCount, 0),
    focus,
    bounds,
    seatPosition: () => null,
    seatFacing: () => null,
    seatBuffer: new Float32Array(0),
    geo: {
      ground: data.ground,
      stages: data.stages,
      areas: Object.fromEntries(data.areas.map((a, i) => {
        const deck = DECK[a.type] ?? 0;
        const c = [sections[i].center[0], sections[i].center[2]];
        return [a.id, { stage: facingStage(data.stages, c), deck, eye: deck + (EYE[a.type] ?? 1.65) }];
      })),
    },
  };
}
