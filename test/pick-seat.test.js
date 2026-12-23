// 좌석 집기(pickSeat)가 '보이는 의자'를 고르는지 — 구역 보기 카메라에서 좌석마다 광선을 쏴, 실제 의자 삼각형에 처음 닿는 좌석과 견준다.
// 의자에 안 닿는 광선(의자 사이 틈·의자 밑·무릎 공간)은 좌석 칸에 처음 드는 좌석, 어느 칸에도 안 들면 null 이어야 한다 — 의자 바로 위에서 내리꽂는 광선으로 그 자리들을 따로 겨눈다.
// WebGL 없이 장면을 짓는다: 캔버스·document 는 무엇이든 받아 주는 가짜로 세운다(그림은 필요 없고 지오메트리와 집기만 쓴다)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildVenueModel } from '../src/model/index.js';
import { BALLPARKS } from '../src/data/ballparks.js';

const any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : any), apply: () => any, construct: () => any, set: () => true });
const pixels = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
globalThis.DOMMatrix = any;
globalThis.window = { devicePixelRatio: 1 };
globalThis.document = {
  createElement: () => {
    const c = { width: 1, height: 1, style: {} };
    const x = new Proxy({}, { get: (_, k) => (k === 'canvas' ? c : k === 'getImageData' ? (x0, y0, w, h) => pixels(w, h) : k === 'createImageData' ? pixels : any), set: () => true });
    c.getContext = () => x;
    return c;
  },
};
const { buildScene } = await import('../src/three/ballpark-scene.js');

