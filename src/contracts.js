// 모듈 사이 약속 — 타입 설명만 있고 실행 코드는 없다.
// 고쳐야 하면 혼자 바꾸지 말고 보고에 적는다(통합 단계에서 3D·UI 양쪽을 같이 맞춘다).

/**
 * 좌석 등급(가격 단위)
 * @typedef {Object} Zone
 * @property {string} id
 * @property {string} name                              '블루석'
 * @property {string} color                             의자 색(등급 색) '#2f6fed'
 * @property {{weekday:number, weekend:number}|null} price   원. 페스티벌의 등급(구역 종류)은 null — 가격은 data.tickets
 * @property {boolean} [estimated]                      가격이 공식 확인 값이 아니면 true
 */

/**
 * 예매 단위 구역
 * @typedef {Object} Section
 * @property {string} id                 '112'
 * @property {string} label              화면에 보이는 번호·이름
 * @property {'seats'|'area'} kind       seats = 지정 좌석 구역, area = 서서 보는 구역(페스티벌)
 * @property {string} zoneId
 * @property {string} area               '1루 내야' · '중앙 내야' · '좌측 외야' · '메인 무대 앞'
 * @property {string} tierLabel          '1층' · '2층' · '외야' (area 구역은 '')
 * @property {number[]} rows             열마다 좌석 수, rows[0] 이 맨 앞 열 (area 구역은 [])
 * @property {number} seatCount          좌석 수 (area 구역은 수용 인원)
 * @property {number} firstSeatIndex     전체 좌석 일련번호의 시작 (area 구역은 -1)
 * @property {[number,number,number]} center   구역 중심 좌표
 * @property {[number,number][]} outline       위에서 본 구역 윤곽 다각형 [x,z] — 좌석 구역은 좌석이 놓인 자리의 테두리, area 구역은 바닥 다각형.
 *                                             2D 대체 화면(WebGL 이 안 될 때)과 목록 미리보기가 이것으로 그린다
 * @property {boolean} [viewable]        area 구역: 눌러서 시야를 볼 수 있는가
 * @property {boolean} [ticketed]        area 구역: 이 구역 표를 따로 파는가
 */

/**
 * 3D 없이 쓰는 경기장·행사장 모델. buildVenueModel(data) 가 만든다(결정적).
 * @typedef {Object} VenueModel
 * @property {string} id
 * @property {'ballpark'|'festival'} kind
 * @property {Object} data                         src/data 의 원본
 * @property {Zone[]} zones
 * @property {Section[]} sections
 * @property {Object<string, Section>} sectionById
 * @property {number} seatCount
 * @property {[number,number,number]} focus        시야가 바라보는 점
 * @property {{min:[number,number,number], max:[number,number,number]}} bounds
 * @property {(sectionId:string,row:number,seat:number)=>[number,number,number]} seatPosition  의자 바닥 중심
 * @property {(sectionId:string,row:number,seat:number)=>[number,number]} seatFacing          그라운드를 향한 단위 벡터 [x,z]
 * @property {Float32Array} seatBuffer             전체 좌석을 일련 순서로 — 좌석마다 x, y, z, 방향각(라디안). area 구역뿐이면 길이 0
 * @property {Object} geo                          3D 장면이 쓰는 형상. 모양의 정본은 src/model/ballpark.js 맨 위 주석. 화면(UI)은 쓰지 않는다
 */

/**
 * 전광판·띠 전광판 글자
 * @typedef {Object} Signage
 * @property {string} title       'LG 트윈스 vs 두산 베어스'
 * @property {string[]} lines     ['4.4(토) 17:00', '잠실야구장']
 */

