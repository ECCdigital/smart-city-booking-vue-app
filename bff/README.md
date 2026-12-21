# Admin BFF (optional)

Optional Node process that fronts the Admin UI with HttpOnly cookies, aligned to the Storefront cookie contract. Enables shared session when Admin (`/admin`) and Storefront (`/`) share one origin.

**Default Admin UI installs do not need this.** Use Direct mode (`VUE_APP_AUTH_MODE=direct` or unset).

## Endpoints

BFF listens at the process root. Reverse proxy should expose it as `/admin/api` (strip prefix → BFF `/`).

| Method | Path                     | Description                                                      |
| ------ | ------------------------ | ---------------------------------------------------------------- |
| `GET`  | `/health`                | Liveness                                                         |
| `POST` | `/auth/login`            | Local password login → sets cookies                              |
| `POST` | `/auth/signup`           | Local registration (forwards to API)                             |
| `POST` | `/auth/card/signin`      | Card login → sets cookies                                        |
| `POST` | `/auth/card/signup`      | Card registration (forwards to API)                              |
| `POST` | `/auth/forgot-password`  | „Passwort vergessen“: request the mail with the link (public)    |
| `POST` | `/auth/reset-password`   | New password from the mail's token (public, forwards to API)     |
| `POST` | `/auth/resetpassword`    | Own password change: forwards body and session to API            |
| `POST` | `/auth/logout`           | Clears cookies (local or Keycloak revoke)                        |
| `POST` | `/auth/refresh`          | Refresh access cookie (local JWT or Keycloak)                    |
| `GET`  | `/auth/me`               | Current user (auto-refresh on 401)                               |
| `GET`  | `/auth/sso/login`        | Start OIDC+PKCE login                                            |
| `GET`  | `/auth/sso/callback`     | OIDC callback: an account → session cookies, else registration   |
| `GET`  | `/auth/sso/silent-check` | Silent SSO (`prompt=none`), without a session back to `redirect` |
| `GET`  | `/auth/sso/pending-user` | Pending SSO profile (JWT decode)                                 |
| `POST` | `/auth/sso/register`     | Register + login from pending SSO                                |
| `POST` | `/auth/sso/logout`       | Keycloak logout + clear cookies                                  |
| `GET`  | `/auth/sso/addresses`    | Rücksprungadressen per allowlisted Adresse (needs a session)     |
| `*`    | `/*`                     | Proxy to `API_BASE_URL` with `Authorization: Bearer` from cookie |

Public browser URL examples: `/admin/api/auth/login`, `/admin/api/tenants/...`.

## Local development

```bash
cd bff
npm install
npm run dev
```

Prefer the **root Admin UI `.env`** — `bff/src/config.js` loads `../.env` then `bff/.env` and accepts UI names as aliases (`VUE_APP_SERVER_BASE_URL`, `VUE_APP_BFF_BASE_URL`, `BASE_URL`, …). Backend URL defaults to `http://localhost:8081` in development if unset. Optional: `bff/.env` only for BFF-only overrides (`PORT`, `CORS_ORIGINS`).

With the Vue app (`npm run serve`), requests to `/admin/api` and `/api` are proxied to `http://localhost:3001` (see root `vue.config.js`).

## Docker

**Preferred:** the root Admin UI `Dockerfile` embeds this BFF. One image; enable with `VUE_APP_AUTH_MODE=bff` at runtime (see root README / `build_utils/docker-entrypoint.sh`).

**Standalone BFF image** (optional, external process):

```bash
docker build -t admin-bff ./bff
docker run --rm -p 3001:3001 \
  -e API_BASE_URL=http://host.docker.internal:8081 \
  -e NODE_ENV=production \
  admin-bff
```

Then point the UI container at it with:

-   `ADMIN_BFF_ENABLED=false` and `ADMIN_BFF_UPSTREAM=http://admin-bff:3001` (proxy/process layout only)
-   `VUE_APP_AUTH_MODE=bff` and `VUE_APP_BFF_BASE_URL=/admin/api` (required so the SPA uses cookie auth via the BFF path)

## Environment

| Variable                           | UI alias                  | Required            | Description                                                                                                                            |
| ---------------------------------- | ------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `API_BASE_URL`                     | `VUE_APP_SERVER_BASE_URL` | yes (prod)          | Backend API origin                                                                                                                     |
| `BFF_PUBLIC_PATH`                  | `VUE_APP_BFF_BASE_URL`    | for SSO             | Browser-facing BFF prefix (e.g. `/admin/api` or `/api`)                                                                                |
| `ADMIN_SPA_BASE_PATH`              | `BASE_URL`                | for SSO             | SPA base for post-login redirects (`/admin` or empty)                                                                                  |
| `COOKIE_SECURE`                    | `VUE_APP_IS_PRODUCTION`   | no                  | Cookie `Secure` flag (else `NODE_ENV=production`)                                                                                      |
| `PUBLIC_ORIGIN` / `PUBLIC_ORIGINS` | same                      | recommended in prod | Comma-separated browser origin allowlist; CSRF + OIDC. Both vars are **merged** (no override). Set-but-invalid → BFF refuses to start. |
| `PORT`                             | —                         | no                  | Default `3001`                                                                                                                         |
| `NODE_ENV`                         | —                         | no                  | `production` → secure cookies when no override                                                                                         |
| `CORS_ORIGINS`                     | —                         | no                  | Comma-separated origins for credentialed CORS (dev)                                                                                    |
| `LOG_LEVEL`                        | —                         | no                  | `info` (default). `debug` only for a while during an incident, on one instance                                                         |
| `SOURCE_MAP_DIR`                   | —                         | no                  | The Admin UI's hidden source maps for browser errors (default `bff/sourcemaps`, as the image puts them)                                |
| `ADMIN_UI_ROOT`                    | —                         | no                  | nginx root with the served bundle, to correct stack columns for replaced placeholders (default `/app`)                                 |

