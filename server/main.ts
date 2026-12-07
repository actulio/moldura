import { loadConfig } from './config.js';
import { buildApp } from './app.js';
import { loadGeocoder } from './geo.js';

const config = loadConfig();
const geocoder = loadGeocoder(config.dataDir);
const app = await buildApp({ dataDir: config.dataDir, geocoder });
if (!geocoder) app.log.warn('No city list found — run "npm run geo:setup" to show places on photos.');
await app.listen({ host: '0.0.0.0', port: config.port });
