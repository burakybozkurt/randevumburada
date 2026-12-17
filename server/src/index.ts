import { ENV } from './config/env.js';
import { getDb } from './db/database.js';
import { createApp } from './app.js';

const db = getDb();
const app = createApp(db);

app.listen(ENV.PORT, '127.0.0.1', () => {
  console.log(`[RandevumBurada] Server ready on http://127.0.0.1:${ENV.PORT} (SMS: ${ENV.SMS_PROVIDER})`);
});
