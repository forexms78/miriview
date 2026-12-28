// 기다리는 화면(노선도) — index.html 의 #boot 를 그대로 이어 쓴다. 단계는 실제 일에 묶인다: 1 = 3D 코드와 모형 받기, 2 = 구장 짓기(r 은 무대의 progress), 3 = 셰이더와 첫 장

// 가장 가까운 역. 걸어갈 만한 지하철역이 없으면 bus, 공항 셔틀이면 shuttle
const TRIP = {
  jamsil: '종합운동장역', gocheok: '구일역', munhak: '문학경기장역', daegu: '수성알파시티역', sajik: '사직역',
  seouljazz: '올림픽공원역', wdjf: '대공원역', s2o: '대공원역', pentaport: '송도달빛축제공원역', jarasum: '가평역', edck: 'shuttle',
};

export function words(v) {
  const t = TRIP[v.id] ?? 'bus', fest = v.kind === 'festival', ride = { bus: '버스', shuttle: '셔틀버스' }[t], seat = fest ? '자리' : '좌석';
  return {
    now: [`${fest ? '공연장' : '야구장'}으로 환승하는 중`, ride ? `${ride}에서 내려 걸어가는 중` : `${t}에서 나와 걸어가는 중`, `${seat} 확인하는 중`],
    stops: ['환승', ride ? `${ride} 정류장` : t, seat],
  };
}

// 움직이는 함수 at(단계, r) 을 돌려준다
export function loader(v) {
  const w = words(v), box = document.getElementById('boot'), now = box.querySelector('.ld-now'), dots = box.querySelectorAll('.ld-track b');
  box.querySelectorAll('.ld-stops span').forEach((el, i) => { el.textContent = w.stops[i]; });
  let step = 0;
  return (n, r = 0) => {
    box.style.setProperty('--r', n === 2 ? r : n > 2 ? 1 : 0);
    if (n === step) return;
    step = n;
    box.dataset.step = n;
    document.getElementById('say').textContent = now.textContent = w.now[n - 1]; // 단계가 바뀔 때만 한 번 읽힌다
    dots.forEach((el, i) => { el.dataset.at = i < n - 1 ? 'done' : i === n - 1 ? 'now' : 'next'; });
  };
}
