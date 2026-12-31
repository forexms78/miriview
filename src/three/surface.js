// 좌석 시야와 구역 보기의 표면 결(콘크리트 · 의자 플라스틱 · 그라운드 얼룩 · 등받이 번호). 색과 밝기는 장면의 값이 정본이고, 그림은 제 평균으로 나눠 결만 얹는다.
// 그림은 구역 보기나 좌석 시야에 처음 들어갈 때 받는다. 오기 전 · 못 받았을 때는 uSurf 가 0 이라 결이 없는 지금 모습 그대로다
import * as THREE from 'three';

const FILES = { tSeat: 'seat', tGrain: 'grain', tFloor: 'floor', tMacro: 'macro', tPlate: 'plate', tConc: 'conc' };

export function surfaces() {
  const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1), queue = [], owned = [blank]; // 셰이더를 다시 짓지 않게 처음부터 1x1 회색을 물려 둔다
  blank.needsUpdate = true;
  const u = Object.fromEntries(Object.keys(FILES).map((k) => [k, { value: blank }])), S = { u: { ...u, uSurf: { value: 0 } }, k: 0, load, step, dispose, get busy() { return state === 'loading' || (state === 'ready' && S.k < 1); } }; // busy: 받는 중이거나 드러나는 중 — 이동안은 update 를 멈추지 않는다
  let state = 'none', dead = false;
  async function load() {
    if (state !== 'none') return;
    state = 'loading';
    try {
      const got = await Promise.allSettled(Object.entries(FILES).map(async ([key, name]) => {
        const res = await fetch(`surface/${name}.webp`, { signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error(`${name} HTTP ${res.status}`);
        return [key, await createImageBitmap(await res.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })]; // 화면 밖에서 푼다
      })), bad = got.find((g) => g.reason), maps = got.filter((g) => g.value).map((g) => g.value);
      if (bad || dead) for (const [, img] of maps) img.close(); // 하나라도 못 받았거나 그사이 장면을 버렸으면 푼 그림도 놓아준다
      if (bad) throw bad.reason;
      if (dead) return;
      queue.push(...maps);
      state = 'ready';
    } catch (e) {
      console.warn('표면 결을 못 받아 결 없이 그린다', e);
      state = 'none'; // 다음에 앉을 때 다시 받아 본다
    }
  }
  // 프레임마다: 온 그림을 한 장씩 올리고(한꺼번에 올리면 멈칫한다), 다 올리면 0.5초에 걸쳐 결을 드러낸다. still = 비행이 끝났는지 — 날아가는 도중에는 올리지 않는다. seat = 결을 얹는 몫(좌석 시야 1 · 구역 보기 0.5 · 전체 보기 0)
  function step(dt, seat, still) {
    if (state === 'ready' && !dead && (still || !queue.length)) {
      const [key, img] = queue.shift() ?? [];
      if (key) {
        const t = new THREE.Texture(img);
        t.flipY = false; // 풀 때 이미 뒤집었다
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = key === 'tFloor' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; // 바닥의 세로는 디딤판 한 칸 — 앞 모서리에 뒤쪽 때가 번지지 않게
        if (key === 'tFloor' || key === 'tPlate') t.colorSpace = THREE.SRGBColorSpace; // 이 둘만 색, 나머지는 값
        t.anisotropy = 8;
        t.needsUpdate = true;
        S.u[key].value = t;
        owned.push(t);
      } else S.k = Math.min(1, S.k + dt / 0.5);
    }
    S.u.uSurf.value = S.k * seat;
  }
  function dispose() { dead = true; for (const t of owned) { t.dispose(); t.image?.close?.(); } for (const [, img] of queue) img.close(); }
  return S;
}

