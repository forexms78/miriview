import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import '@fontsource/barlow-condensed/latin-600.css';
import './styles/app.css';
import './styles/loading.css';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { InternationalizationProvider } from '@astryxdesign/core/i18n';
import { state, subscribe } from './store.js';
import { start } from './router.js';
import { onRoute } from './actions.js';
import { stage, makeStage, sync } from './link.js';
import { Safe, View } from './ui/View.jsx';

// 부품이 스스로 읽는 말 — 쓰는 부품 것만
const ko = {
  '@astryx.button.loading': '불러오는 중', '@astryx.spinner.loading': '불러오는 중',
  '@astryx.dialog.close': '닫기', '@astryx.popover.close': '닫기', '@astryx.dropdownMenu.label': '메뉴', '@astryx.scrollRegion.label': '스크롤 영역',
};
// 테마는 실행 코드 대신 theme.css 로 입힌다 — html 의 data-astryx-theme 과 app.css 의 색 덮어쓰기
start(onRoute);
flushSync(() => createRoot(document.getElementById('root')).render(
  <InternationalizationProvider locale="ko-KR" messages={{ 'ko-KR': ko }}><Safe home><View /></Safe></InternationalizationProvider>,
));
subscribe(sync);
makeStage(new URLSearchParams(location.search).get('2d') !== '1');
// 뒤로 가기로 보관된 화면에 돌아오면 떠날 때 놓은 3D 무대만 다시 짓는다 — 담은 것과 열린 판은 그대로 둔다
addEventListener('pageshow', (e) => e.persisted && !state.flat && makeStage(true));
