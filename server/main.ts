import { loadConfig } from './config.js';
import { buildApp } from './app.js';

const config = loadConfig();
const app = await buildApp({ dataDir: config.dataDir });
await app.listen({ host: '0.0.0.0', port: config.port });
