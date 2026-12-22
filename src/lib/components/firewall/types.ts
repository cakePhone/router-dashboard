import type { ApiError } from '../../types';

export type AclMode = 'black' | 'white';
export type UrlListMode = 'black' | 'white';
export type WanKind = 'ip' | 'ppp' | 'l2tp' | 'pptp';
export type FirewallProtocol = 'TCP' | 'UDP' | 'TCP or UDP';

export interface WanInterface {
	id: string;
	kind: WanKind;
	name: string;
	stack: string;
	eligible: boolean;
}

export interface VirtualServer {
	id: string;
	kind: WanKind;
	stack: string;
	interfaceId: string;
	interfaceName: string;
	serviceName: string;
	protocol: string;
	externalPort: number;
	externalPortEnd: number;
	internalPort: number;
	internalPortEnd: number;
	internalClient: string;
	enabled: boolean;
}

export interface PortTrigger {
	id: string;
	kind: WanKind;
	stack: string;
	interfaceId: string;
	interfaceName: string;
	applicationName: string;
	triggerPort: number;
	triggerProtocol: string;
	openPort: string;
	openProtocol: string;
	enabled: boolean;
}

export interface AclRule {
	id: string;
	entryName: string;
	name: string;
	mac: string;
	kind: AclMode;
	enabled: boolean;
}

export interface ParentalRule {
	id: string;
	entryName: string;
	name: string;
	description: string;
	mac: string;
	enabled: boolean;
	/** Seven 24-bit masks (Sun..Sat); bit h is the hour [h, h+1). */
	schedule: number[];
}

export interface UrlLists {
	black: string[];
	white: string[];
}

export interface FirewallExtraData {
	mode: 'live' | 'mock';
	interfaces: WanInterface[];
	interfacesError: string | null;
	virtualServers: {
		items: VirtualServer[];
		error: string | null;
	};
	portTriggers: {
		items: PortTrigger[];
		error: string | null;
	};
	acl: {
		enabled: boolean;
		mode: AclMode;
		defaultAction: string;
		rules: AclRule[];
		error: string | null;
	};
	parental: {
		enabled: boolean;
		urlFilterEnabled: boolean;
		urlMode: UrlListMode;
		urls: UrlLists;
		rules: ParentalRule[];
		error: string | null;
	};
}

export interface ActionData {
	success?: string;
	error?: ApiError;
	action?: string;
}
