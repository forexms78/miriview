// 야외 음악 페스티벌 데이터 — 실제 페스티벌 여섯 곳(2026년 회차).
// 형식 설명: ~/.claude/projects/miriview/docs/SPEC.md
//
// 좌표: 메인 무대 앞면 가운데가 원점, 무대는 +Z(관객 쪽)를 본다. 단위 m, [x, z].
// facingDeg  무대가 보는 방향. 0 = +Z, 양수면 +X 쪽으로 돈다
// ground     outline 행사장 테두리, surface 'grass' | 'paved', surround 둘레 배경 'city' | 'park' | 'river' | 'themepark' | 'resort'(호텔 탑·유리 돔·호수)
// areas      구역. type standing | picnic | seated | vip | wheelchair | food | md | toilet | gate | camping | etc
//            viewable 눌러서 그 자리 시야를 볼 수 있는가, ticketed 이 구역 표를 따로 파는가
// lights     무대 조명 색 둘 [주색, 강조색] — 3D 장면이 이 두 색과 천막의 따뜻한 전구만 쓴다. act 'dj' 면 무대 위가 디제이 부스(없으면 밴드)
// stages[].form  EDM 무대 생김새 'wings'(가운데 사각 화면 + 꺾인 날개) | 'ring'(원형 화면) | 'spires'(높낮이 다른 탑 무리). 없으면 'wings'
// stages[].fx    무대 장치를 띄어 적은 문자열(laser fire co2 strobe firework tower water). 없으면 주 무대는 water 뺀 전부, 다른 무대는 laser
// tickets    표 종류. dayCount 가 days 수보다 작으면 날짜를 고른다 — 선택지는 dayCount 만큼 이어진 날 묶음 전부(1일권이면 하루씩, 2일권이면 금·토 / 토·일).
//            dayIds 가 있으면 그 날만(요일마다 값이 다른 1일권)
// genre      화면에 보일 갈래 한 낱말(록 · 재즈 · EDM)

// 서울랜드: 월드 스테이지 구역(무대 쪽이 넓고 입구 쪽으로 좁아진다)과 그 아래 공원. 월디페와 S2O 가 같이 쓴다
const SEOULLAND = [[-60, -24], [60, -24], [62, 50], [50, 120], [28, 140], [30, 172], [90, 200], [112, 270], [96, 350], [50, 420], [-30, 444], [-110, 430], [-160, 380], [-172, 310], [-150, 240], [-90, 190], [-30, 172], [-28, 140], [-48, 126], [-58, 60]];

