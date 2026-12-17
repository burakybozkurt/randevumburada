import crypto from 'node:crypto';
import { ENV } from '../config/env.js';

function getAesKey(): Buffer {
  return crypto.createHash('sha256').update(ENV.DATA_ENCRYPTION_KEY).digest();
}

/**
 * Normalizes Turkish mobile phone numbers into strict E.164 format (+905XXXXXXXXX).
 * Accepts formats such as: 0532 123 45 67, 5321234567, +905321234567, 905321234567.
 */
export function normalizeTurkishPhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  let core = '';
  if (digits.length === 10 && digits.startsWith('5')) {
    core = digits;
  } else if (digits.length === 11 && digits.startsWith('05')) {
    core = digits.slice(1);
  } else if (digits.length === 12 && digits.startsWith('905')) {
    core = digits.slice(2);
  } else {
    return null;
  }

  if (!/^5[0-9]{9}$/.test(core)) {
    return null;
  }
  return `+90${core}`;
}

export function formatPhoneDisplay(e164: string): string {
  const digits = e164.replace(/\D/g, '');
  const local = digits.startsWith('90') ? `0${digits.slice(2)}` : digits;
  if (local.length !== 11) return e164;
  return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7, 9)} ${local.slice(9, 11)}`;
}

export function maskPhone(e164: string): string {
  const digits = e164.replace(/\D/g, '');
  const local = digits.startsWith('90') ? `0${digits.slice(2)}` : digits;
  if (local.length !== 11) return '05** *** ** **';
  return `${local.slice(0, 4)} *** ** ${local.slice(9, 11)}`;
}

export function hashPhone(normalizedE164: string): string {
  return crypto
    .createHmac('sha256', ENV.DATA_HMAC_KEY)
    .update(`phone:${normalizedE164}`)
    .digest('hex');
}

export function encryptPhone(normalizedE164: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getAesKey(), iv);
  const encrypted = Buffer.concat([cipher.update(normalizedE164, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${authTag.toString('base64')}.${encrypted.toString('base64')}`;
}

export function decryptPhone(payload: string): string {
  const parts = payload.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted payload');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const encrypted = Buffer.from(dataB64, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', getAesKey(), iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

export function generateOtpCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function hashOtpCode(code: string, phoneHash: string, purpose: string): string {
  return crypto
    .createHmac('sha256', ENV.OTP_SECRET)
    .update(`${purpose}:${phoneHash}:${code}`)
    .digest('hex');
}

export function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derivedHex = crypto.scryptSync(password, salt, 64).toString('hex');
  return timingSafeHexEqual(keyHex, derivedHex);
}

export function generateRandomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function generateReferenceCode(prefix = 'RB'): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return `${prefix}-${suffix}`;
}

export interface ValidatedImage {
  ext: 'jpg' | 'png' | 'webp';
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
}

/**
 * Validates raw file bytes by magic header signature to prevent fake MIME or SVG/XSS uploads.
 */
export function detectSafeImageType(buffer: Buffer): ValidatedImage | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

export function sanitizePlainText(input: string, maxLen = 500): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}
