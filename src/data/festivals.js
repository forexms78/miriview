// 야외 음악 페스티벌 데이터. 지금은 형식을 보이는 견본 한 곳뿐이다 — 실제 페스티벌은 조사 결과로 채운다.
// 형식 설명: ~/.claude/projects/miriview/docs/SPEC.md
//
// 좌표: 메인 무대 앞면 가운데가 원점, 무대는 +Z(관객 쪽)를 본다. 단위 m, [x, z].
// facingDeg  무대가 보는 방향. 0 = +Z, 양수면 +X 쪽으로 돈다
// areas      구역. type standing | picnic | seated | vip | wheelchair | food | md | toilet | gate | camping | etc
//            viewable 눌러서 그 자리 시야를 볼 수 있는가, ticketed 이 구역 표를 따로 파는가
// tickets    표 종류. dayCount 가 days 수보다 작으면 날짜를 고른다

export const FESTIVALS = [
  {
    id: 'sample-fest',
    kind: 'festival',
    sample: true,
    name: '견본 페스티벌',
    venueName: '달빛공원 잔디광장',
    city: '인천',
    days: [
      { id: 'd1', dateLabel: '8.7(금)' },
      { id: 'd2', dateLabel: '8.8(토)' },
      { id: 'd3', dateLabel: '8.9(일)' },
    ],
    tickets: [
      { id: '1day', name: '1일권', price: 120000, dayCount: 1 },
      { id: '3day', name: '3일권', price: 240000, dayCount: 3 },
    ],
    maxTickets: 4,
    priceEstimated: true,
    ground: {
      outline: [[-115, -28], [115, -28], [135, 215], [-135, 215]],
      surface: 'grass',
    },
    stages: [
      { id: 'main', name: '메인 무대', role: 'main', pos: [0, 0], facingDeg: 0, width: 48, depth: 18, height: 19 },
      { id: 'sub', name: '서브 무대', role: 'sub', pos: [112, 150], facingDeg: -90, width: 22, depth: 10, height: 10 },
    ],
    areas: [
      { id: 'A', name: '스탠딩 A', type: 'standing', outline: [[-46, 6], [46, 6], [52, 46], [-52, 46]], capacity: 5000, viewable: true, ticketed: false },
      { id: 'B', name: '스탠딩 B', type: 'standing', outline: [[-56, 50], [56, 50], [64, 96], [-64, 96]], capacity: 7000, viewable: true, ticketed: false },
      { id: 'P', name: '피크닉존', type: 'picnic', outline: [[-72, 102], [72, 102], [82, 172], [-82, 172]], capacity: 6000, viewable: true, ticketed: false },
      { id: 'W', name: '휠체어석', type: 'wheelchair', outline: [[-78, 50], [-66, 50], [-70, 64], [-82, 64]], capacity: 40, viewable: true, ticketed: false },
      { id: 'F', name: '푸드존', type: 'food', outline: [[-128, 70], [-98, 70], [-104, 170], [-134, 170]], capacity: 0, viewable: false, ticketed: false },
      { id: 'M', name: '굿즈', type: 'md', outline: [[96, 60], [122, 60], [126, 100], [100, 100]], capacity: 0, viewable: false, ticketed: false },
      { id: 'G', name: '입구', type: 'gate', outline: [[-24, 198], [24, 198], [24, 212], [-24, 212]], capacity: 0, viewable: false, ticketed: false },
    ],
    sources: [],
  },
];

export const festivalById = Object.fromEntries(FESTIVALS.map((f) => [f.id, f]));
