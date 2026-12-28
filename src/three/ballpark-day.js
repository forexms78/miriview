// 낮(4월 중순 오후 2시의 해) — 처음 낮을 부를 때만 받아 만든다. 밤 장면의 메시는 그대로 두고 재질 · 빛 · 하늘만 갈아 끼운다.
// 밤 재질은 등 빛에 맞춘 식이라 손대지 않고, 여기서 낮 재질을 따로 짓는다. 빛은 셋이다: 해(방향광 하나, 그림자 지도 둘) · 하늘(자리마다 보이는 만큼) · 햇빛 받은 바닥의 되쏨.
// 밝기의 눈금: 해를 마주 본 흰 면이 1. 하늘 · 안개 · 유리의 반사도 같은 눈금이다
import * as THREE from 'three';
import { canvas2d, random, texture } from './util.js';
import { wearConc, wearSeat } from './surface.js';

const D2R = Math.PI / 180, { smoothstep, clamp } = THREE.MathUtils;
// 구장 자리 [북위, 동경, 홈에서 가운데 담장을 보는 방위(북에서 시계 방향)] — OpenStreetMap(© OpenStreetMap contributors, ODbL)의 내야 · 그라운드 윤곽의 대칭축. 오차 2도 안팎
// 사직은 지도에 그라운드가 없고 대구는 윤곽이 거칠어, 위성 사진(Esri World Imagery)의 홈 · 파울선 · 내야 끝에서 쟀다. 오차 3도 안팎
const SITE = {
  jamsil: [37.5123, 127.072, 196], munhak: [37.437, 126.6933, 175.5], suwon: [37.2997, 127.0097, 171], daejeon: [36.3162, 127.4314, 110.5],
  daegu: [35.8411, 128.6815, 53], gwangju: [35.1681, 126.889, 56], sajik: [35.194, 129.0615, 166], changwon: [35.2225, 128.5823, 134.5],
};
// 해가 있는 쪽(장면 좌표의 단위 벡터): 4월 15일 14:00 한국 표준시
export function sunOf([lat, lon, out], day = 105, clock = 14) {
  const b = ((day - 81) * 2 * Math.PI) / 364, eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b); // 균시차(분)
  const dec = 23.45 * D2R * Math.sin(((284 + day) * 2 * Math.PI) / 365), hour = (clock - 12 + (lon - 135) / 15 + eot / 60) * 15 * D2R, L = lat * D2R;
  const y = Math.sin(L) * Math.sin(dec) + Math.cos(L) * Math.cos(dec) * Math.cos(hour);
  const north = Math.cos(L) * Math.sin(dec) - Math.sin(L) * Math.cos(dec) * Math.cos(hour), east = -Math.cos(dec) * Math.sin(hour);
  const f = out * D2R; // 장면의 -z 가 out 쪽, +x 는 거기서 오른쪽
  return [east * Math.cos(f) - north * Math.sin(f), y, -(north * Math.cos(f) + east * Math.sin(f))];
}

const LOOKS = {
  overview: { exposure: 1.5, bloom: [0.12, 0.5, 2.4], fog: ['#c3cdd6', 0.00006], contrast: 1.26, saturation: 1.08, vignette: 0.1, grain: 0.01, ao: [0.9, 3] },
  section: { exposure: 1.62, bloom: [0.1, 0.5, 2.4], fog: ['#c3cdd6', 0.0006], contrast: 1.12, saturation: 1.06, vignette: 0.14, grain: 0.01, ao: [1, 1.2] },
  seat: { exposure: 1.62, bloom: [0.1, 0.5, 2.4], fog: ['#c3cdd6', 0.0006], contrast: 1.12, saturation: 1.08, vignette: 0.12, grain: 0.01, ao: [1, 1.8] },
};
const SUN = [1.14, 1.04, 0.87]; // 해의 색(밝기는 눈금의 1)
const SKY = [0.155, 0.215, 0.315], BOUNCE = [0.165, 0.155, 0.125], UNDER = [0.46, 0.475, 0.47]; // 하늘 전체가 위를 보는 면에 주는 빛 · 햇빛 받은 잔디와 스탠드가 되쏘는 빛 · 지붕 그늘을 채우는 빛
const v3 = (a) => `vec3(${a.map((x) => x.toFixed(4)).join(', ')})`;

// 해 하나에 그림자 지도 둘: 0 은 구장 전체, 1 은 내 자리 둘레(그 안에서는 이것만 읽는다 — 의자가 의자에 드리우는 그늘이 4cm 칸으로 선다)
const chunk = THREE.ShaderChunk.lights_fragment_begin, from = chunk.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), to = chunk.indexOf('#endif', chunk.indexOf('#pragma unroll_loop_end', from)) + 6;
const LIGHT = `${chunk.slice(0, from)}
#if NUM_DIR_LIGHTS > 0
getDirectionalLightInfo( directionalLights[ 0 ], directLight );
float sunK = 1.0;
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
if ( receiveShadow ) {
  vec2 inBox = abs( vDirectionalShadowCoord[ 1 ].xy - 0.5 );
  float nearK = 1.0 - smoothstep( 0.45, 0.49, max( inBox.x, inBox.y ) );
  if ( nearK < 1.0 ) sunK = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, 1.0, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
  if ( nearK > 0.0 ) sunK = mix( sunK, getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, 1.0, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] ), nearK );
}
#endif
directLight.color *= sunK;
RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
${chunk.slice(to)}
#if defined( RE_IndirectDiffuse )
{
  vec3 wn = inverseTransformDirection( geometryNormal, viewMatrix );
  vec2 seen = texture( uVis, ( vDayP + wn * 1.2 - uVisAt.xyz ) * uVisSize ).rg;
  dayVis = seen.r;
  float up = 0.5 + 0.5 * wn.y;
  // 지붕 그늘: 트인 앞쪽의 하늘과 볕 받은 운동장이 옆에서 들어와 채운다 — 지붕이 해를 가린 자리에만(볕 자리의 등진 면은 그대로). 윗면과 운동장을 보는 면이 더 받고, 깊은 구멍은 어둡다
  float under = seen.g * ( 1.0 - sunK * smoothstep( 0.0, 0.3, dot( wn, uSun ) ) ) * smoothstep( 0.0, 0.3, dayVis ) * ( 0.6 + 0.3 * up + 0.2 * dot( wn.xz, normalize( uVisAt.xz + 0.5 / uVisSize.xz - vDayP.xz ) ) );
  irradiance = PI * ( ${v3(UNDER)} * under + ${v3(SKY)} * dayVis * ( 0.25 + 0.75 * up ) + ${v3(BOUNCE)} * ( 1.0 - 0.75 * up ) * ( 0.35 + 0.65 * dayVis ) + vec3( 0.012, 0.013, 0.013 ) );
}
#endif`;

