import os from 'node:os';

const VIRTUAL = /vethernet|virtualbox|vmware|vmnet|docker|br-|veth|wsl|hyper-v|tailscale|zerotier|utun|tun|tap|loopback/i;

/** The address phones on the same Wi-Fi can most likely reach. */
export function lanAddress(interfaces = os.networkInterfaces()) {
  const found = [];
  for (const [name, addresses] of Object.entries(interfaces)) {
    for (const item of addresses || []) {
      if (item.internal || (item.family !== 'IPv4' && item.family !== 4) || item.address.startsWith('169.254.')) continue;
      let score = 0;
      if (item.address.startsWith('192.168.')) score = 3;
      else if (item.address.startsWith('10.')) score = 2;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(item.address)) score = 1;
      if (VIRTUAL.test(name)) score -= 10;
      found.push({ address: item.address, score });
    }
  }
  return found.sort((a, b) => b.score - a.score)[0]?.address || '';
}

/** The address to put in the pairing QR code, given how the Holobox itself opened the app. */
export function phoneOrigin(displayOrigin, config) {
  if (config.publicUrl) return config.publicUrl.replace(/\/+$/, '');
  try {
    const url = new URL(displayOrigin);
    if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
      const address = lanAddress();
      if (address) url.hostname = address;
    }
    return url.origin;
  } catch {
    return `http://${lanAddress() || 'localhost'}:${config.port}`;
  }
}
