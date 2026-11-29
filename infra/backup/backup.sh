#!/bin/sh
# Daily pg_dump at $BACKUP_HOUR (container local time), keeps $BACKUP_KEEP_DAYS days.
# Run a one-off dump with:  docker compose exec backup /bin/sh /backup.sh now
set -eu

dump() {
  f="/backups/arise-$(date +%Y%m%d-%H%M).sql.gz"
  pg_dump --no-owner --clean --if-exists | gzip > "$f.tmp" && mv "$f.tmp" "$f"
  find /backups -name 'arise-*.sql.gz' -mtime +"${BACKUP_KEEP_DAYS:-14}" -delete
  echo "$(date -Iseconds) backup written: $f"
}

if [ "${1:-}" = "now" ]; then dump; exit 0; fi

echo "backup service: daily at ${BACKUP_HOUR:-04}:00, keeping ${BACKUP_KEEP_DAYS:-14} days"
last=""
while true; do
  today=$(date +%F)
  if [ "$(date +%H)" = "${BACKUP_HOUR:-04}" ] && [ "$last" != "$today" ]; then
    dump || echo "$(date -Iseconds) backup FAILED"
    last=$today
  fi
  sleep 300
done
