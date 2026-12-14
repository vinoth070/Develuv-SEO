import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface StoredYouTubeToken {
  uid: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scopes: string[];
  hasWriteScope: boolean;
  youtubeChannelId?: string;
  channelTitle?: string;
  updatedAt: number;
}

interface EncryptedEnvelope {
  iv: string;
  tag: string;
  ciphertext: string;
}

export type EncryptionKeyMode = 'env_hex' | 'env_base64' | 'env_sha256' | 'ephemeral_preview';

export interface TokenStoreDiagnostics {
  configured: boolean;
  keyMode: EncryptionKeyMode;
  diskFileExists: boolean;
  unreadableOnBootCount: number;
}

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), '.data');

const globalTokenStore = globalThis as typeof globalThis & {
  __develuvEncryptionKey?: Buffer;
  __develuvEncryptionKeyMode?: EncryptionKeyMode;
  __develuvEncryptionSource?: string;
  __develuvTokenCache?: Map<string, StoredYouTubeToken>;
  __develuvUnreadableEnvelopes?: Map<string, EncryptedEnvelope>;
  __develuvTokenStoreDir?: string;
};

function getDataDir(): string {
  return globalTokenStore.__develuvTokenStoreDir || DEFAULT_DATA_DIR;
}

function getStoreFile(): string {
  return path.join(getDataDir(), 'yt-tokens.enc.json');
}

export function resolveEncryptionKey(): { key: Buffer; mode: EncryptionKeyMode } {
  const rawSecret = process.env['TOKEN_ENCRYPTION_KEY']?.trim() || '';

  if (
    globalTokenStore.__develuvEncryptionKey &&
    globalTokenStore.__develuvEncryptionKeyMode &&
    globalTokenStore.__develuvEncryptionSource === rawSecret
  ) {
    return {
      key: globalTokenStore.__develuvEncryptionKey,
      mode: globalTokenStore.__develuvEncryptionKeyMode,
    };
  }

  let key: Buffer;
  let mode: EncryptionKeyMode;

  if (/^[0-9a-fA-F]{64}$/.test(rawSecret)) {
    key = Buffer.from(rawSecret, 'hex');
    mode = 'env_hex';
  } else if (rawSecret.length >= 32) {
    const maybeB64 = Buffer.from(rawSecret, 'base64');
    if (maybeB64.length === 32 && maybeB64.toString('base64').replace(/=+$/, '') === rawSecret.replace(/=+$/, '')) {
      key = maybeB64;
      mode = 'env_base64';
    } else {
      key = crypto.createHash('sha256').update(rawSecret, 'utf8').digest();
      mode = 'env_sha256';
    }
  } else if (rawSecret.length >= 16) {
    key = crypto.createHash('sha256').update(rawSecret, 'utf8').digest();
    mode = 'env_sha256';
  } else {
    key = crypto.randomBytes(32);
    mode = 'ephemeral_preview';
  }

  globalTokenStore.__develuvEncryptionKey = key;
  globalTokenStore.__develuvEncryptionKeyMode = mode;
  globalTokenStore.__develuvEncryptionSource = rawSecret;
  return { key, mode };
}

function getCache(): Map<string, StoredYouTubeToken> {
  if (!globalTokenStore.__develuvTokenCache) {
    globalTokenStore.__develuvTokenCache = new Map<string, StoredYouTubeToken>();
    globalTokenStore.__develuvUnreadableEnvelopes = new Map<string, EncryptedEnvelope>();
    loadFromDisk(
      globalTokenStore.__develuvTokenCache,
      globalTokenStore.__develuvUnreadableEnvelopes,
    );
  }
  return globalTokenStore.__develuvTokenCache;
}

function encryptPayload(plaintext: string): EncryptedEnvelope {
  const { key } = resolveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

function decryptPayload(envelope: EncryptedEnvelope): string | null {
  try {
    const { key } = resolveEncryptionKey();
    const iv = Buffer.from(envelope.iv, 'base64');
    const tag = Buffer.from(envelope.tag, 'base64');
    const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

function loadFromDisk(
  target: Map<string, StoredYouTubeToken>,
  unreadable: Map<string, EncryptedEnvelope>,
): void {
  const storeFile = getStoreFile();
  try {
    if (!fs.existsSync(storeFile)) return;
    const raw = fs.readFileSync(storeFile, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, EncryptedEnvelope>;
    for (const [uid, envelope] of Object.entries(parsed)) {
      const json = decryptPayload(envelope);
      if (!json) {
        unreadable.set(uid, envelope);
        continue;
      }
      const entry = JSON.parse(json) as StoredYouTubeToken;
      if (entry && entry.uid === uid && entry.accessToken) {
        target.set(uid, entry);
      }
    }
  } catch {
    // Preserve unreadable file cleanly without crashing startup
  }
}

function persistToDisk(cache: Map<string, StoredYouTubeToken>): void {
  const dataDir = getDataDir();
  const storeFile = getStoreFile();
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    }
    const serialized: Record<string, EncryptedEnvelope> = {};
    // Preserve any existing unreadable entries belonging to rotated keys so they are not wiped
    const unreadable = globalTokenStore.__develuvUnreadableEnvelopes;
    if (unreadable) {
      for (const [uid, env] of unreadable.entries()) {
        if (!cache.has(uid)) {
          serialized[uid] = env;
        }
      }
    }
    for (const [uid, token] of cache.entries()) {
      serialized[uid] = encryptPayload(JSON.stringify(token));
    }
    fs.writeFileSync(storeFile, JSON.stringify(serialized), { encoding: 'utf8', mode: 0o600 });
  } catch (error) {
    console.error('Failed to persist encrypted YouTube token store:', error);
  }
}

export function saveUserYouTubeToken(token: StoredYouTubeToken): void {
  const cache = getCache();
  globalTokenStore.__develuvUnreadableEnvelopes?.delete(token.uid);
  cache.set(token.uid, token);
  persistToDisk(cache);
}

export function getUserYouTubeToken(uid: string): StoredYouTubeToken | null {
  const cache = getCache();
  return cache.get(uid) ?? null;
}

export function deleteUserYouTubeToken(uid: string): void {
  const cache = getCache();
  globalTokenStore.__develuvUnreadableEnvelopes?.delete(uid);
  cache.delete(uid);
  persistToDisk(cache);
}

export function listConnectedTokenUserIds(): string[] {
  const cache = getCache();
  return Array.from(cache.keys());
}

export function getTokenStoreDiagnostics(): TokenStoreDiagnostics {
  getCache();
  const { mode } = resolveEncryptionKey();
  return {
    configured: mode !== 'ephemeral_preview',
    keyMode: mode,
    diskFileExists: fs.existsSync(getStoreFile()),
    unreadableOnBootCount: globalTokenStore.__develuvUnreadableEnvelopes?.size ?? 0,
  };
}

export function resetTokenStoreForTests(customDir?: string): void {
  globalTokenStore.__develuvTokenStoreDir = customDir;
  globalTokenStore.__develuvTokenCache = undefined;
  globalTokenStore.__develuvUnreadableEnvelopes = undefined;
  globalTokenStore.__develuvEncryptionKey = undefined;
  globalTokenStore.__develuvEncryptionKeyMode = undefined;
  globalTokenStore.__develuvEncryptionSource = undefined;
}
