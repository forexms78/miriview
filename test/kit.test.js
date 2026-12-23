import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildVenueModel } from '../src/model/index.js';
import { BALLPARKS } from '../src/data/ballparks.js';
import { readKit, loadKit, kitSeats, kitRails, vomitoryRow, railCuts, kitTowers, kitSoffit, kitFront, kitNet, kitBullpen, kitDugout, railFits } from '../src/three/kit.js';
import { disposeTree } from '../src/three/util.js';

const file = readFileSync(new URL('../src/three/kit.bin', import.meta.url));
const fresh = () => readKit(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const mat = new THREE.MeshStandardMaterial(), mats = Object.fromEntries(['seat_plastic', 'steel', 'steel_dark', 'plate', 'concrete', 'lamp', 'rubber'].map((k) => [k, mat]));
// 장면의 좌석 메시 흉내: aSeat = (구역, 상태, 좌석 번호, 글자), 좌석마다 다른 색 · 빛
const chairsOf = (m) => {
  const geo = new THREE.BufferGeometry(), chairs = new THREE.InstancedMesh(geo, mat, m.seatCount);
  geo.setAttribute('aSeat', new THREE.InstancedBufferAttribute(Float32Array.from({ length: m.seatCount * 4 }, (_, k) => [0, +((k >> 2) % 3 === 0), k >> 2, 0][k % 4]), 4));
  geo.setAttribute('aLit', new THREE.InstancedBufferAttribute(Float32Array.from({ length: m.seatCount * 2 }, (_, k) => k), 2));
  geo.setAttribute('aBowl', new THREE.InstancedBufferAttribute(Float32Array.from({ length: m.seatCount }, (_, k) => k), 1));
  chairs.instanceColor = new THREE.InstancedBufferAttribute(Float32Array.from({ length: m.seatCount * 3 }, (_, k) => k), 3);
  return chairs;
};
const m4 = new THREE.Matrix4();
const pos = (mesh) => Array.from({ length: mesh.count }, (_, k) => new THREE.Vector3().setFromMatrixPosition((mesh.getMatrixAt(k, m4), m4)));
const closest = (P) => P.reduce((b, p, i) => P.slice(i + 1).reduce((c, q) => Math.min(c, p.distanceTo(q)), b), Infinity);
const jamsil = buildVenueModel(BALLPARKS.find((p) => p.id === 'jamsil'));
const index = (id, row, seat) => jamsil.sectionById[id].firstSeatIndex + jamsil.sectionById[id].rows.slice(0, row).reduce((a, b) => a + b, 0) + seat;

for (const [name, row, no] of [['5열 12번', 4, 11], ['줄 끝 1열 1번', 0, 0]]) test(`잠실 120구역 ${name} 둘레의 의자`, () => {
  const kit = fresh(), chairs = chairsOf(jamsil), { group, place } = kitSeats(kit, jamsil, chairs, mats), me = index('120', row, no), sb = jamsil.seatBuffer;
  const mesh = (name, m = 'seat_plastic') => group.children.find((o) => o.name === `${name}.${m}`);
  const parts = ['seat_folded', 'seat_open', 'seat_mid_folded', 'seat_mid_open'].map((n) => mesh(n));
  const dist = (i) => Math.hypot(sb[i * 4] - sb[me * 4], sb[i * 4 + 1] - sb[me * 4 + 1], sb[i * 4 + 2] - sb[me * 4 + 2]);
  const all = Array.from({ length: jamsil.seatCount }, (_, i) => i), sold = (i) => i === me || i % 3 === 0;
  const hidden = place(me);
  assert.deepEqual(hidden, all.filter((i) => dist(i) < 12), '숨길 좌석은 12m 안 전부');
  const near = hidden.filter((i) => dist(i) < 4), mid = hidden.filter((i) => dist(i) >= 4);
  assert.deepEqual(parts.map((p) => p.count), [near.filter((i) => !sold(i)), near.filter(sold), mid.filter((i) => !sold(i)), mid.filter(sold)].map((x) => x.length));
  assert.ok(near.length > 20 && mid.length > 100, `${near.length} · ${mid.length}`);

  // 속성: 놓인 자리마다 그 좌석의 번호 · 빛 · 색이 따라온다
  const seen = [];
  for (const p of parts) pos(p).forEach((v, k) => {
    const i = p.geometry.attributes.aSeat.getZ(k);
    seen.push(i);
    assert.ok(v.distanceTo(new THREE.Vector3(...sb.subarray(i * 4, i * 4 + 3))) < 1e-4);
    assert.equal(p.geometry.attributes.aLit.getX(k), i * 2);
    assert.equal(p.geometry.attributes.aBowl.getX(k), i);
    assert.equal(p.instanceColor.getX(k), i * 3);
  });
  assert.deepEqual(seen.sort((a, b) => a - b), hidden, '한 좌석에 의자 하나');

  // 옆 받침: 이어진 좌석 묶음마다 N+1 개, 서로 겹치지 않고, 놓인 좌석마다 양쪽 0.25m 에 하나씩(관중석이 꺾이는 자리는 두 의자의 가운데라 몇 cm 비낀다)
  const starts = new Set();
  for (const s of jamsil.sections) if (s.kind === 'seats') s.rows.reduce((k, m) => (starts.add(k), k + m), s.firstSeatIndex);
  const runs = hidden.filter((i, k) => hidden[k - 1] !== i - 1 || starts.has(i)).length;
  const F = [...pos(mesh('seat_frame', 'steel')), ...pos(mesh('seat_mid_frame', 'steel'))];
  assert.equal(F.length, hidden.length + runs);
  assert.ok(closest(F) > 0.4, `받침 사이 ${closest(F)}`);
  for (const i of hidden) for (const s of [-1, 1]) {
    const v = new THREE.Vector3(sb[i * 4] + s * 0.25 * Math.cos(sb[i * 4 + 3]), sb[i * 4 + 1], sb[i * 4 + 2] - s * 0.25 * Math.sin(sb[i * 4 + 3]));
    assert.ok(F.some((f) => f.distanceTo(v) < 0.05), `좌석 ${i} 옆에 받침이 없다`);
  }
  // 줄 끝 원판: 가까운 줄 끝마다 하나, 좌석에서 바깥쪽
  const ends = near.reduce((n, i) => n + starts.has(i) + (starts.has(i + 1) || i + 1 === jamsil.seatCount), 0), D = pos(mesh('seat_disc', 'plate'));
  assert.equal(D.length, ends);
  if (no === 0) assert.ok(ends > 0);
  for (const d of D) assert.ok(Math.min(...hidden.map((i) => Math.hypot(sb[i * 4] - d.x, sb[i * 4 + 2] - d.z))) > 0.27, '원판이 좌석 안쪽에 있다');
});

test('자리를 옮기면 값만 바뀌고 남는 것이 없다', () => {
  const kit = fresh(), chairs = chairsOf(jamsil), { group, place } = kitSeats(kit, jamsil, chairs, mats), a = index('120', 4, 11), b = index('120', 0, 0);
  const state = () => group.children.map((o) => [o.count, ...o.instanceMatrix.array.subarray(0, o.count * 16)]);
  const meshes = [...group.children], buffers = meshes.map((o) => o.instanceMatrix.array);
  assert.ok(meshes.every((o) => !o.frustumCulled), '비어 있는 동안 걸러지면 그림자 셰이더가 첫 비행에서 지어진다');
  place(b);
  const want = state();
  place(a);
  place(b);
  assert.deepEqual(state(), want);
  const again = kitSeats(kit, jamsil, chairs, mats).group.children; // 같은 묶음으로 다시 지어도 색이 같다
  assert.ok(again.every((o, k) => o.geometry.attributes.color.array.every((v, i) => v === meshes[k].geometry.attributes.color.array[i])));
  assert.ok(group.children.every((o, k) => o === meshes[k] && o.instanceMatrix.array === buffers[k]), '메시를 새로 만들지 않는다');
  const open = () => group.children.filter((o) => /open\.seat_plastic/.test(o.name)).reduce((n, o) => n + o.count, 0), was = open();
  chairs.geometry.attributes.aSeat.setY(b + 1, 1 - chairs.geometry.attributes.aSeat.getY(b + 1)); // 옆자리가 팔렸다(또는 풀렸다)
  place(b);
  assert.equal(Math.abs(open() - was), 1);
  assert.deepEqual(place(-1), []);
  assert.ok(group.children.every((o) => o.count === 0));
  let gone = 0;
  for (const o of group.children) { o.geometry.addEventListener('dispose', () => gone++); o.addEventListener('dispose', () => gone++); }
  disposeTree(group);
  assert.equal(gone, group.children.length * 2);
});

test('아홉 구장 어느 좌석에서도 놓을 자리가 모자라지 않는다', () => {
  for (const park of BALLPARKS) {
    const m = buildVenueModel(park), { group, place } = kitSeats(fresh(), m, chairsOf(m), mats);
    for (let i = 0; i < m.seatCount; i += 97) {
      place(i);
      for (const o of group.children) assert.ok(o.count <= o.instanceMatrix.count, `${park.id} 좌석 ${i}: ${o.count} > ${o.instanceMatrix.count}`);
    }
  }
});

test('손잡이 · 조명탑 · 지붕보', () => {
  const kit = fresh(), g = jamsil.geo, low = g.tiers.find((t) => t.id === 'L'), up = g.tiers.find((t) => t.canopy);
  assert.deepEqual(g.tiers.filter(railFits).map((t) => t.id), ['L']);
  assert.equal(kitRails(kit, buildVenueModel(BALLPARKS.find((p) => p.id === 'gocheok')).geo, mats).children.length, 0, '기울기가 다른 구장은 지금 손잡이를 둔다');
  const rails = kitRails(kit, g, mats).children[0];
  assert.equal(rails.count, low.bands.reduce((n, b) => n + b.aisles.length * Math.floor((b.rowTo - b.rowFrom - 3 + 4) / 5), 0));
  // 잠실 출입구(한 통로 걸러 하나, 세 줄)에 걸리는 손잡이만 빠진다
  const cut = low.bands.reduce((k, b) => { const n = b.rowTo - b.rowFrom + 1; return k + b.aisles.reduce((c, _, ai) => c + [1, 6, 11].filter((r) => r + 3 < n && railCuts(r, vomitoryRow(n, low.rise, ai))).length, 0); }, 0);
  assert.ok(cut > 0);
  assert.equal(kitRails(kit, g, mats, true).children[0].count, rails.count - cut);
  // 기둥 셋(0 · 가운데 · 끝)의 발이 그 자리 디딤판 높이에 선다
  const box = new THREE.Box3().setFromBufferAttribute(kit.rail_aisle.steel_dark.attributes.position);
  assert.ok(Math.abs(box.min.y) < 0.01 && Math.abs(-box.min.z - 2.55) < 0.12, `${box.min.toArray()}`);

  const lamps = g.lights.map((l, k) => ({ x: l.x, z: l.z, base: k < 2 ? 26 : 0, H: k < 2 ? 35 : l.height, yaw: l.yaw, on: k < 2 }));
  const towers = kitTowers(kit, lamps, mats);
  assert.equal(towers.children.find((o) => o.geometry === kit.floodlight_far.lamp).count, 2 * 80 + 4 * 52);
  const tall = new THREE.Box3().setFromObject(towers);
  assert.ok(Math.abs(tall.min.y) < 0.01, `기둥 밑 ${tall.min.y}`);

  // 지붕 밑면: 앞 끝 26.2m 에서 뒷벽 위 3.3m 까지 낮아진다
  const roofY = up.canopy.y + 2.5, d0 = up.canopy.d[0], under = (d) => roofY - (3.2 * (d - d0)) / (up.back.d - d0), ts = Array.from({ length: 142 }, (_, k) => 0.08 + k * 0.006);
  const roof = kitSoffit(kit, g, up, ts, under, mats), [beams, purlins, decks] = roof.children;
  assert.deepEqual(roof.children.map((o) => o.name), ['roof_girder.steel', 'roof_purlin.steel', 'roof_deck.steel']);
  assert.equal(beams.count, 36);
  assert.equal(purlins.count, 36 * 7);
  for (const o of roof.children) for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, m4); assert.ok(m4.determinant() > 0, `${o.name} ${k} 의 앞뒷면이 뒤집혔다`); }
  // 셋 다 행렬의 두 축이 기운 밑면(3.2 / 11)에 누워 있다 — 셰이더가 그 축으로 지붕 위 등의 빛을 막는다
  const [ax, ay, az, o3] = Array.from({ length: 4 }, () => new THREE.Vector3());
  for (const o of roof.children) for (let k = 0; k < o.count; k++) {
    o.getMatrixAt(k, m4); m4.extractBasis(ax, ay, az); o3.setFromMatrixPosition(m4);
    const lid = az.cross(ax).normalize();
    if (lid.y > 0) lid.negate();
    assert.ok(Math.abs(Math.hypot(lid.x, lid.z) / -lid.y - 3.2 / (up.back.d - d0)) < 0.03, `${o.name} ${k} 기울기 ${Math.hypot(lid.x, lid.z) / -lid.y}`);
    assert.ok(lid.x * (0 - o3.x) + lid.z * (-40 - o3.z) > 0, `${o.name} ${k} 의 밑면이 그라운드를 등진다`);
  }
  // 골판: 밑면 바로 아래(6cm 안)에 깔리고, 이웃한 두 장 사이가 앞뒤 모두 벌어지지 않는다
  const edge = (k, x, z) => { decks.getMatrixAt(k, m4); return new THREE.Vector3(x, 0, z).applyMatrix4(m4); };
  for (let k = 0; k + 1 < decks.count; k++) for (const [z, d] of [[0, d0], [-11, up.back.d + 0.9]]) {
    const [a, b] = [-0.5, 0.5].map((x) => edge(k, x, z)), [c, e] = [-0.5, 0.5].map((x) => edge(k + 1, x, z)), gap = (a.clone().add(b).distanceTo(c.clone().add(e)) - a.distanceTo(b) - c.distanceTo(e)) / 2;
    assert.ok(a.y < under(d) && a.y > under(d) - 0.06, `골판 ${k} 높이 ${a.y - under(d)}`);
    assert.ok(gap < 0.03, `골판 ${k} 와 ${k + 1} 사이가 ${gap}m 벌어졌다`);
  }
  // 보의 다리는 뒷벽 뒤 기둥 속으로 들어가고, 앉은 자리 위로는 끝 열에서도 2m 넘게 뜬다
  const v = new THREE.Vector3(), pos3 = kit.roof_girder.steel.attributes.position, wall = Array.from({ length: 6001 }, (_, k) => g.pointAt('infield', k / 6000, up.back.d));
  let low9 = Infinity;
  beams.getMatrixAt(18, m4);
  for (let i = 0; i < pos3.count; i++) {
    v.fromBufferAttribute(pos3, i).applyMatrix4(m4);
    const q = wall.reduce((a, b) => ((b.x - v.x) ** 2 + (b.z - v.z) ** 2 < (a.x - v.x) ** 2 + (a.z - v.z) ** 2 ? b : a));
    if ((v.x - q.x) * q.nx + (v.z - q.z) * q.nz < 0) low9 = Math.min(low9, v.y);
    else assert.ok(v.y > up.back.y - 0.05, `다리가 바닥 밑으로 ${up.back.y - v.y}m`);
  }
  assert.ok(low9 > up.back.y + 2, `끝 열 위 ${low9 - up.back.y}m`);
});

