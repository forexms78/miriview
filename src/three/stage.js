// 3D 화면(Stage) — 렌더러·후처리·카메라 이동·입력·집기 전달·이벤트. 약속의 정본은 SPEC.md 3.2절·6절, 타입은 src/contracts.js.
// Stage 는 상태를 정하지 않는다. 클릭을 알리기만 하고 모드를 바꾸는 것은 앱이다.
//
// 장면 파일(ballpark-scene.js · festival-scene.js)이 지켜야 하는 모양 — 이 주석이 정본이다
//
//   export async function buildScene(model, ctx) → SceneHandle | null
//     ctx.quality   'high' | 'low'                       low 면 텍스처를 줄인다
//     ctx.signage   {title, lines[]}                      처음 그릴 전광판 글자(늘 채워서 온다)
//     ctx.reducedMotion  boolean                          사용자가 움직임 줄이기를 켰으면 true — 깜빡이는 효과(LED 영상·레이저·화염·번쩍임)는 끄거나 멈춘 모양으로 둔다
//     ctx.step(r)   async → boolean                       짓는 중간중간 await 한다(진행률 r 0~1 을 알리고 한 박자 쉰다).
//                                                         false 가 오면 새 setVenue 가 왔다는 뜻 — 만든 것을 정리하고 null 을 돌려준다
//   SceneHandle
//     group                         THREE.Group. 조명도 이 안에 둔다(stage 는 scene 에 붙이고 뗄 뿐)
//     pickSection(raycaster)        → sectionId | null           구역 집기(대리 메시 레이캐스트)
//     pickSeat(raycaster, id)       → {row, seat} | null         열린 구역 좌석만 광선–점 거리로. 좌석 없는 장면은 늘 null
//     pickGround(raycaster, id)     → [x, z] | null              area 구역 바닥을 누른 점. 좌석 장면은 늘 null
//     setHighlight({hover, open, seat, zone, rest})             hover·open: sectionId|null, seat: {sectionId,row,seat}|null, zone: zoneId|null
//                                                                rest: hover 가 포인터가 아니라 앱이 걸어 둔 구역일 때 true(안 써도 된다)
//                                                                hover 는 가리킨 구역(밝게), open 은 구역 보기의 그 구역(좌석 상태 색)
//     setSeatStates(id, Uint8Array)                              구역 안 일련 순서 0 빈 · 1 판매됨 · 2 내 좌석. 좌석 없는 장면은 무시
//     setSignage({title, lines})
//     view(mode, payload, aspect)   → {position:[x,y,z], target:[x,y,z], fov, look} | null
//                                     'section'·'seat' 의 카메라 자리. look:true 는 눈높이 시야(끌어서 둘러보기).
//                                     aspect 는 화면의 가로/세로 — 구역 보기는 오른쪽 패널이 덮고 남은 영역이 세로꼴(1 미만)일 때만 그 영역의 가로/세로를 준다.
//                                     덮인 자리가 바뀌면 다시 부른다(stage 가 그 가운데로 화면을 옮긴다)
//                                     못 만들면 null — stage 는 seat→section→overview 순서로 물러난다.
//                                     전체 보기('overview'·'preview')는 stage 가 model.bounds 로 정한다
//     update(dt, time)              그리는 프레임마다(섞는 값, 시계). 야구장은 멈추면 그리기를 끄므로(wake) 저절로 움직이는 것을 두지 않는다
//     look(mode, instant, sec)      (없어도 된다. sec: 이번 비행이 걸리는 시간(초) — 장면이 섞는 값도 여기에 맞춘다) → 그 모드의 화면 톤. 모드에 들어갈 때마다 한 번 부르고 stage 가 카메라 이동과 함께 부드럽게 옮긴다.
//                                     instant 는 카메라가 날지 않고 바로 옮겨질 때 true(처음 그릴 때·reducedMotion) — 안 써도 된다
//                                     { exposure, bloom:[strength, radius, threshold], fog:[hex, density], contrast, saturation, tint:[r,g,b], vignette, grain, air, ao:[세기, 반지름 m] }
//                                     빠진 키는 stage 기본값(LOOK0 — look 이 없던 때의 값 그대로: 노출 1.05, 블룸 0.75/0.55/1.0, 안개 #070b16 0.0009,
//                                     대비 1, 채도 1, 색조 1·1·1, 비네트 0, 낟알 0, 공기 0, ao 0·1). fog density 는 상한이다(멀리 물러나면 0.45/거리로 더 옅어진다)
//     overview(aspect)              (없어도 된다) → 전체 보기 구도 { elevation(라디안), lift(바라보는 점을 내리는 몫), fill(화면 반폭 대비 경기장 반폭 0~1), azimuth(라디안),
//                                     frame([[x, z]...] 땅 위의 점 — 좌석 면 말고도 화면 안에 넣을 것), xfill(frame 이 들어갈 반폭, 없으면 1) }
//                                     fill 을 주면 좌석 면 밖의 것(돔·행사장 테두리)도 그 폭 안에 넣는다. azimuth 를 주면 세로 화면에서도 그 방위를 쓴다
//                                     빠진 키는 stage 기본값(34°, 0.84, 0.42)
//     lift(from, to)                (없어도 된다) → 구역·좌석 사이를 날 때 솟을 높이(m). from·to 는 {pos, target} (THREE.Vector3).
//                                     없거나 0 이면 곧게 간다(야구장 — 솟으면 지붕을 뚫는다). 페스티벌은 관객 머리·무대 지붕 위로 넘어가게 값을 준다
//     hook                          (없어도 된다) 눈높이(좌석) ↔ 전체 보기를 날 때 '보는 쪽 앞'으로 돌아 나가는 거리(m). 없으면 90(야구장 — 지붕을 피해 그라운드 위로 나간다).
//                                     0 이면 돌아 나가지 않고 기본 경로(곧게 + 기본 솟음)로 간다
//     hookTurn                      (없어도 된다) 그 비행에서 시선을 전체 보기 목표점 쪽으로 넘기는 구간 [시작, 끝](좌석에서 멀어진 정도 0~1). 없으면 [0.35, 0.75], 세로 화면은 [0.25, 0.55](가로 화각이 좁아 늦게 넘기면 구장이 화면을 벗어난다). 돔은 껍질을 나가기 전에 넘기도록 이르게 준다.
//     dispose()                     만든 지오메트리·재질·텍스처를 전부 정리
//     environment                   (없어도 된다) 반사용 환경 그림 — 등장방형(mapping = EquirectangularReflectionMapping) 텍스처 한 장.
//                                     stage 는 scene.environment 에 걸기만 한다(three 가 처음 쓸 때 PMREM 으로 바꾸고, 텍스처를 dispose 하면 같이 버린다).
//                                     만들고 버리는 것은 장면 몫이다. 표준 재질(MeshStandardMaterial)만 영향을 받는다
//     air                           (없어도 된다) 공기에 번지는 등 [[x, y, z, 세기]…] 여덟까지. look 의 air(0 이면 끔)가 켜는 보기에서만 쓴다
//     busy                          (없어도 된다) 늦게 받은 그림을 올리거나 빛 · 색을 섞는 중이면 true — 그동안은 가만히 있어도 stage 가 그리기를 끄지 않는다
//     reflect(renderer, scene, camera)  (없어도 된다) 본 장면을 그리기 바로 전에 부른다 — 젖은 바닥 · 물에 비칠 것을 제 대상에 그려 둔다(mirror.js)
//     shadowDirty                   (없어도 된다) 그림자를 다시 구워야 하면 true 로 둔다 — stage 가 다음 프레임에 한 번 굽고 false 로 돌린다
//   데우기: setVenue 는 새 장면의 첫 프레임 전에 group 안 모든 재질(visible=false 인 것도)의 셰이더를 미리 짓는다.
//     그러니 나중에 쓸 메시·재질(구역 강조, 좌석 표시)도 buildScene 안에서 만들어 group 에 넣어 둔다 — 조작 중에 새로 만들면 그 프레임이 멈춘다
//
// 실제 조명을 쓰는 장면이 켤 수 있는 것(안 쓰는 장면은 아무것도 안 해도 전과 같이 그려진다)
//   그림자   high 에서만 켜져 있다(PCF — r186 부터 PCFSoft 는 없어졌고 PCF 가 부드러운 가장자리다, 번짐은 light.shadow.radius).
//            장면이 light.castShadow · mesh.castShadow/receiveShadow 를 켜면 그려진다. 정지 장면이라 매 프레임 굽지 않는다 —
//            그림자 범위(light.shadow.camera)나 드리우는 물체를 바꿨으면 handle.shadowDirty = true. 지도는 2048² 를 넘기지 않는다.
//            low 에서는 꺼져 있으므로 장면이 꼭짓점 색 같은 것으로 어둠을 대신 넣는다
//   맞닿는 곳의 어둠(GTAO)  high 에서만. look(mode) 의 ao: [세기 0~1, 반지름 m] 로 켠다(세기 0 이면 패스를 건너뛴다 — 기본값).
//            반 해상도로 불투명 메시의 깊이·법선을 한 번 더 그려 계산한다. 점·선·투명 재질·userData.noAO = true 인 물체는 빠진다
//            (빛무리 판·하늘처럼 그늘을 만들면 안 되는 불투명 메시에는 noAO 를 건다)
//   MSAA     장면을 그리는 합성 대상에만 high 4 · low 2 표본(후처리를 얹는 대상은 표본 없음)
//   반사     handle.environment(위)
//
// 마지막 패스(grade) — 블룸 뒤 한 번에: ACES 톤매핑(노출) → sRGB → 채도 → 대비(화면 값 0.5 축) → 색조(어두운 곳에만 곱한다. 밝은 곳은 그대로)
//   → 비네트(가장자리를 1-vignette 까지 어둡게) → 낟알(±grain/2, 어두운 그라데이션의 줄무늬를 깬다). 값은 장면의 look(mode) 가 정한다.
//   low 품질도 같은 길을 탄다(블룸은 해상도 절반). 화소 비율 상한은 둘 다 1.5.
//
// setInsets({left, right, top, bottom}) — CSS px, 기본 0. 화면 위에 글자·목록·패널이 덮는 자리를 알려 주면 전체 보기·미리보기에서
//   경기장(좌석 면 윤곽)을 남은 네모 안에 맞추고 그 가운데에 놓는다(카메라 view offset — 집기·project() 도 같이 따라간다).
//   구역 보기는 가로만 (left - right)/2 옮겨 구역을 남은 폭의 가운데에 둔다(구도는 그대로). 좌석 시야는 옮기지 않는다.
//   세로 화면(폭 < 높이)의 구역 보기 · 좌석 시야는 bottom 위에 남은 네모를 화면 전체로 보고 구도를 잡는다(장면에 주는 aspect 도 그 네모의 것) — 아래 판이 홈플레이트나 고른 구역을 가리지 않는다.
//   전부 0 이면 전과 같은 구도. 모드가 바뀌면 옮기는 양은 부드럽게 새 값으로 간다.
//
// setShown(false) — 화면에서 이 캔버스가 한 점도 안 보일 때. 그리기를 쉬고(깨워도 안 그린다. 구장 짓기와 상태 기억은 그대로 한다) true 가 오면 바로 다음 프레임부터 다시 그린다.
//
// 이벤트(on(type, cb) → 해제 함수): progress(0~1) · ready · sectionhover · sectionclick · seathover · seatclick · groundclick ·
//   modechange({mode, settled}) · frame · contextlost. setVenue 가 새 setVenue 에 밀려 버려지면 ready 없이 그냥 끝난다.
//
// 낮과 밤 — stage.setTime('day' | 'night') → Promise, stage.time 은 마지막으로 고른 값(못 바꿨으면 'night')
//   언제 풀리나   'day' 를 처음 부르면 낮 재료를 만드는 동안(1~3초) 밤 화면이 그대로 움직이고, 화면이 낮으로 바뀐 때 풀린다. 그 구장의 두 번째부터와 'night' 는 바로다.
//                 준비 중에 'day' 를 또 불러도 한 번만 만든다. 둘 다 같은 때 풀린다
//   준비 중 'night' 바로 풀리고 밤에 머문다. 먼저 부른 'day' 도 준비가 끝나면 풀리지만 화면은 밤 그대로다 — 늘 마지막에 고른 값이 이긴다.
//                 그러니 단추는 풀린 뒤에 stage.time 을 보고 칠한다. 만든 재료는 남아 다음 'day' 는 바로다
//   넘어가는 모습 앞 그림을 0.6초에 걷는다(움직임 줄이기면 바로). 유리 메뉴는 그 위에 얹혀 섞이지 않는다
//   구장 바꾸기   고른 값은 구장을 넘어 이어진다. 'day' 인 채 setVenue 하면 새 구장을 낮까지 다 만들고 'ready' 를 낸다(그만큼 늦다) — 늘 밤으로 열려면 setVenue 앞에서 'night' 를 부른다.
//                 준비 중에 구장을 바꾸면 앞 구장 것은 버리고 풀린다. setVenue 가 도는 동안 부른 setTime 은 기억만 하고 바로 풀린다 — 화면에 나오는 때는 'ready' 다
//   낮이 없는 곳  고척(돔)과 페스티벌은 기억만 하고 바로 풀린다. 화면은 그대로다
//   못 받았을 때  낮 파일을 못 받으면 거절(reject)하고 밤에 머문다(stage.time 'night'). 다시 부르면 다시 받는다(실패한 import 를 기억하는 옛 브라우저는 새로 고쳐야 한다). setVenue 도중이면 거절 없이 밤으로 연다
//   무대를 새로 만들면(contextlost) 고른 값도 밤부터다 — 부르는 쪽이 setTime 으로 다시 고른다
//   modechange 의 settled:false 뒤에는 반드시 settled:true 가 따라온다 — 나는 도중에 setMode · resetLook 이 끼어들어도 마지막 움직임이 끝날 때 낸다.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { createGlass } from './glass.js';
import { buildScene as buildBallpark } from './ballpark-scene.js';
import { buildScene as buildFestival } from './festival-scene.js';
import { ease } from './util.js';

