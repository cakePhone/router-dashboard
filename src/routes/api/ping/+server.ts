import { json } from '@sveltejs/kit';

export const GET = () => json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
