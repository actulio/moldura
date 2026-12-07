import { describe, it, expect } from 'vitest';
import { isLanAddress } from '../server/lan.js';

describe('isLanAddress', () => {
  it.each([
    '192.168.1.5',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.1',
    '127.0.0.1',
    '169.254.3.4',
    '::1',
    'fe80::1',
    'fd12::1',
    'fc00::5',
    '::ffff:192.168.0.2',
    '::ffff:127.0.0.1',
    'fe80::1%en0',
  ])('accepts %s', (ip) => expect(isLanAddress(ip)).toBe(true));

  it.each(['8.8.8.8', '172.32.0.1', '172.15.0.1', '2001:4860::1', '::ffff:8.8.8.8', '', 'garbage', '192.168.1'])(
    'rejects %s',
    (ip) => expect(isLanAddress(ip)).toBe(false),
  );
});
