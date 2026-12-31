// 유리 메뉴의 셰이더 — 다 그린 그림(화면 값) 위에서 메뉴 자리만 흐리고 굽혀 낸다. 모양은 둥근 네모들의 거리를 부드럽게 합친 것이라 가까워지면 녹아 붙고 멀어지면 갈라진다.
// 네모의 자리와 움직임은 ui/glass.js 가 정한다. 좌표는 DOM 과 같다(CSS px, 왼쪽 위가 0)
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SHAPES, MARKS } from '../ui/glass.js';

const FULL = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const mat = (uniforms, fragmentShader, vertexShader = FULL) => new THREE.ShaderMaterial({ uniforms, fragmentShader, vertexShader, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false });
const val = (value) => ({ value });
// 흐림: 4분의 1씩 두 번 줄였다가(4x4 화소의 고른 평균) 넓게 퍼뜨리며 키운다 — 넓은 흐림도 작은 그림에서 하니 싸다
const DOWN = `uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
void main() { gl_FragColor = (texture2D(t, vUv + px) + texture2D(t, vUv - px) + texture2D(t, vUv + px * vec2(1, -1)) + texture2D(t, vUv + px * vec2(-1, 1))) / 4.0; }`;
const UP = `uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
void main() {
  vec4 s = texture2D(t, vUv + vec2(-2, 0) * px) + texture2D(t, vUv + vec2(2, 0) * px) + texture2D(t, vUv + vec2(0, 2) * px) + texture2D(t, vUv + vec2(0, -2) * px);
  gl_FragColor = (s + 2.0 * (texture2D(t, vUv + px) + texture2D(t, vUv - px) + texture2D(t, vUv + px * vec2(1, -1)) + texture2D(t, vUv + px * vec2(-1, 1)))) / 12.0;
}`;
const GLASS = `uniform sampler2D tScene, tSoft, tBlur; uniform vec2 size; uniform float pr; varying vec2 vUv;
uniform vec4 box[${SHAPES}];      // 가운데 x, y · 반폭 · 반높이
uniform vec3 how[${SHAPES}];      // 모서리 둥글기 · 앞의 것과 녹아 붙는 폭 · 비쳐 보이는 밝기의 천장
uniform vec4 mark[${MARKS * 2}];     // 고른 표시 — 둘씩 한 방울(앞 · 뒤)
uniform vec4 markHow[${MARKS}];  // 둥글기 · 녹아 붙는 폭 · 보이는 위 · 아래(스크롤로 잘린 자리)
const float BEND = 34.0, EDGE = 20.0; // 굽는 양과 굽는 테두리의 폭(px)
vec2 at(vec2 p) { return vec2(p.x, size.y - p.y) / size; }
// 둥근 네모까지의 거리(안쪽이 음수)와 바깥으로 나가는 방향
vec3 rbox(vec2 p, vec4 b, float r) {
  r = min(r, min(b.z, b.w));
  vec2 q = p - b.xy, s = vec2(q.x < 0.0 ? -1.0 : 1.0, q.y < 0.0 ? -1.0 : 1.0), w = abs(q) - b.zw + r;
  float g = max(w.x, w.y), l = length(max(w, 0.0));
  return vec3((g > 0.0 ? l : g) - r, s * (g > 0.0 ? max(w, 0.0) / max(l, 1e-4) : (w.x > w.y ? vec2(1, 0) : vec2(0, 1))));
}
// 부드러운 합 — 폭 k 안에서 두 모양이 녹아 붙는다. h 는 b 의 몫
vec3 melt(vec3 a, vec3 b, float k, out float h) {
  if (k < 0.01) { h = a.x < b.x ? 0.0 : 1.0; return a.x < b.x ? a : b; }
  h = clamp(0.5 + 0.5 * (a.x - b.x) / k, 0.0, 1.0);
  return vec3(mix(a.x, b.x, h) - k * h * (1.0 - h), mix(a.yz, b.yz, h));
}
float brimOf(vec4 b) { return b.w > 30.0 ? 18.0 : 11.0; } // 글자가 없는 테두리의 폭 — 판 · 단추
void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * size;
  vec3 c = texture2D(tScene, vUv).rgb, d = rbox(p, box[0], how[0].x);
  float top = how[0].z, wide = brimOf(box[0]), h;
  for (int i = 1; i < ${SHAPES}; i++) if (box[i].z > 0.5) { d = melt(d, rbox(p, box[i], how[i].x), how[i].y, h); top = mix(top, how[i].z, h); wide = mix(wide, brimOf(box[i]), h); }
  vec2 n = d.yz / max(length(d.yz), 1e-3);
  c *= 1.0 - 0.3 * exp(-max(d.x, 0.0) / 12.0) * (0.6 + 0.4 * n.y); // 아래로 조금 더 짙은 그늘
  float a = clamp(0.5 - d.x * pr, 0.0, 1.0);
  if (a > 0.0) {
    float deep = max(-d.x, 0.0), t = clamp(deep / EDGE, 0.0, 1.0), arc = 1.0 - sqrt(1.0 - (1.0 - t) * (1.0 - t)); // 볼록한 테두리: 가장자리에서만 급하게 굽는다
    vec2 push = -n * BEND * arc;
    float in2 = 0.0, line2 = 0.0, up2 = 0.0;
    for (int j = 0; j < ${MARKS}; j++) if (mark[j * 2].z > 0.5 && p.y > markHow[j].z && p.y < markHow[j].w) {
      vec3 m = melt(rbox(p, mark[j * 2], markHow[j].x), rbox(p, mark[j * 2 + 1], markHow[j].x), markHow[j].y, h);
      float q = clamp(1.0 + m.x / min(9.0, markHow[j].x * 0.8), 0.0, 1.0);
      if (m.x < 1.0) { push -= m.yz * BEND * 0.35 * (1.0 - sqrt(1.0 - q * q)); in2 = clamp(0.5 - m.x * pr, 0.0, 1.0); line2 = smoothstep(1.5, 0.3, abs(m.x + 0.7)); up2 = -m.z * q; }
    }
    // 테두리는 4분의 1 그림을 네 번 읽어 고른다 — 또렷한 그림을 굽히면 등과 차가 한두 화소로 눌려 카메라가 움직일 때 반짝인다
    vec2 q = p + push, s = vec2(4.5, 0.0);
    vec3 near = 0.25 * (texture2D(tSoft, at(q + s.xy)).rgb + texture2D(tSoft, at(q - s.xy)).rgb + texture2D(tSoft, at(q + s.yx)).rgb + texture2D(tSoft, at(q - s.yx)).rgb);
    vec3 g = mix(texture2D(tBlur, at(q)).rgb, near, smoothstep(0.0, 0.35, arc));
    // 밝은 것이 뒤에 와도 글자가 읽히게 밝기에 천장을 둔다 — 어두운 것은 두 배 남짓 밝히고 옅은 서리를 깔아, 밤에도 까만 카드가 아니라 뒤가 비치는 유리로 보인다. 글자가 없는 테두리는 천장이 높다
    float l = dot(g, vec3(0.2126, 0.7152, 0.0722)), brim = smoothstep(wide, 0.0, deep), cap = mix(top, 0.62, brim);
    float lit = exp(-l * mix(2.4, 1.15, brim) / cap);
    g = max(mix(vec3(l), g, 1.4), 0.0) * cap * (1.0 - lit) / max(l, 1e-3) + vec3(0.075, 0.09, 0.115) * lit * (1.0 - brim);
    g = min(mix(g, vec3(0.039, 0.063, 0.098), 0.16 * (1.0 - brim)), vec3(mix(top * 1.12, 1.0, brim)));
    g = mix(g, mix(g, vec3(0.31, 0.375, 0.475), 0.66) + vec3(0.03) * up2, in2);
    // 테 빛: 등과 하늘은 위에 있다. 바로 위 배경이 밝을수록 밝다
    vec3 sky = texture2D(tBlur, at(p + n * vec2(14.0, 26.0))).rgb;
    float up = max(-n.y, 0.0), line = smoothstep(1.5, 0.3, abs(deep - 0.7));
    g += line * (0.10 + 0.62 * up * up + 0.10 * max(n.y, 0.0)) * (vec3(0.5, 0.55, 0.62) + 0.9 * sky);
    g += 0.10 * up * (1.0 - t) * (1.0 - t) * (0.4 + sky) + in2 * line2 * (0.06 + 0.24 * max(up2, 0.0));
    c = mix(c, g, a);
  }
  gl_FragColor = vec4(c, 1.0);
}`;

