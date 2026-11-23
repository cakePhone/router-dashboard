import type { ConnectionKind, Device } from './types';

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];

export function formatBytes(bytes: number | null | undefined, decimals = 1): string {
	if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '-';
	if (bytes === 0) return '0 B';
	const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1);
	const value = bytes / 1024 ** exponent;
	return `${value.toFixed(exponent === 0 ? 0 : decimals)} ${BYTE_UNITS[exponent]}`;
}

export function formatBitrate(bytesPerSecond: number | null | undefined): string {
	if (!bytesPerSecond || !Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '0 Mbps';
	const bits = bytesPerSecond * 8;
	if (bits >= 1e9) return `${(bits / 1e9).toFixed(1)} Gbps`;
	if (bits >= 1e6) return `${(bits / 1e6).toFixed(1)} Mbps`;
	if (bits >= 1e3) return `${(bits / 1e3).toFixed(0)} Kbps`;
	return `${bits.toFixed(0)} bps`;
}

export function formatDuration(seconds: number | null | undefined): string {
	if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
		return '-';
	}
	const days = Math.floor(seconds / 86_400);
	const hours = Math.floor((seconds % 86_400) / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	if (days > 0) return `${days}d ${hours}h`;
	if (hours > 0) return `${hours}h ${minutes}m`;
	return `${minutes}m`;
}

const relativeFormatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

const RELATIVE_UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
	['year', 31_536_000_000],
	['month', 2_592_000_000],
	['week', 604_800_000],
	['day', 86_400_000],
	['hour', 3_600_000],
	['minute', 60_000],
	['second', 1000],
];

export function formatRelativeTime(iso: string | null | undefined): string {
	if (!iso) return '-';
	const time = new Date(iso).getTime();
	if (!Number.isFinite(time)) return '-';
	const diff = time - Date.now();
	if (Math.abs(diff) < 45_000) return 'just now';

	for (const [unit, ms] of RELATIVE_UNITS) {
		if (Math.abs(diff) >= ms) {
			return relativeFormatter.format(Math.round(diff / ms), unit);
		}
	}

	return 'just now';
}

export function formatDateTime(iso: string | null | undefined): string {
	if (!iso) return '-';
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return iso;
	return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function formatTime(iso: string | null | undefined): string {
	if (!iso) return '-';
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return iso;
	return new Intl.DateTimeFormat('en', { timeStyle: 'short' }).format(date);
}

export function formatNumber(
	value: number | null | undefined,
	options: Intl.NumberFormatOptions = {},
): string {
	if (value === null || value === undefined || !Number.isFinite(value)) return '-';
	return new Intl.NumberFormat('en', options).format(value);
}

export function formatPercent(value: number | null | undefined, decimals = 0): string {
	if (value === null || value === undefined || !Number.isFinite(value)) return '-';
	return `${(value * 100).toFixed(decimals)}%`;
}

export function signalLabel(level: number | null | undefined): string {
	const labels = ['No signal', 'Very weak', 'Weak', 'Fair', 'Good', 'Excellent'];
	const index = Math.max(0, Math.min(5, Math.round(level ?? 0)));
	return labels[index];
}

export function signalTone(level: number | null | undefined): 'danger' | 'warn' | 'success' {
	if (!level || level <= 1) return 'danger';
	if (level <= 3) return 'warn';
	return 'success';
}

export function connectionLabel(kind: ConnectionKind): string {
	switch (kind) {
		case 'wired':
			return 'Wired';
		case 'host-2g':
			return '2.4 GHz';
		case 'host-5g':
			return '5 GHz';
		case 'guest-2g':
			return 'Guest 2.4 GHz';
		case 'guest-5g':
			return 'Guest 5 GHz';
		default:
			return 'Unknown';
	}
}

export function deviceName(device: Device): string {
	return device.hostname || device.ip || device.mac;
}

export function dataUsagePercent(
	used: number | null | undefined,
	limit: number | null | undefined,
): number | null {
	if (!used || !limit || limit <= 0) return null;
	return Math.max(0, Math.min(1, used / limit));
}

export function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

export function shortDate(iso: string | null | undefined): string {
	if (!iso) return '-';
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return iso;
	return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(date);
}
