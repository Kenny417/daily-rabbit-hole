// Guarded downloader shared by fetch-source and add-image. It only fetches
// public https URLs (each redirect hop is checked), never sends local data, and
// caps the size and time. Throws an Error with a readable message on failure.
import dns from 'node:dns';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';

const MAX_BYTES = 50 * 1024 * 1024;
const TIMEOUT_MS = 60_000;
const MAX_REDIRECTS = 5;
const USER_AGENT = 'DailyRabbitHole-research/1.0 (+https://dailyrabbithole.net)';

function refuse(msg) {
  throw new Error(msg);
}

// Every non-public range: loopback, private, link-local, CGNAT, multicast,
// documentation, benchmarking, reserved; IPv6 equivalents, IPv4-compatible
// (::/96) and NAT64 (64:ff9b::/96). IPv4-mapped addresses are unwrapped below.
const blocked = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 3],
]) blocked.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
  ['::', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001:db8::', 32],
  ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8],
]) blocked.addSubnet(net, bits, 'ipv6');

function isPrivate(address) {
  const family = isIP(address);
  if (family === 4) return blocked.check(address, 'ipv4');
  if (family !== 6) return true;
  // The URL parser gives the canonical form, so ::ffff:127.0.0.1 and
  // ::ffff:7f00:1 both become "::ffff:7f00:1".
  const canonical = new URL(`http://[${address}]/`).hostname.slice(1, -1);
  const mapped = canonical.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mapped) {
    const n = (parseInt(mapped[1], 16) << 16 >>> 0) + parseInt(mapped[2], 16);
    return blocked.check([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.'), 'ipv4');
  }
  return blocked.check(canonical, 'ipv6');
}

// Runs inside the connection itself, so the address that is checked is the
// address that is used (no second lookup for DNS rebinding to exploit).
function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    const bad = addresses.find((a) => isPrivate(a.address));
    if (!addresses.length || bad) {
      return callback(new Error(`refusing non-public address ${bad?.address ?? '(none)'} for ${hostname}`));
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}

function checkUrl(u) {
  let parsed;
  try {
    parsed = new URL(u);
  } catch {
    refuse(`not a valid URL: ${u}`);
  }
  if (parsed.protocol !== 'https:') refuse(`only https URLs are allowed: ${u}`);
  if (parsed.username || parsed.password) refuse('URLs with credentials are not allowed');
  // IP literals skip the lookup hook, so check them here.
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && isPrivate(host)) refuse(`refusing non-public address ${host}`);
  return parsed;
}

function get(u, signal) {
  return new Promise((resolve, reject) => {
    const req = https.get(u, { signal, lookup: safeLookup, headers: { 'user-agent': USER_AGENT }, timeout: TIMEOUT_MS }, resolve);
    req.on('timeout', () => req.destroy(new Error('timed out')));
    req.on('error', reject);
  });
}

// Returns { data: Buffer, url: final URL, type: content-type or '' }.
export async function download(url) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const explain = (what) => (e) => refuse(signal.aborted ? `gave up after ${TIMEOUT_MS / 1000}s` : `${what} failed: ${e.message}`);
  let current = url;
  let res;
  for (let hop = 0; ; hop++) {
    const parsed = checkUrl(current);
    res = await get(parsed, signal).catch(explain('request'));
    if (res.statusCode < 300 || res.statusCode >= 400) break;
    res.resume();
    const next = res.headers.location;
    if (!next) refuse(`redirect ${res.statusCode} without a location`);
    if (hop >= MAX_REDIRECTS) refuse('too many redirects');
    current = new URL(next, current).href;
  }
  try {
    if (res.statusCode !== 200) refuse(`HTTP ${res.statusCode} for ${current}`);
    if (Number(res.headers['content-length']) > MAX_BYTES) refuse(`larger than ${MAX_BYTES} bytes`);
    const chunks = [];
    let total = 0;
    await (async () => {
      for await (const chunk of res) {
        total += chunk.length;
        if (total > MAX_BYTES) break;
        chunks.push(chunk);
      }
    })().catch(explain('download'));
    if (total > MAX_BYTES) refuse(`larger than ${MAX_BYTES} bytes`);
    return { data: Buffer.concat(chunks), url: current, type: res.headers['content-type'] || '' };
  } finally {
    res.destroy(); // an unread response would keep the process alive
  }
}
