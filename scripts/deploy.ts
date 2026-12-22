#!/usr/bin/env bun
/**
 * Deploy the dashboard with Docker Compose.
 *
 * Builds a fresh production image and restarts the container, then waits for
 * the container healthcheck to pass. Extra arguments are forwarded to
 * `docker compose up`.
 *
 * Usage:
 *   bun run deploy
 *   ROUTER_MOCK=1 bun run deploy
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extraArgs = process.argv.slice(2);
const args = ['compose', 'up', '-d', '--build', '--wait', '--wait-timeout', '180', ...extraArgs];

console.log(`$ docker ${args.join(' ')}`);
const result = Bun.spawnSync({
	cmd: ['docker', ...args],
	cwd: root,
	stdin: 'inherit',
	stdout: 'inherit',
	stderr: 'inherit',
});

if (result.exitCode !== 0) {
	console.error(`Docker Compose deploy failed (exit ${result.exitCode ?? 1}).`);
	process.exit(result.exitCode ?? 1);
}

console.log('Dashboard deployed: http://127.0.0.1:3000');
