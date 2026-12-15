import os from 'node:os';
import QRCode from 'qrcode';

export function getLanAddresses() {
  const ifaces = os.networkInterfaces();
  const list = [];
  for (const [name, entries] of Object.entries(ifaces)) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        list.push({
          iface: name,
          address: entry.address,
          priority: name === 'en0' ? 0 : name.startsWith('en') ? 1 : 2,
        });
      }
    }
  }
  list.sort((a, b) => a.priority - b.priority || a.iface.localeCompare(b.iface));
  return list;
}

export async function generateQrDataUrl(text) {
  return QRCode.toDataURL(text, {
    margin: 2,
    width: 280,
    color: {
      dark: '#111318',
      light: '#FFFFFF',
    },
  });
}
