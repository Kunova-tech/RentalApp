#!/usr/bin/env bash
# One-time EC2 setup for the RentalApp backend. Run on the server as an administrator:
#
#   sudo bash setup-server.sh
#
# It asks for the database account and a Super Admin password, then:
#   1. creates /opt/rental-backend/shared/.env (owned by rentaldeploy, mode 600)
#   2. creates and enables the rental-backend systemd service
#   3. lets rentaldeploy restart that service without a password (for GitHub deploys)
#   4. sends /api/ to the backend in the site's nginx config (backed up first)
# Safe to run again: an existing .env is kept unless you choose to replace it.
set -euo pipefail

DEPLOY_USER=rentaldeploy
ROOT=/opt/rental-backend
SERVICE=rental-backend
PORT=3001
SITE_ROOT=/var/www/rental-site

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
ok() { printf '  \033[32m✓\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
die() { printf '\n  \033[31m✗ %s\033[0m\n\n' "$*" >&2; exit 1; }

ask() { # ask VAR "Question" "default"
  local answer
  read -rp "  $2${3:+ [$3]}: " answer
  printf -v "$1" '%s' "${answer:-$3}"
}

ask_secret() { # ask_secret VAR "Question"
  local answer
  read -rsp "  $2: " answer
  echo
  printf -v "$1" '%s' "$answer"
}

# Writes KEY='value' so Node reads the value exactly as typed
env_line() {
  local key=$1 value=$2
  if [[ $value != *"'"* ]]; then
    printf "%s='%s'\n" "$key" "$value"
  elif [[ $value != *'"'* && $value != *'\'* ]]; then
    printf '%s="%s"\n' "$key" "$value"
  else
    die "$key can't contain both ' and \" (or ' and \\). Please choose another value."
  fi
}

# ---------------------------------------------------------------- checks
say "RentalApp backend · server setup"

[ "$(id -u)" -eq 0 ] || die "Run this with sudo: sudo bash $0"
id "$DEPLOY_USER" >/dev/null 2>&1 || die "The user $DEPLOY_USER does not exist on this server."

NODE_BIN=$(command -v node || true)
[ -n "$NODE_BIN" ] || die "Node.js is not installed (version 24 or newer is needed)."
NODE_BIN=$(readlink -f "$NODE_BIN")
NODE_MAJOR=$("$NODE_BIN" -p 'process.versions.node.split(".")[0]')
[ "$NODE_MAJOR" -ge 24 ] || die "The backend needs Node.js 24 or newer; this server has $("$NODE_BIN" -v)."
case "$NODE_BIN" in
  /home/* | /root/*) die "Node.js is installed inside a home folder ($NODE_BIN), which the service can't use. Install Node.js 24 system-wide first." ;;
esac
ok "Node.js $("$NODE_BIN" -v) at $NODE_BIN"

SYSTEMCTL_BIN=$(command -v systemctl) || die "systemctl was not found."
JOURNALCTL_BIN=$(command -v journalctl) || die "journalctl was not found."

# ---------------------------------------------------------------- 1. folder and .env
say "1/4  Settings file ($ROOT/shared/.env)"

install -d -o "$DEPLOY_USER" -g "$(id -gn "$DEPLOY_USER")" "$ROOT" "$ROOT/shared" "$ROOT/releases"
ENV_FILE=$ROOT/shared/.env

write_env=yes
if [ -f "$ENV_FILE" ]; then
  ask replace "$ENV_FILE already exists. Replace it? (y/N)" "N"
  [[ $replace =~ ^[Yy] ]] || write_env=no
fi

if [ "$write_env" = yes ]; then
  echo "  Database account (the one you created in MySQL):"
  ask DB_HOST "Host" "127.0.0.1"
  ask DB_PORT "Port" "3306"
  ask DB_NAME "Database name" "rentalapp"
  ask DB_USER "Username" "rentalapp"
  ask_secret DB_PASSWORD "Password (hidden)"

  if command -v mysql >/dev/null; then
    if MYSQL_PWD="$DB_PASSWORD" mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -e 'SELECT 1' "$DB_NAME" >/dev/null 2>&1; then
      ok "Connected to MySQL as $DB_USER"
    else
      die "Could not connect to MySQL with that account. Check the username, password and database name, then run this again."
    fi
  else
    warn "mysql client not found, so the database login could not be tested here."
  fi

  echo
  echo "  Super Admin (the first login for the website):"
  while :; do
    ask SA_USER "Username" "superadmin"
    SA_USER=$(printf '%s' "$SA_USER" | tr '[:upper:]' '[:lower:]')
    [[ $SA_USER =~ ^[a-z0-9][a-z0-9._@+-]{2,79}$ ]] && break
    warn "Use 3–80 letters, numbers or . _ @ + -"
  done
  while :; do
    ask_secret SA_PASSWORD "Password (10–128 characters, hidden)"
    if [ "${#SA_PASSWORD}" -lt 10 ] || [ "${#SA_PASSWORD}" -gt 128 ]; then
      warn "The password must be 10–128 characters."
      continue
    fi
    ask_secret SA_AGAIN "Type it again"
    [ "$SA_PASSWORD" = "$SA_AGAIN" ] && break
    warn "The two passwords don't match."
  done
  # Same format the backend checks: 16-byte hex salt ":" 64-byte scrypt hash
  SA_HASH=$(PW="$SA_PASSWORD" "$NODE_BIN" -e 'const c=require("crypto");const s=c.randomBytes(16).toString("hex");process.stdout.write(s+":"+c.scryptSync(process.env.PW,s,64).toString("hex"))')
  unset SA_PASSWORD SA_AGAIN

  (
    umask 077
    {
      echo "HOST=127.0.0.1"
      echo "PORT=$PORT"
      env_line DB_HOST "$DB_HOST"
      env_line DB_PORT "$DB_PORT"
      env_line DB_NAME "$DB_NAME"
      env_line DB_USER "$DB_USER"
      env_line DB_PASSWORD "$DB_PASSWORD"
      echo "SUPER_ADMIN_USERNAME=$SA_USER"
      echo "SUPER_ADMIN_PASSWORD_HASH=$SA_HASH"
    } >"$ENV_FILE.tmp"
  )
  unset DB_PASSWORD
  chown "$DEPLOY_USER:" "$ENV_FILE.tmp"
  chmod 600 "$ENV_FILE.tmp"
  mv "$ENV_FILE.tmp" "$ENV_FILE"
  ok "Saved $ENV_FILE (only $DEPLOY_USER can read it)"
else
  chown "$DEPLOY_USER:" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  ok "Kept the existing $ENV_FILE"
fi

# ---------------------------------------------------------------- 2. service
say "2/4  Service ($SERVICE)"

cat >/etc/systemd/system/$SERVICE.service <<UNIT
[Unit]
Description=RentalApp backend
After=network.target mysql.service mysqld.service mariadb.service

[Service]
User=$DEPLOY_USER
WorkingDirectory=$ROOT/current
ExecStart=$NODE_BIN --env-file-if-exists=.env src/index.js
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT
"$SYSTEMCTL_BIN" daemon-reload
"$SYSTEMCTL_BIN" enable "$SERVICE" >/dev/null 2>&1
ok "Created and enabled $SERVICE (it starts with the first deploy)"

# ---------------------------------------------------------------- 3. sudo rule
say "3/4  Permission for GitHub deploys to restart it"

SUDOERS=/etc/sudoers.d/$SERVICE
printf '%s ALL=(root) NOPASSWD: %s restart %s, %s -u %s -n 30 --no-pager\n' \
  "$DEPLOY_USER" "$SYSTEMCTL_BIN" "$SERVICE" "$JOURNALCTL_BIN" "$SERVICE" >"$SUDOERS.tmp"
chmod 440 "$SUDOERS.tmp"
visudo -cf "$SUDOERS.tmp" >/dev/null || { rm -f "$SUDOERS.tmp"; die "The sudo rule failed its check; nothing was changed."; }
mv "$SUDOERS.tmp" "$SUDOERS"
ok "$DEPLOY_USER may run: sudo systemctl restart $SERVICE"

# ---------------------------------------------------------------- 4. nginx
say "4/4  Website: send /api/ to the backend"

SNIPPET="location /api/ { proxy_pass http://127.0.0.1:$PORT; proxy_set_header Host \$host; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; }"
manual_nginx() {
  warn "$1"
  echo "    Add this inside the site's server { } block, then run: sudo nginx -t && sudo systemctl reload nginx"
  echo "    $SNIPPET"
}

if ! command -v nginx >/dev/null; then
  manual_nginx "nginx was not found."
else
  mapfile -t confs < <(grep -rlsF "$SITE_ROOT" /etc/nginx/ 2>/dev/null | grep -vE '\.bak|~$' || true)
  # sites-enabled usually links to sites-available: keep one real file per config
  mapfile -t confs < <(for f in "${confs[@]}"; do readlink -f "$f"; done | sort -u)
  if [ "${#confs[@]}" -ne 1 ]; then
    manual_nginx "Found ${#confs[@]} nginx files mentioning $SITE_ROOT, so it was not changed automatically."
  elif grep -qE 'location[[:space:]]+/api/?[[:space:]]*\{' "${confs[0]}"; then
    ok "${confs[0]} already has a /api/ location"
  else
    conf=${confs[0]}
    backup="$conf.bak-$(date +%Y%m%d%H%M%S)"
    cp -p "$conf" "$backup"
    # Add the location right after each "root .../rental-site..." line
    awk -v site="$SITE_ROOT" -v snippet="$SNIPPET" '
      { print }
      $1 == "root" && index($0, site) { match($0, /^[[:space:]]*/); print substr($0, 1, RLENGTH) snippet }
    ' "$backup" >"$conf"
    if nginx -t >/dev/null 2>&1; then
      "$SYSTEMCTL_BIN" reload nginx
      ok "Added /api/ to $conf and reloaded nginx (backup: $backup)"
    else
      cp -p "$backup" "$conf"
      manual_nginx "nginx rejected the change, so $conf was restored."
    fi
  fi
fi

say "Done."
echo "  Next: run \"Deploy backend to EC2\" in GitHub Actions (or tell Claude)."
echo "  The first deploy starts $SERVICE, creates the tables and the Super Admin login."
echo