test('앞 난간 · 그물 기둥 · 불펜 울타리', () => {
  const kit = fresh(), g = jamsil.geo, tier = g.tiers.find((t) => t.id === 'L'), top = tier.bands[0].y[0] + 0.75, d = tier.bands[0].d[0];
  const curve = Array.from({ length: 6001 }, (_, k) => g.pointAt('infield', k / 6000, d - 0.15)), off = (x, z) => Math.min(...curve.map((p) => Math.hypot(p.x - x, p.z - z)));
  const span = (part) => new THREE.Box3().setFromBufferAttribute(part.steel_dark.attributes.position);
  {
    const name = 'rail_front_low', tall = 0.112, o = kitFront(kit, g, tier, mats).children[0], w = span(kit[name]).max.x;
    const box = new THREE.Box3().setFromObject(o);
    assert.ok(Math.abs(box.min.y - top) < 0.01 && Math.abs(box.max.y - top - tall) < 0.01, `${name} 높이 ${box.min.y}~${box.max.y}`);
    let prev = null;
    for (let k = 0; k < o.count; k++) {
      o.getMatrixAt(k, m4);
      const a = new THREE.Vector3(-w, 0, 0).applyMatrix4(m4), b = new THREE.Vector3(w, 0, 0).applyMatrix4(m4), c = a.clone().add(b).multiplyScalar(0.5);
      if (prev) assert.ok(prev.distanceTo(a) < 1e-3, `${name} ${k} 번째가 앞 토막과 ${prev.distanceTo(a)}m 떨어졌다`);
      for (const p of [a, b, c]) assert.ok(off(p.x, p.z) < 0.12, `${name} ${k}: 벽 가운데에서 ${off(p.x, p.z)}m`);
      prev = b;
    }
  }
  const ts = Array.from({ length: 61 }, (_, k) => 0.2 + k * 0.01), [mast] = kitNet(kit, g, tier, ts, mats).children;
  assert.equal(mast.count, 2);
  for (const v of pos(mast)) assert.ok(Math.abs(v.y - top) < 1e-4 && off(v.x, v.z) < 0.01);
  for (const [k, t] of [[0, 0.25], [1, 0.75]]) { // 사다리는 그물 안쪽에서 먼 쪽
    mast.getMatrixAt(k, m4);
    const inside = g.pointAt('infield', t, d), far = (x) => { const v = new THREE.Vector3(x, 0, 0).applyMatrix4(m4); return Math.hypot(v.x - inside.x, v.z - inside.z); };
    assert.ok(far(-0.7) > far(0));
  }
  const pen = kitBullpen(kit, mats);
  assert.equal(pen.children.length, 3);
  const box = new THREE.Box3().setFromObject(pen), P = pos(pen.children[0]);
  assert.ok(Math.abs(box.min.y) < 0.01 && Math.abs(box.max.y - 1.62) < 0.01);
  assert.equal(P.length, 18); // 한쪽에 그라운드 쪽 여섯 장 + 더그아웃 쪽 한 장 + 사진기자석 앞 두 장. 토막 끝이 4m 마다 이어져 칸의 모서리에 닿는다
  const ends = P.flatMap((_, k) => [-2, 2].map((x) => { pen.children[0].getMatrixAt(k, m4); const v = new THREE.Vector3(x, 0, 0).applyMatrix4(m4), a = Math.abs(v.x); return [(a - v.z) * Math.SQRT1_2, (a + v.z) * Math.SQRT1_2]; }));
  const want = [[23, 9.3], [23, 13.3], [16.8, 13.1], [19.9, 11.2], ...[23, 27, 31, 35, 39, 43, 47].map((a) => [a, 9.3])];
  for (const e of ends) assert.ok(want.some((w) => Math.hypot(w[0] - e[0], w[1] - e[1]) < 1e-3), e.join());
  for (const w of want) assert.ok(ends.filter((e) => Math.hypot(w[0] - e[0], w[1] - e[1]) < 1e-3).length >= 2, `${w} 에 닿는 토막이 없다`);
});

