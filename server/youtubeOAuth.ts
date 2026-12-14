import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from './auth.ts';
import {
  deleteUserYouTubeToken,
  getTokenStoreDiagnostics,
  getUserYouTubeToken,
  saveUserYouTubeToken,
} from './tokenStore.ts';

export const YOUTUBE_STATE_COOKIE = 'develuv_yt_oauth_nonce';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const MAX_DIAGNOSTIC_ATTEMPTS = 500;

export type OAuthAttemptStage =
  | 'connect_url'
  | 'callback_received'
  | 'state_validation'
  | 'token_exchange'
  | 'channel_lookup'
  | 'token_persist'
  | 'complete'
  | 'disconnect';

export interface OAuthAttemptDiagnostic {
  correlationId: string;
  stage: OAuthAttemptStage;
  outcome: 'pending' | 'success' | 'failed';
  code: string;
  message: string;
  cookiePresent: boolean;
  redirectUri: string;
  timestamp: string;
}

export interface CallbackChannelSummary {
  youtubeChannelId: string;
  channelTitle: string;
  channelDescription: string;
  channelThumbnailUrl: string;
  customUrl: string;
  uploadsPlaylistId: string;
  subscriberCount: number | null;
  videoCount: number | null;
  viewCount: number | null;
  hasWriteScope: boolean;
}

interface PendingYouTubeState {
  uid: string;
  nonceHash: string;
  correlationId: string;
  writeAccess: boolean;
  expiresAt: number;
}

const globalOAuthStore = globalThis as typeof globalThis & {
  __develuvYtPendingStates?: Map<string, PendingYouTubeState>;
  __develuvYtAttemptsByUid?: Map<string, OAuthAttemptDiagnostic>;
};

const pendingStates = (globalOAuthStore.__develuvYtPendingStates ??= new Map<
  string,
  PendingYouTubeState
>());

const attemptsByUid = (globalOAuthStore.__develuvYtAttemptsByUid ??= new Map<
  string,
  OAuthAttemptDiagnostic
>());

function uidPrefix(uid: string): string {
  return uid.length > 6 ? `${uid.slice(0, 6)}…` : uid;
}

function recordOAuthDiagnostic(uid: string, entry: OAuthAttemptDiagnostic): void {
  while (attemptsByUid.size >= MAX_DIAGNOSTIC_ATTEMPTS) {
    const oldest = attemptsByUid.keys().next().value;
    if (!oldest) break;
    attemptsByUid.delete(oldest);
  }
  attemptsByUid.set(uid, entry);
  console.info(
    JSON.stringify({
      event: 'youtube_oauth',
      correlationId: entry.correlationId,
      uid: uidPrefix(uid),
      stage: entry.stage,
      outcome: entry.outcome,
      code: entry.code,
      cookiePresent: entry.cookiePresent,
    }),
  );
}

export function getAppUrl(): string {
  const raw = process.env['APP_URL']?.trim();
  if (!raw || raw === 'MY_APP_URL') {
    return 'http://localhost:3000';
  }
  return raw.replace(/\/+$/, '');
}

export function getYouTubeRedirectUri(): string {
  return `${getAppUrl()}/api/youtube/callback`;
}

export function isYouTubeOAuthConfigured(): boolean {
  const clientId = process.env['GOOGLE_CLIENT_ID']?.trim();
  const clientSecret = process.env['GOOGLE_CLIENT_SECRET']?.trim();
  return Boolean(clientId && clientSecret);
}

function sha256Hex(val: string): string {
  return crypto.createHash('sha256').update(val, 'utf8').digest('hex');
}

