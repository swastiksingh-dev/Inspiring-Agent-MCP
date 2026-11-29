import { AppError } from '../types.js';

/**
 * One SSRF choke point for every user-supplied AI endpoint.
 *
 * `allowPrivate` only relaxes the private-network rule for endpoints the owner
 * explicitly enabled in Settings; it never permits credentials in a URL or a
 * non-HTTP(S) scheme. Loopback is always allowed over plain http because the
 * app itself is a localhost service.
 */

function bareHost(raw: string): string {
  return raw.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
}

/** Accept both dotted and hex IPv4-mapped IPv6 forms that the URL parser emits. */
function mappedIpv4(host: string): string | null {
  const dotted = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(host);
  if (dotted) return dotted[1];
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(host);
  if (hex) {
    const high = parseInt(hex[1], 16);
    const low = parseInt(hex[2], 16);
    return `${(high >> 8) & 255}.${high & 255}.${(low >> 8) & 255}.${low & 255}`;
  }
  const plain = /^(\d{1,3}(?:\.\d{1,3}){3})$/.exec(host);
  return plain ? plain[1] : null;
}

export function isLoopbackEndpoint(host: string): boolean {
  const bare = bareHost(host);
  if (bare === 'localhost' || bare === '::1' || bare === '0:0:0:0:0:0:0:1') return true;
  const ipv4 = mappedIpv4(bare);
  return ipv4 ? ipv4.split('.')[0] === '127' : false;
}

export function isPrivateEndpoint(host: string): boolean {
  const bare = bareHost(host);
  if (isLoopbackEndpoint(bare)) return false;
  const ipv4 = mappedIpv4(bare);
  if (ipv4) {
    const [a, b] = ipv4.split('.').map(Number);
    // Unspecified, 10/8, 127/8 (defensive), link-local, 172.16/12, 192.168/16,
    // and CGNAT 100.64/10 are all treated as non-public.
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a === 169 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  // Unique-local fc00::/7 and link-local fe80::/10, plus the unspecified address.
  return /^(fc|fd|fe[89ab])/i.test(bare) || bare === '::';
}

/** Validate a user-supplied endpoint. Never call an arbitrary internal host. */
export function assertEndpoint(raw: string, allowPrivate: boolean): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new AppError('VALIDATION_ERROR', 400, 'Enter a full endpoint URL, e.g. https://api.example.com/v1.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AppError('VALIDATION_ERROR', 400, 'Only http and https endpoints are supported.');
  }
  if (url.username || url.password) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Do not put credentials in the endpoint URL. Use the API key field.',
    );
  }
  const host = url.hostname;
  const loopback = isLoopbackEndpoint(host);
  const privateHost = isPrivateEndpoint(host);
  if (url.protocol === 'http:' && !loopback && !(allowPrivate && privateHost)) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Plain http is only allowed for local endpoints (localhost or 127.0.0.1). Use https for remote endpoints.',
    );
  }
  if (privateHost && !allowPrivate) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Private network endpoints are blocked. Enable "Allow local/private endpoint" in Settings if this is your own server.',
    );
  }
  return raw.trim().replace(/\/+$/, '');
}
