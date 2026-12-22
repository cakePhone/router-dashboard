import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { getCachedBackgroundAsset, getDailyBackground, resetUnsplashCache } from './unsplash';

const photo = {
	color: '#112233',
	urls: { raw: 'https://images.unsplash.com/photo-test?ixid=abc' },
	user: { name: 'Test Photographer', links: { html: 'https://unsplash.com/@test' } },
};

const IMAGE_BYTES: Uint8Array<ArrayBuffer> = new Uint8Array([
	0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46,
]);

const tempDirs: string[] = [];

function tempCacheDir(): string {
	const dir = mkdtempSync(join(tmpdir(), 'router-dashboard-background-'));
	tempDirs.push(dir);
	return dir;
}

function photoResponse(): Response {
	return new Response(JSON.stringify(photo), {
		status: 200,
		headers: { 'Content-Type': 'application/json' },
	});
}

function imageResponse(
	bytes: Uint8Array<ArrayBuffer> = IMAGE_BYTES,
	contentType = 'image/jpeg',
): Response {
	return new Response(bytes, {
		status: 200,
		headers: { 'Content-Type': contentType },
	});
}

function isApiUrl(url: string): boolean {
	return url.startsWith('https://api.unsplash.com/');
}

function isImageUrl(url: string): boolean {
	return url.startsWith('https://images.unsplash.com/');
}

function mockFetch(
	handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
): typeof fetch {
	return (async (input: RequestInfo | URL, init?: RequestInit) => {
		const url =
			typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
		return handler(url, init);
	}) as typeof fetch;
}

function bytesArray(bytes: Uint8Array | undefined): number[] {
	return Array.from(bytes ?? []);
}

beforeEach(() => {
	resetUnsplashCache();
});

afterEach(() => {
	resetUnsplashCache();
	while (tempDirs.length) {
		const dir = tempDirs.pop();
		if (dir) rmSync(dir, { recursive: true, force: true });
	}
});

