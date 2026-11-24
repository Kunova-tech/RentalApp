# RentalApp

Battery rental app with a React + JavaScript frontend (Vite) and a local Node.js + MySQL backend.

Backend setup and API examples: [server/README.md](server/README.md).

## Run locally

```bash
npm install
npm run dev
```

## Frontend structure

Frontend code lives in `src/`. `App.jsx` defines routes and `main.jsx` starts React.

| Folder | Contents |
| --- | --- |
| `api/` | HTTP clients such as `customerApi.js` |
| `demodata/` | Customer and machine demo records |
| `pages/` | Feature folders: `agreement/`, `customer/`, `employee/`, `machine/`, `process/`, `report/`, `login/`, and `placeholder/`; each groups its page, specific panels, and local helpers |
| `layouts/` | Shared page layouts |
| `components/` | Reusable UI shared across pages |
| `hooks/` | Table state, action columns and media query hooks |
| `contexts/` | Language context and provider |
| `i18n/` | English and Chinese translations |
| `constants/` | Navigation items and machine type options |
| `utils/` | Customer display helpers and validation rules shared with the backend |
| `styles/` | All CSS stylesheets, including page, global, and shared component styles |

Demo records are kept separate from API clients. Customer and Machine pages read and write the API; demo records remain available for UI testing. Built-in machine type labels belong in `constants/machineTypes.js`. Type, Brand and Model names added with `+` are saved in MySQL's `machine_options` table and shared by the Add and Edit forms. The `+` dialog lists existing options and allows deleting them without changing existing machine records. Deleting an option physically removes its row; the name can be added again later. Existing machine values are imported once when creating or upgrading the option table, and are never automatically reimported on restart. Restart the backend after updating to create or upgrade the table automatically.

## Deploy (GitHub → EC2)

Every push to `main` runs [`.github/workflows/deploy-frontend.yml`](.github/workflows/deploy-frontend.yml):
it builds the site (`npm run build` → `dist/`), briefly opens SSH on the
server's security group for the GitHub runner, uploads the build as a new
release, switches the live site to it, then closes SSH again. It can also be
started by hand from the **Actions** tab.

### Server layout

| Item | Value |
|---|---|
| SSH user | `rentaldeploy` |
| EC2 host | `56.69.201.67` |
| Security group | `sg-049aabf00794d9373` |
| Releases | `/var/www/rental-site/releases/<date>-<commit>` |
| Live site | `/var/www/rental-site/current` → link to the newest release |
| Nginx config | `/etc/nginx/conf.d/rental.conf` |

The newest 5 releases are kept; older ones are deleted after each deploy.
On the very first deploy, if `current` is still a plain folder, it is kept as
`releases/before-deploy-<date>` and replaced with the link.

### One-time setup on GitHub

Under **Settings → Secrets and variables → Actions**:

| Kind | Name | Value |
|---|---|---|
| Secret | `AWS_ROLE_ARN` | Already set (used by the AWS connection test) |
| Secret | `EC2_SSH_KEY` | Private SSH key for `rentaldeploy` (whole file, including the `BEGIN`/`END` lines) |
| Variable | `EC2_HOST`, `EC2_USER`, `SITE_ROOT` | Optional. Only needed if the values in the table above change |

The AWS role also needs permission to **remove** security group rules
(`ec2:RevokeSecurityGroupIngress`), not only to add them.

### One-time setup on the server

- `rentaldeploy` must be able to write to `/var/www/rental-site` (to replace
  the `current` link) and `/var/www/rental-site/releases`. No `sudo` is needed.
- Nginx should serve the `current` link. In `/etc/nginx/conf.d/rental.conf`:

```nginx
server {
    listen 80;
    server_name rental.aiosnova.com;
    root /var/www/rental-site/current;
    index index.html;

    # Single-page app: unknown paths fall back to index.html
    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

### Roll back

On the server, point `current` at an older release:

```bash
cd /var/www/rental-site
ls releases
ln -sfn /var/www/rental-site/releases/<older-release> current.tmp && mv -Tf current.tmp current
```
