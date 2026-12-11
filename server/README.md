# RentalApp local MySQL API

Node.js HTTP (JavaScript) + MySQL using `mysql2/promise`. Requires Node.js 24 or newer and a running MySQL instance. XAMPP and Workbench are optional management tools.

## Backend structure

Code is organized by responsibility under `server/src/`. Customer and Machine use separate files in each layer.

| Location | Responsibility |
| --- | --- |
| `index.js` | Start the server and close it cleanly |
| `app.js` | Connect dependencies, route requests and catch errors |
| `config/` | Server port/host and MySQL configuration |
| `routes/` | Match URL paths and HTTP methods |
| `controllers/` | Read request bodies and send HTTP responses |
| `services/` | Coordinate validation, CRUD, soft deletion, Undo and TES suggestions |
| `repositories/` | SQL queries and parameter binding |
| `models/` | Column mappings and API response shapes |
| `validators/` | Validate bodies, IDs and condition changes |
| `middleware/` | Convert errors into consistent HTTP responses |
| `utils/` | JSON parsing/responses and database error helpers |
| `database/` | Connection pool, schema initialization and field upgrades |

Requests go through routes, controllers and services to repositories. Repositories access MySQL; services return data through controllers. Configuration and schema initialization run before the server starts. Shared frontend/backend validation rules remain in `src/utils/`.

## Setup

In Workbench, connect to your local MySQL instance and execute:

```sql
CREATE DATABASE IF NOT EXISTS rentalapp CHARACTER SET utf8mb4;
```

From this `server` folder:

```powershell
npm install
```

Create or edit `server/.env` to match your MySQL connection:

```env
HOST=127.0.0.1
PORT=3001
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=rentalapp
PROCESS_DEBUG=false
```

Process and Process Report are disabled for all accounts by default, including Super Admin. Set `PROCESS_DEBUG=true` in `server/.env` and restart the backend to enable these pages and their actions under the existing role permissions. Agreement saves continue to update their linked Processes when debug is off.

Enter your actual username and password locally. An empty password works only if that MySQL account has no password. Quote passwords containing `#`. `PORT` is the API port; `DB_PORT` is the MySQL port. `DATABASE_PATH` is no longer used. Old SQLite files are preserved but are not read or migrated.

```powershell
npm run dev
```

Use `npm start` without watch mode. Startup verifies the database connection, creates the `customers` table if missing, and adds any missing customer/company fields and `deleted_at` to an existing table. Existing records are preserved. The schema named by `DB_NAME` must already exist, and the account needs CREATE, ALTER and read/write permissions for this table. The API starts only after database initialization succeeds.

## Endpoints

| Method | Path | Result |
| --- | --- | --- |
| GET | `/api/health` | Queries MySQL and reports `provider: mysql` |
| GET | `/api/customers` | All active customers, newest first |
| GET | `/api/customers/:id` | One active customer |
| POST | `/api/customers` | Creates a customer |
| PUT | `/api/customers/:id` | Replaces all customer form fields |
| DELETE | `/api/customers/:id` | Soft deletes a customer; returns 204 |
| POST | `/api/customers/:id/restore` | Restores a deleted customer for Undo |

Customer responses contain `id`, `name`, `phone`, `location`, `company`, `companyNo`, `companyLocation`, `rep`, `repPhone`, and `createdAt` (an ISO timestamp). Customer IDs are stored as UUIDs in MySQL (`CHAR(36)`) and returned unchanged by the API. New customers receive server-generated UUID v4 IDs. Startup migrates existing numeric customer IDs to UUIDs without changing other customer fields, including soft-deletion status. Use the UUID in item endpoints. Responses use `{ "data": ... }`; failures use `{ "error": "...", "fields": { ... } }` (field validation keys are optional).

Provide personal details, company details, or both. Any personal field requires name, phone and location; any company field requires company name, registration number and address. Representative name and phone are optional; nonempty representative phone numbers are format checked. Individual customers may leave the entire company section empty. Nonempty phone numbers must contain 9–12 digits. Values are trimmed and length checked using the same rules as the frontend. PUT is a full replacement: omitted fields become empty strings. The list excludes soft deleted records; restore retains the same ID and all details.

Example from PowerShell:

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/health
Invoke-RestMethod http://127.0.0.1:3001/api/customers -Method Post -ContentType 'application/json' -Body '{"name":"Test customer","phone":"0123456789","location":"Johor Bahru, Johor"}'
Invoke-RestMethod http://127.0.0.1:3001/api/customers
```

## Machine API

Startup also creates the `machines` table if it does not exist. Money uses `DECIMAL(12,2)`; machine IDs are generated by MySQL and exposed as `M-1001`, `M-1002`, etc.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/api/machines` | All active machines |
| GET | `/api/machines/next-tes-no` | Suggested next TES number, accounting for deleted records |
| GET | `/api/machines/:id` | One active machine |
| POST | `/api/machines` | Creates a machine |
| PUT | `/api/machines/:id` | Replaces all machine fields |
| PATCH | `/api/machines/:id/condition` | Updates only `condition` (`new` or `used`) |
| DELETE | `/api/machines/:id` | Soft deletes a machine; returns 204 |
| POST | `/api/machines/:id/restore` | Restores a deleted machine for Undo |