// 높이를 미터로 받는 요철. three 의 bumpMap 은 화면 간격을 1 로 보고 셈해 가까울수록 결이 약해지므로 쓰지 않는다
const BUMP = `
vec2 dH(sampler2D t, vec2 p) { float h = texture2D(t, p).g; return vec2(texture2D(t, p + dFdx(p)).g, texture2D(t, p + dFdy(p)).g) - h; }
vec3 bumpM(vec3 P, vec3 N, vec2 d, float face) {
  vec3 px = dFdx(P), py = dFdy(P), r1 = cross(py, N), r2 = cross(N, px);
  float det = dot(px, r1) * face;
  vec3 m = abs(det) * N - sign(det) * (d.x * r1 + d.y * r2);
  return dot(m, m) > 0.0 ? normalize(m) : N; // 0 을 정규화하면 NaN 이 되고 번짐이 화면 전체로 키운다
}
`;
// 전체 보기(uSurf 0)에서는 그림을 읽지 않고 건너뛴다
const patch = (sh, u, { vars, vert, uses, color, rough = '', bump, k = 'uSurf' }) => {
  Object.assign(sh.uniforms, u);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + vars).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D ${uses};\nuniform float uSurf;\n` + vars)
    .replace('#include <normal_pars_fragment>', '#include <normal_pars_fragment>\n' + BUMP)
    .replace('#include <roughnessmap_fragment>', color + '#include <roughnessmap_fragment>\n' + rough)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nif (${k} > 0.0) normal = bumpM(-vViewPosition, normal, ${k} * (${bump}), faceDirection);`);
};

// 의자: 의자마다 그림의 다른 자리를 쓰고(좌석 번호로 민다), 위를 보는 모서리만 볕에 옅게 바랜다. seat = 좌석 시야에서 거는 몫(가까운 의자 1 · 먼 의자 0) — 글자로 박으면 셰이더가 둘로 갈라져 첫 화면이 늦는다.
// 구역 보기(uFocus)에서는 어느 의자든 고른 구역과 바로 옆(빛 가운데에서 18m, 28m 까지 풀린다)에만 온전히 걸고(uSurf 가 0.5 라 두 배) 윤도 조금 얹는다 — uPool · uFocus 는 의자 재질의 것
export function wearSeat(sh, u, seat) {
  patch(sh, { ...u, uSeatK: { value: seat } }, {
    vars: 'varying vec3 vSp, vSn;\nvarying vec2 vSo;\nvarying float vUp, vWear;\nuniform float uSeatK;\n',
    vert: `vSp = position; vSn = normal; vSo = fract(aSeat.z * vec2(0.7549, 0.5698)); vUp = normalize(mat3(instanceMatrix) * normal).y;
float wd = distance((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, uPool.xyz);
vWear = mix(uSeatK, 2.0 - 2.0 * smoothstep(18.0, 28.0, sqrt(max(wd * wd - uPool.w * uPool.w, 0.0))), uFocus);
`,
    uses: 'tSeat, tGrain',
    color: `vec2 su = (abs(vSn.x) > 0.7 ? vSp.zy : vec2(vSp.x, vSp.y - vSp.z)) + vSo;
float wearR = 0.0, wearK = min(1.0, uSurf * vWear);
if (wearK > 0.0) {
  vec3 wear = texture2D(tSeat, su).rgb;
  float fade = 0.24 * smoothstep(0.35, 1.0, vUp + 1.5 * (wear.b - 0.348)) * wearK;
  diffuseColor.rgb *= mix(1.0, wear.r + 0.5, wearK);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.75 + 0.16 * dot(diffuseColor.rgb, vec3(1.0)), fade);
  wearR = wearK * (wear.b - 0.348 + 0.5 * fade);
  // 앉은 자리 둘레의 의자: 쓰던 물건으로 — 긁힌 줄(그림의 가는 줄만)과 손이 닿는 윗테가 옅게 바래고, 등과 엉덩이가 닿는 가운데는 닳아 매끈하다. 의자마다 정도(old)가 다르다
  float close = wearK * uSeatK * (1.0 - uFocus) * (1.0 - smoothstep(6.0, 16.0, length(vViewPosition)));
  float old = 0.35 + 1.3 * vSo.y * vSo.y, cut = smoothstep(0.02, 0.1, wear.b - texture2D(tSeat, su, 4.5).b);
  float rim = smoothstep(0.79, 0.86, vSp.y) * smoothstep(0.3, 0.75, wear.g), sit = max(step(0.7, vSn.y) * (1.0 - smoothstep(0.06, 0.2, length(vSp.xz - vec2(0.0, 0.03)))), step(0.6, vSn.z) * (1.0 - smoothstep(0.06, 0.2, length(vSp.xy - vec2(0.0, 0.66)))));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.7 + 0.2 * dot(diffuseColor.rgb, vec3(1.0)), close * old * min(1.0, 0.7 * cut + 0.5 * rim));
  wearR += close * old * (0.2 * cut + 0.2 * rim - 0.15 * sit);
}
`,
    rough: 'roughnessFactor = clamp(roughnessFactor + wearR, 0.05, 1.0);\n',
    bump: '0.0004 * dH(tGrain, su * 8.0) + 0.004 * dH(tSeat, su)',
    k: 'wearK',
  });
  sh.fragmentShader = sh.fragmentShader.replace('float gloss = 0.105 + 0.9 *', 'float gloss = 0.105 + 0.5 * uSurf * max(vWear - 1.0, 0.0) * (0.25 + 2.6 * vSo.x * vSo.x) * (0.5 + smoothstep(0.55, 0.95, vUp)) + 0.9 * max(uSeatK, uFocus) *'); // 구역 보기의 윤. 좌석 시야의 먼 의자는 윗면이 평평해, 날아가며 곁을 지날 때 하얗게 탄다 — 윤을 뺀다
}

