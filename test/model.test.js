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
      const near = { true: [], false: [] }; // 폴 둘레(파울라인 45° 앞뒤) 좌석
      for (const s of m.sections) {
        const infield = tierCurve[tierOf(s)] === 'infield';
        for (let i = s.firstSeatIndex; i < s.firstSeatIndex + s.seatCount; i++) {
          const a = Math.abs(deg(buf[i * 4], buf[i * 4 + 2]));
          assert.ok(infield ? a > 45 : a < 45 || park.field.wrap, `${s.id} 각도 ${a}`);
          if (Math.abs(a - 45) < 8) near[infield].push([buf[i * 4], buf[i * 4 + 2]]);
        }
      }
      // 외야가 폴을 지나 돌아 들어가는 구장은 각도 대신 내야 좌석과의 거리로 본다(사이에 계단이 있다)
      if (park.field.wrap) for (const [x, z] of near.false) for (const [u, v] of near.true) assert.ok(Math.hypot(x - u, z - v) > 3, `외야 ${x},${z} 내야 ${u},${v}`);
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

// 구역 번호와 등급(구단 배치도 기준, docs/seatmap-check.md 1절·3절). 층·밴드마다 [1루 끝, 홈 뒤, 3루 끝], 외야는 [우측 폴, 좌측 폴] 의 '번호 등급'
const NUMBERS = {
  jamsil: { L0: ['101 red', '110 premium', '120 red'], L1: ['201 red', '212 table', '224 red'], U0: ['301 navy', '315 navy', '330 navy'], OF0: ['401 green', '422 green'] },
  gocheok: { L0: ['101 burg', '110 club', '119 burg'], L1: ['201 burg', '211 naver', '222 burg'], U0: ['301 f3', '312 f3', '324 f3'], T0: ['401 f4', '413 f4', '425 f4'], OF0: ['132 of', '121 of'] },
  munhak: { L0: ['1B cheer', '9B live', '18B away'], L1: ['201B field', '210B nobrand', '220B field'], U0: ['401B sky', '413B sky', '425B sky'], OF0: ['104B of', '116B of'] },
  suwon: { L0: ['101 infield', '109 center', '118 infield'], L1: ['201 infield', '210 table', '220 infield'], U0: ['401 sky', '413 sky', '425 sky'], OF0: ['507 of', 'LF-1 of'] },
  daejeon: { L0: ['101 infield', '110 back', '119 infield'], L1: ['201 infield', '211 infield', '222 infield'], U0: ['401 upper', '412 table4', '424 upper'], OF0: ['505 of', '501 of'], OR0: ['511 of', '506 of'] },
  daegu: { L0: ['1-7 in1', 'V1 vip', '3-7 in3'], L1: ['1-19 in1', '1-8 blue', '3-19 in3'], U0: ['U1 sky', 'U16 sky', 'U32 sky'], OF0: ['RF-1 of', 'LF-1 of'] },
  gwangju: { L0: ['101 k5', '110 champ', '119 k5'], L1: ['201 k5', '211 table', '222 k5'], U0: ['501 ev', '513 ev', '525 ev'], OF0: ['412 of', '401 of'] },
  changwon: { L0: ['101 picnic', '110 premium', '119 picnic'], L1: ['201 infield', '211 table', '222 infield'], U0: ['301 upper', '312 upper', '323 upper'], OF0: ['138 of', '125 of'] },
  sajik: { L0: ['118 field', '022 centerTable', '318 field'], L1: ['129 field', '033 field', '329 field'], U0: ['138 upper', '054 centerUpper', '338 upper'], OF0: ['921 of', '721 of'] },
};
// 등급이 이어지는 묶음(1루 끝 → 3루 끝) — 배치도와 어긋났던 세 구장
const ZONE_RUNS = {
  jamsil: {
    L0: 'red 101-105, blue 106-108, table 109, premium 110-111, table 112, blue 113-115, red 116-120',
    L1: 'red 201-203, orange 204-207, blue 208-210, table 211-214, blue 215-217, orange 218-221, red 222-224',
    U0: 'navy 301-330',
    OF0: 'green 401-404, cheer 405-408, green 409-422',
  },
  suwon: { L0: 'infield 101-103, cheer 104-106, table 107, center 108-111, table 112, cheer 113-115, infield 116-118' },
  daejeon: { L0: 'infield 101-102, cheer 103-105, table 106, ctable 107-108, back 109-111, ctable 112-113, table 114, cheer 115-116, infield 117-119' },
};

