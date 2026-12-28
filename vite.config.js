import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { resolve } from 'node:path';

// 첫 화면에 쓰는 모듈은 한 묶음으로 — 나눠 받는 조각과 겹치는 만큼 잘게 쪼개지면 압축이 15% 나빠진다
let first = null;
const firstOf = (ctx) => {
  if (first) return first;
  first = new Set();
  const walk = (id) => { if (!first.has(id)) { first.add(id); ctx.getModuleInfo(id)?.importedIds.forEach(walk); } };
  walk(resolve(import.meta.dirname, 'src/main.jsx'));
  return first;
};

// 부품 묶음의 CSS 는 부품 90여 가지를 다 담고 있다 — 코드에 나오지 않는 칸 이름(.x…)의 규칙을 걷어 내고, 나눠 받는 조각만 쓰는 규칙은 later.css 로 뺀다
// 괄호 밖의 쉼표에서만 나눈다 — :is(:lang(ar),:lang(he)) 를 자르면 뒤 규칙까지 통째로 버려진다
const commas = (sel) => { let d = 0; return sel.replace(/[(),]/g, (c) => { d += c === '(' ? 1 : c === ')' ? -1 : 0; return c === ',' && !d ? '\n' : c; }).split('\n'); };
// 화면 글꼴은 첫 장이 뜬 뒤에 받는다. Barlow 는 3D 전광판도 쓰므로 처음에 둔다
const FACE = /@font-face\{font-family:Miri Sans[^{}]*\}/g;
const NAME = /\bx[a-z0-9]{4,}\b/g;
const trimCss = (split) => ({
  name: 'trim-css',
  enforce: 'post',
  generateBundle(_, bundle) {
    const files = Object.values(bundle), names = (ok) => new Set(files.flatMap((f) => (f.type === 'chunk' && ok(f) ? f.code.match(NAME) ?? [] : [])));
    const all = names(() => true), early = split ? names((f) => f.name === 'app') : all;
    const cut = (css, take) => {
      let before;
      css = css.replace(/(?<=[{};])([^{}@;]+)\{([^{}]*)\}/g, (_, sel, body) => {
        const keep = commas(sel).filter((x) => take((x.match(/\.x[a-z0-9]{4,}/g) ?? []).map((c) => c.slice(1))));
        return keep.length ? `${keep.join()}{${body}}` : '';
      });
      do { before = css; css = css.replace(/@(media|supports|container|layer|scope|starting-style)[^{};]*\{\}/g, ''); } while (css !== before);
      return css;
    };
    for (const f of files) {
      if (!f.fileName.endsWith('.css')) continue;
      const css = String(f.source), has = (set) => (c) => c.every((x) => set.has(x));
      const dev = f.fileName.includes('stage-dev'), fonts = split && !dev ? css.match(FACE) ?? [] : [];
      f.source = cut(fonts.length ? css.replace(FACE, '') : css, has(early));
      const late = split && !dev && cut(css, (c) => c.length > 0 && has(all)(c) && !has(early)(c)).replace(/@property[^{}]*\{[^{}]*\}|@keyframes[^{}]*\{([^{}]*\{[^{}]*\})*\}|@font-face\{[^{}]*\}/g, '');
      if (late) this.emitFile({ type: 'asset', fileName: 'assets/later.css', source: fonts.join('') + late });
    }
  },
});

// 3D 코드는 화면 코드와 나란히 받는다(실행은 앱이 부를 때). later.css 는 src/ui/View.jsx 의 more() 가 건다 — 본 CSS 보다 앞에 두면 @layer 순서가 뒤집혀 초기화 규칙이 부품 색을 이긴다
const links = {
  name: 'links',
  transformIndexHtml: {
    order: 'post',
    handler(_, { path, bundle }) {
      if (path !== '/index.html' || !bundle) return [];
      const need = new Set(), walk = (f) => { if (!need.has(f)) { need.add(f); bundle[f].imports.forEach(walk); } };
      walk(Object.values(bundle).find((c) => c.facadeModuleId?.endsWith('/three/stage.js')).fileName);
      return [...need].filter((f) => bundle[f].name !== 'app').map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `./${f}` } })).concat({ tag: 'link', attrs: { id: 'later-css', rel: 'stylesheet', 'data-href': './assets/later.css' }, injectTo: 'body' });
    },
  },
};

export default defineConfig(({ mode }) => {
  // single 모드: index.html 하나에 자산을 전부 인라인해 dist-single/ 로 낸다
  if (mode === 'single') {
    return {
      base: './',
      plugins: [trimCss(false), viteSingleFile()],
      build: { outDir: 'dist-single', license: { fileName: 'license.md' }, assetsInlineLimit: 100000000 },
    };
  }
  return {
    base: './',
    plugins: [trimCss(true), links],
    build: {
      license: { fileName: 'license.md' },
      rollupOptions: {
        input: {
          index: resolve(import.meta.dirname, 'index.html'),
          'stage-dev': resolve(import.meta.dirname, 'stage-dev.html'),
        },
        output: { codeSplitting: { groups: [{ name: (id, ctx) => (firstOf(ctx).has(id) ? 'app' : null) }] } },
      },
    },
  };
});