Create and update accept `supplier`, `condition`, `cost`, `type`, `brand`, `model`, `frpValue`, `tesNo`, `unitNo`, `engineNo`, and `serialNo`. Supplier, condition, cost, type, brand, model, TES number and unit number are required. FRP value, engine number and serial number are optional. Amounts must be nonnegative, with at most two decimal places, up to RM9,999,999,999.99; zero is valid. An omitted FRP value is stored as NULL.

TES and unit numbers are unique, ignoring case. Deleted machines retain their identifiers so Undo can restore them safely. Duplicate identifiers return HTTP 409 and a field error. Number suggestions are advisory; concurrent saves are protected by database UNIQUE indexes. PUT replaces the entire form; use PATCH for the condition toggle so it cannot overwrite other fields.

## Frontend

From the RentalApp root, run `npm run dev` in a second terminal. Vite proxies `/api` to `http://127.0.0.1:3001`. Customer and Machine lists and forms now read/write this API. Demo records are preserved for UI testing but are not loaded into these pages. Restart Vite after changing its configuration.

The proxy applies to Vite development. Production uses a Node process behind a reverse proxy; see Deploying to EC2 below. The API defaults to loopback for local development. Database credentials belong in the backend `.env`, not in React.

## Verify

```powershell
npm test
```

Tests exercise the HTTP request handler with request streams and an injected database pool, including CRUD, Undo, validation, parameter binding, missing records and lists over 100 rows. They also check schema upgrades and connection cleanup. They open no sockets and do not connect to a live database. Use `/api/health` and the frontend to verify your actual MySQL connection.

## Employee login accounts

The login page authenticates against MySQL. There is no public registration or administrator creation page. Only a signed-in account with the server-side role `super_admin` can list or create employee accounts at `/api/employees`. Ordinary employees cannot access this page or API. Account creation always assigns the employee role, ignoring client-submitted roles.

The operator configures `SUPER_ADMIN_USERNAME` and `SUPER_ADMIN_PASSWORD_HASH` in `server/.env`. The hash format is a 16-byte hexadecimal salt, a colon, and a 64-byte scrypt hash. Startup provisions this account only if its username does not exist; it never resets existing passwords. Restart the backend after changing this configuration. Do not commit this file.

Passwords are stored as salted scrypt hashes. Sessions use HttpOnly, SameSite=Strict cookies and hashed tokens in MySQL. Normal sessions last one day; Remember me lasts 30 days. Logout revokes the session. Business APIs require a valid session, while `/api/health` remains public. Employee accounts use UUID IDs; account responses never contain passwords or password hashes.

## Deploying to EC2

`.github/workflows/deploy-backend.yml` runs on every push to `main` that changes `server/`, or by hand from the Actions tab. It runs `npm test`, uploads `server/` (with its packages, without `test/`, `deploy/` and `.env`) plus the shared `src/utils/` and `src/constants/machineTypes.js` to `/opt/rental-backend/releases/<time>-<commit>`, points `current` at its `server/` folder, restarts the service and checks `/api/health`. If the health check fails it switches back to the previous release and the run fails. The newest 5 releases are kept. It uses the same `EC2_SSH_KEY` and `AWS_ROLE_ARN` secrets as the frontend deploy.

The workflow stops before uploading anything until the server has this one-time setup. `server/deploy/setup-server.sh` does steps 2–6 in one go: copy it to the server and run `sudo bash setup-server.sh` (it asks for the database account and the Super Admin password). To do it by hand instead, as an administrator:

1. Node.js 24 or newer, and MySQL with the `rentalapp` database and an account that can create and alter its tables.
2. The folder, owned by the deploy user:

   ```bash
   sudo mkdir -p /opt/rental-backend/shared /opt/rental-backend/releases
   sudo chown -R rentaldeploy: /opt/rental-backend
   ```

3. `/opt/rental-backend/shared/.env` with the server's settings (same keys as the local `.env` above, `HOST=127.0.0.1`, `PORT=3001`, plus `SUPER_ADMIN_USERNAME` and `SUPER_ADMIN_PASSWORD_HASH`), then `chmod 600` it. Every release links to this file; it is never uploaded from GitHub.
4. A systemd service at `/etc/systemd/system/rental-backend.service` (use the path from `which node`):

   ```ini
   [Unit]
   Description=RentalApp backend
   After=network.target mysql.service

   [Service]
   User=rentaldeploy
   WorkingDirectory=/opt/rental-backend/current
   ExecStart=/usr/bin/node --env-file-if-exists=.env src/index.js
   Restart=on-failure

   [Install]
   WantedBy=multi-user.target
   ```

   Then `sudo systemctl daemon-reload && sudo systemctl enable rental-backend`. It starts after the first deploy creates `current`.
5. Let the deploy user restart it without a password, in `/etc/sudoers.d/rental-backend` (edit with `sudo visudo -f`; check the paths with `which systemctl journalctl`):

   ```text
   rentaldeploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart rental-backend, /usr/bin/journalctl -u rental-backend -n 30 --no-pager
   ```

6. In the web server for the site, send `/api/` to the backend, for example in nginx:

   ```nginx
   location /api/ {
     proxy_pass http://127.0.0.1:3001;
     proxy_set_header Host $host;
     proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
   }
   ```

Repository variables `BACKEND_ROOT`, `BACKEND_SERVICE` and `BACKEND_PORT` override `/opt/rental-backend`, `rental-backend` and `3001`.
