import { createHash, randomBytes } from 'node:crypto';
import {
	mkdirSync,
	readFileSync,
	readdirSync,
	renameSync,
	statSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { BackgroundImage } from '../types';
import { getRouterConfig, readRawEnvValue } from './config';

const API_URL = 'https://api.unsplash.com/photos/random';
const UTM = 'utm_source=router_dashboard&utm_medium=referral';
const FALLBACK_COLOR = '#0b0f16';
const CURRENT_FILE = 'current.json';
const METADATA_PREFIX = 'meta-';
const METADATA_SUFFIX = '.json';
const SAFE_FILENAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const METADATA_TIMEOUT_MS = 4_000;
const IMAGE_TIMEOUT_MS = 10_000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const IMAGE_EXTENSIONS: Record<string, string> = {
	'image/jpeg': 'jpg',
	'image/jpg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
	'image/avif': 'avif',
	'image/gif': 'gif',
	'image/svg+xml': 'svg',
};

interface UnsplashPhoto {
	color?: string;
	urls?: { raw?: string };
	user?: { name?: string; links?: { html?: string } };
}

interface PersistedBackground {
	day: string;
	query: string;
	color: string;
	photographer: string;
	photographerUrl: string;
	unsplashUrl: string;
	imageFile: string;
	contentType: string;
}

interface CachedEntry {
	metadata: PersistedBackground;
	image: BackgroundImage;
	bytes: Uint8Array<ArrayBuffer>;
	etag: string;
}

export interface BackgroundOptions {
	accessKey?: string;
	query?: string;
	now?: Date;
	/** Overrides the background cache directory (defaults to `<dataDir>/background`). */
	cacheDir?: string;
}

export interface CachedBackgroundAsset {
	image: BackgroundImage;
	bytes: Uint8Array<ArrayBuffer>;
	contentType: string;
	filename: string;
	day: string;
	etag: string;
}

let cache: { day: string; query: string; cacheDir: string; image: BackgroundImage } | null = null;
let inflight: { key: string; promise: Promise<BackgroundImage | null> } | null = null;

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

function resolveCacheDir(cacheDir?: string): string {
	return cacheDir ?? join(getRouterConfig().dataDir, 'background');
}

function queryHash(query: string): string {
	return createHash('sha256').update(query).digest('hex').slice(0, 12);
}

function metadataFilename(day: string, query: string): string {
	return `${METADATA_PREFIX}${day}-${queryHash(query)}${METADATA_SUFFIX}`;
}

function metadataPath(dir: string, day: string, query: string): string {
	return join(dir, metadataFilename(day, query));
}

function extensionFor(contentType: string): string {
	return IMAGE_EXTENSIONS[contentType] ?? 'img';
}

function imageFilename(day: string, query: string, contentType: string): string {
	return `image-${day}-${queryHash(query)}.${extensionFor(contentType)}`;
}

function isSafeFilename(name: string): boolean {
	return (
		name.length > 0 &&
		name.length <= 200 &&
		SAFE_FILENAME.test(name) &&
		!name.includes('..') &&
		basename(name) === name
	);
}

function normalizeContentType(value: string | null): string {
	return value?.split(';')[0]?.trim().toLowerCase() ?? '';
}

function sanitizeMetadata(value: unknown): PersistedBackground | null {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
	const obj = value as Record<string, unknown>;
	const { day, query, color, photographer, photographerUrl, unsplashUrl, imageFile, contentType } =
		obj;

	if (typeof day !== 'string' || !DAY_PATTERN.test(day)) return null;
	if (typeof query !== 'string') return null;
	if (typeof color !== 'string' || typeof photographer !== 'string') return null;
	if (typeof photographerUrl !== 'string' || typeof unsplashUrl !== 'string') return null;
	if (typeof imageFile !== 'string' || !isSafeFilename(imageFile)) return null;
	if (typeof contentType !== 'string') return null;
	const normalizedType = normalizeContentType(contentType);
	if (!normalizedType.startsWith('image/')) return null;

	return {
		day,
		query,
		color,
		photographer,
		photographerUrl,
		unsplashUrl,
		imageFile,
		contentType: normalizedType,
	};
}

function readMetadataFile(filePath: string): PersistedBackground | null {
	try {
		return sanitizeMetadata(JSON.parse(readFileSync(filePath, 'utf8')));
	} catch {
		return null;
	}
}

function readImageBytes(
	dir: string,
	metadata: PersistedBackground,
): Uint8Array<ArrayBuffer> | null {
	if (!isSafeFilename(metadata.imageFile)) return null;
	const filePath = join(dir, metadata.imageFile);
	try {
		const stat = statSync(filePath);
		if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_IMAGE_BYTES) return null;
		const bytes = readFileSync(filePath);
		if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) return null;
		const copy = new Uint8Array(new ArrayBuffer(bytes.byteLength));
		copy.set(bytes);
		return copy;
	} catch {
		return null;
	}
}

