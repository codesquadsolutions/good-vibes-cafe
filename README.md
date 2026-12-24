# Good Vibes Cafe

Monorepo: `apps/api` · `apps/cafe-site` · `apps/admin`

| Service | URL |
|---|---|
| API | https://api.cafegoodvibes.in |
| Site | https://cafegoodvibes.in / Firebase `good-vibes-cafe-mys` |
| Admin | https://good-vibes-cafe-admin.web.app |
| Order (QR) | https://order.cafegoodvibes.in / Firebase `good-vibes-cafe-order` |

---

## Deploy backend (VPS — routine)

After pushing to `main`. Run on VPS browser terminal:

```bash
cd /var/www/good-vibes-cafe/app
git pull origin main

docker run --rm --network host \
  -v /var/www/good-vibes-cafe/app:/app \
  -w /app \
  node:20 bash -lc 'npm install && npm run db:generate'

# only if schema changed:
docker run --rm --network host \
  -v /var/www/good-vibes-cafe/app:/app \
  -w /app \
  --env-file /var/www/good-vibes-cafe/app/.env \
  -e DATABASE_URL='postgresql://goodvibes_ops:PASSWORD@127.0.0.1:5432/good_vibes_cafe?schema=public' \
  node:20 bash -lc 'cd apps/api && npx prisma db push'

cd /root
docker compose up -d --no-deps --force-recreate good-vibes-api

docker ps --filter name=good-vibes --format "table {{.Names}}\t{{.Status}}"
docker logs --tail 50 root-good-vibes-api-1
curl -sS https://api.cafegoodvibes.in/health
```

Code-only change (no deps / schema):

```bash
cd /var/www/good-vibes-cafe/app && git pull origin main
cd /root && docker compose up -d --no-deps --force-recreate good-vibes-api
curl -sS https://api.cafegoodvibes.in/health
```

Do **not** run `docker compose down` or bare `docker compose up -d`.

---

## Local setup (frontends only)

The only database is production PostgreSQL on the VPS. There is no local database, and dev machines have no `DATABASE_URL`, so schema pushes, seeds and menu syncs run on the VPS only (commands above and below).

```bash
npm install
cp .env.example .env   # then delete the DATABASE_URL line
npm run db:generate    # Prisma types for the API code
```

```bash
npm run dev:site     # :5181
npm run dev:admin    # :5182
```

