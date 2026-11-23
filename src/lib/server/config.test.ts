import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { readRawEnvValue } from './config';

let dir: string | undefined;

afterEach(() => {
	if (dir) rmSync(dir, { recursive: true, force: true });
	dir = undefined;
});

function makeDir(): string {
	dir = mkdtempSync(join(tmpdir(), 'router-dashboard-'));
	return dir;
}

describe('raw env parsing', () => {
	it('keeps inner quotes and hashes inside a quoted value', () => {
		const root = makeDir();
		writeFileSync(join(root, '.env'), 'ROUTER_PASSWORD="a"b#c"d"\n');

		expect(readRawEnvValue('ROUTER_PASSWORD', root)).toBe('a"b#c"d');
	});

	it('prefers .env.local over .env', () => {
		const root = makeDir();
		writeFileSync(join(root, '.env'), 'ROUTER_MOCK=0\n');
		writeFileSync(join(root, '.env.local'), 'ROUTER_MOCK=1\n');

		expect(readRawEnvValue('ROUTER_MOCK', root)).toBe('1');
	});

	it('supports export prefixes and single quotes', () => {
		const root = makeDir();
		writeFileSync(join(root, '.env'), "export ROUTER_USER='admin'\n");

		expect(readRawEnvValue('ROUTER_USER', root)).toBe('admin');
	});

	it('returns undefined for missing keys and files', () => {
		const root = makeDir();
		writeFileSync(join(root, '.env'), 'ROUTER_USER=admin\n');

		expect(readRawEnvValue('ROUTER_PASSWORD', root)).toBeUndefined();
		expect(readRawEnvValue('ROUTER_USER', join(root, 'missing'))).toBeUndefined();
	});

	it('preserves an unquoted trailing hash', () => {
		const root = makeDir();
		writeFileSync(join(root, '.env'), 'ROUTER_PASSWORD=abc#def\n');

		expect(readRawEnvValue('ROUTER_PASSWORD', root)).toBe('abc#def');
	});
});
