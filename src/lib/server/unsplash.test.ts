import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { getDailyBackground, resetUnsplashCache } from './unsplash';

const photo = {
	color: '#112233',
	urls: { raw: 'https://images.unsplash.com/photo-test?ixid=abc' },
	user: { name: 'Test Photographer', links: { html: 'https://unsplash.com/@test' } },
};

function photoResponse(): Response {
	return new Response(JSON.stringify(photo), {
		status: 200,
		headers: { 'Content-Type': 'application/json' },
	});
}

beforeEach(() => resetUnsplashCache());

describe('daily Unsplash background', () => {
	it('returns null without an access key', async () => {
		let calls = 0;
		const fetchImpl = (async () => {
			calls += 1;
			return photoResponse();
		}) as typeof fetch;

		const image = await getDailyBackground(fetchImpl, {
			accessKey: '',
			now: new Date('2026-01-01T00:00:00Z'),
		});

		expect(image).toBeNull();
		expect(calls).toBe(0);
	});

	it('maps the photo and attribution', async () => {
		const fetchImpl = (async () => photoResponse()) as typeof fetch;
		const image = await getDailyBackground(fetchImpl, {
			accessKey: 'test-key',
			query: 'abstract',
			now: new Date('2026-01-01T00:00:00Z'),
		});

		expect(image).not.toBeNull();
		expect(image?.url).toContain('w=2400');
		expect(image?.url).toContain('auto=format');
		expect(image?.color).toBe('#112233');
		expect(image?.photographer).toBe('Test Photographer');
		expect(image?.photographerUrl).toContain('utm_source=router_dashboard');
		expect(image?.unsplashUrl).toContain('utm_medium=referral');
	});

	it('caches one photo per day and query', async () => {
		let calls = 0;
		const fetchImpl = (async () => {
			calls += 1;
			return photoResponse();
		}) as typeof fetch;
		const now = new Date('2026-01-02T00:00:00Z');

		const first = await getDailyBackground(fetchImpl, {
			accessKey: 'test-key',
			query: 'abstract',
			now,
		});
		const second = await getDailyBackground(fetchImpl, {
			accessKey: 'test-key',
			query: 'abstract',
			now,
		});

		expect(first).toEqual(second);
		expect(calls).toBe(1);
	});

	it('returns the last image when the API fails', async () => {
		const ok = (async () => photoResponse()) as typeof fetch;
		const fail = (async () => new Response('', { status: 500 })) as typeof fetch;

		const first = await getDailyBackground(ok, {
			accessKey: 'test-key',
			now: new Date('2026-01-03T00:00:00Z'),
		});
		const second = await getDailyBackground(fail, {
			accessKey: 'test-key',
			now: new Date('2026-01-04T00:00:00Z'),
		});

		expect(first).not.toBeNull();
		expect(second).toEqual(first);
	});
});