Local site/admin talk to `VITE_API_URL` (https://api.cafegoodvibes.in), i.e. **live data**: orders, menu edits and bills made from localhost are real.

---

## Firebase (site + admin)

One-time:

```bash
firebase login
firebase use good-vibes-cafe-mys
firebase hosting:sites:create good-vibes-cafe-admin
firebase hosting:sites:create good-vibes-cafe-order
firebase target:apply hosting site good-vibes-cafe-mys
firebase target:apply hosting admin good-vibes-cafe-admin
firebase target:apply hosting order good-vibes-cafe-order
```

Build + deploy site + admin (uses `VITE_API_URL` from root `.env`):

```bash
# ensure: VITE_API_URL="https://api.cafegoodvibes.in"
npm run deploy:web
```

Deploy separately:

```bash
npm run deploy:site
npm run deploy:admin
npm run deploy:order
```

Custom domain for QR ordering: attach `order.cafegoodvibes.in` to hosting site `good-vibes-cafe-order`, then add that origin to VPS `CORS_ORIGIN`.

### Online prepay: phone OTP + Razorpay (order site)

Pickup and pre-booked dine-in orders need a Firebase phone login, then Razorpay Checkout. `POST /api/orders` refuses them (402); they go through `POST /api/create-order` (API prices the cart, opens a Razorpay order) and `POST /api/verify-payment` (checks the signature, then sends the order to the kitchen with a `PAID ONLINE` note).

QR table orders also need the phone login (once per phone): `POST /api/orders` refuses them without a Firebase token for the same number (401/403 with `otpRequired`), but they are still paid at the counter. When deploying this, run `npm run deploy:order` first, wait 5 minutes (order-site JS is cached for 300s), then deploy the backend — otherwise phones on the old app get stuck in an OTP loop.

VPS `.env` needs `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (test keys `rzp_test_…`, swap for live keys at launch). The `online_payments` table is new, so run the `prisma db push` step on deploy.

One-time, in the Firebase console for `good-vibes-cafe-mys` (Blaze plan required for SMS):

1. Authentication → Sign-in method → enable **Phone**.
2. Authentication → Settings → Authorized domains → add `order.cafegoodvibes.in` and `good-vibes-cafe-order.web.app`.
3. Authentication → Settings → SMS region policy → allow only India.

Deploy order: on the VPS add `FIREBASE_PROJECT_ID` and the Razorpay keys to `.env`, run the full backend deploy (new npm dependencies + schema), then `npm run deploy:order` right after. Between the two, pickup orders from the old site are refused.

---

## VPS — safe inspection (read-only)

```bash
docker ps --format "table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"
docker compose ls
ss -tulpn | grep -E ':(80|443|4100|5432)\s'
sudo -u postgres psql -c '\l'
sudo -u postgres psql -c '\du'
docker ps -a --format '{{.Names}}' | grep -i good-vibes || true
```

---

## VPS — DB (host Postgres, additive only)

```bash
sudo -u postgres psql <<'SQL'
CREATE USER goodvibes_ops WITH PASSWORD 'CHANGE_ME';
CREATE DATABASE good_vibes_cafe OWNER goodvibes_ops;
GRANT ALL PRIVILEGES ON DATABASE good_vibes_cafe TO goodvibes_ops;
\c good_vibes_cafe
GRANT ALL ON SCHEMA public TO goodvibes_ops;
ALTER SCHEMA public OWNER TO goodvibes_ops;
SQL
```

`@` in password → `%40` inside `DATABASE_URL`.

---

## VPS — app install / schema / seed

```bash
mkdir -p /var/www/good-vibes-cafe
cd /var/www/good-vibes-cafe
git clone https://github.com/codesquadsolutions/good-vibes-cafe.git app
cd /var/www/good-vibes-cafe/app
```

Create `/var/www/good-vibes-cafe/app/.env` (production values), then:

```bash
docker run --rm --network host \
  -v /var/www/good-vibes-cafe/app:/app \
  -w /app \
  -e DATABASE_URL='postgresql://goodvibes_ops:PASSWORD@127.0.0.1:5432/good_vibes_cafe?schema=public' \
  node:20 bash -lc 'npm install && npm run db:generate && cd apps/api && npx prisma db push && npx tsx prisma/seed.ts'
```

---

## VPS — add / restart API only (never full recreate)

Service lives in `/root/docker-compose.yml` as `good-vibes-api`  
(Traefik host: `api.cafegoodvibes.in`, port `4100`).

```bash
cp /root/docker-compose.yml "/root/docker-compose.yml.bak-$(date +%Y%m%d-%H%M)"
cd /root
docker compose up -d --no-deps good-vibes-api
# after .env / compose label changes:
docker compose up -d --no-deps --force-recreate good-vibes-api
docker logs --tail 80 root-good-vibes-api-1
```

Do **not** run `docker compose down` or bare `docker compose up -d`.

---

## VPS — verify

```bash
curl -sS https://api.cafegoodvibes.in/health
curl -sS https://api.cafegoodvibes.in/api/spaces | head
curl -sS -H 'Host: api.cafegoodvibes.in' http://127.0.0.1/health
dig +short api.cafegoodvibes.in @1.1.1.1
```

---

## CORS (VPS `.env`)

Must include site + admin Firebase origins, e.g.:

```bash
CORS_ORIGIN="https://cafegoodvibes.in,https://www.cafegoodvibes.in,https://order.cafegoodvibes.in,https://good-vibes-cafe-mys.web.app,https://good-vibes-cafe-mys.firebaseapp.com,https://good-vibes-cafe-admin.web.app,https://good-vibes-cafe-admin.firebaseapp.com,https://good-vibes-cafe-order.web.app,https://good-vibes-cafe-order.firebaseapp.com,http://localhost:5181,http://localhost:5182,http://localhost:5183"
```

Then recreate API only (command above).


nano /var/www/good-vibes-cafe/app/.env

cd /root && docker compose up -d --no-deps --force-recreate good-vibes-api