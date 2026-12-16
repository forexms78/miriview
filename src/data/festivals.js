// 야외 음악 페스티벌 데이터 — 실제 페스티벌 네 곳(2026년 회차).
// 형식 설명: ~/.claude/projects/miriview/docs/SPEC.md
//
// 좌표: 메인 무대 앞면 가운데가 원점, 무대는 +Z(관객 쪽)를 본다. 단위 m, [x, z].
// facingDeg  무대가 보는 방향. 0 = +Z, 양수면 +X 쪽으로 돈다
// ground     outline 행사장 테두리, surface 'grass' | 'paved', surround 둘레 배경 'city' | 'park' | 'river' | 'themepark'
// areas      구역. type standing | picnic | seated | vip | wheelchair | food | md | toilet | gate | camping | etc
//            viewable 눌러서 그 자리 시야를 볼 수 있는가, ticketed 이 구역 표를 따로 파는가
// lights     무대 조명 색 둘 [주색, 강조색] — 3D 장면이 이 두 색과 천막의 따뜻한 전구만 쓴다. act 'dj' 면 무대 위가 디제이 부스(없으면 밴드)
// tickets    표 종류. dayCount 가 days 수보다 작으면 날짜를 고른다 — 선택지는 dayCount 만큼 이어진 날 묶음 전부(1일권이면 하루씩, 2일권이면 금·토 / 토·일)