test('구역 번호와 등급이 구단 배치도의 방향·꼴과 같다', () => {
  for (const park of BALLPARKS) {
    const m = buildVenueModel(park), bands = {};
    for (const s of m.sections) (bands[m.geo.sections[s.id].tier + m.geo.sections[s.id].band] ??= []).unshift(s); // 1루·우측 폴부터
    const got = {}, tag = (s) => `${s.id} ${s.zoneId}`;
    for (const [k, a] of Object.entries(bands)) {
      const infield = m.geo.sections[a[0].id].curve === 'infield';
      assert.ok(a[0].center[0] > a.at(-1).center[0], `${park.id} ${k} 첫 구역이 1루 쪽`);
      got[k] = infield ? [a[0], a[Math.ceil(a.length / 2) - 1], a.at(-1)].map(tag) : [a[0], a.at(-1)].map(tag);
    }
    assert.deepEqual(got, NUMBERS[park.id], park.id);
    for (const [k, want] of Object.entries(ZONE_RUNS[park.id] ?? {})) {
      const runs = [];
      for (const s of bands[k]) if (runs.at(-1)?.z === s.zoneId) runs.at(-1).b = s.id; else runs.push({ z: s.zoneId, a: s.id });
      assert.equal(runs.map((r) => `${r.z} ${r.a}${r.b ? `-${r.b}` : ''}`).join(', '), want, `${park.id} ${k}`);
    }
  }
});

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

test('경기 · 공연 날짜의 요일이 2026년 달력과 맞는다', () => {
  for (const v of [...BALLPARKS, ...FESTIVALS]) for (const { dateLabel } of v.games ?? v.days) {
    const [, m, d, w] = dateLabel.match(/^(\d+)\.(\d+)\((.)\)$/);
    assert.equal('일월화수목금토'[new Date(Date.UTC(2026, m - 1, d)).getUTCDay()], w, `${v.id} ${dateLabel}`);
  }
  const busy = BALLPARKS.flatMap((v) => v.games.flatMap((g) => [g.home, g.away, v.id].map((x) => `${g.dateLabel} ${x}`)));
  assert.deepEqual(busy.filter((x, i) => busy.indexOf(x) !== i), [], '한 팀 · 한 구장은 하루에 한 경기');
});

test('모르는 종류는 오류', () => {
  assert.throws(() => buildVenueModel({ kind: 'soccer' }));
});

test('폴 옆을 잇는 단의 바깥 난간은 끊기지 않는 한 선으로 1층 뒷벽에서 외야 테까지 간다 — 채운 단의 뒷벽이 그 밖으로 나가지 않는다', () => {
  let rims = 0;
  for (const data of BALLPARKS) {
    const { geo: g } = buildVenueModel(data);
    for (const c of g.corners ?? []) {
      if (!c.fill) continue;
      rims++;
      const name = `rim${c.e}`, gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), lower = g.tiers.filter((t) => t.curve === 'infield').sort((a, b) => a.back.d - b.back.d)[0], of = g.tiers.find((t) => t.id === c.tier);
      assert.ok(gap(g.pointAt(name, 0, 0), g.pointAt('infield', c.infield, lower.back.d)) < 0.1, `${data.id} ${name} 1층 쪽 끝`);
      assert.ok(gap(g.pointAt(name, 1, 0), g.pointAt('outfield', c.outfield, of.back.d + 8)) < 0.1, `${data.id} ${name} 외야 쪽 끝`);
      const rim = Array.from({ length: 801 }, (_, i) => g.pointAt(name, i / 800, 0));
      for (const f of c.fill) for (let i = 0; i <= 20; i++) {
        const [t0, t1] = f.tier.spans[0], s = g.pointAt(f.tier.curve, t0 + ((t1 - t0) * i) / 20, f.tier.back.d), q = rim.reduce((m, r) => (gap(r, s) < gap(m, s) ? r : m));
        assert.ok((s.x - q.x) * q.nx + (s.z - q.z) * q.nz < 0.05, `${data.id} ${f.tier.id} 뒷벽이 난간 밖에 있다`);
      }
    }
  }
  assert.equal(rims, 5); // 문학 · 사직 양쪽, 수원 3루
});
