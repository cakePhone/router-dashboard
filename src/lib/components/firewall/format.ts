export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

export function formatPortRange(start: number, end: number): string {
	if (!Number.isFinite(start) && !Number.isFinite(end)) return '';
	if (start === end) return String(start);
	return `${start}-${end}`;
}

function formatHour(hour: number): string {
	return `${String(hour).padStart(2, '0')}:00`;
}

export function formatScheduleSummary(schedule: number[]): string {
	if (!Array.isArray(schedule) || schedule.length === 0) return 'No schedule';
	const parts: string[] = [];
	for (let day = 0; day < 7; day += 1) {
		const mask = (schedule[day] ?? 0) & 0xffffff;
		if (!mask) continue;
		const ranges: string[] = [];
		let start = -1;
		for (let hour = 0; hour <= 24; hour += 1) {
			const active = hour < 24 && (mask & (1 << hour)) !== 0;
			if (active && start === -1) start = hour;
			if (!active && start !== -1) {
				ranges.push(`${formatHour(start)}-${formatHour(hour)}`);
				start = -1;
			}
		}
		parts.push(`${DAY_NAMES[day]} ${ranges.join(', ')}`);
	}
	return parts.length > 0 ? parts.join('; ') : 'No schedule';
}
