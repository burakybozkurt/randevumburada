import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function findProjectRoot(startDir: string): string {
  let current = startDir;
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(current, 'package.json'))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.resolve(startDir, '..', '..', '..');
}

export const PROJECT_ROOT = findProjectRoot(__dirname);
export const DATA_DIR = path.join(PROJECT_ROOT, 'data');
export const UPLOADS_DIR = path.join(PROJECT_ROOT, 'uploads');

function loadDotEnv(): void {
  const envPath = path.join(PROJECT_ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

interface LocalSecrets {
  dataEncryptionKey: string;
  dataHmacKey: string;
  otpSecret: string;
}

function getOrCreateSecrets(): LocalSecrets {
  const envEnc = process.env.DATA_ENCRYPTION_KEY?.trim();
  const envHmac = process.env.DATA_HMAC_KEY?.trim();
  const envOtp = process.env.OTP_SECRET?.trim();

  if (envEnc && envHmac && envOtp) {
    return {
      dataEncryptionKey: envEnc,
      dataHmacKey: envHmac,
      otpSecret: envOtp,
    };
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'CRITICAL SECURITY ERROR: DATA_ENCRYPTION_KEY, DATA_HMAC_KEY, and OTP_SECRET must be set in production.'
    );
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const secretsFile = path.join(DATA_DIR, '.secrets.json');
  if (fs.existsSync(secretsFile)) {
    const parsed = JSON.parse(fs.readFileSync(secretsFile, 'utf8')) as Partial<LocalSecrets>;
    if (parsed.dataEncryptionKey && parsed.dataHmacKey && parsed.otpSecret) {
      return {
        dataEncryptionKey: envEnc || parsed.dataEncryptionKey,
        dataHmacKey: envHmac || parsed.dataHmacKey,
        otpSecret: envOtp || parsed.otpSecret,
      };
    }
  }

  const generated: LocalSecrets = {
    dataEncryptionKey: envEnc || crypto.randomBytes(32).toString('hex'),
    dataHmacKey: envHmac || crypto.randomBytes(32).toString('hex'),
    otpSecret: envOtp || crypto.randomBytes(32).toString('hex'),
  };
  fs.writeFileSync(secretsFile, JSON.stringify(generated, null, 2), { mode: 0o600 });
  return generated;
}

const secrets = getOrCreateSecrets();

export const ENV = {
  PORT: Number(process.env.PORT || 3001),
  NODE_ENV: process.env.NODE_ENV || 'development',
  IS_PROD: process.env.NODE_ENV === 'production',
  APP_ORIGIN: process.env.APP_ORIGIN || 'http://localhost:5173',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'AtelierAdmin2026!',
  DATA_ENCRYPTION_KEY: secrets.dataEncryptionKey,
  DATA_HMAC_KEY: secrets.dataHmacKey,
  OTP_SECRET: secrets.otpSecret,
  SMS_PROVIDER: (process.env.SMS_PROVIDER || 'mock').toLowerCase() as
    | 'mock'
    | 'netgsm'
    | 'iletimerkezi'
    | 'twilio',
  DEFAULT_PRESET: (process.env.DEFAULT_PRESET === 'nail' ? 'nail' : 'barber') as 'barber' | 'nail',
  DB_PATH: process.env.DB_PATH || path.join(DATA_DIR, 'randevumburada.db'),
  NETGSM_USERCODE: process.env.NETGSM_USERCODE || '',
  NETGSM_PASSWORD: process.env.NETGSM_PASSWORD || '',
  NETGSM_MSGHEADER: process.env.NETGSM_MSGHEADER || '',
  ILETIMERKEZI_API_KEY: process.env.ILETIMERKEZI_API_KEY || '',
  ILETIMERKEZI_API_HASH: process.env.ILETIMERKEZI_API_HASH || '',
  ILETIMERKEZI_SENDER: process.env.ILETIMERKEZI_SENDER || '',
  TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID || '',
  TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN || '',
  TWILIO_FROM_NUMBER: process.env.TWILIO_FROM_NUMBER || '',
};
