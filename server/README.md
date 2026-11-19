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

Enter your actual username and password locally. An empty password works only if that MySQL account has no password. Quote passwords containing `#`. `PORT` is the API port; `DB_PORT` is the MySQL port.

```powershell
npm run dev
```

Use `npm start` without watch mode. Startup verifies the MySQL connection before starting the API. The database named by `DB_NAME` must already exist.

## Health check

GET `/api/health` queries MySQL and reports `provider: mysql`.

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/health
```

## Frontend

From the RentalApp root, run `npm run dev` in a second terminal. Vite proxies `/api` to `http://127.0.0.1:3001`. Restart Vite after changing its configuration.

The proxy applies to Vite development. Existing deployment only builds the frontend; deploying this API requires a Node process and reverse proxy. The API defaults to loopback for local development. Database credentials belong in the backend `.env`, not in React.
