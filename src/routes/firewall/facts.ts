import type { RouterSnapshot } from '../../lib/types';

export type WanClassification = 'cgnat' | 'private' | 'public' | 'none';

export interface FirewallFacts {
	wan: {
		ipv4: string | null;
		connected: boolean;
		classification: WanClassification;
	};
	guest: {
		reported: boolean;
		enabled: boolean;
		enabledCount: number;
		total: number;
		clients: number;
	};
	ipv6: {
		enabled: boolean | null;
		connected: boolean | null;
		address: string | null;
	};
}

function isValidIpv4(value: string): boolean {
	const parts = value.split('.');
	if (parts.length !== 4) return false;
	return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

function isCgnatAddress(ip: string | undefined): boolean {
	if (!ip || !isValidIpv4(ip)) return false;
	const parts = ip.split('.');
	return Number(parts[0]) === 100 && Number(parts[1]) >= 64 && Number(parts[1]) <= 127;
}

function isPrivateAddress(ip: string | undefined): boolean {
	if (!ip || !isValidIpv4(ip)) return false;
	const [a, b] = ip.split('.').map(Number);
	if (a === 10) return true;
	if (a === 127) return true;
	if (a === 192 && b === 168) return true;
	if (a === 172 && b >= 16 && b <= 31) return true;
	if (a === 169 && b === 254) return true;
	return isCgnatAddress(ip);
}

export function classifyWan(ip: string | undefined): WanClassification {
	if (!ip || !isValidIpv4(ip)) return 'none';
	if (isCgnatAddress(ip)) return 'cgnat';
	if (isPrivateAddress(ip)) return 'private';
	return 'public';
}

export function buildFacts(snapshot: RouterSnapshot): FirewallFacts {
	const guestBands = snapshot.wifi.filter((band) => band.guest);
	const guestDevices = snapshot.devices.filter(
		(device) => device.connection === 'guest-2g' || device.connection === 'guest-5g',
	);
	const ipv6Enabled = snapshot.ipv6?.enabled ?? snapshot.wan.ipv6Enabled ?? null;

	return {
		wan: {
			ipv4: snapshot.wan.ipv4 ?? null,
			connected: snapshot.wan.connected,
			classification: classifyWan(snapshot.wan.ipv4),
		},
		guest: {
			reported: guestBands.length > 0,
			enabled: guestBands.some((band) => band.enabled),
			enabledCount: guestBands.filter((band) => band.enabled).length,
			total: guestBands.length,
			clients: guestDevices.length,
		},
		ipv6: {
			enabled: ipv6Enabled,
			connected: snapshot.ipv6?.connected ?? null,
			address: snapshot.ipv6?.address ?? snapshot.wan.ipv6 ?? null,
		},
	};
}
