import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { resolve } from 'node:path';

export default defineConfig(({ mode }) => {
  // single 모드: index.html 하나에 자산을 전부 인라인해 dist-single/ 로 낸다
  if (mode === 'single') {
    return {
      base: './',
      plugins: [viteSingleFile()],
      build: { outDir: 'dist-single', assetsInlineLimit: 100000000 },
    };
  }
  return {
    base: './',
    build: {
      rollupOptions: {
        input: {
          index: resolve(import.meta.dirname, 'index.html'),
          'stage-dev': resolve(import.meta.dirname, 'stage-dev.html'),
        },
      },
    },
  };
});
