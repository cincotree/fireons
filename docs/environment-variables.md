# Environment variables

Every environment variable the repo reads, in one place. "Build time" variables are baked into the frontend or website bundle when it is built, so changing them needs a rebuild and redeploy.

Where values come from:

| Place | Used for |
| --- | --- |
| `backend/.env` (from `.env.sample`) | Local backend |
| `backend/.env.test` | Backend tests and the e2e backend (`TESTING=true`) |
| `frontend/.env.local` (from `.env.local.sample`) | Local app frontend |
| `website/.env.local` (from `.env.local.sample`) | Local marketing website |
| `fireons/production` secret in AWS Secrets Manager | Production backend (any backend setting below; env vars and `.env` win over it) |
| GitHub environment variables / secrets | Production frontend and website builds (`release.yml`, `deploy-website.yml`) |

## Backend (`backend/`)

Defaults are in `app_config.py`, `database/config.py`, `ingestion/config.py`, `jobs/config.py`, `scraping/config.py` and `secrets_source.py`.

### Required

| Variable | Default | Purpose |
| --- | --- | --- |
| `SECRET_KEY` | none | Signs JWTs and the OAuth state. The app will not start without it. |
| `DATABASE_URL` | none | Postgres URL, used as given (add `?sslmode=require` for Neon). `postgresql://` is rewritten to the psycopg driver. |

### Core

| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_ENV` | unset | When set (for example `production`), missing settings are read from the AWS secret `fireons/<APP_ENV>`. Also names the Fargate jobs. Unset locally. |
| `TESTING` | unset | `true` loads `.env.test` and turns the exchange rate sync off. Set by the e2e scripts. |
| `ALGORITHM` | `HS256` | JWT algorithm. |
| `LOG_LEVEL` | `INFO` | Level of the JSON logs the API writes to stdout (`DEBUG`, `INFO`, `WARNING`, `ERROR`). An unknown value falls back to `INFO`. Production sends stdout to CloudWatch. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `30` | Lifetime of a token. |
| `SESSION_MAX_DAYS` | `7` | Longest a session can be refreshed before the user must sign in again. |
| `CORS_ORIGINS` | `http://localhost:3000,http://localhost:3020` | Comma-separated allowed origins. |
| `PUBLIC_READ_LIMIT_PER_MINUTE` | `240` | Per-IP rate limit on the registrations API. |
| `DB_NULL_POOL` | `false` | Use NullPool instead of QueuePool (Lambda). |
| `POOL_SIZE`, `MAX_OVERFLOW`, `POOL_TIMEOUT` | `5`, `10`, `30` | Connection pool tuning. |

### Sign in with Google or Reddit

The buttons only show for a provider when both its id and secret are set. See `docs/oauth-sign-in.md`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | empty | Google OAuth client (type Web application). |
| `REDDIT_OAUTH_CLIENT_ID`, `REDDIT_OAUTH_CLIENT_SECRET` | empty | Reddit app (type web app). |
| `FRONTEND_URL` | `http://localhost:3000` | Where the backend sends the browser after sign-in. |
| `OAUTH_REDIRECT_BASE_URL` | `http://localhost:8000` | Public URL of the backend. Register `{this}/auth/google/callback` and `{this}/auth/reddit/callback` with the providers. |

### Statement ingestion

| Variable | Default | Purpose |
| --- | --- | --- |
| `INGESTION_ENABLED` | `true` | `false` makes `/ingestion/*` return 503. |
| `INGESTION_TEST_ENABLED` | `true` | Mounts the `/ingestion-test` debug router. |
| `OPENROUTER_API_KEY` | empty | LLM extraction. Without it, only the deterministic parsers run. |
| `OPENROUTER_MODEL` | `anthropic/claude-sonnet-5` | Any OpenRouter slug that supports forced tool calls. |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | OpenRouter endpoint. |

### Background jobs

| Variable | Default | Purpose |
| --- | --- | --- |
| `JOBS_RUN_LOCALLY` | `false` | Run admin-triggered jobs in-process instead of on Fargate. `true` in `.env.sample` and the e2e backend. |
| `PROJECT` | `fireons` | Prefix for the Fargate jobs name. |
| `EXCHANGE_RATE_LOOKUP_ENABLED` | `true` | Fetch missing exchange rates on demand from Frankfurter when a page needs them. |
| `EXCHANGE_RATE_HISTORY_API_URL` | `https://api.frankfurter.dev/v1` | Rates source (free, no key, daily rates by date). |

### Registry scraper and enrichment

