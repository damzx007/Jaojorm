# Jaojorm Membership backend (v0.1.0)
Separate server-side LINE OAuth and point-ledger service; never award points from the public static website.

## Prerequisites (not yet configured)
- LINE Login channel: LINE_CHANNEL_ID and LINE_CHANNEL_SECRET.
- Set LINE Callback URL to https://<service-name>.onrender.com/auth/callback in LINE Developers.
- Render Postgres DATABASE_URL (persistent database recommended; free Render Postgres expires after 30 days).
- SESSION_SECRET (random >=32 characters) and QR_SECRET (different random >=32 characters).
- ADMIN_LINE_IDS: comma-separated LINE OIDC 'sub' IDs of approved staff. Never add unknown IDs.
- BASE_URL exact HTTPS URL for this service.

## Deploy
Render Node web service, repository damzx007/Jaojorm, build command "cd membership && npm install --omit=dev", start command "cd membership && node server.mjs". Deploy without the above env variables is a **nonfunctional locked setup** (health/status only). Never use an ephemeral local DB to store real points.

## Security
- Auth code flow with PKCE, state, ID token verification at LINE's verify endpoint.
- Signed HttpOnly Secure SameSite=Lax session.
- Server-side admin allowlist. No admin privileges from client-side flags.
- Customer signed short-lived QR, one-time redemption via DB unique nonce.
- Immutable append-only ledger and uniqueness per receipt ID.
- HTTPS only, strict CSRF origin checking, no personal info in QR.
- The administrator chooses points per transaction manually; no automatic earning ratio or rewards policy is implied.
- Requires legal notice, consent/data retention settings, backup policies and staff testing before live public launch.

## Routes
GET /health, /api/status, /auth/line, /auth/callback, /logout
GET /member, /admin, /api/me, /api/member/qr, /api/admin/lookup?token=...
POST /api/admin/award {token,points,receiptId}.