## Logs

The BFF writes one JSON line per entry to stdout through pino (`src/logger.js`), after the log standard of [ECCdigital/tickets#1419](https://github.com/ECCdigital/tickets/issues/1419): `level`, `log_event`, `msg`, `version` and, within a request, `request_id`. No `console.*` (ESLint `no-console` on `bff/**`). The BFF logs no person.

-   Every request gets a new UUID as `request_id`; an `x-request-id` from outside is ignored. The id goes to the API as `x-request-id`, through `backendFetch` (`src/backend.js`) and the proxy, and back in the answer's `x-request-id`.
-   `http.request` (`src/requestLog.js`) only from status 400 on or above 2 s, with `http_method`, `http_route` (the route template; `/*` for the proxy), `http_status`, `duration_ms` and from 400 on `err_code`. An error of the API stays on info with the API's `code`; only an own error of the BFF from 500 on is level 50, as `internal_error` with its stack.
-   `backendFetch` waits 30 s for the API. Unreachable: `502` and `api.call` `failed` with `backend_unreachable` on error; too slow: `504` with `backend_timeout`. The proxy waits 30 s for the API's response headers, 90 s for a PDF preview, then answers `504` with `backend_timeout`; an unreachable API through it is `502` with `backend_unreachable` too. The browser gets only `Bad gateway` or `Gateway timeout`, never the API's address.
-   Failed SSO, refresh and sign-out steps are on debug only.

## Visitor's address

Every call to the API, through `backendFetch` and the proxy, carries the visitor's address as `X-Forwarded-For` (`requestHeaders` in `src/backend.js`), so the API's limits per IP count the person and not the BFF. `src/clientAddress.js` takes the first public address of the incoming `X-Forwarded-For` from the right, the one the edge saw; what the browser put further left does not count. Two things have to hold:

-   The edge hands on `X-Forwarded-For`, and the BFF is reachable only through it.
-   The backend's `TRUSTED_PROXIES` names the address it sees the BFF under, and a reverse proxy between BFF and backend passes the header on.

The BFF takes every private address for a proxy. Visitors from an intranet with private addresses therefore share one limit, and there the edge has to replace an incoming `X-Forwarded-For` instead of appending to it, else a public address the browser made up counts.

## Security (cookie mode)

-   Session cookies: `access-token` and `refresh-token` are `HttpOnly` + `SameSite=lax` (+ `Secure` in production)
-   `auth-type` is readable (not HttpOnly) and may be omitted for local/card sessions — see `src/cookieContract.js`
-   When `PUBLIC_ORIGIN` / `PUBLIC_ORIGINS` is set, mutating requests with an `Origin`/`Referer` must match the **current** request origin (derived host must be allowlisted) (`src/csrf.js`)
-   A failed CSRF check answers **`419`** (`{ success: false, message: "CSRF check failed" }`), not `403` — a `403` is the backend's own permission denial and the Admin UI shows a different message for each. Clients that check for `403` here need updating (`src/csrf.js`, mirrored as `CSRF_FAILED_STATUS` in the UI's `src/services/api/apiErrorMessage.js`)
-   OIDC `redirect_uri` is taken from the request host when allowlisted, stored in the PKCE session, and reused on callback (not re-derived from headers)
-   Details: [docs/bff-hardening.md](../docs/bff-hardening.md)

## Vue opt-in

Set in the Admin UI `.env`:

```bash
VUE_APP_AUTH_MODE=bff
VUE_APP_SERVER_BASE_URL=http://localhost:8081
VUE_APP_BFF_BASE_URL=/api
PUBLIC_ORIGIN=http://localhost:8080
```

Multiple public hostnames (custom domain + system default):

```bash
PUBLIC_ORIGIN=https://booking.kunde.de,https://booking.system.example.com
```

Then run the BFF (`npm run bff:dev` from repo root) and `npm run serve` — no separate `bff/.env` needed.

## Shared session with Storefront

When Admin (`/admin`) and Storefront (`/`) share one origin, both BFFs set the same cookies (`bff/src/cookieContract.js`). Deploy guide: [docs/shared-session-deploy.md](../docs/shared-session-deploy.md).

## Keycloak setup

`PUBLIC_ORIGIN` / `PUBLIC_ORIGINS` and `BFF_PUBLIC_PATH` (`VUE_APP_BFF_BASE_URL`) determine the Rücksprungadressen the BFF hands to Keycloak, one set per allowlisted Adresse; the one after sign-out also takes `ADMIN_SPA_BASE_PATH`. The Admin UI shows which of them belong in Keycloak, under „Instanz verwalten → Single Sign-On“: it reads them from `GET <BFF>/auth/sso/addresses` and lists them with the rest of the realm setup, and „Realm prüfen“ there checks the realm. Change one of these variables and the realm needs the new addresses.

-   `PUBLIC_ORIGIN` is also needed behind the vue-cli proxy, so `redirect_uri` is not built with the BFF port. Edge must forward `Host` / `X-Forwarded-Host` and `X-Forwarded-Proto`. Keep the BFF reachable only via the edge (not directly from the public internet).

IDN custom domains: put env values consistently in Unicode **or** Punycode — mixing fails the allowlist match (`URL.origin` normalizes to Punycode).

**Storefront note:** Admin multi-origin support does not automatically fix the Storefront BFF if it still uses a single `PUBLIC_ORIGIN`. Shared session on a second hostname needs a matching Storefront change (separate repo).

PKCE state is kept in an in-memory store (plus cookies as fallback) so the Keycloak round-trip still works if the dev proxy drops `Set-Cookie` on 302 responses.
