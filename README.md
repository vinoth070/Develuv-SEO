# Develuv SEO

A YouTube creator SEO workspace paired with a scroll-choreographed 3D marketing stage.

## Architecture Overview

- **Public Marketing Stage (`/`)**: Three.js scene engine with custom procedural **Develuv Agent**, 6 `CatmullRomCurve3` scroll-driven scenes synchronized via Lenis + GSAP ScrollTrigger, GLSL scene transitions, reduced-motion / no-3D matte fallback, and opt-in Web Audio ambience.
- **Authentication & Persistence**: Firebase Auth (Google sign-in) + Cloud Firestore (`users`, `connectedChannels`, `videos`, `seoDrafts`, `seoReports`, `analyticsSnapshots`, `metadataAuditLogs`) protected by strict owner-only `firestore.rules`.
- **Express Backend (`server.ts`)**:
  - Verifies Firebase ID tokens on every `/api/*` route (`server/auth.ts`).
  - Handles Google OAuth 2.0 for YouTube (`youtube.readonly`, `yt-analytics.readonly`, and optional staged `youtube.force-ssl` write access) with `HttpOnly; Secure; SameSite=None` state nonce cookies and AES-256-GCM encrypted server-side token storage (`server/tokenStore.ts`).
  - Calls Gemini (`@google/genai`) server-side with strict JSON schema + Zod normalization (`server/seoEngine.ts`) and evaluates the deterministic 7-point `Develuv Readiness Checklist (Heuristic)`.
  - Reads YouTube Data API v3, YouTube Analytics API v2, and applies explicitly approved `snippet` metadata updates without modifying privacy/publish status (`server/youtubeApi.ts`).

## Environment Variables (`.env.example`)

Configure these in AI Studio Secrets or `.env`:

- `GEMINI_API_KEY`: Server-side Gemini API key for SEO Studio generation.
- `APP_URL`: Public application URL used to build the YouTube OAuth callback URI.
- `GOOGLE_CLIENT_ID`: Google Cloud OAuth 2.0 Web Application client ID (for connecting YouTube channels).
- `GOOGLE_CLIENT_SECRET`: Google Cloud OAuth 2.0 Web Application client secret.
- `TOKEN_ENCRYPTION_KEY` *(recommended for production)*: 64-hex-character (32-byte) secret key used for AES-256-GCM encryption of stored YouTube OAuth tokens.

## Google Cloud Console Setup (for YouTube OAuth)

1. Enable **YouTube Data API v3** and **YouTube Analytics API** in your Google Cloud project.
2. Create an **OAuth 2.0 Client ID** (Web application).
3. Add your application callback URLs under **Authorized redirect URIs**:
   - `<YOUR_APP_URL>/api/youtube/callback`
4. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in Secrets.

## Development & Build

```bash
npm install
npm run dev      # Starts Express + Vite middleware on port 3000
npm run lint     # Type-checks TypeScript via tsc --noEmit
npm run build    # Builds production frontend into dist/
npm start        # Runs Express production server (NODE_ENV=production node server.ts)
```
