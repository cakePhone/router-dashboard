import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite-plus';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
			},
			adapter: adapter({ out: 'build' }),
			csrf: {
				trustedOrigins: [
					'http://127.0.0.1:3000',
					'http://localhost:3000',
					'http://100.64.0.1:3000',
					'https://dashboard.example.ts.net:8444',
				],
			},
		}),
	],
	server: {
		host: '127.0.0.1',
		port: 5173,
	},
	preview: {
		host: '127.0.0.1',
		port: 4173,
	},
	lint: {
		ignorePatterns: ['build/**', '.svelte-kit/**', 'static/vendor/**', 'scripts/**'],
		options: {
			typeAware: true,
			typeCheck: false,
		},
	},
	fmt: {
		ignorePatterns: ['build/**', '.svelte-kit/**', 'static/vendor/**', 'src/lib/assets/**'],
		useTabs: true,
		singleQuote: true,
		printWidth: 100,
	},
	test: {
		include: ['src/**/*.test.ts'],
		environment: 'node',
	},
});