function writeFileAtomic(targetPath: string, data: string | Uint8Array): void {
	const dir = dirname(targetPath);
	mkdirSync(dir, { recursive: true });
	const tempPath = join(
		dir,
		`.${basename(targetPath)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`,
	);
	try {
		writeFileSync(tempPath, data);
		renameSync(tempPath, targetPath);
	} catch (error) {
		try {
			unlinkSync(tempPath);
		} catch {
			// ignore cleanup failure
		}
		throw error;
	}
}

function toBackgroundImage(metadata: PersistedBackground): BackgroundImage {
	return {
		url: `/api/background?v=${encodeURIComponent(metadata.day)}`,
		color: metadata.color,
		photographer: metadata.photographer,
		photographerUrl: metadata.photographerUrl,
		unsplashUrl: metadata.unsplashUrl,
	};
}

function makeEtag(metadata: PersistedBackground, bytes: Uint8Array): string {
	return `"${metadata.day}-${metadata.imageFile}-${bytes.byteLength}"`;
}

function readCachedEntry(dir: string, metadata: PersistedBackground): CachedEntry | null {
	const bytes = readImageBytes(dir, metadata);
	if (!bytes) return null;
	return {
		metadata,
		image: toBackgroundImage(metadata),
		bytes,
		etag: makeEtag(metadata, bytes),
	};
}

function toAsset(entry: CachedEntry): CachedBackgroundAsset {
	return {
		image: entry.image,
		bytes: entry.bytes,
		contentType: entry.metadata.contentType,
		filename: entry.metadata.imageFile,
		day: entry.metadata.day,
		etag: entry.etag,
	};
}

function writeCurrentMetadata(dir: string, metadata: PersistedBackground): void {
	const existing = readMetadataFile(join(dir, CURRENT_FILE));
	if (
		existing &&
		existing.day === metadata.day &&
		existing.query === metadata.query &&
		existing.imageFile === metadata.imageFile &&
		existing.contentType === metadata.contentType
	) {
		return;
	}
	writeFileAtomic(join(dir, CURRENT_FILE), JSON.stringify(metadata));
}

function findLatestCached(dir: string): CachedEntry | null {
	let files: string[];
	try {
		files = readdirSync(dir);
	} catch {
		return null;
	}

	const candidates: Array<{ metadata: PersistedBackground; mtimeMs: number }> = [];
	for (const file of files) {
		if (!file.startsWith(METADATA_PREFIX) || !file.endsWith(METADATA_SUFFIX)) continue;
		const fullPath = join(dir, file);
		const metadata = readMetadataFile(fullPath);
		if (!metadata) continue;
		try {
			const stat = statSync(fullPath);
			if (!stat.isFile()) continue;
			candidates.push({ metadata, mtimeMs: stat.mtimeMs });
		} catch {
			// stale metadata, ignore
		}
	}

	candidates.sort((a, b) => b.metadata.day.localeCompare(a.metadata.day) || b.mtimeMs - a.mtimeMs);

	for (const candidate of candidates) {
		const entry = readCachedEntry(dir, candidate.metadata);
		if (entry) return entry;
	}
	return null;
}