const D2R = Math.PI / 180;
const NIGHT = 0x070b16;
const DRAG = 6; // 이만큼(px) 움직이면 클릭이 아니라 끌기
const OVERVIEW_FOV = 34;
const EL = [25 * D2R, 75 * D2R];
const OVERVIEW0 = { elevation: 34 * D2R, fill: 0.84, azimuth: 0.42 }; // 홈 뒤에서 3루 쪽으로 조금 돈 자리
const LOOK0 = { exposure: 1.05, bloom: [0.75, 0.55, 1.0], fog: [NIGHT, 0.0009], contrast: 1, saturation: 1, tint: [1, 1, 1], vignette: 0, grain: 0, air: 0, ao: [0, 1] };
const LIFT = 0.07; // 전체 보기: 바라보는 점을 거리×LIFT 만큼 내려 경기장을 화면 가운데보다 조금 위에 둔다(아래 HUD 줄을 피한다). 장면이 overview() 의 lift 로 바꿀 수 있다
const YAW_MAX = 110 * D2R;
const PITCH = [-35 * D2R, 25 * D2R];
const MODES = ['preview', 'overview', 'section', 'seat'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const around = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a)); // 방위 a 에서 b 까지 짧은 쪽으로

export function createStage(canvas, { quality = 'high', reducedMotion = false } = {}) {
  const low = quality === 'low';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); // 전부 합성기 대상에 그리므로 캔버스 쪽 다중표본은 쓰이지 않는다
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); // 2 로 두면 2880x1800 에서 GPU 한 프레임이 17ms 로 예산을 넘는다(후처리 대상의 다중표본을 빼기 전에 잰 값)
  renderer.toneMapping = THREE.NoToneMapping; // 톤매핑은 마지막 패스가 한다
  renderer.shadowMap.enabled = !low;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // 장면이 shadowDirty 로 알릴 때만 굽는다

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(NIGHT);
  scene.fog = new THREE.FogExp2(NIGHT, 0.0009);
  const camera = new THREE.PerspectiveCamera(OVERVIEW_FOV, 1, 0.1, 9000);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: low ? 2 : 4 }));
  // 다중표본은 장면을 그리는 대상(renderTarget2)에만. 그늘·번짐을 얹는 대상까지 다중표본이면 전체 화면 패스마다 네 배 크기를 읽고 쓴다(2160x1350 에서 한 장 2~4.5ms)
  Object.assign(composer.renderTarget1, { samples: 0, depthBuffer: false });
  // 등 둘레의 공기(grade 의 air)가 화소마다 거리를 읽는다. 공기를 켠 보기에서만 깊이를 옮겨 적는다(applyLook)
  composer.renderTarget2.depthTexture = new THREE.DepthTexture(1, 1);
  composer.addPass(new RenderPass(scene, camera));
  // 맞닿는 곳의 어둠: 깊이·법선을 그릴 때 그늘을 만들면 안 되는 것(투명 재질·noAO)을 잠깐 숨긴다(점·선은 패스가 스스로 뺀다)
  const gtao = low ? null : new GTAOPass(scene, camera);
  if (gtao) {
    gtao.enabled = false;
    gtao.updateGtaoMaterial({ samples: 8 }); // 기본 16 — 2880 폭에서 프레임을 8ms 안에 두려고 절반으로(뒤의 번짐 패스가 거친 결을 고른다)
    gtao.updatePdMaterial({ samples: 8 });
    const render = gtao.render.bind(gtao), setSize = gtao.setSize.bind(gtao), hidden = [];
    gtao.setSize = (w, h) => setSize(Math.ceil(w / 4), Math.ceil(h / 4)); // 그늘은 4분의 1 해상도로 — 장면을 한 번 더 그리는 패스라 절반이면 프레임이 11ms 를 넘는다(부드러운 어둠이라 차이가 안 보인다)
    gtao.render = (...args) => {
      scene.traverse((o) => { if (o.visible && o.isMesh && (o.userData.noAO || o.material.transparent)) { o.visible = false; hidden.push(o); } });
      render(...args);
      for (const o of hidden) o.visible = true;
      hidden.length = 0;
    };
    composer.addPass(gtao);
  }
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.75, 0.55, 1.0);
  // 절반 해상도 번짐은 첫 단계가 화면의 4분의 1 이라 한 번만 읽으면 4x4 화소 가운데 2x2 만 담긴다 — 작게 보이는 조명탑은 읽힌 전구 쪽으로만 빛무리가 졌다. 네 번 읽어 다 담는다
  if (low) bloom.materialHighPassFilter.fragmentShader = `uniform sampler2D tDiffuse; uniform float luminosityThreshold, smoothWidth; varying vec2 vUv;
    void main() {
      vec2 px = 1.0 / vec2(textureSize(tDiffuse, 0));
      gl_FragColor = vec4(0.0);
      for (int i = 0; i < 4; i++) {
        vec4 c = texture2D(tDiffuse, vUv + px * vec2(i % 2 * 2 - 1, i / 2 * 2 - 1));
        gl_FragColor += 0.25 * c * smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, luminance(c.rgb));
      }
    }`;
  composer.addPass(bloom);
  const grade = new ShaderPass(new THREE.ShaderMaterial({
    toneMapped: false, transparent: true, blending: THREE.NoBlending, // 섞기는 멈춘 뒤 장을 겹칠 때만 켠다(part 가 그 장의 몫)
    uniforms: {
      tDiffuse: { value: null }, exposure: { value: 1 }, contrast: { value: 1 }, saturation: { value: 1 },
      tint: { value: new THREE.Vector3(1, 1, 1) }, vignette: { value: 0 }, tray: { value: 0 }, grain: { value: 0 }, seed: { value: 0 }, part: { value: 1 }, back: { value: new THREE.Vector2() },
      air: { value: 0 }, tDepth: { value: composer.renderTarget2.depthTexture }, lamps: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, camW: { value: camera.matrixWorld }, projInv: { value: camera.projectionMatrixInverse },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float exposure, contrast, saturation, vignette, tray, grain, seed, part, air; uniform vec2 back; uniform vec3 tint; varying vec2 vUv;
      uniform highp sampler2D tDepth; uniform vec4 lamps[8]; uniform mat4 camW, projInv;
      // 등에서 나와 공기에 흩어진 빛을 보는 줄을 따라 더한 값(점 광원의 해석해): 줄이 등 곁을 지날수록 짙고, 앞을 막는 것이 있으면 거기까지만 쌓인다 — 하늘의 빛무리와 스탠드 위의 옅은 연무가 한 식에서 나온다
      float glow() {
        vec4 v = projInv * vec4(vec3(vUv, texture2D(tDepth, vUv).r) * 2.0 - 1.0, 1.0);
        float end = length(v.xyz / v.w), sum = 0.0;
        vec3 dir = mat3(camW) * normalize(v.xyz / v.w);
        for (int i = 0; i < 8; i++) if (lamps[i].w > 0.0) {
          vec3 q = camW[3].xyz - lamps[i].xyz;
          float b = dot(q, dir), h = sqrt(max(dot(q, q) - b * b, 0.0) + 64.0); // 64 = 등판 반폭 8m 의 제곱
          float low = q.y + dir.y * clamp(-b, 0.0, end); // 줄이 등에 가장 가까운 자리의 높이 — 등판은 아래를 비추니 빛의 공기는 그라운드 쪽으로 넓다
          sum += lamps[i].w * (atan((end + b) / h) - atan(b / h)) / h * (0.03 + exp(-h / mix(38.0, 20.0, smoothstep(-20.0, 10.0, low))));
        }
        return sum;
      }
      vec3 fit(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
      void main() {
        vec2 size = vec2(textureSize(tDiffuse, 0));
        vec3 c = texture2D(tDiffuse, back == vec2(0.0) ? vUv : (floor((vUv + back) * size) + 0.5) / size).rgb; // 겹치는 장: 카메라를 옮긴 만큼 되돌린 자리의 화소 하나 — 장마다 다른 화소가 걸려, 열 장이 모이면 장면보다 촘촘한 캔버스의 해상도가 찬다
        if (air > 0.0) c += vec3(0.88, 0.94, 1.0) * air * glow();
        c *= exposure / 0.6;
        c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
        c = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * fit(c);
        c = clamp(c, 0.0, 1.0);
        c = mix(c * 12.92, 1.055 * pow(c, vec3(0.41666)) - 0.055, step(0.0031308, c));
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float cyan = smoothstep(0.15, 0.3, c.g - c.r) * smoothstep(0.03, 0.08, c.b - c.g) * (1.0 - smoothstep(0.22, 0.32, c.b - c.g)); // 고를 수 있는 좌석 · 가리킨 구역의 색조만 — 파란 의자와 민트색 광고는 들지 않는다
        c = mix(vec3(l), c, mix(saturation, max(saturation, 1.0), cyan)); // 상태 색은 채도를 빼지 않는다 — 화면 글자의 점과 같은 색으로 읽힌다
        c = (c - 0.5) * contrast + 0.5;
        c *= mix(tint, vec3(1.0), smoothstep(0.0, 0.55, l));
        // tray: 세로 화면에서 아래 판이 덮은 몫 — 가장자리는 그 위에 남은 네모의 것이다
        c *= 1.0 - vignette * smoothstep(0.35, 1.0, length((vec2(vUv.x, (vUv.y - tray) / (1.0 - tray)) - 0.5) * vec2(1.25, 1.45))) * (1.0 - min(1.0, 3.0 * air) * smoothstep(0.8, 1.0, c.g)); // 좌석 시야: 하얗게 탄 등은 가장자리에서도 회색으로 눌리지 않는다
        c += (fract(sin(dot(gl_FragCoord.xy + seed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * grain;
        gl_FragColor = vec4(c, part);
      }`,
  }));
  composer.addPass(grade);
  // 멈춘 화면 다듬기: 순환을 끄기 전 마지막 한 장을, 카메라만 화소 하나 안에서 옮긴 SHOTS 장의 평균으로 바꾼다(가는 줄의 끊김 · 튀는 점). shot 0 은 평소, 1~SHOTS 는 겹치는 중. 휴대폰은 한 장 그대로
  const SHOTS = low ? 1 : 10;
  // 늘 avg 에 담았다가 화면에 내고, 유리(skin)는 그때 얹는다 — 평균에는 유리가 섞이지 않는다
  let shot = 0, pic = null, skin = null, pair = null; // pic: still 이 화면 대신 담는 대상 · pair: 장면 대신 깔 그림들(자리 비교)
  // 움직이는 동안은 장면 크기(quick), 멈춰 겹칠 때와 비교 그림은 캔버스 크기(fine) — 둘 다 미리 있어 멈출 때 새로 만드는 것이 없다
  const quick = new THREE.WebGLRenderTarget(1, 1, { type: low ? THREE.UnsignedByteType : THREE.HalfFloatType, depthBuffer: false }), fine = low ? quick : quick.clone(), glass = createGlass(renderer);
  let avg = quick;
  const fits = () => { const { width: w, height: h } = avg === fine ? canvas : composer.renderTarget1; return avg.width === w && avg.height === h; }; // 담아 둔 그림이 지금 크기의 것이다
  const blit = new FullScreenQuad(new THREE.ShaderMaterial({ ...CopyShader, uniforms: { tDiffuse: { value: avg.texture }, opacity: { value: 1 } }, toneMapped: false, blending: THREE.NoBlending })); // 섞기 종류까지 셰이더를 가른다 — lay 와 같은 갈래(불투명 아님)로 짓는다
  const paint = grade.render.bind(grade), mat = grade.material;
  // 낮 · 밤은 앞 그림을 old 에 떠 두고 0.6초에 걷는다. 유리보다 아래에서 섞어 메뉴는 늘 지금 모양만 보인다. fadeAt: 걷기 시작한 때(0 이면 다음 장부터)
  const old = avg.clone();
  let fadeAt = null;
  function lay(from, to, opacity) {
    const m = blit.material, u = m.uniforms;
    Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    u.tDiffuse.value = from.texture;
    u.opacity.value = opacity; // CopyShader 는 색에도 곱해 낸다
    renderer.autoClear = false;
    renderer.setRenderTarget(to);
    blit.render(renderer);
    renderer.autoClear = true;
    u.tDiffuse.value = avg.texture;
    u.opacity.value = 1;
    m.blending = THREE.NoBlending;
  }
  const crossfade = () => { if (!reducedMotion && shown && keep()) fadeAt = 0; };
  // 지금 화면의 그림을 old 에 뜬다. 뜰 것이 없으면 false
  function keep() {
    if (lost || !fits()) return false;
    old.setSize(avg.width, avg.height);
    renderer.setRenderTarget(old);
    blit.render(renderer);
    renderer.setRenderTarget(null);
    fadeAt = null;
    return true;
  }
  grade.render = (r, write, read) => {
    avg = shot ? fine : quick;
    const { width: w, height: h } = pic ?? (avg === fine ? canvas : read);
    avg.setSize(w, h);
    blit.material.uniforms.tDiffuse.value = avg.texture;
    grade.uniforms.part.value = 1 / (shot || 1); // 앞 장들 위에 이만큼 얹으면 늘 지금까지의 평균이다
    if (shot > 1) mat.blending = THREE.NormalBlending;
    r.autoClear = shot < 2; // 겹칠 때만 앞의 것을 남긴다 — 지우고 시작하면 큰 그림을 도로 읽어 들이지 않는다
    grade.renderToScreen = false;
    paint(r, avg, read);
    r.autoClear = true;
    mat.blending = THREE.NoBlending;
    grade.uniforms.part.value = 1;
    if (fadeAt != null && !pic) {
      const now = performance.now(), k = Math.min(1, (now - (fadeAt ||= now)) / 600);
      if (k < 1) lay(old, avg, 1 - k * k * (3 - 2 * k));
      else { fadeAt = null; old.setSize(1, 1); }
    }
    if (skin && !pic) return veil();
    r.setRenderTarget(pic);
    blit.render(r);
  };
  // 유리 한 장. 화면이 멈춰 있을 때 메뉴가 움직이면 장면은 그대로 두고 이것만 다시 그리고, 다 움직이면 다시 쉰다
  let veilRaf = 0, veilAt = 0;
  function veil() {
    const now = performance.now();
    skin.step(Math.min(0.05, (now - veilAt) / 1000));
    veilAt = now;
    if (pair) spread();
    glass.draw(avg.texture, width, height, skin, blit);
  }
  // 비교 그림들을 avg 에 제자리대로 깐다. 다음 그림을 담는 데도 avg 를 쓰니 유리를 그릴 때마다 다시 깐다
  function spread() {
    const k = canvas.width / width;
    avg = fine;
    avg.setSize(canvas.width, canvas.height);
    renderer.setRenderTarget(avg);
    renderer.setClearColor(new THREE.Color().setRGB(0.039, 0.063, 0.098)); // 아직 없는 그림의 자리(app.css 의 .half)
    renderer.clear();
    renderer.setClearColor(0);
    renderer.autoClear = false;
    for (const map of pair) {
      // 창을 끄는 동안에도 칸을 따라간다 — 새 크기의 그림이 올 때까지 비율은 그대로 두고 칸을 채운다(넘치는 데는 자른다)
      const { x, y, width: w, height: h } = (map === old.texture ? canvas : map.image).getBoundingClientRect(), at = [x * k, canvas.height - (y + h) * k, w * k, h * k], fill = Math.max(at[2] / map.image.width, at[3] / map.image.height), W = map.image.width * fill, H = map.image.height * fill;
      avg.scissor.set(...at);
      avg.scissorTest = true;
      avg.viewport.set(at[0] + (at[2] - W) / 2, at[1] + (at[3] - H) / 2, W, H);
      renderer.setRenderTarget(avg);
      blit.material.uniforms.tDiffuse.value = map;
      blit.render(renderer);
    }
    blit.material.uniforms.tDiffuse.value = avg.texture;
    avg.viewport.set(0, 0, canvas.width, canvas.height);
    avg.scissorTest = false;
    renderer.autoClear = true;
  }
  function dropPair() {
    for (const map of pair ?? []) if (map === old.texture) old.setSize(1, 1); else map.dispose();
  }
  function glaze() {
    if (!skin || raf || veilRaf || lost || !(shown || pair)) return;
    if (!pair && !fits()) return wake(); // 담아 둔 그림이 없다
    veilAt = performance.now();
    veilRaf = requestAnimationFrame(function again() {
      veilRaf = 0;
      if (!skin || raf || lost || !(shown || pair)) return;
      veil();
      if (skin.moving) veilRaf = requestAnimationFrame(again);
    });
  }
  // 후처리 셰이더는 여기서 한꺼번에 짓기 시작한다 — 처음 그릴 때 지으면 하나 짓고 기다리기를 되풀이해, 처음 여는 사람의 화면이 0.5초 굳는다
  const flat = new THREE.PlaneGeometry().deleteAttribute('normal'), passes = new THREE.Scene(); // 패스가 쓰는 판에는 법선이 없다(있으면 다른 셰이더가 된다)
  for (const p of [gtao, bloom]) for (const m of Object.values(p ?? {}).flat()) if (m?.isMaterial && m !== gtao?.normalMaterial) passes.add(new THREE.Mesh(flat, m));
  compileIn(composer.renderTarget1, passes);
  compileIn(avg, new THREE.Mesh(flat, grade.material));
  for (const to of [avg, null]) compileIn(to, new THREE.Mesh(flat, blit.material)); // 화면에 바로 그리는 것은 나가는 색 공간이 달라 셰이더도 다르다
  for (const m of glass.inner) compileIn(avg, new THREE.Mesh(flat, m));
  compileIn(null, new THREE.Mesh(flat, glass.outer));
  function compileIn(target, what, into) {
    const rt = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.compile(what, camera, into);
    renderer.setRenderTarget(rt);
  }
  // 한 장면이 쓸 셰이더를 모두 짓기 시작한다
  function compileAll(warm) {
    compileIn(composer.renderTarget2, warm);
    // 그릴 때만 갈아 끼우는 재질(그늘 패스의 법선 · 그림자의 깊이)은 위에서 빠진다 — 잠깐 끼워 짓고 되돌린다. 안 그러면 첫 프레임에 하나씩 지어져 0.9초가 굳는다
    if (gtao || renderer.shadowMap.enabled) {
      const own = new Map(), side = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide }; // three 의 그림자 굽기와 같은 면
      warm.traverse((o) => { if (o.isMesh) { own.set(o, o.material); if (gtao) o.material = gtao.normalMaterial; } });
      if (gtao) compileIn(composer.renderTarget2, warm);
      warm.fog = null; // 그림자는 안개 없이 굽는다
      const casters = Object.assign(new THREE.Group(), { children: [...own.keys()].filter((o) => o.castShadow && !Array.isArray(own.get(o))) }); // 그림자를 드리우는 것만 — 장면째 지으면 쓰지 않을 안개 없는 셰이더가 여덟 는다
      for (const o of casters.children) { const m = own.get(o); o.material = o.customDepthMaterial ?? Object.assign(new THREE.MeshDepthMaterial(), { map: m.map ?? null, alphaMap: m.alphaMap ?? null, alphaTest: m.alphaTest, side: m.shadowSide ?? side[m.side] }); }
      compileIn(composer.renderTarget2, casters, warm);
      for (const [o, m] of own) o.material = m;
    }
  }
  // 낮(장면의 day · setTime): 처음 부를 때 낮 재료를 만들고 그 셰이더를 다 지은 뒤에 갈아 끼운다 — 바꾸는 장에서 멈추지 않는다. host: 장면이 걸린 곳
  const ready = new WeakSet(), making = new WeakMap(); // 낮 셰이더를 지어 둔 장면 · 짓는 중인 장면(두 번 눌러도 한 번만 짓는다)
  const putTime = (h, host, t) => { h.setTime(h.time = t); host.environment = h.environment ?? null; renderer.shadowMap.enabled = !low || t === 'day'; }; // 휴대폰도 낮에는 해 그림자를 굽는다 — 내 자리가 해인지 그늘인지가 낮의 값어치다
  const readyDay = (h, host, gone) => making.get(h) ?? making.set(h, makeDay(h, host, gone).catch((e) => { making.delete(h); throw e; })).get(h); // 못 받았으면 잊는다 — 다시 부르면 다시 받는다
  async function makeDay(h, host, gone) { // gone(): 짓는 사이에 구장을 바꿨다 — 버려진 장면은 건드리지 않는다
    await h.day();
    if (gone()) return;
    let until = performance.now() + 3500; // 그리기 신호를 기다리는 끝 — 신호가 안 오는 기기에서 묶음마다 새로 기다리지 않게, 맡기는 동안과 그 뒤에 한 번씩만 정한다
    const seen = new Set(); // 낮에 끄는 것(등 · 빛무리 · 밤하늘)은 지을 것이 없다
    h.group.traverse((o) => { if (o.visible) seen.add(o); });
    putTime(h, host, 'day');
    // 재질마다 하나씩(깊이 셰이더가 갈리는 그림자 유무 · 인스턴스까지 가른다) 골라, 몇 개씩 나눠 짓고 아주 작은 대상에 미리 그린다 — 한꺼번에 맡기면 0.6초, 첫 장에서 0.3초가 굳는다
    const kinds = new Map(), lights = [], part = new THREE.Scene(), tiny = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: low ? 2 : 4 });
    h.group.traverse((o) => {
      if (o.isLight) { if (o.visible) lights.push(o); } else if (o.material && (o.visible || !seen.has(o))) kinds.set([o.material].flat().map((m) => m.uuid) + o.castShadow + !!o.isInstancedMesh, o);
    });
    const each = async (some, work) => {
      const all = [...kinds.values()];
      for (let i = 0; i < all.length; i += some) {
        const now = all.slice(i, i + some), was = now.map((o) => [o.visible, o.frustumCulled, o.count]);
        putTime(h, host, 'day');
        Object.assign(part, { children: [...now, ...lights], environment: host.environment, fog: scene.fog });
        for (const o of now) Object.assign(o, { visible: true, frustumCulled: false }, o.isInstancedMesh && { count: o.count || 1 });
        work();
        now.forEach((o, k) => Object.assign(o, { visible: was[k][0], frustumCulled: was[k][1] }, o.isInstancedMesh && { count: was[k][2] }));
        putTime(h, host, 'night');
        await drained(until);
        if (gone()) return;
      }
    };
    await each(2, () => compileAll(part));
    until = performance.now() + 5000; // 맡기는 데 오래 걸린 느린 기기도 여기서부터 셰이더를 기다린다 — 덜 지어진 것을 그리면 그만큼 굳는다
    while (!gone() && performance.now() < until && renderer.info.programs.some((p) => !p.isReady())) await new Promise((res) => setTimeout(res, 16));
    if (!gone()) await each(3, () => { renderer.setRenderTarget(tiny); renderer.render(part, camera); renderer.setRenderTarget(null); });
    part.children = [];
    tiny.dispose();
    if (!gone()) ready.add(h);
  }
  // 화면 톤: 지금 값(lk)이 목표(lkTo)를 따라간다
  const fogTo = new THREE.Color(NIGHT);
  let lk = null, lkTo = { ...LOOK0 }, toned = 'preview', tonedFrom = toned; // toned: 톤을 맞춘 모드와 그 앞 모드(날다가 되돌아 그 모드의 값에서 떠나지 않았으면 null)
  function setLook(instant, sec) {
    [tonedFrom, toned] = [anim && !anim.quiet ? null : toned, mode];
    lkTo = { ...LOOK0, ...(sc?.look?.(mode, !!instant, sec) ?? {}) };
    fogTo.set(lkTo.fog[0]);
    if (instant) lk = null;
  }
  // 나는 도중에 낮 · 밤이 바뀌었다: 장면이 섞던 값은 그대로 두고, 톤만 새 시간의 두 모드 사이에서 지금 비행만큼 온 값으로 옮긴다
  function retone() {
    lk = null;
    anim.k = anim.s ?? 0;
    for (const m of [tonedFrom, toned]) {
      lkTo = { ...LOOK0, ...sc.tone(m) };
      fogTo.set(lkTo.fog[0]);
      applyLook(0);
    }
  }
  function applyLook(dt) {
    // 카메라가 나는 동안은 톤도 그 걸음(anim.k)으로 옮긴다 — 시간으로만 섞으면 카메라가 눈높이를 떠나기도 전에 전체 보기의 노출·번짐이 먼저 와서 화면이 밝아졌다 어두워진다
    const k = !lk ? 1 : anim?.k ?? 1 - Math.exp(-dt * 5);
    const mix = (a, b) => a + (b - a) * k;
    lk ??= { bloom: [], tint: [], ao: [] };
    for (const key of ['exposure', 'contrast', 'saturation', 'vignette', 'grain', 'air']) lk[key] = mix(lk[key] ?? 0, lkTo[key]);
    for (let i = 0; i < 3; i++) { lk.bloom[i] = mix(lk.bloom[i] ?? 0, lkTo.bloom[i]); lk.tint[i] = mix(lk.tint[i] ?? 0, lkTo.tint[i]); }
    lk.fog = mix(lk.fog ?? 0, lkTo.fog[1]);
    lk.ao[0] = mix(lk.ao[0] ?? 0, lkTo.ao[0]);
    lk.ao[1] = mix(lk.ao[1] ?? lkTo.ao[1], lkTo.ao[1]);
    if (gtao) {
      gtao.enabled = lk.ao[0] > 0.01;
      gtao.blendIntensity = lk.ao[0];
      gtao.gtaoMaterial.uniforms.radius.value = lk.ao[1];
    }
    scene.fog.color.lerp(fogTo, k);
    [bloom.strength, bloom.radius, bloom.threshold] = lk.bloom;
    if (low) { bloom.radius *= 0.3; bloom.strength *= 0.8; } // 절반 해상도라 같은 반지름이 화면에서는 두 배로 퍼진다 — 좁혀서 high 와 같은 번짐 폭으로
    const u = grade.uniforms;
    u.exposure.value = lk.exposure; u.contrast.value = lk.contrast; u.saturation.value = lk.saturation;
    u.air.value = lk.air < 0.001 ? 0 : lk.air;
    composer.renderTarget2.resolveDepthBuffer = u.air.value > 0;
    u.vignette.value = lk.vignette; u.grain.value = lk.grain; u.tint.value.fromArray(lk.tint);
    u.seed.value = (u.seed.value + 7.31) % 100;
  }

  // ---- 이벤트 ----
  const handlers = {};
  const emit = (type, arg) => { for (const cb of handlers[type] ?? []) cb(arg); };

  // ---- 상태 ----
  let model = null, sc = null, buildId = 0, building = false, time = 'night';
  let mode = 'preview', payload = {};
  let view = null; // sc.view() 결과(section·seat)
  let look = null; // 눈높이 시야 {yaw0, pitch0, yaw, pitch}
  let aimed = 1; // 좌석 시선을 잡을 때의 화면 비율
  const orbit = { az: OVERVIEW0.azimuth, az0: OVERVIEW0.azimuth, el: OVERVIEW0.elevation, el0: OVERVIEW0.elevation, zoom: 1, lift: LIFT, fits: null, sx: null, sy: null, target: new THREE.Vector3() };
  let anim = null; // {from:{pos,target,fov}, t0, dur}
  const curTarget = new THREE.Vector3();
  const states = new Map();
  let hoverExt = null;
  const hoverPtr = { section: null, seat: null };
  let zone = null;
  let width = 1, height = 1;
  const insets = { left: 0, right: 0, top: 0, bottom: 0 };
  const shift = { x: 0, y: 0, tray: 0, snap: true }; // 화면을 옮기는 양(px, 오른쪽·아래가 +) — 지금 값. 전체 보기에서의 목표는 방위마다 orbit.sx · sy

  // ---- 카메라 자리 ----
  const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

  function orbitPose() {
    const d = ringAt(orbit.fits, orbit.az, 300) * orbit.zoom;
    const t = orbit.target;
    return {
      pos: new THREE.Vector3(t.x + d * Math.sin(orbit.az) * Math.cos(orbit.el), t.y + d * Math.sin(orbit.el), t.z + d * Math.cos(orbit.az) * Math.cos(orbit.el)),
      target: new THREE.Vector3(t.x, t.y - d * orbit.lift, t.z),
      fov: OVERVIEW_FOV,
    };
  }

  // 세로 화면에서 아래 판이 덮은 높이(px). 가로 화면은 0
  const tray = () => (width < height ? Math.min(insets.bottom, height * 0.9) : 0);
  const seatAspect = () => width / (height - tray());
  // 구역 보기에 넘기는 화면비 — 옆 패널이 덮고 남은 영역이 세로꼴이면 그 영역의 화면비(구역이 남은 폭에 들게 물러난다),
  // 아니면 화면 그대로(넓은 화면의 구역 크기는 장면이 화면 폭에 맞춰 둔 값). 세로 화면은 아래 판 위에 남은 네모의 화면비
  const sectionAspect = () => {
    const vis = Math.max(1, width - insets.left - insets.right) / (height - tray());
    return vis < 1 || tray() ? vis : camera.aspect;
  };

  function restPose() {
    if (!view) return orbitPose();
    if (!look) return { pos: v3(view.position), target: v3(view.target), fov: view.fov };
    const yaw = look.yaw0 + look.yaw, pitch = look.pitch0 + look.pitch;
    const pos = v3(view.position);
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    return { pos, target: pos.clone().addScaledVector(dir, 40), fov: view.fov };
  }

  // 전체 보기 거리: 구역 윤곽(좌석 면) 점이 모두 화면 폭 84%·위아래 HUD 줄 안에 드는 거리를 방위 16곳에서 구해 두고,
  // 도는 동안은 그 사이를 이어 쓴다(부채꼴 구장이 어느 방향에서도 화면을 고르게 채운다. 거리는 천천히 숨 쉬듯 바뀐다).
  // 덮인 자리(setInsets)가 있으면 윤곽의 가운데를 남은 네모의 가운데로 옮길 양도 방위마다 구한다 — 가운데가 구도 중심에서 벗어난 행사장은
  // 방위에 따라 화면에서 치우치는 쪽이 달라, 한 방위 값만 쓰면 돌릴 때 화면 밖으로 밀려난다
  const FITS = 16;
  function computeFit() {
    if (!model) return;
    const { min, max } = model.bounds;
    orbit.target.set((min[0] + max[0]) / 2, 0, (min[2] + max[2]) / 2);
    const corners = [];
    for (const s of model.sections) {
      // 윤곽이 긴 구역(야구장 좌석 띠)은 점을 건너뛰고, 꼭짓점 몇 개짜리(페스티벌 구역)는 다 쓴다
      for (let i = 0; i < s.outline.length; i += s.outline.length > 12 ? 3 : 1) {
        const [x, z] = s.outline[i];
        corners.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, s.center[1] * 1.5 + 2, z));
      }
    }
    // 좌석 면 밖으로 크게 솟거나 퍼지는 것도 화면 안에 넣는다(위 HUD 줄에는 걸쳐도 된다): 돔(장면과 같은 타원 단면), 페스티벌 행사장 테두리와 무대 꼭대기. 장면이 준 점(frame — 야구장의 광장 둘레)은 HUD 줄 밑에 깔려도 되고 화면 안에만 있으면 된다
    const extras = [];
    const g = model.geo;
    if (g?.dome) {
      const { rim, rimY, apexY } = g.dome;
      const cx = rim.reduce((a, p) => a + p[0], 0) / rim.length, cz = rim.reduce((a, p) => a + p[1], 0) / rim.length;
      for (const th of [0, 0.5, 1]) for (const [x, z] of rim) extras.push(new THREE.Vector3(cx + (x - cx) * Math.cos(th), rimY + (apexY - rimY) * Math.sin(th), cz + (z - cz) * Math.cos(th)));
    }
    if (model.kind === 'festival') {
      for (const [x, z] of g.ground.outline) extras.push(new THREE.Vector3(x, 0, z));
      for (const s of g.stages) extras.push(new THREE.Vector3(s.pos[0], s.height, s.pos[1]));
    }
    const given = sc?.overview?.(width / height) ?? {};
    const frame = (given.frame ?? []).map(([x, z]) => new THREE.Vector3(x, 0, z)); // HUD 줄에 덮여도 되지만 화면 밖으로 나가면 안 되는 것
    if (!corners.length) for (const x of [min[0], max[0]]) for (const z of [min[2], max[2]]) corners.push(new THREE.Vector3(x, 0, z));
    const cam = new THREE.PerspectiveCamera(OVERVIEW_FOV, width / height, 1, 1e5);
    const p = new THREE.Vector3();
    const ov = { ...OVERVIEW0, ...given };
    // 좌석 면 밖의 것(돔·행사장 테두리)이 들어갈 폭: 장면이 fill 을 줬으면 그 값, 아니면 화면 끝까지
    const xfill = given.fill ?? 0.97, ffill = given.xfill ?? 1;
    // 덮인 자리(setInsets)가 있으면 화면 가장자리 대신 남은 네모의 크기에 맞춘다
    const covered = insets.left + insets.right + insets.top + insets.bottom > 0;
    // 좁은 화면에서 바닥 시트를 열면 남는 띠가 화면 높이의 15% 쯤이다 — 작아지더라도 그 안에 넣는다
    const fw = Math.max(0.3, 1 - (insets.left + insets.right) / width), fh = Math.max(0.1, 1 - (insets.top + insets.bottom) / height);
    const box = (pts) => {
      const b = [Infinity, -Infinity, Infinity, -Infinity];
      for (const c of pts) { p.copy(c).project(cam); b[0] = Math.min(b[0], p.x); b[1] = Math.max(b[1], p.x); b[2] = Math.min(b[2], p.y); b[3] = Math.max(b[3], p.y); }
      return pts.length ? b : [0, 0, 0, 0];
    };
    // 사용자가 돌려 둔 각도는 두고, 기본 자리에 있던 것만 새 기본 자리로 옮긴다(가로·세로 화면이 바뀔 때)
    if (orbit.el === orbit.el0) orbit.el = ov.elevation;
    orbit.lift = ov.lift ?? LIFT;
    const azHome = orbit.az === orbit.az0;
    const EL0 = orbit.el0 = ov.elevation;
    const aim = (az, d) => {
      cam.position.set(orbit.target.x + d * Math.sin(az) * Math.cos(EL0), d * Math.sin(EL0), orbit.target.z + d * Math.cos(az) * Math.cos(EL0));
      cam.lookAt(orbit.target.x, -d * orbit.lift, orbit.target.z);
      cam.updateMatrixWorld();
    };
    orbit.fits = [];
    orbit.sx = [];
    orbit.sy = [];
    for (let k = 0; k < FITS; k++) {
      const az = (k / FITS) * Math.PI * 2;
      let lo = 10, hi = 5000;
      for (let i = 0; i < 24; i++) {
        const d = (lo + hi) / 2;
        aim(az, d);
        let ok;
        if (covered) {
          const a = box(corners), b = box(extras), c = box(frame);
          ok = a[1] - a[0] <= 2 * ov.fill * fw && a[3] - a[2] <= 1.62 * fh && b[1] - b[0] <= 2 * xfill * fw && b[3] - b[2] <= 1.8 * fh && c[1] - c[0] <= 2 * ffill * fw && c[3] - c[2] <= 1.94 * fh;
        } else {
          ok = corners.every((c) => { p.copy(c).project(cam); return Math.abs(p.x) <= ov.fill && p.y <= 0.8 && p.y >= -0.82; })
            && extras.every((c) => { p.copy(c).project(cam); return Math.abs(p.x) <= xfill && p.y <= 0.97 && p.y >= -0.82; })
            && frame.every((c) => { p.copy(c).project(cam); return Math.abs(p.x) <= ffill && Math.abs(p.y) <= 0.97; });
        }
        if (ok) hi = d; else lo = d;
      }
      orbit.fits.push(hi);
      aim(az, hi);
      const a = covered ? box(model.kind === 'festival' && extras.length ? extras : corners) : null; // 페스티벌은 행사장 테두리의 가운데
      orbit.sx.push(a ? ((insets.left - insets.right) / width - (a[0] + a[1]) / 2) * (width / 2) : 0);
      orbit.sy.push(a ? ((insets.top - insets.bottom) / height + (a[2] + a[3]) / 2) * (height / 2) : 0);
    }
    // 세로 화면의 페스티벌은 관객 쪽 반원(무대가 화면 위)에서 가장 가까이 설 수 있는 방위로 본다 — 긴 행사장이 세로로 눕는다.
    // 장면이 방위를 줬으면 그 값을 그대로 따른다
    orbit.az0 = ov.azimuth;
    if (model.kind === 'festival' && width < height && given.azimuth == null) {
      let best = Infinity;
      for (let k = 0; k < FITS; k++) {
        const az = (k / FITS) * Math.PI * 2;
        if (Math.cos(az) > 0 && orbit.fits[k] < best) { best = orbit.fits[k]; orbit.az0 = az; }
      }
    }
    if (azHome) orbit.az = orbit.az0;
  }

  // 방위 az 에서의 값 — 방위 16곳에서 구해 둔 f(전체 보기 거리 · 화면 옮김)의 이웃한 두 값을 부드럽게 잇는다
  function ringAt(f, az, none = 0) {
    if (!f?.length) return none;
    const u = (((az / (Math.PI * 2)) * FITS) % FITS + FITS) % FITS, i = Math.floor(u), w = u - i;
    const s = w * w * (3 - 2 * w);
    return f[i] * (1 - s) + f[(i + 1) % FITS] * s;
  }

  // north: 화면 위쪽이 가리킬 방위. 55도보다 가파르게 내려다볼 때 그대로 따르고(지도의 위쪽), 30도보다 얕으면 따르지 않는다 — 지평선이 기울어 보이면 안 된다. 없으면 똑바로 선 화면이다
  function applyPose(p, north) {
    camera.position.copy(p.pos);
    curTarget.copy(p.target);
    if (north != null) {
      const d = p.target.clone().sub(p.pos), at = Math.atan2(d.x, d.z), flat = Math.hypot(d.x, d.z);
      const up = at + around(at, north) * THREE.MathUtils.smoothstep(Math.atan2(-d.y, flat), 30 * D2R, 55 * D2R);
      camera.up.set(-d.y * Math.sin(up), flat, -d.y * Math.cos(up));
    }
    camera.lookAt(curTarget);
    camera.up.set(0, 1, 0);
    if (camera.fov !== p.fov) camera.fov = p.fov;
  }

  // 점의 크기는 three 가 화면 캔버스의 높이로 셈한다 — 구도를 그보다 작은 네모(아래 판 위 · still 의 캔버스)에 맞출 때는 그 몫(k)만큼 줄인다
  const sizeDots = (k) => sc?.group.traverse(({ material: m }) => { if (m?.isPointsMaterial) m.size = (m.userData.size ??= m.size) * k; });

  const facing = () => {
    const d = v3(view.target).sub(v3(view.position));
    return { yaw0: Math.atan2(d.x, d.z), pitch0: Math.atan2(d.y, Math.hypot(d.x, d.z)) };
  };

  // 화면 모양이 바뀌면(휴대폰을 돌리거나 폴더블을 접거나 아래 판이 오르내리면) 눈높이 시선을 그 모양에 맞춰 다시 잡는다(둘러보던 만큼은 그대로). 세로 화면은 비율마다 시선이 다르다 — 주소창이 접히는 작은 변화는 넘긴다
  function reaim() {
    if (!look || (mode !== 'seat' && width >= height)) return false;
    const a = mode === 'seat' ? seatAspect() : sectionAspect();
    if (Math.min(aimed, a) >= 1 || Math.abs(a / aimed - 1) <= 0.05) return false;
    view = sc.view(mode, payload, (aimed = a)) ?? view;
    Object.assign(look, facing());
    return true;
  }

  // 지금 모드의 카메라 자리를 정하고(못 정하면 한 단계씩 물러난다) 날아가거나 바로 옮긴다
  function enter(instant) {
    const wasNear = !!view, wasLook = !!look;
    view = null;
    look = null;
    if (mode === 'seat') {
      view = sc.view('seat', payload, (aimed = seatAspect()));
      if (!view) mode = 'section';
    }
    if (mode === 'section') {
      view = sc.view('section', payload, (aimed = sectionAspect()), 1 - (insets.left + insets.right) / width);
      if (!view) mode = 'overview';
    }
    if (view?.look) look = { ...facing(), yaw: 0, pitch: 0 };
    clearPointerHover();
    hoverAt ??= lastAt; // 포인터는 그대로여도 밑에 놓인 것이 바뀐다 — 카메라가 멈춘 프레임에 그 자리를 다시 집는다
    refreshHighlight();
    const from = { pos: camera.position.clone(), target: curTarget.clone(), fov: camera.fov, quat: camera.quaternion.clone() }, to = restPose(), dist = from.pos.distanceTo(to.pos);
    // 걸리는 시간은 먼 만큼(150m 에서 다 찬다), 도는 만큼(90° 에서 다 찬다) 길다: 옆자리 0.9초 · 좌석으로 2초 · 좌석에서 나올 때 1.5초 · 나머지 1.3초.
    // 구역 보기와 좌석 시야는 서로 마주 봐서 거리는 30m 라도 170° 를 돈다 — 거리로만 정하면 눈앞이 1초에 두 바퀴 가까운 빠르기로 돈다
    const far = clamp(Math.max(dist / 150, from.target.clone().sub(from.pos).angleTo(to.target.clone().sub(to.pos)) / (Math.PI / 2)), 0, 1);
    const dur = 850 + (look ? 1150 : wasLook ? 650 : 450) * far;
    setLook(instant || reducedMotion, dur / 1000);
    if (instant || reducedMotion) {
      anim = null;
      shift.snap = true;
      applyPose(restPose());
      emit('modechange', { mode, settled: true });
      return;
    }
    // 구역·좌석 사이는 서로 보이는 자리라 곧게 간다(솟아올랐다 내려오면 지붕을 뚫고 지나가 한 프레임이 하얗게 튄다)
    const turn = wasNear !== !!view && wasLook === !!look; // 전체 보기 ↔ 구역
    anim = { from, t0: performance.now(), dur, flat: wasNear && !!view, hook: wasLook !== !!look && !(wasNear && !!view) && Math.min(sc.hook ?? 90, dist), turn, cut: anim && !anim.quiet && (turn || anim.turn || anim.cut) }; // 나가다 바로 되돌아오는 짧은 비행은 돌아 나가는 것도 그만큼만
    emit('modechange', { mode, settled: false });
  }

  function refreshHighlight() {
    wake();
    if (sc) highlight();
  }

  function highlight() {
    // 좌석 상태 색은 구역 보기에서만 — 좌석 시야에서는 앞줄이 빛나는 타일로 시야를 가린다
    const open = mode === 'section' ? payload.sectionId ?? null : null;
    const ext = hoverExt?.sectionId ? hoverExt : null;
    sc.setHighlight({
      hover: hoverPtr.section ?? ext?.sectionId ?? null,
      open,
      seat: hoverPtr.seat ?? (ext && Number.isInteger(ext.row) && Number.isInteger(ext.seat) ? ext : null),
      zone,
      rest: !hoverPtr.section && !!ext, // 포인터가 아니라 앱이 걸어 둔 구역(고른 구역) — 장면은 나머지를 한 단 어둡게 해도 된다
    });
  }

  function clearPointerHover() {
    if (hoverPtr.section) emit('sectionhover', null);
    if (hoverPtr.seat) emit('seathover', null);
    hoverPtr.section = hoverPtr.seat = null;
    canvas.style.cursor = '';
  }

  // ---- 입력 ----
  canvas.style.touchAction = 'none';
  const raycaster = new THREE.Raycaster();
  const pointers = new Map();
  let press = null; // {x, y, moved}
  let pinch = 0;
  let hoverAt = null, lastAt = null; // 다음 프레임에 집을 화면 좌표, 포인터가 마지막으로 있던 자리(카메라가 움직인 뒤 다시 집는다)

  function rayAt(x, y) {
    const r = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
    return raycaster;
  }

  const interactive = () => sc && !anim && mode !== 'preview';

  function drag(dx, dy) {
    if (mode === 'overview') {
      orbit.az -= dx * 0.006;
      orbit.el = clamp(orbit.el + dy * 0.005, EL[0], EL[1]);
    } else if (look) {
      look.yaw = clamp(look.yaw + dx * 0.004, -YAW_MAX, YAW_MAX);
      look.pitch = clamp(look.pitch + dy * 0.004, PITCH[0], PITCH[1]);
    }
  }

  function zoomBy(f) {
    if (mode === 'overview') orbit.zoom = clamp(orbit.zoom * f, 0.42, 1.3);
  }

  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return; // 우클릭은 메뉴가 떠서 pointerup 이 안 올 수 있다 — 남으면 그 뒤 누름이 전부 끌기·두 손가락으로 읽힌다
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) press = { x: e.clientX, y: e.clientY, moved: false, button: e.button };
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
      if (press) press.moved = true;
    }
  }

  function onMove(e) {
    const p = pointers.get(e.pointerId);
    if (e.pointerType === 'mouse' || !p) hoverAt = lastAt = { x: e.clientX, y: e.clientY };
    if (shot && !p && performance.now() >= stillAt) return pickHover(); // 멈춘 화면 위를 지나갈 뿐이면 다듬은 그림을 그대로 둔다 — 가리킨 것이 바뀔 때만 refreshHighlight 가 깨운다. 이미 깨운 뒤(휠)면 카메라가 옮겨진 다음 프레임에 집는다
    wake();
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (!interactive()) return;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0 && d > 0) zoomBy(pinch / d);
      pinch = d;
      return;
    }
    if (press && !press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) >= DRAG) press.moved = true;
    if (press?.moved) drag(dx, dy);
  }

  function onUp(e) {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) {
      if (press && !press.moved && press.button === 0 && e.type !== 'pointercancel') click(e.clientX, e.clientY); // 취소된 터치는 누름이 아니다
      press = null;
    }
    if (pointers.size < 2) pinch = 0;
  }

  function onLeave(e) {
    if (e.pointerType === 'mouse' && !pointers.size) {
      hoverAt = lastAt = null;
      if (hoverPtr.section || hoverPtr.seat) { clearPointerHover(); refreshHighlight(); }
    }
  }

  function onWheel(e) {
    if (!interactive() || mode !== 'overview') return;
    e.preventDefault();
    wake();
    // deltaY 는 픽셀이 아닐 수 있다 — 파이어폭스 마우스 휠은 줄 단위(deltaMode 1), 드물게 쪽 단위(2)
    zoomBy(Math.exp(e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1) * 0.0012));
    hoverAt ??= lastAt;
  }

  function click(x, y) {
    if (!interactive()) return;
    const ray = rayAt(x, y);
    const open = payload.sectionId;
    if (mode === 'overview') {
      const id = sc.pickSection(ray);
      if (id) emit('sectionclick', { sectionId: id });
      return;
    }
    if (mode === 'section') {
      const seat = sc.pickSeat(ray, open);
      if (seat) return emit('seatclick', { sectionId: open, row: seat.row, seat: seat.seat });
      const id = sc.pickSection(ray);
      if (id && id !== open) return emit('sectionclick', { sectionId: id });
      const pt = sc.pickGround(ray, open);
      if (pt) emit('groundclick', { sectionId: open, point: pt });
    }
  }

  // 가리킨 것 — 프레임마다 한 번만 집는다
  function pickHover() {
    if (!hoverAt || !interactive()) return; // 카메라가 움직이는 동안에는 자리를 들고 있다가 멈춘 프레임에 집는다
    const at = hoverAt;
    hoverAt = null;
    if (press?.moved || mode === 'seat') return;
    camera.updateMatrixWorld(); // 이 프레임의 자세로 집는다(행렬은 그릴 때에야 갱신된다)
    const ray = rayAt(at.x, at.y);
    let seat = null, section = null;
    if (mode === 'section') {
      const s = sc.pickSeat(ray, payload.sectionId);
      if (s) seat = { sectionId: payload.sectionId, row: s.row, seat: s.seat };
    }
    if (!seat) {
      section = sc.pickSection(ray);
      if (mode === 'section' && section === payload.sectionId) section = null;
    }
    const sameSeat = seat && hoverPtr.seat && seat.row === hoverPtr.seat.row && seat.seat === hoverPtr.seat.seat;
    let changed = false;
    if (!sameSeat && (seat || hoverPtr.seat)) {
      hoverPtr.seat = seat;
      emit('seathover', seat);
      changed = true;
    }
    if (section !== hoverPtr.section) {
      hoverPtr.section = section;
      emit('sectionhover', section ? { sectionId: section } : null);
      changed = true;
    }
    if (changed) refreshHighlight();
    canvas.style.cursor = seat || section ? 'pointer' : '';
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  // ---- 크기·가시성·컨텍스트 ----
  // 큰 창에서는 그리는 화소가 2048² 을 넘지 않게 한 번 더 누른다(1440x900 은 1.5 그대로)
  const ratio = (w, h) => Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt((2048 * 2048) / (w * h)));
  function fit(w, h, pr) {
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    if (low) bloom.setSize((w * pr) / 2, (h * pr) / 2);
  }
  // 캔버스는 화면 화소 그대로(2 까지, 6백만 화소까지), 장면은 ratio 로 그려 다듬기(grade)에서 키운다. 멈추면 옮겨 찍은 장들이 캔버스 크기의 avg 에 제자리대로 쌓여 또렷해진다 — 멈출 때 새로 만드는 것은 없다
  const sharp = (w, h, pr) => (low ? pr : Math.max(pr, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(6e6 / (w * h)))));
  function resize() {
    const was = height;
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    // 화소 비율은 바뀔 수 있다(브라우저 확대·축소, 화소 밀도가 다른 모니터로 옮김) — 그때마다 다시 정한다
    const pr = ratio(width, height);
    if (pr !== renderer.getPixelRatio()) renderer.setPixelRatio(pr);
    renderer.setSize(width, height, false);
    const k = sharp(width, height, pr);
    if (k > pr) { // renderer 의 화소 비율은 장면의 것으로 둔다 — 점(PointsMaterial)의 크기가 그 값으로 정해진다
      canvas.width = Math.floor(width * k);
      canvas.height = Math.floor(height * k);
      renderer.setViewport(0, 0, canvas.width / pr, canvas.height / pr);
    }
    fit(width, height, pr);
    fine.setSize(canvas.width, canvas.height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    computeFit();
    if (reducedMotion || height !== was) shift.snap = true; // 옛 높이로 잰 판(tray)을 새 높이로 나누면 눕힌 휴대폰에서 확대값이 음수가 된다
    hoverAt ??= lastAt;
    // 구역 보기는 화면 폭에 맞춰 거리를 정하므로 다시 구한다
    if (sc && mode === 'section' && view && !look) {
      view = sc.view('section', payload, sectionAspect(), 1 - (insets.left + insets.right) / width) ?? view;
      if (!anim) applyPose(restPose());
    }
    if (sc && reaim() && !anim) applyPose(restPose());
  }
  // 크기를 바꾸면 캔버스가 지워진다. 이 알림은 그리기 차례가 지난 뒤에 와서 다음 장을 기다리면 빈 화면이 나간다 — 바로 한 장 그린다
  const moved = () => Math.max(1, canvas.clientWidth) !== width || Math.max(1, canvas.clientHeight) !== height;
  function refit() {
    resize();
    wake();
    if (pair) return veil(); // 비교 중에는 장면이 쉰다 — 새 크기의 그림이 올 때까지 있던 그림을 깐다
    if (!raf) return;
    stop();
    frame(performance.now());
  }
  const ro = new ResizeObserver(() => (moved() ? refit() : wake()));
  ro.observe(canvas);
  resize();
  // 창을 다른 모니터로 옮기면 크기는 그대로고 화소 밀도만 바뀐다 — 크기 관찰자가 안 울리니 밀도 질의로 듣는다(한 번 울리면 새 밀도로 다시 건다)
  let dprQuery = null;
  const onDpr = () => { watchDpr(); refit(); };
  const watchDpr = () => { dprQuery = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`); dprQuery.addEventListener('change', onDpr, { once: true }); };
  watchDpr();

  let raf = 0, last = performance.now(), lost = false, shown = true;
  // 멈추면 그리기를 끈다: 화면이 달라질 일이 생길 때마다 wake 를 부르고, 마지막 wake 나 움직임(비행 · 장면이 섞는 값 sc.busy · 화면 옮기기 shift)이 끝나고 SETTLE 이 지나면
  // 마지막 한 장을 다듬어 그리고 순환을 멈춘다. 저절로 움직이는 화면(페스티벌 · 도는 홈 미리보기)은 멈추지 않는다
  const SETTLE = 250;
  let stillAt = 0;
  function wake() {
    stillAt = performance.now() + SETTLE;
    start();
  }
  function start() {
    if (!raf && !lost && shown && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  const onVisibility = () => (document.hidden ? stop() : wake());
  document.addEventListener('visibilitychange', onVisibility);
  const onLost = (e) => {
    e.preventDefault();
    lost = true;
    cutOff();
    stop();
    emit('contextlost');
  };
  canvas.addEventListener('webglcontextlost', onLost);
  // 화면을 떠날 때(다른 주소·뒤로 가기) 그래픽 메모리를 놓는다 — 브라우저가 지나간 화면을 보관하면(bfcache) 3D 한 장 몫(1GB 안팎)이 남는다.
  // 보관됐다가 돌아오면(pageshow persisted) 이 무대는 쓸 수 없다 — 부르는 쪽이 새 무대를 짓는다. 가려진 탭은 위의 visibilitychange 가 그리기를 쉰다
  const onPageHide = () => stage.dispose();
  addEventListener('pagehide', onPageHide);

  // ---- 프레임 ----
  function frame(now) {
    if (moved()) resize(); // 끄는 동안에는 여기서 먼저 맞춰 한 장만 그린다
    if (anim || !sc || sc.busy || fadeAt != null || shift.late || model.kind === 'festival' || (mode === 'preview' && !reducedMotion)) stillAt = now + SETTLE;
    const still = now >= stillAt;
    shot = still ? shot + 1 : 0;
    raf = shot >= SHOTS ? 0 : requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 0, 0.1); // 깨운 직후의 프레임 시각은 깨운 때보다 조금 이를 수 있다
    last = now;
    if (sc && shot < 2) { // 겹치는 동안 장면의 시간은 멈춘다
      if (anim) {
        const e = clamp((now - anim.t0) / anim.dur, 0, 1), s = ease(e);
        const to = restPose(), f = anim.from;
        if (!anim.quiet) { anim.k = (s - (anim.s ?? 0)) / (1 - (anim.s ?? 0) || 1); anim.s = s; }
        const lift = (anim.flat ? sc.lift?.(f, to) ?? 0 : Math.min(40, f.pos.distanceTo(to.pos) * 0.22)) * Math.sin(Math.PI * s);
        let pos = f.pos.clone().lerp(to.pos, s).add(new THREE.Vector3(0, lift, 0));
        if (anim.hook) {
          // 좌석 ↔ 전체 보기: 좌석이 보는 쪽(그라운드)으로 먼저 나갔다가 오르내린다 — 곧게 가면 지붕을 뚫고 지나가 두 프레임이 까맣다
          const seat = look ? to : f, via = seat.pos.clone().addScaledVector(seat.target.clone().sub(seat.pos).setY(0).normalize(), anim.hook);
          pos = f.pos.clone().multiplyScalar((1 - s) ** 2).addScaledVector(via, 2 * (1 - s) * s).addScaledVector(to.pos, s * s);
        }
        let target = f.target.clone().lerp(to.target, s), north;
        if (anim.flat || anim.hook) {
          // 보는 방향을 각도로 돌린다 — 목표점을 곧게 이으면 스탠드를 보던 눈이 그라운드 쪽으로 두 프레임 만에 뒤집혀 화면 밝기가 계단처럼 튄다.
          // 갈고리 비행도 같다: 그라운드 안쪽으로 나간 카메라가 전체 보기의 목표점(구장 가운데 바닥) 바로 위를 지나며 잔디를 수직으로 내려다본다
          const a = f.target.clone().sub(f.pos), b = to.target.clone().sub(to.pos);
          const ya = Math.atan2(a.x, a.z), yb = Math.atan2(b.x, b.z), yaw = ya + around(ya, yb) * s;
          const pa = Math.atan2(a.y, Math.hypot(a.x, a.z)), pitch = pa + (Math.atan2(b.y, Math.hypot(b.x, b.z)) - pa) * s;
          const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
          // 갈고리 비행의 전체 보기 쪽 절반은 그 목표점(구장 가운데)을 바라보는 쪽으로 넘긴다 — 각도로만 돌리면 높이 오른 카메라가 구장을 화면 밖에 두고 그 너머 도시를 본다
          if (anim.hook) dir.lerp((look ? f : to).target.clone().sub(pos).normalize(), THREE.MathUtils.smoothstep(look ? 1 - s : s, ...(sc.hookTurn ?? (camera.aspect < 1 ? [0.25, 0.55] : [0.35, 0.75])))).normalize();
          target = dir.multiplyScalar(a.length() + (b.length() - a.length()) * s).add(pos);
        } else if (anim.turn && !anim.cut) {
          // 전체 보기 ↔ 구역: 홈 뒤쪽 구역은 카메라가 보는 점 바로 위를 지난다. 똑바로 세워 두면 발밑을 보는 순간 화면이 한두 장에 뒤집히니, 화면 위쪽의 방위를 따로 천천히 돌린다(구장을 내려다본 채 지도가 돈다).
          // 구역 쪽 끝에서는 눈을 드는 속도가 몰린다 — 구역을 보는 방향으로 조금(45%) 먼저 넘긴다. 양 끝에서는 두 방향이 같아 저절로 이어진다
          const a = f.target.clone().sub(f.pos), b = to.target.clone().sub(to.pos), ya = Math.atan2(a.x, a.z), near = view ? e : 1 - e;
          const w = THREE.MathUtils.smoothstep(near, 0.2, 0.85), dir = target.clone().sub(pos), len = dir.length();
          north = ya + around(ya, Math.atan2(b.x, b.z)) * (view ? w : 1 - w);
          target = dir.divideScalar(len).lerp((view ? b : a).normalize(), 0.45 * THREE.MathUtils.smoothstep(near, 0.5, 0.95)).setLength(len).add(pos);
        }
        if (anim.cut) applyPose(to);
        const end = camera.quaternion.clone();
        applyPose({ pos, target, fov: f.fov + (to.fov - f.fov) * s }, north);
        if (anim.cut) camera.quaternion.slerpQuaternions(f.quat, end, s); // 전체 보기 ↔ 구역의 비행을 끊거나 그 비행으로 끊으면 그때의 자세에서 도착 자세까지 곧장 돌린다 — 기운 채 끊겨도, 보는 점 바로 위를 지나도 튀지 않는다. 좌석을 오가던 비행끼리는 여기로 오지 않는다(곧장 돌리면 가는 도중에 화면이 20도쯤 기운다)
        if (e >= 1) {
          if (!anim.quiet) emit('modechange', { mode, settled: true });
          anim = null;
        }
      } else {
        // 저절로 도는 것은 홈 미리보기뿐이다. 전체 보기는 멈춰 있다
        if (mode === 'preview' && !reducedMotion) orbit.az += dt * 0.05;
        applyPose(restPose());
      }
      pickHover();
      sc.update(dt, now / 1000, !anim);
      if (sc.shadowDirty) { renderer.shadowMap.needsUpdate = true; sc.shadowDirty = false; }
    }
    // 안개는 보는 거리에 맞춰 옅게 — 세로 화면처럼 멀리 물러난 전체 보기가 안개에 묻히지 않는다
    if (shot < 2) applyLook(dt);
    scene.fog.density = Math.min(lk.fog, 0.45 / camera.position.distanceTo(curTarget));
    // 가까운 면: 눈높이 시야는 바짝, 멀리서는 깊이 정밀도를 위해 멀리
    camera.near = look && (!anim || anim.near) ? 0.1 : clamp(camera.position.distanceTo(curTarget) * 0.012, 0.1, 6);
    // 덮인 자리만큼 화면 옮기기 — 전체 보기·미리보기는 방위마다 구한 양, 구역 보기는 가로만 남은 폭의 가운데로
    // 세로 화면의 구역 보기 · 좌석 시야는 아래 판(tray) 위에 남은 네모가 그 구도의 화면 전체다 — 네모 가운데로 올리고 그 크기만큼 줄인다(zoom)
    const orbiting = mode === 'overview' || mode === 'preview', sk = shift.snap ? 1 : anim?.k ?? 1 - Math.exp(-dt * 6); // 나는 동안은 비행과 같은 걸음으로
    const dx = (orbiting ? ringAt(orbit.sx, orbit.az) : mode === 'section' ? (insets.left - insets.right) / 2 : 0) - shift.x, dy = (orbiting ? ringAt(orbit.sy, orbit.az) : -tray() / 2) - shift.y, dh = (orbiting ? 0 : tray()) - shift.tray;
    shift.x += dx * sk;
    shift.y += dy * sk;
    shift.tray += Math.abs(dh) < 0.1 ? dh : dh * sk;
    grade.uniforms.tray.value = shift.tray / height;
    if (camera.zoom !== 1 - shift.tray / height) sizeDots(camera.zoom = 1 - shift.tray / height);
    shift.late = Math.abs(dx) + Math.abs(dy) + Math.abs(dh) > 0.1; // 아직 옮기는 중
    shift.snap = false;
    grade.uniforms.back.value.set(0, 0);
    if (shot) nudge(width, height, renderer.getPixelRatio(), shift);
    else if (Math.abs(shift.x) + Math.abs(shift.y) > 0.25) camera.setViewOffset(width, height, -shift.x, -shift.y, width, height);
    else if (camera.view) camera.clearViewOffset();
    camera.updateProjectionMatrix();
    if (sc) compose(dt); // 첫 구장이 서기 전에는 그릴 것이 없다(기다리는 화면이 덮고 있다)
    if (shot < 2) emit('frame');
    if (!raf && skin?.moving) glaze();
  }
  function nudge(w, h, pr, { x, y }) {
    const j = (shot * 7 + 8) % SHOTS, at = (i) => ((i + 0.5) / SHOTS - 0.5) / pr; // 가운데 가까이에서 시작해 가로·세로를 고르게 한 번씩 — 다 더하면 치우침이 0
    camera.setViewOffset(w, h, at(j) - x, at((j * 3) % SHOTS) - y, w, h);
    if (shot > 1) grade.uniforms.back.value.set(-at(j) / w, at((j * 3) % SHOTS) / h); // 첫 장은 움직일 때처럼 부드럽게 읽는다 — 화소를 집은 한 장만 보이면 거칠게 튄다
  }
  function compose(dt) {
    composer.readBuffer = composer.renderTarget2; // 켜진 패스 수가 홀수면 두 대상이 프레임마다 뒤바뀐다 — 장면은 늘 다중표본 대상에
    composer.writeBuffer = composer.renderTarget1;
    sc.reflect?.(renderer, scene, camera);
    composer.render(dt);
  }
  start();

  // 맡긴 그리기가 다 끝날 때까지 기다린다(신호를 못 받으면 limit 까지)
  async function drained(limit) {
    const gl = renderer.getContext(), done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    do await new Promise((res) => setTimeout(res, 8)); while (done && performance.now() < limit && gl.getSyncParameter(done, gl.SYNC_STATUS) !== gl.SIGNALED);
    gl.deleteSync(done);
  }

  // ---- 다른 자리 한 장(still) ----
  // 화면의 캔버스에는 그리지 않는다 — 합성기를 잠깐 그 크기로 바꿔 따로 담고, 장면을 지금 보기로 돌려놓는 데까지 한 호흡(await 없이)에 한다
  let queue = Promise.resolve(), stillId = 0, cutOff;
  const cut = new Promise((res) => { cutOff = res; }); // 그래픽 연결이 끊기거나 무대를 치우면 풀린다 — 끊긴 뒤의 읽기는 끝내 안 풀릴 수 있다
  const viewAgain = () => view && (look ? sc.view(mode, payload, aimed) : sc.view('section', payload, sectionAspect(), 1 - (insets.left + insets.right) / width)); // 자리는 이미 안다 — 장면이 기억하는 것만 되돌린다
  async function drawStill(seat, el, live) {
    // 짓기 · 비행 · 늦게 오는 그림을 기다린다. 화면이 멈췄거나 가려져 update 가 안 돌 수 있으니 여기서도 돌린다(가려지면 비행은 남은 채 멈춰 있다)
    const idle = async () => {
      while (live() && (building || !sc || (anim && raf) || sc.busy)) {
        if (sc?.busy && !building && !(anim && raf)) sc.update(0.1, performance.now() / 1000);
        await new Promise((res) => setTimeout(res, 16));
      }
      return live();
    };
    if (!(await idle())) return false;
    // 좌석 시야에만 쓰는 그림(표면 결 · 선수)을 아직 안 받았으면 여기서 받는다
    if (!sc.view('seat', seat, 1)) return false;
    viewAgain();
    const w = el.clientWidth, h = el.clientHeight;
    if (!(await idle()) || !w || !h) return false;
    const pr = ratio(w, h), k = sharp(w, h, pr), W = Math.floor(w * k), H = Math.floor(h * k), out = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false }), px = new Uint8ClampedArray(W * H * 4);
    const cam = camera.clone(), was = { shot, lk, lkTo, seed: grade.uniforms.seed.value, fog: scene.fog.color.clone(), fogTo: fogTo.clone(), density: scene.fog.density };
    try {
      const v = sc.view('seat', seat, w / h);
      sc.setHighlight({ hover: null, open: null, seat: null, zone, rest: false });
      lk = null;
      lkTo = { ...LOOK0, ...sc.look('seat', true) };
      fogTo.set(lkTo.fog[0]);
      sc.update(1, performance.now() / 1000); // 바로 옮긴 뒤의 첫 update 는 섞는 값을 모두 목표로 보낸다
      applyLook(0);
      renderer.shadowMap.needsUpdate = true;
      Object.assign(camera, { fov: v.fov, aspect: w / h, near: 0.1, zoom: 1 });
      grade.uniforms.tray.value = 0;
      camera.position.set(...v.position);
      camera.lookAt(...v.target);
      scene.fog.density = Math.min(lk.fog, 0.45 / 40); // 40: 눈높이 시야의 목표점 거리(restPose)
      fit(w, h, pr);
      sizeDots((h * pr) / (height * renderer.getPixelRatio()));
      pic = out;
      for (shot = 1; shot <= SHOTS; shot++) { nudge(w, h, pr, { x: 0, y: 0 }); compose(0); }
      renderer.setRenderTarget(null);
    } finally {
      pic = null;
      fit(width, height, renderer.getPixelRatio());
      camera.copy(cam);
      sizeDots(camera.zoom);
      grade.uniforms.tray.value = 1 - camera.zoom;
      viewAgain();
      highlight();
      sc.look(mode, true);
      sc.update(1, performance.now() / 1000);
      ({ shot, lk, lkTo } = was);
      fogTo.copy(was.fogTo);
      scene.fog.color.copy(was.fog);
      scene.fog.density = was.density;
      applyLook(0);
      grade.uniforms.seed.value = was.seed;
      if (raf) wake(); // 겹치던 중이었으면 그 평균(avg)을 여기서 썼다 — 처음부터 다시 겹친다
    }
    try { if (live()) await Promise.race([renderer.readRenderTargetPixelsAsync(out, 0, 0, W, H, px).then(() => {}), cut]); } // 결과(px)는 비운다 — cut 이 무대만큼 오래 살아 겨룬 결과를 다 붙든다
    finally { out.dispose(); }
    if (!live()) return false;
    const img = new ImageData(W, H);
    for (let y = 0; y < H; y++) img.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); // GL 은 아래 줄부터 준다
    Object.assign(el, { width: W, height: H }).getContext('2d').putImageData(img, 0, 0);
    return true;
  }

  // ---- 공개 메서드 ----
  const stage = {
    async setVenue(next, { signage } = {}) {
      const id = ++buildId;
      building = true;
      states.clear();
      emit('progress', 0);
      const build = next.kind === 'festival' ? buildFestival : buildBallpark;
      let built;
      try {
        built = await build(next, {
          quality,
          reducedMotion,
          signage: signage ?? { title: next.data?.name ?? '', lines: [] },
          step: async (r) => {
            if (id !== buildId) return false;
            emit('progress', Math.min(0.95, r));
            await new Promise((res) => setTimeout(res, 0));
            return id === buildId;
          },
        });
      } catch (err) {
        if (id === buildId) building = false;
        throw err;
      }
      if (!built) return;
      if (id !== buildId) { built.dispose(); return; }
      // 데우기: 새 장면의 셰이더를 첫 프레임 전에 전부 짓고(안 보이는 재질까지) 한 번씩 써 둔다. 안 그러면 처음 그려지는 재질(구역 강조·좌석 표시)이
      // 첫 조작의 프레임에서 지어지는데, 그때 GPU 에 되묻는 호출(유니폼·속성 자리)이 밀린 그리기가 다 끝나기를 기다려 화면이 몇 초 멈춘다.
      // 그려질 때와 같은 조건(합성기 대상 · 안개 · 환경 그림)의 빈 장면에 걸어 짓는다. 앞 구장을 버리기 전이라 두 구장이 같이 쓰는 셰이더는 다시 짓지 않는다.
      // 되묻기는 한 번에 몰아서 한다 — 첫 하나만 밀린 그리기를 기다리고(30~40ms) 나머지는 바로 끝난다(사이사이 쉬면 하나하나가 새 프레임을 기다려 0.5초가 는다)
      const warm = Object.assign(new THREE.Scene(), { background: scene.background, fog: scene.fog, environment: built.environment ?? null });
      warm.add(built.group);
      compileAll(warm);
      // 셰이더가 다 지어져도 처음 그릴 때 그래픽 쪽 준비가 재질마다 또 든다(몰리면 0.2초). 아주 작은 대상에 조금씩 미리 그리고, 다 그려졌는지 보고 다음으로 간다(기다리지 않고 넣으면 밀려서 똑같이 몰린다)
      const all = [], lit = [], some = sc ? 4 : 24; // 첫 구장은 기다리는 화면이 덮고 있으니 크게 나눠 빨리 끝낸다
      warm.traverse((o) => { if (o.isLight) lit.push([o, o.intensity]); else all.push([o, o.visible, o.frustumCulled, o.count]); });
      const drawn = all.map(([o]) => o).filter((o) => o.isMesh || o.isPoints || o.isLine || o.isSprite);
      const put = (on) => { for (const [o, visible, culled, count] of all) Object.assign(o, on ? { visible: !drawn.includes(o), frustumCulled: false } : { visible, frustumCulled: culled }, o.isInstancedMesh && { count: on ? count || 1 : count }); };
      const tiny = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: low ? 2 : 4 });
      warm.fog = scene.fog;
      put(true);
      const paint = async (now, limit) => {
        for (const o of now) o.visible = true;
        renderer.setRenderTarget(tiny);
        renderer.render(warm, camera);
        renderer.setRenderTarget(null);
        for (const o of now) o.visible = false;
        await drained(limit);
      };
      // 처음 여는 사람은 셰이더를 GPU 쪽에서 새로 짓느라 0.4~3초가 든다. 다 지어질 때까지 앞 구장을 그리며 기다린다(3초까지만 — 그 뒤로는 되묻기가 기다린다)
      // 첫 구장은 그동안 다 지어진 것부터 그려 둔다 — 짓기와 그래픽 쪽 준비가 겹쳐 기다림이 준다(앞 구장이 움직이고 있을 때 그러면 되묻기마다 그 프레임을 기다린다)
      const until = performance.now() + 3000, isBuilt = (o) => [o.material].flat().every((m) => renderer.properties.get(m).currentProgram?.isReady() ?? true);
      let left = drawn;
      do {
        const now = sc ? [] : left.filter(isBuilt).slice(0, some);
        left = left.filter((o) => !now.includes(o));
        await (now.length ? paint(now, until) : new Promise((res) => setTimeout(res, 16)));
      } while (id === buildId && performance.now() < until && renderer.info.programs.some((p) => !p.isReady()));
      if (id === buildId) for (const p of renderer.info.programs) p.getUniforms();
      const limit = sc ? performance.now() + 3000 : until + 1500; // 다 그렸다는 신호가 안 오는 기기에서는 여기까지만 기다린다(묶음마다 두면 구장 바꾸기가 9초로 는다). 첫 구장은 위에서 이미 기다린 몫을 뺀다
      for (let i = 0; i < left.length && id === buildId; i += some) await paint(left.slice(i, i + some), limit);
      put(false);
      for (const [l, v] of lit) l.intensity = v; // 페스티벌은 바닥을 그릴 때 카메라 높이로 달빛과 스포트를 정한다 — 두면 첫 장이 조명 없이 나온다
      tiny.dispose();
      warm.fog = scene.fog;
      await new Promise((res) => setTimeout(res, 0)); // 여기까지와 장면 바꾸기(첫 프레임에 버퍼를 올린다)를 다른 프레임으로 나눈다
      if (time === 'day' && built.day) await readyDay(built, warm, () => id !== buildId).catch((e) => { console.warn(e); if (id === buildId) time = 'night'; }); // 낮을 못 받아도 구장은 밤으로 연다
      if (id !== buildId) { built.dispose(); return; }
      building = false;
      const first = !sc;
      if (sc) {
        scene.remove(sc.group);
        sc.dispose();
      }
      sc = built;
      fadeAt = null; // 앞 구장에서 넘기다 만 것은 버린다
      model = next;
      scene.add(sc.group);
      if (camera.zoom !== 1) sizeDots(camera.zoom);
      if (sc.day) putTime(sc, scene, ready.has(sc) ? time : 'night');
      else { scene.environment = sc.environment ?? null; renderer.shadowMap.enabled = !low; }
      grade.uniforms.lamps.value.forEach((v, i) => { const l = sc.air?.[i]; if (l) v.set(...l); else v.w = 0; });
      // 빛 수만 먼저 채워 둔다 — render 는 그림자 굽기가 빛 정리보다 앞이라, 이것이 없으면 첫 굽기의 깊이 셰이더가 앞 구장의 빛 수로 지어졌다가 다음 굽기에서 다시 지어진다
      renderer.compile(new THREE.Group(), camera, scene);
      hoverPtr.section = hoverPtr.seat = null;
      computeFit();
      Object.assign(orbit, { az: orbit.az0, el: orbit.el0, zoom: 1 });
      enter(true);
      for (const [sid, st] of states) sc.setSeatStates(sid, st);
      document.fonts?.ready.then(wake); // 글꼴이 늦게 실리면 장면이 전광판을 다시 그린다
      // 첫 구장의 첫 장에는 그림자 · 그늘 · 후처리의 그래픽 쪽 준비가 몰린다(0.2초). 그 한 장이 다 그려진 뒤에 알려, 기다리는 화면이 걷힌 다음에 멈추지 않게 한다
      if (first) {
        await new Promise((res) => { const off = stage.on('frame', () => { off(); res(); }); setTimeout(res, 1000); }); // 숨은 탭에서는 장이 안 그려진다 — 1초까지만
        await drained(performance.now() + 1000);
        if (id !== buildId) return;
      }
      emit('progress', 1);
      emit('ready');
    },

    setMode(m, p = {}) {
      if (!MODES.includes(m)) return;
      mode = m;
      payload = { ...p };
      // 짓는 중이면 기억만 했다가 다 지으면 바로 그 자리로 간다
      if (sc && !building) enter(false);
    },

    // 낮 · 밤(약속은 파일 머리의 '낮과 밤')
    get time() { return time; },
    async setTime(t) {
      time = t === 'day' ? 'day' : 'night';
      const h = sc;
      if (!h?.day || building) return; // 짓는 중이면 setVenue 가 time 을 읽는다
      if (time === 'day') await readyDay(h, scene, () => h !== sc).catch((e) => { if (h === sc) { time = 'night'; putTime(h, scene, time); } throw e; });
      if (h !== sc || (time === 'day' && !ready.has(h))) return;
      const was = h.time;
      putTime(h, scene, time);
      if (was !== time) crossfade();
      if (anim && !anim.quiet && tonedFrom) retone(); else setLook(true);
      wake();
    },

    // 자리 비교: 그 자리의 처음 시선을 2D 캔버스 el 의 화면 크기에 맞춰 그려 담는다(지금 낮 · 밤, 멈춘 좌석 시야와 같은 화질). 지금 화면은 그대로다.
    // 겹쳐 부르면 차례로 돈다. 다 담으면 true, 그 사이 구장이 바뀌거나 still(null) 로 거두었으면(그런 자리가 없어도) false
    still(seat, el) {
      if (!seat) { stillId++; return Promise.resolve(false); }
      const id = stillId, venue = buildId, live = () => id === stillId && venue === buildId && !lost && !renderer.getContext().isContextLost(); // 끊겼다는 알림은 늦게 온다
      const done = queue.then(() => drawStill(seat, el, live)).catch((e) => { if (live()) throw e; return false; });
      queue = done.catch(() => {});
      return done;
    },

    setSeatStates(sectionId, arr) {
      states.set(sectionId, arr);
      wake();
      if (!building) sc?.setSeatStates(sectionId, arr);
    },

    setHover(h) {
      hoverExt = h ?? null;
      refreshHighlight();
    },

    setZoneFilter(z) {
      zone = z ?? null;
      refreshHighlight();
    },

    setSignage(s) {
      wake();
      sc?.setSignage(s);
    },

    setInsets({ left = 0, right = 0, top = 0, bottom = 0 } = {}) {
      const next = { left, right, top, bottom };
      for (const k in next) next[k] = Math.max(0, Number(next[k]) || 0);
      if (Object.keys(next).every((k) => next[k] === insets[k])) return;
      Object.assign(insets, next);
      wake();
      if (!sc) return; // 아직 장면이 없으면 기억만 — setVenue 가 구도를 잡을 때 쓴다
      const from = { pos: camera.position.clone(), target: curTarget.clone(), fov: camera.fov };
      computeFit();
      hoverAt ??= lastAt; // 구도가 바뀌면 포인터 밑의 구역도 바뀐다
      // 구역 보기는 보이는 폭에 맞춰 거리를 다시 구한다(패널은 구역에 들어간 뒤에 열린다)
      if (mode === 'section' && view && !look) view = sc.view('section', payload, sectionAspect(), 1 - (insets.left + insets.right) / width) ?? view;
      const turned = reaim();
      // 거리가 바뀌므로 전체 보기·구역 보기에 서 있을 때는 부드럽게 옮겨 간다(날고 있으면 그 비행이 새 자리로 간다). 눈높이 시야는 시선이 바뀔 때만
      if (!anim && (!look || turned) && !reducedMotion) anim = { from, t0: performance.now(), dur: 500, quiet: true, near: !!look };
      if (reducedMotion) shift.snap = true;
    },

    project([x, y, z]) {
      const v = new THREE.Vector3(x, y, z).project(camera);
      const front = new THREE.Vector3(x, y, z).sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3())) > 0;
      return {
        x: ((v.x + 1) / 2) * width,
        y: ((1 - v.y) / 2) * height,
        visible: front && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1,
      };
    },

    resetLook() {
      if (!sc || (anim && !anim.quiet)) return; // 모드를 바꾸며 나는 중에는 끌리지 않으니 시선이 이미 제자리다 — 가던 비행을 그대로 둔다
      wake();
      const from = { pos: camera.position.clone(), target: curTarget.clone(), fov: camera.fov };
      if (look) look.yaw = look.pitch = 0;
      else if (mode === 'overview' || mode === 'preview') Object.assign(orbit, { az: orbit.az0, el: orbit.el0, zoom: 1 });
      if (anim) tonedFrom = null;
      if (!reducedMotion) anim = { from, t0: performance.now(), dur: 700, quiet: true };
    },

    on(type, cb) {
      (handlers[type] ??= new Set()).add(cb);
      return () => handlers[type]?.delete(cb); // 떠날 때(pagehide) 이미 정리돼 handlers 가 비었어도 끊기는 조용히 넘어간다
    },

    setShown(on) {
      if (on === shown) return;
      shown = on;
      if (on) wake(); else stop();
    },

    // 유리 메뉴: 켜면(ui/glass.js 의 createSkin) 장마다 자리를 재어 얹고, null 이면 걷는다. glaze 는 메뉴의 모양이 바뀌었다는 알림 — 멈춘 화면이면 유리만 다시 그린다
    setGlass(next) { skin = next; wake(); },
    glaze,
    // 자리 비교: 장면 대신 2D 캔버스들(still 이 담은 것)을 화면에 놓인 자리대로 깔고 그 위에 유리를 얹는다. false 면 아직 담는 중 — 지금 장면(이미 깐 것이 있으면 그것)을 붙들어 둔다. 빈 목록은 다 못 담은 것이라 어두운 바탕만 남는다. null 이면 장면으로 돌아간다
    setPair(list) {
      if (list === false) {
        if (!pair && keep()) pair = [old.texture];
        return glaze();
      }
      dropPair();
      pair = list?.map((el) => Object.assign(new THREE.CanvasTexture(el), { minFilter: THREE.LinearFilter, generateMipmaps: false })) ?? null;
      glaze();
    },

    wake, // 앱이 프레임에 맞춰 옮기는 것(떠 있는 라벨)을 바꿨을 때

    dispose() {
      buildId++;
      stop();
      lost = true; // 늦게 온 wake(글꼴)가 정리한 무대를 다시 돌리지 않게
      cutOff();
      ro.disconnect();
      dprQuery.removeEventListener('change', onDpr);
      document.removeEventListener('visibilitychange', onVisibility);
      removeEventListener('pagehide', onPageHide);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
      // GPU 정리는 컨텍스트를 잃었거나(브라우저·드라이버에 따라 gl 호출이 던진다) 두 번 불려도 예외를 밖으로 내지 않는다
      const quiet = (fn) => { try { fn(); } catch { /* 잃은 컨텍스트의 자원은 이미 사라졌다 */ } };
      scene.environment = null;
      if (sc) {
        scene.remove(sc.group);
        quiet(() => sc.dispose());
        sc = null;
      }
      quiet(() => gtao?.dispose());
      quiet(() => bloom.dispose());
      quiet(() => grade.dispose());
      quiet(() => { glass.dispose(); dropPair(); });
      quiet(() => { quick.dispose(); fine.dispose(); old.dispose(); blit.material.dispose(); blit.dispose(); });
      quiet(() => composer.dispose());
      quiet(() => renderer.dispose());
      quiet(() => renderer.forceContextLoss()); // 컨텍스트를 버려야 그래픽 메모리가 바로 풀린다(위 정리만으로는 캔버스가 쥐고 있다)
      for (const k of Object.keys(handlers)) delete handlers[k];
    },

    // 디버그용(stage-dev.html). 앱은 쓰지 않는다
    renderer, scene, camera,
    get state() { return { mode, payload, settled: !anim, venue: model?.id ?? null }; },
  };
  return stage;
}
