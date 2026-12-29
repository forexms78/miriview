// 평면 반사 — 땅(y = 0)에 거꾸로 비친 눈으로 LAYER 에 든 것만 낮은 해상도로 한 번 더 그린다. 바닥 셰이더는 제 화면 자리에서 가로만 뒤집어 읽는다(MIRROR_GLSL)
import * as THREE from 'three';

const LAYER = 1, FLIP_Y = new THREE.Matrix4().makeScale(1, -1, 1), FLIP_X = new THREE.Matrix4().makeScale(-1, 1, 1);

// scale: 화면 대비 해상도 · samples: 다중표본 수 · uniforms: 바닥 재질에 넣을 것 · seen(물체): 비칠 것을 고른다. 등은 다 골라야 한다(수가 다르면 셰이더를 새로 짓는다)
export function createMirror(scale, samples) {
  // 표본 수를 본 장면의 대상(stage.js)과 맞춘다 — 다르면 데우기가 준비한 것을 못 쓰고, 반사가 처음 켜지는 비행에서 그래픽 쪽 준비로 멈칫한다
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const eye = new THREE.PerspectiveCamera(), size = new THREE.Vector2();
  eye.layers.set(LAYER);
  eye.matrixWorldAutoUpdate = false; // 눈 자리는 draw 가 바로 적는다
  return {
    uniforms: { mirT: { value: rt.texture }, mirPx: { value: size } },
    seen: (o) => o.layers.enable(LAYER),
    draw(renderer, scene, camera, vh) {
      renderer.getDrawingBufferSize(size);
      rt.setSize(Math.ceil(size.x * scale), Math.ceil(size.y * scale));
      const full = vh.value;
      vh.value = rt.height; // 불빛 점의 크기는 그리는 대상의 높이를 따른다
      camera.updateMatrixWorld();
      eye.matrixWorld.multiplyMatrices(FLIP_Y, camera.matrixWorld).multiply(FLIP_X); // 위아래와 좌우를 함께 뒤집어 면의 앞뒤는 그대로다
      eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
      eye.projectionMatrix.copy(camera.projectionMatrix);
      eye.projectionMatrix.elements[8] *= -1; // 옆으로 옮긴 화면(판이 덮은 자리)도 좌우가 뒤집힌다
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
      const to = renderer.getRenderTarget(), bake = renderer.shadowMap.needsUpdate;
      renderer.shadowMap.needsUpdate = false; // 그림자는 본 장면이 굽는다 — 여기서 구우면 비치지 않는 것의 그림자가 빠진다
      renderer.setRenderTarget(rt);
      renderer.render(scene, eye);
      renderer.setRenderTarget(to);
      renderer.shadowMap.needsUpdate = bake;
      vh.value = full;
    },
    dispose: () => rt.dispose(),
  };
}

// 물결 · 거칠기에 흔들린 반사: off 만큼 비켜 읽고, 위아래로 tall(화면 높이의 몫)만큼 늘인다 — 젖은 바닥의 불빛은 보는 쪽으로 길게 번진다
export const MIRROR_GLSL = `
uniform sampler2D mirT; uniform vec2 mirPx;
vec3 mirror(vec2 off, float tall, float lod) {
  vec2 p = gl_FragCoord.xy / mirPx; p.x = 1.0 - p.x; p += off;
  vec3 c = vec3(0.0); float w = 0.0;
  for (int i = -3; i <= 3; i++) { float t = float(i) / 3.0, k = exp(-2.0 * t * t); c += k * min(textureLod(mirT, p + vec2(0.0, t * tall), lod).rgb, vec3(4.0)); w += k; }
  return c / w;
}
`;
