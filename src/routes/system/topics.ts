/**
 * Route-local realtime topics for the System page. Each settings panel
 * subscribes to its own slice so a mutation only replaces the affected panel's
 * state.
 */
export const SYSTEM_TOPICS = {
	led: 'system.led',
	management: 'system.management',
	logs: 'system.logs',
} as const;

export type SystemTopic = (typeof SYSTEM_TOPICS)[keyof typeof SYSTEM_TOPICS];