export const FESTIVALS = [
  // 펜타포트·서울재즈·자라섬은 2026년 회차의 공식 안내도와 예매 안내를 보고 옮겼다.
  // 안내도가 축척 없는 그림 지도라 거리·면적은 어림이고, 구역 수용 인원은 면적에서 어림한 값이다.
  // 후원사 이름이 붙은 무대·구역은 이름을 빼고 적었다. 실내 공연장은 뺐다.
  // 세 EDM 행사(월디페·S2O·EDC)도 2026년 공식 안내도·예매처 값을 보고 옮겼다. 축척이 없어 거리·면적·무대 크기·수용 인원은 어림이다.
  // 좌표는 안내도를 위에서 본 그대로(+X 안내도 오른쪽, +Z 아래 — 주 무대가 안내도 아래쪽을 본다). 목록은 날짜순
  {
    id: 'seouljazz',
    kind: 'festival',
    lights: ['#ffab4d', '#3fd0c4'],
    name: '서울재즈페스티벌',
    genre: '재즈',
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
    id: 'wdjf',
    kind: 'festival',
    lights: ['#19c8ff', '#ff36c2'],
    act: 'dj',
    name: '월드디제이페스티벌',
    genre: 'EDM',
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
    ground: { outline: SEOULLAND, surface: 'paved', surround: 'themepark' },
    // 월드 스테이지 구역(2026 공식 안내도 확대 그림): 무대 쪽이 넓은 둥근 사각, 공연자 오른쪽(-X) 끝에 MVIP 덱, 왼쪽(+X) 긴 변에 VVIP 덱,
    // 가운데 FOH, -X 가장자리에 음료 부스·굿즈·충전·식수·안내·응급 줄, 무대 반대편에 바 부스와 화장실·흡연. 구역 밖 세 무대는 공원 안(안내도 전체 그림)
    stages: [
      { id: 'main', name: '월드 스테이지', role: 'main', pos: [0, 0], facingDeg: 0, width: 66, depth: 14, height: 20, form: 'wings' },
      { id: 'welcome', name: '웰컴 스테이지', role: 'sub', pos: [-51, 315], facingDeg: -53, width: 16, depth: 10, height: 9 },
      { id: 'platform', name: '플랫폼 스테이지', role: 'sub', pos: [-70, 293], facingDeg: -125, width: 20, depth: 10, height: 9 },
      { id: 'dream', name: '드림 스테이지', role: 'sub', pos: [-100, 385], facingDeg: 78, width: 44, depth: 12, height: 15 },
    ],
    areas: [
      { id: 'GA', name: '월드 스테이지 앞 스탠딩', type: 'standing', outline: [[-42, 8], [42, 8], [42, 47], [-42, 47]], capacity: 7000, viewable: true, ticketed: false },
      { id: 'GB', name: 'FOH 뒤 스탠딩', type: 'standing', outline: [[-42, 49], [-7, 49], [-7, 60], [7, 60], [7, 49], [42, 49], [42, 92], [-42, 92]], capacity: 8000, viewable: true, ticketed: false },
      { id: 'MVIP', name: 'MVIP 덱', type: 'vip', outline: [[-58, 6], [-46, 6], [-46, 38], [-58, 38]], capacity: 300, viewable: true, ticketed: false },
      { id: 'VVIP', name: 'VVIP 덱', type: 'vip', outline: [[44, 20], [56, 20], [56, 76], [44, 76]], capacity: 400, viewable: true, ticketed: false },
      { id: 'FOH', name: '조명·음향 조종대', type: 'etc', outline: [[-6, 50], [6, 50], [6, 59], [-6, 59]], capacity: 0, viewable: false, ticketed: false },
      { id: 'F', name: '음료 부스', type: 'food', outline: [[-58, 42], [-46, 42], [-46, 56], [-58, 56]], capacity: 0, viewable: false, ticketed: false },
      { id: 'M', name: '굿즈·충전·식수', type: 'md', outline: [[-56, 60], [-46, 60], [-46, 70], [-56, 70]], capacity: 0, viewable: false, ticketed: false },
      { id: 'I', name: '안내·응급', type: 'etc', outline: [[-52, 74], [-44, 74], [-44, 90], [-52, 90]], capacity: 0, viewable: false, ticketed: false },
      { id: 'B', name: '바 부스', type: 'food', outline: [[24, 96], [46, 96], [46, 112], [24, 112]], capacity: 0, viewable: false, ticketed: false },
      { id: 'T', name: '화장실·흡연', type: 'toilet', outline: [[-40, 108], [-14, 108], [-14, 124], [-40, 124]], capacity: 0, viewable: false, ticketed: false },
      { id: 'WS', name: '웰컴 스테이지 앞', type: 'standing', outline: [[-65, 311], [-51, 330], [-65, 341], [-80, 322]], capacity: 1500, viewable: true, ticketed: false },
      { id: 'PS', name: '플랫폼 스테이지 계단석', type: 'standing', outline: [[-70, 279], [-83, 298], [-95, 290], [-81, 271]], capacity: 1500, viewable: true, ticketed: false },
      { id: 'DS', name: '드림 스테이지 앞', type: 'standing', outline: [[-95, 409], [-86, 366], [-50, 373], [-60, 416]], capacity: 4000, viewable: true, ticketed: false },
      { id: 'PF', name: '푸드존', type: 'food', outline: [[62, 208], [88, 212], [98, 256], [68, 256]], capacity: 0, viewable: false, ticketed: false },
      { id: 'G', name: '정문', type: 'gate', outline: [[-40, 418], [-10, 424], [-12, 434], [-42, 430]], capacity: 0, viewable: false, ticketed: false },
    ],
    sources: ['https://wdjfest.com/?bmode=view&idx=171746158&t=board', 'https://wdjfest.com/?bmode=view&idx=171746679&t=board'],
  },
  {
    id: 's2o',
    kind: 'festival',
    lights: ['#19c8ff', '#b45cff'],
    act: 'dj',
    name: 'S2O 코리아',
    genre: 'EDM',
    venueName: '서울랜드',
    city: '경기 과천시',
    note: '2026년 기준 · 19세 이상 · 공식 1차가',
    days: [
      { id: 'd1', dateLabel: '7.11(토)' },
      { id: 'd2', dateLabel: '7.12(일)' },
    ],
    tickets: [
      { id: 'sat', name: '토요일 1일권', price: 149000, dayCount: 1, dayIds: ['d1'] },
      { id: 'sun', name: '일요일 1일권', price: 139000, dayCount: 1, dayIds: ['d2'] },
      { id: '2day', name: '2일권', price: 239000, dayCount: 2 },
    ],
    maxTickets: 4,
    priceEstimated: false,
    ground: { outline: SEOULLAND, surface: 'paved', surround: 'themepark' },
    // 월디페 월드 스테이지와 같은 구역(2026 공식 안내도): 좌우 대칭 덱 둘, 가운데 FOH, -X 가장자리에 충전·워터바·짐보관·응급·안내 줄,
    // +X 아래 바·마사지 부스, 무대 반대편에 드라이존·물총 충전. 웰컴 스테이지는 구역 밖 공원 안
    stages: [
      { id: 'main', name: 'S2O 스테이지', role: 'main', pos: [0, 0], facingDeg: 0, width: 68, depth: 14, height: 17, form: 'ring', fx: 'laser fire co2 strobe firework tower water' },
      { id: 'welcome', name: '웰컴 스테이지', role: 'sub', pos: [-51, 315], facingDeg: -53, width: 16, depth: 10, height: 9 },
    ],
    areas: [
      { id: 'GA', name: 'S2O 스테이지 앞 스탠딩', type: 'standing', outline: [[-34, 10], [34, 10], [34, 47], [-34, 47]], capacity: 5000, viewable: true, ticketed: false },
      { id: 'GB', name: 'FOH 뒤 스탠딩', type: 'standing', outline: [[-34, 49], [-7, 49], [-7, 60], [7, 60], [7, 49], [34, 49], [34, 112], [-34, 112]], capacity: 7000, viewable: true, ticketed: false },
      { id: 'DL', name: '왼쪽 덱', type: 'vip', outline: [[-50, 12], [-38, 12], [-38, 58], [-50, 58]], capacity: 200, viewable: true, ticketed: false },
      { id: 'DR', name: '오른쪽 덱', type: 'vip', outline: [[38, 12], [50, 12], [50, 58], [38, 58]], capacity: 200, viewable: true, ticketed: false },
      { id: 'FOH', name: '조명·음향 조종대', type: 'etc', outline: [[-6, 50], [6, 50], [6, 59], [-6, 59]], capacity: 0, viewable: false, ticketed: false },
      { id: 'S', name: '충전·워터바·짐보관·응급', type: 'etc', outline: [[-50, 62], [-40, 62], [-40, 100], [-50, 100]], capacity: 0, viewable: false, ticketed: false },
      { id: 'B', name: '바·마사지 부스', type: 'food', outline: [[38, 64], [50, 64], [50, 100], [38, 100]], capacity: 0, viewable: false, ticketed: false },
      { id: 'DZ', name: '드라이존·물총 충전', type: 'etc', outline: [[10, 114], [30, 114], [30, 126], [10, 126]], capacity: 0, viewable: false, ticketed: false },
      { id: 'WS', name: '웰컴 스테이지 앞', type: 'standing', outline: [[-65, 311], [-51, 330], [-65, 341], [-80, 322]], capacity: 1500, viewable: true, ticketed: false },
      { id: 'PF', name: '푸드존', type: 'food', outline: [[62, 208], [88, 212], [98, 256], [68, 256]], capacity: 0, viewable: false, ticketed: false },
      { id: 'G', name: '정문', type: 'gate', outline: [[-40, 418], [-10, 424], [-12, 434], [-42, 430]], capacity: 0, viewable: false, ticketed: false },
    ],
    sources: ['https://s2okorea.com/?bmode=view&idx=172264944&t=board', 'https://s2okorea.com/?bmode=view&idx=172284112&t=board', 'https://s2okorea.com/?bmode=view&idx=172243214&t=board'],
  },
  {
    id: 'pentaport',
    kind: 'festival',
    lights: ['#3f9dff', '#ff3d6e'],
    name: '인천펜타포트 락 페스티벌',
    genre: '록',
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
    id: 'edck',
    kind: 'festival',
    lights: ['#3a4dff', '#ff3db4'],
    act: 'dj',
    name: 'EDC 코리아',
    genre: 'EDM',
    venueName: '인스파이어 디스커버리 파크',
    city: '인천 중구',
    note: '2026년 기준 · 19세 이상 · Early Owl 값(마지막 확인 값)',
    days: [
      { id: 'd1', dateLabel: '10.3(토)' },
      { id: 'd2', dateLabel: '10.4(일)' },
    ],
    tickets: [
      { id: '1day', name: 'GA 1일권', price: 149000, dayCount: 1 },
      { id: '2day', name: 'GA 2일권', price: 270000, dayCount: 2 },
      { id: 'vip1', name: 'VIP 1일권', price: 222000, dayCount: 1 },
      { id: 'vip2', name: 'VIP 2일권', price: 370000, dayCount: 2 },
    ],
    maxTickets: 4,
    priceEstimated: false,
    // 안내도의 가로로 긴 부지(가로 약 480m 로 가정). 왼쪽 위 키네틱필드가 원점, 오른쪽 아래가 입구, 아래 가운데 둥근 자리가 스테레오블룸.
    // 호텔·돔·호수의 방위는 안내도에 없다 — 공식 사진 구도(호숫가 잔디 언덕 뒤로 호텔과 돔)로 어림해 둘레를 놓는다
    ground: {
      outline: [[-80, 10], [-60, -38], [-15, -58], [50, -65], [145, -65], [235, -63], [320, -63], [375, -53], [400, -18], [398, 32], [380, 62], [385, 82], [385, 145], [300, 145], [210, 142], [205, 182], [175, 207], [135, 210], [105, 190], [100, 162], [50, 155], [0, 142], [-50, 102], [-75, 57]],
      surface: 'grass',
      surround: 'resort',
    },
    stages: [
      { id: 'kinetic', name: '키네틱필드', role: 'main', pos: [0, 0], facingDeg: 15, width: 90, depth: 20, height: 28, form: 'spires' },
      { id: 'bionic', name: '바이오닉정글', role: 'sub', pos: [130, -35], facingDeg: 0, width: 30, depth: 10, height: 12 },
      { id: 'boombox', name: '붐박스', role: 'sub', pos: [195, -20], facingDeg: 0, width: 14, depth: 8, height: 7 },
      { id: 'circuit', name: '서킷그라운즈', role: 'sub', pos: [350, -25], facingDeg: -45, width: 50, depth: 14, height: 18 },
      { id: 'bloom', name: '스테레오블룸', role: 'sub', pos: [155, 162], facingDeg: 180, width: 44, depth: 12, height: 15 },
    ],
    areas: [
      { id: 'GA', name: '키네틱필드 앞', type: 'standing', outline: [[-48, 8], [66, 4], [86, 34], [90, 64], [58, 70], [54, 36], [-50, 36]], capacity: 16000, viewable: true, ticketed: false },
      { id: 'VIP', name: 'VIP 댄스플로어', type: 'vip', outline: [[8, 40], [44, 38], [50, 58], [12, 62]], capacity: 900, viewable: true, ticketed: true },
      { id: 'SKY', name: '스카이덱', type: 'vip', outline: [[-62, 44], [-34, 40], [-30, 62], [-56, 70]], capacity: 300, viewable: true, ticketed: false }, // 문의 판매라 예매 대상에서 뺐다,
      { id: 'BJ', name: '바이오닉정글 앞', type: 'standing', outline: [[112, -26], [150, -26], [158, 4], [106, 4]], capacity: 2500, viewable: true, ticketed: false },
      { id: 'DF', name: '꽃밭 쉼터', type: 'picnic', outline: [[176, -8], [212, -8], [206, 34], [166, 30]], capacity: 600, viewable: true, ticketed: false },
      { id: 'CV', name: '서킷그라운즈 VIP', type: 'vip', outline: [[339, -28], [353, -14], [346, -7], [332, -21]], capacity: 150, viewable: true, ticketed: true },
      { id: 'CG', name: '서킷그라운즈 앞', type: 'standing', outline: [[325, -22], [347, 0], [333, 15], [310, -8]], capacity: 2500, viewable: true, ticketed: false },
      { id: 'BV', name: '스테레오블룸 VIP', type: 'vip', outline: [[112, 124], [136, 124], [136, 148], [112, 148]], capacity: 300, viewable: true, ticketed: true },
      { id: 'SB', name: '스테레오블룸 앞', type: 'standing', outline: [[140, 118], [192, 118], [196, 148], [140, 148]], capacity: 3500, viewable: true, ticketed: false },
      { id: 'P', name: '원형 광장', type: 'etc', outline: [[300, 12], [324, 22], [334, 46], [324, 70], [300, 80], [276, 70], [266, 46], [276, 22]], capacity: 0, viewable: false, ticketed: false },
      { id: 'F1', name: '푸드·바', type: 'food', outline: [[6, 98], [36, 98], [36, 126], [6, 126]], capacity: 0, viewable: false, ticketed: false },
      { id: 'F2', name: '푸드·워터바(서킷 옆)', type: 'food', outline: [[258, -24], [286, -24], [286, -6], [258, -6]], capacity: 0, viewable: false, ticketed: false },
      { id: 'M', name: '굿즈', type: 'md', outline: [[66, 108], [86, 108], [86, 122], [66, 122]], capacity: 0, viewable: false, ticketed: false },
      { id: 'T1', name: '화장실', type: 'toilet', outline: [[-30, 92], [-12, 92], [-12, 106], [-30, 106]], capacity: 0, viewable: false, ticketed: false },
      { id: 'T2', name: '화장실', type: 'toilet', outline: [[356, 18], [374, 18], [374, 34], [356, 34]], capacity: 0, viewable: false, ticketed: false },
      { id: 'G', name: '입구', type: 'gate', outline: [[330, 104], [362, 104], [362, 128], [330, 128]], capacity: 0, viewable: false, ticketed: false },
    ],
    sources: ['https://korea.edc.com/experience/stages/', 'https://festtimetable.com/en-US/events/edc-korea-2026', 'https://www.ticketlink.co.kr/product/61609', 'https://korea.edc.com/travel/location/'],
  },
  {
    id: 'jarasum',
    kind: 'festival',
    lights: ['#7f6bff', '#ffc27a'],
    name: '자라섬재즈페스티벌',
    genre: '재즈',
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
];

export const festivalById = Object.fromEntries(FESTIVALS.map((f) => [f.id, f]));
