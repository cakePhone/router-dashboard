import { describe, expect, it } from 'vite-plus/test';
import { RANDOMIZED_VENDOR, isLocallyAdministeredMac, lookupVendor, normalizeOuiMac } from './oui';

describe('OUI vendor lookup', () => {
	it('normalizes MAC addresses from dashes, lowercase and dotted formats', () => {
		expect(normalizeOuiMac('aa-bb-cc-dd-ee-ff')).toBe('AA:BB:CC:DD:EE:FF');
		expect(normalizeOuiMac(' 3c-22-fb-8a-11-01 ')).toBe('3C:22:FB:8A:11:01');
		expect(normalizeOuiMac('aabb.ccdd.eeff')).toBe('AA:BB:CC:DD:EE:FF');
		expect(normalizeOuiMac('a4:2b:b0:7c:41:10')).toBe('A4:2B:B0:7C:41:10');
		expect(normalizeOuiMac('3c:22:fb')).toBe('3C:22:FB');
	});

	it('looks up curated vendors regardless of MAC formatting', () => {
		expect(lookupVendor('3c-22-fb-8a-11-01')).toBe('Apple');
		expect(lookupVendor('A8:51:AB:22:74:9C')).toBe('Apple');
		expect(lookupVendor('8c:77:12:00:00:01')).toBe('Samsung');
		expect(lookupVendor('64:09:80:00:00:01')).toBe('Xiaomi');
		expect(lookupVendor('00:1b:21:00:00:01')).toBe('Intel');
		expect(lookupVendor('00:14:22:00:00:01')).toBe('Dell');
		expect(lookupVendor('00:1e:0b:00:00:01')).toBe('HP');
		expect(lookupVendor('10:c5:95:00:00:01')).toBe('Lenovo');
		expect(lookupVendor('50:c7:bf:00:00:01')).toBe('TP-Link');
		expect(lookupVendor('00:eb:d8:00:00:01')).toBe('Mercusys');
		expect(lookupVendor('00:11:32:00:00:01')).toBe('Synology');
		expect(lookupVendor('24:5e:be:00:00:01')).toBe('QNAP');
		expect(lookupVendor('b8:27:eb:00:00:01')).toBe('Raspberry Pi');
		expect(lookupVendor('24:0a:c4:00:00:01')).toBe('Espressif');
		expect(lookupVendor('00:0e:58:00:00:01')).toBe('Sonos');
		expect(lookupVendor('00:13:a9:00:00:01')).toBe('Sony');
		expect(lookupVendor('00:1c:62:00:00:01')).toBe('LG');
		expect(lookupVendor('00:17:88:00:00:01')).toBe('Philips');
		expect(lookupVendor('24:a4:3c:00:00:01')).toBe('Ubiquiti');
		expect(lookupVendor('00:14:6c:00:00:01')).toBe('Netgear');
		expect(lookupVendor('00:1b:fc:00:00:01')).toBe('ASUSTek');
		expect(lookupVendor('f4:f5:d8:00:00:01')).toBe('Google');
		expect(lookupVendor('f0:d2:f1:00:00:01')).toBe('Amazon');
		expect(lookupVendor('00:15:5d:00:00:01')).toBe('Microsoft');
		expect(lookupVendor('00:e0:4c:00:00:01')).toBe('Realtek');
		expect(lookupVendor('00:16:ce:00:00:01')).toBe('Hon Hai / Foxconn');
		expect(lookupVendor('00:1b:a9:00:00:01')).toBe('Brother');
		expect(lookupVendor('00:00:85:00:00:01')).toBe('Canon');
		expect(lookupVendor('00:00:48:00:00:01')).toBe('Epson');
		expect(lookupVendor('00:1b:0c:00:00:01')).toBe('Cisco');
		expect(lookupVendor('00:0c:42:00:00:01')).toBe('MikroTik');
		expect(lookupVendor('00:05:5d:00:00:01')).toBe('D-Link');
		expect(lookupVendor('00:13:49:00:00:01')).toBe('Zyxel');
		expect(lookupVendor('00:09:bf:00:00:01')).toBe('Nintendo');
		expect(lookupVendor('00:0d:4b:00:00:01')).toBe('Roku');
		expect(lookupVendor('00:18:82:00:00:01')).toBe('Huawei');
		expect(lookupVendor('2c:a7:ef:00:00:01')).toBe('OnePlus');
		expect(lookupVendor('00:ca:e0:00:00:01')).toBe('Oppo');
		expect(lookupVendor('00:9c:c0:00:00:01')).toBe('Vivo');
		expect(lookupVendor('00:a3:07:00:00:01')).toBe('Honor');
		expect(lookupVendor('00:33:7a:00:00:01')).toBe('Tuya');
		expect(lookupVendor('84:00:ec:00:00:01')).toBe('Shelly');
		expect(lookupVendor('00:50:56:00:00:01')).toBe('VMware');
		expect(lookupVendor('bc:24:11:00:00:01')).toBe('Proxmox');
	});

	it('returns undefined for unknown or malformed OUIs', () => {
		expect(lookupVendor('E8:00:00:00:00:01')).toBeUndefined();
		expect(lookupVendor('00:00:00:00:00:00')).toBeUndefined();
		expect(lookupVendor('not-a-mac')).toBeUndefined();
		expect(lookupVendor('')).toBeUndefined();
	});

	it('identifies locally administered / randomized MACs', () => {
		expect(isLocallyAdministeredMac('02:00:00:00:00:01')).toBe(true);
		expect(isLocallyAdministeredMac('52:54:00:12:34:56')).toBe(true);
		expect(isLocallyAdministeredMac('da:a1:19:00:00:01')).toBe(true);
		expect(isLocallyAdministeredMac('3c:22:fb:8a:11:01')).toBe(false);
		expect(isLocallyAdministeredMac('not-a-mac')).toBe(false);
		expect(RANDOMIZED_VENDOR).toBe('Randomized / private');
		expect(lookupVendor('02:00:00:00:00:01')).toBe(RANDOMIZED_VENDOR);
		expect(lookupVendor('52:54:00:12:34:56')).toBe('Randomized / private');
		expect(lookupVendor('DA:A1:19:00:00:01')).toBe('Randomized / private');
	});

	it('supports shortened OUI prefixes in lookupVendor', () => {
		expect(lookupVendor('3c:22:fb')).toBe('Apple');
		expect(lookupVendor('3c-22-fb')).toBe('Apple');
		expect(lookupVendor('00-eb-d8')).toBe('Mercusys');
	});
});
