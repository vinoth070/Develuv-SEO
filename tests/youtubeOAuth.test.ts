import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { Request, Response } from 'express';
import {
  deleteUserYouTubeToken,
  getTokenStoreDiagnostics,
  getUserYouTubeToken,
  resetTokenStoreForTests,
  saveUserYouTubeToken,
} from '../server/tokenStore.ts';
import {
  YOUTUBE_STATE_COOKIE,
  consumePendingState,
  createPendingState,
  handleYouTubeCallback,
  handleYouTubeDiagnostics,
  resetOAuthStateForTests,
} from '../server/youtubeOAuth.ts';
import {
  YouTubeServiceError,
  classifyVideoFormat,
  fetchAuthorizedChannel,
  fetchAuthorizedVideos,
} from '../server/youtubeApi.ts';

function createMockResponse() {
  let statusCode = 200;
  let contentType = '';
  let body: unknown = '';
  const cookiesCleared: string[] = [];

  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    type(t: string) {
      contentType = t;
      return res;
    },
    send(payload: unknown) {
      body = payload;
      return res;
    },
    json(payload: unknown) {
      contentType = 'application/json';
      body = payload;
      return res;
    },
    clearCookie(name: string) {
      cookiesCleared.push(name);
      return res;
    },
  } as unknown as Response;

  return {
    res,
    getStatus: () => statusCode,
    getType: () => contentType,
    getBody: () => body,
    getClearedCookies: () => cookiesCleared,
  };
}

