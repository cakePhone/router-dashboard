import type { BackgroundImage } from '../types';
import { readRawEnvValue } from './config';

const API_URL = 'https://api.unsplash.com/photos/random';
const UTM = 'utm_source=router_dashboard&utm_medium=referral';
const FALLBACK_COLOR = '#0b0f16';

interface UnsplashPhoto {
	color?: string;
	urls?: { raw?: string };
	user?: { name?: string; links?: { html?: string } };
}

export interface BackgroundOptions {
	accessKey?: string;
	query?: string;
	now?: Date;
}

let cache: { day: string; query: string; image: BackgroundImage } | null = null;
let lastImage: BackgroundImage | null = null;

function appendUtm(url: string): string {
	if (!url) return `https://unsplash.com/?${UTM}`;
	return `${url}${url.includes('?') ? '&' : '?'}${UTM}`;
}

function imageUrl(raw: string): string {
	const separator = raw.includes('?') ? '&' : '?';
	return `${raw}${separator}w=2400&q=80&auto=format&fit=crop`;
}

function dayKey(now: Date): string {
	return now.toISOString().slice(0, 10);
}

export function resetUnsplashCache(): void {
	cache = null;
	lastImage = null;
}

export async function getDailyBackground(
	fetchImpl: typeof fetch = fetch,
	options: BackgroundOptions = {},
): Promise<BackgroundImage | null> {
	const accessKey =
		options.accessKey ?? readRawEnvValue('UNSPLASH_ACCESS_KEY') ?? process.env.UNSPLASH_ACCESS_KEY;
	if (!accessKey) return null;

	const query =
		options.query ?? readRawEnvValue('UNSPLASH_QUERY') ?? process.env.UNSPLASH_QUERY ?? 'abstract';
	const now = options.now ?? new Date();
	const day = dayKey(now);

	if (cache && cache.day === day && cache.query === query) return cache.image;

	const url = new URL(API_URL);
	url.searchParams.set('orientation', 'landscape');
	url.searchParams.set('content_filter', 'high');
	url.searchParams.set('featured', 'true');
	if (query) url.searchParams.set('query', query);

	try {
		const response = await fetchImpl(url, {
			headers: {
				Authorization: `Client-ID ${accessKey}`,
				'Accept-Version': 'v1',
			},
			signal: AbortSignal.timeout(4_000),
		});

		if (!response.ok) {
			console.warn(`[unsplash] photo request failed with HTTP ${response.status}`);
			return lastImage;
		}

		const photo = (await response.json()) as UnsplashPhoto;
		const raw = photo.urls?.raw;
		if (!raw) {
			console.warn('[unsplash] photo response did not include an image URL');
			return lastImage;
		}

		const image: BackgroundImage = {
			url: imageUrl(raw),
			color: photo.color || FALLBACK_COLOR,
			photographer: photo.user?.name || 'Unsplash contributor',
			photographerUrl: appendUtm(photo.user?.links?.html ?? ''),
			unsplashUrl: appendUtm('https://unsplash.com/'),
		};

		cache = { day, query, image };
		lastImage = image;
		return image;
	} catch (error) {
		console.warn('[unsplash] photo request failed', error instanceof Error ? error.message : error);
		return lastImage;
	}
}