const rest = () => new Promise((r) => setTimeout(r, 20)); // 한 장 그릴 틈 — 한 번에 다 지으면 0.3초 굳는다
export async function buildDay({ model, group, low, center, radius, surf, U, SEAT, lids, lidAt, lidTop, LID, LN, roles, dayU, mesher, beyond, cars, blocks, town, roofRet, night }) {
  const owned = [], own = (x) => { owned.push(x); return x; }, sunV = new THREE.Vector3(...sunOf(SITE[model.id] ?? SITE.jamsil));
  const extra = new THREE.Group(); // 낮에만 있는 것: 해 · 하늘 · 차
  const surfU = surf && { ...surf.u, uSurf: { get value() { return Math.min(0.5, surf.u.uSurf.value); } } }; // 얼룩은 밤의 절반만 — 볕 아래서는 바닥보다 얼룩이 먼저 보인다

  // ---- 하늘이 보이는 만큼(r): 4m 칸마다 스무 방향 가운데 지붕과 위층에 가린 몫 · 지붕 그늘(g): 그 지붕이 해를 가린 몫 ----
  const C = 4, VN = Math.ceil((LN * LID) / C), VH = Math.max(2, Math.ceil((lidTop + 8) / C)), vis = new Uint8Array(VN * VN * VH * 2);
  for (let i = 0; i < vis.length; i += 2) vis[i] = 255;
  const seen = (x, y, z, d) => { let see = 1; for (const { y: Y, grid } of lids) if (Y > y + 0.5) { const t = (Y - y) / d[1]; see *= 1 - lidAt(grid, x + d[0] * t, z + d[2] * t); } return see; }, toSun = sunV.toArray();
  const dirs = Array.from({ length: 20 }, (_, i) => { const y = 0.12 + (0.86 * (i + 0.5)) / 20, a = i * 2.39996, r = Math.sqrt(1 - y * y); return [r * Math.cos(a), y, r * Math.sin(a)]; });
  for (let k = 0; k < VH; k++) for (let j = 1; j < VN - 1; j++) for (let i = 1; i < VN - 1; i++) {
    const x = center[0] + (i + 0.5 - VN / 2) * C, z = center[2] + (j + 0.5 - VN / 2) * C, y = (k + 0.5) * C;
    let open = 0;
    for (const d of dirs) open += seen(x, y, z, d);
    vis.set([(255 * open) / dirs.length, 255 * (1 - seen(x, y, z, toSun))], ((k * VN + j) * VN + i) * 2);
  }
  await rest();
  const visTex = own(new THREE.Data3DTexture(vis, VN, VN, VH));
  Object.assign(visTex, { format: THREE.RGFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, unpackAlignment: 1, needsUpdate: true });
  // 지도의 축은 (x, z, y) 라 셰이더에서 자리를 바꿔 읽는다
  const D = { uVis: { value: visTex }, uVisAt: { value: new THREE.Vector3(center[0] - (VN / 2) * C, 0, center[2] - (VN / 2) * C) }, uVisSize: { value: new THREE.Vector3(1 / (VN * C), 1 / (VH * C), 1 / (VN * C)) }, uSun: { value: sunV } };
  const LIT = LIGHT.replace(/texture\( uVis, (.*?) \* uVisSize \)/, (_, p) => `texture( uVis, ( ${p} * uVisSize ).xzy )`);

  // ---- 재질 ----
  const sunlit = (mat, key, patch, shine = 1) => {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, D);
      patch?.(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDayP;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 dp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\ndp = instanceMatrix * dp;\n#endif\nvDayP = (modelMatrix * dp).xyz; }');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDayP;\nuniform sampler3D uVis;\nuniform vec3 uVisAt, uVisSize, uSun;\nfloat dayVis = 1.0;\nfloat luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }\nfloat h1(float n) { return fract(sin(n) * 43758.5453); }\nfloat h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\nfloat soft(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + 1.0), f.x), f.y); }')
        .replace('#include <lights_fragment_begin>', LIT)
        .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#if defined( RE_IndirectSpecular )\niblIrradiance = vec3(0.0);\nradiance *= ' + shine.toFixed(2) + ' * (0.25 + 0.75 * dayVis);\n#endif'); // shine: 하늘이 비치는 몫 — 거친 면에 다 걸면 색이 우유를 탄 듯 뜬다
    };
    mat.customProgramCacheKey = () => 'day-' + key + shine;
    return own(mat);
  };
  const standard = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o }), paintIn = (code) => (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + code); };
  const frame = (m) => ({ side: m.side, shadowSide: m.shadowSide, transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite, alphaTest: m.alphaTest, polygonOffset: m.polygonOffset, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits, vertexColors: m.vertexColors });
  const WOOD = [0.052, 0.075, 0.022];

  const make = {
    // 콘크리트: 밤의 색 표는 밝기 차례만 뜻이 있다 — 볕에 바랜 콘크리트의 반사율로 옮긴다. 무대 뒤 가림막과 더그아웃 속은 짙은 칠이다
    conc: (m) => sunlit(standard(frame(m)), 'conc', (sh) => {
      sh.uniforms.uFocus = U.uFocus;
      paintIn(`vec3 c0 = max(diffuseColor.rgb, vec3(0.0));
float cl = luma(c0);
bool lawn = c0.g > 1.5 * max(c0.r, c0.b);
diffuseColor.rgb = mix(lawn ? vec3(0.075, 0.118, 0.034) : vec3(0.30, 0.292, 0.272) * mix(0.13, clamp(sqrt(cl / 0.07), 0.62, 1.15), smoothstep(0.0031, 0.0036, cl)), c0, smoothstep(0.2, 0.4, cl));`)(sh);
      if (surfU) wearConc(sh, surfU, 'sweep');
    }, 0.3),
    aisle: (m) => sunlit(standard(frame(m)), 'aisle', (sh) => {
      paintIn('diffuseColor.rgb = vec3(0.33, 0.322, 0.30) * mix(0.72, 1.0, step(0.3, diffuseColor.g));')(sh);
      if (surfU) wearConc(sh, surfU, 'aisle', 'diffuseColor.rgb');
    }, 0.3),
    // 외벽: 흰 칠한 콘크리트, 1.5m 마다 거푸집 줄눈
    face: (m) => sunlit(standard(frame(m)), 'face', (sh) => {
      paintIn('float jd = abs(fract(vDayP.y / 1.5) - 0.5) * 1.5;\ndiffuseColor.rgb = min(diffuseColor.rgb * vec3(2.35, 2.28, 2.12), vec3(0.72)) * (1.0 - 0.16 * (1.0 - smoothstep(0.015, 0.015 + 1.5 * fwidth(vDayP.y), jd))) * (0.94 + 0.1 * h2(floor(vec2(vDayP.x + vDayP.z, vDayP.y) / vec2(4.0, 1.5))));')(sh);
    }),
    iron: (m) => sunlit(standard({ ...frame(m), roughness: 0.6 }), 'iron', paintIn('diffuseColor.rgb = vec3(max(luma(diffuseColor.rgb), 0.12)) * vec3(0.98, 1.0, 1.02);')),
    // 스스로 빛나던 것: 렌즈는 꺼진 젖빛 유리, 출입구 안쪽은 그늘진 복도, 나머지는 제 칠
    glow: (m) => sunlit(standard({ ...frame(m), roughness: 0.6 }), 'glow', paintIn(`vec3 n0 = diffuseColor.rgb;
float nl = luma(n0);
diffuseColor.rgb = nl > 1.4 ? vec3(0.55) : nl > 0.7 ? vec3(0.16) : nl > 0.25 ? vec3(0.42, 0.43, 0.44) : n0.b > 1.7 * n0.r ? n0 * 1.5 : nl < 0.0075 ? vec3(0.46, 0.45, 0.42) : min(n0 * 4.5, vec3(0.4));`)),
    lens: (m) => sunlit(standard({ ...frame(m), roughness: 0.25 }), 'lens', paintIn('diffuseColor.rgb = vec3(0.45, 0.47, 0.5);')),
    // 켜 둔 전광판과 띠: 볕 아래의 흰 종이보다 조금 어둡다 — 번지지 않는다
    screen: (m) => own(new THREE.MeshBasicMaterial({ map: m.map, color: new THREE.Color(0.62, 0.62, 0.62) })),
    led: (m) => own(new THREE.MeshBasicMaterial({ map: m.map, color: new THREE.Color(0.42, 0.42, 0.44) })),
    room: (m) => own(new THREE.MeshBasicMaterial({ map: m.map, color: new THREE.Color(0.1, 0.105, 0.11) })), // 층 사이 방: 불을 켜도 밖이 밝아 어두운 유리로 보인다
    // 지붕 윗면(골판)과 바닥판: 1.4m 마다 솟은 이음, 판마다 다른 바랜 정도, 앞뒤로 겹친 자리(항공 사진)
    sheet: (m) => sunlit(standard({ ...frame(m), roughness: 0.85 }), 'sheet' + +m.vertexColors, (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSeam;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeam = uv;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSeam;');
      paintIn(`float rd = (vSeam.y - 0.5) * 1000.0, sw = fwidth(vSeam.x);
vec3 deckC = vec3(0.30, 0.295, 0.28) * (1.0 - 0.3 * smoothstep(0.88 - 2.0 * sw, 1.0, abs(fract(vSeam.x) - 0.5) * 2.0) * min(1.0, 0.12 / max(sw, 1e-4)));
if (rd > -0.01 && rd < 1.21) {
  float rx = vSeam.x / 2.0, rw = fwidth(rx), rib = (smoothstep(0.32 - rw, 0.5, abs(fract(rx) - 0.5)) - 0.18) * (1.0 - smoothstep(0.3, 0.8, rw)), row = floor(rd * 3.0), lw = fwidth(rd * 3.0), lap = (1.0 - smoothstep(0.0, 0.03 + lw, fract(rd * 3.0))) * step(0.5, row);
  float panel = 0.88 + 0.24 * h2(vec2(floor(rx / 6.0), row));
  deckC = vec3(0.088, 0.104, 0.122) * panel * (1.0 + 0.35 * rib) * (1.0 - 0.3 * lap);
}
diffuseColor.rgb = deckC;`)(sh);
    }, 0.3),
    glass: (m) => sunlit(standard({ ...frame(m), map: m.map, roughness: 0.08 }), 'glass', (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'float F = 0.04 + 0.96 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 5.0);\noutgoingLight = mix(vec3(0.05, 0.07, 0.07), vec3(0.6, 0.66, 0.72), F);\ndiffuseColor.a = max(diffuseColor.a * 1.3, 0.6 * F);\n#include <opaque_fragment>');
    }),
    // 그물: 가는 실이 옅은 막으로 풀린다. 불펜 울타리(색 0.5)는 짙게
    net: (m) => sunlit(standard({ ...frame(m), vertexColors: false, map: m.map, color: 0x9aa09c, opacity: 0.5 }), 'net', (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 color;\nvarying float vThick;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvThick = 1.0 + 1.6 * step(color.r, 0.75);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vThick;');
      paintIn('diffuseColor.a = min(1.0, mix(diffuseColor.a, 0.1 * opacity, vThick < 1.5 ? 0.5 : 0.0) * vThick * (vThick < 1.5 ? 0.5 : 1.0));')(sh);
    }),
    // 광주의 흰 막 지붕: 전체 보기에서 뒤로 걷히는 움직임(roofRet)과 8m 마다의 갈빗대는 밤과 같다
    canopy: (m) => sunlit(standard(frame(m)), 'canopy', (sh) => {
      sh.uniforms.uRet = roofRet;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aDir;\nattribute vec2 aS;\nuniform float uRet;\nvarying vec2 vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += aDir * uRet * vec3(aS.y, 1.0, aS.y);\nvS = aS;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vS;');
      paintIn(`float rd = abs(fract(vS.x / 8.0 + 0.5) - 0.5) * 8.0, rw = fwidth(vS.x);
diffuseColor.rgb *= (0.62 + 0.14 * h2(vec2(floor(vS.x / 8.0 + 0.5), floor(vS.y * 4.0)))) * (1.0 - 0.45 * (1.0 - smoothstep(0.25 - rw, 0.25 + rw, rd)) * (1.0 - smoothstep(0.6, 2.4, rw)));`)(sh);
    }, 0.3),
    seat: (m) => seat(m),
    field: (m) => field(m),
    land: () => land(),
    city: (m) => city(m),
    tree: (m) => sunlit(standard({ vertexColors: true, roughness: 1 }), 'tree', (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLeaf, vOut;\nvarying float vTree;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 lw = modelMatrix * instanceMatrix * vec4(position, 1.0);\nvLeaf = lw.xyz; vOut = mat3(instanceMatrix) * normal; vTree = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);')
        .replace('#include <color_vertex>', 'vColor = vec4(color.rgb, 1.0);'); // 인스턴스 색은 밤에 받은 등 빛이라 쓰지 않는다
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vLeaf, vOut;
varying float vTree;
float leafH(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float leafN(vec3 p) { vec3 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f);
  return mix(mix(mix(leafH(i), leafH(i + vec3(1,0,0)), f.x), mix(leafH(i + vec3(0,1,0)), leafH(i + vec3(1,1,0)), f.x), f.y), mix(mix(leafH(i + vec3(0,0,1)), leafH(i + vec3(1,0,1)), f.x), mix(leafH(i + vec3(0,1,1)), leafH(i + vec3(1,1,1)), f.x), f.y), f.z); }`);
      paintIn(`float leaf = 0.55 * leafN(vLeaf * 1.7) + 0.45 * leafN(vLeaf * 4.3), rim = abs(dot(normalize(vOut), normalize(cameraPosition - vLeaf)));
if (rim < 1.3 * (1.0 - leaf) - 0.25) discard;
float shade = vColor.r;
diffuseColor.rgb = mix(${v3(WOOD)}, mix(vec3(0.115, 0.15, 0.035), vec3(0.036, 0.058, 0.026), step(0.55, vTree)), fract(vTree * 7.3)) * mix(0.4, 1.5, smoothstep(0.25, 0.75, leaf)) * (0.35 + 0.75 * shade);`)(sh);
    }, 0.2),
    post: () => sunlit(standard({ color: 0x6f7476, roughness: 0.6 }), 'plain'),
  };
  const byName = { deck: 'sheet', city_blocks: 'city', trees: 'tree', lamp_posts: 'post' };

  // ---- 의자: 낮의 제 색(밤 보정을 되돌린다) + 구역 · 좌석 상태 색 ----
  function seat(m) {
    const near = m !== group.getObjectByName('chairs').material;
    return sunlit(standard({ vertexColors: true, roughness: 0.5, side: m.side }), 'seat' + (surfU ? '-worn' : ''), (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSeat;\nattribute float aShade;\nuniform sampler2D uSecTex;\nuniform float uRest, uFocus, uSeat, uAll;\nuniform vec4 uPool;\nvarying vec3 vState;\nvarying vec2 vRow;')
        .replace('#include <color_vertex>', `#include <color_vertex>
{
  vec4 sp = texelFetch(uSecTex, ivec2(int(aSeat.x + 0.5), 0), 0);
  float sold = step(0.5, aSeat.y) * step(aSeat.y, 1.5), mine = step(1.5, aSeat.y) * step(0.46, color.g), pick = step(abs(aSeat.z - uSeat), 0.5) * step(0.46, color.g);
  vec3 wp = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float dist = distance(wp, cameraPosition), rnd = fract(sin(aSeat.z * 78.233) * 43758.5453);
  // 밤 보정(night: 채도 x0.8 · 명도 x0.85)을 되돌린다
  vec3 s = pow(max(instanceColor.rgb, vec3(0.0)), vec3(0.4545)); float mid = 0.5 * (max(s.r, max(s.g, s.b)) + min(s.r, min(s.g, s.b)));
  vec3 c = pow(clamp(mid / 0.85 + (s - mid) / 0.68, 0.0, 1.0), vec3(2.2));
  float old = fract(rnd * 17.31); // 자리마다 다른 낡음: 짙기는 rnd, 바랜 정도는 old(열에 하나는 많이 바랬다)
  c = mix(c, vec3(1.3 * dot(c, vec3(0.2126, 0.7152, 0.0722)) + 0.01), 0.16);
  c = (c + 0.1 * max(c.r, max(c.g, c.b)) * (0.3 * old + 0.7 * step(0.88, old))) * (0.525 + 0.25 * rnd); // 바랜 의자도 같은 색에서 옅어질 뿐이다
  c *= (sp.b < 0.25 ? 0.35 : (sp.b > 0.75 ? 1.15 : 1.0)) * mix(1.0, 0.8, uRest * (1.0 - sp.r)) * mix(1.0, 0.72, uFocus * (1.0 - sp.g));
  float open = sp.g * smoothstep(5.0, 15.0, dist) * step(0.46, color.g), hov = sp.r * smoothstep(5.0, 15.0, dist);
  vec3 state = c * mix(1.0, 0.62, open);
  state = mix(state, vec3(${[SEAT.openFree.r, SEAT.openFree.g, SEAT.openFree.b].map((x) => x.toFixed(4))}), open * (1.0 - sold));
  state = mix(state, vec3(${[SEAT.hover.r, SEAT.hover.g, SEAT.hover.b].map((x) => x.toFixed(4))}), hov * (1.0 - open));
  state = mix(state, vec3(${[SEAT.mine.r, SEAT.mine.g, SEAT.mine.b].map((x) => x.toFixed(4))}), mine);
  state = mix(state, vec3(1.0), pick);
  float on = max(max(open * (1.0 - sold), hov), max(mine, pick));
  vColor.rgb = state * max(0.12, 1.0 + 0.95 * min(aShade, 0.1) * (1.0 - smoothstep(14.0, 40.0, dist))); // 등받이 사이 · 팔걸이 밑 · 좌판 밑의 그늘
  vState = state * on * 0.22;
  vRow = vec2(position.y, smoothstep(10.0, 24.0, dist));
}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vState;\nvarying vec2 vRow;\nuniform float uFocus;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = clamp(diffuseColor.rgb, 0.0, 1.0) * mix(1.0, mix(0.35, 1.0, smoothstep(0.4, 0.82, vRow.x)), vRow.y);') // 앞줄 등받이에 가린 아래쪽
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vState;');
      if (surfU) wearSeat(sh, surfU, +near);
    }, 0.25);
  }

  // ---- 그라운드: 밤과 같은 색 지도를 볕 아래의 잔디 · 흙으로 옮긴다 ----
  function field(m) {
    return sunlit(standard({ map: m.map, alphaTest: 0.5, roughness: 1 }), 'field', (sh) => {
      Object.assign(sh.uniforms, { uGrain: { value: dayU.grain }, uGrainRep: { value: dayU.side / 2.4 }, uRed: { value: +(model.id === 'jamsil') } }, surfU && { uSurf: surfU.uSurf, tMacro: surfU.tMacro });
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D uGrain; uniform float uGrainRep, uRed;${surfU ? '\nuniform sampler2D tMacro; uniform float uSurf;' : ''}
float mowStripe(float v) { float w = fwidth(v) * 1.5, f = abs(fract(v) - 0.5); return (smoothstep(0.25 - w, 0.25 + w, f) - 0.5) * (1.0 - smoothstep(0.2, 0.5, w)); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
vec3 g0 = max(diffuseColor.rgb, vec3(0.0));
float rg = g0.r / max(g0.g, 1e-4), isGrass = smoothstep(0.2, 0.8, g0.g / max(g0.g + 4.4 * g0.r, 1e-4)), isLine = smoothstep(0.12, 0.5, g0.b);
vec3 earth = mix(vec3(0.205, 0.108, 0.071), vec3(0.177, 0.083, 0.06), uRed * max(smoothstep(4.0, 6.0, rg), 1.0 - smoothstep(1.0, 1.5, rg)));
float tone = clamp(mix(sqrt(g0.r / 0.056), g0.g / 0.246, isGrass) / mix(1.0, 0.65, 4.0 * isGrass * (1.0 - isGrass)), 0.6, 1.6), patchy = soft(vDayP.xz / 9.0) * 0.6 + soft(vDayP.xz / 2.7 + 9.0) * 0.4 - 0.5;
vec3 grass = mix(vec3(0.039, 0.073, 0.021), vec3(0.058, 0.086, 0.029), clamp(0.35 + 0.9 * patchy, 0.0, 1.0)); // 고르지 않은 봄 잔디: 짙은 데와 누렇게 뜬 데
diffuseColor.rgb = mix(mix(earth * (1.0 + 0.22 * patchy), grass, isGrass) * tone, g0 * 0.85, isLine);
vec2 mw = vMapUv * uGrainRep * 2.4, toCam = normalize(cameraPosition.xz - vDayP.xz);
float s1 = clamp(dot(toCam, vec2(0.7071, 0.7071)) * 2.0, -1.0, 1.0), s2 = clamp(dot(toCam, vec2(-0.7071, 0.7071)) * 2.0, -1.0, 1.0);
diffuseColor.rgb *= (1.0 + 0.5 * (texture2D(uGrain, vMapUv * uGrainRep).r - 0.69)) * (1.0 + 0.2 * isGrass * (0.35 * s1 * mowStripe((mw.x + mw.y) / 7.64) + s2 * mowStripe((mw.x - mw.y) / 15.27)));${surfU ? `
if (uSurf > 0.0) {
  vec3 ga = texture2D(tMacro, vDayP.xz / 37.0).rgb - 0.5, gb = texture2D(tMacro, vDayP.xz / 11.3 + 0.37).rgb - 0.5;
  diffuseColor.rgb *= 1.0 + 0.5 * min(1.0, 2.0 * uSurf) * (1.0 - isLine) * (0.3 * ga.r + 0.2 * gb.g);
}` : ''}`);
    }, 0);
  }

  // ---- 큰길 너머의 동네(잠실 밖): 밤에는 불빛만 있던 블록에 낮은 상가를 세운다. 밤부터 서 있던 건물 자리는 비킨다 ----
  if (town) {
    const old = group.getObjectByName('city_blocks'), m4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), rnd = random(77), kinds = [], [u0, v0] = [town.sides[0].at, town.sides[2].at];
    blocks = [];
    for (let i = 0; i < (old?.count ?? 0); i++) { old.getMatrixAt(i, m4); m4.decompose(p, q, s); if (p.y < 1 && Math.hypot(p.x - center[0], p.z - center[2]) < 760) blocks.push([p.x, p.z, s.x, s.y, s.z, -town.yaw]); }
    const stood = blocks.length, near = blocks.filter((o) => Math.hypot(o[0] - center[0], o[1] - center[2]) < 700);
    // 거리 한 칸(118 x 84m)에 터 4 x 3
    for (let i = -22; i <= 22; i++) for (let j = -23; j <= 23; j++) {
      if (i % 11 === 0 && j === -23) await rest();
      const u = u0 + (Math.floor(i / 4) + (((i % 4) + 4) % 4 - 1.5) * 0.19 + 0.5) * 118, v = v0 + (Math.floor(j / 3) + (((j % 3) + 3) % 3 - 1) * 0.25 + 0.5) * 84, [x, z] = town.P(u, v), a = rnd(), b = rnd(), k = rnd(), t = rnd();
      if (a < 0.1 || town.far(u, v) < 16 || Math.hypot(x - center[0], z - center[2]) > 640) continue; // 빈 터 · 블록 안 · 그림 밖
      const at = town.P(u + 2 * (t - 0.5), v + 2 * (a - 0.5)), hit = (w, d) => near.some((o) => Math.hypot(o[0] - at[0], o[1] - at[1]) < (Math.min(o[2], o[4]) + Math.min(w, d)) / 2 + 3) || [-1, 0, 1].some((m) => [-1, 0, 1].some((n) => town.street(...town.P(u + (m * w) / 2, v + (n * d) / 2))));
      const [w, d] = [[15 + 7 * b, 13 + 7 * k], [12, 10]].find((q) => !hit(...q)) ?? []; // 길에 걸리면 작은 집으로
      if (!w) continue;
      blocks.push([...at, w, 5 + 11 * t * t + (k > 0.93 ? 9 : 0), d, -town.yaw]);
      kinds.push(900 + kinds.length / 2, a < 0.5 ? 2 : 1);
    }
    const cube = own(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), mesh = new THREE.InstancedMesh(cube, city(), kinds.length / 2);
    cube.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(kinds), 2));
    blocks.slice(stood).forEach(([x, z, w, h, d, yaw], i) => mesh.setMatrixAt(i, m4.compose(p.set(x, 0, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), s.set(w, h, d))));
    owned.push(mesh);
    extra.add(mesh);
  }

  // ---- 땅: 밤과 같은 길 · 주차장 · 숲을 낮 색으로 다시 그린다 ----
  // 강과 큰길과 거리가 그림 밖까지 이어지니 더 넓은 그림을 한 장 더 그려 잇는다. 네모(바탕 · 가장자리 어둠 · 등 빛)는 좁은 그림의 크기라 건너뛴다
  const WIDE = 640, wide = (() => {
    const N = low ? 1024 : 2048, [cv, x] = canvas2d(N, N), k = N / (2 * WIDE), brush = daylight(x, paving(x, k));
    x.setTransform(k, 0, 0, k, (WIDE - center[0]) * k, (WIDE - center[2]) * k);
    brush.fillStyle = '#0c0f16';
    x.fillRect(center[0] - WIDE, center[2] - WIDE, 2 * WIDE, 2 * WIDE);
    dayU.land.draw(new Proxy(brush, { get: (o, n) => (n === 'fillRect' ? () => {} : o[n]) }));
    shades(x, WIDE);
    return Object.assign(own(texture(cv)), { anisotropy: 16 });
  })();
  await rest();
  function land() {
    const { R, N } = dayU.land, [cv, x] = canvas2d(N, N), k = N / (2 * R);
    x.setTransform(k, 0, 0, k, (R - center[0]) * k, (R - center[2]) * k);
    x.fillStyle = '#8b8c78';
    x.fillRect(center[0] - R, center[2] - R, 2 * R, 2 * R);
    dayU.land.draw(daylight(x, paving(x, k)));
    shades(x, R);
    const map = own(texture(cv));
    const night = ground.emissiveMap;
    map.repeat.copy(night.repeat);
    map.offset.copy(night.offset);
    map.anisotropy = 16;
    return sunlit(standard({ map, roughness: 1 }), 'land', (sh) => {
      sh.uniforms.uPlace = { value: new THREE.Vector3(center[0], center[2], R) };
      sh.uniforms.uWide = { value: wide };
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uPlace;\nuniform sampler2D uWide;');
      paintIn(`float outK = smoothstep(0.84, 0.97, length(vDayP.xz - uPlace.xy) / uPlace.z);
if (outK > 0.0) {
  vec2 at = (vDayP.xz - uPlace.xy) / ${(2 * WIDE).toFixed(1)};
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(texture2D(uWide, vec2(0.5 + at.x, 0.5 - at.y)).rgb, vec3(0.205, 0.21, 0.185), smoothstep(0.43, 0.495, length(at))), outK);
}
float wearA = soft(vDayP.xz / 31.0) * 0.55 + soft(vDayP.xz / 8.3) * 0.3 + soft(vDayP.xz / 2.1) * 0.15;
diffuseColor.rgb *= (0.62 + 0.5 * wearA) * (0.95 + 0.1 * h2(floor(vDayP.xz * 1.7)));`)(sh);
    }, 0);
  }
  // 나무와 차와 건물의 그림자 — 해 그림자 지도는 구장 둘레만 담는다
  function shades(x, R) {
    x.globalCompositeOperation = 'source-over';
    x.setLineDash([]);
    const run = [-sunV.x / sunV.y, -sunV.z / sunV.y], turn = Math.atan2(run[1], run[0]), long = Math.hypot(...run), m4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    x.fillStyle = 'rgba(16,20,30,0.5)';
    x.beginPath();
    group.traverse((o) => { if (o.name === 'trees') for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); m4.decompose(p, q, s); const at = [p.x + run[0] * p.y, p.z + run[1] * p.y]; x.moveTo(at[0], at[1]); x.ellipse(at[0], at[1], s.x * Math.hypot(1, long * 0.9), s.x * 0.95, turn, 0, 7); } });
    x.fill('nonzero');
    for (const [bx, bz, w, h, d, yaw] of blocks) if (Math.hypot(bx - center[0], bz - center[2]) < R + 100) {
      const cs = Math.cos(yaw), sn = Math.sin(yaw), base = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => [bx + a * cs + b * sn, bz - a * sn + b * cs]);
      for (let i = 0; i < 4; i++) { const a = base[i], b = base[(i + 1) % 4], poly = [a, b, [b[0] + run[0] * h, b[1] + run[1] * h], [a[0] + run[0] * h, a[1] + run[1] * h]]; x.beginPath(); poly.forEach((t, n) => (n ? x.lineTo(...t) : x.moveTo(...t))); x.fill(); }
    }
  }

  // ---- 도시 건물: 아파트는 밝은 벽에 창과 발코니, 사무실은 유리 띠, 낮은 상가는 벽돌과 타일. 옥상은 회색이거나 초록 방수 칠이다 ----
  function city() {
    return sunlit(standard({ roughness: 0.8 }), 'city', (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aKind;\nvarying vec4 vFace;\nvarying vec3 vKind;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
float sideX = step(0.5, abs(normal.x));
vFace = vec4((mix(position.x, position.z, sideX) + 0.5) * mix(size.x, size.z, sideX), position.y * size.y, mix(size.x, size.z, sideX), size.y);
vKind = vec3(aKind.x, aKind.y < 0.5 && vFace.z < 14.0 && (sideX > 0.5) == (aKind.y < 0.1) ? -1.0 : aKind.y, step(0.5, normal.y));`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vFace;\nvarying vec3 vKind;\nfloat pane = 0.0;');
      paintIn(`float sd = vKind.x, st = vKind.y, b1 = h1(sd * 1.31 + 0.2), b2 = h1(sd * 2.77 + 0.5), b3 = h1(sd * 4.13 + 0.8), flat_ = step(st, 0.5), work = step(1.5, st);
vec3 wall = b1 < 0.45 ? mix(vec3(0.60, 0.57, 0.51), vec3(0.66, 0.65, 0.62), b2) : b1 < 0.75 ? mix(vec3(0.46, 0.45, 0.43), vec3(0.52, 0.47, 0.40), b2) : b1 < 0.9 ? mix(vec3(0.27, 0.14, 0.10), vec3(0.36, 0.25, 0.18), b2) : vec3(0.30, 0.33, 0.36);
if (vKind.z > 0.5) wall = (b2 < 0.35 ? vec3(0.13, 0.27, 0.18) : vec3(0.31, 0.31, 0.30)) * (0.8 + 0.4 * b3);
else {
  vec2 bay = vec2(mix(mix(1.9 + 1.5 * b2, 3.0 + 1.3 * b2, flat_), 1.8 + 2.2 * b2, work), mix(2.8 + 0.3 * b1, 3.5 + 0.8 * b1, work));
  vec2 q = vec2(vFace.x / vFace.z * max(1.0, floor(vFace.z / bay.x)), vFace.y / bay.y), qc = floor(q), qf = fract(q), qw = fwidth(q);
  float fin = work * step(0.6, b3), stair = flat_ * step(3.5, mod(qc.x + floor(b1 * 4.0), 5.0));
  vec2 lo = mix(mix(vec2(0.07 + 0.17 * b3, 0.3), vec2(0.02, 0.34), work), vec2(0.16, 0.1), fin), hi = mix(mix(vec2(0.93 - 0.17 * b3, 0.84), vec2(0.98, 0.8), work), vec2(0.84, 0.97), fin);
  lo = mix(lo, vec2(0.34, 0.5), stair); hi = mix(hi, vec2(0.66, 0.8), stair);
  vec2 on = smoothstep(lo - qw, lo + qw, qf) * (1.0 - smoothstep(hi - qw, hi + qw, qf));
  pane = mix(on.x * on.y, (hi.x - lo.x) * (hi.y - lo.y), smoothstep(0.45, 1.1, max(qw.x, qw.y))) * step(0.0, st) * (1.0 - step(2.5, st)) * step(vFace.y, vFace.w - 1.4);
  wall = mix(wall * (0.93 + 0.1 * step(0.86, qf.y)), mix(vec3(0.05, 0.06, 0.07), vec3(0.12, 0.14, 0.15), h2(qc + sd)), pane);
  wall *= 0.72 + 0.28 * smoothstep(0.0, 7.0, vFace.y);
}
diffuseColor.rgb = wall;`)(sh);
      sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, pane);');
    });
  }

  // ---- 갈아 끼울 표 ----
  const mats = new Map(), swaps = [], hide = [], ground = group.children.find((o) => roles.get(o.material) === 'land').material;
  await rest();
  mats.set(ground, land());
  await rest();
  const dayOf = (o) => {
    const m = o.material, role = roles.get(m) ?? byName[o.name];
    if (!mats.has(m)) mats.set(m, role ? make[role](m) : m.isMeshLambertMaterial || m.isMeshStandardMaterial ? plain(m) : m.isMeshBasicMaterial && m.map ? sunlit(standard({ ...frame(m), map: m.map }), 'plain') : m);
    return mats.get(m);
  };
  const plain = (m) => { const c = m.clone(); if (m.transparent && m.vertexColors) c.color.setScalar(0.85); return sunlit(c, 'plain'); }; // 투명하고 꼭짓점 색인 것은 선수 — 밤에 낮춘 옷의 밝기를 되돌린다
  const chairs = group.getObjectByName('chairs');
  group.traverse((o) => {
    if (o.isPoints || (o.isMesh && (o.material.isShaderMaterial || o.material.blending === THREE.AdditiveBlending))) hide.push(o); // 등 · 빛무리 · 빛줄기 · 창 불빛 · 밤하늘
    else if (o.isMesh) swaps.push([o, o.material, dayOf(o)]);
  });
  const team = group.getObjectByName('players'), dry = swaps.filter(([o, , d]) => !o.receiveShadow && (d.isMeshStandardMaterial || d.isMeshLambertMaterial)).map(([o]) => o); // 밤에는 그림자를 받지 않던 것(나무 · 건물 · 선수)

  // ---- 해 ----
  const S = radius + 45, sun = own(new THREE.DirectionalLight(new THREE.Color(...SUN), Math.PI)), close = own(new THREE.DirectionalLight(0x000000, 0)); // close 는 빛이 아니라 내 자리 둘레의 그림자 지도다
  const cast = (l, half, size, far, bias, normalBias) => { l.castShadow = true; l.shadow.mapSize.set(size, size); Object.assign(l.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far }); Object.assign(l.shadow, { bias, normalBias, radius: 1.3 }); extra.add(l, l.target); };
  cast(sun, S, 2048, 640, -0.00025, 0.1);
  cast(close, 15, low ? 1024 : 2048, 130, -0.0001, 0.012); // 자세한 의자가 서는 12m 를 덮는다
  sun.target.position.set(center[0], 0, center[2]);
  sun.position.copy(sun.target.position).addScaledVector(sunV, 330);
  const aim = (P) => { close.target.position.set(...(P ?? [0, -9999, 0])); close.position.copy(close.target.position).addScaledVector(sunV, 90); };
  aim(null);

  // ---- 하늘: 지평선은 희뿌연 봄 연무, 위로 갈수록 옅은 파랑, 그 사이에 엷은 구름. 먼 산줄기가 지평선에 옅게 걸린다 ----
  const skyC = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float cloud(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }`;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(7000, 48, 24), own(new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uSun: D.uSun, uFog: { value: new THREE.Color(LOOKS.seat.fog[0]) } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vDir; uniform vec3 uSun, uFog;${skyC}
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0), a = atan(d.x, d.z), s = max(dot(d, uSun), 0.0);
        float near = max(dot(normalize(d.xz), normalize(uSun.xz)), 0.0); // 해가 있는 쪽 지평선은 더 희고 밝다
        vec3 c = mix(uFog * (1.15 + 0.5 * near * near) * mix(vec3(1.0), vec3(1.04, 1.0, 0.95), near), vec3(0.045, 0.15, 0.42), 1.0 - exp(-h * 5.6));
        c += vec3(1.0, 0.93, 0.82) * (0.07 * pow(s, 6.0) + 0.5 * pow(s, 90.0) + 12.0 * smoothstep(0.99985, 0.99995, s));
        vec2 p = d.xz / (h + 0.16) * mat2(0.94, 0.34, -0.34, 0.94) * vec2(0.5, 1.9);
        p += 0.7 * vec2(cloud(p * 0.8), cloud(p * 0.8 + 5.0));
        float f = cloud(p) * 0.42 + cloud(p * 2.3 + 7.0) * 0.25 + cloud(p * 5.1 + 3.0) * 0.16 + cloud(p * 11.0) * 0.10 + cloud(p * 23.0) * 0.07;
        c = mix(c, vec3(1.1) * (1.0 + 0.35 * pow(s, 4.0)), 0.46 * smoothstep(0.55, 0.86, f) * (1.0 - 0.4 * s) * smoothstep(0.02, 0.2, h));
        float ridge = 0.012 + 0.030 * cloud(vec2(a * 2.3 + 11.0, 1.0)) + 0.012 * cloud(vec2(a * 9.0, 4.0)) + 0.003 * cloud(vec2(a * 40.0, 2.0));
        c = mix(c, uFog * vec3(0.72, 0.78, 0.85), 0.55 * (1.0 - smoothstep(ridge - 0.0012, ridge + 0.0012, d.y)));
        gl_FragColor = vec4(mix(uFog, c, smoothstep(-0.004, 0.03, d.y)), 1.0);
      }`,
  })));
  sky.position.set(center[0], 0, center[2]);
  sky.renderOrder = -10;
  sky.userData.noAO = true;
  extra.add(sky);

  // 반사용 환경 그림: 희뿌연 하늘과 볕 받은 땅
  const EW = 64, EH = 32, env = new Uint16Array(EW * EH * 4), half = THREE.DataUtils.toHalfFloat, fogC = new THREE.Color(LOOKS.seat.fog[0]);
  for (let j = 0; j < EH; j++) for (let i = 0; i < EW; i++) {
    const el = ((j + 0.5) / EH - 0.5) * Math.PI, y = Math.sin(el), t = smoothstep(y, 0, 0.7), up = [fogC.r + (0.16 - fogC.r) * t, fogC.g + (0.32 - fogC.g) * t, fogC.b + (0.66 - fogC.b) * t], c = y > 0 ? up : [0.16, 0.16, 0.13];
    env.set([half(c[0]), half(c[1]), half(c[2]), half(1)], (j * EW + i) * 4);
  }
  const environment = own(new THREE.DataTexture(env, EW, EH, THREE.RGBAFormat, THREE.HalfFloatType));
  Object.assign(environment, { mapping: THREE.EquirectangularReflectionMapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true });

  // ---- 차: 밤에는 스스로 빛나는 메시에 등 빛을 구워 두었다 — 그 토막을 빼고 볕을 받는 차를 세운다 ----
  await rest();
  const lot = mesher();
  cars(lot, dayU.land.cars, [], beyond, true);
  if (lot.count) {
    const m = new THREE.Mesh(lot.geometry(), sunlit(standard({ vertexColors: true, roughness: 0.35 }), 'plain'));
    m.receiveShadow = true;
    extra.add(m);
  }
  const lampMesh = swaps.find(([, m]) => roles.get(m) === 'glow')[0], full = lampMesh.geometry, count = full.attributes.position.count, [a0, a1] = dayU.lit;
  const parts = new THREE.BufferGeometry(); // 같은 버퍼를 나눠 쓰고 차 토막만 건너뛴다
  for (const k in full.attributes) parts.setAttribute(k, full.attributes[k]);
  parts.setIndex([...Array(a0).keys(), ...Array.from({ length: count - a1 }, (_, i) => a1 + i)]);
  parts.boundingSphere = full.boundingSphere;
  owned.push(parts);

  extra.visible = false;
  group.add(extra);
  let on = false;
  return {
    environment,
    sun: { x: sunV.x * 1e5, y: sunV.y * 1e5, z: sunV.z * 1e5 }, // 선수의 발밑 그림자를 눕힐 자리
    look: (mode) => ({ tint: [1, 1, 1], air: 0, ...(LOOKS[mode] ?? LOOKS.overview) }),
    set(day) {
      if (day === on) return;
      on = day;
      for (const [o, n, d] of swaps) o.material = day ? d : n;
      for (const o of hide) o.visible = !day;
      for (const l of night) l.visible = !day;
      lampMesh.geometry = day ? parts : full;
      for (const o of dry) o.receiveShadow = day;
      extra.visible = day;
    },
    aim,
    dispose() {
      this.set(false);
      group.remove(extra);
      extra.traverse((o) => o.geometry?.dispose());
      for (const o of owned) o.dispose();
    },
  };
}

