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
  // 좌석 시야: 고른 색 한 면으로 읽히지 않게 — 판과 등받이가 만나는 골 · 팔걸이 밑과 옆 의자 쪽 · 등 뒤 아래가 그늘지고, 둥글게 말린 등받이 테가 빛을 받는다. 등 뒤는 그라운드의 되쏨으로 조금 뜬다(홈 뒤 자리는 앞 의자의 등만 보인다)
  float ax = abs(vSp.x), behind = smoothstep(0.3, 0.7, -vSn.z), edge = smoothstep(0.52, 0.6, vSp.y) * (1.0 - smoothstep(0.45, 0.9, abs(vSn.z)));
  float nook = mix(0.2, 1.0, smoothstep(0.02, 0.3, length(vSp.yz - vec2(0.45, -0.15)))) * (1.0 - 0.55 * smoothstep(0.08, 0.22, ax) * (1.0 - smoothstep(0.5, 0.7, vSp.y)));
  diffuseColor.rgb *= mix(1.0, mix(nook, 2.1 * mix(0.45, 1.0, smoothstep(0.35, 0.8, vSp.y)), behind) * (1.0 + 0.7 * edge), uAll * wearK * (1.0 - smoothstep(6.0, 16.0, length(vViewPosition)))); // 가까운 의자 메시가 끝나기 전에 풀어 먼 의자와 금이 서지 않게
}
`,
    rough: 'roughnessFactor = clamp(roughnessFactor + wearR, 0.05, 1.0);\n',
    bump: '0.0004 * dH(tGrain, su * 8.0) + 0.004 * dH(tSeat, su)',
    k: 'wearK',
  });
  sh.fragmentShader = sh.fragmentShader.replace('float gloss = 0.105 +', 'float gloss = 0.105 + 0.5 * uSurf * max(vWear - 1.0, 0.0) * (0.25 + 2.6 * vSo.x * vSo.x) * (0.5 + smoothstep(0.55, 0.95, vUp)) +'); // 구역 보기의 윤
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

// 그라운드(map_fragment 글 끝에 붙인다): 넓은 얼룩. 흰 선은 건드리지 않는다
export const GROUND = `
if (uSurf > 0.0) {
  vec3 ga = texture2D(tMacro, vMowW.xz / 37.0).rgb - 0.5, gb = texture2D(tMacro, vMowW.xz / 11.3 + 0.37).rgb - 0.5;
  float gd = smoothstep(1.05, 1.35, diffuseColor.r / max(diffuseColor.g, 0.001));
  diffuseColor.rgb *= mix(1.0, 1.0 + mix(0.30, 0.34, gd) * ga.r + mix(0.22, 0.10, gd) * gb.g, min(uSurf, 0.5) * (1.0 - isLine)); // 좌석 시야에서도 구역 보기만큼만 — 다 걸면 줄무늬보다 얼룩이 먼저 보인다
  // 구역 보기(uFocus)에서만: 코앞의 워닝트랙은 갈퀴로 고른 결과 굵은 알갱이, 발자국에 눌린 얼룩이 보인다. 좌석 시야와 드나드는 비행에는 걸지 않는다
  float gk = uFocus * min(1.0, 2.0 * uSurf) * (1.0 - isLine) * gd;
  if (gk > 0.0) {
    float rake = texture2D(tMacro, vec2(dot(vMowW.xz, vec2(0.92, 0.39)) / 0.8, dot(vMowW.xz, vec2(-0.39, 0.92)) / 9.0)).g - 0.5, grain = texture2D(tMacro, vMowW.xz / 1.1).b - 0.5, foot = smoothstep(0.58, 0.74, texture2D(tMacro, vMowW.xz / 3.7 + 0.21).r);
    diffuseColor.rgb *= 1.0 + gk * (0.55 * rake + 0.6 * grain - 0.22 * foot);
  }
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
