import { json } from '@sveltejs/kit';
import { getCachedBackgroundAsset } from '../../../lib/server/unsplash';

const CACHE_CONTROL = 'public, max-age=86400, immutable';

export const GET = ({ request }: { request: Request }) => {
	const asset = getCachedBackgroundAsset();
	if (!asset) {
		return json(
			{ error: 'No background cached' },
			{ status: 404, headers: { 'Cache-Control': 'no-store' } },
		);
	}

	const ifNoneMatch = request.headers.get('if-none-match');
	if (
		ifNoneMatch &&
		ifNoneMatch
			.split(',')
			.map((value) => value.trim())
			.includes(asset.etag)
	) {
		return new Response(null, {
			status: 304,
			headers: { ETag: asset.etag, 'Cache-Control': CACHE_CONTROL },
		});
	}

	return new Response(asset.bytes, {
		status: 200,
		headers: {
			'Content-Type': asset.contentType,
			'Content-Length': String(asset.bytes.byteLength),
			'Cache-Control': CACHE_CONTROL,
			ETag: asset.etag,
			'X-Content-Type-Options': 'nosniff',
		},
	});
};
