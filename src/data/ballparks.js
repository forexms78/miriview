// KBO 야구장 9곳. 조사 자료(구장 크기·수용 인원·층 수·돔·외야 형태·가격)를 옮기고, 자료에 없는 치수는
// 수용 인원과 구장의 알려진 모양에 맞춰 정한 값이다(층별 열 수·경사·통로·좌우중간 거리 일부·조명 수 등).
// 형식 설명: ~/.claude/projects/miriview/docs/SPEC.md 4절. 계산은 src/model/ballpark.js.
//
// 화면이 읽는 키(이름과 뜻을 바꾸지 않는다)
//   id kind name fullName city clubs opened capacity note dome homeDugout('1B'|'3B') zones games maxTickets
//   zones      등급 {id, name, color, price:{weekday, weekend}, estimated?} — estimated 는 가격이 공식 확인 값이 아니면 true
//   games      예시 경기(실제 일정이 아니다). 날짜와 요일은 2026 시즌 달력이다. dayType 으로 주중·주말 가격을 고른다
//
// 형상 키(모델 담당)
//   field      외야 담장까지 거리(m) — left·leftCenter·center·rightCenter·right(각 -45°·-22.5°·0°·22.5°·45°),
//              fenceHeight 기본 담장 높이, highWalls [{from, to, height}] 높은 벽(각도 범위, 도),
//              fenceStyle 'smooth'(매끄럽게) | 'angular'(다섯 점을 직선으로), turf 'grass' | 'artificial'
//   domeApex   돔 꼭대기 높이(m). dome:true 일 때만
//              corners [[각도, 거리]] — 'angular' 담장의 꺾이는 점을 다섯 점 대신 직접 준다(거리 표지는 left~right 값 그대로)
//              wrap(도) 외야 스탠드가 폴을 지나 내야 스탠드 끝까지 돌아 들어가는 각('smooth' 만)
//   foul       내야 관중석 앞선 — 홈 옆 파울 지역 폭(wHome), 폴 옆 폭(wPole), 홈 뒤 모서리 둥글림 반지름(fillet)
//              wrap(도) 폴 옆 끝에서 스탠드가 외야 쪽으로 돌아 들어가는 각 — 외야 스탠드와 이어져 한 바퀴 도는 구장(그만큼 곡선이 길어져 t 기준 자리가 가운데로 조금 모인다)
//              shape 'octagon' 이면 둥글리지 않고 팔각 구장의 내야 쪽 다섯 변으로(fillet 은 홈 뒤 변의 반 폭 × √2)
//   tiers      층. curve 'infield'(3루 끝 t=0 → 홈 뒤 → 1루 끝 t=1) | 'outfield'(좌측 폴 t=0 → 우측 폴 t=1)
//              span 좌석이 놓이는 구간, gaps 좌석 없는 구간, offset 기준 곡선에서 첫 열까지 거리, baseY 첫 열 높이,
//              rows 열 수(수용 인원에 맞춰 자동 조정됨), rowDepth 열 간격, rake 경사(도), rowBands 가로 통로가 생기는 열 번호,
//              levels 밴드마다 구역 번호. 숫자 n 이면 n01 부터(내야는 1루 끝부터, 외야는 좌측 폴부터) — 다른 꼴은 묶음 목록
//              [{id, desc?, first?, to?}]: id 의 # 자리에 번호(#이 둘이면 두 자리), desc t 가 큰 쪽(1루·우측 폴)부터, first 시작 번호(1),
//              to 이 묶음이 끝나는 곡선 t(없으면 끝까지). 끝 번호와 꼴은 구단 배치도, 근거: docs/seatmap-check.md
//              sectionWidth 구역 폭(m, 첫 열 기준), defaultZone,
//              canopy {depth, span?} 뒤쪽 지붕(깊이 m, 덮는 구간 — 없으면 층 전체. 끝을 좌석보다 8m 쯤 들인다: 높이 뜬 판이라 전체 보기에서 좌석 끝 너머로 밀려 빈 칸이 보인다)
//              같은 곡선의 층은 위에서 볼 때 겹치지 않게 offset 을 앞 층 뒷벽보다 뒤에 둔다
//   lawns      잔디석(좌석 없음) [{curve, span, offset, depth, baseY, rake}]
//   join       true 면 폴 옆에서 위층 끝과 외야 스탠드 끝을 한 테로 잇는다(model.geo.joins — 사진으로 확인한 구장만)
//   poleEnd    폴 옆 마감(잠실 밖). seats [3루, 1루] 쪽에 고를 수 없는 의자로 스탠드를 잇는다 — 1층 끝 토막의 줄 수 비율(1 이면 1층과 같은 줄 수, 0 이면 잇지 않는다) · level 외야 단을 당겨 오지 않고 1층 높이로 외야 끝까지(당기면 1층 끝 구역의 그라운드를 9% 가린다) · wall 1층 끝의 비스듬한 끝벽 색 · rail 그 위 손잡이 색 ·
//              door 폴 옆 담장의 어두운 출입구 · screen 1루 폴 옆 가림벽 색 · lawn 1루 빈터 바닥이 잔디인지 · hut 1루 폴 뒤 어두운 구조물(사진으로 확인한 것만, 안쪽 · 깊이처럼 짐작한 것은 어둡고 단순하게)
//   zoneRules  위에서부터 처음 맞는 규칙의 등급 {zoneId, tier?, band?, from, to}. from~to 는 구역 가운데의 곡선 t
//              참고(내야 곡선): 홈 뒤 0.43~0.57, 1·3루 베이스 옆 0.31·0.69, 파울라인 45m 0.235·0.765
//   scoreboard 전광판 {at(외야 곡선 t), width, height, y?(화면 밑 높이 — 없으면 스탠드 뒤에 맞춘다)}
//   lights     조명탑 {count, at?} — 0 이면 없음(돔). at 은 사진으로 확인한 자리 [[곡선, t], ...] — 없으면 내야 둘 + 외야에 고르게
//   seatWord   관중석에 좌석 색으로 쓰는 큰 글자(구장 영문 이름) — 3D 장면만 쓴다
//   seatColors 실제 의자 색(낮 알베도, 3D 장면만 쓴다) [{tier?, band?, from?, to?, color}] — 위에서부터 처음 맞는 규칙. from~to 는 구역 가운데의 곡선 t(zoneRules 와 같은 꼴, 없으면 층 전체).
//              확인한 색만 적는다. 확인 못 한 곳은 이웃 색을 쓰고 '미확인' 주석을 단다. 없는 구장은 장면 기본 파랑
//   lightStyle 조명 꼴 — 3D 장면만 쓴다. 없으면 격자 철탑, 'roof' 내야 쪽은 위층 지붕 위에 얹힌 조명, 'pole' 가는 기둥과 작은 램프 판(사진으로 확인한 구장만 적는다)

const W = 'weekday', E = 'weekend';

