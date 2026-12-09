# RentalApp desktop (MySQL)

The desktop entry starts a private loopback API and serves the built React app
from the same origin. MySQL remains a separately installed service. The packaged
Windows app requires a device-bound offline license.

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
  Each successful installer build appends the package version, UTC build time, and
  installer filenames to `desktop-release/build-history.jsonl`. Set `version` in
  the root `package.json` when preparing a new release.
- Build on Windows with network access (or prepopulated Electron/builder caches).
- Both root and server dependencies must be installed before packaging.
- Backend dependencies are copied explicitly from `server/node_modules`.
  The `afterPack` check loads the packaged MySQL driver and backend modules;
  packaging fails if a required module was omitted.
- No database password or `.env` file is included in the installer.
- The first packaged Windows launch asks the operator to import a license, then
  prompts for a machine-specific `.env`.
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

## Issue a Windows license

1. Ask the customer to open RentalApp and copy the Device ID from the activation dialog.
2. Build the standalone Windows signing app with `npm run license:build`. Its
   installer and build history are in `desktop-release/license-manager/`.
   Install it on the signing computer and open **RentalApp License Manager**.
   Use **Import Signing Key** with the company's existing
   `rentalapp-license-private.pem` if the key is not already in the Windows
   user's `.ssh` folder. Enter the customer name and Device ID, choose
   **Generate License**, and save the file. Transfer the private key separately
   through a secure company channel.

   The equivalent command is:

   ```powershell
   npm run license:issue -- "ABC Rental" "RNT-11223344-55667788-99AABBCC-DDEEFF00" "abc-rental.license"
   ```

   The signing command reads `~/.ssh/rentalapp-license-private.pem` by default.
   Pass a fourth argument to use a different private key path. Only the matching
   `electron/license-public.pem` is included in the installer. Keep a secure backup
   of the private key and of each issued license file.
3. Send the `.license` to the customer. They select **Import License** in RentalApp.
   The installer works offline and each license is permanent for the specified device.
   The same license can be imported again if app data is removed and the Windows
   device UUID is unchanged. For a replacement device, issue a new license.
   Previous offline licenses cannot be revoked remotely.

## Before customer delivery

Test the actual installed application on a disconnected
Windows machine, including MySQL errors, login, CRUD, agreement printing,
upgrades, repeated launch and clean shutdown. Test after installing a printer
driver where printing is required. Keep database backups outside the installer.