/**
 * 3D 화면. createStage(canvas, {quality:'high'|'low', reducedMotion:boolean}) 가 만든다.
 * Stage 는 상태를 정하지 않는다 — 클릭을 알리기만 하고 모드는 앱이 바꾼다.
 * @typedef {Object} Stage
 * @property {(model:VenueModel, opts?:{signage?:Signage})=>Promise<void>} setVenue
 * @property {(mode:'preview'|'overview'|'section'|'seat', payload?:{sectionId?:string,row?:number,seat?:number,point?:[number,number]})=>void} setMode
 *                                    'section'·'seat' 의 카메라 자리를 못 만들면(장면의 view() 가 null) seat→section→overview 로 물러나고 modechange 로 실제 모드를 알린다
 * @property {(sectionId:string, states:Uint8Array)=>void} setSeatStates   구역 안 좌석 순서(열 0부터, 열 안은 왼쪽→오른쪽, 길이 = seatCount). 0 빈 좌석 · 1 판매됨 · 2 내가 담음
 * @property {(hover:{sectionId?:string,row?:number,seat?:number}|null)=>void} setHover
 * @property {(zoneId:string|null)=>void} setZoneFilter
 * @property {(signage:Signage)=>void} setSignage
 * @property {(time:'day'|'night')=>Promise<void>} setTime  // 언제 풀리는지는 three/stage.js 머리의 '낮과 밤'
 * @property {'day'|'night'} time  // 마지막으로 고른 값
 * @property {(p:[number,number,number])=>{x:number,y:number,visible:boolean}} project   CSS px
 * @property {()=>void} resetLook
 * @property {(on:boolean)=>void} [setShown]   캔버스가 화면에 조금이라도 보이는가. false 면 그리기를 쉰다(3D 만)
 * @property {(skin:Object|null)=>void} [setGlass]   메뉴를 유리로 그린다(ui/glass.js 의 createSkin). null 이면 걷는다(3D 만)
 * @property {(list:HTMLCanvasElement[]|false|null)=>void} [setPair]   자리 비교 — 장면 대신 still 이 담은 그림들을 놓인 자리대로 깔고 유리를 얹는다. false 면 아직 담는 중이라 지금 장면을 붙들어 두고, 목록에 없는 칸은 어두운 바탕이며, null 이면 장면으로(3D 만)
 * @property {()=>void} [glaze]   메뉴의 모양이 바뀌었다 — 화면이 멈춰 있으면 유리만 다시 그린다(3D 만)
 * @property {(at:{sectionId:string,row:number,seat:number}|null, canvas?:HTMLCanvasElement)=>Promise<boolean>} [still]   그 자리의 시야를 화면 크기가 잡힌 2D 캔버스에 한 장 담는다(화면은 그대로, 부른 차례로). 다 담으면 true, 못 담았거나 거두었으면 false. null 이면 남은 것을 거둔다(3D 만)
 * @property {(type:StageEventType, cb:Function)=>(()=>void)} on            해제 함수를 돌려준다
 * @property {()=>void} dispose
 */

/**
 * @typedef {'progress'|'ready'|'sectionhover'|'sectionclick'|'seathover'|'seatclick'|'groundclick'|'modechange'|'frame'|'contextlost'} StageEventType
 *
 * progress      (ratio:number 0~1)
 * ready         ()     새 setVenue 에 밀려 버려진 setVenue 는 ready 없이 끝난다
 * sectionhover  ({sectionId:string}|null)
 * sectionclick  ({sectionId:string})
 * seathover     ({sectionId:string,row:number,seat:number}|null)
 * seatclick     ({sectionId:string,row:number,seat:number})
 * groundclick   ({sectionId:string,point:[number,number]})   area 구역 안 바닥을 누름
 * modechange    ({mode:string, settled:boolean})             카메라 이동이 끝나면 settled:true
 * frame         ()                                           매 프레임(라벨 위치 갱신용)
 * contextlost   ()
 */

/**
 * 주소 #/v/<venueId>/<sectionId>/<열>-<번> 의 열·번은 화면 표기와 같은 1부터, 아래 row·seat 는 0부터.
 * 장바구니 항목 — 지정 좌석
 * @typedef {Object} SeatItem
 * @property {'seat'} type
 * @property {string} venueId
 * @property {string} eventId
 * @property {string} sectionId
 * @property {number} row
 * @property {number} seat
 * @property {string} zoneId
 * @property {number} price
 */

/**
 * 장바구니 항목 — 자유 입장 표(페스티벌)
 * @typedef {Object} PassItem
 * @property {'pass'} type
 * @property {string} venueId
 * @property {string} ticketId
 * @property {string[]} dayIds
 * @property {number} qty
 * @property {number} unitPrice
 */

export {};