// 밤에 맞춰 짙게 적은 땅 그림의 색을 낮의 색으로 바꿔 주는 붓 — 그리는 순서와 자리는 그대로다
const DAY = {
  '#12151a': '#4c523a', '#15181f': '#76746b', '#181d22': '#50563c', '#1b1d23': '#7f7b73', '#181b21': '#8a8475', '#11181a': '#434d2f', '#2b2a2a': '#a8906c', '#0d1319': '#5e6045', '#1b2027': '#85816f', '#081220': '#63777a',
  '#29292b': 'pave', '#1f2126': '#5b5d60', '#1c1f27': '#827e76', '#2a2a2c': '#837e76', '#1c1d20': '#545659', '#191a1d': '#5a5c5e', '#0d1017': '#585a5c', '#0c1512': '#4f5e34', '#2a2e38': '#c2beb4',
  '#212328': '#626466', '#3a3c40': '#a09c92', '#0f1814': '#4b5930', '#0c0f16': '#7b7970', '#1d1e21': '#a09b90', '#15161a': '#5a5c5e', '#1b1c20': 'pave', '#1d1e22': '#5b5d60', '#0f1617': '#434d2f', '#101813': '#4f5e34', '#26282b': '#aaa598', 'rgba(41,41,43,0.45)': 'rgba(158,152,142,0.22)', '#28292b': '#837e76',
  'rgba(12,13,17,0.42)': 'rgba(70,70,72,0.35)', 'rgba(160,160,165,0.07)': 'rgba(190,190,188,0.12)', 'rgba(200,200,196,0.4)': 'rgba(236,236,230,0.85)', 'rgba(190,190,188,0.5)': 'rgba(236,236,232,0.85)', 'rgba(190,190,188,0.45)': 'rgba(236,236,232,0.8)', 'rgba(205,204,200,0.6)': 'rgba(240,240,236,0.92)',
  'rgba(170,140,70,0.35)': 'rgba(214,168,58,0.85)', 'rgba(170,140,70,0.45)': 'rgba(214,168,58,0.85)', 'rgba(120,126,140,0.4)': 'rgba(196,196,192,0.8)', 'rgba(0,0,0,0.55)': 'rgba(20,24,32,0.42)', 'rgba(0,0,0,0.3)': 'rgba(60,56,50,0.22)', 'rgba(0,0,0,0.28)': 'rgba(60,56,50,0.2)', 'rgba(0,0,0,0.22)': 'rgba(60,56,50,0.16)', 'rgba(0,0,0,0.13)': 'rgba(40,38,34,0.07)', 'rgba(150,150,150,0.045)': 'rgba(230,228,220,0.06)',
  'rgba(5,10,27,0)': 'rgba(128,130,116,0)', 'rgba(5,10,27,1)': 'rgba(128,130,116,1)',
};
// 광장 바닥 96m 한 장: 3m 판마다 조금씩 다른 보도블록, 벽돌색 · 회색 구간과 아스팔트로 덧댄 자리
function paving(x, k) {
  const S = 96, n = Math.round(S * k), [cv, c] = canvas2d(n, n), rnd = random(31), rects = [[0, 0, 96, 96, '#85817a'], [0, 48, 42, 30, '#786a61'], [54, 0, 30, 36, '#74756f'], [48, 60, 48, 18, '#7c7a75'], [12, 9, 24, 15, '#595b5c'], [69, 81, 27, 12, '#606263']];
  c.scale(n / S, n / S);
  for (const [a, b, w, h, col] of rects) { c.fillStyle = col; c.fillRect(a, b, w, h); }
  for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) { const v = rnd(); c.fillStyle = v < 0.5 ? `rgba(0,0,0,${0.09 * v})` : `rgba(255,250,240,${0.09 * (v - 0.5)})`; c.fillRect(i * 3, j * 3, 3, 3); }
  c.fillStyle = 'rgba(30,28,26,0.22)';
  for (let i = 0; i < 32; i++) { c.fillRect(i * 3, 0, 0.16, S); c.fillRect(0, i * 3, S, 0.16); }
  const pave = x.createPattern(cv, 'repeat');
  pave.setTransform(new DOMMatrix().rotate(12).scale(S / n));
  return pave;
}
function daylight(x, pave) {
  return new Proxy(x, {
    get(o, k) {
      const v = o[k];
      if (typeof v !== 'function') return v;
      if (k === 'createRadialGradient') return (...a) => { const gr = o.createRadialGradient(...a); return new Proxy(gr, { get: (t, n) => (n === 'raw' ? t : (at, c) => t.addColorStop(at, DAY[c] ?? c)) }); };
      return v.bind(o);
    },
    set(o, k, v) { o[k] = (k === 'fillStyle' || k === 'strokeStyle') && v ? v.raw ?? (DAY[v] === 'pave' ? pave : DAY[v] ?? v) : v; return true; },
  });
}
