# Web App

This is the DigiSutra frontend workspace. It is a static ES-module SPA served
by `server.py`; it does not own marketplace or financial business logic.

Current UI is a static client that talks to the existing Flask API:

- `GET /v1/products/`
- `GET /v1/products/<product_uuid>/`
- `POST /v1/users/`
- `POST /v1/users/login/`
- `GET /v1/ledger/purchases/`
- `GET /v1/dashboard/summary/`
- `GET /v1/products/mine/`
- `GET /v1/payouts/summary/`

Serve this directory with a static server so ES modules can load correctly.
The project includes `server.py`, which serves the SPA on `http://localhost:3000`
and falls back to `index.html` for client-side routes.

In Docker Compose, the web app runs on `http://localhost:3000` and the API runs on `http://localhost:5000`.

Current frontend routes:

- `/`
- `/catalog`
- `/blog` and `/blog/:slug`
- `/pricing`
- `/features`
- `/about`
- `/products/:productUuid`
- `/auth`
- `/library`
- `/seller`
- `/seller/products`
- `/seller/products/new`
- `/seller/payouts`

## Module layout

- `src/config/runtime.js` — runtime API base URL and request settings. A
  deployment may set `window.DIGISUTRA_CONFIG` before loading the app.
- `src/constants/app.js` — routes, API paths, roles, storage keys, and product
  copy/defaults.
- `src/services/api.js` — fetch wrapper, bearer token attachment, timeouts,
  JSON parsing, and 401/403 session handling.
- `src/services/storage.js` — session cache only.
- `src/views/` — escaped HTML rendering and shared presentation helpers.
- `src/app.js` — route orchestration, shared state, form events, and view calls.

The API base URL defaults to the current host on port `5000`. To override it in
a deployment, provide configuration before `src/app.js`:

```html
<script>
  window.DIGISUTRA_CONFIG = { apiBaseUrl: "https://api.example.com" };
</script>
```

Rules:

- UI stays minimal and content-first.
- Business logic stays on the backend.
- Role and permission checks remain server-enforced.
- Do not hard-code API URLs or business values in views.
- Do not calculate fees, taxes, balances, refunds, payouts, or order states in
  the browser.
- Escape API-provided values before inserting them into HTML.

## Google sign-in

Set `CLIENT_ID` in the backend `configuration/instance_config.py`.
`CLIENT_SECRET` remains available in the configuration; this popup flow does not use it.
Set the same public ID before the frontend module in `index.html`:

```html
<script>
  window.DIGISUTRA_CONFIG = {
    googleClientId: "your-client-id.apps.googleusercontent.com"
  };
</script>
```

Restart the API and refresh the frontend after configuration changes. The
sign-in and create-account pages display Google's button when configured.
In Google Cloud, authorize the frontend origin (e.g. `http://localhost:3000`),
configure the consent screen and test users, and use HTTPS in production.
No redirect URI is needed for this popup flow. See
[Google's setup guide](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).

Run `alembic upgrade head` before deploying. Migration `008_google_identity`
adds a unique Google subject and expands emails to 254 characters. It backfills
previous `google::<sub>` accounts without changing their public UUIDs or
references; new accounts receive ordinary `user::<uuid>` IDs. Downgrade refuses
to truncate email addresses longer than 50 characters.

Password users can sign in normally, then explicitly link Google in account
settings. Linking requires both a valid DigiSutra session and a verified Google
credential. Matching emails never automatically link accounts, and an already
linked identity cannot be moved to another account. New Google users start as
customers. The client ID is public; never put secrets in frontend configuration.
