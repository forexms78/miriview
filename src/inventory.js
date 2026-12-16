// 가짜 재고 — 씨앗(venueId+eventId+sectionId)으로 정해지는 난수라 같은 경기·구역은 새로 고쳐도 같다.
// 팔린 좌석은 2~4석씩 붙어 있고, 비싼 등급·앞 열·주말이 더 많이 팔린다(등급별 약 55~92%).
// 좌석 상태 배열은 구역 안 좌석 순서(열 0부터, 열 안은 왼쪽→오른쪽). 0 빈 좌석 · 1 판매됨 · 2 내가 담음.

const cache = new Map();

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

// mulberry32
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gameOf(model, eventId) {
  return model.data.games?.find((g) => g.id === eventId) ?? null;
}

export function priceOf(model, zoneId, eventId) {
  const zone = model.zones.find((z) => z.id === zoneId);
  return zone?.price?.[gameOf(model, eventId)?.dayType ?? 'weekday'] ?? null;
}

// 구역 안 좌석 번호. 없는 열·번이면 -1
export function seatIndex(section, row, seat) {
  if (!(row >= 0 && row < section.rows.length && seat >= 0 && seat < section.rows[row])) return -1;
  let i = seat;
  for (let r = 0; r < row; r++) i += section.rows[r];
  return i;
}

function baseStates(model, eventId, section) {
  const key = `${model.id}|${eventId}|${section.id}`;
  let out = cache.get(key);
  if (out) return out;
  const rand = rng(hash(key));
  const prices = [...new Set(model.zones.map((z) => z.price?.weekday ?? 0))].sort((a, b) => a - b);
  const p = model.zones.find((z) => z.id === section.zoneId)?.price?.weekday ?? 0;
  const rank = prices.length > 1 ? prices.indexOf(p) / (prices.length - 1) : 0.5;
  const weekend = gameOf(model, eventId)?.dayType === 'weekend';
  const rate = Math.min(0.92, 0.55 + 0.3 * rank + (weekend ? 0.07 : 0));

  out = new Uint8Array(section.seatCount);
  let i = 0;
  section.rows.forEach((n, r) => {
    const front = section.rows.length > 1 ? r / (section.rows.length - 1) : 0.5;
    const pr = Math.min(0.94, Math.max(0.4, rate * (1.08 - 0.16 * front)));
    const gapMean = (3 * (1 - pr)) / pr; // 판매 묶음 평균 3석에 맞춘 빈 칸 평균
    let k = Math.floor(rand() * (gapMean + 1)); // 열 첫머리 빈 칸
    while (k < n) {
      const run = 2 + Math.floor(rand() * 3);
      for (let q = 0; q < run && k < n; q++, k++) out[i + k] = 1;
      const g = rand() * 2 * gapMean; // 평균이 gapMean 이 되게 확률로 올림
      k += Math.floor(g) + (rand() < g % 1 ? 1 : 0);
    }
    i += n;
  });
  cache.set(key, out);
  return out;
}

const sameSeat = (it, model, eventId, sectionId) =>
  it.type === 'seat' && it.venueId === model.id && it.eventId === eventId && it.sectionId === sectionId;

export function getSeatStates(model, eventId, sectionId, orders, cart) {
  const section = model.sectionById[sectionId];
  if (!section || section.kind !== 'seats') return new Uint8Array(0);
  const out = baseStates(model, eventId, section).slice();
  const mark = (it, v) => {
    if (!sameSeat(it, model, eventId, sectionId)) return;
    const i = seatIndex(section, it.row, it.seat);
    if (i >= 0) out[i] = v;
  };
  for (const o of orders) for (const it of o.items) mark(it, 1);
  for (const it of cart) mark(it, 2);
  return out;
}

// {left, price, zone} — area 구역은 left·price 가 null
export function getSectionSummary(model, eventId, sectionId, orders, cart) {
  const section = model.sectionById[sectionId];
  const zone = model.zones.find((z) => z.id === section?.zoneId) ?? null;
  if (!section || section.kind !== 'seats') return { left: null, price: null, zone };
  const states = getSeatStates(model, eventId, sectionId, orders, cart);
  let left = 0;
  for (const v of states) if (v === 0) left++;
  return { left, price: priceOf(model, section.zoneId, eventId), zone };
}
