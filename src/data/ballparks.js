// KBO 야구장 데이터. 지금은 견본 한 곳(잠실)만 있다 — 나머지 구장과 확인된 가격은 조사 결과로 채운다.
// 형식 설명: ~/.claude/projects/miriview/docs/SPEC.md 4절
//
// field      외야 담장까지 거리(m) — 좌·좌중간·중앙·우중간·우. fenceStyle 'smooth' | 'angular'
// foul       내야 관중석 앞선 — 홈 옆 파울 지역 폭(wHome), 폴 옆 폭(wPole), 홈 뒤 모서리 둥글림 반지름(fillet)
// tiers      층. curve 'infield'(3루 끝 t=0 → 홈 뒤 → 1루 끝 t=1) | 'outfield'(좌측 폴 t=0 → 우측 폴 t=1)
//            span 좌석이 놓이는 구간, gaps 좌석 없는 구간, offset 기준 곡선에서 첫 열까지 거리, baseY 첫 열 높이,
//            rows 열 수(수용 인원에 맞춰 자동 조정됨), rake 경사(도), rowBands 가로 통로가 생기는 열 번호,
//            levels 밴드마다 구역 번호 첫 자리, sectionWidth 구역 폭(m)
// zoneRules  위에서부터 처음 맞는 규칙의 등급. from~to 는 구역 중심의 곡선 t
// games      예시 경기(실제 일정이 아니다). dayType 으로 주중·주말 가격을 고른다

export const BALLPARKS = [
  {
    id: 'jamsil',
    kind: 'ballpark',
    name: '잠실야구장',
    fullName: '서울종합운동장 야구장',
    city: '서울 송파구',
    clubs: ['LG 트윈스', '두산 베어스'],
    opened: 1982,
    capacity: 23750,
    note: '2026 시즌 기준',
    dome: false,
    homeDugout: '1B',
    field: {
      left: 100, leftCenter: 120, center: 125, rightCenter: 120, right: 100,
      fenceHeight: 2.6, fenceStyle: 'smooth', highWalls: [], turf: 'grass',
    },
    foul: { wHome: 17, wPole: 5, fillet: 15 },
    tiers: [
      {
        id: 'L', tierLabel: '1층', curve: 'infield', span: [0.03, 0.97], gaps: [],
        offset: 1.0, baseY: 1.4, rows: 26, rowDepth: 0.85, rake: 21,
        rowBands: [9], levels: [1, 2], sectionWidth: 11.5, defaultZone: 'red',
      },
      {
        id: 'U', tierLabel: '2층', curve: 'infield', span: [0.07, 0.93], gaps: [],
        offset: 19, baseY: 11.5, rows: 22, rowDepth: 0.85, rake: 31,
        rowBands: [], levels: [3], sectionWidth: 11.5, defaultZone: 'navy',
        canopy: { depth: 12 },
      },
      {
        id: 'OF', tierLabel: '외야', curve: 'outfield', span: [0.04, 0.96], gaps: [[0.455, 0.545]],
        offset: 1.6, baseY: 3.2, rows: 22, rowDepth: 0.85, rake: 24,
        rowBands: [], levels: [4], sectionWidth: 11.5, defaultZone: 'green',
      },
    ],
    zones: [
      { id: 'table', name: '테이블석', color: '#8b7cf6', price: { weekday: 47000, weekend: 53000 }, estimated: true },
      { id: 'blue', name: '블루석', color: '#2f6fed', price: { weekday: 20000, weekend: 22000 }, estimated: true },
      { id: 'orange', name: '오렌지석', color: '#f08a24', price: { weekday: 18000, weekend: 20000 }, estimated: true },
      { id: 'red', name: '레드석', color: '#d83a3a', price: { weekday: 16000, weekend: 18000 }, estimated: true },
      { id: 'navy', name: '네이비석', color: '#27408b', price: { weekday: 13000, weekend: 15000 }, estimated: true },
      { id: 'green', name: '그린석', color: '#2e9e5b', price: { weekday: 8000, weekend: 9000 }, estimated: true },
    ],
    zoneRules: [
      { zoneId: 'table', tier: 'L', band: 0, from: 0.34, to: 0.66 },
      { zoneId: 'blue', tier: 'L', from: 0.34, to: 0.66 },
      { zoneId: 'orange', tier: 'L', from: 0.16, to: 0.34 },
      { zoneId: 'orange', tier: 'L', from: 0.66, to: 0.84 },
    ],
    scoreboard: { at: 0.5, width: 30, height: 12 },
    lights: { count: 6 },
    games: [
      { id: 'g1', home: 'LG 트윈스', away: '두산 베어스', dateLabel: '4.3(토)', time: '17:00', dayType: 'weekend' },
      { id: 'g2', home: '두산 베어스', away: 'KIA 타이거즈', dateLabel: '4.7(수)', time: '18:30', dayType: 'weekday' },
      { id: 'g3', home: 'LG 트윈스', away: '삼성 라이온즈', dateLabel: '4.11(일)', time: '14:00', dayType: 'weekend' },
    ],
    maxTickets: 4,
    sources: [],
  },
];

export const ballparkById = Object.fromEntries(BALLPARKS.map((p) => [p.id, p]));
