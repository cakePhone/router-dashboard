import { fail } from '@sveltejs/kit';
import {
	getNetworkExtra,
	logoutDdns,
	saveDdnsConfig,
	saveLanConfiguration,
} from '../../lib/server/features/network-extra';
import { checked, formString } from '../../lib/server/form';
import { REALTIME_TOPICS } from '../../lib/realtime/protocol';
import { publishState } from '../../lib/server/realtime/hub';
import { getRouterClient } from '../../lib/server/router/client';
import { toApiError } from '../../lib/server/router/errors';
import { isValidIpv4, isValidMac, normalizeMac } from '../../lib/server/router/protocol';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const client = getRouterClient();
	const snapshotPromise = client.getSnapshotSafe();
	const extraPromise = getNetworkExtra(client);
	const detailsPromise = Promise.allSettled([
		client.getIpv4Status(),
		client.getIpv6Status(),
		client.getDhcpLeases(),
		client.getDhcpReservations(),
	]);

	const content = (async () => {
		const snapshot = await snapshotPromise;
		const [ipv4, ipv6, leases, reservations] = await detailsPromise;
		const extra = await extraPromise;

		const warnings: string[] = [];
		if (ipv4.status === 'rejected') warnings.push('WAN and LAN details are unavailable.');
		if (leases.status === 'rejected') warnings.push('DHCP leases are unavailable.');
		if (reservations.status === 'rejected') {
			warnings.push('Static DHCP reservations are unavailable.');
		}
		warnings.push(...extra.warnings);

		let ipv4Result = ipv4.status === 'fulfilled' ? ipv4.value : null;
		if (client.mode === 'mock' && extra.lan && ipv4Result) {
			ipv4Result = {
				...ipv4Result,
				lan: {
					...ipv4Result.lan,
					ipv4: extra.lan.ipv4,
					netmask: extra.lan.netmask,
					mac: extra.lan.mac ?? ipv4Result.lan.mac,
				},
			};
		}

		return {
			snapshot: snapshot.ok ? snapshot.data : null,
			error: snapshot.ok ? null : snapshot.error,
			ipv4: ipv4Result,
			ipv6: ipv6.status === 'fulfilled' ? ipv6.value : null,
			leases: leases.status === 'fulfilled' ? leases.value : [],
			reservations: reservations.status === 'fulfilled' ? reservations.value : [],
			ddns: extra.ddns,
			lanConfig: extra.lan,
			warnings,
		};
	})();

	return { snapshot: snapshotPromise, content };
};

