import { AREA_LABELS, FEATURE_MATRIX, STATUS_LABELS } from '../../lib/server/router/capabilities';
import type { CapabilityArea, CapabilityStatus } from '../../lib/types';
import type { PageServerLoad } from './$types';

const STATUS_ORDER: CapabilityStatus[] = ['supported', 'read-only', 'unverified', 'unsupported'];

export const load: PageServerLoad = () => {
	const counts: Record<CapabilityStatus, number> = {
		supported: 0,
		'read-only': 0,
		unverified: 0,
		unsupported: 0,
	};
	for (const entry of FEATURE_MATRIX) counts[entry.status] += 1;

	const groups = (Object.keys(AREA_LABELS) as CapabilityArea[])
		.map((area) => ({
			area,
			label: AREA_LABELS[area],
			entries: FEATURE_MATRIX.filter((entry) => entry.area === area).map((entry) => ({
				...entry,
				statusLabel: STATUS_LABELS[entry.status],
			})),
		}))
		.filter((group) => group.entries.length > 0);

	return {
		groups,
		counts: STATUS_ORDER.map((status) => ({
			status,
			label: STATUS_LABELS[status],
			count: counts[status],
		})),
	};
};
