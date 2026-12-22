import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildVenueModel } from '../src/model/index.js';
import { BALLPARKS } from '../src/data/ballparks.js';
import { readKit, loadKit, kitSeats, kitRails, kitTowers, kitGirders, railFits } from '../src/three/kit.js';
import { disposeTree } from '../src/three/util.js';

const file = readFileSync(new URL('../public/kit/kit.bin', import.meta.url));
const fresh = () => readKit(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const mat = new THREE.MeshStandardMaterial(), mats = Object.fromEntries(['seat_plastic', 'steel', 'steel_dark', 'plate', 'concrete', 'lamp'].map((k) => [k, mat]));
// 장면의 좌석 메시 흉내: aSeat = (구역, 상태, 좌석 번호, 글자), 좌석마다 다른 색 · 빛
const chairsOf = (m) => {
  const geo = new THREE.BufferGeometry(), chairs = new THREE.InstancedMesh(geo, mat, m.seatCount);
  geo.setAttribute('aSeat', new THREE.InstancedBufferAttribute(Float32Array.from({ length: m.seatCount * 4 }, (_, k) => [0, +((k >> 2) % 3 === 0), k >> 2, 0][k % 4]), 4));
  geo.setAttribute('aLit', new THREE.InstancedBufferAttribute(Float32Array.from({ length: m.seatCount * 2 }, (_, k) => k), 2));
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
  // 기둥 셋(0 · 가운데 · 끝)의 발이 그 자리 디딤판 높이에 선다
  const box = new THREE.Box3().setFromBufferAttribute(kit.rail_aisle.steel_dark.attributes.position);
  assert.ok(Math.abs(box.min.y) < 0.01 && Math.abs(-box.min.z - 2.55) < 0.12, `${box.min.toArray()}`);

  const lamps = g.lights.map((l, k) => ({ x: l.x, z: l.z, base: k < 2 ? 26 : 0, H: k < 2 ? 35 : l.height, yaw: l.yaw, on: k < 2 }));
  const towers = kitTowers(kit, lamps, mats);
  assert.equal(towers.children.find((o) => o.geometry === kit.floodlight_far.lamp).count, 2 * 80 + 4 * 52);
  const tall = new THREE.Box3().setFromObject(towers);
  assert.ok(Math.abs(tall.min.y) < 0.01, `기둥 밑 ${tall.min.y}`);

  const roofY = up.canopy.y + 2.5, ts = [0.3, 0.5, 0.7], beams = kitGirders(kit, g, up, ts, roofY, mats).children[0];
  const b = new THREE.Box3().setFromObject(beams);
  assert.equal(beams.count, 3);
  assert.ok(b.max.y <= roofY + 0.01 && b.min.y > up.back.y + 1.1 - 0.06, `보 ${b.min.y}~${b.max.y}, 뒷벽 위 ${up.back.y + 1.1}`);
});

test('못 읽으면 null', async (t) => {
  t.mock.method(console, 'warn', () => {});
  assert.equal(await loadKit('data:text/html,<!doctype html>'), null);
  assert.equal(await loadKit('data:application/octet-stream;base64,' + file.subarray(0, 5000).toString('base64')), null);
  assert.ok((await loadKit('data:application/octet-stream;base64,' + file.toString('base64'))).seat_open);
});