test('잠실 더그아웃 모형: 지붕 앞 테 · 난간 · 긴 의자가 앞벽 앞 한 칸에 빈틈없이 놓인다', () => {
  const kit = fresh(), g = jamsil.geo, dug = kitDugout(kit, g, 0.5, mats), along = (v) => (Math.abs(v.x) - v.z) * Math.SQRT1_2;
  assert.deepEqual([...new Set(dug.children.map((o) => o.name.split('.')[0]))], ['dugout_edge', 'dugout_rail', 'dugout_bench']);
  for (const o of dug.children) assert.equal(o.count, 8, o.name);
  const box = new THREE.Box3().setFromObject(dug);
  assert.ok(box.min.y > -0.01 && box.max.y < 1.8, `높이 ${box.min.y}~${box.max.y}`); // 앞벽 윗면 2.15 아래
  const rail = dug.children.find((o) => o.name.startsWith('dugout_rail'));
  const ends = pos(rail).flatMap((_, k) => [-1.25, 1.25].map((x) => { rail.getMatrixAt(k, m4); return new THREE.Vector3(x, 0, 1.8).applyMatrix4(m4); }));
  for (const s of [-1, 1]) {
    const e = ends.filter((v) => v.x * s > 0).map(along).sort((a, b) => a - b);
    assert.ok(Math.abs(e[0] - 6) < 0.6 && Math.abs(e.at(-1) - 17) < 0.6, `${e[0]} ~ ${e.at(-1)}`);
    for (let k = 1; k + 1 < e.length; k += 2) assert.ok(Math.abs(e[k] - e[k + 1]) < 1e-3, '토막 사이가 벌어진다');
  }
  for (const v of ends) assert.ok(Math.abs(Math.min(...Array.from({ length: 4001 }, (_, k) => { const p = g.pointAt('infield', k / 4000, -1.8); return Math.hypot(p.x - v.x, p.z - v.z); }))) < 0.05);
});

test('못 읽으면 null, 다음에 다시 받고, 받은 뒤에는 기억한다', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const answers = [() => new Response('', { status: 404 }), () => new Response('<!doctype html>'), () => new Response(file.subarray(0, 5000)), () => { throw new TypeError('끊긴 망'); }, () => new Response(file)];
  const get = t.mock.method(globalThis, 'fetch', async () => answers[get.mock.callCount()]());
  for (let k = 0; k < 4; k++) assert.equal(await loadKit(), null);
  const [a, b] = [await loadKit(), await loadKit()];
  assert.equal(get.mock.callCount(), 5);
  assert.notEqual(a.seat_open.seat_plastic, b.seat_open.seat_plastic, '형상은 장면마다 새로 만든다(치운 장면의 것을 쓰지 않게)');
  assert.deepEqual(a.seat_open.seat_plastic.index.array, b.seat_open.seat_plastic.index.array);
  assert.match(String(get.mock.calls[0].arguments[0]), /kit\.bin$/);
});
