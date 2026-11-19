# RentalApp local MySQL API

Node.js HTTP (JavaScript) + MySQL using `mysql2/promise`. Requires Node.js 24 or newer and a running MySQL instance. XAMPP and Workbench are optional management tools.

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
```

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

Customer responses contain `id`, `name`, `phone`, `location`, `company`, `companyNo`, `companyLocation`, `rep`, and `repPhone`. IDs are generated from MySQL's auto-increment key: database ID `1` is displayed as `C-1001`. Use this public ID in item endpoints. Responses use `{ "data": ... }`; failures use `{ "error": "...", "fields": { ... } }` (field validation keys are optional).

Provide personal details, company details, or both. Any personal field requires name, phone and location; any company field requires company name, registration number and address. Representative name and phone are optional; nonempty representative phone numbers are format checked. Individual customers may leave the entire company section empty. Nonempty phone numbers must contain 9–12 digits. Values are trimmed and length checked using the same rules as the frontend. PUT is a full replacement: omitted fields become empty strings. The list excludes soft deleted records; restore retains the same ID and all details.

Example from PowerShell:

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/health
Invoke-RestMethod http://127.0.0.1:3001/api/customers -Method Post -ContentType 'application/json' -Body '{"name":"Test customer","phone":"0123456789","location":"Johor Bahru, Johor"}'
Invoke-RestMethod http://127.0.0.1:3001/api/customers
```

## Frontend

From the RentalApp root, run `npm run dev` in a second terminal. Vite proxies `/api` to `http://127.0.0.1:3001`. Customer lists and forms now read/write this API; demo customers are no longer loaded. Restart Vite after changing its configuration.

The proxy applies to Vite development. Existing deployment only builds the frontend; deploying this API requires a Node process and reverse proxy. Authentication is not implemented yet, and the API defaults to loopback for local development. Database credentials belong in the backend `.env`, not in React.

## Verify

```powershell
npm test
```

Tests exercise the HTTP request handler with request streams and an injected database pool, including CRUD, Undo, validation, parameter binding, missing records and lists over 100 rows. They also check schema upgrades and connection cleanup. They open no sockets and do not connect to a live database. Use `/api/health` and the frontend to verify your actual MySQL connection.
