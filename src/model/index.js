// buildVenueModel(data) → VenueModel (src/contracts.js). 같은 입력에 늘 같은 결과(난수 없음). three.js·DOM 에 기대지 않는다.
//
// 공통 약속(야구장·페스티벌)
//   seatPosition(sectionId, row, seat) → [x,y,z] 의자 바닥 가운데. 없는 구역·열·번이거나 area 구역이면 null
//   seatFacing(sectionId, row, seat)   → [x,z] 그라운드(무대)를 향한 단위 벡터. 같은 경우 null
//   seatBuffer  좌석마다 4칸 x, y, z, yaw. yaw 는 바라보는 방향 [sin yaw, cos yaw] (three.js rotation.y 로 바로 쓴다)
//               좌석 i 는 구역 s 에서 s.firstSeatIndex ≤ i < s.firstSeatIndex + s.seatCount, 구역 안은 열 0부터·열 안은 곡선 t 증가 방향
//   seatCount   야구장 = 좌석 수(seatBuffer.length / 4). 페스티벌 = 구역 수용 인원 합(seatBuffer 는 비어 있다)
//   geo         야구장: src/model/ballpark.js 맨 위 주석. 페스티벌: src/model/festival.js 맨 위 주석
import { buildBallpark } from './ballpark.js';
import { buildFestival } from './festival.js';

export function buildVenueModel(data) {
  if (data?.kind === 'ballpark') return buildBallpark(data);
  if (data?.kind === 'festival') return buildFestival(data);
  throw new Error(`알 수 없는 장소 종류: ${data?.kind}`);
}
