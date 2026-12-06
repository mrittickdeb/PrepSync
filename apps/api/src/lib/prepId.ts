import crypto from 'crypto';
import type { Model } from 'mongoose';

const HANDLE_CLEAN_REGEX = /[^a-z0-9_]/g;

/** Normalize a display name into a clean Discord-style handle stem (3-18 lowercase chars). */
export function normalizePrepHandle(rawName: string): string {
  const cleaned = rawName
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '_')
    .replace(HANDLE_CLEAN_REGEX, '')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
  return cleaned.length >= 3 ? cleaned : `prepper${cleaned}`;
}

/** Generate a unique Discord-style PrepSync ID (`handle#1234`) against the User collection. */
export async function generateUniquePrepId(
  UserModel: Model<any>,
  rawName: string,
  preferredHandle?: string,
): Promise<string> {
  const stem = normalizePrepHandle(preferredHandle || rawName || 'user');
  for (let attempt = 0; attempt < 15; attempt++) {
    const suffix = String(crypto.randomInt(1000, 10000));
    const candidate = `${stem}#${suffix}`;
    const exists = await UserModel.exists({ prepId: candidate });
    if (!exists) return candidate;
  }
  const fallback = `${stem}#${crypto.randomInt(10000, 99999)}`;
  return fallback;
}

/** Parse and validate a user-entered Discord-style ID (`@handle#1234`, `handle#1234`, or `handle`). */
export function parsePrepIdInput(input: string): { handle: string; tag?: string } | null {
  const cleaned = input.trim().toLowerCase().replace(/^@+/, '');
  const match = cleaned.match(/^([a-z0-9_]{3,20})(?:#(\d{4,5}))?$/);
  if (!match) return null;
  return { handle: match[1], tag: match[2] };
}
