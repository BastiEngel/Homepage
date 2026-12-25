import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { contentPlugin } from './scripts/build-content.mjs';

export default defineConfig({
	plugins: [contentPlugin(), tailwindcss(), sveltekit()]
});
