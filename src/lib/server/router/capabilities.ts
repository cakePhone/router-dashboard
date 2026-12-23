import type { CapabilityArea, CapabilityEntry, CapabilityStatus } from '../../types';

export const STATUS_LABELS: Record<CapabilityStatus, string> = {
	supported: 'Supported',
	'read-only': 'Read only',
	unverified: 'Unverified',
	unsupported: 'Unsupported',
};

export const AREA_LABELS: Record<CapabilityArea, string> = {
	system: 'System',
	network: 'Network',
	wifi: 'Wi-Fi',
	security: 'Firewall & security',
	vpn: 'VPN',
	cloud: 'Cloud',
	devices: 'Devices',
	diagnostics: 'Diagnostics',
	sms: 'SMS',
	traffic: 'Traffic',
};

/**
 * Feature availability for the Mercusys MB115-4G.
 *
 * "supported" means available and exercised on the router.
 * "read-only" means displayed without any change controls.
 * "unverified" means present on the router but not confirmed reliable enough
 * to expose a control. "unsupported" means not available on this router.
 */
export const FEATURE_MATRIX: CapabilityEntry[] = [
	// System
	{
		id: 'system.model',
		area: 'system',
		label: 'Router model and hardware identification',
		status: 'supported',
		detail: 'Model, hardware version, firmware version and port count are read from the router.',
		source: 'Router',
	},
	{
		id: 'system.firmware',
		area: 'system',
		label: 'Firmware version and build information',
		status: 'supported',
		detail: 'Software and hardware versions reported by the router.',
		source: 'Router',
	},
	{
		id: 'system.uptime',
		area: 'system',
		label: 'System uptime',
		status: 'unsupported',
		detail: 'The MB115 does not report a verified system or WAN uptime; uptime is not displayed.',
		source: 'Router',
	},
	{
		id: 'system.cpu-memory',
		area: 'system',
		label: 'CPU and memory utilisation',
		status: 'unsupported',
		detail:
			'The MB115 firmware returns Object not found (9804) for DAILY_PROC_STAT and DAILY_MEM_STAT; CPU and memory utilisation are unavailable.',
		source: 'Router',
	},
	{
		id: 'system.load-temp',
		area: 'system',
		label: 'Load averages, storage and temperature',
		status: 'unsupported',
		detail:
			'Load averages, flash or storage usage and temperature are not reported by this router.',
		source: 'Router',
	},
	{
		id: 'system.reboot',
		area: 'system',
		label: 'Reboot',
		status: 'supported',
		detail: 'Reboot the router from the dashboard.',
		source: 'Router',
	},
	{
		id: 'system.logs',
		area: 'system',
		label: 'System logging configuration and dashboard event history',
		status: 'supported',
		detail:
			'Syslog local/remote destinations, severity levels and server settings are editable on System. Live router log viewing, clearing and downloading are not exposed; the dashboard keeps its own event history.',
		source: 'Router',
	},
	{
		id: 'system.management',
		area: 'system',
		label: 'LED controls/schedule, local/remote management and Telnet',
		status: 'supported',
		detail:
			'LED power and nightly schedule, local/remote HTTP ports, HTTPS, IP/MAC allow-lists and Telnet are configurable on System with confirmation. Admin password changes and certificate/upload actions are not exposed.',
		source: 'Router',
	},
	{
		id: 'system.backup',
		area: 'system',
		label: 'Configuration backup and restoration',
		status: 'unsupported',
		detail: 'Configuration backup and restore are not available on this router.',
		source: 'Router',
	},
	{
		id: 'system.firmware-update',
		area: 'system',
		label: 'Firmware update status and upgrade',
		status: 'unverified',
		detail: 'Firmware update status and upgrade controls are not available here.',
		source: 'Router',
	},
	{
		id: 'system.clock',
		area: 'system',
		label: 'Router clock, timezone and NTP configuration',
		status: 'unverified',
		detail: 'Router clock, timezone and NTP settings are not available here.',
		source: 'Router',
	},

	// Network
	{
		id: 'network.wan',
		area: 'network',
		label: 'WAN connection status, IPv4, gateway and DNS',
		status: 'supported',
		detail: 'WAN connection state, IPv4 address, gateway and DNS reported by the router.',
		source: 'Router',
	},
	{
		id: 'network.ipv6',
		area: 'network',
		label: 'WAN IPv6 status',
		status: 'read-only',
		detail: 'WAN IPv6 status shown when reported by the router.',
		source: 'Router',
	},
	{
		id: 'network.lte-status',
		area: 'network',
		label: 'LTE status, carrier, SIM state, signal, data and speeds',
		status: 'supported',
		detail:
			'LTE registration, carrier, SIM state, signal, data counter and speeds reported by the router.',
		source: 'Router',
	},
	{
		id: 'network.serving-cell',
		area: 'network',
		label: 'Serving cell band, EARFCN, RSRP/RSRQ/RSSI and PCI/cell ID',
		status: 'read-only',
		detail:
			'Serving cell band, channel, signal metrics and cell identity when reported by the router.',
		source: 'Router',
	},
	{
		id: 'network.wan-throughput',
		area: 'network',
		label: 'Current download/upload throughput and total counters',
		status: 'supported',
		detail:
			'Current speeds and total counters reported by the router, plus per-device rates when available.',
		source: 'Router',
	},
	{
		id: 'network.lte-config',
		area: 'network',
		label:
			'Mobile data/roaming, APN profiles, network mode, bands, operator, cell lock and data limits',
		status: 'supported',
		detail:
			'Mobile data and roaming toggles are in Settings; APN profile CRUD, preferred network mode, band selection, operator selection, serving-cell lock and LTE data limits/alerts are on Cellular. Stored APN passwords are never returned to the browser.',
		source: 'Router',
	},
	{
		id: 'network.sim',
		area: 'network',
		label: 'SIM status and PIN/PUK management',
		status: 'supported',
		detail:
			'SIM status and PIN lock state are shown; enable/disable PIN lock, unlock, auto-unlock and PUK actions are available on Cellular with explicit confirmation.',
		source: 'Router',
	},
	{
		id: 'network.lan',
		area: 'network',
		label: 'LAN IP, subnet mask, MAC and DHCP state',
		status: 'supported',
		detail: 'LAN IPv4, subnet mask, MAC and DHCP state reported by the router.',
		source: 'Router',
	},
	{
		id: 'network.dhcp-leases',
		area: 'network',
		label: 'DHCP leases and host table',
		status: 'supported',
		detail: 'DHCP leases used for the client list and duplicate address detection.',
		source: 'Router',
	},
	{
		id: 'network.dhcp-config',
		area: 'network',
		label: 'DHCP server pool, lease time, gateway, DNS and domain',
		status: 'supported',
		detail:
			'DHCP server enable, pool range, lease time, gateway, DNS servers and domain can be edited from Settings. LAN IP addressing is not exposed because changing it requires a reboot.',
		source: 'Router',
	},
	{
		id: 'network.dhcp-reservations',
		area: 'network',
		label: 'Static DHCP reservations',
		status: 'supported',
		detail:
			'Static DHCP reservations can be added, edited (MAC, IP and enabled state), toggled and deleted on the Default LAN bridge, with connected-host autocomplete and clash checks.',
		source: 'Router',
	},
	{
		id: 'network.ddns',
		area: 'network',
		label: 'Dynamic DNS (DynDNS and No-IP)',
		status: 'supported',
		detail:
			'Provider selection, enable/disable, credentials/domain, login and disconnect are available on Network. Stored passwords are never returned to the browser.',
		source: 'Router',
	},
	{
		id: 'network.lan-edit',
		area: 'network',
		label: 'LAN IPv4 address and subnet mask editing',
		status: 'supported',
		detail:
			'LAN IPv4 address and subnet mask can be changed on Network with explicit reboot/disconnect confirmation and address/mask validation.',
		source: 'Router',
	},
	{
		id: 'network.static-routes',
		area: 'network',
		label: 'Static routes, RIP and IPv6 LAN/tunnel editing',
		status: 'unverified',
		detail:
			'Route and IPv6 tunnel pages exist in the firmware menu, but exact act payload schemas were not captured; these remain status-only or unexposed.',
		source: 'Router',
	},
	{
		id: 'network.arp',
		area: 'network',
		label: 'ARP / neighbour table',
		status: 'unverified',
		detail:
			'A full neighbour table is not available; DHCP leases and connected clients are shown instead.',
		source: 'Router',
	},
	{
		id: 'network.history',
		area: 'network',
		label: 'Connection and reconnection history',
		status: 'supported',
		detail: 'Connection state changes and polling outages are recorded in event history.',
		source: 'Dashboard',
	},

	// Wi-Fi
	{
		id: 'wifi.toggle',
		area: 'wifi',
		label: 'Enable/disable host and guest Wi-Fi radios',
		status: 'supported',
		detail: 'Enable or disable host and guest Wi-Fi radios.',
		source: 'Router',
	},
	{
		id: 'wifi.config',
		area: 'wifi',
		label: 'Host/guest SSID, password, channel, security, mode, width and advanced radio settings',
		status: 'supported',
		detail:
			'SSID, password, channel and hidden SSID are editable in Settings; security type/encryption, wireless mode, channel width, transmit power and advanced radio timing/AP-isolation controls are editable on Wi-Fi. Current passwords are never returned to the browser.',
		source: 'Router',
	},
	{
		id: 'wifi.wps',
		area: 'wifi',
		label: 'WPS enable/disable and status',
		status: 'supported',
		detail:
			'WPS enable state, setup-lock/status and toggle are available on Wi-Fi. The push-button/PIN pairing wizard is not exposed.',
		source: 'Router',
	},
	{
		id: 'wifi.guest-isolation',
		area: 'wifi',
		label: 'Guest access and isolation',
		status: 'supported',
		detail:
			'Guest LAN/USB access and client-to-client access/isolation flags are editable on Wi-Fi alongside guest enable, SSID and password.',
		source: 'Router',
	},
	{
		id: 'wifi.schedule',
		area: 'wifi',
		label: 'Wireless radio schedule',
		status: 'supported',
		detail:
			'Wireless schedule enablement and up to four schedule windows (days, start/end times, overnight) are editable on Wi-Fi.',
		source: 'Router',
	},

	// Security
	{
		id: 'security.firewall',
		area: 'security',
		label: 'Port forwarding, port triggering, ACL, parental controls and URL filtering',
		status: 'supported',
		detail:
			'Virtual servers (port forwarding), port triggering, access-control rules, parental schedules, enable toggles and URL block/allow lists are editable on Firewall. Firewall/DoS, ALG, port filtering, ARP/IP-MAC binding and IPv6 firewall schemas were not captured and remain unexposed.',
		source: 'Router',
	},
	{
		id: 'security.dmz-upnp',
		area: 'security',
		label: 'DMZ host and UPnP',
		status: 'supported',
		detail: 'Enable or disable UPnP and configure a DMZ host IPv4 address from Settings.',
		source: 'Router',
	},
	{
		id: 'security.cgnat',
		area: 'security',
		label: 'WAN exposure / CGNAT classification',
		status: 'supported',
		detail: 'Derived from the WAN IPv4 address.',
		source: 'Dashboard',
	},
	{
		id: 'security.conntrack',
		area: 'security',
		label: 'Connection tracking table',
		status: 'unsupported',
		detail: 'Connection tracking is not available on this router.',
		source: 'Router',
	},

	// VPN
	{
		id: 'vpn.server',
		area: 'vpn',
		label: 'OpenVPN server configuration and certificate generation',
		status: 'supported',
		detail:
			'OpenVPN enable, UDP/TCP, port, VPN subnet/netmask, client access and certificate generation/status polling are available on VPN. PPTP/L2TP server pages were not captured, so those server controls are not exposed.',
		source: 'Router',
	},
	{
		id: 'vpn.client',
		area: 'vpn',
		label: 'VPN client profiles, connect/disconnect and client access list',
		status: 'supported',
		detail:
			'VPN client master switch, OpenVPN/PPTP/L2TP profile connect/disconnect/edit, PPTP/L2TP profile add/delete and the VPN client device access list are editable on VPN. OpenVPN .ovpn upload/export is omitted and private keys are never exposed.',
		source: 'Router',
	},
	{
		id: 'vpn.wireguard',
		area: 'vpn',
		label: 'WireGuard and IPSec VPN',
		status: 'unsupported',
		detail: 'WireGuard and IPSec are disabled or not exposed on this firmware.',
		source: 'Router',
	},

	// Cloud
	{
		id: 'cloud.mercusys-id',
		area: 'cloud',
		label: 'Mercusys ID status, cloud sign-in and account binding',
		status: 'supported',
		detail:
			'Shows router cloud binding state, loads the Mercusys cloud panel with the router cloud token, proxies bind-status checks, cloud login and unbind, and handles cloud session events. Sign-in requires a Mercusys ID account.',
		source: 'Router',
	},

	// Devices
	{
		id: 'devices.list',
		area: 'devices',
		label: 'Connected device list with IP, MAC, hostname, link type and packets',
		status: 'supported',
		detail:
			'Connected devices with IP, MAC, hostname, link type and packet counts when reported by the router.',
		source: 'Router',
	},
	{
		id: 'devices.identity',
		area: 'devices',
		label: 'Custom aliases, grouping, vendor identification and presence history',
		status: 'supported',
		detail:
			'Saved in the dashboard for each device, with vendor identification and presence history.',
		source: 'Dashboard',
	},
	{
		id: 'devices.traffic',
		area: 'devices',
		label: 'Per-device speeds and traffic totals',
		status: 'read-only',
		detail: 'Per-device speeds and traffic totals shown when reported by the router.',
		source: 'Router',
	},
	{
		id: 'devices.block',
		area: 'devices',
		label: 'Device blocking, unblocking and per-device access restrictions',
		status: 'supported',
		detail:
			'Per-device Block/Unblock controls on Devices manage router access-control rules using the active blacklist or whitelist mode. Access control must be enabled on Firewall; only rules for the selected MAC are changed.',
		source: 'Router',
	},
	{
		id: 'devices.duration',
		area: 'devices',
		label: 'Router-reported per-device connection duration',
		status: 'unsupported',
		detail:
			'The router does not report per-device connection start times; presence history is recorded by the dashboard.',
		source: 'Router',
	},

	// Diagnostics
	{
		id: 'diagnostics.tools',
		area: 'diagnostics',
		label: 'Ping, traceroute, DNS lookup and layered connectivity checks',
		status: 'supported',
		detail:
			'Connectivity checks plus ping, traceroute and DNS lookups. Missing tools are reported as unavailable.',
		source: 'Dashboard',
	},
	{
		id: 'diagnostics.router',
		area: 'diagnostics',
		label: 'Router-side Internet diagnostic and router traffic statistics',
		status: 'supported',
		detail:
			'The router’s own fixed Internet/NCSI diagnostic flow and per-client router traffic statistics are available on Diagnostics. Target-based router-side ping/traceroute payload schemas were not captured, so those tools remain host-side.',
		source: 'Router',
	},

	// SMS
	{
		id: 'sms.inbox',
		area: 'sms',
		label: 'Inbox, unread state, mark read, delete, send and inbox pagination',
		status: 'supported',
		detail: 'Inbox, unread state, mark read, delete, send and inbox pagination.',
		source: 'Router',
	},
	{
		id: 'sms.sent',
		area: 'sms',
		label: 'Sent and draft folders with draft save/send/delete',
		status: 'supported',
		detail:
			'Sent and draft folders show paginated messages; drafts can be edited, saved, sent or deleted from Messages.',
		source: 'Router',
	},
	{
		id: 'sms.delivery',
		area: 'sms',
		label: 'Delivery status',
		status: 'read-only',
		detail:
			'Send result is read back where reported; per-message delivery reports are not available.',
		source: 'Router',
	},
	{
		id: 'sms.settings',
		area: 'sms',
		label: 'SMS message center settings',
		status: 'supported',
		detail:
			'Message center enable/off and message center number are editable on Messages. Validity-period schema is not available.',
		source: 'Router',
	},
	{
		id: 'sms.ussd',
		area: 'sms',
		label: 'USSD console',
		status: 'supported',
		detail: 'Run USSD commands and read the response.',
		source: 'Router',
	},

	// Traffic
	{
		id: 'traffic.history',
		area: 'traffic',
		label: 'Traffic history, router data usage, thresholds and alerts',
		status: 'supported',
		detail: 'Router speeds, data counter, history, data-limit warnings and alerts.',
		source: 'Dashboard',
	},
	{
		id: 'traffic.interfaces',
		area: 'traffic',
		label: 'Per-interface traffic history',
		status: 'unverified',
		detail:
			'Per-interface counters are not available; LTE totals and per-device traffic are shown where reported.',
		source: 'Router',
	},
];
