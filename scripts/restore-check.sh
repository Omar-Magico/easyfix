#!/usr/bin/env bash
set -euo pipefail

BACKUP_PATH="${1:-}"
if [[ -z "$BACKUP_PATH" ]]; then
  echo "Usage: scripts/restore-check.sh /path/to/easy-fix-backup-directory" >&2
  exit 1
fi

DB_FILE="${BACKUP_PATH%/}/database.sql.gz"
UPLOADS_FILE="${BACKUP_PATH%/}/uploads.tar.gz"

if [[ ! -s "$DB_FILE" ]]; then
  echo "Missing or empty database backup: $DB_FILE" >&2
  exit 1
fi

if [[ ! -s "$UPLOADS_FILE" ]]; then
  echo "Missing or empty uploads backup: $UPLOADS_FILE" >&2
  exit 1
fi

if ! gzip -t "$DB_FILE"; then
  echo "Database gzip file failed integrity check." >&2
  exit 1
fi

if ! tar -tzf "$UPLOADS_FILE" >/dev/null; then
  echo "Uploads archive failed integrity check." >&2
  exit 1
fi

echo "Backup looks restorable:"
echo "- $DB_FILE"
echo "- $UPLOADS_FILE"
echo "No data was restored or overwritten."