function fallbackToLatestCached(dir: string): BackgroundImage | null {
	const entry = findLatestCached(dir);
	if (!entry) return null;
	try {
		writeCurrentMetadata(dir, entry.metadata);
	} catch {
		// keep serving the cached bytes even if the pointer cannot be refreshed
	}
	return entry.image;
}

async function readBoundedBytes(
	response: Response,
	maxBytes: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
	const declared = response.headers.get('content-length');
	if (declared) {
		const length = Number(declared);
		if (Number.isFinite(length) && length > maxBytes) return null;
	}

	if (!response.body) {
		const raw = await response.arrayBuffer();
		if (raw.byteLength === 0 || raw.byteLength > maxBytes) return null;
		const copy = new Uint8Array(new ArrayBuffer(raw.byteLength));
		copy.set(new Uint8Array(raw));
		return copy;
	}

	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (!value) continue;
			total += value.byteLength;
			if (total > maxBytes) {
				try {
					await reader.cancel();
				} catch {
					// ignore cancel errors
				}
				return null;
			}
			chunks.push(value);
		}
	} finally {
		try {
			reader.releaseLock();
		} catch {
			// ignore released lock
		}
	}

	if (total === 0) return null;
	const bytes = new Uint8Array(new ArrayBuffer(total));
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
}

export function resetUnsplashCache(): void {
	cache = null;
	inflight = null;
}

/**
 * Returns the currently active cached background bytes, if any. Never touches
 * the network. Used by the `/api/background` route.
 */
export function getCachedBackgroundAsset(
	options: Pick<BackgroundOptions, 'cacheDir'> = {},
): CachedBackgroundAsset | null {
	const dir = resolveCacheDir(options.cacheDir);
	const current = readMetadataFile(join(dir, CURRENT_FILE));
	if (current) {
		const entry = readCachedEntry(dir, current);
		if (entry) return toAsset(entry);
	}
	const latest = findLatestCached(dir);
	return latest ? toAsset(latest) : null;
}

interface BackgroundContext {
	accessKey: string;
	query: string;
	day: string;
	dir: string;
}

function backgroundContext(options: BackgroundOptions): BackgroundContext | null {
	const accessKey =
		options.accessKey ?? readRawEnvValue('UNSPLASH_ACCESS_KEY') ?? process.env.UNSPLASH_ACCESS_KEY;
	if (!accessKey) return null;
	const query =
		options.query ?? readRawEnvValue('UNSPLASH_QUERY') ?? process.env.UNSPLASH_QUERY ?? 'abstract';
	const now = options.now ?? new Date();
	return {
		accessKey,
		query,
		day: dayKey(now),
		dir: resolveCacheDir(options.cacheDir),
	};
}

function getTodayCached(ctx: BackgroundContext): BackgroundImage | null {
	if (cache && cache.day === ctx.day && cache.query === ctx.query && cache.cacheDir === ctx.dir) {
		return cache.image;
	}

	const existing = readMetadataFile(metadataPath(ctx.dir, ctx.day, ctx.query));
	if (!existing || existing.day !== ctx.day || existing.query !== ctx.query) return null;
	const entry = readCachedEntry(ctx.dir, existing);
	if (!entry) return null;

	cache = { day: ctx.day, query: ctx.query, cacheDir: ctx.dir, image: entry.image };
	try {
		writeCurrentMetadata(ctx.dir, existing);
	} catch (error) {
		console.warn(
			'[unsplash] failed to update current background pointer',
			error instanceof Error ? error.message : error,
		);
	}
	return entry.image;
}

/**
 * Returns the current or fallback cached background synchronously. Never
 * touches the network, so page layouts can render without waiting for Unsplash.
 */
export function getCachedDailyBackground(options: BackgroundOptions = {}): BackgroundImage | null {
	const ctx = backgroundContext(options);
	if (!ctx) return null;
	const today = getTodayCached(ctx);
	if (today) return today;
	return fallbackToLatestCached(ctx.dir);
}

