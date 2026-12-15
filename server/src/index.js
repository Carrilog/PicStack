import path from 'node:path';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { getLanAddresses } from './utils/network.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '../..');
const dataDir = process.env.PICSTACK_DATA_DIR || path.join(projectRoot, 'data');
const webDistDir = path.join(projectRoot, 'web', 'dist');
const port = Number(process.env.PORT || 41600);
const host = process.env.HOST || '0.0.0.0';

const { app } = createApp({ dataDir, webDistDir, port });

app.listen(port, host, () => {
  const lan = getLanAddresses();
  console.log('');
  console.log('  ╔══════════════════════════════════════════════════╗');
  console.log('  ║  PicStack (叠图) Server Running                  ║');
  console.log(`  ║  Local:  http://127.0.0.1:${port}                  ║`);
  if (lan[0]) {
    console.log(`  ║  LAN:    http://${lan[0].address}:${port}          ║`);
  }
  console.log(`  ║  Data:   ${dataDir}`);
  console.log('  ╚══════════════════════════════════════════════════╝');
  console.log('');
});
