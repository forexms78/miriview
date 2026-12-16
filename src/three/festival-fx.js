// 페스티벌 무대 효과 — 빛줄기 · 연무 · 레이저 · 불기둥 · CO2 · 번쩍임 등 · 물대포 · 불꽃놀이와 그 박자표.
// festival-scene 이 무대를 지으며 모은 기구 자리(beams · fxq · sparks)를 받아 메시를 만들어 group 에 넣고, update 가 매 프레임 박자에 맞춰 켜고 끈다.
// 효과가 내는 빛(flash = scene 의 fxC)은 scene 이 만들어 넘긴다 — 관객 · 바닥 셰이더와 전체 보기 점광이 같은 값을 읽고, 여기서 매 프레임 쓴다.
//
// 빛의 원칙: 빛줄기 · 레이저는 보이는 기구에서 나오고, 공기 중 밝기 ∝ 그 자리 연무 × 빛의 밀도(단면이 넓어질수록 옅다) × 시선이 지나는 두께.
//   그래서 근원에서 밝고 끝으로 옅어지며, 연무가 짙은 관객 머리 높이에서 밝고, 하늘 높이에서는 흐려진다.
// 박자(공통 수칙): beat = t * 128 / 60. 디제이 무대는 32박 한 바퀴(15초) — 불기둥은 0 · 8 · 16 · 24박, CO2 는 0 · 16박, 번쩍임은 0박과 끝 넉 박, 4 · 20박부터 넉 박씩 물대포,
//   앞 절반과 끝 넉 박에 레이저, 16박마다 불꽃놀이. 깜빡임은 박마다 한 번(초당 2.1회)을 넘지 않고, reducedMotion 이면 터지는 효과를 끄고 느린 흐름만 남긴다.
import * as THREE from 'three';
import { canvas2d, glowTexture, random } from './util.js';

const BPM = 128;
const UP = new THREE.Vector3(0, 1, 0);
const WHITE = new THREE.Color(1, 0.96, 0.9);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
// 연무 짙기(행사별). 없으면 디제이 0.85, 나머지 0.6
const HAZE = { pentaport: 0.8, seouljazz: 0.45, jarasum: 0.55 };
// 레이저 색(행사마다 채도 높은 두 색, 한 바퀴마다 번갈아): 월디페 보라 · 초록, S2O 청록 · 파랑, EDC 파랑 · 빨강, 그 밖 초록 · 빨강.
// 흰색은 빛줄기(무빙 헤드) 몫으로 남긴다 — 둘이 섞이지 않게
const LASERS = {
  wdjf: [[0.4, 0.15, 1], [0.12, 1, 0.3]],
  s2o: [[0.05, 1, 0.85], [0.1, 0.45, 1]],
  edck: [[0.12, 0.3, 1], [1, 0.1, 0.04]],
  '': [[0.12, 1, 0.25], [1, 0.08, 0.06]],
};

