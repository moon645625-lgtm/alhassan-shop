import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const buildId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'alhassan-build-version',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({ buildId }),
        });
      },
    },
  ],
  define: {
    'import.meta.env.VITE_APP_BUILD_ID': JSON.stringify(buildId),
  },
});
