import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { name, version } from './package.json';

export default defineConfig({
  base: './',
  plugins: [react(), {
    name: 'pdf-distribution',
    generateBundle() {
      const file = (fileName, source) => this.emitFile({ type: 'asset', fileName, source });
      file('viewer.json', JSON.stringify({ name, version, api: 1 }) + '\n');
      for (const doc of ['NOTICE', 'LICENSE']) file(doc + '.txt', readFileSync(doc));
      for (const dependency of ['mupdf', 'pdf-lib', 'react', 'react-dom', 'scheduler', 'lucide-react']) {
        const license = dependency === 'pdf-lib' ? 'LICENSE.md' : 'LICENSE';
        file(dependency + '.txt', readFileSync('node_modules/' + dependency + '/' + license));
      }
    },
  }],
  optimizeDeps: { exclude: ['mupdf'] },
  worker: { format: 'es' },
  build: {
    target: 'esnext',
    cssCodeSplit: false,
    rollupOptions: {
      input: { standalone: 'index.html', viewer: 'src/viewer.jsx' },
      preserveEntrySignatures: 'strict',
      output: {
        entryFileNames: '[name].js',
        assetFileNames: asset => asset.name?.endsWith('.css') ? 'viewer.css' : 'assets/[name]-[hash][extname]',
      },
    },
  },
});
