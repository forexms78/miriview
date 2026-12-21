# miriview (미리뷰, 가칭)

KBO 야구장 9곳과 국내 야외 음악 페스티벌을 3D로 그려, 자리를 눌러 그 자리에서 보이는 시야를 먼저 본 뒤 가상으로 예매해 보는 데모 웹사이트다.

흐름은 네 단계다 — 전체 보기(구역에 올리면 남은 좌석·가격) → 구역 보기(좌석 타일) → 좌석 시야(그 자리 눈높이) → 가상 예매(내 좌석 → 가상 결제 → 표). 페스티벌은 구역을 누르면 그 자리에 서서 무대를 보고, 표는 날짜로 고른다. WebGL 을 쓸 수 없으면 평면 그림과 구역 목록·좌석 격자만으로 끝까지 예매할 수 있다.

## 실행·빌드

```
npm install
npm run dev            # 개발 서버
npm test               # 검사(node --test)
npm run build          # dist/ — 앱(index.html)과 3D 단독 확인 화면(stage-dev.html)
npm run build:single   # dist-single/index.html 한 파일 — 글꼴·스크립트가 다 들어 있어 file:// 로 열어도 돈다
```

3D 단독 확인: `stage-dev.html?venue=jamsil&mode=overview|section|seat&section=112&row=5&seat=10`. 앱 주소에 `?2d=1` 을 붙이면 평면 화면으로 돈다.

공개 주소: https://miriview.pages.dev — Cloudflare Pages(개인 계정 프로젝트 `miriview`), `npx vite build` 한 `dist/` 를 `npx wrangler pages deploy dist --project-name miriview --branch main --profile bhpark` 로 올린다. `public/_headers` 가 검색엔진 수집을 막는다(실제 구단·페스티벌 이름을 쓰는 가상 예매라서).

## 폴더

```
index.html            앱 진입
stage-dev.html        3D 장면만 따로 보는 화면
src/app.js            주소 → 상태 → 화면·무대를 잇는다
src/store.js          앱 상태 하나와 구독, 내 예매 저장(localStorage)
src/router.js         주소(#/v/<구장>/<구역>/<열>-<번>)
src/inventory.js      가짜 재고(같은 경기·구역은 늘 같은 결과)
src/contracts.js      모듈 사이 타입 약속
src/data/             ballparks.js(야구장 9곳) · festivals.js(페스티벌)
src/model/            3D 없이 도는 좌석·구역 계산
src/three/            3D 무대(three.js) — stage.js 와 장면 파일
src/ui/               화면(HUD·패널·가상 결제·내 예매·평면 대체 화면)
src/styles/app.css    스타일
test/                 검사
```

## 데이터 기준

- 가격은 각 구장·페스티벌의 2026년 공식 요금표·예매 안내를 옮긴 것이다. 출처는 데이터 파일의 `sources` 에 있다. 야구장은 주중·주말 두 값만 쓴다.
- 가격 옆 '예상'은 공식 값을 확인하지 못해 비슷한 자리·지난 시즌 값으로 어림한 가격이라는 뜻이다.
- 좌석 배치·구역 번호·열·번은 구장 모양에서 계산한 것이라 실제 구장과 다를 수 있다. 판매 현황도 지어낸 값이다.
- 등급 이름은 후원사·구단 이름을 빼고 자리 이름만 적었다.
- 실제 예매·결제가 아니다. 돈이 나가거나 표가 발권되지 않고, 예매 기록은 이 브라우저에만 남는다.

## 버전 히스토리

| 버전 | 날짜 | 요약 |
|---|---|---|
| v0.2.2 | 2026-12-21 | 야구장 외벽을 구장마다 다른 건물로(개장 연대별 재질 · 창 · 층, 홈 구단 색 처마, 홈 뒤 유리 로비), 조명탑 빛이 거리에 따라 줄어 그라운드에 빛 방향이 보임, 뒷벽 조명 자국을 부채꼴로, 외야 뒤 산책길, 펜타포트 지붕 밑면이 조명을 받고 공연자 · 관객 빛을 손봄 |
| v0.2.1 | 2026-12-21 | 펜타포트 무대 대형 화면을 제목 카드에서 밴드 공연 중계(역광 실루엣 · 16박마다 컷)로, 관객 테 빛이 박자에 맞춰 움직임, 공개 주소 miriview.pages.dev(검색엔진 차단) |
| v0.2.0 | 2026-12-16 | EDM 페스티벌 2곳(S2O 코리아 · EDC 코리아) 추가와 EDM 무대 · 효과, 조명탑 방향대로 밝아지는 좌석과 관중, 구장별 좌석 색 · 고척 돔 · 광주 지붕, 좁은 화면 첫 화면 손질, 뒤로 가기에서 담은 좌석 지키기 |
| v0.1.0 | 2026-12-15 | 야구장 9곳·페스티벌 3D 무대, 구역·좌석 시야, 가상 예매와 내 예매, 평면 대체 화면 |
