/**
 * Local MAC OUI vendor lookup.
 *
 * The table is a small hand-curated subset of IEEE MA-L assignments for
 * common consumer, network, NAS, printer, phone and computer vendors. It is
 * intentionally static: nothing is fetched at runtime.
 */

export const RANDOMIZED_VENDOR = 'Randomized / private';

const VENDOR_PREFIXES: Readonly<Record<string, readonly string[]>> = {
	Apple: [
		'3C22FB',
		'A851AB',
		'F01898',
		'ACBC32',
		'28CFE9',
		'9C35EB',
		'040CCE',
		'7CD1C3',
		'F099BF',
		'9860CA',
	],
	Samsung: [
		'8C7712',
		'E47CF9',
		'BC20A4',
		'5C0A5B',
		'38AA3C',
		'2CAE2B',
		'0C1420',
		'E4121D',
		'A00BBA',
		'CC3A61',
	],
	Xiaomi: [
		'640980',
		'F8A45F',
		'7811DC',
		'28D127',
		'9C99A0',
		'508F4C',
		'8C53C3',
		'742344',
		'34CE00',
		'B09C63',
	],
	Intel: [
		'001B21',
		'7CB27D',
		'3413E8',
		'001E67',
		'B49691',
		'8C8D28',
		'0024D7',
		'5CE0C5',
		'685D43',
		'000E0C',
	],
	Dell: [
		'001422',
		'180373',
		'F8B156',
		'B083FE',
		'246E96',
		'D4BED9',
		'842B2B',
		'F8DB88',
		'18DBF2',
		'782BCB',
		'F48E38',
		'1866DA',
	],
	HP: [
		'001E0B',
		'3CD92B',
		'9457A5',
		'288023',
		'80C16E',
		'0025B3',
		'2C27D7',
		'9CB654',
		'ECB1D7',
		'10604B',
		'F4CE46',
		'705A0F',
		'3863BB',
		'308D99',
	],
	Lenovo: ['10C595', '809621', 'A41194', 'A48CDB', '48C35A', 'A03299', 'D853BC'],
	'TP-Link': [
		'50C7BF',
		'A42BB0',
		'98DAC4',
		'C025E9',
		'EC086B',
		'B04E26',
		'F4EC38',
		'AC84C6',
		'D80D17',
		'246968',
		'6032B1',
		'1C3BF3',
		'30DE4B',
		'001D0F',
		'000AEB',
	],
	Mercusys: ['00EBD8', '088AF1', '0C1C31', '30169D', '94742E', 'FCCA10'],
	Synology: ['001132', '9009D0'],
	QNAP: ['245EBE', 'E843B6'],
	'Raspberry Pi': ['B827EB', 'DCA632', 'E45F01', 'D83ADD', '2CCF67', '28CDC1', '88A29E'],
	Espressif: [
		'240AC4',
		'3C6105',
		'84CCA8',
		'A4CF12',
		'30AEA4',
		'7C9EBD',
		'08B61F',
		'ECDA3B',
		'5CCF7F',
		'500291',
	],
	Sonos: ['000E58', '347E5C', '38420B', '48A6B8', '542A1B', '5CAAFD', '7828CA', '949F3E', 'B8E937'],
	Sony: ['0013A9', '78843C', 'A0E453', 'B4527E', '5CB524', 'FC0FE6', 'F8D0AC'],
	LG: [
		'001C62',
		'001E75',
		'001F6B',
		'001FE3',
		'0021FB',
		'0022A9',
		'002483',
		'0025E5',
		'A816B2',
		'583F54',
		'C4366C',
	],
	Philips: ['001788', 'ECB5FA', '00026C', '00054E', '0008C6', '001ECF', '00251B'],
	Ubiquiti: [
		'24A43C',
		'68D79A',
		'788A20',
		'AC8BA9',
		'E43883',
		'F09FC2',
		'802AA8',
		'0418D6',
		'D021F9',
	],
	Netgear: [
		'00146C',
		'001F33',
		'0026F2',
		'204E7F',
		'28C68E',
		'A00460',
		'B07FB9',
		'C03F0E',
		'E0469A',
		'2C3033',
	],
	ASUSTek: [
		'001BFC',
		'001FC6',
		'002215',
		'002618',
		'04D4C4',
		'1C872C',
		'2C56DC',
		'38D547',
		'AC9E17',
		'B06EBF',
		'F832E4',
		'FC3497',
		'107B44',
		'2CFDA1',
		'50465D',
		'6045CB',
		'9C5C8E',
	],
	Google: [
		'F4F5D8',
		'F4F5E8',
		'3C286D',
		'546009',
		'A47733',
		'20DFB9',
		'48D6D5',
		'1CF29A',
		'F88FCA',
		'D86C63',
		'001A11',
	],
	Amazon: [
		'F0D2F1',
		'44650D',
		'6837E9',
		'74C246',
		'84D6D0',
		'A002DC',
		'B47C9C',
		'FC65DE',
		'0C47C9',
		'50DCE7',
		'F08173',
		'40B4CD',
		'AC63BE',
		'34D270',
	],
	Microsoft: [
		'00155D',
		'281878',
		'7C1E52',
		'501AC5',
		'985FD3',
		'6045BD',
		'B831B5',
		'0050F2',
		'00125A',
		'001DD8',
		'002248',
		'0025AE',
		'2C5491',
	],
	Realtek: ['00E04C', 'FC934E'],
	'Hon Hai / Foxconn': [
		'00016C',
		'0016CE',
		'001C25',
		'002268',
		'28565A',
		'D02788',
		'904CE5',
		'00265E',
		'D46A6A',
	],
	Brother: ['001BA9', '008077', '30055C', '3C2AF4', '94DDF8', 'B07C8E', 'B42200'],
	Canon: ['000085', '001E8F', '888717', 'F48139', '2C9EFC'],
	Epson: ['000048', '0026AB', '381A52', '44D244'],
	Cisco: ['00000C', '001B0C', '001C57', '001E13', '002414', '00260B', '0026CB', '000C85'],
	MikroTik: ['000C42', 'E48D8C', '4C5E0C', 'D4CA6D', '744D28', '2CC81B'],
	'D-Link': ['00055D', '000D88', '000F3D', '001195'],
	Zyxel: ['001349', '0019CB', '0023F8', '00A0C5'],
	Nintendo: ['0009BF', '0017AB', '001AE9', '001F32', '00224C', '002444'],
	Roku: ['000D4B', 'B0A737', 'AC3A7A', 'D83134', '88DEA9'],
	Huawei: ['001882', '001E10', '002568', '00259E', '00E0FC', 'F84ABF', 'EC233D', 'F49FF3'],
	OnePlus: ['2CA7EF', '30BB7D', '4801C5', '487412', '4C4FEE', '5C17CF', '64A2F9', '6C6016'],
	Oppo: ['00CAE0', '042405', '04DBD9', '084ACF', '08DD03', '0C938F', '0CBD75'],
	Vivo: ['009CC0', '041FB8', '0823B2', '087F98', '08B3AF'],
	Honor: ['00A307', '047975', '0884FB', '08E021', '0CB789', '0CB983', '1461A4', '1CC992'],
	Tuya: ['00337A', '105A17', '10D561', '1869D8', '18DE50', '1C90FF', '20F1B2', '2C1DBB'],
	Shelly: ['8400EC'],
	VMware: ['005056', '000C29', '000569', '001C14'],
	Proxmox: ['BC2411'],
};

