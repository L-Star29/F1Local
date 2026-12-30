# Optional shared driving telemetry — free setup

The code is prepared, but collection is **off until you configure the server**. Do not put keys in GitHub, multiplayer-config.json, browser code or chat.

## Set up Supabase

1. Create a **Free** Supabase project at https://supabase.com/dashboard. No player accounts or database tables are needed.
2. Under Storage, create a bucket named `driving-telemetry`. Keep **Public bucket OFF**. Set maximum file size to 8 MB and allowed MIME type to `application/gzip`.
3. Do not create anonymous upload/read policies. Only the Render server uploads using its server-side key.
4. Copy the project URL and a **secret API key** (`sb_secret_...`) from the project's API settings into Render's Environment settings:

   ```text
   SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   SUPABASE_SECRET_KEY=YOUR_SERVER_ONLY_SECRET_KEY
   TELEMETRY_BUCKET=driving-telemetry
   TELEMETRY_ENABLED=true
   ```

The legacy `SUPABASE_SERVICE_ROLE_KEY` is also supported. Only one server key is needed; publishable keys and JWKS URLs are not used for telemetry storage.

5. Deploy the updated game and server. Keep your existing `ALLOWED_ORIGINS` configuration if the game is on GitHub Pages and its server is on Render.
6. Open `/api/telemetry/config` on the Render address. It should return `enabled: true`. This endpoint never exposes the key.
7. Open the game, accept the optional prompt, drive a solo race, and pause/finish. Confirm the pause menu reports a successful share. In Supabase Storage, a `.json.gz` file should appear under `recordings/`.
8. Use **Delete my shared recordings** in the pause menu and verify that test file disappears. This needs the receipt saved in that browser.

Keep the project on Free. Supabase currently includes 1 GB of file storage; it is a limited allowance, not unlimited collection. Free projects can pause after inactivity. Render's free filesystem is ephemeral, so uploads go directly from the server to Supabase instead of a local folder. If storage is unavailable or full, sharing fails without interrupting racing. Download and remove old recordings from the Storage dashboard periodically. There is no automatic retention/deletion schedule yet.

## Player experience and data

- No collection before opt-in; decline is remembered on that browser. No login.
- Solo **races** only initially, including the player and up to three AI cars. Practice and online opponents are not shared.
- A single opt-in controls recording and sharing. Recorded races can also be downloaded for troubleshooting. The setup card remains visible when the server is unavailable and explains why sharing cannot start.
- Ten samples per second: position, speed, pedals, steering, slip, suspension, assists, nearby AI and lap progress. Includes skill/aggression, controller family, calibration, game build and a random per-race identifier.
- No names, room codes, account identifiers, raw controller identifiers, audio/video or general keystrokes in recordings. Hosting/network providers necessarily process connection metadata. The server keeps an in-memory connection-address rate limit but does not write IP addresses into recordings.
- Uploads start on pause/results. Sampling is capped at 18,000 driver samples per race (~7.5 minutes with four cars); longer captures are marked truncated. Uploads are chunked by pauses, with a shared per-race identifier. There is no automatic retry loop or unload beacon.
- Turning sharing off stops future uploads and discards an automatic-only recording. Already received uploads remain until deleted. Deletion receipts are stored on that browser; clearing browser storage loses them. The developer can also delete recordings from the dashboard.
- Server validates and strips metadata again, compresses files, limits payloads to 8 MB, accepts at most two concurrent uploads and 50 uploads per server/day, and rate-limits connection addresses. In-memory limits reset on server restart; these are abuse mitigations, not an absolute storage quota guarantee. Use a dedicated free project/bucket and monitor usage.
- Crowdsourced recordings are untrusted diagnostic evidence, not authoritative lap records. Compare matching builds/settings and filter incidents before tuning.

## Developer validation

### Fetch recordings for analysis without manual transfers

Fill in the ignored local `.env.telemetry` with `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `TELEMETRY_BUCKET` from your Render configuration. Never share its contents in chat or commit it. Use the project server, not a generic static server that could expose private local files.

Run `node --env-file=.env.telemetry sync-telemetry.mjs` (Codex can run this when asked to analyze new trials). It downloads up to 100 new recordings per run into the ignored `.telemetry-cache/` directory, decompresses them into JSON, and skips existing recordings. Run again for larger backlogs. Originals in Supabase are untouched. These are local analysis copies; deleting a cloud recording does not delete a previously downloaded copy. This is on-demand access, not unattended monitoring.

`node sync-telemetry-tests.mjs` verifies download, decompression, deduplication and failure handling with fake storage.

`node telemetry-tests.mjs` tests the service with a fake storage transport: no real uploads or credentials. A real Supabase end-to-end test remains necessary after configuration. `node build-pages.mjs --check` includes the browser modules but excludes the server key and backend module.

Sources: https://supabase.com/pricing , https://supabase.com/docs/guides/storage/buckets/fundamentals , https://supabase.com/docs/guides/storage/uploads/standard-uploads , https://render.com/docs/free .
