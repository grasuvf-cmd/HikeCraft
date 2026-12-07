import { defineConfig } from 'vite';
// base './' keeps asset paths relative so the build works inside a desktop wrapper later.
export default defineConfig({ base: './', build: { target: 'es2022' } });
