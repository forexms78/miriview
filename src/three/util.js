// 두 장면 파일이 같이 쓰는 작은 도구 — 캔버스 텍스처, 번짐 점, 정리.
import * as THREE from 'three';

// 3D 글자는 받은 화면 글꼴(Miri Sans)을 부르지 않고 기기 글꼴로 둔다 — 잘라 낸 글꼴에 광고판 글자가 없고, 먼저 뜬 구장과 나중 구장의 글꼴이 갈린다
export const FONT = '"Pretendard Variable", Pretendard, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

// 비행의 가감속 — 카메라(stage)와 빛 · 색(ballpark-scene)이 같은 식을 쓴다. 가운데 속도가 평균의 1.875배라 도는 화면이 가운데에서 휙 지나가지 않는다
export const ease = (s) => s * s * s * (10 - 15 * s + 6 * s * s);

export function canvas2d(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

export function texture(canvas, repeat = false) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// 가운데가 밝은 동그란 번짐 — 조명·불빛 점(Points)에 쓴다
export function glowTexture() {
  const [c, x] = canvas2d(128, 128);
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.15, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return texture(c);
}

// 불빛 점 한 벌. pts = [x,y,z, ...], color 는 1 을 넘겨 블룸에 걸리게 쓸 수 있다
export function glowPoints(pts, size, color, map) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const mat = new THREE.PointsMaterial({
    size, map, color, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  return new THREE.Points(geo, mat);
}

// 결정적 난수(mulberry32)
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 아래 물체의 지오메트리·재질·텍스처를 전부 정리
export function disposeTree(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [o.material].flat()) {
      if (!m) continue;
      for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
      m.dispose();
    }
    if (o.isInstancedMesh) o.dispose();
  });
}