export const BALLPARKS = [
  {
    id: 'jamsil',
    kind: 'ballpark',
    seatWord: 'JAMSIL',
    lightStyle: 'roof',
    name: '잠실야구장',
    fullName: '서울종합운동장 야구장',
    city: '서울 송파구',
    clubs: ['LG 트윈스', '두산 베어스'],
    opened: 1982,
    capacity: 23750,
    note: '2026 시즌 · LG 홈경기 가격',
    dome: false,
    join: true,
    homeDugout: '1B',
    field: {
      left: 100, leftCenter: 120, center: 125, rightCenter: 120, right: 100,
      fenceHeight: 2.6, fenceStyle: 'smooth', highWalls: [], turf: 'grass', wrap: 11,
    },
    foul: { wHome: 17, wPole: 5, fillet: 15, wrap: 90 },
    tiers: [
      {
        id: 'L', tierLabel: '1층', curve: 'infield', span: [0.03, 0.97], gaps: [],
        offset: 1.0, baseY: 1.4, rows: 23, rowDepth: 0.85, rake: 21,
        rowBands: [9], levels: [1, 2], sectionWidth: 11.5, defaultZone: 'red',
      },
      {
        id: 'U', tierLabel: '2층', curve: 'infield', span: [0.06, 0.94], gaps: [],
        offset: 24, baseY: 11.5, rows: 19, rowDepth: 0.85, rake: 31,
        rowBands: [], levels: [3], sectionWidth: 9, defaultZone: 'navy',
        canopy: { depth: 11 },
      },
      {
        id: 'OF', tierLabel: '외야', curve: 'outfield', span: [0, 1], gaps: [[0.455, 0.545]],
        offset: 1.6, baseY: 2.2, rows: 19, rowDepth: 0.85, rake: 27.4, // 첫 줄 등받이가 담장(2.6m) 바로 위에 보인다(같은 사진) — 바닥 2.2m, 오차 0.5m. 기울기는 가운데 끝 줄이 9.3m 가 되게 맞췄다
        lift: [3.8, 0.284], // 폴 옆 끝 줄은 가운데보다 3.8m 높고 55m(t 0.284)에 걸쳐 내려온다. 2018-10-06 Commons 사진 둘에서 잰 끝 줄 13.9 → 10.2m, 오차 0.5~1m. 실물은 폴 쪽의 줄 수가 더 많지만 여기서는 좌석 번호를 지키려고 단만 높인다
        rowBands: [], levels: [[{ id: '4##', desc: true }]], sectionWidth: 8, defaultZone: 'green',
      },
    ],
    zones: [
      { id: 'premium', name: '프리미엄석', color: '#c9a24a', price: { weekday: 100000, weekend: 100000 } },
      { id: 'table', name: '테이블석', color: '#8b7cf6', price: { weekday: 56000, weekend: 62000 } },
      { id: 'blue', name: '블루석', color: '#2f6fed', price: { weekday: 24000, weekend: 26000 } },
      { id: 'orange', name: '오렌지석', color: '#f08a24', price: { weekday: 22000, weekend: 24000 } },
      { id: 'red', name: '레드석', color: '#d83a3a', price: { weekday: 19000, weekend: 21000 } },
      { id: 'navy', name: '네이비석', color: '#27408b', price: { weekday: 16000, weekend: 18000 } },
      { id: 'cheer', name: '그린 응원석', color: '#7ed957', price: { weekday: 11000, weekend: 12000 } },
      { id: 'green', name: '그린석', color: '#2e9e5b', price: { weekday: 10000, weekend: 11000 } },
    ],
    zoneRules: [
      // 실제 블록 수를 비례로 옮긴 것(아래 의자 색과 같은 경계). 익사이팅존은 1층 앞 그라운드 쪽 별도 띠라 우리 구역에 없다
      { zoneId: 'premium', tier: 'L', band: 0, from: 0.46, to: 0.54 },
      { zoneId: 'table', tier: 'L', band: 0, from: 0.42, to: 0.58 },
      { zoneId: 'blue', tier: 'L', band: 0, from: 0.28, to: 0.72 },
      { zoneId: 'table', tier: 'L', band: 1, from: 0.45, to: 0.55 },
      { zoneId: 'blue', tier: 'L', band: 1, from: 0.325, to: 0.675 },
      { zoneId: 'orange', tier: 'L', band: 1, from: 0.145, to: 0.855 },
      { zoneId: 'cheer', tier: 'OF', from: 0.67, to: 0.83 }, // 배치도의 주황 테두리 405~408
    ],
    // 의자 색: 등급 이름이 의자 색이다(2014 옐로우 의자 → 네이비 교체, 2019 레드석 일부를 오렌지 의자로 — 나무위키 잠실야구장 연혁). 블록 배치는 LG 좌석 배치도(2026)·티켓 안내(오렌지 205~208·219~222)
    // 실제 블록 수를 우리 구역 수에 비례로 옮겨 경계를 이웃 구역 가운데 t 사이에 둔다. 1xx(L band 0): 레드 6 · 블루 3 · 테이블 4 · 블루 3 · 레드 6 블록 → 우리 20구역 5·3·4·3·5
    // 2xx(L band 1): 레드 4 · 오렌지 4 · 블루 3 · 테이블 4 · 블루 3 · 오렌지 4 · 레드 4 → 우리 24구역 3·4·3·4·3·4·3. 3xx 네이비, 외야 그린
    // 테이블석·프리미엄석 의자 색은 미확인 — 이웃 블루·레드를 쓴다. 색조 값은 대표값(사진 대조 근사)
    seatColors: [
      { tier: 'L', band: 0, from: 0.28, to: 0.72, color: '#1f5fbf' },
      { tier: 'L', band: 0, color: '#c4262e' },
      { tier: 'L', band: 1, from: 0.145, to: 0.325, color: '#ea7424' },
      { tier: 'L', band: 1, from: 0.675, to: 0.855, color: '#ea7424' },
      { tier: 'L', band: 1, from: 0.325, to: 0.675, color: '#1f5fbf' },
      { tier: 'L', band: 1, color: '#c4262e' },
      { tier: 'U', color: '#1c2752' }, // 네이비 — 밤에 검게 죽지 않는 것은 장면의 명도 하한(SEAT_L_MIN)이 맡는다
      { tier: 'OF', color: '#19623e' }, // 그린: 잔디와 갈리게 청록 쪽으로 10° 돌리고 명도 ×0.8
    ],
    dugout: [4, 15], // 앞벽을 따라 6~17m(지붕이 있는 칸). 항공 사진과 2017 파노라마에서 잰 값, 오차 1m 안팎. 그 너머 17~23m 는 사진기자석, 23~47m 는 불펜(ballpark-paint.js 의 PEN)
    scoreboard: { at: 0.5, width: 28, height: 10, y: 12.2 }, // 화면만(틀 32 × 13m 는 장면이 그린다). 2018-10-06 · 2017-04-28 Commons 사진에서 담장 2.6m 를 자로 잰 값, 오차 1.5m 안팎
    lights: { count: 6, at: [['infield', 0.12], ['infield', 0.33], ['infield', 0.67], ['infield', 0.88], ['outfield', 0.28], ['outfield', 0.72]] }, // 지붕 위 넷(폴 쪽 끝 · 1·3루 옆), 외야는 전광판 양옆 둘
    games: [
      { id: 'g1', home: 'LG 트윈스', away: '두산 베어스', dateLabel: '4.4(토)', time: '17:00', dayType: E },
      { id: 'g2', home: '두산 베어스', away: 'KIA 타이거즈', dateLabel: '4.8(수)', time: '18:30', dayType: W },
      { id: 'g3', home: 'LG 트윈스', away: '삼성 라이온즈', dateLabel: '4.12(일)', time: '14:00', dayType: E },
    ],
    maxTickets: 8,
    sources: ['https://ko.wikipedia.org/wiki/잠실_야구장', 'https://mediahub.seoul.go.kr/archives/2011664', 'https://www.hani.co.kr/arti/sports/baseball/1252542.html', 'https://mediahub.seoul.go.kr/archives/2010848', 'https://web.archive.org/web/20261106222350/https://www.lgtwins.com/ticket/general'],
  },
  {
    id: 'gocheok',
    kind: 'ballpark',
    seatWord: 'GOCHEOK',
    name: '고척스카이돔',
    fullName: '고척스카이돔',
    city: '서울 구로구',
    clubs: ['키움 히어로즈'],
    opened: 2015,
    capacity: 16813,
    note: '2026 시즌 · 하절기 요금 제외',
    dome: true,
    domeApex: 67.6,
    homeDugout: '1B',
    field: {
      left: 99, leftCenter: 113, center: 122, rightCenter: 113, right: 99,
      fenceHeight: 4, fenceStyle: 'smooth', highWalls: [], turf: 'artificial',
    },
    poleEnd: { wall: '#4c5160', door: true },
    foul: { wHome: 15, wPole: 4, fillet: 14 },
    tiers: [
      {
        id: 'L', tierLabel: '1층', curve: 'infield', span: [0.04, 0.96], gaps: [],
        offset: 1.0, baseY: 1.2, rows: 18, rowDepth: 0.85, rake: 22,
        rowBands: [8], levels: [1, 2], sectionWidth: 11, defaultZone: 'burg',
      },
      {
        id: 'U', tierLabel: '3층', curve: 'infield', span: [0.08, 0.92], gaps: [],
        offset: 21.5, baseY: 11.5, rows: 9, rowDepth: 0.85, rake: 31,
        rowBands: [], levels: [3], sectionWidth: 9.5, defaultZone: 'f3',
      },
      {
        id: 'T', tierLabel: '4층', curve: 'infield', span: [0.12, 0.88], gaps: [],
        offset: 31.5, baseY: 18.5, rows: 10, rowDepth: 0.85, rake: 35,
        rowBands: [], levels: [4], sectionWidth: 9, defaultZone: 'f4',
      },
      {
        id: 'OF', tierLabel: '외야', curve: 'outfield', span: [0.06, 0.94], gaps: [[0.44, 0.56]],
        offset: 2, baseY: 4.8, rows: 10, rowDepth: 0.85, rake: 26,
        rowBands: [], levels: [[{ id: '1##', first: 21 }]], sectionWidth: 11, defaultZone: 'of',
      },
    ],
    zones: [
      { id: 'club', name: '클럽석', color: '#d4b25c', price: { weekday: 60000, weekend: 99000 } },
      { id: 'lexus', name: '1층 테이블석', color: '#7a3fb0', price: { weekday: 55000, weekend: 88000 } },
      { id: 'naver', name: '2층 테이블석', color: '#2f9e8a', price: { weekday: 45000, weekend: 72000 } },
      { id: 'dark', name: '다크버건디석', color: '#6e1f35', price: { weekday: 20000, weekend: 28000 } },
      { id: 'burg', name: '버건디석', color: '#c4455a', price: { weekday: 18000, weekend: 25000 } },
      { id: 'f3', name: '3층 지정석', color: '#5b6fb0', price: { weekday: 14000, weekend: 21000 } },
      { id: 'f4', name: '4층 지정석', color: '#8a9ab8', price: { weekday: 9000, weekend: 13000 } },
      { id: 'of', name: '외야 지정석', color: '#3d9a6a', price: { weekday: 9000, weekend: 13000 } },
    ],
    zoneRules: [
      { zoneId: 'club', tier: 'L', band: 0, from: 0.44, to: 0.56 },
      { zoneId: 'lexus', tier: 'L', band: 0, from: 0.33, to: 0.67 },
      { zoneId: 'naver', tier: 'L', band: 1, from: 0.38, to: 0.62 },
      { zoneId: 'dark', tier: 'L', from: 0.2, to: 0.8 },
    ],
    // 의자 색: 푸른 기 도는 옅은 청회색(2017 · 2018 · 2019 실내 사진 — Commons 'Gocheok Sky Dome (36530170325)' · 'Cheer Nexen Heroes in Gocheok Dome 2018' · 'Gocheok Sky Dome inside WBSC Premier 12 2019': 색상 185~220도, 채도 0.1~0.23).
    // 버건디·다크버건디석은 등급 이름일 뿐 의자는 어디나 한 색이다. 명도는 그라운드보다 밝은 판으로 뜨지 않게 사진보다 낮춘 값이고, 2020년 뒤 사진은 확인하지 못했다
    seatColors: [{ color: '#698799' }],
    scoreboard: { at: 0.5, width: 22.4, height: 7.7 },
    lights: { count: 0 },
    games: [
      { id: 'g1', home: '키움 히어로즈', away: 'SSG 랜더스', dateLabel: '4.11(토)', time: '17:00', dayType: E },
      { id: 'g2', home: '키움 히어로즈', away: '한화 이글스', dateLabel: '4.15(수)', time: '18:30', dayType: W },
    ],
    maxTickets: 4,
    sources: ['https://ko.wikipedia.org/wiki/고척_스카이돔', 'https://en.wikipedia.org/wiki/Gocheok_Sky_Dome', 'https://localsegye.co.kr/news/view/1065587734633988', 'https://view.asiae.co.kr/article/2015091517100669146', 'https://web.archive.org/web/20260424134530/https://heroesbaseball.co.kr/ticket/normal/viewCharge.do'],
  },
  {
    id: 'munhak',
    kind: 'ballpark',
    seatWord: 'INCHEON',
    name: '인천SSG랜더스필드',
    fullName: '인천SSG랜더스필드',
    city: '인천 미추홀구',
    clubs: ['SSG 랜더스'],
    opened: 2002,
    capacity: 23000,
    note: '2026 시즌 · 구단 가격표',
    dome: false,
    homeDugout: '1B',
    field: {
      left: 95, leftCenter: 115, center: 120, rightCenter: 115, right: 95,
      fenceHeight: 2.8, fenceStyle: 'smooth', highWalls: [], turf: 'grass',
    },
    poleEnd: { seats: [0.68, 0.68] },
    foul: { wHome: 17, wPole: 5, fillet: 16 },
    tiers: [
      {
        id: 'L', tierLabel: '1층', curve: 'infield', span: [0.03, 0.97], gaps: [],
        offset: 1.0, baseY: 1.4, rows: 25, rowDepth: 0.85, rake: 21,
        rowBands: [10], levels: [[{ id: '#B', desc: true }], [{ id: '2##B', desc: true }]], sectionWidth: 11.5, defaultZone: 'field',
      },
      {
        id: 'U', tierLabel: '2층', curve: 'infield', span: [0.1, 0.9], gaps: [],
        offset: 28, baseY: 13.5, rows: 21, rowDepth: 0.85, rake: 32,
        rowBands: [], levels: [[{ id: '4##B', desc: true }]], sectionWidth: 9, defaultZone: 'sky',
        canopy: { depth: 10, span: [0.13, 0.87] },
      },
      {
        id: 'OF', tierLabel: '외야', curve: 'outfield', span: [0.04, 0.96], gaps: [[0.28, 0.455], [0.455, 0.545]],
        offset: 1.6, baseY: 3.4, rows: 10, rowDepth: 0.85, rake: 22,
        rowBands: [], levels: [[{ id: '1##B', desc: true, first: 4 }]], sectionWidth: 10, defaultZone: 'of',
      },
    ],
    lawns: [{ curve: 'outfield', span: [0.28, 0.455], offset: 1.6, depth: 14, baseY: 3.2, rake: 14 }],
    zones: [
      { id: 'live', name: '라이브존', color: '#e45fa0', price: { weekday: 60000, weekend: 75000 } },
      { id: 'pecock', name: '프리미엄 테이블석', color: '#8b5fd6', price: { weekday: 53000, weekend: 64000 } },
      { id: 'nobrand', name: '테이블석', color: '#2f6fed', price: { weekday: 47000, weekend: 55000 } },
      { id: 'cheer', name: '홈 응원석', color: '#d93a3a', price: { weekday: 19000, weekend: 22000 } },
      { id: 'away', name: '원정 응원석', color: '#e8872a', price: { weekday: 19000, weekend: 22000 } },
      { id: 'field', name: '내야 필드석', color: '#27408b', price: { weekday: 16000, weekend: 19000 } },
      { id: 'sky', name: '4층 SKY뷰석', color: '#6cd0b0', price: { weekday: 13000, weekend: 15000 } },
      { id: 'of', name: '외야 필드석', color: '#e6d36a', price: { weekday: 15000, weekend: 18000 } },
    ],
    zoneRules: [
      { zoneId: 'live', tier: 'L', band: 0, from: 0.42, to: 0.58 },
      { zoneId: 'pecock', tier: 'L', band: 0, from: 0.35, to: 0.65 },
      { zoneId: 'nobrand', tier: 'L', band: 1, from: 0.33, to: 0.67 },
      { zoneId: 'cheer', tier: 'L', band: 0, from: 0.72, to: 0.97 },
      { zoneId: 'away', tier: 'L', band: 0, from: 0.03, to: 0.28 },
    ],
    // 의자 색(나무위키 인천SSG랜더스필드 여담): 일반석(내야 4층·외야) 회색, 응원지정석 1루 1~6·3루 27~32블록 옅은 녹색, 탁자지정석·라이브존 짙은 녹색.
    // 내야 필드석(1·2층 나머지)은 미확인 — 이웃 옅은 녹색. 4층 하단 SKY탁자석(짙은 녹색)은 우리 층 나눔에 없어 뺌
    seatColors: [
      { tier: 'L', band: 0, from: 0.35, to: 0.65, color: '#1f5a3a' },
      { tier: 'L', band: 1, from: 0.33, to: 0.67, color: '#1f5a3a' },
      { tier: 'L', color: '#6b8a4e' }, // 옅은 녹(실물 #6fae7a 쯤)을 잔디와 갈리게 연두 쪽으로 돌리고 어둡게 — 잔디보다 어둡고 덜 선명해야 그라운드 경계가 선다
      { color: '#8d9196' },
    ],
    scoreboard: { at: 0.5, width: 63, height: 18 },
    lights: { count: 6 },
    games: [
      { id: 'g1', home: 'SSG 랜더스', away: '롯데 자이언츠', dateLabel: '4.18(토)', time: '17:00', dayType: E },
      { id: 'g2', home: 'SSG 랜더스', away: 'LG 트윈스', dateLabel: '4.21(화)', time: '18:30', dayType: W },
      { id: 'g3', home: 'SSG 랜더스', away: 'NC 다이노스', dateLabel: '4.26(일)', time: '14:00', dayType: E },
    ],
    maxTickets: 6,
    sources: ['https://en.wikipedia.org/wiki/Incheon_SSG_Landers_Field', 'http://webzine.prosports.or.kr/page/vol06/view?idx=88', 'https://www.xportsnews.com/article/1649278', 'https://web.archive.org/web/20260415034202/https://www.ssglanders.com/img/game/price_2026.png'],
  },
  {
    id: 'suwon',
    kind: 'ballpark',
    seatWord: 'SUWON',
    lightStyle: 'pole',
    name: '수원KT위즈파크',
    fullName: '수원KT위즈파크',
    city: '수원 장안구',
    clubs: ['KT 위즈'],
    opened: 1989,
    capacity: 20000,
    note: '2026 시즌 기준',
    dome: false,
    homeDugout: '1B',
    field: {
      left: 98, leftCenter: 115, center: 120, rightCenter: 115, right: 98,
      fenceHeight: 4, fenceStyle: 'smooth', highWalls: [], turf: 'grass',
    },
    poleEnd: { seats: [0.85, 0], wall: '#4c4f55', hut: true },
    foul: { wHome: 16, wPole: 4.5, fillet: 15 },
    tiers: [
      {
        id: 'L', tierLabel: '1층', curve: 'infield', span: [0.03, 0.97], gaps: [],
        offset: 1.0, baseY: 1.3, rows: 20, rowDepth: 0.85, rake: 22,
        rowBands: [9], levels: [1, 2], sectionWidth: 11.5, defaultZone: 'infield',
      },
      {
        id: 'U', tierLabel: '2층', curve: 'infield', span: [0.07, 0.93], gaps: [],
        offset: 23.5, baseY: 13.5, rows: 18, rowDepth: 0.85, rake: 33,
        rowBands: [], levels: [4], sectionWidth: 9.5, defaultZone: 'sky',
        canopy: { depth: 7, span: [0.1, 0.9] },
      },
      // 실제 번호는 우익에만 있다(501 가운데 쪽 → 505 폴 쪽). 좌익은 번호 없는 잔디 자유석이라 대구와 같은 꼴 LF-1(폴 쪽)부터로 둔다
      {
        id: 'OF', tierLabel: '외야', curve: 'outfield', span: [0.05, 0.95], gaps: [[0.43, 0.57]],
        offset: 2, baseY: 5, rows: 9, rowDepth: 0.85, rake: 22,
        rowBands: [], levels: [[{ id: 'LF-#', to: 0.5 }, { id: '5##' }]], sectionWidth: 11, defaultZone: 'of',
      },
    ],
    zones: [
      { id: 'center', name: '중앙지정석', color: '#8f7cc9', price: { weekday: 28000, weekend: 32000 }, estimated: true },
      { id: 'table', name: '테이블석', color: '#c9a24a', price: { weekday: 35000, weekend: 40000 }, estimated: true },
      { id: 'cheer', name: '응원지정석', color: '#ed1c24', price: { weekday: 16000, weekend: 18000 }, estimated: true },
      { id: 'infield', name: '내야지정석', color: '#b8484d', price: { weekday: 14000, weekend: 16000 }, estimated: true },
      { id: 'sky', name: '스카이존', color: '#5468a8', price: { weekday: 10000, weekend: 12000 }, estimated: true },
      { id: 'of', name: '외야석', color: '#3d8f6a', price: { weekday: 8000, weekend: 9000 }, estimated: true },
    ],
    zoneRules: [
      { zoneId: 'center', tier: 'L', band: 0, from: 0.42, to: 0.58 },
      { zoneId: 'table', tier: 'L', from: 0.36, to: 0.64 },
      { zoneId: 'cheer', tier: 'L', from: 0.2, to: 0.36 },
      { zoneId: 'cheer', tier: 'L', from: 0.64, to: 0.8 },
    ],
    // 의자 색: 빨강으로 도배(나무위키 수원KT위즈파크 여담·항공 사진). 응원지정석은 2026 시즌 검정으로 교체(같은 문서 2026)
    seatColors: [
      { tier: 'L', from: 0.2, to: 0.36, color: '#1d1f24' },
      { color: '#c8202c' },
    ],
    scoreboard: { at: 0.68, width: 27.8, height: 8.9 },
    lights: { count: 6 },
    games: [
      { id: 'g1', home: 'KT 위즈', away: '삼성 라이온즈', dateLabel: '4.25(토)', time: '17:00', dayType: E },
      { id: 'g2', home: 'KT 위즈', away: '롯데 자이언츠', dateLabel: '4.29(수)', time: '18:30', dayType: W },
    ],
    maxTickets: 4,
    sources: ['https://ko.wikipedia.org/wiki/수원_케이티_위즈_파크', 'https://en.wikipedia.org/wiki/Suwon_KT_Wiz_Park', 'https://www.yna.co.kr/view/PYH20250318188900013', 'https://www.joongang.co.kr/article/25025005'],
  },
  {
    id: 'daejeon',
    kind: 'ballpark',
    seatWord: 'DAEJEON',
    name: '대전 한화생명 볼파크',
    fullName: '대전 한화생명 볼파크',
    city: '대전 중구',
    clubs: ['한화 이글스'],
    opened: 2025,
    capacity: 17000,
    note: '2026 시즌 · 주중·주말 요금',
    dome: false,
    homeDugout: '1B',
    field: {
      left: 99, leftCenter: 115, center: 122, rightCenter: 112, right: 95,
      fenceHeight: 3, fenceStyle: 'angular', highWalls: [{ from: 15, to: 45, height: 8 }], turf: 'grass',
    },
    poleEnd: { wall: '#6a6b6c', rail: '#b9521c' },
    foul: { wHome: 15, wPole: 4, fillet: 14 },
    tiers: [
      {
        id: 'L', tierLabel: '1층', curve: 'infield', span: [0.03, 0.97], gaps: [],
        offset: 1.0, baseY: 1.2, rows: 20, rowDepth: 0.9, rake: 22,
        rowBands: [9], levels: [1, 2], sectionWidth: 11, defaultZone: 'infield',
      },
      {
        id: 'U', tierLabel: '2층', curve: 'infield', span: [0.08, 0.92], gaps: [],
        offset: 22, baseY: 12.5, rows: 16, rowDepth: 0.9, rake: 32,
        rowBands: [], levels: [4], sectionWidth: 9.5, defaultZone: 'upper',
        canopy: { depth: 11, span: [0.11, 0.89] },
      },
      {
        id: 'OF', tierLabel: '좌측 외야', curve: 'outfield', span: [0.04, 0.28], gaps: [],
        offset: 1.6, baseY: 3.6, rows: 18, rowDepth: 0.9, rake: 24,
        rowBands: [], levels: [5], sectionWidth: 9, defaultZone: 'of',
      },
      {
        id: 'OR', tierLabel: '우측 외야', curve: 'outfield', span: [0.58, 0.93], gaps: [],
        offset: 2, baseY: 9.5, rows: 12, rowDepth: 0.9, rake: 26,
        rowBands: [], levels: [[{ id: '5##', first: 6 }]], sectionWidth: 11, defaultZone: 'of',
      },
    ],
    lawns: [{ curve: 'outfield', span: [0.29, 0.44], offset: 1.6, depth: 15, baseY: 3.2, rake: 15 }],
    zones: [
      { id: 'back', name: '포수후면석', color: '#c9a24a', price: { weekday: 52500, weekend: 71000 }, estimated: true },
      { id: 'ctable', name: '중앙탁자석', color: '#ff6600', price: { weekday: 52000, weekend: 56000 }, estimated: true },
      { id: 'table', name: '1층 탁자석', color: '#3f7fd0', price: { weekday: 38500, weekend: 46500 }, estimated: true },
      { id: 'table4', name: '4층 탁자석', color: '#b5651d', price: { weekday: 27000, weekend: 35500 }, estimated: true },
      { id: 'cheer', name: '응원단석', color: '#5f7f9c', price: { weekday: 20000, weekend: 25000 }, estimated: true },
      { id: 'infield', name: '내야지정석A', color: '#a0286b', price: { weekday: 18000, weekend: 21500 }, estimated: true },
      { id: 'upper', name: '내야지정석B', color: '#7fc241', price: { weekday: 15500, weekend: 19000 }, estimated: true },
      { id: 'of', name: '외야지정석', color: '#d93a3a', price: { weekday: 12000, weekend: 14500 }, estimated: true },
    ],
    zoneRules: [
      { zoneId: 'back', tier: 'L', band: 0, from: 0.44, to: 0.56 },
      { zoneId: 'ctable', tier: 'L', band: 0, from: 0.33, to: 0.67 },
      { zoneId: 'cheer', tier: 'L', band: 0, from: 0.72, to: 0.87 },
      { zoneId: 'cheer', tier: 'L', band: 0, from: 0.18, to: 0.28 },
      { zoneId: 'table', tier: 'L', band: 0, from: 0.25, to: 0.75 },
      { zoneId: 'table4', tier: 'U', from: 0.35, to: 0.65 },
    ],
    // 의자 색: 구단 새 색 '스톰 네이비'를 관중석 기본색으로 — 창원(남색)보다 청색에 가깝다(OSEN 2025-01, 항공 사진). 층별·특화석 차이는 미확인
    seatColors: [{ color: '#22407e' }],
    scoreboard: { at: 0.33, width: 32, height: 12 },
    lights: { count: 6 },
    games: [
      { id: 'g1', home: '한화 이글스', away: 'KIA 타이거즈', dateLabel: '5.2(토)', time: '17:00', dayType: E },
      { id: 'g2', home: '한화 이글스', away: '키움 히어로즈', dateLabel: '5.6(수)', time: '18:30', dayType: W },
      { id: 'g3', home: '한화 이글스', away: 'KT 위즈', dateLabel: '5.10(일)', time: '14:00', dayType: E },
    ],
    maxTickets: 4,
    sources: ['https://www.seoul.co.kr/news/sport/baseball/2025/03/06/20250306026004', 'https://www.hanwhaeagles.co.kr', 'https://www.yna.co.kr/view/PYH20250220141000063', 'https://www.yna.co.kr/view/PYH20250317109000013', 'https://web.archive.org/web/20260330070124/https://www.hanwhaeagles.co.kr/images/pages/ticket/ticketinfo_20260305.jpg'],
  },
  {
    id: 'daegu',
    kind: 'ballpark',
    seatWord: 'DAEGU',
    name: '대구삼성라이온즈파크',
    fullName: '대구삼성라이온즈파크',
    city: '대구 수성구',
    clubs: ['삼성 라이온즈'],
    opened: 2016,
    capacity: 24000,
    note: '2026 시즌 · 주중·주말 요금',
    dome: false,
    homeDugout: '3B',
    field: {
      left: 99.5, leftCenter: 107.5, center: 122.5, rightCenter: 107.5, right: 99.5,
      fenceHeight: 3.6, fenceStyle: 'angular', highWalls: [], turf: 'grass',
      corners: [[-45, 99.5], [-22.5, 107.5], [-7, 122], [7, 122], [22.5, 107.5], [45, 99.5]],
    },
    poleEnd: { wall: '#74767a', screen: '#1c3f7a' },
    foul: { shape: 'octagon', wHome: 16, wPole: 4.5, fillet: 15 },
    tiers: [
      {
        id: 'L', tierLabel: '1층', curve: 'infield', span: [0.03, 0.97], gaps: [],
        offset: 1.0, baseY: 1.4, rows: 26, rowDepth: 0.85, rake: 22,
        rowBands: [10], levels: [
          [{ id: '3-#', desc: true, to: 0.35 }, { id: 'T3-#', desc: true, to: 0.44 }, { id: 'V#', desc: true, to: 0.56 }, { id: 'T1-#', to: 0.65 }, { id: '1-#' }],
          [{ id: '3-#', desc: true, first: 8, to: 0.5 }, { id: '1-#', first: 8 }], // 실제는 한 덩어리라 뒤 밴드에 번호가 없다 — 앞 밴드에 이어 센다(배치도의 1H·3H 는 휠체어석이라 쓰지 않는다)
        ], sectionWidth: 11.5, defaultZone: 'in1',
      },
      {
        id: 'U', tierLabel: 'SKY', curve: 'infield', span: [0.05, 0.95], gaps: [],
        offset: 25, baseY: 15, rows: 21, rowDepth: 0.85, rake: 34,
        rowBands: [], levels: [[{ id: 'U#', desc: true }]], sectionWidth: 9, defaultZone: 'sky',
        canopy: { depth: 10, span: [0.08, 0.62] },
      },
      {
        id: 'OF', tierLabel: '외야', curve: 'outfield', span: [0.04, 0.96], gaps: [[0.44, 0.56], [0.7, 0.86]],
        offset: 1.6, baseY: 4.2, rows: 11, rowDepth: 0.85, rake: 22,
        rowBands: [], levels: [[{ id: 'LF-#', to: 0.5 }, { id: 'RF-#', desc: true }]], sectionWidth: 10, defaultZone: 'of',
      },
    ],
    lawns: [{ curve: 'outfield', span: [0.7, 0.86], offset: 1.6, depth: 10, baseY: 3.8, rake: 12 }],
    zones: [
      { id: 'vip', name: 'VIP석', color: '#c9a95c', price: { weekday: 50000, weekend: 60000 } },
      { id: 'table', name: '테이블석', color: '#8e7cc3', price: { weekday: 40000, weekend: 50000 } },
      { id: 'blue', name: '블루존', color: '#074ca1', price: { weekday: 19000, weekend: 22000 } },
      { id: 'in3', name: '3루 내야지정석', color: '#3f7fd0', price: { weekday: 15000, weekend: 17000 } },
      { id: 'in1', name: '1루 내야지정석', color: '#6f9bd6', price: { weekday: 10000, weekend: 13000 } },
      { id: 'sky', name: 'SKY 하단 지정석', color: '#5a6a8c', price: { weekday: 10000, weekend: 11000 } },
      { id: 'of', name: '외야지정석', color: '#3f8f6a', price: { weekday: 9000, weekend: 10000 } },
    ],
    zoneRules: [
      { zoneId: 'vip', tier: 'L', band: 0, from: 0.44, to: 0.56 },
      { zoneId: 'table', tier: 'L', band: 0, from: 0.33, to: 0.67 },
      { zoneId: 'blue', tier: 'L', from: 0.36, to: 0.64 },
      { zoneId: 'in3', tier: 'L', from: 0, to: 0.5 },
    ],
    // 의자 색: 파랑(Commons 2017 'Daegu Samsung Lions Park First Base View'). 그라운드 앞 낮은 줄의 청록 의자 구역은 자리 미확인 — 파랑을 쓴다
    seatColors: [{ color: '#2a64b0' }],
    scoreboard: { at: 0.72, width: 36, height: 20 },
    lights: { count: 6 },
    games: [
      { id: 'g1', home: '삼성 라이온즈', away: 'LG 트윈스', dateLabel: '4.17(금)', time: '18:30', dayType: W },
      { id: 'g2', home: '삼성 라이온즈', away: '두산 베어스', dateLabel: '4.19(일)', time: '14:00', dayType: E },
    ],
    maxTickets: 4,
    sources: ['https://www.samsunglions.com/score/score_4_7.asp', 'https://ko.wikipedia.org/wiki/대구_삼성_라이온즈_파크', 'https://www.mk.co.kr/news/society/7267091', 'https://www.nocutnews.co.kr/news/4483112'],
  },
  {
    id: 'gwangju',
    kind: 'ballpark',
    seatWord: 'GWANGJU',
    lightStyle: 'roof',
    name: '광주-기아 챔피언스 필드',
    fullName: '광주-기아 챔피언스 필드',
    city: '광주 북구',
    clubs: ['KIA 타이거즈'],
    opened: 2014,
    capacity: 20500,
    note: '2026 시즌 · 구단 요금표',
    dome: false,
    homeDugout: '3B',
    field: {
      left: 99, leftCenter: 117, center: 121.9, rightCenter: 117, right: 99,
      fenceHeight: 3.4, fenceStyle: 'smooth', highWalls: [], turf: 'grass',
    },
    poleEnd: { wall: '#86888a', lawn: true },
    foul: { wHome: 16, wPole: 4.5, fillet: 15 },
    tiers: [
      {
        id: 'L', tierLabel: '1층', curve: 'infield', span: [0.03, 0.97], gaps: [],
        offset: 1.0, baseY: 1.3, rows: 22, rowDepth: 0.85, rake: 21,
        rowBands: [9], levels: [1, 2], sectionWidth: 11.5, defaultZone: 'k5',
      },
      {
        id: 'U', tierLabel: '2층', curve: 'infield', span: [0.08, 0.92], gaps: [],
        offset: 26, baseY: 14, rows: 18, rowDepth: 0.85, rake: 32,
        rowBands: [], levels: [5], sectionWidth: 9.5, defaultZone: 'ev',
        canopy: { depth: 12, span: [0.11, 0.89] },
      },
      {
        id: 'OF', tierLabel: '외야', curve: 'outfield', span: [0.1, 0.9], gaps: [[0.42, 0.58]],
        offset: 1.6, baseY: 3.8, rows: 6, rowDepth: 0.9, rake: 14,
        rowBands: [], levels: [4], sectionWidth: 11, defaultZone: 'of',
      },
    ],
    zones: [
      { id: 'champ', name: '챔피언석', color: '#1fa8a0', price: { weekday: 50000, weekend: 60000 } },
      { id: 'table', name: '테이블석', color: '#4aa8e0', price: { weekday: 45000, weekend: 55000 } },
      { id: 'cheer', name: '응원특별석', color: '#e0508a', price: { weekday: 15000, weekend: 19000 } },
      { id: 'k9', name: '내야지정석A', color: '#3fae6a', price: { weekday: 16000, weekend: 20000 } },
      { id: 'k8', name: '내야지정석B', color: '#e0c040', price: { weekday: 14000, weekend: 18000 } },
      { id: 'k5', name: '내야지정석C', color: '#e5906f', price: { weekday: 12000, weekend: 16000 } },
      { id: 'ev', name: '2층 지정석', color: '#9a8ad6', price: { weekday: 10000, weekend: 13000 } },
      { id: 'of', name: '외야석', color: '#9ccf5a', price: { weekday: 10000, weekend: 13000 } },
    ],
    zoneRules: [
      { zoneId: 'champ', tier: 'L', band: 0, from: 0.44, to: 0.56 },
      { zoneId: 'cheer', tier: 'L', band: 0, from: 0.19, to: 0.31 },
      { zoneId: 'table', tier: 'L', from: 0.35, to: 0.65 },
      { zoneId: 'k9', tier: 'L', from: 0.25, to: 0.75 },
      { zoneId: 'k8', tier: 'L', from: 0.15, to: 0.85 },
    ],
    // 의자 색: 모든 관중석 빨강(나무위키 광주-기아 챔피언스 필드). 2025 전면 교체도 색·모양 그대로(아시아경제 2025-09-02)
    seatColors: [{ color: '#b8283a' }],
    scoreboard: { at: 0.5, width: 35, height: 15 },
    lights: { count: 6 },
    games: [
      { id: 'g1', home: 'KIA 타이거즈', away: '롯데 자이언츠', dateLabel: '4.10(금)', time: '18:30', dayType: W },
      { id: 'g2', home: 'KIA 타이거즈', away: 'SSG 랜더스', dateLabel: '4.4(토)', time: '17:00', dayType: E },
      { id: 'g3', home: 'KIA 타이거즈', away: '한화 이글스', dateLabel: '5.5(화)', time: '14:00', dayType: W },
    ],
    maxTickets: 4,
    sources: ['https://ko.wikipedia.org/wiki/광주-기아_챔피언스_필드', 'https://www.yna.co.kr/view/PYH20240318215400054', 'https://www.yna.co.kr/view/PYH20241020025800054', 'https://web.archive.org/web/20260302092235/https://tigers.co.kr/files/resource/2026/02/24/260224_ticket.png'],
  },
  {
    id: 'changwon',
    kind: 'ballpark',
    seatWord: 'CHANGWON',
    lightStyle: 'pole',
    name: '창원NC파크',
    fullName: '창원NC파크',
    city: '창원 마산회원구',
    clubs: ['NC 다이노스'],
    opened: 2019,
    capacity: 18128,
    note: '2026 시즌 기준',
    dome: false,
    homeDugout: '1B',
    field: {
      left: 101, leftCenter: 123, center: 122, rightCenter: 123, right: 101,
      fenceHeight: 3.3, fenceStyle: 'angular', highWalls: [], turf: 'grass',
    },
    poleEnd: { wall: '#5b5e64' },
    foul: { wHome: 14, wPole: 4, fillet: 13 },
    tiers: [
      {
        id: 'L', tierLabel: '1층', curve: 'infield', span: [0.03, 0.97], gaps: [],
        offset: 1.0, baseY: 1.1, rows: 20, rowDepth: 0.9, rake: 20,
        rowBands: [9], levels: [1, 2], sectionWidth: 11.5, defaultZone: 'infield',
      },
      {
        id: 'U', tierLabel: '3층', curve: 'infield', span: [0.1, 0.9], gaps: [],
        offset: 26, baseY: 15, rows: 14, rowDepth: 0.9, rake: 33,
        rowBands: [], levels: [3], sectionWidth: 10, defaultZone: 'upper',
        canopy: { depth: 8, span: [0.13, 0.87] },
      },
      {
        id: 'OF', tierLabel: '외야', curve: 'outfield', span: [0.04, 0.96], gaps: [[0.44, 0.56]],
        offset: 1.6, baseY: 3.6, rows: 10, rowDepth: 0.9, rake: 22,
        rowBands: [], levels: [[{ id: '1##', first: 25 }]], sectionWidth: 11, defaultZone: 'of',
      },
    ],
    zones: [
      { id: 'premium', name: '프리미엄석', color: '#c7a079', price: { weekday: 50000, weekend: 60000 }, estimated: true },
      { id: 'table', name: '테이블석', color: '#3f7fd0', price: { weekday: 32000, weekend: 38000 }, estimated: true },
      { id: 'infield', name: '내야석', color: '#27408b', price: { weekday: 14000, weekend: 17000 }, estimated: true },
      { id: 'picnic', name: '피크닉 테이블석', color: '#8a5a3a', price: { weekday: 12000, weekend: 14000 }, estimated: true },
      { id: 'upper', name: '3·4층 내야석', color: '#5a6c96', price: { weekday: 10000, weekend: 12000 }, estimated: true },
      { id: 'of', name: '외야석', color: '#7cc4ea', price: { weekday: 8000, weekend: 9000 }, estimated: true },
    ],
    zoneRules: [
      { zoneId: 'premium', tier: 'L', band: 0, from: 0.44, to: 0.56 },
      { zoneId: 'table', tier: 'L', from: 0.33, to: 0.67 },
      { zoneId: 'picnic', tier: 'L', band: 0, from: 0, to: 0.2 },
      { zoneId: 'picnic', tier: 'L', band: 0, from: 0.8, to: 1 },
    ],
    // 의자 색: 짙은 남색(항공 사진 판독, OSEN 2025-01 '창원은 남색, 대전은 청색에 가깝다'). 층별·특화석 차이는 미확인
    seatColors: [{ color: '#1f2a44' }],
    scoreboard: { at: 0.5, width: 30, height: 12 },
    lights: { count: 8 },
    games: [
      { id: 'g1', home: 'NC 다이노스', away: 'KT 위즈', dateLabel: '4.24(금)', time: '18:30', dayType: W },
      { id: 'g2', home: 'NC 다이노스', away: '삼성 라이온즈', dateLabel: '5.2(토)', time: '17:00', dayType: E },
    ],
    maxTickets: 4,
    sources: ['https://www.ncdinos.com/dinos/stadium.do', 'https://www.yna.co.kr/view/PYH20250318187200013', 'https://www.idomin.com/news/articleView.html?idxno=906977'],
  },
  {
    id: 'sajik',
    kind: 'ballpark',
    seatWord: 'SAJIK',
    name: '부산사직야구장',
    fullName: '부산사직야구장',
    city: '부산 동래구',
    clubs: ['롯데 자이언츠'],
    opened: 1985,
    capacity: 23200,
    note: '2026 시즌 · 구단 요금표(주중·주말)',
    dome: false,
    homeDugout: '1B',
    field: {
      left: 95, leftCenter: 113, center: 118, rightCenter: 113, right: 95,
      fenceHeight: 4.8, fenceStyle: 'smooth', highWalls: [], turf: 'grass',
    },
    poleEnd: { seats: [1, 1], level: true },
    foul: { wHome: 18, wPole: 6, fillet: 16, wrap: 90 },
    tiers: [
      {
        id: 'L', tierLabel: '내야필드', curve: 'infield', span: [0.03, 0.97], gaps: [],
        offset: 1.0, baseY: 1.5, rows: 24, rowDepth: 0.85, rake: 22,
        rowBands: [10], levels: [
          [{ id: '31#', desc: true, to: 0.42 }, { id: '02#', desc: true, to: 0.58 }, { id: '11#' }],
          [{ id: '32#', desc: true, to: 0.42 }, { id: '03#', desc: true, to: 0.58 }, { id: '12#' }],
        ], sectionWidth: 11.5, defaultZone: 'field',
      },
      {
        id: 'U', tierLabel: '내야상단', curve: 'infield', span: [0.07, 0.93], gaps: [],
        offset: 25, baseY: 13.5, rows: 18, rowDepth: 0.85, rake: 33,
        rowBands: [], levels: [
          [{ id: '33#', desc: true, first: 2, to: 0.33 }, { id: '34#', desc: true, to: 0.44 }, { id: '05#', desc: true, to: 0.56 }, { id: '14#', to: 0.67 }, { id: '13#', first: 2 }],
        ], sectionWidth: 9.5, defaultZone: 'upper',
        canopy: { depth: 9, span: [0.42, 0.58] },
      },
      {
        id: 'OF', tierLabel: '외야', curve: 'outfield', span: [0.05, 0.95], gaps: [[0.45, 0.55]],
        offset: 1.6, baseY: 5.5, rows: 22, rowDepth: 0.85, rake: 26,
        rowBands: [], levels: [[{ id: '72#', to: 0.5 }, { id: '92#', desc: true }]], sectionWidth: 9.5, defaultZone: 'of',
      },
    ],
    zones: [
      { id: 'centerTable', name: '중앙탁자석', color: '#c8a45a', price: { weekday: 40000, weekend: 55000 } },
      { id: 'premium3', name: '프리미엄석', color: '#9a7cc6', price: { weekday: 35000, weekend: 50000 } },
      { id: 'table', name: '내야탁자석', color: '#c8102e', price: { weekday: 25000, weekend: 35000 } },
      { id: 'field', name: '내야필드석', color: '#d0565d', price: { weekday: 15000, weekend: 20000 } },
      { id: 'upper', name: '내야상단석', color: '#3a5a8c', price: { weekday: 13000, weekend: 17000 } },
      { id: 'centerUpper', name: '중앙상단석', color: '#2a3f6b', price: { weekday: 10000, weekend: 12000 } },
      { id: 'of', name: '외야석', color: '#3f8f6a', price: { weekday: 8000, weekend: 10000 } },
    ],
    zoneRules: [
      { zoneId: 'centerTable', tier: 'L', band: 0, from: 0.42, to: 0.58 },
      { zoneId: 'premium3', tier: 'L', band: 0, from: 0.3, to: 0.42 },
      { zoneId: 'table', tier: 'L', band: 0, from: 0.58, to: 0.7 },
      { zoneId: 'centerUpper', tier: 'U', from: 0.4, to: 0.6 },
    ],
    // 의자 색(나무위키 사직야구장): 외야 2018·내야 2019 녹색으로 교체, 중앙 상단석만 주황 그대로. 아래층 가운데(중앙탁자석 등)는 미확인 — 녹색
    seatColors: [
      { tier: 'U', from: 0.4, to: 0.6, color: '#e07a2c' },
      { color: '#2e6e4e' },
    ],
    scoreboard: { at: 0.5, width: 30, height: 12 },
    lights: { count: 6 },
    games: [
      { id: 'g1', home: '롯데 자이언츠', away: 'NC 다이노스', dateLabel: '4.4(토)', time: '17:00', dayType: E },
      { id: 'g2', home: '롯데 자이언츠', away: 'LG 트윈스', dateLabel: '4.7(화)', time: '18:30', dayType: W },
      { id: 'g3', home: '롯데 자이언츠', away: '두산 베어스', dateLabel: '4.5(일)', time: '14:00', dayType: E },
    ],
    maxTickets: 4,
    sources: ['https://www.giantsclub.com/html/?pcode=207', 'https://www.giantsclub.com/html/?pcode=339', 'https://www.yna.co.kr/view/PYH20250318188800013', 'https://www.yna.co.kr/view/PYH20250318188400013'],
  },
];

export const ballparkById = Object.fromEntries(BALLPARKS.map((p) => [p.id, p]));
