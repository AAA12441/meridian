import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 画面に出すアプリのバージョンとビルド日時（スマホで古い版が残っていないか確かめる用）
const APP_VERSION = '12.4.10';
const BUILT = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION), __BUILT_AT__: JSON.stringify(BUILT) },
  plugins: [preact(), viteSingleFile()],
  build: { target: 'es2020', assetsInlineLimit: 100_000_000, cssCodeSplit: false },
  test: { environment: 'node', include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
});