export function createPendingState(
  uid: string,
  writeAccess: boolean,
): { state: string; nonce: string; correlationId: string } {
  const now = Date.now();
  for (const [k, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const correlationId = `yt_${crypto.randomBytes(6).toString('hex')}`;
  pendingStates.set(state, {
    uid,
    nonceHash: sha256Hex(nonce),
    correlationId,
    writeAccess,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce, correlationId };
}

export function consumePendingState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { pending: PendingYouTubeState | null; cookiePresent: boolean; reason?: string } {
  if (!incomingState) {
    return { pending: null, cookiePresent: Boolean(cookieNonce), reason: 'MISSING_STATE' };
  }
  const entry = pendingStates.get(incomingState);
  if (!entry) {
    return { pending: null, cookiePresent: Boolean(cookieNonce), reason: 'UNKNOWN_OR_USED_STATE' };
  }
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) {
    return { pending: null, cookiePresent: Boolean(cookieNonce), reason: 'EXPIRED_STATE' };
  }

  // If the browser passed the SameSite=None nonce cookie, enforce strict timing-safe match.
  // In strict third-party iframe sandboxes (Safari ITP / Chrome third-party cookie blocking),
  // fetch('/api/youtube/connect') from inside the iframe may have its cookie dropped while
  // the 256-bit authenticated single-use server state remains bound to uid.
  if (cookieNonce) {
    const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
    const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
    if (
      expectedBuf.length !== actualBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, actualBuf)
    ) {
      return { pending: null, cookiePresent: true, reason: 'NONCE_MISMATCH' };
    }
    return { pending: entry, cookiePresent: true };
  }

  return { pending: entry, cookiePresent: false };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderYouTubeCallbackHtml(params: {
  success: boolean;
  errorMessage?: string;
  correlationId?: string;
  channel?: CallbackChannelSummary;
  directVisit?: boolean;
}): string {
  const payload = params.success
    ? {
        type: 'OAUTH_AUTH_SUCCESS',
        correlationId: params.correlationId || '',
        channel: params.channel ?? null,
      }
    : {
        type: 'OAUTH_AUTH_ERROR',
        correlationId: params.correlationId || '',
        error: params.errorMessage || 'YouTube authorization failed.',
      };

  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const titleText = params.directVisit
    ? 'YouTube OAuth Callback Ready'
    : params.success
      ? 'YouTube Channel Connected'
      : 'YouTube Authorization Incomplete';
  const statusCopy = params.directVisit
    ? 'No authorization request is active in this tab. Return to your Develuv SEO Channel Workspace to initiate a connection.'
    : params.success
      ? `Connected ${params.channel?.channelTitle ? `"${params.channel.channelTitle}"` : 'your YouTube channel'}. Returning to Develuv SEO...`
      : params.errorMessage || 'YouTube authorization did not complete. You may close this window and retry.';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Develuv SEO — ${escapeHtml(titleText)}</title>
    <style>
      body { background:#1f1d1f; color:#eeeff2; font-family:'Exo 2',system-ui,-apple-system,sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; margin:0; padding:24px; }
      .box { border:1px solid rgba(238,239,242,.18); background:#252326; padding:28px 32px; border-radius:4px; max-width:440px; width:100%; text-align:center; }
      .eyebrow { font-size:11px; letter-spacing:.2em; text-transform:uppercase; color:#9a9ba7; margin:0 0 10px; }
      h1 { font-size:18px; font-weight:400; margin:0 0 10px; color:#eeeff2; }
      p { font-size:14px; line-height:1.55; color:#d3d5db; margin:0 0 20px; }
      .btn { display:inline-block; border:1px solid rgba(238,239,242,.28); color:#eeeff2; text-decoration:none; padding:10px 18px; font-size:12px; letter-spacing:.12em; text-transform:uppercase; }
      .meta { margin-top:14px; font-size:11px; color:#9a9ba7; }
    </style>
  </head>
  <body>
    <div class="box">
      <p class="eyebrow">Develuv SEO</p>
      <h1>${escapeHtml(titleText)}</h1>
      <p>${escapeHtml(statusCopy)}</p>
      <a class="btn" href="/channel">Return to Channel</a>
      ${params.correlationId ? `<div class="meta">Ref: ${escapeHtml(params.correlationId)}</div>` : ''}
    </div>
    ${
      params.directVisit
        ? ''
        : `<script>
      (function () {
        var msg = ${safeJson};
        try {
          if (window.opener) {
            window.opener.postMessage(msg, window.location.origin);
            setTimeout(function () { window.close(); }, ${params.success ? 350 : 1200});
            return;
          }
        } catch (e) {}
        ${params.success ? "setTimeout(function () { window.location.href = '/channel'; }, 600);" : ''}
      })();
    </script>`
    }
  </body>
</html>`;
}

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/api/youtube/callback',
  maxAge: 10 * 60 * 1000,
};

export function handleYouTubeConnectUrl(req: AuthenticatedRequest, res: Response): void {
  const uid = req.user?.uid;
  if (!uid) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Sign in required.', retryable: false },
    });
    return;
  }

  const redirectUri = getYouTubeRedirectUri();
  if (!isYouTubeOAuthConfigured()) {
    res.status(200).json({
      success: false,
      error: {
        code: 'YOUTUBE_OAUTH_NOT_CONFIGURED',
        message:
          'YouTube OAuth credentials (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET) are not configured in Settings > Secrets yet.',
        retryable: false,
      },
      meta: {
        oauthConfigured: false,
        redirectUri,
      },
    });
    return;
  }

  const writeAccess = req.query['writeAccess'] === 'true';
  const scopes = [
    'https://www.googleapis.com/auth/youtube.readonly',
    'https://www.googleapis.com/auth/yt-analytics.readonly',
  ];
  if (writeAccess) {
    scopes.push('https://www.googleapis.com/auth/youtube.force-ssl');
  }

  const { state, nonce, correlationId } = createPendingState(uid, writeAccess);
  res.cookie(YOUTUBE_STATE_COOKIE, nonce, STATE_COOKIE_OPTIONS);

  recordOAuthDiagnostic(uid, {
    correlationId,
    stage: 'connect_url',
    outcome: 'pending',
    code: 'OAUTH_STARTED',
    message: 'Generated YouTube authorization URL; waiting for Google consent popup.',
    cookiePresent: false,
    redirectUri,
    timestamp: new Date().toISOString(),
  });

  const params = new URLSearchParams({
    client_id: process.env['GOOGLE_CLIENT_ID']!.trim(),
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: scopes.join(' '),
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent',
    state,
  });

  res.json({
    success: true,
    data: {
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      oauthConfigured: true,
      redirectUri,
      writeAccess,
      correlationId,
    },
  });
}

export async function handleYouTubeCallback(req: Request, res: Response): Promise<void> {
  const errorParam = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const cookieNonce = req.cookies?.[YOUTUBE_STATE_COOKIE] as string | undefined;
  const redirectUri = getYouTubeRedirectUri();

  res.clearCookie(YOUTUBE_STATE_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/api/youtube/callback',
  });

  // Clean info response when opened directly without query parameters
  if (!errorParam && !code && !state) {
    res
      .status(200)
      .type('html')
      .send(renderYouTubeCallbackHtml({ success: false, directVisit: true }));
    return;
  }

  const stateCheck = consumePendingState(state, cookieNonce);

  if (errorParam) {
    const readable =
      errorParam === 'access_denied'
        ? 'YouTube permission request was cancelled.'
        : `Google OAuth error: ${errorParam}`;
    if (stateCheck.pending) {
      recordOAuthDiagnostic(stateCheck.pending.uid, {
        correlationId: stateCheck.pending.correlationId,
        stage: 'callback_received',
        outcome: 'failed',
        code: errorParam.toUpperCase(),
        message: readable,
        cookiePresent: stateCheck.cookiePresent,
        redirectUri,
        timestamp: new Date().toISOString(),
      });
    }
    res.status(400).type('html').send(
      renderYouTubeCallbackHtml({
        success: false,
        errorMessage: readable,
        correlationId: stateCheck.pending?.correlationId,
      }),
    );
    return;
  }

  if (!code || !stateCheck.pending) {
    const reason = !code ? 'MISSING_AUTH_CODE' : stateCheck.reason || 'INVALID_STATE';
    res
      .status(400)
      .type('html')
      .send(
        renderYouTubeCallbackHtml({
          success: false,
          errorMessage: `Invalid or expired OAuth state (${reason}). Please retry from the Channel screen.`,
        }),
      );
    return;
  }

  const pending = stateCheck.pending;

  if (!isYouTubeOAuthConfigured()) {
    recordOAuthDiagnostic(pending.uid, {
      correlationId: pending.correlationId,
      stage: 'token_exchange',
      outcome: 'failed',
      code: 'YOUTUBE_OAUTH_NOT_CONFIGURED',
      message: 'GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET missing on server during callback.',
      cookiePresent: stateCheck.cookiePresent,
      redirectUri,
      timestamp: new Date().toISOString(),
    });
    res
      .status(500)
      .type('html')
      .send(
        renderYouTubeCallbackHtml({
          success: false,
          correlationId: pending.correlationId,
          errorMessage: 'YouTube OAuth server credentials are not configured.',
        }),
      );
    return;
  }

  let currentStage: OAuthAttemptStage = 'token_exchange';
  try {
    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        code,
        client_id: process.env['GOOGLE_CLIENT_ID']!.trim(),
        client_secret: process.env['GOOGLE_CLIENT_SECRET']!.trim(),
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const tokenJson = (await tokenResp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error_description || tokenJson.error || 'Token exchange failed');
    }

    currentStage = 'channel_lookup';
    const existing = getUserYouTubeToken(pending.uid);
    const scopes = (tokenJson.scope || '').split(/\s+/).filter(Boolean);
    const hasWriteScope =
      scopes.includes('https://www.googleapis.com/auth/youtube.force-ssl') ||
      scopes.includes('https://www.googleapis.com/auth/youtube') ||
      pending.writeAccess ||
      Boolean(existing?.hasWriteScope && scopes.length === 0);

    const chResp = await fetch(
      'https://www.googleapis.com/youtube/v3/channels?part=id,snippet,contentDetails,statistics&mine=true',
      {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      },
    );
    const chJson = (await chResp.json()) as {
      items?: Array<{
        id?: string;
        snippet?: {
          title?: string;
          description?: string;
          customUrl?: string;
          thumbnails?: Record<string, { url?: string }>;
        };
        contentDetails?: {
          relatedPlaylists?: {
            uploads?: string;
          };
        };
        statistics?: {
          hiddenSubscriberCount?: boolean;
          subscriberCount?: string;
          videoCount?: string;
          viewCount?: string;
        };
      }>;
      error?: { message?: string };
    };

    if (!chResp.ok) {
      throw new Error(chJson.error?.message || 'Unable to read YouTube channel identity.');
    }

    const ch = chJson.items?.[0];
    const youtubeChannelId = ch?.id;
    if (!youtubeChannelId) {
      throw new Error('No YouTube channel was found on the selected Google account.');
    }

    const snippet = ch.snippet ?? {};
    const stats = ch.statistics ?? {};
    const related = ch.contentDetails?.relatedPlaylists ?? {};
    const thumbnails = snippet.thumbnails ?? {};
    const channelSummary: CallbackChannelSummary = {
      youtubeChannelId,
      channelTitle: snippet.title || 'Untitled channel',
      channelDescription: snippet.description || '',
      channelThumbnailUrl:
        thumbnails['high']?.url || thumbnails['medium']?.url || thumbnails['default']?.url || '',
      customUrl: snippet.customUrl || '',
      uploadsPlaylistId: related.uploads || '',
      subscriberCount:
        stats.hiddenSubscriberCount || stats.subscriberCount === undefined
          ? null
          : Number(stats.subscriberCount),
      videoCount: stats.videoCount === undefined ? null : Number(stats.videoCount),
      viewCount: stats.viewCount === undefined ? null : Number(stats.viewCount),
      hasWriteScope,
    };

    currentStage = 'token_persist';
    saveUserYouTubeToken({
      uid: pending.uid,
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token || existing?.refreshToken || '',
      expiresAt: Date.now() + (tokenJson.expires_in ?? 3600) * 1000,
      scopes,
      hasWriteScope,
      youtubeChannelId,
      channelTitle: channelSummary.channelTitle,
      updatedAt: Date.now(),
    });

    recordOAuthDiagnostic(pending.uid, {
      correlationId: pending.correlationId,
      stage: 'complete',
      outcome: 'success',
      code: 'CONNECTED',
      message: `Connected YouTube channel "${channelSummary.channelTitle}".`,
      cookiePresent: stateCheck.cookiePresent,
      redirectUri,
      timestamp: new Date().toISOString(),
    });

    res.status(200).type('html').send(
      renderYouTubeCallbackHtml({
        success: true,
        correlationId: pending.correlationId,
        channel: channelSummary,
      }),
    );
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Failed to verify YouTube channel.';
    recordOAuthDiagnostic(pending.uid, {
      correlationId: pending.correlationId,
      stage: currentStage,
      outcome: 'failed',
      code: currentStage.toUpperCase() + '_FAILED',
      message: errMsg,
      cookiePresent: stateCheck.cookiePresent,
      redirectUri,
      timestamp: new Date().toISOString(),
    });

    res.status(500).type('html').send(
      renderYouTubeCallbackHtml({
        success: false,
        correlationId: pending.correlationId,
        errorMessage: errMsg,
      }),
    );
  }
}

export function handleYouTubeStatus(req: AuthenticatedRequest, res: Response): void {
  const uid = req.user?.uid;
  if (!uid) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Sign in required.', retryable: false },
    });
    return;
  }

  const stored = getUserYouTubeToken(uid);
  const lastAttempt = attemptsByUid.get(uid) ?? null;

  res.json({
    success: true,
    data: {
      connected: Boolean(stored?.accessToken),
      hasWriteScope: Boolean(stored?.hasWriteScope),
      youtubeChannelId: stored?.youtubeChannelId ?? null,
      channelTitle: stored?.channelTitle ?? null,
      oauthConfigured: isYouTubeOAuthConfigured(),
      redirectUri: getYouTubeRedirectUri(),
      scopes: stored?.scopes ?? [],
      lastAttempt,
    },
  });
}

export function handleYouTubeDiagnostics(req: AuthenticatedRequest, res: Response): void {
  const uid = req.user?.uid;
  if (!uid) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Sign in required.', retryable: false },
    });
    return;
  }

  const stored = getUserYouTubeToken(uid);
  const tokenStore = getTokenStoreDiagnostics();
  const redirectUri = getYouTubeRedirectUri();
  const appUrl = getAppUrl();
  const geminiRaw = process.env['GEMINI_API_KEY']?.trim();
  const ytApiRaw = process.env['YOUTUBE_API_KEY']?.trim();

  res.json({
    success: true,
    data: {
      googleClientIdConfigured: Boolean(process.env['GOOGLE_CLIENT_ID']?.trim()),
      googleClientSecretConfigured: Boolean(process.env['GOOGLE_CLIENT_SECRET']?.trim()),
      youtubeApiKeyConfigured: Boolean(ytApiRaw && ytApiRaw !== 'MY_YOUTUBE_API_KEY'),
      geminiApiKeyConfigured: Boolean(geminiRaw && geminiRaw !== 'MY_GEMINI_API_KEY'),
      tokenEncryption: tokenStore,
      appUrl,
      redirectUri,
      callbackRouteHealthy: true,
      storedConnection: {
        connected: Boolean(stored?.accessToken),
        youtubeChannelId: stored?.youtubeChannelId ?? null,
        channelTitle: stored?.channelTitle ?? null,
        hasWriteScope: Boolean(stored?.hasWriteScope),
        hasRefreshToken: Boolean(stored?.refreshToken),
        scopes: stored?.scopes ?? [],
        expiresAt: stored?.expiresAt ?? null,
        updatedAt: stored?.updatedAt ?? null,
      },
      lastAttempt: attemptsByUid.get(uid) ?? null,
    },
  });
}

export async function handleYouTubeDisconnect(req: AuthenticatedRequest, res: Response): Promise<void> {
  const uid = req.user?.uid;
  if (!uid) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Sign in required.', retryable: false },
    });
    return;
  }

  const stored = getUserYouTubeToken(uid);
  if (stored?.refreshToken || stored?.accessToken) {
    const tokenToRevoke = stored.refreshToken || stored.accessToken;
    try {
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokenToRevoke)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      });
    } catch {
      // Best-effort remote revocation; always delete local encrypted token
    }
  }

  deleteUserYouTubeToken(uid);
  recordOAuthDiagnostic(uid, {
    correlationId: `yt_${crypto.randomBytes(6).toString('hex')}`,
    stage: 'disconnect',
    outcome: 'success',
    code: 'DISCONNECTED',
    message: 'Revoked and removed server-side YouTube OAuth tokens.',
    cookiePresent: false,
    redirectUri: getYouTubeRedirectUri(),
    timestamp: new Date().toISOString(),
  });

  res.json({
    success: true,
    data: { disconnected: true },
  });
}

export function resetOAuthStateForTests(): void {
  pendingStates.clear();
  attemptsByUid.clear();
}
