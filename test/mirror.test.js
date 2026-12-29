// 평면 반사의 눈 — 땅 위의 점은 땅에 비친 점(높이의 부호를 뒤집은 것)이 본 화면에서 보이는 자리에, 가로만 뒤집혀 찍혀야 한다(바닥 셰이더가 그렇게 읽는다)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createMirror } from '../src/three/mirror.js';

test('비친 눈이 찍은 자리는 비친 점의 화면 자리를 가로로 뒤집은 것이고, 화면을 옆으로 옮겨도 그렇다', () => {
  const camera = new THREE.PerspectiveCamera(62, 1.6, 0.1, 900);
  camera.position.set(3, 1.6, 40);
  camera.lookAt(-6, 5, 0);
  let eye;
  const renderer = { shadowMap: { needsUpdate: true }, getDrawingBufferSize: (v) => v.set(1440, 900), getRenderTarget: () => null, setRenderTarget() {}, render(_, e) { eye = e; assert.equal(this.shadowMap.needsUpdate, false); assert.equal(vh.value, Math.ceil(900 * 0.34)); } };
  const mirror = createMirror(0.34, 4), vh = { value: 900 };
  for (const shift of [0, 190]) {
    camera.setViewOffset(1440, 900, shift, -30, 1440, 900);
    mirror.draw(renderer, null, camera, vh);
    for (const p of [[0, 0, 0], [4, 12, -10], [-20, 7, 5]]) {
      const a = new THREE.Vector3(...p).project(eye), b = new THREE.Vector3(p[0], -p[1], p[2]).project(camera);
      assert.ok(Math.abs(a.x + b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6, `${shift} ${p}`);
    }
  }
  assert.ok(renderer.shadowMap.needsUpdate && vh.value === 900); // 본 장면의 것은 제값으로
  mirror.dispose();
});
