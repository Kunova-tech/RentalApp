# RentalApp desktop (MySQL)

The desktop entry starts a private loopback API and serves the built React app
from the same origin. MySQL remains a separately installed service. The existing
web/EC2 start scripts are unchanged. This first desktop stage does not implement
license activation or install MySQL.

## Development

1. Start MySQL Server. The database configured in `server/.env` must already exist.
2. Keep the current MySQL credentials and optional Super Admin seed in `server/.env`.
3. Install root dependencies and backend dependencies: `npm ci` and `npm --prefix server ci`.
4. If Electron's binary was not downloaded during installation, run
   `node node_modules/electron/install.js` on a machine with network access.
5. Run `npm run desktop:dev`. This builds the UI and opens Electron. No separate
   Vite or API terminal is required. The private API uses a dynamically assigned
   port, so it can coexist with the web development server.
6. After editing React files, rerun `desktop:dev` to rebuild. This command does
   not currently provide hot reload. `desktop:start` opens the last build.

## Packaging

- `npm run desktop:pack`: create an unpacked application for testing.
- `npm run desktop:build`: create a Windows x64 NSIS installer in `desktop-release/`.
- Build on Windows with network access (or prepopulated Electron/builder caches).
- Both root and server dependencies must be installed before packaging.
- Backend dependencies are copied explicitly from `server/node_modules`.
  The `afterPack` check loads the packaged MySQL driver and backend modules;
  packaging fails if a required module was omitted.
- No database password or `.env` file is included in the installer.
- The first packaged launch asks the operator to select a machine-specific `.env`.
  It is copied to `app.getPath('userData')/config/database.env`, normally under
  `%APPDATA%/RentalApp`. Treat this file as confidential and restrict access to it.
- To correct saved settings, close the app and edit that configuration file.
- The target machine requires a running MySQL Server, an existing database and
  a dedicated MySQL account with the privileges required by startup migrations.
  Existing Super Admin accounts are reused; a new database needs the configured
  `SUPER_ADMIN_USERNAME` and `SUPER_ADMIN_PASSWORD_HASH` as described in the server README.
- The desktop does not use external web resources; fonts fall back to local fonts.
- Application updates must retain the same app identity and configuration path.
- This baseline installer has no configured signing certificate or automatic updates.

## Before customer delivery

Implement the offline license request/import flow and validate licenses in the
main process and API. Test the actual installed application on a disconnected
Windows machine, including MySQL errors, login, CRUD, agreement printing,
upgrades, repeated launch and clean shutdown. Test after installing a printer
driver where printing is required. Keep database backups outside the installer.