export const actions: Actions = {
	ddnsSave: async ({ request }) => {
		const form = await request.formData();
		const provider = formString(form, 'provider') === 'noip' ? 'noip' : 'dyndns';
		try {
			const client = getRouterClient();
			await saveDdnsConfig(
				{
					provider,
					enabled: checked(form, 'enabled'),
					userName: formString(form, 'userName'),
					userDomain: formString(form, 'userDomain'),
					password: formString(form, 'password'),
					login: checked(form, 'connect'),
				},
				client,
			);
			const extra = await getNetworkExtra(client);
			publishState(REALTIME_TOPICS.networkDdns, extra.ddns);
			return {
				success: `${provider === 'dyndns' ? 'DynDNS' : 'No-IP'} settings saved.`,
				action: 'ddnsSave',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'ddnsSave' });
		}
	},

	ddnsLogout: async ({ request }) => {
		const form = await request.formData();
		const provider = formString(form, 'provider') === 'noip' ? 'noip' : 'dyndns';
		try {
			const client = getRouterClient();
			await logoutDdns(provider, client);
			const extra = await getNetworkExtra(client);
			publishState(REALTIME_TOPICS.networkDdns, extra.ddns);
			return {
				success: `${provider === 'dyndns' ? 'DynDNS' : 'No-IP'} disconnected.`,
				action: 'ddnsLogout',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'ddnsLogout' });
		}
	},

	lanSave: async ({ request }) => {
		const form = await request.formData();
		const ipv4 = formString(form, 'ipv4').trim();
		const netmask = formString(form, 'netmask').trim();
		if (!checked(form, 'confirm')) {
			return fail(400, {
				error: {
					code: 'unsupported',
					message: 'Confirm that the router may reboot and disconnect clients.',
				},
				action: 'lanSave',
			});
		}
		try {
			const client = getRouterClient();
			await saveLanConfiguration({ ipv4, netmask }, client);
			try {
				const extra = await getNetworkExtra(client);
				publishState(REALTIME_TOPICS.networkLan, extra.lan);
			} catch {
				// The router may already be rebooting; reconnect resync refreshes the route.
			}
			return {
				success:
					'LAN IPv4 settings saved. The router is rebooting; reconnect using the new address.',
				action: 'lanSave',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'lanSave' });
		}
	},

	reservationSave: async ({ request }) => {
		const form = await request.formData();
		const originalMac = normalizeMac(formString(form, 'originalMac'));
		const mac = normalizeMac(formString(form, 'mac'));
		const ip = formString(form, 'ip').trim();
		const enabled = checked(form, 'enabled');

		if (!isValidMac(mac)) {
			return fail(400, {
				error: { code: 'unsupported', message: 'Enter a valid MAC address.' },
				action: 'reservationSave',
			});
		}
		if (!isValidIpv4(ip)) {
			return fail(400, {
				error: { code: 'unsupported', message: 'Enter a valid IPv4 address.' },
				action: 'reservationSave',
			});
		}
		try {
			const client = getRouterClient();
			const existing = await client.getDhcpReservations();
			const original = originalMac && isValidMac(originalMac) ? originalMac : null;
			const others = existing.filter((reservation) => normalizeMac(reservation.mac) !== original);
			const macClash = others.find((reservation) => normalizeMac(reservation.mac) === mac);
			if (macClash) {
				return fail(400, {
					error: {
						code: 'unsupported',
						message: `A static reservation for ${mac} already exists.`,
					},
					action: 'reservationSave',
				});
			}
			const ipClash = others.find((reservation) => reservation.ip.trim() === ip);
			if (ipClash) {
				return fail(400, {
					error: {
						code: 'unsupported',
						message: `${ip} is already reserved for ${ipClash.mac}.`,
					},
					action: 'reservationSave',
				});
			}
			let success = 'DHCP reservation added.';
			if (original) {
				await client.updateDhcpReservation(original, { mac, ip, enabled });
				success = 'DHCP reservation updated.';
			} else {
				await client.addDhcpReservation({ mac, ip, enabled });
			}
			const reservations = await client.getDhcpReservations();
			publishState(REALTIME_TOPICS.networkReservations, reservations);
			return { success, action: 'reservationSave' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'reservationSave' });
		}
	},

	reservationDelete: async ({ request }) => {
		const form = await request.formData();
		const mac = normalizeMac(formString(form, 'mac'));
		if (!isValidMac(mac)) {
			return fail(400, {
				error: { code: 'unsupported', message: 'Invalid reservation MAC address.' },
				action: 'reservationDelete',
			});
		}
		try {
			const client = getRouterClient();
			await client.deleteDhcpReservation(mac);
			const reservations = await client.getDhcpReservations();
			publishState(REALTIME_TOPICS.networkReservations, reservations);
			return { success: 'DHCP reservation deleted.', action: 'reservationDelete' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'reservationDelete' });
		}
	},

	reservationToggle: async ({ request }) => {
		const form = await request.formData();
		const mac = normalizeMac(formString(form, 'mac'));
		if (!isValidMac(mac)) {
			return fail(400, {
				error: { code: 'unsupported', message: 'Invalid reservation MAC address.' },
				action: 'reservationToggle',
			});
		}
		try {
			const client = getRouterClient();
			await client.setDhcpReservationEnabled(mac, checked(form, 'enabled'));
			const reservations = await client.getDhcpReservations();
			publishState(REALTIME_TOPICS.networkReservations, reservations);
			return { success: 'DHCP reservation updated.', action: 'reservationToggle' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'reservationToggle' });
		}
	},
};