for (const park of BALLPARKS) {
  test(`좌석 집기 ${park.id}`, async (t) => {
    const m = buildVenueModel(park), sb = m.seatBuffer;
    const sc = await buildScene(m, { quality: 'high', signage: {}, step: async () => true });
    let chairs;
    sc.group.traverse((o) => { if (o.isInstancedMesh && o.count === m.seatCount) chairs = o; });
    const geo = chairs.geometry.index ? chairs.geometry.toNonIndexed() : chairs.geometry, pos = geo.attributes.position, tris = [];
    for (let i = 0; i < pos.count; i += 3) tris.push([0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(pos, i + j)));
    // 먼 의자는 삼각형을 아끼려고 판은 앞으로, 등받이는 아래로 갈수록 얇게 그리고 판 밑은 비운다. 구역 보기에서 고르는 의자(가까운 의자)와 집기는 막혀 있고 두께가 고르니, 그 자리를 채우고 견준다
    const V = (x, y, z) => new THREE.Vector3(x, y, z), wall = (a, b, c, d) => tris.push([a, b, c], [a, c, d]);
    for (const x of [-0.21, 0.21]) wall(V(x, 0.38, -0.15), V(x, 0.38, 0.24), V(x, 0.45, 0.24), V(x, 0.45, -0.15));
    wall(V(-0.21, 0.38, -0.15), V(0.21, 0.38, -0.15), V(0.21, 0.38, 0.24), V(-0.21, 0.38, 0.24));
    wall(V(-0.21, 0.38, 0.24), V(0.21, 0.38, 0.24), V(0.21, 0.45, 0.24), V(-0.21, 0.45, 0.24));
    const zb = -0.2 - (0.08 * 0.39) / 0.46; // 등받이 뒷면: 높이 0.42 에서 -0.2, 깎이기 시작하는 0.81 에서 zb
    wall(V(-0.21, 0.42, -0.2), V(0.21, 0.42, -0.2), V(0.21, 0.81, zb), V(-0.21, 0.81, zb));
    wall(V(-0.21, 0.42, -0.2), V(0.21, 0.42, -0.2), V(0.21, 0.42, -0.15), V(-0.21, 0.42, -0.15));
    for (const x of [-0.21, 0.21]) tris.push([V(x, 0.42, -0.2), V(x, 0.42, -0.15), V(x, 0.81, zb)]);
    const seats = m.sections.filter((s) => s.kind === 'seats'), tierOf = (s) => m.geo.sections[s.id].tier;
    const picked = [...new Map(seats.map((s) => [tierOf(s), s])).values()]; // 층마다 한 구역(경사·보는 각도가 층마다 다르다)
    const rc = new THREE.Raycaster(), local = new THREE.Ray(), hit = new THREE.Vector3(), aim = new THREE.Vector3();
    const indexOf = (s, r) => (r ? s.rows.slice(0, r.row).reduce((a, n) => a + n, r.seat) : -1);
    // 광선을 좌석 q 의 자리틀(좌석이 보는 쪽이 +z)로 옮긴다
    const toLocal = (s, q, o, d) => {
      const j = (s.firstSeatIndex + q) * 4, c = Math.cos(sb[j + 3]), sn = Math.sin(sb[j + 3]), px = o.x - sb[j], py = o.y - sb[j + 1], pz = o.z - sb[j + 2];
      local.origin.set(px * c - pz * sn, py, px * sn + pz * c);
      local.direction.set(d.x * c - d.z * sn, d.y, d.x * sn + d.z * c);
    };
    // 그 구역의 의자 삼각형에 처음 닿는 좌석. 겨눈 점보다 0.45m 넘게 뒤에서 닿는 것은 치지 않는다 — 그 사이에 계단 콘크리트가 있다
    const visible = (s, o, d, reach) => {
      let best = -1, bt = reach + 0.45;
      for (let q = 0; q < s.seatCount; q++) {
        toLocal(s, q, o, d);
        if (local.distanceSqToPoint(hit.set(0, 0.6, 0)) > 0.36) continue;
        for (const [a, b, cc] of tris) if (local.intersectTriangle(a, b, cc, false, hit) && hit.distanceTo(local.origin) < bt) { bt = hit.distanceTo(local.origin); best = q; }
      }
      return best;
    };
    // 좌석 칸(옆자리까지 절반씩 0.25m, 바닥부터 등받이 위 0.88m 까지, 뒤 0.32m ~ 앞 0.24m)에 처음 드는 좌석들(같은 순간에 드는 칸은 모두)
    const CELL = new THREE.Box3(new THREE.Vector3(-0.25, 0, -0.32), new THREE.Vector3(0.25, 0.88, 0.24));
    const cells = (s, o, d) => {
      let set = [], bt = Infinity;
      for (let q = 0; q < s.seatCount; q++) {
        toLocal(s, q, o, d);
        if (!local.intersectBox(CELL, hit)) continue;
        const t = hit.distanceTo(local.origin);
        if (t < bt - 1e-6) { bt = t; set = [q]; } else if (t < bt + 1e-6) set.push(q);
      }
      return set;
    };
    // 기대 답과 견준다: 보이는 의자 → 그 좌석. 안 닿으면 → 더 뒤의 의자(집기는 콘크리트를 모른다), 그것도 없으면 처음 드는 좌석 칸, 칸도 없으면 null
    const right = (s, o, reach) => {
      const d = rc.ray.direction, got = indexOf(s, sc.pickSeat(rc, s.id));
      let want = visible(s, o, d, reach);
      if (want < 0) want = visible(s, o, d, Infinity);
      if (want >= 0) return got === want ? 'chair' : null;
      const set = cells(s, o, d);
      return set.length ? (set.includes(got) ? 'cell' : null) : got === -1 ? 'none' : null;
    };
    const shoot = (s, o, i, h) => {
      const reach = aim.set(sb[i], sb[i + 1] + h, sb[i + 2]).distanceTo(o);
      rc.ray.origin.copy(o);
      rc.ray.direction.copy(aim).sub(o).normalize();
      return reach;
    };

    const seen = { chair: 0, cell: 0, none: 0 };
    for (const s of picked) {
      const o = new THREE.Vector3(...sc.view('section', { sectionId: s.id }, 1.6).position);
      for (const h of [0.2, 0.45, 0.65, 0.8, 0.88]) {
        let wrong = 0;
        for (let k = 0; k < s.seatCount; k++) {
          const how = right(s, o, shoot(s, o, (s.firstSeatIndex + k) * 4, h));
          if (how) seen[how]++; else wrong++;
        }
        await t.test(`구역 ${s.id} 높이 ${h}: 보이는 의자를 고른다`, () => assert.equal(wrong, 0));
      }
      // 의자에 안 닿는 자리를 위에서 내리꽂아 겨눈다(좌석 자리틀의 [x, z]): 옆 의자와의 틈 → 그 칸의 좌석, 판 앞 끝 바로 앞·무릎 공간 → null
      const down = { chair: 0, cell: 0, none: 0, wrong: 0 }, top = new THREE.Vector3();
      for (let k = 0; k < s.seatCount; k++) for (const [lx, lz] of [[0.23, 0.05], [-0.23, -0.05], [0, 0.27], [0.23, 0.4]]) {
        const j = (s.firstSeatIndex + k) * 4, c = Math.cos(sb[j + 3]), sn = Math.sin(sb[j + 3]);
        rc.ray.origin.copy(top.set(sb[j] + lx * c + lz * sn, sb[j + 1] + 3, sb[j + 2] - lx * sn + lz * c));
        rc.ray.direction.set(0, -1, 0);
        const how = right(s, top, 3);
        if (how) down[how]++; else down.wrong++;
      }
      await t.test(`구역 ${s.id}: 의자 사이 틈은 그 칸의 좌석, 무릎 공간은 null`, () => {
        assert.equal(down.wrong, 0);
        assert.ok(down.cell >= s.seatCount && down.none >= s.seatCount, `겨눈 자리가 비었다 — 칸 ${down.cell}, null ${down.none}, 의자 ${down.chair} / 좌석 ${s.seatCount}`);
      });
      // 바로 옆 구역의 좌석을 겨누면 아무것도 안 잡힌다
      const other = seats.filter((x) => x !== s && tierOf(x) === tierOf(s)).sort((a, b) => Math.hypot(a.center[0] - s.center[0], a.center[2] - s.center[2]) - Math.hypot(b.center[0] - s.center[0], b.center[2] - s.center[2]))[0];
      if (other) await t.test(`구역 ${s.id}: 구역 밖(${other.id})은 null`, () => {
        for (let k = 0; k < other.seatCount; k++) { shoot(other, o, (other.firstSeatIndex + k) * 4, 0.65); assert.equal(sc.pickSeat(rc, s.id), null); }
      });
    }
    t.diagnostic(`${park.id} 카메라 광선: 의자 ${seen.chair}, 좌석 칸 ${seen.cell}, null ${seen.none}`);
    sc.dispose();
  });
}
