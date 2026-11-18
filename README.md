# RentalApp

Battery rental app — frontend only (React + JavaScript, built with Vite).

## Run locally

```bash
npm install
npm run dev
```

## Deploy (GitHub → EC2)

Every push to `main` runs [`.github/workflows/deploy-frontend.yml`](.github/workflows/deploy-frontend.yml):
it builds the site (`npm run build` → `dist/`), briefly opens SSH on the
server's security group for the GitHub runner, uploads `dist/` to the server,
then closes SSH again. It can also be started by hand from the **Actions** tab.

### One-time setup on GitHub

Under **Settings → Secrets and variables → Actions**:

| Kind | Name | Value |
|---|---|---|
| Secret | `AWS_ROLE_ARN` | Already set (used by the AWS connection test) |
| Secret | `EC2_SSH_KEY` | Private SSH key that can log in to the server (whole file, including the `BEGIN`/`END` lines) |
| Variable | `EC2_HOST` | Server address, e.g. its public IP |
| Variable | `EC2_USER` | Optional. Defaults to `ec2-user` (Amazon Linux) |
| Variable | `DEPLOY_DIR` | Optional. Defaults to `/var/www/rental` |

The AWS role also needs permission to **remove** security group rules
(`ec2:RevokeSecurityGroupIngress`), not only to add them.

### One-time setup on the server

The deploy user needs passwordless `sudo` (the default for `ec2-user`).
A web server must serve `DEPLOY_DIR`. Example for Nginx on Amazon Linux 2023:

```bash
sudo dnf install -y nginx
sudo systemctl enable --now nginx
```

`/etc/nginx/conf.d/rental.conf`:

```nginx
server {
    listen 80;
    server_name rental.aiosnova.com;
    root /var/www/rental;
    index index.html;

    # Single-page app: unknown paths fall back to index.html
    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

Each deploy keeps the previous version in `/var/www/rental.previous`, so a bad
release can be rolled back on the server by swapping the two folders.
