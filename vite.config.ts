import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite-plus';

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), '');
	const trustedOrigins = [
		'http://127.0.0.1:3000',
		'http://localhost:3000',
		...[env.TRUSTED_ORIGINS, process.env.TRUSTED_ORIGINS]
			.filter((value): value is string => Boolean(value))
			.flatMap((value) => value.split(','))
			.map((value) => value.trim())
			.filter(Boolean),
	];

	return {
		plugins: [
			tailwindcss(),
			sveltekit({
				compilerOptions: {
					// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
				},
				adapter: adapter({ out: 'build' }),
				csrf: {
					trustedOrigins: [...new Set(trustedOrigins)],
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
	};
});
