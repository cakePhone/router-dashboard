/**
 * Route-local realtime topics for the Wi-Fi page. Each panel subscribes to its
 * own slice so a mutation only replaces the affected panel's state.
 */
export const WIFI_TOPICS = {
	wps: 'wifi.wps',
	guestAccess: 'wifi.guest',
	radio: 'wifi.radio',
	advanced: 'wifi.advanced',
	schedule: 'wifi.schedule',
} as const;

export type WifiTopic = (typeof WIFI_TOPICS)[keyof typeof WIFI_TOPICS];
