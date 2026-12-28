// 화면 공통 — 돈 · 이름 표기, 자리 글, 표의 날짜 묶음
import { BALLPARKS } from '../data/ballparks.js';
import { FESTIVALS } from '../data/festivals.js';

export const VENUES = [...BALLPARKS, ...FESTIVALS];
// 프로토타입 없는 객체 — 주소·저장값의 '__proto__'·'constructor' 같은 이름이 경기장으로 잡히지 않게
export const venueById = Object.assign(Object.create(null), Object.fromEntries(VENUES.map((v) => [v.id, v])));

// 숫자가 아니면 0 — 저장값이 그대로 화면 글로 들어가지 않게
const fin = (n) => (Number.isFinite(n) ? n : 0);
export const won = (n) => `${fin(n).toLocaleString('ko-KR')}원`;
export const num = (n) => fin(n).toLocaleString('ko-KR');

export const gameOf = (venue, eventId) => venue?.games?.find((g) => g.id === eventId) ?? null;
export const dayRange = (days) => (days.length > 1 ? `${days[0].dateLabel}–${days.at(-1).dateLabel}` : days[0]?.dateLabel ?? '');
export const seatText = (row, seat) => `${row + 1}열 ${seat + 1}번`;
// '4.4(토)' → '4월 4일 토요일'
export const longDate = (label) => label.replace(/^(\d+)\.(\d+)\((.)\)$/, '$1월 $2일 $3요일');
// 고르는 목록에 보이는 순서 — 처음 여는 경기는 자료의 첫 경기다
export const byDate = (games) => [...games].sort((a, b) => a.dateLabel.localeCompare(b.dateLabel, 'ko', { numeric: true }));

// 경기 · 행사 머리 두 줄
export function eventText(v, eventId) {
  if (!v) return ['', ''];
  if (v.kind === 'festival') return [v.name, `${dayRange(v.days)} · ${v.venueName}`];
  const g = gameOf(v, eventId);
  return g ? [`${g.home} v ${g.away}`, `${longDate(g.dateLabel)} · ${g.time} · ${v.name}`] : [v.name, ''];
}

// '3루 내야 1층 · 블루석'. 층 이름이 위치 이름과 겹치거나(사직 '내야필드') 외야이거나 등급 이름에 이미 있으면(고척 '4층 지정석') 층을 빼고,
// 등급 이름이 위치를 이미 품으면(대구 '3루 내야지정석') 등급 이름만 쓴다
export function whereText(sec, zoneName = '') {
  if (zoneName.replace(/\s/g, '').includes(sec.area.replace(/\s/g, ''))) return zoneName;
  const t = sec.tierLabel ?? '', noTier = !t || t.endsWith('외야') || t.includes('내야') || zoneName.includes('층') || zoneName.includes(t);
  return [noTier ? sec.area : `${sec.area} ${t}`, zoneName].filter(Boolean).join(' · ');
}

// 이 구역을 목록·라벨에 보일지 — 페스티벌의 푸드·굿즈·입구는 뺀다
export const listed = (sec) => sec.kind === 'seats' || sec.viewable;

// 페스티벌 표의 날짜 — 이어진 날 묶음, 요일이 정해진 표는 그 날 하나
export function dayGroups(venue, ticket) {
  if (ticket.dayIds) return [venue.days.filter((d) => ticket.dayIds.includes(d.id))];
  const out = [];
  for (let i = 0; i + ticket.dayCount <= venue.days.length; i++) out.push(venue.days.slice(i, i + ticket.dayCount));
  return out;
}

// 낮 · 밤 — 14시 경기는 낮, 17시부터 밤. 돔과 페스티벌에는 없다
export const hasLight = (v) => !!v && v.kind !== 'festival' && !v.dome;
export const lightOf = (v, eventId) => (hasLight(v) && parseInt(gameOf(v, eventId)?.time ?? '18') < 17 ? 'day' : 'night');
