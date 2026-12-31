import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'https://shiny-engine-r7vj9qqx9rggc5466-8080.app.github.dev',
        changeOrigin: true,
        secure: false,
      },
    },
  },
});