// 콘크리트. what: 'sweep' = conc 메시(uv 가 있으면 좌석 줄 바닥, 색을 옮기기 전 바탕 c0 가 푸른 것만 콘크리트다 — 잔디 · 흰 선 · 더그아웃 속도 들어 있다), 'aisle' = 통로 계단(base: 좌석 시야의 바탕색 식)
export function wearConc(sh, u, what, base) {
  patch(sh, u, {
    vars: 'varying vec3 vCp, vCn;\nvarying vec2 vCu;\n',
    vert: 'vCp = (modelMatrix * vec4(position, 1.0)).xyz; vCn = normalize(mat3(modelMatrix) * normal); vCu = uv;\n',
    uses: 'tFloor, tMacro, tConc',
    color: `${what === 'sweep' ? 'float isCream = step(abs(c0.g / max(c0.r, 1e-4) - 0.941), 0.004) * step(abs(c0.b / max(c0.r, 1e-4) - 0.7595), 0.004), isConc = max(isCream, step(c0.g * 1.15, c0.b) * smoothstep(0.0045, 0.0065, c0.b)), tread = float(vCu.x != 0.0 || vCu.y != 0.0);\nvec3 cb = diffuseColor.rgb;' : `float isConc = 1.0, tread = 0.0;\nvec3 cb = ${base};`}
vec3 an = abs(vCn);
vec2 cu = an.y > 0.5 ? vCp.xz : vec2(an.x > an.z ? vCp.z : vCp.x, vCp.y);
if (uSurf > 0.0) { // 화소마다 갈리는 값으로 가르지 않는다 — 경계에서 그림의 축소 단계가 정해지지 않는다
  float grit = texture2D(tConc, cu / 1.6).r;
  vec3 mac = texture2D(tMacro, cu / 9.0).rgb - 0.5;
  vec3 cFloor = texture2D(tFloor, vec2(vCu.x + vCp.y * 0.93, vCu.y)).rgb / 0.302 * (1.0 + 0.12 * (grit - 0.5)) * (1.0 + 0.35 * mac.r); // 줄마다 높이만큼 밀어 같은 얼룩이 앞뒤로 줄 서지 않게
  cFloor *= 1.0 - 0.5 * (1.0 - smoothstep(0.1, 0.34, abs(vCu.y - 0.5))); // 의자가 서는 가운데(디딤판 v 0.5)는 판과 받침이 하늘빛을 가린다 — 없으면 다리가 바닥에서 떠 보인다
  vec3 cBare = (an.y > 0.5 ? vec3(1.05, 0.99, 0.95) : vec3(1.04, 0.99, 0.89) * (1.0 + 0.25 * mac.b)) * (0.5 * grit + 0.75) * (1.0 + (an.y > 0.5 ? 0.7 : 0.3) * mac.r); // 옆면에는 물이 흘러내린 자국을 옅게만
  diffuseColor.rgb = mix(diffuseColor.rgb, dot(cb, vec3(0.2126, 0.7152, 0.0722)) * mix(cBare, cFloor, tread), ${what === 'sweep' ? 'min(uSurf, 1.0 - 0.5 * isCream)' : 'uSurf'} * isConc); // 크림색 벽은 좌석 시야에서도 구역 보기만큼만 — 다 걸면 세로 물 자국이 벽보다 먼저 보인다
${what === 'sweep' ? `  // 잠실의 크림색 벽: 1.8 x 2.4m 거푸집 줄눈과 판마다 조금씩 다른 빛깔, 판마다 넷인 폼타이 구멍, 줄눈과 윗선에서 흘러내린 물 자국, 넓은 얼룩. 그라운드 빛을 받는 아래가 밝고 처마 밑으로 갈수록 어둡다
  vec2 form = vec2(1.8, 2.4), pn = cu / form, jw = fwidth(cu) + 0.02, jd = smoothstep(form * 0.5 - jw, form * 0.5, abs(fract(pn) - 0.5) * form) * min(vec2(1.0), 0.04 / jw);
  vec3 big = texture2D(tMacro, cu / 27.0).rgb - 0.5;
  float plate = fract(sin(dot(floor(pn), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  vec2 tie = abs(abs(fract(pn) - 0.5) * form - vec2(0.45, 0.6)); float hole = (1.0 - smoothstep(0.03, 0.03 + jw.x, length(tie))) * min(1.0, 0.05 / jw.x);
  float run = texture2D(tMacro, vec2(cu.x / 2.6, cu.y / 34.0)).g * 0.6 + texture2D(tMacro, vec2(cu.x / 0.9 + 0.3, cu.y / 21.0)).b * 0.4, drip = smoothstep(0.5, 0.72, run) * (0.35 + 0.65 * fract(pn.y));
  float side = min(1.0, 2.0 * uSurf) * max(isCream, isConc * (1.0 - tread)) * step(an.y, 0.5); // 다른 구장의 민 벽과 난간벽도 같은 거푸집 콘크리트다
  diffuseColor.rgb *= mix(1.0, (1.0 - 0.55 * max(jd.x, jd.y)) * (1.0 - 0.6 * hole) * (1.0 + 0.3 * plate) * (1.0 + 0.5 * big.r) * mix(1.0, mix(1.12, 0.62, smoothstep(9.0, 26.0, vCp.y)), isCream), side);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.5, 0.47, 0.42), 0.75 * drip * side);
` : ''}}
`,
    rough: 'roughnessFactor = mix(roughnessFactor, mix(0.92, 0.62, tread), uSurf * isConc);\n',
    bump: 'isConc * mix(0.0015, 0.0007, tread) * dH(tConc, cu / 1.6)',
  });
}

// 그라운드의 잔디와 흙(밤 · 낮이 함께 쓴다). 색 지도(ballpark-paint)는 잔디색에 흙색을 섞어 그린 그림이라, 제곱근 공간에서 둘을 섞은 몫 bare(0 잔디 · 1 흙)와 밝기 tone 을 되읽는다.
// 가까이 보는 보기에서는 풀 다발 크기의 결 tuft(7 · 19cm, 서로 다른 각도)로 섞인 자리를 갈라 누런 풀과 흙가루가 다발로 보이게 하고, 넓은 얼룩(ga 41m · gb 14m)은 구장을 가로지르는 색 차이로 은은하게 얹는다(밝기 ±18% 안).
// pos = 바닥 자리(vec2), uTurf 1 = 인조 잔디(닳지도 바래지도 않고 가장자리가 또렷하다)
export const SOIL_VARS = `uniform float uTurf, uPaint;
const vec3 SPOTS[8] = vec3[8](vec3(-1.0, 0.1, 1.1), vec3(1.0, 0.1, 1.1), vec3(0.0, 1.9, 1.3), vec3(0.0, -18.2, 0.8), vec3(0.0, -16.5, 1.0), vec3(18.6, -20.6, 2.0), vec3(-18.6, -20.6, 2.0), vec3(1.4, -38.2, 2.2)); // 발에 파이고 다져지는 자리 [x, z, 반지름]: 타석 둘 · 포수 · 투수판과 내딛는 발 · 1루 · 3루 · 2루 곁
float mowStripe(float v) { float w = fwidth(v) * 1.5, s = max(w, 0.02), f = abs(fract(v) - 0.5); return (smoothstep(0.25 - s, 0.25 + s, f) - 0.5) * (1.0 - smoothstep(0.2, 0.5, w)); }`;
export const soil = (surf, pos) => `
vec3 g0 = max(diffuseColor.rgb, vec3(0.0)), ga = vec3(0.0), gb = ga;
vec2 gq = sqrt(g0.rg);
float rg = g0.r / max(g0.g, 1e-4), surfK = 0.0, tuft = 0.0, isLine = smoothstep(0.12, 0.5, g0.b), bare = clamp((0.496 * gq.r - 0.055 * gq.g) / max(0.182 * gq.g + 0.348 * gq.r, 1e-4), 0.0, 1.0), rosy = smoothstep(0.7, 0.95, (gq.r - 0.055) / max(0.496 - gq.g, 0.02)), trod = 0.0, foul = 0.0;
bare = mix(bare, step(g0.g, g0.r), smoothstep(0.1, 0.13, g0.b)); float sg = gq.g / (0.496 - 0.348 * bare), tone = clamp(mix(sg * sg, gq.r / (0.055 + 0.182 * bare), bare), 0.6, 1.6); // 흰 선이 섞인 화소는 섞인 몫으로 읽으면 흙이 된다 — 초록이 붉은 쪽보다 크면 잔디 위의 선이다
${surf ? `if (uSurf > 0.0) {
  vec2 gp = ${pos};
  surfK = min(1.0, 2.0 * uSurf);
  ga = texture2D(tMacro, gp / 41.0).rgb - 0.5; gb = texture2D(tMacro, mat2(0.81, 0.59, -0.59, 0.81) * gp / 13.7 + 0.37).rgb - 0.5; tuft = surfK * (texture2D(uGrain, mat2(0.38, -0.92, 0.92, 0.38) * gp / 9.0).r + texture2D(uGrain, mat2(0.87, 0.5, -0.5, 0.87) * gp / 24.0).r - 1.38); // -0.6 ~ 0.6, 비행하는 동안 서서히 드러난다
  for (int i = 0; i < 8; i++) trod = max(trod, 1.0 - smoothstep(0.4, 1.1, distance(gp, SPOTS[i].xy) / SPOTS[i].z + 0.9 * gb.r + 0.5 * tuft));
  trod = surfK * max(trod, 0.5 * (1.0 - smoothstep(0.3, 1.0, abs(abs(gp.x) + gp.y) * 0.7071 + gb.r)) * smoothstep(-19.0, -16.0, gp.y) * (1.0 - smoothstep(-3.0, -1.0, gp.y))); // 홈에서 1 · 3루로 뛰는 길
  foul = surfK * (1.0 - smoothstep(7.0, 17.0, length(gp) + 12.0 * gb.g)) * smoothstep(-3.0, 3.0, gp.y); // 홈 뒤 파울 지역: 심판 · 포수 · 대기 타자가 늘 밟아 풀이 바랜다
}
` : ''}float cover = bare + tuft * 1.2 * bare * (1.0 - bare), isGrass = 1.0 - smoothstep(0.12, 0.85, cover);
// 잠실의 붉은 우레탄 길(uPaint 1): 흙보다 r/g 가 훨씬 크다. 잔디와 섞인 가장자리는 파울 쪽에서만 가린다(외야의 모래 띠도 섞이면 같은 비율을 지난다)
float red = uPaint * max(smoothstep(4.0, 6.0, rg), rosy * smoothstep(0.5, 1.5, (abs((${pos}).x) + (${pos}).y) * 0.7071) * max(1.0 - smoothstep(1.0, 1.5, rg), smoothstep(4.3, 5.3, g0.r / max(g0.b, 1e-4))));
isLine *= 1.0 - surfK * 0.6 * smoothstep(0.1, 0.5, tuft + gb.r); // 밟혀 흐려진 흰 선
float straw = (1.0 - uTurf) * isGrass * clamp((1.0 - rosy) * smoothstep(0.02, 0.3, bare * (1.0 + 4.0 * tuft)) + surfK * (0.2 * gb.r + 0.35 * ga.g + 0.25 * tuft + 0.08) + 0.45 * foul, 0.0, 1.0); // 누렇게 뜬 몫. rosy = 흙이 아니라 붉은 길이 섞인 가장자리
`;
// 색을 정한 뒤에 곱하는 결: 잔디는 풀 다발이 또렷하고 넓은 얼룩은 은은하게(인조 잔디에도 — 조명과 닳은 정도의 차이), 흙은 물기와 잔 알갱이로
export const BLOTCH = `
if (surfK > 0.0) {
  diffuseColor.rgb *= 1.0 + surfK * (1.0 - isLine) * mix(0.2 * ga.r + 0.14 * gb.g + 0.35 * tuft, 0.24 * ga.r + 0.12 * gb.r + 0.5 * tuft, isGrass);
  diffuseColor.rgb *= 1.0 - trod * (1.0 - isLine) * (1.0 - isGrass) * (0.4 + 0.6 * tuft); // 다져져 물기가 밴 흙은 어둡고, 스파이크에 뜯긴 알갱이는 밝다
}
`;
// 구역 보기(uFocus)에서만: 코앞의 워닝트랙은 갈퀴로 고른 결과 굵은 알갱이, 발자국에 눌린 얼룩이 보인다. 좌석 시야와 드나드는 비행에는 걸지 않는다
export const RAKE = `
float gk = uFocus * surfK * (1.0 - isLine) * (1.0 - isGrass);
if (gk > 0.0) {
  float rake = texture2D(tMacro, vec2(dot(vMowW.xz, vec2(0.92, 0.39)) / 0.8, dot(vMowW.xz, vec2(-0.39, 0.92)) / 9.0)).g - 0.5, grain = texture2D(tMacro, vMowW.xz / 1.1).b - 0.5, foot = smoothstep(0.58, 0.74, texture2D(tMacro, vMowW.xz / 3.7 + 0.21).r);
  diffuseColor.rgb *= 1.0 + gk * (0.55 * rake + 0.6 * grain - 0.22 * foot);
}
`;

// 등받이 번호 딱지(5.6 x 2.8cm, 모형 의자의 등에 맞춘 자리). aNo = 좌석 번호, 그림은 64칸이라 넘으면 1 부터 다시 센다
export function plateGeometry(count) {
  const g = new THREE.PlaneGeometry(0.056, 0.028).rotateY(Math.PI + 0.085).rotateX(-0.33).translate(-0.078, 0.814, -0.27);
  g.setAttribute('aNo', new THREE.InstancedBufferAttribute(new Float32Array(count), 1));
  return g;
}
export const plateVert = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aNo;')
    .replace('#include <uv_vertex>', '#include <uv_vertex>\nfloat no = mod(aNo - 1.0, 64.0);\nvMapUv = (uv + vec2(mod(no, 8.0), 7.0 - floor(no / 8.0))) / 8.0;');
};
