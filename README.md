## Fireons

A personal finance tracker for managing net worth and accounts.

### Features
- **User authentication** - Secure login and registration
- **Net worth tracking** - Track your assets and liabilities over time
- **Multi-currency support** - Handles accounts in different currencies

### Setup

Every environment variable is documented in [docs/environment-variables.md](docs/environment-variables.md).

#### Quick start
With [uv](https://docs.astral.sh/uv/), Node.js 22 and Docker installed, run from the repository root:

```bash
make setup
```

This installs backend, frontend and e2e dependencies, creates `backend/.env` and `frontend/.env.local` from the samples if missing, starts a Postgres container on port 5432, creates the `fireons_development` and `fireons_e2e` databases, and applies migrations. It is safe to rerun. Backend tests create and drop their own `fireons_test` database.

The sections below describe the same steps by hand, for example to use a Postgres you installed yourself.

#### PostgreSQL Database
The application requires PostgreSQL to be installed and running. Set up the database:

1. Install PostgreSQL (if not already installed):
   - macOS: `brew install postgresql`
   - Ubuntu: `sudo apt-get install postgresql`

2. Create the postgres role (if it doesn't exist):
```bash
psql postgres -c "CREATE ROLE postgres WITH LOGIN PASSWORD 'postgres' SUPERUSER CREATEDB CREATEROLE;"
```

3. Create the databases and apply migrations (after the backend setup below):
```bash
make db-create
make migrate
```

#### Backend
- Install [uv](https://docs.astral.sh/uv/) package manager
- cd backend
- uv sync
- cp .env.sample .env
- The defaults work out of the box for local development. `SECRET_KEY` signs auth JWTs, so set a real random value before deploying anywhere other than your machine.

#### Frontend
This is a [Next.js](https://nextjs.org) app bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

Install
- Node.js (version 22.x or later recommended)
- npm (comes with Node.js)
- cd frontend
- npm install
- cp .env.local.sample .env.local
- Edit `.env.local` and set `NEXT_PUBLIC_API_BASE_URL` (for example `http://localhost:8000`)

### Run

**Backend**

1. Install dependencies:
```bash
cd backend
uv sync
```

2. Run the server:
```bash
uv run uvicorn app:app --reload
```

Verify it started by visiting `http://localhost:8000/health` (returns `{"status": "ok"}`) or `http://localhost:8000/docs` for the interactive API docs.

Build and run using Docker:
```bash
docker build -t fireons/backend .
docker run -p 8000:8000 fireons/backend
```

**Frontend**

```bash
cd frontend
npm run dev
```

Visit localhost:3000

**Demo net worth data (local development only)**

Sign-in needs Google or Reddit keys, so a fresh local setup has no account with data to look at. With the backend running against your local database, run from the repository root:

```bash
make seed-networth
```

This creates a new user named `DemoInvestor<hex>` with 14 accounts in rupees (mutual funds, EPF, stocks, fixed deposits, bank accounts, a home loan and a credit card) and three years of monthly balances, records their consent to net worth processing, and prints a sign-in link valid for 30 minutes. Open the link to land on the net worth page as that user. Each run creates another user.

To add the same demo accounts to a user who already exists, for example the one you signed in with through Google, pass their username (shown in the app header; case does not matter):

```bash
make seed-networth USERNAME=VividBadger8087
```

If that user has not agreed to the net worth notice yet, the task records their consent. It refuses to add the accounts twice and stops with a message if no user has that username.

The task only runs against a local database: it stops when `APP_ENV` is set or when `DATABASE_URL` points to any host other than `localhost`, `127.0.0.1` or the Docker Compose `postgres` service. Demo users are ordinary users. To clear the demo accounts, sign in as that user and withdraw consent on the Privacy page, which erases their net worth data.

Build and run using Docker:
```bash
docker build -t fireons/frontend .
docker run -p 3000:3000 fireons/frontend
```

### Production registration

See [infra/README.md](infra/README.md) for deploying the AWS infrastructure.

### Viewing logs

Locally, the API prints one JSON object per line to the terminal where `make backend` runs. Set `LOG_LEVEL` in `backend/.env` (default `INFO`) to change the level, and pipe the output through `jq` for a readable view.

In production the logs are in CloudWatch Logs, region `ap-southeast-1`, kept for 14 days. With AWS credentials for the production account:

```bash
aws logs tail /aws/lambda/fireons-production-api --follow --region ap-southeast-1
aws logs tail /ecs/fireons-production-jobs --since 1h --region ap-southeast-1
aws logs filter-log-events --log-group-name /aws/lambda/fireons-production-api --filter-pattern '{ $.status >= 500 }' --region ap-southeast-1
```

The first is the API, the second the background jobs, and the third shows only 5xx responses. The same logs can be searched in the CloudWatch console under Logs, then Log Insights. Details, a Log Insights query and the 5xx metric are in [infra/README.md](infra/README.md#logs-and-the-5xx-metric).

### Professionals directory data

The `/professionals` directory is filled from your machine, not from AWS. No scheduled job runs in production; exchange rates are fetched on demand. Details are in [docs/professionals-data.md](docs/professionals-data.md).

Keys go in `backend/.env`: `GOOGLE_API_KEY` for the Google Places export and `TAVILY_API_KEY` for enrichment. Migrations are applied by the deploy (`scripts/deploy-api.sh`), so production is ready after the first release. Only if you run these before that release, apply them yourself first (`make migrate` with `DATABASE_URL` set). Run these from one machine only, because the usage counters and the export CSV live in `backend/exports/`.

```bash
make daily     # export and import Google places, enrich them via Tavily, check sites for NRI signals
make weekly    # scrape SEBI RIAs, SEBI research analysts, Fee-Only India and FPSB CFPs
```

To load production, set the database for that command only (never `export` it in a shell that also runs the e2e tests):

```bash
DATABASE_URL='postgresql+psycopg://...?sslmode=require' make daily
```

`make daily` stops at the first failing step. `make weekly` continues past a failing source and exits non-zero if any failed. Scrape registers weekly rather than daily, because a register row is delisted after two consecutive missed runs.