// 이어 붙여도 이음매가 없는 값 잡음 — R · G 두 채널이 서로 다른 무늬
function noiseTexture(rnd) {
  const N = 128, [c, x] = canvas2d(N, N), img = x.createImageData(N, N);
  const layer = (cells) => {
    const g = Array.from({ length: cells * cells }, rnd), at = (i, j) => g[((j + cells) % cells) * cells + ((i + cells) % cells)];
    return (px, py) => {
      const fx = (px / N) * cells, fy = (py / N) * cells, i = Math.floor(fx), j = Math.floor(fy), u = smooth(fx - i), v = smooth(fy - j);
      return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
    };
  };
  const r = [layer(4), layer(8), layer(16)], g = [layer(4), layer(8), layer(32)];
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const k = (py * N + px) * 4;
    img.data[k] = 255 * (0.55 * r[0](px, py) + 0.3 * r[1](px, py) + 0.15 * r[2](px, py));
    img.data[k + 1] = 255 * (0.5 * g[0](px, py) + 0.3 * g[1](px, py) + 0.2 * g[2](px, py));
    img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// 공기 중 연무 짙기(셰이더 조각) — 관객 머리 높이가 짙고 위로 갈수록 옅다. 결은 바람에 천천히 흐른다
const HAZE_GLSL = `
  uniform sampler2D noiseTex; uniform float time, hazeAmt;
  float hazeAt(vec3 p) {
    float a = texture2D(noiseTex, p.xz * 0.021 + vec2(time * 0.011, time * 0.004)).r;
    float b = texture2D(noiseTex, vec2(p.x * 0.017 + p.z * 0.009 - time * 0.008, p.y * 0.045 + time * 0.006)).g;
    float layer = 0.25 + exp(-max(p.y - 2.0, 0.0) / 9.0);
    return hazeAmt * layer * (0.12 + 2.2 * a * b);
  }`;
// 카메라를 향해 펴는 띠의 반폭(m): 멀어 px 화소보다 가늘어지면 그 굵기를 지킨다(밝기는 호출한 쪽이 반폭에 반비례로 줄인다)
const RIBBON_GLSL = `
  uniform float vh;
  float ribbonW(vec3 p, float minW, float px) { return max(minW, px * max(distance(cameraPosition, p), 0.5) * 2.0 / (projectionMatrix[1][1] * vh)); }
  vec3 ribbonSide(vec3 along, vec3 p) { vec3 s = cross(along, p - cameraPosition); return s / max(length(s), 1e-5); }`;
const END = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
// 불 · 김 · 물은 뒤의 화면을 가린다(더하기만 하면 밝은 화면 앞에서 하얗게 날아간다) — 미리 곱한 색 + 가리는 정도
const OVER = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

// beams: {o:[x,y,z], st, kind(0 하늘 · 1 관객 위 · 2 무대 안 · 3 레이저), ph, u, c} — 기구가 있는 자리. st 는 scene 의 무대(M · width · depth · height · deckH · f · s · at · hue · hue2 · power · role · fx · delay · towerSides(딜레이 타워를 세운 쪽))
// fxq: 판 효과 꼭짓점(종류 0 불기둥 · 1 CO2 · 2 번쩍임 등 · 3 물대포) · sparks: 불꽃놀이 불티(터지는 자리 · 날아가는 쪽 · 색 · 터지는 박) · pts: scene 의 haze · flare 불빛 점 메시
// id: 행사 id(행사별 효과) · low: 낮은 품질(수를 줄인다) · reducedMotion: 움직임 줄이기
export function buildFx(group, { dj, beams: fixtures, fxq, sparks, flash: fxC, time, vh, pts: { haze: hazeM, flare: flareM }, id = '', low = false, reducedMotion = false }) {
  const rnd = random(7); // 장면의 난수 흐름과 따로(효과를 바꿔도 관객 · 나무 자리가 그대로)
  const noiseTex = noiseTexture(rnd), glowTex = glowTexture();
  const hazeAmt = { value: HAZE[id] ?? (dj ? 0.85 : 0.6) };
  const common = { noiseTex: { value: noiseTex }, time, hazeAmt };
  const burst = dj && !reducedMotion; // 터지는 효과
  const sc = low ? 0.4 : 1;
  const stages = [...new Set(fixtures.map((b) => b.st))];
  const main = stages.find((st) => st.role === 'main') ?? stages[0];
  const at = (st, x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(st.M);
  const V = new THREE.Vector3(), dir = new THREE.Vector3(), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), cc = new THREE.Color();
  const bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3();
  // 무대 축(옆 s, 앞 f)에서의 [좌우 각, 올려본 각] → 겨누는 쪽
  const aimAt = (st, yaw, el, out) => { const ce = Math.cos(el); return out.set(Math.sin(yaw) * ce * st.s[0] + Math.cos(yaw) * ce * st.f[0], Math.sin(el), Math.sin(yaw) * ce * st.s[1] + Math.cos(yaw) * ce * st.f[1]); };
  const add = (o, name) => { o.frustumCulled = false; o.name = name; group.add(o); return o; };
  const instGeo = (base, n, attrs) => {
    const g = new THREE.InstancedBufferGeometry().copy(base);
    g.instanceCount = n;
    for (const [k, [a, size]] of Object.entries(attrs)) g.setAttribute(k, new THREE.InstancedBufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), size));
    return g;
  };

  // 점(불티 · 물방울 · 번쩍임) 공통: 크기는 m, 멀어 기준 화소보다 작아지면 크기 대신 밝기를 줄인다
  const POINT_GLSL = `
    uniform float vh;
    float pointPx(vec4 mv, float size) {
      float px = size * projectionMatrix[1][1] * vh * 0.5 / max(0.1, -mv.z), mn = 1.6 * vh / 900.0;
      gl_PointSize = clamp(px, mn, vh * 0.3);
      return min(1.0, (px * px) / (mn * mn));
    }`;
  const points = (name, n, attrs, uniforms, vertex, shape = 'texture2D(map, gl_PointCoord).a') => {
    const geo = new THREE.BufferGeometry();
    for (const [k, [a, size]] of Object.entries(attrs)) geo.setAttribute(k, new THREE.BufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), size));
    if (!geo.attributes.position) geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); // 자리는 셰이더가 정한다
    return add(new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { ...common, vh, map: { value: glowTex }, ...uniforms },
      vertexShader: `${POINT_GLSL}\nuniform float time; varying vec3 vC;\n${vertex}`,
      fragmentShader: `uniform sampler2D map; varying vec3 vC;\nvoid main() { gl_FragColor = vec4(vC * ${shape}, 1.0);${END}\n}`,
      ...ADD,
    })), name);
  };

  // ---- 판 효과 자리(fxq: 꼭짓점 여섯이 판 하나) → 종류별 기구 ----
  const flames = [], co2 = [], jets = [], strobe = { position: [], off: [], uv: [], inf: [] };
  const seenDev = new Set();
  for (let v = 0; v < fxq.inf.length / 4; v += 6) {
    const kind = fxq.inf[v * 4], p = fxq.position.slice(v * 3, v * 3 + 3);
    if (kind === 2) { // 번쩍임 등은 판 그대로
      for (const [name, size] of [['position', 3], ['off', 3], ['uv', 2], ['inf', 4]]) strobe[name].push(...fxq[name].slice(v * size, (v + 6) * size));
      continue;
    }
    const key = kind + ':' + p.map((x) => x.toFixed(2)).join(',');
    if (seenDev.has(key)) continue;
    seenDev.add(key);
    if (kind === 0) flames.push(p);
    else if (kind === 1) co2.push(p);
    else jets.push([...p, fxq.inf[v * 4 + 2], fxq.inf[v * 4 + 3]]); // 쏘는 자리 + 떨어지는 곳까지 [dx, dz]
  }

  // ---- 1. 빛줄기: 기구 → 역할(하늘 · 앞 · 무대 안)과 무대 안 가로 위치 ----
  const ROLE = ['sky', 'front', 'floor'];
  const movers = [], seen = {};
  fixtures.forEach((b) => {
    if (b.kind === 3) return;
    const key = b.st.i + ':' + b.kind;
    seen[key] = (seen[key] ?? 0) + 1;
    if ((seen[key] - 1) % ((low ? 2 : 1) * (dj ? 1 : 2))) return; // low 는 둘에 하나, 록 · 재즈는 수를 반으로(대신 굵게)
    const k = movers.length;
    // 굵기 섞기: 디제이는 셋에 하나가 굵고 옅은 빛(층이 생긴다), 록 · 재즈는 모두 1.5배 굵게
    movers.push({ st: b.st, o: new THREE.Vector3(...b.o), role: ROLE[b.kind], u: clamp(b.u * 2, -1.4, 1.4), tint: b.c, odd: k % 2, white: dj && k % 4 === 3, fat: dj ? (k % 3 === 0 ? 2.2 : 1) : id === 'pentaport' && k % 3 === 0 ? 3 : 1.5, c: b.c.clone() });
  });
  const n = movers.length;
  // 꼭짓점이 렌즈인 원뿔(길이 1, 반지름 1 — 인스턴스 행렬이 길이 · 폭을 준다). 뒷면만 그려 한 화소에 한 번 칠한다(카메라가 원뿔 안이어도 보인다)
  const beamMesh = add(new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, low ? 10 : 16, 1, true).rotateX(Math.PI).translate(0, 0.5, 0), new THREE.ShaderMaterial({
    uniforms: { ...common },
    vertexShader: `
      varying vec3 vW, vO, vA, vCol; varying float vLen, vWide, vFar;
      void main() {
        mat4 im = modelMatrix * instanceMatrix;
        // 멀리서(전체 보기) 보면 가는 빛줄기가 한 화소 아래로 사라진다 — 거리만큼 굵히고 그만큼 밝혀 부채가 읽히게, 하늘로 선 것은 길게
        float far = smoothstep(60.0, 260.0, distance(cameraPosition, im[3].xyz));
        vec3 ax = normalize(im[1].xyz);
        float lk = 1.0 + 0.25 * far * step(0.3, ax.y), wk = 1.0 + 0.5 * far;   // 굵히는 몫은 1.5배 안 — 더 굵으면 회색 연기 기둥이 된다
        vec4 wp = im * vec4(position.x * wk, position.y * lk, position.z * wk, 1.0);
        vW = wp.xyz; vO = im[3].xyz;
        vLen = length(im[1].xyz) * lk; vA = ax; vWide = min(length(im[0].xyz) / length(im[1].xyz) * wk / lk, mix(1.0, 0.12, far)); vFar = far;
        vCol = instanceColor * (1.0 + 0.6 * far);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      varying vec3 vW, vO, vA, vCol; varying float vLen, vWide, vFar;
      ${HAZE_GLSL}
      void main() {
        // 시선과 빛줄기 축이 가장 가까운 점 → 그 점에서 축까지 거리 / 원뿔 반지름 = 단면 안 위치
        vec3 rd = normalize(vW - cameraPosition), w0 = cameraPosition - vO;
        float b = dot(rd, vA), d = dot(rd, w0), e = dot(vA, w0), den = max(1.0 - b * b, 1e-4);
        float s = clamp((e - b * d) / den, 0.0, vLen);
        vec3 q = vO + vA * s, pc = cameraPosition + rd * max((b * e - d) / den, 0.0);
        float r = max(s * vWide, 0.05), x = length(pc - q) / r;
        float prof = sqrt(max(0.0, 1.0 - x * x));                 // 가장자리로 갈수록 시선이 지나는 두께가 준다
        float thick = min(1.0 / max(sqrt(den), 0.3), 2.5);        // 축을 따라 보면 두께가 길다(카메라를 덮지 않게 묶는다)
        float k = prof * thick * 0.6 / (0.6 + r) * (1.0 - smoothstep(vLen * mix(0.55, 0.2, vFar), vLen, s)) * hazeAt(q) * smoothstep(2.0, 16.0, distance(q, cameraPosition));
        gl_FragColor = vec4(vCol * k, 1.0);
        ${END}
      }`,
    ...ADD, side: THREE.BackSide,
  }), Math.max(1, n)), 'fx-beams');
  beamMesh.count = n;
  beamMesh.setColorAt(0, cc.setRGB(0, 0, 0)); // 셰이더를 미리 지을 때 instanceColor 가 있어야 한다
  // 렌즈 번짐: 겨눈 쪽이 카메라에 가까울수록 크고 밝다(정면이면 눈부시게 블룸에 걸린다)
  const lensPos = new Float32Array(n * 3), lensDir = new Float32Array(n * 3), lensCol = new Float32Array(n * 3);
  const lens = points('fx-lens', n, { position: [lensPos, 3], dir: [lensDir, 3], color: [lensCol, 3] }, {}, `
    attribute vec3 dir, color;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      float face = pow(max(dot(dir, normalize(cameraPosition - position)), 0.0), 6.0);
      vC = color * (0.4 + 4.0 * face) * pointPx(mv, 0.4 + 2.5 * face);
    }`);

  // ---- 2. 연무: 무대 앞 공기층. 카메라 쪽으로 세로축만 돌아 서는 판(무대마다 몇 줄) ----
  const hz = [];
  stages.forEach((st) => {
    const rows = low ? (st.role === 'main' ? 2 : 1) : st.role === 'main' ? 4 : 2;
    for (let k = 0; k < rows; k++) {
      const v = (st.width / 52) * [3, 12, 24, 40][k] + 1, w = st.width * (1.15 + v / 40), h = st.height * 0.55 + v * 0.12;
      const [x, z] = st.at((rnd() - 0.5) * st.width * 0.15, v);
      const fall = st.power * Math.exp(-v / (st.width * 1.1));
      hz.push({ p: [x, 0, z, rnd() * 50], s: [w, h], c1: st.hue.clone().lerp(WHITE, 0.2).multiplyScalar(fall), c2: st.hue2.clone().lerp(WHITE, 0.2).multiplyScalar(fall) });
    }
  });
  const mist = { value: 0 }; // S2O 물안개(물대포가 켜지면 객석 위 공기가 희게 짙어진다)
  add(new THREE.Mesh(instGeo(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), hz.length, {
    iPos: [hz.flatMap((h) => h.p), 4], iSize: [hz.flatMap((h) => h.s), 2], iC1: [hz.flatMap((h) => h.c1.toArray()), 3], iC2: [hz.flatMap((h) => h.c2.toArray()), 3],
  }), new THREE.ShaderMaterial({
    uniforms: { ...common, mist },
    vertexShader: `
      attribute vec4 iPos; attribute vec2 iSize; attribute vec3 iC1, iC2;
      varying vec2 vUv; varying vec3 vW, vC1, vC2; varying float vSeed;
      void main() {
        vec3 to = cameraPosition - iPos.xyz; to.y = 0.0;
        vec3 side = normalize(vec3(to.z, 0.0, -to.x) + 1e-5);
        vec3 wp = iPos.xyz + side * position.x * iSize.x + vec3(0.0, position.y * iSize.y, 0.0);
        vUv = uv; vW = wp; vC1 = iC1; vC2 = iC2; vSeed = iPos.w;
        // 카메라가 판 바로 곁이면(그 판이 화면을 다 덮는데 거의 투명하다) 그리지 않는다
        gl_Position = length(to) < 5.0 ? vec4(0.0) : projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: `
      uniform float mist;
      varying vec2 vUv; varying vec3 vW, vC1, vC2; varying float vSeed;
      ${HAZE_GLSL}
      void main() {
        float edge = smoothstep(0.0, 0.35, vUv.x) * (1.0 - smoothstep(0.65, 1.0, vUv.x)) * smoothstep(0.0, 0.1, vUv.y) * pow(max(1.0 - vUv.y, 0.0), 1.3);
        float n = texture2D(noiseTex, vec2(vUv.x * 1.3 + vSeed + time * 0.013, vUv.y * 0.7 - time * 0.009)).r;
        n *= texture2D(noiseTex, vec2(vUv.x * 2.1 - time * 0.008, vUv.y * 1.4 + vSeed)).g;
        float near = smoothstep(5.0, 18.0, distance(cameraPosition, vW));
        vec3 c = mix(vC1, vC2, smoothstep(0.2, 0.8, vUv.x)) * (0.13 + 0.25 * mist) + vec3(0.5, 0.6, 0.7) * 0.05 * mist;
        gl_FragColor = vec4(c * edge * near * hazeAmt * (0.2 + 2.4 * n), 1.0);
        ${END}
      }`,
    ...ADD, side: THREE.DoubleSide,
  })), 'fx-haze');

  // ---- 3. 레이저: 무대 앞 모서리 · 가운데 기둥 꼭대기의 기구에서 관객 머리 위를 가르는 선 다발과 얇은 부채 시트 ----
  const NL = low ? 4 : 8; // 레이저 하나에 선 수
  const towers = stages.flatMap((st) => (st.delay ? st.towerSides.map((sx) => [...st.at(sx * st.delay[0], st.delay[1]), st.height * 0.55 + 1.5]) : []));
  const lz = [];
  if (dj) stages.forEach((st) => {
    if (!st.fx?.includes('laser')) return;
    const top = fixtures.filter((b) => b.kind === 3 && b.st === st).map((b) => b.o.join()).filter((k, i, a) => a.indexOf(k) === i).map((k) => new THREE.Vector3(...k.split(',').map(Number)));
    const deck = (st.role === 'main' ? [-0.44, -0.2, 0.2, 0.44] : [-0.42, 0.42]).map((u) => at(st, u * st.width, st.deckH + 0.32, -0.35));
    // 짝: 좌우로 마주 보는 두 기구(앞 모서리 바깥 둘 · 안쪽 둘 · 꼭대기 둘). 한 박에 한 짝만 쏜다
    const np = Math.floor(deck.length / 2) + (top.length ? 1 : 0);
    [...deck, ...top].forEach((p, i) => {
      const u = ((p.x - st.pos[0]) * st.s[0] + (p.z - st.pos[1]) * st.s[1]) / (st.width / 2);
      lz.push({ st, p, u, side: Math.sign(u) || 1, deck: i < deck.length, pair: i < deck.length ? Math.min(i, deck.length - 1 - i) : np - 1, np });
    });
  });
  const pal = (LASERS[id] ?? LASERS['']).map((c) => new THREE.Color(...c));
  const lzOn = { value: 0 }, lzCol = { value: pal[0].clone() };
  // 기구: 무대 앞 모서리에 놓인 작은 검은 상자와 빛 나가는 구멍(꼭대기 레이저는 scene 의 기둥 위 등 받침을 쓴다)
  const deckLz = lz.filter((L) => L.deck);
  const lzBody = add(new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 0.3, 0.45), new THREE.MeshBasicMaterial({ color: 0x07080b }), Math.max(1, deckLz.length)), 'fx-laser-body');
  lzBody.count = deckLz.length;
  deckLz.forEach((L, i) => lzBody.setMatrixAt(i, m4.compose(V.copy(L.p).setY(L.p.y - 0.12), q4.setFromAxisAngle(UP, Math.atan2(L.st.f[0], L.st.f[1])), s3.set(1, 1, 1))));
  // 레이저 창: 쏘는 기구에서만 작은 밝은 점
  const srcOn = new Float32Array(lz.length);
  const lzSrc = points('fx-laser-src', lz.length, { position: [lz.flatMap((L) => L.p.toArray()), 3], on: [srcOn, 1] }, { lzOn, lzCol }, `
    attribute float on; uniform float lzOn; uniform vec3 lzCol;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      vC = lzCol * lzOn * on * 2.5 * pointPx(mv, 0.35);
    }`);
  // 선: 카메라를 향해 펴는 띠 — 1~2 화소의 심과 옅은 번짐. 가늘어지는 만큼 밝기를 줄여 멀리서도 반짝이지 않는다
  const lnO = new Float32Array(lz.length * NL * 3), lnD = new Float32Array(lz.length * NL * 3);
  const lnGeo = instGeo(new THREE.PlaneGeometry(1, 2).translate(0.5, 0, 0), lz.length * NL, { iO: [lnO, 3], iD: [lnD, 3] });
  const lines = add(new THREE.Mesh(lnGeo, new THREE.ShaderMaterial({
    uniforms: { ...common, vh, lzOn, lzCol },
    vertexShader: `
      attribute vec3 iO, iD; varying vec3 vW; varying float vAcross, vS, vEnd, vK;
      ${RIBBON_GLSL}
      void main() {
        vec3 p = iO + iD * position.x;
        float w = ribbonW(p, 0.012, 1.0) * 4.0;                  // 심의 네 배 폭(번짐 자리)
        vW = p + ribbonSide(iD, p) * position.y * w;
        vAcross = position.y * 4.0; vS = length(iD) * position.x; vEnd = position.x; vK = 0.048 / w;
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: `
      uniform float lzOn; uniform vec3 lzCol; varying vec3 vW; varying float vAcross, vS, vEnd, vK;
      ${HAZE_GLSL}
      void main() {
        float a = abs(vAcross), prof = exp(-a * a * 2.5) + 0.08 * exp(-a * 1.2);   // 심 + 옅은 번짐
        // 근원에서 밝고 40~60m 에서 사라진다(빛이 연무에 흩어져 줄어든다), 끝은 부드럽게 끊긴다
        float k = prof * vK * exp(-vS / 30.0) * (1.0 - smoothstep(0.7, 1.0, vEnd)) * hazeAt(vW) * lzOn * smoothstep(3.0, 18.0, distance(cameraPosition, vW));
        gl_FragColor = vec4(lzCol * min(k * 3.0, 1.6), 1.0);
        ${END}
      }`,
    ...ADD, side: THREE.DoubleSide,
  })), 'fx-lines');
  // 시트: 레이저마다 삼각형 하나(꼭짓점이 레이저, 끝이 부채). 안쪽에 훑는 줄무늬
  const shGeo = new THREE.BufferGeometry();
  shGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -1, 0, 1, 1, 0, 1], 3));
  shGeo.setAttribute('fan', new THREE.Float32BufferAttribute([0, 0, -1, 1, 1, 1], 2));
  const sheet = { value: 0 };
  const sheets = add(new THREE.InstancedMesh(shGeo, new THREE.ShaderMaterial({
    uniforms: { ...common, lzOn, lzCol, sheet },
    vertexShader: `
      attribute vec2 fan; varying vec2 vF; varying vec3 vW;
      void main() { vF = fan; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `
      uniform float lzOn, sheet; uniform vec3 lzCol; varying vec2 vF; varying vec3 vW;
      ${HAZE_GLSL}
      void main() {
        float a = vF.x / max(vF.y, 1e-3), scan = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(a * 23.0 + time * ${reducedMotion ? '0.72' : '9.0'}), 6.0);
        float k = scan * (1.0 - smoothstep(0.55, 1.0, vF.y)) / (0.4 + vF.y * 6.0) * hazeAt(vW) * lzOn * sheet * smoothstep(4.0, 25.0, distance(cameraPosition, vW));
        gl_FragColor = vec4(lzCol * k * 0.3, 1.0);
        ${END}
      }`,
    ...ADD, side: THREE.DoubleSide,
  }), Math.max(1, lz.length)), 'fx-sheets');
  sheets.count = lz.length;
  // 딜레이 타워를 뚫지 않게: 선이 타워 곁(3m 안)을 지나면 꼭대기 2m 위로 넘어가게 올린다
  const overTowers = (o, d) => {
    for (const [tx, tz, top] of towers) {
      const rx = tx - o.x, rz = tz - o.z, dd = d.x * d.x + d.z * d.z, s = (rx * d.x + rz * d.z) / dd;
      if (s <= 0 || s >= 1 || Math.hypot(rx - d.x * s, rz - d.z * s) > 3) continue;
      d.y = Math.max(d.y, (top + 2 - o.y) / s);
    }
  };

  // ---- 4. 불기둥 · CO2: 무대 앞에서 솟는 기둥(카메라 쪽으로 세로축만 돌아 선다) ----
  const flameT = { value: 99 }, flameE = { value: 0 }, co2T = { value: 99 }, co2E = { value: 0 };
  const column = (name, list, uniforms, frag, size) => add(new THREE.Mesh(instGeo(new THREE.PlaneGeometry(1, 1, 1, 8).translate(0, 0.5, 0), list.length, {
    iPos: [list.flatMap((p, i) => [...p, i * 7.31]), 4],
  }), new THREE.ShaderMaterial({
    uniforms: { ...common, ...uniforms },
    vertexShader: `
      attribute vec4 iPos; uniform float eT, eE; varying vec2 vUv; varying float vSeed;
      void main() {
        vec3 to = cameraPosition - iPos.xyz; to.y = 0.0;
        vec3 side = normalize(vec3(to.z, 0.0, -to.x) + 1e-5);
        ${size}
        vec3 wp = iPos.xyz + side * position.x * wd * mix(1.0, top, uv.y) + vec3(0.0, uv.y * h, 0.0);
        vUv = uv; vSeed = iPos.w;
        gl_Position = eE > 0.001 ? projectionMatrix * viewMatrix * vec4(wp, 1.0) : vec4(0.0);
      }`,
    fragmentShader: `
      uniform float eT, eE; uniform vec3 tint; varying vec2 vUv; varying float vSeed;
      uniform sampler2D noiseTex; uniform float time;
      void main() {
        ${frag}
        ${END}
      }`,
    ...OVER, side: THREE.DoubleSide,
  })), name);
  // 불기둥: 좁은 노즐의 희고 노란 심에서 솟아 위로 넓어지며 주황 → 검붉게 식고, 꼭대기는 혀 몇 덩이로 끊겨 떠오르며 그 위에 그을음이 남는다.
  // 가장자리는 크기가 다른 잡음 셋(fbm)으로 높이 따라 흔들어 세로 결이 보이지 않게 한다. 높이 9m(무대 높이의 절반 남짓)
  if (burst && flames.length) column('fx-flames', flames, { eT: flameT, eE: flameE }, `
    float y = vUv.y, x = vUv.x - 0.5, s = fract(vSeed * 0.37);
    vec2 q = vec2(vUv.x * 1.3 + vSeed, y * (0.75 + 0.3 * s) - time * (2.2 + 0.8 * s));
    float n = 0.5 * texture2D(noiseTex, q).r + 0.3 * texture2D(noiseTex, q * 2.1 + 0.37).g + 0.2 * texture2D(noiseTex, q * 4.3 - 0.11).r;
    float wdt = mix(0.06, 0.42, smoothstep(0.0, 0.55, y)) * (0.55 + 0.9 * n);
    float d = abs(x + (n - 0.5) * 0.3 * y + (s - 0.5) * 0.25 * y * y);   // 기둥마다 위가 한쪽으로 휜다
    float body = (1.0 - smoothstep(wdt * 0.7, wdt, d)) * smoothstep(0.0, 0.03, y);
    body *= clamp(1.0 - smoothstep(0.35 + 0.2 * s, 0.95, y) * (1.6 - 2.0 * n), 0.0, 1.0);          // 꼭대기에서 잡음이 몸통을 끊는다
    float core = (1.0 - smoothstep(0.0, 0.45, y)) * (1.0 - smoothstep(0.0, wdt * 0.5, d));
    vec3 c = mix(mix(vec3(1.0, 0.42, 0.07), vec3(0.4, 0.05, 0.02), smoothstep(0.35, 0.9, y)), vec3(1.0, 0.85, 0.5) * 1.6, core);
    float smoke = smoothstep(0.7, 1.0, y) * (1.0 - smoothstep(0.2, 0.5, d)) * n * (1.0 - body) * 0.5;   // 그을음: 빛 없이 뒤를 조금 가린다
    gl_FragColor = (vec4(c * body, body * mix(1.0, 0.85, smoothstep(0.3, 0.5, y))) + vec4(0.0, 0.0, 0.0, smoke)) * eE;   // 아래 3분의 1은 불투명 — 뒤 LED 가 비치지 않는다`, `
    float s = fract(iPos.w * 0.37), e = max(eT - 0.12 * fract(iPos.w * 0.53), 0.0);   // 기둥마다 높이 ±15%, 시작이 0.1초 안팎 엇갈린다
    float h = (0.85 + 0.3 * s) * (9.0 * smoothstep(0.0, 0.12, e) + max(e - 0.3, 0.0) * 6.0), wd = 3.6, top = 1.3;`);
  // CO2: 노즐에서 2~4m 짧고 굵게 터져 곧바로 뭉게 김으로 퍼진다. 빛을 내지 않고 무대 빛을 받아 물든 반쯤 불투명한 김
  if (burst && co2.length) column('fx-co2', co2, { eT: co2T, eE: co2E, tint: { value: main.hue.clone().lerp(WHITE, 0.5) } }, `
    float y = vUv.y, x = abs(vUv.x - 0.5) * 2.0;
    vec2 q = vec2(vUv.x * 1.1 + vSeed, y * 0.8 - time * 0.9);
    float n = 0.55 * texture2D(noiseTex, q).r + 0.45 * texture2D(noiseTex, q * 2.3 + 0.5).g;
    float a = (1.0 - smoothstep(0.3 + 0.5 * n, 1.0, x)) * smoothstep(0.0, 0.06, y) * (1.0 - smoothstep(0.5, 1.0, y + (n - 0.5) * 0.4));
    a = clamp(a * (0.6 + 0.8 * n), 0.0, 1.0) * 0.6;
    vec3 c = mix(vec3(0.75, 0.8, 0.88), tint, 0.4) * 0.35;
    gl_FragColor = vec4(c * a, a) * eE;`, `
    float h = 3.5 * smoothstep(0.0, 0.15, eT) + eT * 2.5, wd = 1.2 + 4.0 * smoothstep(0.0, 1.5, eT), top = 1.8;`);

  // ---- 5. 번쩍임 등: 기둥 꼭대기의 흰 띠(festival-scene 이 놓은 판 그대로) ----
  const blinkE = { value: 0 };
  if (strobe.position.length) {
    const geo = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(strobe)) geo.setAttribute(name, new THREE.Float32BufferAttribute(a, name === 'uv' ? 2 : name === 'inf' ? 4 : 3));
    add(new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { blinkE },
      vertexShader: `
        attribute vec3 off; varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position + off, 1.0); }`,
      fragmentShader: `
        uniform float blinkE; varying vec2 vUv;
        void main() {
          float x = abs(vUv.x - 0.5) * 2.0;
          gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * 0.9 * (1.0 - smoothstep(0.7, 1.0, x)) * blinkE, 0.0);
          ${END}
        }`,
      ...OVER, side: THREE.DoubleSide,
    })), 'fx-strobe');
  }

  // ---- 6. 물대포(S2O): 객석으로 쏘는 포물선 물줄기 + 끝에서 부서져 무대 빛에 반짝이는 물방울 ----
  const waterE = { value: 0 };
  const WATER_GLSL = `
    // 쏘는 자리에서 2.4초 만에 [dx, dz] 앞에 떨어지는 포물선. 물줄기가 좌우로 천천히 훑는다
    vec3 water(vec3 at, vec2 land, float k, float age, out vec3 vel) {
      float sw = sin(time * 0.55 + k * 1.9) * 0.22, c = cos(sw), s = sin(sw);
      vec2 h = vec2(land.x * c - land.y * s, land.x * s + land.y * c) / 2.4;
      vel = vec3(h.x, 11.8 - 9.8 * age, h.y);
      return at + vec3(h.x * age, 11.8 * age - 4.9 * age * age, h.y * age);
    }`;
  if (burst && jets.length) {
    const tint = { value: new THREE.Color(0.8, 0.95, 1.0).lerp(main.hue, 0.3) }; // 물빛: 희고 푸른 바탕에 무대 색을 30%만
    add(new THREE.Mesh(instGeo(new THREE.PlaneGeometry(1, 1, 32, 1).translate(0.5, 0.5, 0), jets.length, {
      iAt: [jets.flatMap((j) => j.slice(0, 3)), 3], iLand: [jets.flatMap((j) => j.slice(3)), 2], iK: [jets.map((_, i) => i), 1],
    }), new THREE.ShaderMaterial({
      uniforms: { ...common, vh, waterE, tint },
      vertexShader: `
        attribute vec3 iAt; attribute vec2 iLand; attribute float iK; uniform float time, waterE; varying vec2 vUv; varying float vK;
        ${WATER_GLSL}
        ${RIBBON_GLSL}
        void main() {
          float reach = waterE * 2.6;                              // 켜지면 물줄기 앞머리가 나아간다
          vec3 vel, p = water(iAt, iLand, iK, uv.x * min(reach, 2.6), vel);
          float w = ribbonW(p, 0.1 + uv.x * 0.45, 1.5);            // 날며 조금 굵어진다(퍼짐은 물방울 · 안개가 맡는다)
          p += ribbonSide(vel, p) * (uv.y - 0.5) * w * 2.0;
          vUv = uv; vK = (0.1 + uv.x * 0.45) / w;
          gl_Position = waterE > 0.001 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(0.0);
        }`,
      fragmentShader: `
        uniform sampler2D noiseTex; uniform float time, waterE; uniform vec3 tint; varying vec2 vUv; varying float vK;
        void main() {
          float r = abs(vUv.y - 0.5) * 2.0;
          float rim = mix(0.35, 1.0, r * r) * (1.0 - smoothstep(0.8, 1.0, r));             // 반투명 원통: 가장자리가 무대 빛을 비춰 밝다
          float lump = smoothstep(0.4, 0.75, texture2D(noiseTex, vec2(vUv.x * 14.0 - time * 3.0, vUv.y * 0.8 + vUv.x * 3.0)).r);
          float solid = 1.0 - smoothstep(0.25, 0.4, vUv.x);                                // 포물선 꼭대기 앞까지는 끊기지 않는다
          float k = rim * mix(0.45 + 0.55 * lump, 1.0, solid) * (1.0 - smoothstep(0.5, 1.0, vUv.x)) * waterE * vK;   // 그 뒤로 덩이가 비치며 가늘어진다(점선이 되지 않게)
          gl_FragColor = vec4(tint * k * 0.8, k * mix(0.2, 0.35, solid));
          ${END}
        }`,
      ...OVER, side: THREE.DoubleSide,
    })), 'fx-jets');
    // 대포 몸통: 노즐 아래 검은 상자(떨어지는 쪽을 본다)
    const body = add(new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.5, 1.0), new THREE.MeshBasicMaterial({ color: 0x07080b }), jets.length), 'fx-cannon-body');
    jets.forEach((j, i) => body.setMatrixAt(i, m4.compose(V.set(j[0], j[1] - 0.35, j[2]), q4.setFromAxisAngle(UP, Math.atan2(j[3], j[4])), s3.set(1, 1, 1))));
    // 물안개: 포물선 꼭대기 둘레의 둥근 김(물줄기마다 열 덩이). 무대 빛이 김 뒤에서 카메라 쪽으로 지날 때(앞 산란)만 밝다
    const MN = 10;
    points('fx-mist', jets.length * MN, {
      at: [jets.flatMap((j) => Array(MN).fill(j.slice(0, 3)).flat()), 3],
      land: [jets.flatMap((j) => Array(MN).fill(j.slice(3)).flat()), 2],
      seed: [Array.from({ length: jets.length * MN }, (_, i) => [rnd(), rnd(), rnd(), Math.floor(i / MN)]).flat(), 4],
    }, { waterE, tint, mist, lightP: { value: at(main, 0, main.height * 0.6, -main.depth * 0.3) } }, `
      attribute vec3 at; attribute vec2 land; attribute vec4 seed; uniform float waterE, mist; uniform vec3 tint, lightP;
      ${WATER_GLSL}
      void main() {
        vec3 vel, p = water(at, land, seed.w, 0.8 + seed.x * 1.4, vel) + (seed.yzx - 0.5) * vec3(4.0, 2.0, 4.0);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float g = max(dot(normalize(p - lightP), normalize(cameraPosition - p)), 0.0);
        vC = tint * 0.014 * (0.25 + 2.5 * g * g * g) * max(waterE, mist) * pointPx(mv, 2.0 + seed.z * 2.0);
      }`, 'pow(max(1.0 - dot(gl_PointCoord - 0.5, gl_PointCoord - 0.5) * 4.0, 0.0), 2.0)'); // 둘레로 갈수록 스러진다(원판으로 끊겨 보이지 않게)
    const NW = Math.round(260 * sc), N = jets.length * NW;
    points('fx-water', N, {
      at: [jets.flatMap((j) => Array(NW).fill(j.slice(0, 3)).flat()), 3],
      land: [jets.flatMap((j) => Array(NW).fill(j.slice(3)).flat()), 2],
      seed: [Array.from({ length: N }, (_, i) => [rnd(), rnd(), rnd(), Math.floor(i / NW)]).flat(), 4],
    }, { waterE, tint }, `
      attribute vec3 at; attribute vec2 land; attribute vec4 seed; uniform float waterE; uniform vec3 tint;
      ${WATER_GLSL}
      void main() {
        float life = 3.2, age = fract(seed.x + time / life) * life;
        vec3 vel, p = water(at, land, seed.w, age, vel);
        p += (vec3(seed.y, seed.z, fract(seed.y * 9.1)) - 0.5) * max(age - 0.9, 0.0) * 3.0; // 끝에서 부서져 흩어진다
        p.y = max(p.y, 0.1);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float glint = 0.5 + 1.6 * step(0.92, fract(seed.z * 13.0 + time * 0.7));
        vC = tint * waterE * 0.12 * glint * smoothstep(0.8, 1.5, age) * (1.0 - smoothstep(life * 0.75, life, age)) * pointPx(mv, 0.08 + age * 0.12);
      }`, '(1.0 - smoothstep(0.5, 1.0, length(gl_PointCoord - 0.5) * 2.0))'); // 꼬리 없는 둥근 점
  }

  // ---- 7. 불꽃놀이: 무대 뒤 하늘 — 솟는 불씨 → 가운데 번쩍임 → 속도만큼 꼬리를 끄는 불티. EDC 는 하늘 가득 더 높이 ----
  const pb = { value: 0 }; // 한 바퀴 안의 박(0~32)
  const shells = []; // [x, y, z, R, 터지는 박, r, g, b]
  for (let i = 0; i < sparks.ph.length; i++) {
    const p = sparks.position.slice(i * 3, i * 3 + 3), ph = sparks.ph[i];
    if (shells.some((s) => s[4] === ph && s[0] === p[0])) continue;
    shells.push([...p, Math.hypot(...sparks.dir.slice(i * 3, i * 3 + 3)) / 0.93, ph, ...sparks.color.slice(i * 3, i * 3 + 3)]);
  }
  if (id === 'edck' && main) { // 'fireworks over Incheon' — 무대 뒤 하늘 넓게, 박마다 어긋나게 여섯 발 더
    const cols = [main.hue, main.hue2, new THREE.Color(1, 0.72, 0.3), WHITE];
    for (let k = 0; k < 6; k++) {
      const p = at(main, (k / 5 - 0.5) * main.width * 1.8, main.height + 45 + rnd() * 35, -main.depth - 30 - rnd() * 30), c = cols[k % 4].clone().lerp(WHITE, 0.25);
      shells.push([p.x, p.y, p.z, 30 + rnd() * 12, 2 + k * 2.4, c.r, c.g, c.b]);
    }
  }
  const FWC = [[1, 0.7, 0.22], [1, 0.16, 0.07], [0.25, 1, 0.35], [0.7, 0.3, 1]];
  shells.forEach((s, i) => s.splice(5, 3, ...FWC[i % FWC.length]));
  const NS = low ? 110 : 280, NSP = shells.length * NS;
  if (burst && shells.length) {
    const sAttr = (f) => shells.flatMap((s) => Array(NS).fill(0).flatMap(() => f(s)));
    const dirs = [];
    for (let i = 0; i < NSP; i++) { const z = rnd() * 2 - 1, a = rnd() * 6.283, r = Math.sqrt(1 - z * z), R = shells[Math.floor(i / NS)][3] * (0.8 + 0.2 * rnd()); dirs.push(Math.cos(a) * r * R, z * R, Math.sin(a) * r * R, rnd()); }
    const FW_GLSL = `
      uniform float pb;
      float tauOf(float ph) { return mod(pb - ph, 16.0) / 2.1333; }  // 터진 뒤 흐른 시간(초) — 16박마다 한 번
      vec3 fwAt(vec3 c, vec3 d, float t) { return c + d * (1.0 - exp(-2.4 * t)) - vec3(0.0, 2.0 * t * t, 0.0); }`;
    add(new THREE.Mesh(instGeo(new THREE.PlaneGeometry(1, 2).translate(0.5, 0, 0), NSP, {
      iC: [sAttr((s) => s.slice(0, 3)), 3], iPh: [sAttr((s) => [s[4]]), 1], iCol: [sAttr((s) => s.slice(5, 8)), 3], iD: [dirs, 4],
    }), new THREE.ShaderMaterial({
      uniforms: { ...common, vh, pb },
      vertexShader: `
        attribute vec3 iC, iCol; attribute vec4 iD; attribute float iPh; varying vec3 vC; varying float vAcross, vAlong, vTau;
        ${FW_GLSL}
        ${RIBBON_GLSL}
        void main() {
          float tau = tauOf(iPh), life = 2.6 + 1.2 * iD.w;
          vec3 head = fwAt(iC, iD.xyz, tau), tail = fwAt(iC, iD.xyz, max(tau - 0.11, 0.0));   // 꼬리 = 0.11초 전 자리(빠를수록 길다)
          vec3 p = mix(tail, head, position.x);
          float w = ribbonW(p, 0.1, 1.3);
          p += ribbonSide(head - tail + vec3(0.0, 1e-4, 0.0), p) * position.y * w;
          vAcross = position.y; vAlong = position.x; vTau = tau;
          float on = step(tau, life);
          float twinkle = tau > 1.2 ? step(0.45, fract(iD.w * 17.0 + tau * 3.1)) : 1.0;   // 사그라질 때 반짝반짝 꺼진다(불티마다 어긋나 화면은 깜빡이지 않는다)
          vC = iCol * 1.8 * min(1.0, 0.3 + tau * 4.0) * pow(max(1.0 - tau / life, 0.0), 1.4) * twinkle * min(1.0, 0.1 / w);   // 터진 첫 0.2초는 덜 밝게 — 한데 겹친 불티가 블룸으로 하늘을 덮지 않게
          gl_Position = on > 0.5 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(0.0);
        }`,
      fragmentShader: `
        varying vec3 vC; varying float vAcross, vAlong, vTau;
        void main() {
          // 터진 첫 0.3초는 꼬리 끝을 0 으로 — 가운데에 모이는 꼬리 끝이 덩어리로 빛나 블룸으로 번지지 않게
          gl_FragColor = vec4(vC * (1.0 - vAcross * vAcross) * mix(vAlong * vAlong, 0.25 + 0.75 * vAlong, smoothstep(0.1, 0.3, vTau)), 1.0);
          ${END}
        }`,
      ...ADD, side: THREE.DoubleSide,
    })), 'fx-fireworks');
    // 발마다 점 하나: 터지기 1초 전부터 땅에서 솟는 불씨, 터지는 순간 가운데의 큰 번쩍임
    points('fx-shells', shells.length, {
      position: [shells.flatMap((s) => s.slice(0, 3)), 3], ph: [shells.map((s) => s[4]), 1], color: [shells.flatMap((s) => s.slice(5, 8)), 3],
    }, { pb }, `
      attribute float ph; attribute vec3 color;
      ${FW_GLSL}
      void main() {
        float tau = tauOf(ph), up = tau - 7.5;                    // up: 다음 터짐까지 남은 시간(음수)
        bool rise = up > -1.0;
        if (!rise && tau > 0.6) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vC = vec3(0.0); return; }
        vec3 p = rise ? mix(vec3(position.x, 0.0, position.z), position, 1.0 - up * up) : position;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vC = rise ? vec3(1.0, 0.7, 0.35) * 1.2 * pointPx(mv, 0.6) : mix(color, vec3(1.0), 0.2) * 2.0 * exp(-tau * 14.0) * pointPx(mv, 2.0 * (0.4 + tau * 2.0));   // 번쩍임은 그 발의 색으로, 둘레 좁게
      }`);
  }
  // 월디페: 기둥 꼭대기에서 부채꼴로 솟는 혜성 불꽃(공식 사진 열 발 남짓) — 불기둥과 같은 박(0 · 16박)에
  const pyroT = { value: 99 };
  if (burst && id === 'wdjf' && main) {
    const { width: W, height: H, depth: D, deckH } = main, y0 = deckH + 0.5;
    const py = Array.from({ length: 11 }, (_, i) => {
      const t = i / 10 - 0.5, a = Math.abs(t) * 2;
      return at(main, t * W * 0.84, y0 + (H - y0) * (0.9 - 0.4 * a) + 1.2, -D * 0.62 + a ** 1.5 * D * 0.42 + 0.4).toArray();
    });
    const NP = Math.round(120 * sc), N = py.length * NP;
    points('fx-pyro', N, {
      at: [py.flatMap((p) => Array(NP).fill(p).flat()), 3],
      seed: [Array.from({ length: N }, (_, i) => [Math.floor(i / NP) / (py.length - 1), rnd(), rnd(), rnd()]).flat(), 4],
    }, { pyroT, sAx: { value: new THREE.Vector3(main.s[0], 0, main.s[1]) }, fAx: { value: new THREE.Vector3(main.f[0], 0, main.f[1]) } }, `
      attribute vec3 at; attribute vec4 seed; uniform float pyroT; uniform vec3 sAx, fAx;
      void main() {
        float a = (seed.x - 0.5) * 1.4;                                 // 부채 각(±40°)
        vec3 d = normalize(sAx * sin(a) + vec3(0.0, cos(a), 0.0) + fAx * 0.15);
        float tHead = min(pyroT, 1.6), te = seed.y * tHead, age = pyroT - te;   // 이 불티가 떨어져 나온 때와 그 뒤 흐른 시간
        vec3 head = at + d * 30.0 * te - vec3(0.0, 4.9 * te * te, 0.0);
        vec3 p = head + (vec3(seed.z, seed.w, fract(seed.z * 7.7)) - 0.5) * age * 3.0 - vec3(0.0, 2.0 * age * age, 0.0);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float life = 0.5 + seed.w * 0.6, on = step(0.0, pyroT) * step(age, life) * step(pyroT, 2.6);
        float hot = 1.0 - age / life;
        vec3 col = abs(seed.x - 0.5) < 0.06 ? vec3(0.4, 1.0, 0.35) : mix(vec3(1.0, 0.4, 0.08), vec3(1.0, 0.85, 0.5), hot);   // 가운데 한 발은 초록
        vC = col * on * hot * (0.3 + 1.2 * step(0.94, seed.y)) * pointPx(mv, 0.25 + 0.35 * hot);
      }`);
  }

  // ---- 동작 ----
  // 빛줄기: 역할마다 쉬는 각[좌우 벌어짐, 올려본 각]. 4마디 묶음마다 동작 — 0 부채 · 1 교차 · 2 물결 · 3 박자마다 오감 · 4 나란한 기둥(멈춤)
  const REST = { sky: [0.5, 1.2], front: [0.7, -0.2], floor: [0.45, 1.15] };
  const PATS = dj ? [0, 2, 3, 1, 4, 0, 1, 3] : [0, 2, 4];
  const pose = (m, p, b) => {
    const [spread, el] = REST[m.role], u = m.u;
    switch (p) {
      case 1: return [-u * spread * 0.75 + (m.odd ? 0.1 : -0.1), el - (m.role === 'front' ? 0.15 : 0.2)];
      case 2: return [u * spread + 0.22 * Math.sin(b * Math.PI / 4 + u * 3), el + 0.12 * Math.sin(b * Math.PI / 2 + u * 2)];
      case 3: { // 박자마다 두 자리를 오간다
        const f = b % 1, a = Math.floor(b) % 2, w = smooth(f / 0.35), p0 = a ? 1 : 0, p1 = 1 - p0;
        const yaw = (s) => (s ? u * spread * 1.15 : u * spread * 0.35 + (m.odd ? 0.25 : -0.25));
        const elv = (s) => el + (s ? 0.1 : -0.12);
        return [yaw(p1) + (yaw(p0) - yaw(p1)) * w, elv(p1) + (elv(p0) - elv(p1)) * w];
      }
      case 4: return [u * 0.08, m.role === 'front' ? el + 0.1 : 1.5];
      default: return [u * spread, el + 0.05 * Math.sin(b * 0.2 + u)];
    }
  };
  const lensK = { sky: 1.0, front: 0.9, floor: 0.6 };
  const env = (s, a, d) => (s < 0 || s > a + d ? 0 : s < a ? smooth(s / a) : 1 - smooth((s - a) / d)); // 켜짐 a 초, 꺼짐 d 초
  const SEC = 60 / BPM; // 한 박의 초
  let lastPhrase = -1;

  const aimBeams = (t) => {
    const beat = (t * BPM) / 60;
    // 동작 묶음: 디제이 16박, 그 밖 32박(느리게). 마지막 1박(록 4박) 동안 다음 동작으로 넘어간다
    const len = dj ? 16 : 32, tr = dj ? 1 : 4, slow = dj ? 1 : 0.5;
    const ph = Math.floor(beat / len), into = beat - ph * len;
    const pa = reducedMotion ? 0 : PATS[ph % PATS.length], pn = reducedMotion ? 0 : PATS[(ph + 1) % PATS.length];
    const w = reducedMotion ? 0 : smooth((into - (len - tr)) / tr);
    const bb = reducedMotion ? t * 0.05 : beat * slow;
    const palette = dj && !reducedMotion ? ph % 4 : 0; // 색: 디제이는 묶음마다(그대로 · 주색 · 강조색 · 흰색 섞기)
    const recolor = ph !== lastPhrase;
    lastPhrase = ph;
    const pulse = dj && !reducedMotion ? 0.85 + 0.25 * (1 - (beat % 1)) ** 3 : 1; // 킥마다 숨 쉰다(초당 2.1회, 부드럽게)
    movers.forEach((m, i) => {
      const [y0, e0] = pose(m, pa, bb), [y1, e1] = pose(m, pn, bb), { st } = m;
      aimAt(st, y0 + (y1 - y0) * w, e0 + (e1 - e0) * w, dir);
      q4.setFromUnitVectors(UP, dir);
      // 길이: 하늘로는 길게, 아래로 겨누면 땅에서, 지붕 밑이면 지붕에서 끝난다
      let L = m.role === 'sky' ? st.height * 1.6 + 50 : m.role === 'front' ? st.width * 1.5 : dj ? (st.height - st.deckH) * 1.6 : 99;
      if (dir.y < -0.02) L = Math.min(L, m.o.y / -dir.y);
      if (m.role === 'floor' && !dj && dir.y > 0.05) L = Math.min(L, (st.height - m.o.y) / dir.y);
      const wide = (m.role === 'front' ? 0.04 : m.role === 'floor' ? 0.05 : 0.045) * m.fat;
      beamMesh.setMatrixAt(i, m4.compose(m.o, q4, s3.set(L * wide, L, L * wide)));
      if (recolor) {
        const base = m.role !== 'front' && (m.white || (palette === 3 && m.odd)) ? WHITE : palette === 1 ? st.hue : palette === 2 ? st.hue2 : m.tint;
        m.c.copy(base).lerp(WHITE, 0.15);
      }
      // 굵은 빛은 단면이 넓어 저절로 옅다 — 굵기만큼 조금 되돌린다
      beamMesh.setColorAt(i, cc.copy(m.c).multiplyScalar((m.role === 'front' ? 0.75 : 0.95) * st.power * pulse * (m.fat > 2 ? (dj ? 0.8 : 1.2) : m.fat)));
      lensPos.set(m.o.toArray(), i * 3);
      lensDir.set(dir.toArray(), i * 3);
      cc.copy(m.c).multiplyScalar(lensK[m.role] * st.power * pulse);
      lensCol.set([cc.r, cc.g, cc.b], i * 3);
    });
    beamMesh.instanceMatrix.needsUpdate = true;
    if (beamMesh.instanceColor) beamMesh.instanceColor.needsUpdate = true;
    for (const a of ['position', 'dir', 'color']) lens.geometry.attributes[a].needsUpdate = true;
  };

  // 레이저: 박마다 무대마다 한 짝(좌우 대칭 부채 둘, 8~16가닥)만 쏘고, 짝 · 각 · 부채 폭이 박마다 바뀐다(짝수 박은 선 다발, 홀수 박은 시트가 짙다).
  // 박 머리 0.25박에 걸쳐 옮겨 간다. 움직임 줄이기면 꼭대기 짝의 옅은 시트가 천천히 훑는다. 관객 위 2.6m 아래로는 쏘지 않는다
  const aimLasers = (t, beat, on) => {
    const live = !reducedMotion && on > 0.01;
    const bi = Math.floor(beat), k = live ? smooth((beat % 1) / 0.25) : 1;
    lzCol.value.copy(pal[Math.floor(beat / 32) % pal.length]);
    sheet.value = live ? (bi % 2 ? 1 : 0.3) : 1;
    lz.forEach((L, li) => {
      const { st, p, side, pair, np } = L;
      const on = live ? pair === bi % np : pair === np - 1;
      srcOn[li] = on ? 1 : 0;
      if (!on) { // 쉬는 기구: 선 길이 0, 시트 크기 0
        sheets.setMatrixAt(li, m4.makeScale(0, 0, 0));
        lnD.fill(0, li * NL * 3, (li + 1) * NL * 3);
        return;
      }
      // 짝이 같은 각을 좌우로 뒤집어 쓴다 — 바깥으로 벌어지거나 가운데서 X 로 엇갈린다
      const pose = (b) => {
        if (!live) return [side * (0.15 + Math.sin(t * 0.18) * 0.3), 0.08 + 0.03 * Math.sin(t * 0.13), 0.5];
        const r = Math.abs((Math.sin(b * 12.9898 + st.i * 78.233) * 43758.5453) % 1);
        return [side * (r - 0.35) * 0.9, 0.03 + 0.16 * ((b % 3) / 2), 0.16 + 0.4 * (((b * 7) % 4) / 3)];
      };
      const a0 = pose(bi - 1), a1 = pose(bi), yaw = a0[0] + (a1[0] - a0[0]) * k, el0 = a0[1] + (a1[1] - a0[1]) * k, half = a0[2] + (a1[2] - a0[2]) * k;
      const R = Math.min(60, st.width * 1.2), el = Math.max(el0, Math.asin(clamp((2.6 - p.y) / R, -0.9, 0.9)) + 0.01);
      aimAt(st, yaw, el, bz).multiplyScalar(R);
      bx.set(st.s[0], 0, st.s[1]).applyAxisAngle(UP, yaw).multiplyScalar(Math.tan(half) * R);
      by.crossVectors(bz, bx).normalize();
      sheets.setMatrixAt(li, m4.makeBasis(bx, by, bz).setPosition(p));
      for (let j = 0; j < NL; j++) {
        dir.copy(bz).addScaledVector(bx, (j / (NL - 1)) * 2 - 1).setLength(R);
        overTowers(p, dir);
        lnO.set(p.toArray(), (li * NL + j) * 3);
        lnD.set(dir.toArray(), (li * NL + j) * 3);
      }
    });
    sheets.instanceMatrix.needsUpdate = true;
    lnGeo.attributes.iO.needsUpdate = lnGeo.attributes.iD.needsUpdate = true;
    lzSrc.geometry.attributes.on.needsUpdate = true;
  };

  // 박자표(128bpm, 32박 한 바퀴 = 15초)
  const show = (t) => {
    const beat = t * (BPM / 60), b = beat % 32;
    const hit = (a, z) => clamp((b - a) * 4, 0, 1) * clamp((z - b) * 2, 0, 1);
    const since = (starts) => { let best = 99; for (const s of starts) best = Math.min(best, ((b - s + 32) % 32) * SEC); return best; };
    // 번쩍임은 박자마다 한 번(초당 2.1번)을 넘지 않는다 — 빠르게 깜빡이는 화면은 빛에 민감한 사람에게 위험하다
    const blink = burst ? (b < 1 ? (1 - b) ** 2 : 0) + (b >= 28 ? (1 - (beat % 1)) ** 2 : 0) : 0;
    const fire = burst ? Math.max(hit(0, 1), hit(8, 8.75), hit(16, 17), hit(24, 24.75)) : 0; // 불기둥은 0.5~1박만
    flameE.value = fire;
    flameT.value = since([0, 8, 16, 24]);
    co2E.value = burst ? Math.max(hit(0, 3), hit(16, 19)) : 0;
    co2T.value = since([0, 16]);
    blinkE.value = blink;
    waterE.value = burst ? Math.max(hit(4, 8), hit(20, 24)) : 0;
    mist.value += (waterE.value - mist.value) * 0.01;
    pb.value = b;
    pyroT.value = since([0, 16]);
    const laser = clamp((16.5 - b) * 2, 0, 1) + clamp((b - 28) / 4, 0, 1);
    lzOn.value = reducedMotion ? 0.35 : laser;
    lines.visible = sheets.visible = lz.length > 0 && lzOn.value > 0.001;
    if (lines.visible) aimLasers(t, beat, laser);
    // 효과가 내는 빛: 불기둥(주황) + 월디페 불꽃(옅게) + 번쩍임(흰빛) — 앞 관객 · 바닥이 주황으로 밝아진다
    const pyro = id === 'wdjf' && burst ? 0.4 * env(pyroT.value, 0.2, 1.4) : 0;
    fxC.setRGB(1, 0.45, 0.14).multiplyScalar(fire * 1.4 + pyro).addScalar(blink * 0.2);
    const kick = reducedMotion ? 1 : 0.82 + 0.4 * (1 - (beat % 1)) ** 3;
    if (hazeM) hazeM.material.uniforms.opacity.value = 0.14 * kick;
    if (flareM) flareM.material.uniforms.opacity.value = 0.04 * fire;
  };

  aimBeams(0);
  if (dj) show(0);
  return {
    update(t) {
      if (dj) show(t);
      aimBeams(t);
    },
  };
}
