import { json } from '@sveltejs/kit';
import {
	AREA_LABELS,
	FEATURE_MATRIX,
	STATUS_LABELS,
} from '../../../lib/server/router/capabilities';

export const GET = () =>
	json(
		{
			areas: AREA_LABELS,
			statuses: STATUS_LABELS,
			features: FEATURE_MATRIX,
		},
		{ headers: { 'Cache-Control': 'no-store' } },
	);
