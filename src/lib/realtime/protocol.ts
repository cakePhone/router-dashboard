import type {
	Result,
	RouterEvent,
	RouterSnapshot,
	SignalSample,
	TelemetryAlert,
	TelemetryThresholds,
	TrafficSample,
} from '../types';

/**
 * Topic names shared by the server publisher and browser subscribers. Use
 * these constants instead of raw strings so both sides cannot drift apart.
 * Route-specific topics may be added here or as route-local constants.
 */
export const REALTIME_TOPICS = {
	// Core router and telemetry topics.
	snapshot: 'snapshot',
	signalSample: 'signal.sample',
	trafficSample: 'traffic.sample',
	telemetryEvent: 'telemetry.event',
	telemetryAlerts: 'telemetry.alerts',
	telemetryThresholds: 'telemetry.thresholds',
	telemetryDevice: 'telemetry.device',

	// Cellular extraction state.
	cellularApn: 'cellular.apn',
	cellularNetwork: 'cellular.network',
	cellularCellLock: 'cellular.cellLock',
	cellularSimPin: 'cellular.simPin',
	cellularDataSettings: 'cellular.dataSettings',

	// Network extraction state.
	networkDdns: 'network.ddns',
	networkLan: 'network.lan',
	networkLeases: 'network.leases',
	networkReservations: 'network.reservations',

	// Wi-Fi and device state.
	wifiExtra: 'wifi.extra',
	devicesList: 'devices.list',

	// System, firewall, VPN and settings state.
	systemExtra: 'system.extra',
	firewallExtra: 'firewall.extra',
	vpnData: 'vpn.data',
	settingsWifi: 'settings.wifi',
	settingsDhcp: 'settings.dhcp',
	settingsLte: 'settings.lte',
	settingsFirewall: 'settings.firewall',
	settingsCloud: 'settings.cloud',

	// SMS state.
	smsMessages: 'sms.messages',
	smsSent: 'sms.sent',
	smsDrafts: 'sms.drafts',
	smsSettings: 'sms.settings',
} as const;

export type RealtimeTopicName = (typeof REALTIME_TOPICS)[keyof typeof REALTIME_TOPICS];

export interface RealtimeEnvelope<T = unknown> {
	topic: string;
	data: T;
	at: number;
}

/** Payload shapes for the topics published by the built-in server bridge. */
export interface CoreTopicPayloads {
	[REALTIME_TOPICS.snapshot]: Result<RouterSnapshot>;
	[REALTIME_TOPICS.signalSample]: SignalSample;
	[REALTIME_TOPICS.trafficSample]: TrafficSample;
	[REALTIME_TOPICS.telemetryEvent]: RouterEvent;
	[REALTIME_TOPICS.telemetryAlerts]: TelemetryAlert[];
	[REALTIME_TOPICS.telemetryThresholds]: TelemetryThresholds;
	[REALTIME_TOPICS.telemetryDevice]: unknown;
}

export type CoreTopic = keyof CoreTopicPayloads;