| Variable | Default | Purpose |
| --- | --- | --- |
| `SCRAPE_MIN_INTERVAL_SECONDS` | `3.0` | Minimum gap between requests to one host. Do not lower it. |
| `SCRAPE_MAX_RETRIES` | `4` | Retry cap with backoff. Do not remove it. |
| `SCRAPE_MAX_PAGES` | `200` | Page cap per run. |
| `SCRAPE_TIMEOUT_SECONDS` | `30.0` | Request timeout. |
| `SCRAPE_USER_AGENT` | `Fireons-Registry-Scraper/1.0` | Identifying User-Agent. |
| `SCRAPE_SCHEDULE_CRON` | `0 3 * * sun` | Scheduler cron. Use weekday names, not digits. |
| `SCRAPE_SCHEDULE_TIMEZONE` | `Asia/Kolkata` | Timezone for the cron. |
| `SCRAPE_COMPLETENESS_RATIO` | `0.98` | A run counts as succeeded only at this share of the register's own total. |
| `SCRAPE_DELIST_AFTER_MISSED_RUNS` | `2` | Missed succeeded runs before a registration is `delisted`. |
| `NRI_MAX_PAGES_PER_SITE` | `5` | Pages checked per firm site. |
| `NRI_RECHECK_DAYS` | `30` | Days before a site is re-checked. |
| `NRI_SHARED_DOMAIN_LIMIT` | `3` | Domains shared by more professionals than this are skipped. |
| `NRI_MAX_PAGE_BYTES` | `1500000` | Largest page fetched. |
| `NRI_CONCURRENCY` | `10` | Sites crawled in parallel. |
| `PLACES_ENRICH_CONCURRENCY` | `5` | Google listings enriched in parallel. |
| `GOOGLE_API_KEY` | empty | Google Places export. |
| `TAVILY_API_KEY` | empty | Website finder and Google listing enrichment. Sent in a header. |
| `WEBSITE_SEARCH_DAILY_LIMIT` | `30` | Tavily searches per Pacific-time day. |
| `WEBSITE_SEARCH_MONTHLY_LIMIT` | `1000` | Tavily searches per month. |

### Admin

| Variable | Default | Purpose |
| --- | --- | --- |
| `ADMIN_PASSWORD` | unset | `scripts/create_admin.py` reads it instead of prompting. |

## App frontend (`frontend/`, all build time)

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | none (required) | Backend URL, for example `http://localhost:8000` or `https://api.fireons.com`. |
| `NEXT_PUBLIC_PRIVACY_CONTACT_EMAIL` | empty | Contact line in the net worth notice. |
| `NEXT_DIST_DIR` | `.next` | Build output folder. `e2e-tests/start-frontend.sh` sets `.next-e2e` so an e2e run never overwrites a running dev server's `.next`. With `output: "export"` this folder is also the exported site that the e2e server serves. |

The website URL (the Fireons logo link) and the domain of the `fireons_user` cookie that lets the website show who is signed in are constants in `frontend/src/utils/siteUrls.ts`, derived from `NEXT_PUBLIC_API_BASE_URL`: a localhost API means local development (website `http://localhost:3001`, host-only cookie), anything else is production (`https://www.fireons.com`, cookie domain `.fireons.com`).

Production: set these as GitHub environment variables (`production` environment). `release.yml` passes `NEXT_PUBLIC_API_BASE_URL` and `NEXT_PUBLIC_PRIVACY_CONTACT_EMAIL` to the frontend build. `NEXT_PUBLIC_API_BASE_URL` also comes from `terraform output -json github_environment_variables`.

## Marketing website (`website/`, all build time)

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | `https://app.fireons.com` | Where Sign in, Join and Open app point. Locally `http://localhost:3000`. |
| `NEXT_PUBLIC_WEB3FORMS_ACCESS_KEY` | none | Waitlist form key. Production: the `WEB3FORMS_ACCESS_KEY` GitHub secret. Without it the form shows an error on submit. |
| `NEXT_PUBLIC_PRIVACY_CONTACT_EMAIL` | empty | Contact address on the privacy and terms pages. |

The website reads the `fireons_user` cookie set by the app; it has no variable of its own for it.

## Deploy scripts and CI

| Variable | Used by | Purpose |
| --- | --- | --- |
| `WEBAPP_BUCKET`, `WEBAPP_DISTRIBUTION_ID`, `WEBAPP_URL` | `scripts/deploy-webapp.sh`, `release.yml` | S3 bucket, CloudFront distribution and URL of the app frontend. |
| `NEXT_PUBLIC_API_BASE_URL` | `scripts/deploy-webapp.sh` | Required; see above. |
| `CI` | Playwright config | Enables retries and one worker. |

## End-to-end tests (`e2e-tests/`)

`run-tests.sh` sets everything for you (backend on port 8020, frontend on 3020, `TESTING=true`, fake OAuth ids). The tests also read:

| Variable | Default | Purpose |
| --- | --- | --- |
| `BACKEND_URL` | `http://localhost:8020` | Backend under test. |
| `BASE_URL` | `http://localhost:3020` | Frontend under test. |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5432/fireons_e2e` | Database the tests seed and the teardown wipes. Never export your dev `DATABASE_URL` in the same command as an e2e run. |
| `SECRET_KEY` | read from `backend/.env.test` | Signs the test JWTs. |
| `SLOW_MO` | unset | Slows Playwright actions for watching. |
