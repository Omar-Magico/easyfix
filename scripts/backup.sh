#!/usr/bin/env bash
set -euo pipefail

require_var() {
  local name="$1"
  if [[ -z "${!name:-}" ]]; then
    echo "Missing required environment variable: $name" >&2
    exit 1
  fi
}

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Required command not found: $1" >&2
    exit 1
  fi
}

require_var "MYSQL_DATABASE"
require_var "UPLOAD_DIR"

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date -u +%Y%m%d-%H%M%S)"
OUTPUT_DIR="${BACKUP_DIR%/}/easy-fix-${TIMESTAMP}"
DB_FILE="${OUTPUT_DIR}/database.sql.gz"
UPLOADS_FILE="${OUTPUT_DIR}/uploads.tar.gz"

if [[ -e "$OUTPUT_DIR" ]]; then
  echo "Backup output already exists: $OUTPUT_DIR" >&2
  exit 1
fi

if [[ ! -d "$UPLOAD_DIR" ]]; then
  echo "UPLOAD_DIR does not exist: $UPLOAD_DIR" >&2
  exit 1
fi

require_command "mysqldump"
require_command "gzip"
require_command "tar"

mkdir -p "$OUTPUT_DIR"

MYSQL_ARGS=()
if [[ -n "${MYSQL_DEFAULTS_FILE:-}" ]]; then
  if [[ ! -f "$MYSQL_DEFAULTS_FILE" ]]; then
    echo "MYSQL_DEFAULTS_FILE does not exist: $MYSQL_DEFAULTS_FILE" >&2
    exit 1
  fi
  MYSQL_ARGS+=( "--defaults-extra-file=$MYSQL_DEFAULTS_FILE" )
else
  MYSQL_ARGS+=( "--host=${MYSQL_HOST:-localhost}" "--port=${MYSQL_PORT:-3306}" )
  if [[ -n "${MYSQL_USER:-}" ]]; then
    MYSQL_ARGS+=( "--user=$MYSQL_USER" )
  fi
  echo "No MYSQL_DEFAULTS_FILE supplied. mysqldump will use MySQL defaults or protected environment." >&2
fi

mysqldump "${MYSQL_ARGS[@]}" --single-transaction --routines --triggers "$MYSQL_DATABASE" | gzip > "$DB_FILE"
tar -czf "$UPLOADS_FILE" -C "$UPLOAD_DIR" .

if [[ ! -s "$DB_FILE" ]]; then
  echo "Database backup was not created or is empty." >&2
  exit 1
fi

if [[ ! -s "$UPLOADS_FILE" ]]; then
  echo "Uploads backup was not created or is empty." >&2
  exit 1
fi

cat > "${OUTPUT_DIR}/manifest.txt" <<MANIFEST
Easy-Fix backup
Created UTC: $(date -u +"%Y-%m-%dT%H:%M:%SZ")
Database: ${MYSQL_DATABASE}
Upload dir: ${UPLOAD_DIR}
Database file: $(basename "$DB_FILE")
Uploads file: $(basename "$UPLOADS_FILE")
MANIFEST

echo "Backup completed: $OUTPUT_DIR"