// 조각마다 둘레 48px 까지만 칠한다 — 겹친 자리는 같은 값을 다시 칠할 뿐이다
const AROUND = `uniform vec4 box[${SHAPES}]; uniform vec2 size; varying vec2 vUv;
void main() {
  vec4 b = box[gl_InstanceID];
  vUv = b.z > 0.5 ? (b.xy + position.xy * (b.zw + 48.0)) / size : vec2(-1.0);
  vUv.y = 1.0 - vUv.y;
  gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}`;

export function createGlass(renderer) {
  const small = () => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }), near = small(), far = small(), blur = small();
  const quad = new FullScreenQuad(), down = mat({ t: val(null), px: val(new THREE.Vector2()) }, DOWN), up = mat({ t: val(null), px: val(new THREE.Vector2()) }, UP);
  const glass = mat({ tScene: val(null), tSoft: val(near.texture), tBlur: val(blur.texture), size: val(new THREE.Vector2()), pr: val(1), box: val(null), how: val(null), mark: val(null), markHow: val(null) }, GLASS, AROUND);
  const shapes = new THREE.Mesh(Object.assign(new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2, 2).deleteAttribute('normal')), { instanceCount: SHAPES }), glass), eye = new THREE.Camera();
  shapes.frustumCulled = false;
  return {
    inner: [down, up], outer: glass, // 미리 지을 셰이더 — 작은 그림에 쓰는 것 · 화면에 쓰는 것
    // from 을 흐려 두고, 화면에 from(blit)과 유리를 이어서 그린다 — 화면을 나눠 그리면 그때마다 도로 읽어 들여 느리다
    draw(from, w, h, skin, blit) {
      const pr = renderer.getPixelRatio(), width = w * pr, height = h * pr, u = glass.uniforms; // 흐림은 장면의 화소로 잰다 — 캔버스가 장면보다 촘촘해도, 멈춰서 from 이 커져도 폭이 그대로다
      let last = { texture: from, width, height };
      const step = (m, to, k, reach) => {
        to.setSize(Math.max(1, Math.round(width / k)), Math.max(1, Math.round(height / k)));
        m.uniforms.t.value = last.texture;
        m.uniforms.px.value.set(reach / last.width, reach / last.height);
        quad.material = m;
        renderer.setRenderTarget(to);
        quad.render(renderer);
        last = to;
      };
      step(down, near, 4, 1);
      step(down, far, 16, 1);
      step(up, blur, 8, 0.5);
      u.tScene.value = from;
      u.size.value.set(w, h);
      u.pr.value = renderer.domElement.width / w;
      for (const k of ['box', 'how', 'mark', 'markHow']) u[k].value = skin[k];
      renderer.setRenderTarget(null);
      blit.render(renderer);
      renderer.autoClear = false;
      renderer.render(shapes, eye);
      renderer.autoClear = true;
    },
    dispose() { for (const x of [near, far, blur, down, up, glass, quad, shapes.geometry]) x.dispose(); },
  };
}