const OUI_VENDORS: Readonly<Record<string, string>> = Object.fromEntries(
	Object.entries(VENDOR_PREFIXES).flatMap(([vendor, prefixes]) =>
		prefixes.map((prefix) => [prefix, vendor] as const),
	),
);

function compactHex(mac: string): string {
	return (mac ?? '')
		.trim()
		.replace(/[^0-9a-fA-F]/g, '')
		.toUpperCase();
}

function isLookupLength(compact: string): boolean {
	return compact.length === 12 || compact.length === 6;
}

/**
 * Normalizes a MAC address to colon-separated uppercase hex. Accepts dashes,
 * dots, lowercase and whitespace. Non-MAC input is returned uppercased with
 * dashes converted to colons so callers can still surface the raw value.
 */
export function normalizeOuiMac(mac: string): string {
	const trimmed = (mac ?? '').trim();
	const compact = compactHex(trimmed);
	if (isLookupLength(compact)) {
		const pairs = compact.match(/.{2}/g);
		if (pairs) return pairs.join(':');
	}
	return trimmed.replace(/-/g, ':').toUpperCase();
}

/** True when the locally administered bit is set in the first octet. */
export function isLocallyAdministeredMac(mac: string): boolean {
	const compact = compactHex(mac);
	if (!isLookupLength(compact)) return false;
	const firstOctet = Number.parseInt(compact.slice(0, 2), 16);
	return Number.isFinite(firstOctet) && (firstOctet & 0x02) !== 0;
}

/**
 * Resolves the vendor for a full MAC address (or a 6-digit OUI prefix).
 * Locally administered / randomized MACs are reported without an OUI lookup.
 */
export function lookupVendor(mac: string): string | undefined {
	const compact = compactHex(mac);
	if (!isLookupLength(compact)) return undefined;
	if (isLocallyAdministeredMac(compact)) return RANDOMIZED_VENDOR;
	return OUI_VENDORS[compact.slice(0, 6)];
}
