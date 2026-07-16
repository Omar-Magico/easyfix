# Easy-Fix

Easy-Fix is an Arabic RTL Node.js website for a mobile repair center. It includes public pages for phones, accessories, screen protectors, maintenance services, and spare parts, plus an admin panel for managing storefront data.

## Requirements

- Node.js `20.x` or `22.x`; Node.js `22.x` is recommended for production.
- npm with `package-lock.json` support.
- MySQL for production.
- Persistent writable upload directory for product images.
- HTTPS in production.

## Runtime

- Entry file: `server.js`
- Start command: `npm start`
- Admin page: `/admin`
- Health endpoint: `/healthz`
- Readiness endpoint: `/readyz`
- Public data API: `/api/products`, `/api/settings`

## Data Storage

Production data is stored in MySQL. JSON fallback is only available for local development when `ALLOW_LEGACY_JSON_STORAGE=true`.

Images are not stored in MySQL. Uploaded image files are stored in `UPLOAD_DIR`, and product records store relative public paths such as:

```text
/uploads/phones/samsung/example.webp
/uploads/accessories/chargers/samsung/example.webp
```

This means a complete backup must include both MySQL and `UPLOAD_DIR`.

## Local Development

Install dependencies:

```bash
npm ci
```

Run locally with JSON fallback only for development:

Windows PowerShell:

```powershell
$env:NODE_ENV="development"
$env:ALLOW_LEGACY_JSON_STORAGE="true"
$env:ADMIN_USERNAME="Easy_Admin_Fix"
$env:ADMIN_PASSWORD="local-only-password"
npm run dev
```

Linux/macOS:

```bash
NODE_ENV=development ALLOW_LEGACY_JSON_STORAGE=true ADMIN_USERNAME=Easy_Admin_Fix ADMIN_PASSWORD=local-only-password npm run dev
```

The batch files `start-dev.bat` and `start-server.bat` are convenience helpers for Windows local development.

## Production Environment Variables

Set these in the hosting control panel, process manager, or protected environment file:

```text
NODE_ENV=production
HOST=0.0.0.0
PORT=<provided-by-hosting>

MYSQL_HOST=localhost
MYSQL_PORT=3306
MYSQL_DATABASE=easy_fix
MYSQL_USER=easy_fix_user
MYSQL_PASSWORD=<secure-password>
MYSQL_TABLE_PREFIX=easyfix
MYSQL_CONNECTION_LIMIT=10
MYSQL_SSL=false
MYSQL_SSL_CA_PATH=
MYSQL_SSL_ALLOW_INSECURE=false

UPLOAD_DIR=/absolute/persistent/uploads/path
MAX_UPLOAD_SIZE_MB=5
MAX_IMAGE_WIDTH=8000
MAX_IMAGE_HEIGHT=8000
MAX_IMAGE_PIXELS=40000000

ADMIN_USERNAME=Easy_Admin_Fix
ADMIN_PASSWORD_HASH=<generated-pbkdf2-hash>
SESSION_SECRET=<at-least-32-random-characters>
SESSION_TTL_MINUTES=60
SECURITY_CLEANUP_INTERVAL_HOURS=12

TRUST_PROXY=false
ALLOWED_ORIGINS=https://example.com
LOG_LEVEL=info
ALLOW_LEGACY_JSON_STORAGE=false
```

You can use `DATABASE_URL` instead of separate `MYSQL_*` values. If both are supplied, `DATABASE_URL` takes precedence.

## Admin Password Setup

Generate a password hash:

```bash
npm run admin:hash-password
```

Use the generated value as `ADMIN_PASSWORD_HASH`.

Never commit plaintext passwords. `ADMIN_PASSWORD` is development-only and is rejected when `NODE_ENV=production`.

## MySQL Setup

Run schema migrations. Migrations create the Easy-Fix MySQL tables; do not create the tables manually in phpMyAdmin:

```bash
npm run db:migrate
```

Import legacy JSON data only when moving local data into MySQL:

```bash
npm run db:import-json -- --dry-run
npm run db:import-json
```

Import defaults are intentionally conservative:

- Missing source files fail clearly. They are never treated as empty data.
- Products are inserted only when their IDs do not already exist.
- Existing products are skipped by default.
- Settings are inserted only when the main settings row does not already exist.
- Existing settings are skipped by default.
- Records missing from JSON are never deleted from MySQL.

To update existing rows, use:

```bash
npm run db:import-json -- --update-existing
```

When `--update-existing` is used, newer MySQL records are protected from older JSON data. Override that protection only with:

```bash
npm run db:import-json -- --update-existing --force-older
```

After production is live, MySQL is the canonical store. Do not use JSON import as a routine sync mechanism.

If legacy products reference `/uploads/...`, import legacy image files into the persistent production `UPLOAD_DIR`:

```bash
npm run uploads:reorganize:dry-run
npm run uploads:reorganize
npm run uploads:import -- --dry-run
npm run uploads:import
```

Product uploads are organized as `phones/<phone-brand>/...` and `accessories/<category>/<accessory-brand>/...`; unbranded accessories use `unbranded`. The release ZIP may contain first-deployment image assets in `legacy-data/uploads/`. That folder is migration input only; runtime uploads are always served from `UPLOAD_DIR`.

After production environment variables are configured, run:

```bash
npm run deploy:verify
```

This non-destructive command checks Node.js support, production configuration, placeholder-secret rejection, MySQL connectivity, migrations, required tables, product/order consistency, and `UPLOAD_DIR` read/write access. It creates and removes one temporary upload test file.

## Image Upload Safety

The server validates uploaded image structure and dimensions and accepts only JPEG, PNG, and WebP. It rejects truncated files, fake headers, active or mismatched content such as SVG, HTML, JavaScript, executables, and archives.

Uploaded files receive random filenames. Public product data stores relative `/uploads/...` paths, not absolute filesystem paths.

## Product Reorder Contract

`PATCH /api/products/reorder` accepts a partial or complete ordered list of product IDs. The backend rejects empty lists, duplicate IDs, and unknown IDs. For partial lists, the requested products are placed into the positions previously occupied by those same products while all other products keep their relative positions. The backend then writes sequential unique `sort_order` values and never deletes or reinserts product records.

## Tests And Checks

```bash
npm ci
npm run check
npm test
npm run release:check
```

With a configured test MySQL database:

```bash
npm run test:mysql
```

MySQL integration tests require `TEST_DATABASE_URL` or `TEST_MYSQL_*` variables and refuse database names that do not look test-only unless `TEST_MYSQL_ALLOW_NON_TEST_DATABASE=true` is explicitly supplied.

## What To Upload

Use `npm run release:build` to create a clean release ZIP under `release/`.

Upload:

- Source files, `lib/`, `public/`, and required scripts.
- `package.json` and `package-lock.json`.
- `data/products.json` and `data/settings.json` when doing the first legacy import.
- `.env.example` and deployment documentation.

Do not upload:

- `node_modules/`; run `npm ci --omit=dev` on the server.
- `.env`, `.git`, `.agents`, logs, coverage, backups, local test files, old ZIP files.
- `data/uploads/` as the runtime upload directory. The release builder may include old images under `legacy-data/uploads/` only as migration assets.

`UPLOAD_DIR` must remain outside directories replaced during code deployment. A complete backup requires both MySQL and `UPLOAD_DIR`. The current brand order in settings is intentional and should not be reordered during migration.

First deployment order:

1. Configure environment variables.
2. Create persistent `UPLOAD_DIR`.
3. Run `npm ci --omit=dev`.
4. Run `npm run db:migrate`.
5. Run `npm run db:import-json -- --dry-run`.
6. Run `npm run db:import-json`.
7. Run `npm run uploads:import -- --dry-run`.
8. Run `npm run uploads:import`.
9. Start or restart the application.
10. Verify products, settings, and images with `npm run deploy:verify` and browser checks.
11. Back up MySQL and `UPLOAD_DIR`.

Responsive verification remains a separate optional/manual task before launch on real devices.

## Deployment Guides

- [cPanel deployment](CPANEL_DEPLOY.md)
- [VPS deployment](VPS_DEPLOY.md)
- [Backup and restore](BACKUP_RESTORE.md)
- [Release deployment](RELEASE_DEPLOY.md)
- [Release checklist](RELEASE_CHECKLIST.md)
- [MySQL setup notes](MYSQL_SETUP.md)
- [Arabic project summary](PROJECT_SUMMARY_AR.txt)

## Operations Notes

- `/healthz` verifies the Node.js process is alive.
- `/readyz` verifies MySQL connectivity and upload-directory write access in production. In local JSON fallback mode it verifies that the local storage path and uploads are usable.
- Use HTTPS in production.
- Set `TRUST_PROXY=true` only behind a trusted reverse proxy.
- Do not delete `UPLOAD_DIR` during code deployments.
- Do not upload `node_modules/` to production; run `npm ci --omit=dev` instead.