describe('daily Unsplash background', () => {
	it('returns null without an access key', async () => {
		let calls = 0;
		const fetchImpl = mockFetch(() => {
			calls += 1;
			return photoResponse();
		});

		const image = await getDailyBackground(fetchImpl, {
			accessKey: '',
			now: new Date('2026-01-01T00:00:00Z'),
			cacheDir: tempCacheDir(),
		});

		expect(image).toBeNull();
		expect(calls).toBe(0);
	});

	it('downloads the photo, serves it through the proxy, and maps attribution', async () => {
		const dir = tempCacheDir();
		const calls: string[] = [];
		const fetchImpl = mockFetch((url) => {
			calls.push(url);
			if (isApiUrl(url)) {
				expect(url).toContain('query=abstract');
				return photoResponse();
			}
			if (isImageUrl(url)) return imageResponse();
			throw new Error(`unexpected fetch ${url}`);
		});

		const image = await getDailyBackground(fetchImpl, {
			accessKey: 'test-key',
			query: 'abstract',
			now: new Date('2026-01-01T00:00:00Z'),
			cacheDir: dir,
		});

		expect(image).not.toBeNull();
		expect(image?.url).toBe('/api/background?v=2026-01-01');
		expect(image?.url).toMatch(/^\/api\/background/);
		expect(image?.color).toBe('#112233');
		expect(image?.photographer).toBe('Test Photographer');
		expect(image?.photographerUrl).toContain('utm_source=router_dashboard');
		expect(image?.unsplashUrl).toContain('utm_medium=referral');
		expect(calls).toHaveLength(2);
		expect(calls[1]).toContain('w=2400');
		expect(calls[1]).toContain('auto=format');

		const asset = getCachedBackgroundAsset({ cacheDir: dir });
		expect(asset).not.toBeNull();
		expect(asset?.contentType).toBe('image/jpeg');
		expect(asset?.day).toBe('2026-01-01');
		expect(bytesArray(asset?.bytes)).toEqual(bytesArray(IMAGE_BYTES));

		const files = readdirSync(dir);
		const metaFile = files.find((file) => file.startsWith('meta-') && file.endsWith('.json'));
		expect(metaFile).toBeDefined();
		const metadata = JSON.parse(readFileSync(join(dir, metaFile as string), 'utf8'));
		expect(metadata).toMatchObject({
			day: '2026-01-01',
			query: 'abstract',
			color: '#112233',
			photographer: 'Test Photographer',
			contentType: 'image/jpeg',
		});
		expect(metadata.imageFile).toMatch(/^image-2026-01-01-[a-f0-9]+\.jpg$/);
	});

	it('caches one photo per day and query in memory', async () => {
		const dir = tempCacheDir();
		let apiCalls = 0;
		let imageCalls = 0;
		const fetchImpl = mockFetch((url) => {
			if (isApiUrl(url)) {
				apiCalls += 1;
				return photoResponse();
			}
			if (isImageUrl(url)) {
				imageCalls += 1;
				return imageResponse();
			}
			throw new Error(`unexpected fetch ${url}`);
		});
		const now = new Date('2026-01-02T00:00:00Z');

		const first = await getDailyBackground(fetchImpl, {
			accessKey: 'test-key',
			query: 'abstract',
			now,
			cacheDir: dir,
		});
		const second = await getDailyBackground(fetchImpl, {
			accessKey: 'test-key',
			query: 'abstract',
			now,
			cacheDir: dir,
		});

		expect(first).toEqual(second);
		expect(apiCalls).toBe(1);
		expect(imageCalls).toBe(1);
	});

	it('reuses disk-cached bytes after reset without fetching again', async () => {
		const dir = tempCacheDir();
		const now = new Date('2026-01-05T00:00:00Z');
		let initialCalls = 0;
		const first = await getDailyBackground(
			mockFetch((url) => {
				initialCalls += 1;
				if (isApiUrl(url)) return photoResponse();
				if (isImageUrl(url)) return imageResponse();
				throw new Error(`unexpected fetch ${url}`);
			}),
			{ accessKey: 'test-key', query: 'abstract', now, cacheDir: dir },
		);
		expect(first).not.toBeNull();
		expect(initialCalls).toBe(2);

		resetUnsplashCache();

		let secondCalls = 0;
		const failingFetch = mockFetch((url) => {
			secondCalls += 1;
			throw new Error(`should not fetch ${url}`);
		});
		const second = await getDailyBackground(failingFetch, {
			accessKey: 'test-key',
			query: 'abstract',
			now,
			cacheDir: dir,
		});

		expect(second).toEqual(first);
		expect(secondCalls).toBe(0);
	});

	it('falls back to the most recent cached wallpaper when a later day fails', async () => {
		const dir = tempCacheDir();
		const first = await getDailyBackground(
			mockFetch((url) => {
				if (isApiUrl(url)) return photoResponse();
				if (isImageUrl(url)) return imageResponse();
				throw new Error(`unexpected fetch ${url}`);
			}),
			{
				accessKey: 'test-key',
				query: 'abstract',
				now: new Date('2026-01-03T00:00:00Z'),
				cacheDir: dir,
			},
		);
		expect(first).not.toBeNull();
		resetUnsplashCache();

		const apiFailFetch = mockFetch((url) => {
			if (isApiUrl(url)) return new Response('', { status: 500 });
			throw new Error(`unexpected image fetch ${url}`);
		});
		const apiFailed = await getDailyBackground(apiFailFetch, {
			accessKey: 'test-key',
			query: 'abstract',
			now: new Date('2026-01-04T00:00:00Z'),
			cacheDir: dir,
		});
		expect(apiFailed).toEqual(first);
		expect(bytesArray(getCachedBackgroundAsset({ cacheDir: dir })?.bytes)).toEqual(
			bytesArray(IMAGE_BYTES),
		);

		resetUnsplashCache();

		const imageFailFetch = mockFetch((url) => {
			if (isApiUrl(url)) return photoResponse();
			if (isImageUrl(url)) return new Response('', { status: 502 });
			throw new Error(`unexpected fetch ${url}`);
		});
		const imageFailed = await getDailyBackground(imageFailFetch, {
			accessKey: 'test-key',
			query: 'abstract',
			now: new Date('2026-01-05T00:00:00Z'),
			cacheDir: dir,
		});
		expect(imageFailed).toEqual(first);
		expect(getCachedBackgroundAsset({ cacheDir: dir })?.image).toEqual(first);
	});

	it('rejects non-image download responses', async () => {
		const dir = tempCacheDir();
		const fetchImpl = mockFetch((url) => {
			if (isApiUrl(url)) return photoResponse();
			if (isImageUrl(url)) {
				return new Response('<html>nope</html>', {
					status: 200,
					headers: { 'Content-Type': 'text/html' },
				});
			}
			throw new Error(`unexpected fetch ${url}`);
		});

		const image = await getDailyBackground(fetchImpl, {
			accessKey: 'test-key',
			now: new Date('2026-01-06T00:00:00Z'),
			cacheDir: dir,
		});

		expect(image).toBeNull();
		expect(getCachedBackgroundAsset({ cacheDir: dir })).toBeNull();
		expect(readdirSync(dir)).toEqual([]);
	});
});
