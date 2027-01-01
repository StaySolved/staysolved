#!/bin/sh
# Reload the demo site's three plants from scratch, so visitors always find them fresh
# and up to today. Run it every night, for example with cron at 3 AM:
#
#   0 3 * * * SITE_DOMAIN=staysolved.com /opt/staysolved/deploy/reset-demo.sh >> $HOME/staysolved-reset.log 2>&1
#
# (The log is in your own folder: an ordinary user cannot create one in /var/log, and a
# line whose log cannot be opened never runs.)
#
# Each plant has its own database (staysolved-<plant>); the loader only ever wipes a
# database it built itself (server/simulator/index.js).
set -e
: "${SITE_DOMAIN:?Set SITE_DOMAIN, for example staysolved.com}"
cd "$(dirname "$0")/.."
for plant in cookie medical automotive; do
  echo "$(date '+%F %T') loading $plant"
  docker compose -f docker-compose.yml -f docker-compose.demo.yml run --rm app npm run seed -- --pack "$plant"
done
