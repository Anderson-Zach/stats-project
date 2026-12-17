import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  base: '/stats-project/sick-simulation/',
  plugins: [vue()],
})