export const FESTIVALS = [
  // 아래 네 곳은 2026년 회차의 공식 안내도와 예매 안내를 보고 옮겼다.
  // 안내도가 축척 없는 그림 지도라 거리·면적은 어림이고, 구역 수용 인원은 면적에서 어림한 값이다.
  // 후원사 이름이 붙은 무대·구역은 이름을 빼고 적었다. 실내 공연장은 뺐다.
  {
    id: 'pentaport',
    kind: 'festival',
    lights: ['#3f9dff', '#ff3d6e'],
    name: '인천펜타포트 락 페스티벌',
    venueName: '송도달빛축제공원',
    city: '인천 연수구',
    note: '2026년 기준',
    days: [
      { id: 'd1', dateLabel: '7.31(금)' },
      { id: 'd2', dateLabel: '8.1(토)' },
      { id: 'd3', dateLabel: '8.2(일)' },
    ],
    tickets: [
      { id: '1day', name: '1일권', price: 120000, dayCount: 1 },
      { id: '3day', name: '3일권', price: 240000, dayCount: 3 },
    ],
    maxTickets: 4,
    priceEstimated: false,
    ground: {
      outline: [[-208, -34], [-120, -54], [-24, -58], [52, -38], [80, 38], [88, 126], [72, 206], [16, 278], [-64, 310], [-152, 306], [-224, 278], [-296, 230], [-336, 174], [-312, 102], [-264, 26]],
      surface: 'grass',
      surround: 'city',
    },
    stages: [
      { id: 'main', name: '메인 스테이지', role: 'main', pos: [0, 0], facingDeg: 0, width: 52, depth: 18, height: 20 },
      { id: 'second', name: '세컨드 스테이지', role: 'sub', pos: [-156, 10], facingDeg: 10, width: 44, depth: 16, height: 17 },
      { id: 'third', name: '서드 스테이지', role: 'sub', pos: [-232, 130], facingDeg: 20, width: 20, depth: 10, height: 9 },
    ],
    areas: [
      { id: 'A', name: '메인 스테이지 앞', type: 'standing', outline: [[-48, 6], [48, 6], [58, 70], [-58, 70]], capacity: 17000, viewable: true, ticketed: false },
      { id: 'B', name: '세컨드 스테이지 앞', type: 'standing', outline: [[-194, 18], [-114, 18], [-104, 64], [-196, 64]], capacity: 9000, viewable: true, ticketed: false },
      { id: 'C', name: '서드 스테이지 앞', type: 'standing', outline: [[-249, 142], [-211, 129], [-193, 161], [-242, 178]], capacity: 3000, viewable: true, ticketed: false },
      { id: 'P1', name: '피크닉존 (메인 뒤)', type: 'picnic', outline: [[-60, 78], [52, 78], [58, 104], [-66, 104]], capacity: 1500, viewable: true, ticketed: false },
      { id: 'P2', name: '피크닉존 (가운데)', type: 'picnic', outline: [[-190, 84], [-118, 84], [-112, 112], [-196, 112]], capacity: 1100, viewable: true, ticketed: false },
      { id: 'P3', name: '피크닉존 (무대 사이)', type: 'picnic', outline: [[-104, 16], [-80, 16], [-78, 46], [-106, 46]], capacity: 350, viewable: true, ticketed: false },
      { id: 'P4', name: '피크닉존 (입구 쪽)', type: 'picnic', outline: [[-190, 226], [-132, 226], [-130, 254], [-192, 254]], capacity: 700, viewable: true, ticketed: false },
      { id: 'W1', name: '휠체어석 (메인)', type: 'wheelchair', outline: [[-74, 24], [-62, 24], [-62, 38], [-74, 38]], capacity: 40, viewable: true, ticketed: false },
      { id: 'W2', name: '휠체어석 (세컨드)', type: 'wheelchair', outline: [[-100, 52], [-88, 52], [-88, 64], [-100, 64]], capacity: 30, viewable: true, ticketed: false },
      { id: 'L', name: '라운지', type: 'etc', outline: [[-44, 110], [16, 110], [16, 148], [-44, 148]], capacity: 0, viewable: false, ticketed: false },
      { id: 'F', name: '먹거리 구역', type: 'food', outline: [[-172, 128], [-96, 128], [-88, 204], [-150, 206], [-178, 170]], capacity: 0, viewable: false, ticketed: false },
      { id: 'M', name: '공식 굿즈', type: 'md', outline: [[-108, 244], [-58, 244], [-56, 288], [-108, 288]], capacity: 0, viewable: false, ticketed: false },
      { id: 'R', name: '리프레시존', type: 'etc', outline: [[-318, 164], [-262, 172], [-250, 222], [-290, 222], [-316, 196]], capacity: 0, viewable: false, ticketed: false },
      { id: 'G1', name: '1번 입구', type: 'gate', outline: [[-36, 252], [-12, 252], [-12, 272], [-36, 272]], capacity: 0, viewable: false, ticketed: false },
      { id: 'G2', name: '2번 입구', type: 'gate', outline: [[-212, -22], [-190, -22], [-190, 2], [-212, 2]], capacity: 0, viewable: false, ticketed: false },
    ],
    sources: ['https://pentaport.co.kr/Notice/?bmode=view&idx=171394199'],
  },
  {
    id: 'seouljazz',
    kind: 'festival',
    lights: ['#ffab4d', '#3fd0c4'],
    name: '서울재즈페스티벌',
    venueName: '올림픽공원 88잔디마당',
    city: '서울 송파구',
    note: '2026년 기준',
    days: [
      { id: 'd1', dateLabel: '5.22(금)' },
      { id: 'd2', dateLabel: '5.23(토)' },
      { id: 'd3', dateLabel: '5.24(일)' },
    ],
    tickets: [
      { id: '1day', name: '1일권', price: 189000, dayCount: 1 },
      { id: '3day', name: '3일권', price: 470000, dayCount: 3 },
    ],
    maxTickets: 4,
    priceEstimated: false,
    // 88잔디마당 약 3.3만㎡. 스프링 가든(호수 수변 무대)은 잔디마당 오른쪽 위 — 무대에서 볼 때 오른쪽 옆, 잔디마당 밖
    ground: {
      outline: [[-70, -26], [70, -26], [96, 20], [104, 40], [130, 26], [170, 38], [180, 78], [150, 106], [112, 106], [104, 90], [90, 150], [50, 182], [-50, 182], [-90, 150], [-104, 90], [-96, 20]],
      surface: 'grass',
      surround: 'park',
    },
    stages: [
      { id: 'main', name: '메이 포레스트', role: 'main', pos: [0, 0], facingDeg: 0, width: 46, depth: 16, height: 16 },
      { id: 'garden', name: '스프링 가든', role: 'sub', pos: [150, 60], facingDeg: -60, width: 22, depth: 10, height: 9 },
    ],
    areas: [
      { id: 'S', name: '스탠딩존', type: 'standing', outline: [[-34, 6], [34, 6], [40, 64], [-40, 64]], capacity: 8000, viewable: true, ticketed: false },
      { id: 'PL', name: '피크닉존 (왼쪽)', type: 'picnic', outline: [[-84, 28], [-46, 10], [-46, 92], [-98, 92]], capacity: 1500, viewable: true, ticketed: false },
      { id: 'PR', name: '피크닉존 (오른쪽)', type: 'picnic', outline: [[46, 10], [84, 28], [98, 92], [46, 92]], capacity: 1500, viewable: true, ticketed: false },
      { id: 'PB', name: '피크닉존 (뒤)', type: 'picnic', outline: [[-86, 100], [86, 100], [80, 146], [44, 170], [-44, 170], [-80, 146]], capacity: 6000, viewable: true, ticketed: false },
      { id: 'SG', name: '스프링 가든 객석', type: 'seated', outline: [[141, 52], [153, 72], [133, 91], [115, 60]], capacity: 600, viewable: true, ticketed: false },
      { id: 'F', name: '먹거리 부스', type: 'food', outline: [[-99, 102], [-92, 102], [-83, 146], [-88, 150]], capacity: 0, viewable: false, ticketed: false },
      { id: 'M', name: '공식 굿즈', type: 'md', outline: [[-40, 172], [-22, 172], [-22, 179], [-40, 179]], capacity: 0, viewable: false, ticketed: false },
      { id: 'G', name: '입구', type: 'gate', outline: [[-12, 172], [12, 172], [12, 180], [-12, 180]], capacity: 0, viewable: false, ticketed: false },
    ],
    sources: ['https://ticket.melon.com/performance/index.htm?prodId=212811'],
  },
  {
    id: 'jarasum',
    kind: 'festival',
    lights: ['#7f6bff', '#ffc27a'],
    name: '자라섬재즈페스티벌',
    venueName: '자라섬',
    city: '경기 가평군',
    note: '2026년 기준',
    days: [
      { id: 'd1', dateLabel: '10.9(금)' },
      { id: 'd2', dateLabel: '10.10(토)' },
      { id: 'd3', dateLabel: '10.11(일)' },
    ],
    tickets: [
      { id: '1day', name: '1일권', price: 88000, dayCount: 1 },
      { id: '2day', name: '2일권', price: 154000, dayCount: 2 },
      { id: '3day', name: '3일권', price: 198000, dayCount: 3 },
    ],
    maxTickets: 6,
    priceEstimated: false,
    ground: {
      outline: [[0, -38], [46, -26], [80, 8], [92, 54], [122, 84], [166, 112], [158, 136], [110, 116], [80, 100], [46, 134], [0, 146], [-46, 134], [-80, 100], [-92, 54], [-80, 8], [-46, -26]],
      surface: 'grass',
      surround: 'river',
    },
    stages: [
      { id: 'main', name: '재즈 아일랜드', role: 'main', pos: [0, 0], facingDeg: 0, width: 30, depth: 12, height: 12 },
      { id: 'lounge', name: '재즈 AI 라운지', role: 'sub', pos: [-30, 86], facingDeg: 124, width: 18, depth: 9, height: 8 },
    ],
    areas: [
      { id: 'J1', name: '재즈 아일랜드 앞 잔디', type: 'picnic', outline: [[-30, 8], [30, 8], [52, 40], [50, 62], [12, 62], [-30, 40]], capacity: 2500, viewable: true, ticketed: false },
      { id: 'J2', name: '재즈 AI 라운지 앞 잔디', type: 'picnic', outline: [[-32, 75], [-11, 54], [7, 80], [-20, 92]], capacity: 500, viewable: true, ticketed: false },
      { id: 'C', name: '의자·반려견 동반석', type: 'seated', outline: [[-68, 24], [-50, 24], [-48, 50], [-66, 50]], capacity: 300, viewable: true, ticketed: false },
      { id: 'F', name: '먹거리 부스', type: 'food', outline: [[-28, 118], [30, 122], [26, 136], [-24, 132]], capacity: 0, viewable: false, ticketed: false },
      { id: 'M', name: '공식 굿즈', type: 'md', outline: [[44, 90], [56, 90], [56, 102], [44, 102]], capacity: 0, viewable: false, ticketed: false },
      { id: 'G', name: '검표 게이트', type: 'gate', outline: [[146, 108], [162, 116], [156, 130], [140, 122]], capacity: 0, viewable: false, ticketed: false },
    ],
    sources: ['https://www.jarasumjazz.com/2026Ticket'],
  },
  {
    id: 'wdjf',
    kind: 'festival',
    lights: ['#19c8ff', '#ff36c2'],
    act: 'dj',
    name: '월드디제이페스티벌',
    venueName: '서울랜드',
    city: '경기 과천시',
    note: '2026년 기준 · 19세 이상 · 현장 판매가',
    days: [
      { id: 'd1', dateLabel: '6.13(토)' },
      { id: 'd2', dateLabel: '6.14(일)' },
    ],
    tickets: [
      { id: '1day', name: '1일권', price: 169000, dayCount: 1 },
      { id: '2day', name: '2일권', price: 299000, dayCount: 2 },
    ],
    maxTickets: 4,
    priceEstimated: false,
    ground: {
      outline: [[-60, -24], [60, -24], [60, 130], [28, 140], [30, 172], [90, 200], [112, 270], [96, 350], [50, 420], [-30, 444], [-110, 430], [-160, 380], [-172, 310], [-150, 240], [-90, 190], [-30, 172], [-28, 140], [-60, 130]],
      surface: 'paved',
      surround: 'themepark',
    },
    stages: [
      { id: 'main', name: '월드 스테이지', role: 'main', pos: [0, 0], facingDeg: 0, width: 72, depth: 14, height: 24 },
      { id: 'welcome', name: '웰컴 스테이지', role: 'sub', pos: [-43, 316], facingDeg: 10, width: 24, depth: 10, height: 10 },
      { id: 'platform', name: '플랫폼 스테이지', role: 'sub', pos: [-98, 310], facingDeg: 69, width: 28, depth: 12, height: 11 },
      { id: 'dream', name: '드림 스테이지', role: 'sub', pos: [-128, 380], facingDeg: 158, width: 50, depth: 12, height: 16 },
    ],
    areas: [
      { id: 'GA', name: '월드 스테이지 스탠딩', type: 'standing', outline: [[-50, 8], [32, 8], [32, 120], [-50, 120]], capacity: 16000, viewable: true, ticketed: false },
      { id: 'VF1', name: 'VVIP 프런트 1', type: 'vip', outline: [[36, 10], [43, 10], [43, 62], [36, 62]], capacity: 80, viewable: true, ticketed: false },
      { id: 'VF2', name: 'VVIP 프런트 2', type: 'vip', outline: [[36, 68], [43, 68], [43, 120], [36, 120]], capacity: 80, viewable: true, ticketed: false },
      { id: 'VS1', name: 'VVIP 세컨드 1', type: 'vip', outline: [[44, 10], [51, 10], [51, 42], [44, 42]], capacity: 50, viewable: true, ticketed: false },
      { id: 'VS2', name: 'VVIP 세컨드 2', type: 'vip', outline: [[44, 48], [51, 48], [51, 80], [44, 80]], capacity: 50, viewable: true, ticketed: false },
      { id: 'VS3', name: 'VVIP 세컨드 3', type: 'vip', outline: [[44, 86], [51, 86], [51, 120], [44, 120]], capacity: 50, viewable: true, ticketed: false },
      { id: 'VS4a', name: 'VVIP 세컨드 4 (앞)', type: 'vip', outline: [[52, 10], [59, 10], [59, 42], [52, 42]], capacity: 50, viewable: true, ticketed: false },
      { id: 'VS4b', name: 'VVIP 세컨드 4 (뒤)', type: 'vip', outline: [[52, 86], [59, 86], [59, 120], [52, 120]], capacity: 50, viewable: true, ticketed: false },
      { id: 'WS', name: '웰컴 스테이지 앞', type: 'standing', outline: [[-58, 325], [-26, 319], [-14, 352], [-58, 359]], capacity: 2000, viewable: true, ticketed: false },
      { id: 'PS', name: '플랫폼 스테이지 앞', type: 'standing', outline: [[-87, 299], [-64, 304], [-76, 338], [-97, 325]], capacity: 2000, viewable: true, ticketed: false },
      { id: 'DS', name: '드림 스테이지 앞', type: 'standing', outline: [[-148, 365], [-104, 383], [-84, 351], [-139, 328]], capacity: 5000, viewable: true, ticketed: false },
      { id: 'F', name: '푸드존', type: 'food', outline: [[62, 208], [88, 212], [98, 256], [68, 256]], capacity: 0, viewable: false, ticketed: false },
      { id: 'M', name: '공식 굿즈', type: 'md', outline: [[-58, 122], [-40, 122], [-40, 129], [-58, 129]], capacity: 0, viewable: false, ticketed: false },
      { id: 'G', name: '정문', type: 'gate', outline: [[-40, 418], [-10, 424], [-12, 434], [-42, 430]], capacity: 0, viewable: false, ticketed: false },
    ],
    sources: ['https://www.wdjfest.com'],
  },
];

export const festivalById = Object.fromEntries(FESTIVALS.map((f) => [f.id, f]));