export async function getDailyBackground(
	fetchImpl: typeof fetch = fetch,
	options: BackgroundOptions = {},
): Promise<BackgroundImage | null> {
	const ctx = backgroundContext(options);
	if (!ctx) return null;
	const cachedToday = getTodayCached(ctx);
	if (cachedToday) return cachedToday;

	const key = `${ctx.day}|${ctx.query}|${ctx.dir}`;
	if (inflight && inflight.key === key) return inflight.promise;
	const promise = fetchDailyBackground(fetchImpl, ctx).finally(() => {
		if (inflight?.promise === promise) inflight = null;
	});
	inflight = { key, promise };
	return promise;
}

async function fetchDailyBackground(
	fetchImpl: typeof fetch,
	ctx: BackgroundContext,
): Promise<BackgroundImage | null> {
	const { accessKey, query, day, dir } = ctx;
	const metaFile = metadataPath(dir, day, query);

	const url = new URL(API_URL);
	url.searchParams.set('orientation', 'landscape');
	url.searchParams.set('content_filter', 'high');
	url.searchParams.set('featured', 'true');
	if (query) url.searchParams.set('query', query);

	let photo: UnsplashPhoto;
	try {
		const response = await fetchImpl(url, {
			headers: {
				Authorization: `Client-ID ${accessKey}`,
				'Accept-Version': 'v1',
			},
			signal: AbortSignal.timeout(METADATA_TIMEOUT_MS),
		});

		if (!response.ok) {
			console.warn(`[unsplash] photo request failed with HTTP ${response.status}`);
			return fallbackToLatestCached(dir);
		}

		photo = (await response.json()) as UnsplashPhoto;
	} catch (error) {
		console.warn('[unsplash] photo request failed', error instanceof Error ? error.message : error);
		return fallbackToLatestCached(dir);
	}

	const raw = photo.urls?.raw;
	if (!raw) {
		console.warn('[unsplash] photo response did not include an image URL');
		return fallbackToLatestCached(dir);
	}

	const sourceUrl = imageUrl(raw);
	let contentType: string;
	let bytes: Uint8Array<ArrayBuffer>;
	try {
		const imageResponse = await fetchImpl(sourceUrl, {
			headers: { Accept: 'image/*' },
			signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
		});

		if (!imageResponse.ok) {
			console.warn(`[unsplash] image download failed with HTTP ${imageResponse.status}`);
			return fallbackToLatestCached(dir);
		}

		contentType = normalizeContentType(imageResponse.headers.get('content-type'));
		if (!contentType.startsWith('image/')) {
			console.warn(`[unsplash] image download returned non-image content type: ${contentType}`);
			return fallbackToLatestCached(dir);
		}

		const downloaded = await readBoundedBytes(imageResponse, MAX_IMAGE_BYTES);
		if (!downloaded) {
			console.warn('[unsplash] image download was empty or exceeded the size limit');
			return fallbackToLatestCached(dir);
		}
		bytes = downloaded;
	} catch (error) {
		console.warn(
			'[unsplash] image download failed',
			error instanceof Error ? error.message : error,
		);
		return fallbackToLatestCached(dir);
	}

	const metadata: PersistedBackground = {
		day,
		query,
		color: photo.color || FALLBACK_COLOR,
		photographer: photo.user?.name || 'Unsplash contributor',
		photographerUrl: appendUtm(photo.user?.links?.html ?? ''),
		unsplashUrl: appendUtm('https://unsplash.com/'),
		imageFile: imageFilename(day, query, contentType),
		contentType,
	};

	try {
		writeFileAtomic(join(dir, metadata.imageFile), bytes);
		writeFileAtomic(metaFile, JSON.stringify(metadata));
		writeCurrentMetadata(dir, metadata);
	} catch (error) {
		console.warn(
			'[unsplash] failed to persist background image',
			error instanceof Error ? error.message : error,
		);
		return fallbackToLatestCached(dir);
	}

	const image = toBackgroundImage(metadata);
	cache = { day, query, cacheDir: dir, image };
	return image;
}
