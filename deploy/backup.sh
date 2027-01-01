#!/usr/bin/env bash
# Back up the plant on a Docker install: the database, then the photos and documents, as two
# files with the date in their names. Run it where the app runs, in a folder of your choice
# (without one, "backups" beside docker-compose.yml):
#
#   deploy/backup.sh /mnt/backup-drive/staysolved
#
# Every night, for example with cron at 2:30 AM:
#
#   30 2 * * * /opt/staysolved/deploy/backup.sh /mnt/backup-drive/staysolved >> $HOME/staysolved-backup.log 2>&1
#
# (The log is in your own folder: an ordinary user cannot create one in /var/log, and a
# line whose log cannot be opened never runs.)
#
# It keeps the newest 14 backups it made in that folder (BACKUP_KEEP=30 keeps 30) and deletes
# its own older ones, nothing else. When a step fails it says which, ends with an error and
# leaves no file of that backup. A backup that stays on the same computer is lost with it:
# give it a folder on another disk, or copy the folder somewhere else.
#
# To restore one, see "Update and back up" in the README.
set -euo pipefail

# Cron looks in few places, and Docker is not always in one of them
PATH="$PATH:/usr/local/bin:/snap/bin"

stamp="$(date '+%Y-%m-%d_%H%M')"
say() { echo "$(date '+%F %T') $*"; }

# What is being done now, for the line that says what failed
doing="reading what it was asked"
made=no
db_copy="" uploads_copy=""
db_inside="/tmp/staysolved-db-$stamp.archive"
uploads_inside="/tmp/staysolved-uploads-$stamp.tgz"

# (the input is closed: a command run in a container would otherwise read the script's own)
compose() { docker compose "$@" </dev/null; }

# A command whose output only matters when it fails: mongodump writes two lines a collection
quietly() {
  local said status=0
  said="$("$@" 2>&1)" || status=$?
  [ "$status" -eq 0 ] || printf '%s\n' "$said" | tail -n 20 >&2
  return "$status"
}

# However it ends, nothing half made is left: not here, not inside the containers
finish() {
  local status=$?
  trap - EXIT
  [ "$made" = yes ] || rm -f -- ${db_copy:+"$db_copy"} ${uploads_copy:+"$uploads_copy"}
  if [ "$status" -ne 0 ]; then
    if [ -n "$db_copy" ]; then
      compose exec -T mongo rm -f "$db_inside" >/dev/null 2>&1 || true
      compose exec -T app rm -f "$uploads_inside" >/dev/null 2>&1 || true
    fi
    if [ "$made" = yes ]; then
      say "THE BACKUP IS MADE, BUT SOMETHING FAILED while $doing. Its two files are good: $db_file and $uploads_file" >&2
    else
      say "BACKUP FAILED while $doing. No backup was made this time." >&2
    fi
  fi
  exit "$status"
}
trap finish EXIT
trap 'exit 130' INT TERM HUP

keep="${BACKUP_KEEP:-14}"
if ! [[ "$keep" =~ ^[0-9]{1,5}$ ]] || [ "$keep" -lt 1 ]; then
  echo "BACKUP_KEEP is how many backups to keep, a whole number from 1 (it says \"$keep\")" >&2
  exit 1
fi

# The folder as the person typed it, before going to the repository's own (cron starts
# elsewhere, and docker compose reads the compose file of the folder it runs in)
folder="${1:-}"
[ -z "$folder" ] || [[ "$folder" == /* ]] || folder="$PWD/$folder"
cd "$(dirname "$0")/.."
folder="${folder:-$PWD/backups}"

# The plant's records and photos: for whoever runs this, nobody else on the computer
umask 077
doing="making the folder $folder"
mkdir -p "$folder"
db_file="$folder/staysolved-db-$stamp.archive"
uploads_file="$folder/staysolved-uploads-$stamp.tgz"
# Until both are whole they have a name nobody takes for a backup
db_copy="$db_file.unfinished"
uploads_copy="$uploads_file.unfinished"

say "Backing up to $folder"
doing="reading the database (is the mongo container running?)"
quietly compose exec -T mongo mongodump --archive="$db_inside"
doing="copying the database's backup to $folder"
quietly compose cp "mongo:$db_inside" "$db_copy"
[ -s "$db_copy" ]
doing="tidying up in the mongo container"
quietly compose exec -T mongo rm -f "$db_inside"

doing="packing the photos and documents (is the app container running?)"
# (tar ends with 1 when a photo arrives while it reads: that one is in the next backup)
quietly compose exec -T app sh -c 'tar czf "$1" -C /data/uploads . || [ $? -eq 1 ]' sh "$uploads_inside"
doing="copying the photos and documents to $folder"
quietly compose cp "app:$uploads_inside" "$uploads_copy"
[ -s "$uploads_copy" ]
doing="tidying up in the app container"
quietly compose exec -T app rm -f "$uploads_inside"

doing="naming the two files"
# (a copy out of a container keeps the permissions it had there)
chmod 600 "$db_copy" "$uploads_copy"
mv -f -- "$uploads_copy" "$uploads_file"
uploads_copy="$uploads_file"
mv -f -- "$db_copy" "$db_file"
made=yes

# The newest backups stay, by the date in their names. Only files named exactly as this script
# names them are looked at, and the one just made is never removed.
doing="removing the backups older than the newest $keep"
day='[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]_[0-9][0-9][0-9][0-9]'
dates="$(
  for file in "$folder"/staysolved-db-$day.archive "$folder"/staysolved-uploads-$day.tgz; do
    [ -f "$file" ] || continue
    file="${file##*/staysolved-}"
    file="${file#db-}"
    file="${file#uploads-}"
    echo "${file%.*}"
  done | sort -u
)"
extra=$(($(wc -l <<<"$dates") - 10#$keep))
while read -r date; do
  [ "$extra" -gt 0 ] || break
  extra=$((extra - 1))
  [ "$date" != "$stamp" ] || continue
  rm -f -- "$folder/staysolved-db-$date.archive" "$folder/staysolved-uploads-$date.tgz"
done <<<"$dates"

# Last: Setup > About this install shows this file's time as the last backup
# (BACKUP_MARKER_FILE=/data/uploads/.last-backup in server/.env)
doing="leaving the mark that says when the last backup was"
quietly compose exec -T app touch /data/uploads/.last-backup

say "Backed up: $db_file ($(du -h "$db_file" | cut -f1)) and $uploads_file ($(du -h "$uploads_file" | cut -f1))."
echo "server/.env is NOT in the backup: keep a copy of it too, somewhere as safe as a password. Without its secret the keys saved in the app and two-factor sign-ins can't be read from a restored database."