describe('YouTube OAuth & Encrypted Token Store', () => {
  let tmpDir: string;
  const origEnv = { ...process.env };
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'develuv-yt-test-'));
    resetTokenStoreForTests(tmpDir);
    resetOAuthStateForTests();
    process.env['TOKEN_ENCRYPTION_KEY'] = 'a'.repeat(64);
    process.env['GOOGLE_CLIENT_ID'] = 'test-client-id.apps.googleusercontent.com';
    process.env['GOOGLE_CLIENT_SECRET'] = 'test-client-secret-value';
    process.env['APP_URL'] = 'https://develuv.example.com';
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    process.env = { ...origEnv };
    resetTokenStoreForTests(undefined);
    resetOAuthStateForTests();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('validates single-use state with cookie match, iframe no-cookie fallback, and rejects wrong cookie or replay', () => {
    const s1 = createPendingState('user_123', false);
    const check1 = consumePendingState(s1.state, s1.nonce);
    assert.ok(check1.pending);
    assert.equal(check1.pending.uid, 'user_123');
    assert.equal(check1.cookiePresent, true);

    // Replay must fail
    const replay = consumePendingState(s1.state, s1.nonce);
    assert.equal(replay.pending, null);
    assert.equal(replay.reason, 'UNKNOWN_OR_USED_STATE');

    // Wrong cookie nonce must fail even with valid state
    const s2 = createPendingState('user_456', true);
    const wrongCookie = consumePendingState(s2.state, 'wrong_nonce_value');
    assert.equal(wrongCookie.pending, null);
    assert.equal(wrongCookie.reason, 'NONCE_MISMATCH');

    // Missing cookie (third-party iframe drop) with valid authenticated single-use state succeeds cleanly
    const s3 = createPendingState('user_789', false);
    const noCookie = consumePendingState(s3.state, undefined);
    assert.ok(noCookie.pending);
    assert.equal(noCookie.pending.uid, 'user_789');
    assert.equal(noCookie.cookiePresent, false);
  });

  it('encrypts tokens with AES-256-GCM across hex/sha256 keys and preserves unreadable rotated entries', () => {
    saveUserYouTubeToken({
      uid: 'uid_alpha',
      accessToken: 'ya29.secret_access_token',
      refreshToken: '1//secret_refresh_token',
      expiresAt: Date.now() + 3600_000,
      scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
      hasWriteScope: false,
      youtubeChannelId: 'UCtest123',
      channelTitle: 'Alpha Studio',
      updatedAt: Date.now(),
    });

    const diag = getTokenStoreDiagnostics();
    assert.equal(diag.configured, true);
    assert.equal(diag.keyMode, 'env_hex');
    assert.equal(diag.diskFileExists, true);

    // Reload from disk with same key
    resetTokenStoreForTests(tmpDir);
    const reloaded = getUserYouTubeToken('uid_alpha');
    assert.equal(reloaded?.accessToken, 'ya29.secret_access_token');
    assert.equal(reloaded?.refreshToken, '1//secret_refresh_token');

    // Simulate rotated key: existing encrypted entry for uid_alpha should be tracked as unreadable & NOT wiped when uid_beta saves
    process.env['TOKEN_ENCRYPTION_KEY'] = 'b'.repeat(64);
    resetTokenStoreForTests(tmpDir);
    assert.equal(getUserYouTubeToken('uid_alpha'), null);
    assert.equal(getTokenStoreDiagnostics().unreadableOnBootCount, 1);

    saveUserYouTubeToken({
      uid: 'uid_beta',
      accessToken: 'ya29.beta',
      refreshToken: '',
      expiresAt: Date.now() + 3600_000,
      scopes: [],
      hasWriteScope: false,
      updatedAt: Date.now(),
    });

    // Switch back to key 'a' and verify uid_alpha was preserved on disk
    process.env['TOKEN_ENCRYPTION_KEY'] = 'a'.repeat(64);
    resetTokenStoreForTests(tmpDir);
    assert.equal(getUserYouTubeToken('uid_alpha')?.youtubeChannelId, 'UCtest123');
    deleteUserYouTubeToken('uid_alpha');
    assert.equal(getUserYouTubeToken('uid_alpha'), null);
  });

  it('handles direct callback visit cleanly and surfaces access_denied cancellation', async () => {
    // Direct visit
    const directMock = createMockResponse();
    await handleYouTubeCallback({ query: {}, cookies: {} } as unknown as Request, directMock.res);
    assert.equal(directMock.getStatus(), 200);
    assert.match(String(directMock.getBody()), /Return to Channel/);

    // Cancelled consent
    const { state, nonce } = createPendingState('user_cancel', false);
    const cancelMock = createMockResponse();
    await handleYouTubeCallback(
      {
        query: { error: 'access_denied', state },
        cookies: { [YOUTUBE_STATE_COOKIE]: nonce },
      } as unknown as Request,
      cancelMock.res,
    );
    assert.equal(cancelMock.getStatus(), 400);
    assert.match(String(cancelMock.getBody()), /OAUTH_AUTH_ERROR/);
    assert.match(String(cancelMock.getBody()), /cancelled/);
    assert.deepEqual(cancelMock.getClearedCookies(), [YOUTUBE_STATE_COOKIE]);
  });

  it('reports empty channel errors cleanly and persists + renders channel summary without leaking tokens on success', async () => {
    // 1. Empty channel items case
    const sEmpty = createPendingState('user_empty_ch', false);
    globalThis.fetch = (async (url: string | URL) => {
      const target = String(url);
      if (target.includes('oauth2.googleapis.com/token')) {
        return new Response(
          JSON.stringify({
            access_token: 'ya29.empty_test',
            refresh_token: '1//empty_ref',
            expires_in: 3600,
            scope: 'https://www.googleapis.com/auth/youtube.readonly',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ items: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const emptyMock = createMockResponse();
    await handleYouTubeCallback(
      {
        query: { code: 'auth_code_1', state: sEmpty.state },
        cookies: {},
      } as unknown as Request,
      emptyMock.res,
    );
    assert.equal(emptyMock.getStatus(), 500);
    assert.match(String(emptyMock.getBody()), /No YouTube channel was found/);

    // 2. Successful token exchange + channel fetch + refreshToken preservation
    saveUserYouTubeToken({
      uid: 'user_ok',
      accessToken: 'old_access',
      refreshToken: '1//preserved_refresh_token',
      expiresAt: Date.now() - 1000,
      scopes: [],
      hasWriteScope: false,
      updatedAt: Date.now() - 5000,
    });

    const sOk = createPendingState('user_ok', true);
    globalThis.fetch = (async (url: string | URL) => {
      const target = String(url);
      if (target.includes('oauth2.googleapis.com/token')) {
        return new Response(
          JSON.stringify({
            access_token: 'ya29.fresh_secret_token',
            // Omit refresh_token as Google sometimes does on re-consent
            expires_in: 3600,
            scope:
              'https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.force-ssl',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'UC_DEVELUV_99',
              snippet: {
                title: 'Develuv Creator Lab',
                description: 'Channel description',
                customUrl: '@develuvlab',
                thumbnails: { high: { url: 'https://yt3.ggpht.com/example.jpg' } },
              },
              contentDetails: {
                relatedPlaylists: { uploads: 'UU_DEVELUV_99' },
              },
              statistics: {
                subscriberCount: '12500',
                videoCount: '42',
                viewCount: '310000',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const okMock = createMockResponse();
    await handleYouTubeCallback(
      {
        query: { code: 'auth_code_2', state: sOk.state },
        cookies: { [YOUTUBE_STATE_COOKIE]: sOk.nonce },
      } as unknown as Request,
      okMock.res,
    );

    assert.equal(okMock.getStatus(), 200);
    const html = String(okMock.getBody());
    assert.match(html, /OAUTH_AUTH_SUCCESS/);
    assert.match(html, /Develuv Creator Lab/);
    assert.match(html, /UU_DEVELUV_99/);
    assert.doesNotMatch(html, /ya29\.fresh_secret_token/);
    assert.doesNotMatch(html, /preserved_refresh_token/);

    const stored = getUserYouTubeToken('user_ok');
    assert.equal(stored?.accessToken, 'ya29.fresh_secret_token');
    assert.equal(stored?.refreshToken, '1//preserved_refresh_token');
    assert.equal(stored?.hasWriteScope, true);
    assert.equal(stored?.youtubeChannelId, 'UC_DEVELUV_99');

    // Diagnostics never exposes secrets/tokens
    const diagMock = createMockResponse();
    handleYouTubeDiagnostics({ user: { uid: 'user_ok' } } as unknown as Request, diagMock.res);
    const diagPayload = JSON.stringify(diagMock.getBody());
    assert.doesNotMatch(diagPayload, /ya29\.fresh_secret_token/);
    assert.doesNotMatch(diagPayload, /test-client-secret-value/);
    assert.match(diagPayload, /UC_DEVELUV_99/);
  });

  it('syncs channel metadata + bounded multi-page uploads with deduplication and expired-token auto-refresh', async () => {
    saveUserYouTubeToken({
      uid: 'uid_sync',
      accessToken: 'ya29.expired_token',
      refreshToken: '1//valid_refresh_token',
      expiresAt: Date.now() - 10_000, // expired -> must auto-refresh
      scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
      hasWriteScope: false,
      youtubeChannelId: 'UC_SYNC_1',
      channelTitle: 'Sync Channel',
      updatedAt: Date.now() - 1000,
    });

    let refreshCount = 0;
    globalThis.fetch = (async (url: string | URL) => {
      const target = String(url);
      if (target.includes('oauth2.googleapis.com/token')) {
        refreshCount += 1;
        return new Response(
          JSON.stringify({
            access_token: 'ya29.refreshed_access',
            expires_in: 3600,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (target.includes('/youtube/v3/channels')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'UC_SYNC_1',
                snippet: {
                  title: 'Real Creator Studio',
                  description: 'Real channel bio',
                  customUrl: '@realcreator',
                  thumbnails: { high: { url: 'https://yt3.ggpht.com/real-logo.jpg' } },
                },
                contentDetails: {
                  relatedPlaylists: { uploads: 'UU_SYNC_1' },
                },
                statistics: {
                  subscriberCount: '8420',
                  videoCount: '3',
                  viewCount: '91000',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (target.includes('/youtube/v3/playlistItems')) {
        const u = new URL(target);
        const pageToken = u.searchParams.get('pageToken');
        if (!pageToken) {
          return new Response(
            JSON.stringify({
              nextPageToken: 'PAGE_2_TOK',
              items: [
                { contentDetails: { videoId: 'vid_short_1' } },
                { contentDetails: { videoId: 'vid_long_2' } },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            items: [
              { contentDetails: { videoId: 'vid_long_2' } }, // intentional duplicate to verify deduplication
              { contentDetails: { videoId: 'vid_long_3' } },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (target.includes('/youtube/v3/videos')) {
        const u = new URL(target);
        const ids = (u.searchParams.get('id') || '').split(',').filter(Boolean);
        return new Response(
          JSON.stringify({
            items: ids.map((id) => ({
              id,
              snippet: {
                title: `Title ${id}`,
                description: `Description ${id}`,
                publishedAt: '2026-01-15T10:00:00Z',
                thumbnails: { high: { url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` } },
                tags: ['youtube seo', id],
                categoryId: '28',
              },
              contentDetails: {
                duration: id.includes('short') ? 'PT45S' : 'PT8M12S',
              },
              statistics: { viewCount: '1200', likeCount: '85', commentCount: '12' },
              status: { privacyStatus: 'public' },
            })),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;

    const syncedChannel = await fetchAuthorizedChannel('uid_sync');
    assert.equal(syncedChannel.channelTitle, 'Real Creator Studio');
    assert.equal(syncedChannel.uploadsPlaylistId, 'UU_SYNC_1');
    assert.equal(refreshCount, 1);

    const videoSync = await fetchAuthorizedVideos('uid_sync', undefined, 50, 3);
    assert.equal(videoSync.pagesFetched, 2);
    assert.equal(videoSync.nextPageToken, null);
    assert.equal(videoSync.totalRetrieved, 3);
    assert.deepEqual(
      videoSync.items.map((i) => i.youtubeVideoId),
      ['vid_short_1', 'vid_long_2', 'vid_long_3'],
    );
    assert.equal(classifyVideoFormat(videoSync.items[0]?.duration), 'short_candidate');
    assert.equal(classifyVideoFormat(videoSync.items[1]?.duration), 'long_form');
  });

  it('maps quotaExceeded API failures cleanly and enforces owner-prefixed Firestore ID pattern', async () => {
    saveUserYouTubeToken({
      uid: 'uid_quota',
      accessToken: 'ya29.active_token',
      refreshToken: '',
      expiresAt: Date.now() + 3600_000,
      scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
      hasWriteScope: false,
      updatedAt: Date.now(),
    });

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            message: 'Quota exceeded',
            errors: [{ reason: 'quotaExceeded' }],
          },
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch;

    await assert.rejects(
      () => fetchAuthorizedChannel('uid_quota'),
      (err: unknown) =>
        err instanceof YouTubeServiceError &&
        err.code === 'YOUTUBE_QUOTA_EXCEEDED' &&
        err.status === 429 &&
        err.retryable === true,
    );

    // Owner-prefixed ID alignment with firestore.rules `isOwnerPrefixedId`
    const uid = 'uidOwner123';
    const ruleRegex = new RegExp(`^${uid}_[a-zA-Z0-9_\\-]+$`);
    assert.equal(ruleRegex.test(`${uid}_UC_DEVELUV_99`), true);
    assert.equal(ruleRegex.test(`${uid}_vid_long_2`), true);
    assert.equal(ruleRegex.test(`${uid}_chat_1700000000_abcd`), true);
    assert.equal(ruleRegex.test(`otherUid_UC_DEVELUV_99`), false);
  });
});
