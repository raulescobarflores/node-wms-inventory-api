import fs from 'node:fs';
import path from 'node:path';
import { createContainer } from './container.js';
import { createApp } from './presentation/http/app.js';

const PORT = Number(process.env.PORT ?? 3000);
const DATABASE_PATH = process.env.DATABASE_PATH ?? './data/wms.db';
const DEFAULT_TTL = Number(process.env.RESERVATION_DEFAULT_TTL_SECONDS ?? 900);
const EXPIRY_ALERT_DAYS = Number(process.env.EXPIRY_ALERT_DAYS ?? 30);

if (DATABASE_PATH !== ':memory:') {
  fs.mkdirSync(path.dirname(DATABASE_PATH), { recursive: true });
}

const container = createContainer({
  databasePath: DATABASE_PATH,
  defaultReservationTtlSeconds: DEFAULT_TTL,
  expiryAlertDays: EXPIRY_ALERT_DAYS,
});

const app = createApp(container);

const server = app.listen(PORT, () => {
  console.log(`WMS Core API listening on http://localhost:${PORT}`);
  console.log(`Swagger UI available at http://localhost:${PORT}/docs`);
});

function shutdown(signal: string): void {
  console.log(`Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    container.close();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
