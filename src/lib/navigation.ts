import Activity from 'lucide-svelte/icons/activity';
import Cpu from 'lucide-svelte/icons/cpu';
import House from 'lucide-svelte/icons/house';
import ListChecks from 'lucide-svelte/icons/list-checks';
import LockKeyhole from 'lucide-svelte/icons/lock-keyhole';
import MessageSquare from 'lucide-svelte/icons/message-square';
import RadioTower from 'lucide-svelte/icons/radio-tower';
import RouterIcon from 'lucide-svelte/icons/router';
import Settings from 'lucide-svelte/icons/settings';
import ShieldCheck from 'lucide-svelte/icons/shield-check';
import Terminal from 'lucide-svelte/icons/terminal';
import Users from 'lucide-svelte/icons/users';
import Wifi from 'lucide-svelte/icons/wifi';

export interface NavItem {
	href: string;
	label: string;
	icon: typeof House;
}

export interface NavSection {
	label: string;
	items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
	{
		label: 'Monitor',
		items: [
			{ href: '/', label: 'Overview', icon: House },
			{ href: '/network', label: 'Network', icon: RouterIcon },
			{ href: '/wifi', label: 'Wi-Fi', icon: Wifi },
			{ href: '/devices', label: 'Devices', icon: Users },
			{ href: '/traffic', label: 'Traffic', icon: Activity },
			{ href: '/diagnostics', label: 'Diagnostics', icon: Terminal },
		],
	},
	{
		label: 'Carrier',
		items: [
			{ href: '/cellular', label: 'Cellular', icon: RadioTower },
			{ href: '/sms', label: 'Messages', icon: MessageSquare },
		],
	},
	{
		label: 'Router',
		items: [
			{ href: '/system', label: 'System', icon: Cpu },
			{ href: '/firewall', label: 'Firewall', icon: ShieldCheck },
			{ href: '/vpn', label: 'VPN', icon: LockKeyhole },
			{ href: '/capabilities', label: 'Capabilities', icon: ListChecks },
			{ href: '/settings', label: 'Settings', icon: Settings },
		],
	},
];

export const MOBILE_NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((section) => section.items);

const SECTION_TITLES: Array<[string, string]> = [
	['/network', 'Network'],
	['/cellular', 'Cellular'],
	['/wifi', 'Wi-Fi'],
	['/devices', 'Devices'],
	['/traffic', 'Traffic'],
	['/diagnostics', 'Diagnostics'],
	['/sms', 'Messages'],
	['/system', 'System'],
	['/firewall', 'Firewall & security'],
	['/vpn', 'VPN'],
	['/capabilities', 'Capabilities'],
	['/settings', 'Settings'],
];

export function isActivePath(pathname: string, href: string): boolean {
	return href === '/' ? pathname === '/' : pathname.startsWith(href);
}

export function sectionTitleForPath(pathname: string): string {
	if (pathname === '/') return 'Overview';
	return SECTION_TITLES.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? 'Dashboard';
}
