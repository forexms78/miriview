import test from 'node:test';
import assert from 'node:assert/strict';
import { buildVenueModel } from '../src/model/index.js';
import { BALLPARKS } from '../src/data/ballparks.js';
import { FESTIVALS } from '../src/data/festivals.js';

const deg = (x, z) => (Math.atan2(x, -z) * 180) / Math.PI; // 중견수 축에서 1루 쪽 양수

function inPolygon(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

for (const park of BALLPARKS) {
  test(`야구장 ${park.id}`, async (t) => {
    const m = buildVenueModel(park);
    const buf = m.seatBuffer;
    const tierOf = (s) => m.geo.sections[s.id].tier;
    const tierCurve = Object.fromEntries(m.geo.tiers.map((x) => [x.id, x.curve]));

    await t.test('구역 id 가 겹치지 않는다', () => {
      assert.equal(new Set(m.sections.map((s) => s.id)).size, m.sections.length);
    });

    await t.test('좌석 좌표가 전부 유한한 수다', () => {
      assert.equal(buf.length, m.seatCount * 4);
      for (const v of buf) assert.ok(Number.isFinite(v));
    });

    await t.test('전체 좌석 수가 capacity ±3%', () => {
      assert.ok(Math.abs(m.seatCount / park.capacity - 1) <= 0.03, `${m.seatCount} / ${park.capacity}`);
    });

    await t.test('구역·좌석 일련 순서가 이어지고 seatPosition·seatFacing 이 seatBuffer 와 같다', () => {
      let next = 0;
      for (const s of m.sections) {
        assert.equal(s.firstSeatIndex, next);
        assert.equal(s.rows.reduce((a, b) => a + b, 0), s.seatCount);
        assert.ok(s.rows.every((n) => n > 0), `${s.id} 빈 열`);
        assert.ok(m.zones.some((z) => z.id === s.zoneId), `${s.id} 등급 ${s.zoneId}`);
        assert.ok(s.outline.length >= 4 && s.outline.flat().every(Number.isFinite));
        next += s.seatCount;
        const last = s.rows.length - 1;
        const i = s.firstSeatIndex + s.seatCount - 1;
        assert.deepEqual(m.seatPosition(s.id, last, s.rows[last] - 1), [buf[i * 4], buf[i * 4 + 1], buf[i * 4 + 2]]);
        const [fx, fz] = m.seatFacing(s.id, 0, 0);
        assert.ok(Math.abs(Math.hypot(fx, fz) - 1) < 1e-6);
      }
      assert.equal(next, m.seatCount);
      assert.equal(m.seatPosition('없음', 0, 0), null);
      assert.equal(m.seatPosition(m.sections[0].id, 0, 999), null);
    });

    await t.test('같은 구역 안 이웃 좌석 간격이 0.45~0.6m', () => {
      for (const s of m.sections) {
        let i = s.firstSeatIndex;
        for (const n of s.rows) {
          for (let k = 1; k < n; k++) {
            const a = (i + k - 1) * 4, b = (i + k) * 4;
            const gap = Math.hypot(buf[a] - buf[b], buf[a + 1] - buf[b + 1], buf[a + 2] - buf[b + 2]);
            assert.ok(gap >= 0.45 && gap <= 0.6, `${s.id} 간격 ${gap}`);
          }
          i += n;
        }
      }
    });

    await t.test('같은 입력 두 번에 같은 결과', () => {
      const m2 = buildVenueModel(park);
      assert.deepEqual(m2.seatBuffer, buf);
      assert.deepEqual(JSON.stringify(m2.sections), JSON.stringify(m.sections));
      assert.deepEqual(JSON.stringify(m2.geo), JSON.stringify(m.geo));
    });

    await t.test('모든 좌석이 그라운드 밖(페어 지역에 좌석 없음)', () => {
      const c = m.geo.curves.outfield;
      const fair = [[0, 0], ...Array.from(c.x, (x, i) => [x, c.z[i]])];
      for (let i = 0; i < buf.length; i += 4) assert.ok(!inPolygon(buf[i], buf[i + 2], fair), `좌석 ${i / 4}`);
    });

    await t.test('내야 스탠드는 파울 지역, 외야 스탠드는 파울라인 안쪽 — 서로 겹치지 않는다', () => {
      for (const s of m.sections) {
        const infield = tierCurve[tierOf(s)] === 'infield';
        for (let i = s.firstSeatIndex; i < s.firstSeatIndex + s.seatCount; i++) {
          const a = Math.abs(deg(buf[i * 4], buf[i * 4 + 2]));
          assert.ok(infield ? a > 45 : a < 45, `${s.id} 각도 ${a}`);
        }
      }
    });

    await t.test('같은 곡선의 층은 위에서 볼 때 겹치지 않는다', () => {
      const tiers = m.geo.tiers;
      for (const a of tiers) {
        for (const b of tiers) {
          const t0 = (x) => Math.min(...x.spans.map((s) => s[0])), t1 = (x) => Math.max(...x.spans.map((s) => s[1]));
          if (a === b || a.curve !== b.curve || a.bands[0].d[0] > b.bands[0].d[0] || t1(a) < t0(b) || t1(b) < t0(a)) continue;
          assert.ok(a.back.d <= b.bands[0].d[0], `${a.id} 뒤 ${a.back.d} > ${b.id} 앞 ${b.bands[0].d[0]}`);
        }
      }
    });

    await t.test('곡선 함수: t 가 늘 증가하고 pointAt 이 표본과 맞는다', () => {
      for (const c of Object.values(m.geo.curves)) {
        for (let i = 1; i < c.t.length; i++) assert.ok(c.t[i] > c.t[i - 1]);
      }
      const name = 'infield', c = m.geo.curves[name], i = 37;
      const p = m.geo.pointAt(name, c.t[i], 5);
      assert.ok(Math.abs(p.x - (c.x[i] + c.nx[i] * 5)) < 1e-6 && Math.abs(p.z - (c.z[i] + c.nz[i] * 5)) < 1e-6);
    });
  });
}

// 구역이 바라봐야 하는 무대(안내도 기준)
const FACES = {
  pentaport: { A: 'main', B: 'second', C: 'third', P1: 'main', P2: 'second', W1: 'main', W2: 'second' },
  seouljazz: { S: 'main', PL: 'main', PR: 'main', PB: 'main', SG: 'garden' },
  jarasum: { J1: 'main', J2: 'lounge', C: 'main' },
  wdjf: { GA: 'main', GB: 'main', MVIP: 'main', VVIP: 'main', WS: 'welcome', PS: 'platform', DS: 'dream' },
  s2o: { GA: 'main', GB: 'main', DL: 'main', DR: 'main', WS: 'welcome' },
  edck: { GA: 'kinetic', VIP: 'kinetic', SKY: 'kinetic', BJ: 'bionic', DF: 'boombox', CV: 'circuit', CG: 'circuit', BV: 'bloom', SB: 'bloom' },
};

test('페스티벌 목록: 날짜순, 갈래, 요일 지정 표', () => {
  assert.deepEqual(FESTIVALS.map((f) => f.id), ['seouljazz', 'wdjf', 's2o', 'pentaport', 'edck', 'jarasum']);
  for (const f of FESTIVALS) {
    assert.ok(['록', '재즈', 'EDM'].includes(f.genre), `${f.id} genre`);
    for (const t of f.tickets) if (t.dayIds) assert.ok(t.dayIds.length === t.dayCount && t.dayIds.every((d) => f.days.some((x) => x.id === d)), `${f.id} ${t.id}`);
  }
});

for (const f of FESTIVALS) {
  test(`페스티벌 ${f.id}`, () => {
    const m = buildVenueModel(f);
    assert.equal(m.kind, 'festival');
    assert.equal(m.sections.length, f.areas.length);
    assert.equal(new Set(m.sections.map((s) => s.id)).size, m.sections.length);
    assert.equal(new Set(f.stages.map((s) => s.id)).size, f.stages.length);
    assert.equal(f.stages.filter((s) => s.role === 'main').length, 1);
    for (const [i, s] of m.sections.entries()) {
      const a = f.areas[i];
      assert.equal(s.kind, 'area');
      assert.equal(s.seatCount, a.capacity);
      assert.equal(s.viewable, a.viewable);
      assert.equal(s.ticketed, a.ticketed);
      assert.ok(inPolygon(s.center[0], s.center[2], s.outline), `${s.id} 중심이 다각형 안`);
      assert.ok(inPolygon(s.center[0], s.center[2], f.ground.outline), `${s.id} 가 행사장 안`);
      assert.ok(m.zones.some((z) => z.id === s.zoneId && z.price === null));
      // 다른 구역의 꼭짓점이 이 구역 안에 들어오지 않는다(겹치지 않는다)
      for (const o of f.areas) if (o !== a) for (const [x, z] of o.outline) assert.ok(!inPolygon(x, z, a.outline), `${o.id} 꼭짓점이 ${a.id} 안`);
      // 볼 수 있는 구역은 바라보는 무대 앞에 있다
      const g = m.geo.areas[s.id];
      assert.ok(g.eye > g.deck && g.eye < g.deck + 2);
      if (!s.viewable) continue;
      const st = f.stages.find((x) => x.id === g.stage);
      const r = (st.facingDeg * Math.PI) / 180;
      assert.ok((s.center[0] - st.pos[0]) * Math.sin(r) + (s.center[2] - st.pos[1]) * Math.cos(r) > 0, `${s.id} 가 ${st.id} 앞`);
    }
    for (const [id, stage] of Object.entries(FACES[f.id] ?? {})) assert.equal(m.geo.areas[id].stage, stage, `${f.id} ${id}`);
    for (const st of f.stages) assert.ok(inPolygon(st.pos[0], st.pos[1], f.ground.outline), `${st.id} 무대가 행사장 안`);
    assert.equal(m.zones.length, new Set(f.areas.map((a) => a.type)).size);
    assert.equal(m.focus[1], 6);
    assert.equal(m.seatBuffer.length, 0);
    assert.equal(m.seatPosition(f.areas[0].id, 0, 0), null);
    assert.equal(m.geo.stages, f.stages);
    assert.deepEqual(JSON.stringify(buildVenueModel(f).geo), JSON.stringify(m.geo));
  });
}

test('모르는 종류는 오류', () => {
  assert.throws(() => buildVenueModel({ kind: 'soccer' }));
});
