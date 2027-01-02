# StaySolved

**Every machine problem, from report to root cause.** StaySolved is a free, open-source app for the plant floor: operators report a problem in three taps, technicians log the fix and why it happened, and you see which problems come back most and take longest to fix, on which line and which shift.

[Live demo](https://staysolved.com) · [Install](#install-with-docker) · [Features](#what-it-does) · [Not there yet](#not-there-yet) · [Licence: AGPL-3.0](LICENSE)

**The first public release was on January 1, 2027.** Every picture and number here comes from simulated demo plants. Start with one line, beside what you use now.

![The machine board: three lines with their open problems](client/public/demo/cookie/board.jpg)

## What it does

- **A live board of every line,** grouped by area, with big buttons for tablets on the floor. A call can be a problem or a request for help, material or quality, can say it is urgent, and can say whether the line is stopped or only running badly.
- **Every fix with its root cause.** Technicians log what they did and why it broke. Next time the app shows the fix that held before, and which fix kept coming back. A fix marked temporary stays in front of every shift until someone makes it permanent, and the person who reported the problem hears who fixed it and how.
- **Issue analytics.** Pareto charts by problem, root cause, line, shift and crew; how fast problems get picked up and fixed; whether each cause's fixes held; which problems only one person has been fixing. Your plant's numbers on one page, with targets, and any of them as a spreadsheet.
- **Preventive maintenance and other checks.** Your own questions, due by the shift, day, week or month or when something happens, with what is due, late and not done. When the same root cause keeps coming back on a line, the app suggests a PM task for it.
- **Runs, changeovers and quality holds.** What each line is making, changeovers run from checklists and timed, setup sheets with deviations, and suspect product on hold through to its release.
- **Who is told, as your plant says,** in the app, by email or in your own channels, with a second rule for when nobody has acted.
- **Set up your way:** your areas, lines and tooling, shifts and crews, lists, rules and words (lines or machines, dies or molds), from one of five starter sets or a spreadsheet. Roles get a level for each area, and the audit log shows who changed what, when and why.
- **On the floor:** shared tablets with PIN sign-in, reports kept on the device when the network drops, a dark theme, Help and a first-use tour built in, Spanish in beta.

Those are the app. The rest is optional and off until an administrator switches it on: kaizen, 6S audits, safety, training, document control, diagnostic trees, purchase requests, problem solving, launches, HR and leave, security and records, PLC monitoring (OPC UA only, not yet tried on real hardware in this release), and [a connector that lets Claude read the plant's records](#ask-claude-about-your-plant-mcp-connector). Merlin, an AI assistant that answers from the plant's own records, is there only once you give it an AI key ([how it works](docs/merlin.md)).

It is made with plants of about 20 to 200 people in mind, where there's no team to run an enterprise system. Nothing limits a smaller or larger plant: no cap on people or lines. One install runs one plant.

It is not a quality management system, and it is not validated against 21 CFR Part 11, ISO 13485, IATF 16949 or any other standard. It keeps the records such plants are asked for (who did what and when, signatures on the actions a plant chooses, refused when their record can't be written, and a history that is kept unless the plant itself sets how long to keep it), but a plant that needs validated software must validate it for its own use.

### Not there yet

- **It is not a full CMMS.** There is no parts inventory, so it can sit next to one.
- **No phone app and no push notices.** It runs in the browser of a phone, tablet or PC. To ring a technician's phone, send calls to your Teams, Slack or Telegram channel.
- **No downtime or OEE.** People enter issue times, so the charts count issues and time to fix, not minutes lost. Automatic OEE from a simple counter device is planned.
- **No single sign-on** (Microsoft, Google, LDAP), and no password reset by email: an administrator resets it.
- **No API for other systems to write to.** Webhooks go out, and the numbers can be read with a token.
- **Lines, tooling, products and people come in from a spreadsheet.** PM tasks and past work orders don't yet.

## What it looks like

The screens below are from the demo cookie plant, with its demo data.

| An operator reports a problem from a phone | A technician sees what fixed it before |
|---|---|
| ![The report form on a phone: the problems most reported on the line, as big buttons](client/public/demo/cookie/report.jpg) | ![An open call with "Seen before": the fix that held and its cause, and the buttons Seen, coming, I'm on it, More and Resolve](client/public/demo/cookie/fix.jpg) |

The plant manager's numbers, each against the plant's own target:

![The plant's numbers: problems a day, time to respond and to fix, fixes that held, against targets](client/public/demo/cookie/numbers.jpg)

Where problems come from, by root cause and by line:

![Issues by root cause as a Pareto chart, and issues by line](client/public/demo/cookie/causes.jpg)

## Try it

The [live demo](https://staysolved.com) has three demo plants, each with 13 weeks of simulated history up to today and problems planted in the data: a cookie bakery, a medical device clean room, and an automotive stamping and welding plant. Sign in as any role with one click, no account needed.

## Install with Docker

Someone else setting it up for you? Send them [the note for IT](docs/for-it.md): what it needs, what it opens on the network and what leaves the building.

You need a computer with [Docker](https://docs.docker.com/get-docker/), Docker Compose 2.24 or newer (`docker compose version` shows it) and [git](https://git-scm.com/downloads): a spare PC at the plant, a company server or a small cloud VM, running Linux, Windows or macOS. Two CPU cores and 10 GB of disk are enough to start, with 2 GB of memory on Linux; Docker Desktop, on Windows and macOS, needs a computer with 8 GB. On Windows, read [On Windows](#on-windows) first; for older or very small computers, check [the processor](#the-processor) first.

```sh
git clone https://github.com/staysolved/staysolved.git staysolved
cd staysolved
git checkout v0.1.1           # the latest release (Releases on GitHub lists them)
cp server/.env.example server/.env
openssl rand -hex 32          # makes a long random secret: copy it
nano server/.env              # paste that after JWT_SECRET= and save (any text editor will do)
docker compose pull app       # download that release's image (amd64 or arm64)
docker compose up -d
```

Everything but `JWT_SECRET` in `server/.env` is optional. Without one of at least 32 characters the app does not start, and `docker compose logs app` says why. **After any change to `server/.env`, run `docker compose up -d` again:** a restart alone keeps the old settings.

If the first commands stop:

- **"permission denied" from Docker, on Linux:** run `sudo usermod -aG docker $USER`, then sign out and in again.
- **Port 5000 is already in use** ("address already in use", "ports are not available"). On a Mac it usually is: AirPlay Receiver listens there. Pick another port in a file named `.env` beside `docker-compose.yml` (not `server/.env`), run `docker compose up -d` again and open that port instead of 5000:

  ```
  STAYSOLVED_PORT=5080
  ```

- **An error about `docker-compose.yml` itself** (such as `env_file.0 must be a string`, or an additional property that is not allowed): Docker Compose is older than 2.24. Update Docker.

`docker compose pull app` downloads the image of the release you checked out: an image is published only after the whole test run passes on that release's code. If there is none for your version, `docker compose up -d` builds the image on this computer instead, which takes several minutes and more memory. `STAYSOLVED_VERSION` runs another release's image than the code's (for example `STAYSOLVED_VERSION=0.1.0 docker compose up -d`); you rarely need it.

The app is ready when `docker compose ps` shows it as `healthy`. Then open <http://localhost:5000> (or the server's address on port 5000). The sign-in page asks you to create the first administrator. It asks for a setup code, so nobody else can get there first: `docker compose logs app` shows it ("Setup code: ...", near the top; after a restart the last one counts). Set your own with `SETUP_CODE` in `server/.env`, or `SETUP_CODE=off` on a closed plant network. Then a short setup covers the plant's name, timezone and shifts, the words your plant uses, and your first lines.

`docker compose up -d` starts two containers: the app (which serves the web page and the API on port 5000) and MongoDB 8, run as a one-node replica set because sign-in and other actions use transactions. (MongoDB is a program of its own, under its own licence, the SSPL: free to run for your plant, with its source available, though not an open-source licence by the OSI's definition.) Data lives in two Docker volumes: `mongo-data` (the database) and `uploads` (photos and documents). Both containers start again by themselves after the computer restarts, as soon as Docker is running.

### Look around the demo plant on your own install

```sh
docker compose run --rm app npm run seed                 # builds StaySolved Cookie Co. in database staysolved-cookie
MONGO_DB_NAME=staysolved-cookie docker compose up -d      # open it
docker compose up -d                                      # back to your own plant
```

The seed ends by listing the people you can sign in as and the password they share. `npm run seed -- --pack medical` and `-- --pack automotive` load the other two plants, into `staysolved-medical` and `staysolved-automotive`. Each plant is a file in [`server/simulator/packs/`](server/simulator/packs): its lines, people, problems and the stories hidden in its history. A new plant is mostly a new file.

The seed only ever writes to a database that is empty or that it built itself.

One of the people the seed lists is the demo plant's administrator, and unless you set `DEMO_PASSWORD` in `server/.env` before loading, their password is one written in the code, the same on every install. Opened as above, nothing in the demo plant is locked. On a server other people can reach, set `DEMO_PASSWORD` first, or open the plant as a demo: with `DEMO_MODE=true` in `server/.env` its setup and accounts are view only. Set it back to `false` before you go back to your own plant, which it would lock too.

### Reach it from other computers

On the plant network, people open `http://server-address:5000`. Ask whoever runs the network to keep that address fixed: bookmarks, wall displays and shared tablets depend on it.

If another computer or a tablet can't open it:

- Use the server's address on the plant network, not `localhost`. `hostname -I` (Linux) or `ipconfig` (Windows) shows it. On Linux it is usually the first one; those that start with 172.17 or 172.18 are Docker's own.
- The tablet has to be on the same network as the server; a guest Wi-Fi usually isn't.
- A firewall between them has to let TCP port 5000 in: a cloud VM's firewall or security group, or Windows' own ([On Windows](#on-windows)). On Linux, Docker opens the port past `ufw`, so `ufw` neither blocks nor allows it.

**On the internet, put HTTPS in front of it.** You need a name that points at the server (a DNS record) and ports 80 and 443 open to it. With [Caddy](https://caddyserver.com/docs/install) on the same server, which gets the certificate for you:

1. Put this in `/etc/caddy/Caddyfile`, with your name, and run `sudo systemctl reload caddy`:

   ```
   staysolved.example.com {
     reverse_proxy localhost:5000
   }
   ```

2. Close port 5000 to everyone but Caddy, for good, in the file named `.env` beside `docker-compose.yml`:

   ```
   STAYSOLVED_PORT=127.0.0.1:5000
   ```

3. Tell the app to believe Caddy about who is visiting, or every visitor shares one address and one limit on wrong passwords. In `server/.env`:

   ```
   TRUST_PROXY=uniquelocal
   SITE_URL=https://staysolved.example.com
   ```

4. Run `docker compose up -d`.

Sign-in cookies are HTTPS-only when the page comes over HTTPS, and work over plain http on a plant network.

### Update and back up

Back up first (below), then:

```sh
git fetch --tags
git checkout v0.2.0           # for example: the new release's tag, once there is one (its compose file names its image)
docker compose pull           # that release, and MongoDB's own fixes
docker compose up -d
```

Read [CHANGELOG.md](CHANGELOG.md) first: it says what each release changes and anything an update asks of you. An update can change how the plant's records are stored, and those changes only go forward. **To go back,** check out the earlier release and restore the backup you took before the update; never run an earlier version on records a newer one has changed. `docker compose up -d --build` builds the image from the code after you change it yourself. Each update leaves the old image on the disk: `docker image ls` lists them, and `docker image rm` with the old one's name and version removes it.

**Every night, on Linux or macOS:** [`deploy/backup.sh`](deploy/backup.sh) saves the database, the photos and the documents as two files with the date in their names. Run it once by hand, with a folder that is not on the same disk if you can (without one it uses `backups/` beside `docker-compose.yml`):

```sh
deploy/backup.sh /mnt/backup-drive/staysolved
```

Then every night at 2:30, as a line in `crontab -e`, with the full path to your copy:

```
30 2 * * * /home/you/staysolved/deploy/backup.sh /mnt/backup-drive/staysolved >> $HOME/staysolved-backup.log 2>&1
```

It keeps the newest 14 backups it made in that folder (`BACKUP_KEEP=30` before the command keeps 30) and deletes nothing else. If a step fails it says which, and leaves no half-made backup.

**By hand, the same on Linux, macOS and Windows:**

```sh
docker compose exec mongo mongodump --archive=/tmp/staysolved-db.archive
docker compose cp mongo:/tmp/staysolved-db.archive ./staysolved-db.archive
docker compose exec app tar czf /tmp/staysolved-uploads.tgz -C /data/uploads .
docker compose cp app:/tmp/staysolved-uploads.tgz ./staysolved-uploads.tgz
```

Put the date in the two files' names. Either way, copy the backups somewhere other than the server. **Keep a copy of `server/.env` with them,** somewhere as safe as a password (it holds the keys). The channels and AI keys saved in the app are encrypted with its `JWT_SECRET` (or `LLM_CONFIG_SECRET` where set): a database restored without that file's secret has them, but can't read them, and each has to be entered again. People who sign in with a second factor have to set it up again. Changing `JWT_SECRET` later does the same; Setup > About this install lists any saved key that can no longer be read. The last two lines copy what is on the server's disk; photos kept in S3 or Cloudinary stay there.

To restore, stop the app, put the backup in and start it again:

```sh
docker compose stop app
docker compose cp ./staysolved-db.archive mongo:/tmp/restore.archive
docker compose exec mongo mongorestore --drop --archive=/tmp/restore.archive
docker compose start app
docker compose cp ./staysolved-uploads.tgz app:/tmp/restore.tgz
docker compose exec app tar xzf /tmp/restore.tgz -C /data/uploads
```

A restore replaces the plant's records with the backup's: everything recorded since the backup is gone. `--drop` is what makes it a restore. Without it, `mongorestore` leaves every record that still exists as it is and reports a duplicate key for each.

**Let the app say when the last backup was.** Put `BACKUP_MARKER_FILE=/data/uploads/.last-backup` in `server/.env`. `deploy/backup.sh` touches that file as its last step, and Setup > About this install shows its time as the last backup. If you back up another way, end with `docker compose exec app touch /data/uploads/.last-backup`. The app only reads the file's time; it does not make or check the backup.

**Move to a new server.** Install the same release there, with the old server's `server/.env` in place before the first start, then restore the backup. If the address people open changes, set `SITE_URL` to the new one, register each shared tablet again and change each wall display's start page.

#### Try a restore, or a new version, on a test copy

Every page of a test copy says TEST COPY, and it sends nothing to a chat channel or by email, so a copy of the real records never pages a real person. On the same server, in the folder that holds `staysolved`:

```sh
git clone https://github.com/staysolved/staysolved.git staysolved-test
cd staysolved-test
git checkout v0.1.1                           # the release you run, or the one to try
cp ../staysolved/server/.env server/.env      # the same secret, or the saved keys can't be read
echo "TEST_COPY=true" >> server/.env
printf 'COMPOSE_PROJECT_NAME=staysolved-test\nSTAYSOLVED_PORT=5001\n' > .env
docker compose up -d
```

Then run the restore above **in that folder**, and open port 5001 in a private window (the two copies share the browser's sign-in otherwise). `COMPOSE_PROJECT_NAME` is what keeps its database apart: without it, Docker takes two folders of the same name for one install, and the restore would overwrite the real plant. If photos are kept in S3 or Cloudinary, empty those settings in the test copy's `server/.env`, so nothing done there can remove a real photo. To throw the test copy away, run `docker compose down -v` in its folder, and check the folder's name first: that deletes its database.

The same steps without `TEST_COPY=true`, and with a secret of its own, run a second plant on one server.

#### If the only administrator has left, or can't sign in

Whoever runs the server can give the role to a person who is already in the app, by their email or badge number. It makes nobody new, and it is written to the audit log:

```sh
docker compose exec app node scripts/restoreAdministrator.js person@plant.example
```

With `--new-password` at the end it is also the way back in for an administrator who forgot the password or lost the phone, even when they are the only person in the app. It prints a one-time password, once, signs them out everywhere, switches off their second factor, and the app asks for a password of their own at the next sign-in. (Someone who signs in with a badge gets a new PIN instead.) Better still, make a second administrator on the first day.

Without Docker, run `node scripts/restoreAdministrator.js person@plant.example` from `server/`.

### On Windows

We have not run StaySolved on Windows ourselves yet. These steps follow Docker's and Microsoft's own documentation: if one of them is wrong, [tell us](#getting-help). If you have the choice, a small Linux computer or virtual machine is less work to keep running.

**A Windows 10 (22H2) or 11 PC** with 8 GB of memory, and virtualization switched on in its BIOS:

1. Install [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/) and [Git for Windows](https://git-scm.com/downloads). Open Docker Desktop once and accept its terms. It is free only for companies with fewer than 250 employees **and** less than $10 million in yearly revenue; above either, Docker asks for a paid subscription ([its licence terms](https://docs.docker.com/subscription/desktop-license/)).
2. In Docker Desktop, Settings > General, tick "Start Docker Desktop when you sign in to your computer" (it is off at first). After a power cut or a Windows update, the app then comes back once someone signs in to Windows. Lock the PC when you leave it; signing out stops the app.
3. Stop the PC from sleeping, or the app sleeps with it: `powercfg /change standby-timeout-ac 0` in PowerShell.
4. Follow the steps above in PowerShell, with these differences:
   - Make the secret with `[guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')`, and open the settings file with `notepad server\.env`.
   - A command that starts with `NAME=value`, such as the demo plant's, is written for Linux and macOS. In PowerShell, set the value first, and clear it to go back:

     ```powershell
     $env:MONGO_DB_NAME = 'staysolved-cookie'; docker compose up -d
     Remove-Item Env:MONGO_DB_NAME; docker compose up -d
     ```

   - Make the file named `.env` beside `docker-compose.yml` with `Set-Content .env 'STAYSOLVED_PORT=5080' -Encoding ascii` (Notepad may save it as `.env.txt`, which Docker ignores).
   - Write `curl.exe` where these pages say `curl`.
5. Let the tablets in, in PowerShell opened as administrator: `New-NetFirewallRule -DisplayName StaySolved -Direction Inbound -Protocol TCP -LocalPort 5000 -Action Allow`. If Windows asked about Docker earlier and someone pressed Cancel, it made a rule that blocks Docker, which wins over this one: open "Allow an app through Windows Firewall" and tick Docker Desktop Backend. The address to open is the IPv4 one `ipconfig` shows under Ethernet or Wi-Fi, not `vEthernet`.

Docker Desktop hides each device's own address, so the whole plant shares one limit of 20 wrong passwords or PINs in 15 minutes, and the audit log shows one address for everybody. With more than a few tablets, raise the limit with `LOGIN_FAILURES_PER_ADDRESS` in `server/.env` (each account still locks after 5), or use the Linux virtual machine below.

To back up every night, save this as `backup.cmd`, with your own folder in its first line, and run it from Task Scheduler ("Run only when user is logged on"). It writes over last night's files, so copy them somewhere else each day:

```bat
cd /d C:\staysolved || exit /b 1
docker compose exec -T mongo mongodump --archive=/tmp/staysolved-db.archive || exit /b 1
docker compose cp mongo:/tmp/staysolved-db.archive staysolved-db.archive || exit /b 1
docker compose exec -T app tar czf /tmp/staysolved-uploads.tgz -C /data/uploads . || exit /b 1
docker compose cp app:/tmp/staysolved-uploads.tgz staysolved-uploads.tgz || exit /b 1
docker compose exec -T app touch /data/uploads/.last-backup
```

**Windows Server, or Windows Pro with Hyper-V:** Docker Desktop doesn't run on Windows Server. Create a small Linux virtual machine in Hyper-V (Ubuntu Server 24.04 LTS, 2 virtual CPUs, 4 GB of memory, 40 GB of disk), install [Docker Engine](https://docs.docker.com/engine/install/ubuntu/), which is free for a company of any size, and follow the Linux steps inside it. People then open the virtual machine's address on port 5000.

### The processor

The bundled database, MongoDB 8, needs a processor with AVX on Intel and AMD, or ARMv8.2 on ARM (a Raspberry Pi 5 works; a Raspberry Pi 4 doesn't). Intel Core and AMD processors have had AVX since about 2011; many Celeron, Pentium and Atom processors don't, even recent ones. Without it, the `mongo` container stops at once with "Illegal instruction" or exit code 132. To check on any system that has Docker: `docker run --rm mongo:8.0 grep -o -m1 avx /proc/cpuinfo` should print `avx`.

Virtual machines often hide AVX: in Proxmox set the VM's CPU type to `host`; in VMware and Hyper-V use a recent hardware version without CPU compatibility mode. If the computer really has no AVX, use [MongoDB Atlas](#mongodb-atlas-instead-of-the-bundled-database) instead of the bundled database.

### MongoDB Atlas instead of the bundled database

Atlas (MongoDB's cloud service, with a free tier) works as it is and also gives Merlin [search by meaning](#similar-issues-and-documents-with-atlas). Put its connection string in `server/.env` as `MONGO_URI`, with the database's name added before the question mark (`...mongodb.net/staysolved?retryWrites=true`; without one MongoDB calls it `test`), and run the app container on its own:

```sh
docker build -t staysolved .
docker run -d --name staysolved --restart unless-stopped --env-file server/.env \
  -e NODE_ENV=production -e UPLOADS_DIR=/data/uploads -e LOG_TO_CONSOLE=true \
  -p 5000:5000 -v staysolved-uploads:/data/uploads staysolved
```

To update, or to apply a change to `server/.env`: check out the new release's tag, run `docker build` again, then `docker rm -f staysolved` and the `docker run` command again. Atlas's free tier keeps no backups: run `mongodump --uri="<the connection string>" --archive=staysolved-db.archive` yourself, and copy the photos with `docker cp staysolved:/data/uploads ./uploads`.

### Without Docker

On a Linux server with [Node.js 24](https://nodejs.org) and [MongoDB 8](https://www.mongodb.com/docs/manual/administration/install-on-linux/) (or Atlas):

1. Make MongoDB a one-node replica set: add `replication:` with `replSetName: rs0` under it to `/etc/mongod.conf`, restart it, and run `mongosh --eval "rs.initiate()"` once.
2. Get the code and build it. The `canvas` package may need build tools: `sudo apt install build-essential libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev`.

   ```sh
   sudo git clone https://github.com/staysolved/staysolved.git /opt/staysolved
   sudo chown -R "$USER": /opt/staysolved && cd /opt/staysolved
   git checkout v0.1.1                  # the latest release
   npm ci --prefix server --omit=dev
   npm ci --prefix client
   npm run build --prefix client
   cp server/.env.example server/.env   # set JWT_SECRET, MONGO_URI and NODE_ENV=production
   ```

3. Make the user it runs as, and give it the folder (it writes its logs and photos there):

   ```sh
   sudo useradd --system --home-dir /opt/staysolved --shell /usr/sbin/nologin staysolved
   sudo chown -R staysolved: /opt/staysolved
   ```

4. Start it with `node server.js` in `server/`, and keep it running with systemd, for example `/etc/systemd/system/staysolved.service`:

   ```ini
   [Unit]
   Description=StaySolved
   After=network.target mongod.service

   [Service]
   WorkingDirectory=/opt/staysolved/server
   ExecStart=/usr/bin/node server.js
   Restart=always
   User=staysolved

   [Install]
   WantedBy=multi-user.target
   ```

   Then `sudo systemctl enable --now staysolved`. In production the server serves the built web page from `client/build`, so this one process is the whole app.

To back up, run `mongodump --db=staysolved --archive=staysolved-db.archive` and copy `server/uploads` and `server/.env`. To update, back up, then bring in the new release as the user that owns the folder and start it again:

```sh
cd /opt/staysolved
sudo -u staysolved git fetch --tags
sudo -u staysolved git checkout v0.2.0        # for example
sudo -u staysolved npm ci --prefix server --omit=dev
sudo -u staysolved npm ci --prefix client
sudo -u staysolved npm run build --prefix client
sudo systemctl restart staysolved
```

If people open it from other computers, let the port in: `sudo ufw allow 5000/tcp` on Ubuntu.

## Settings

All settings are in `server/.env`; [`server/.env.example`](server/.env.example) lists the ones a plant needs, each with a short explanation. Only `JWT_SECRET` is required with Docker (and `MONGO_URI` without it). Everything else switches on when you set it and run `docker compose up -d` again (a restart alone does not read the file):

| Setting | What it switches on |
| --- | --- |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` or `GOOGLE_API_KEY` | Merlin, the AI assistant. Admins can also add keys in the app. |
| `AI_BASE_URL`, `AI_MODEL` | Merlin on [your own AI server](#merlin-on-your-own-ai-server) instead: no cost per question, and nothing leaves the building |
| `EMAIL_SMTP_HOST`, `_PORT`, `_USER`, `_PASS`, `EMAIL_FROM` | Email: the notices your plant's rules send by email (Plant Settings > Who is told), and a saved view sent to its owner. Leave the user and the password both empty for a mail server that asks for no sign-in. There is no password reset by email. |
| `TEAMS_WEBHOOK_URL` | Alerts for new and returning issues in a Microsoft Teams channel |
| `SLACK_WEBHOOK_URL` | The same alerts in a Slack channel |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | The same alerts in a Telegram group |
| `ALERT_WEBHOOK_URL`, `ALERT_WEBHOOK_SECRET` | The same alerts as JSON to any other system (n8n, Node-RED, Power Automate, Zapier) |
| `S3_BUCKET`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, ... | Photos and documents in S3-compatible storage (AWS S3, Cloudflare R2, Backblaze B2, MinIO) instead of the server's disk |
| `CLOUDINARY_CLOUD_NAME`, `_API_KEY`, `_API_SECRET` | Photos and documents on Cloudinary instead of the server's disk |

The plant's name, timezone, shifts, wording and modules are set in the app (Setup > Plant Settings), not in files.

### Alerts in Teams, Slack or anything else

Every alert channel that has a setting gets each new issue, and each issue reported again, with the line, station, problem, who reported it and a link (set `SITE_URL` to the app's address for the link).

A channel can also be set in the app by an administrator, under Plant Settings > The plant's own channels, with "Send a test" for each. One set there is used in place of its setting above, and is kept encrypted in the database.

Who else is told is decided in the app, under Plant Settings > Who is told: a rule says which roles, trades or people hear of a call, a hold, a failed check or an action passed up, in the app or by email, and whether it also goes to these channels. Once a rule is written for calls, the rules decide where a call goes.

- **Microsoft Teams:** in the channel, open Workflows and pick "Send webhook alerts to a channel"; copy the address it gives you into `TEAMS_WEBHOOK_URL`.
- **Slack:** create an [incoming webhook](https://api.slack.com/messaging/webhooks) for the channel and put its address in `SLACK_WEBHOOK_URL`.
- **Anything else:** `ALERT_WEBHOOK_URL` gets a JSON POST (`event` is `issue.reported` or `issue.recurred`, with `title`, `line`, `station`, `description`, `reportedBy`, `url` and more). With `ALERT_WEBHOOK_SECRET` set, the `X-StaySolved-Signature` header is `sha256=` and the HMAC-SHA256 of the body with that secret, so the receiver can check it came from your server.

### Photos and documents

Without settings they're saved on the server's disk (the `uploads` Docker volume). With `S3_BUCKET` they go to S3-compatible storage instead; the bucket stays private, because the app reads the files and serves them itself. Files on disk and in S3 have the same addresses, so moving between them is a copy, for example `aws s3 sync <uploads folder> s3://<bucket>/<S3_PREFIX>` and then setting `S3_BUCKET`. Files already on Cloudinary stay there.

### Merlin on your own AI server

Merlin can use a model that runs on your own hardware: [Ollama](https://ollama.com), LM Studio, vLLM, llama.cpp or anything else with an OpenAI-compatible API. There is no cost per question and no plant data leaves the building.

```sh
# server/.env
AI_BASE_URL=http://the-ai-server:11434/v1
AI_MODEL=qwen2.5:32b
```

- **It is the only AI Merlin then uses.** With `AI_BASE_URL` set, cloud keys in `server/.env` and keys saved in the app are ignored. The AI settings screen says so.
- **The address is as the app sees it.** From the Docker install that is the AI server's address on your network, not `localhost`.
- **Give the model room.** Merlin's instructions and its tools take 8,000 to 10,000 tokens before the question. Set the server's context to at least 12,000 (Ollama: `OLLAMA_CONTEXT_LENGTH=12288`), or the instructions are cut off and the answers go wrong.
- **The model must call tools well, and small models don't.** Merlin answers by looking things up in several steps. We ran the 21-question benchmark on the smallest setup we had, an 8 GB single-board computer with Ollama and `qwen2.5:3b`: it looked the data up for 19 of the 21 questions and got 10 fully right, at about 30 seconds a question. Its score was 54%: the score also counts the part of an answer that is right. On January 1, 2027 `gpt-6-sol`, the model Merlin answers with when it has an OpenAI key, got 21 and 20 of the 21 fully right in two runs, at about 5 seconds and 3 cents a question (Claude and Gemini have not been measured). The wrong answers were of the kind a plant must not rely on: asking the wrong tool, calling a problem a root cause, guessing where it should have looked. So use the largest model your GPU holds, and **measure before you rely on it**: `npm run bench:merlin` in `server/` runs the same questions on your server for free (from a copy of the code with Node.js 24, after `npm ci --prefix server`; it is not in the Docker image). We have not yet measured a large local model.
- **Check the model's licence.** Each model has its own, and some allow research use only (`qwen2.5:3b`, used for the test above, is one).
- On a machine with little memory, limit the server's prompt cache (with Ollama, `LLAMA_ARG_CACHE_RAM=256`); on that 8 GB machine it grew until the machine stopped answering.
- Optional: `AI_MODEL_LIGHT` (a smaller model for quick jobs), `AI_MODEL_EMBEDDING` with `AI_EMBEDDING_DIMENSIONS` (search by meaning, which also needs Atlas, below), `AI_MODEL_VISION` (diagram pages of manuals), `AI_API_KEY`, `AI_TIMEOUT_SECONDS`. [`server/.env.example`](server/.env.example) explains each.

### Ask Claude about your plant (MCP connector)

StaySolved has a connector for [Claude](https://claude.ai). It speaks MCP, the Model Context Protocol, so that a person who works in Claude can ask it about the plant's own records: "Which problems came back most often on Line 3 in the last four weeks, and what fixed them?" It is off until an administrator switches it on (Setup > Plant Settings > Modules > Claude connector), and switching it off stops it at once.

- **What leaves the building.** What Claude reads goes to Anthropic, under your plant's own Claude account and its terms. StaySolved itself calls no AI for this, and it works with Merlin off and with no AI key.
- **Read only.** Issues with their fixes and root causes, PM, changeovers, quality holds, the Issue Analytics numbers, and the lines, tooling, products and setup sheets those records name. Not people, training, safety or purchasing. Nothing can be changed through it.
- **One token per person.** An administrator makes a token for one person in Plant Settings and sees it once; only its hash is kept. A connection reads as that person: their role's permissions and the plant's module switches decide what it sees. Revoking the token, removing the person or changing their role takes effect at once, and every look-up is written to the audit log.
- **If StaySolved is on the internet behind HTTPS:** in Claude, add a custom connector with the address `https://your-address/api/mcp` and a request header `Authorization: Bearer <the token>`. Claude calls from Anthropic's servers on port 443, so a firewall has to let Anthropic's published addresses in.
- **If it is on the plant network only:** Claude's servers can't reach it. The person runs the small program in [`connector/`](connector/README.md) on their own computer, inside Claude Desktop; it talks to StaySolved over the plant network.
- **How far it is tested.** With the MCP project's own client, both ways (`server/tests/connector.test.js`). It has not been tried with Claude itself yet, so try it with your own Claude before you rely on it. StaySolved is not made, endorsed or certified by Anthropic.

### Take the plant's numbers out (read-only tokens)

A spreadsheet or a reporting tool can fetch the numbers the pages show. It is off until an administrator ticks "Read-only tokens for the plant's numbers" under Plant Settings > Choices for the plant, and it is never on in demo mode.

- **A token per person**, made under Plant Settings > Read-only tokens by whoever holds "Manage Read-Only Tokens" (an administrator, to start). It is shown once and only its hash is kept. It works for the number of days it was made for, at most 366, and can be taken back at any time.
- **Read only, and narrow.** A token opens five addresses and nothing else: `/api/out/data/numbers`, `line-year`, `issues`, `checks-trends` and `lines`, each with what that person may see today. Add `?format=csv` for a spreadsheet. It is not a way to sign in, and the rest of the API does not take it.
- **Every call is in the audit log**, and a token is held to 120 calls a minute.
- What is fetched leaves your server and goes wherever that tool keeps it.

```
curl -H "Authorization: Bearer ssc_..." "https://your-server/api/out/data/numbers?days=28&format=csv"
```

### Similar issues and documents with Atlas

Merlin finds past fixes by matching words on any MongoDB. On [MongoDB Atlas](https://www.mongodb.com/atlas) it can also search by meaning (vector search):

```sh
cd server
node ../scripts/createVectorIndex.js            # issues
node ../scripts/createKnowledgeVectorIndex.js   # documents
node ../scripts/backfillEmbeddings.js           # embed issues that already exist (needs an OpenAI key, costs cents; or your own AI server's embedding model)
```

These three scripts are not in the Docker image, which holds the server only. Run them from a copy of the code on a computer with Node.js 24, after `npm ci --prefix server`; they read `MONGO_URI` from `server/.env`, and the AI key too: one saved only in the app is not seen by them.

Resolved issues are embedded as they come in, only where vector search is available, and only again when their text changes. Document uploads (PDF manuals and procedures for Merlin) need an AI key, and work best with the vector indexes.

## Development

You need Node.js 24 and a MongoDB replica set (Atlas, or a local `mongod --replSet rs0` with `rs.initiate()`). On Windows, develop inside WSL: the npm scripts are written for a Unix shell.

```sh
npm run install:all                 # root, server and client packages
cp server/.env.example server/.env   # set JWT_SECRET and MONGO_URI
npm run dev                         # server on :5000, client on :3000 (open this one)
```

- `npm test` in `server/` runs the API tests against a throwaway in-memory MongoDB (downloaded the first time). No keys or plant data needed.
- `npm run seed` in `server/` loads the cookie plant into `staysolved-cookie` (`-- --pack medical` or `automotive` for the others); `npm run dev:demo` (repo root) runs a second copy in demo mode on ports 5001 and 3001 (`DEMO_DB_NAME` picks the plant's database).
- `npm run bench:merlin` in `server/` scores Merlin on 21 questions with known answers (needs an AI key; a run cost about $0.70 with OpenAI's `gpt-6-sol` in January 2027; free on your own AI server).
- Client code follows [`client/src/GOLDEN_RULES.md`](client/src/GOLDEN_RULES.md).

### How it fits together

- `server/`: Node.js, Express, Mongoose and Socket.IO. `routes/` holds the API, `services/` the logic (`aiService.js` and `merlin*` are Merlin), `models/` the MongoDB schemas, `simulator/` the demo plant generator.
- `client/`: React, built with Vite, with styled-components. `components/app/` holds the app's screens, `components/app/common/` the shared components.
- In production the server serves the built client, so one process runs the whole app.
- `gateway-service/` (OPC UA only) is an optional program for the shop floor. It has not been tried on real hardware in this release.

## The public demo site

The demo at staysolved.com is this same code with `DEMO_MODE=true` on databases built by `npm run seed`. In demo mode the app shows a landing page, an install guide and one-click sign-ins, serves Merlin's recorded answers instead of calling an AI, refuses every change except everyday work (issues, changeovers, PM) and anything to the plant's history, and turns off uploads, email and alerts.

Each demo plant is its own copy of the app on its own database, on its own address: the cookie plant at the domain itself, the others at `medical.` and `auto.`. Their landing pages list each other (`DEMO_SITES`), and a sign-in button for another plant signs in on that plant's site. [`docker-compose.demo.yml`](docker-compose.demo.yml) runs all three behind [Caddy](deploy/Caddyfile), which gets the HTTPS certificates; point the domain, `www.`, `medical.` and `auto.` at the server. Three copies need about 2 GB of memory on top of MongoDB.

```sh
# server/.env: JWT_SECRET, DEMO_PASSWORD, SITE_URL=https://your-domain, GITHUB_URL; no AI keys
export SITE_DOMAIN=your-domain
docker compose -f docker-compose.yml -f docker-compose.demo.yml build
deploy/reset-demo.sh                                                     # load the three plants
docker compose -f docker-compose.yml -f docker-compose.demo.yml up -d
```

Reload the plants every night so visitors always find them fresh and up to today, for example with cron at 3 AM:

```
0 3 * * * SITE_DOMAIN=your-domain /opt/staysolved/deploy/reset-demo.sh >> $HOME/staysolved-reset.log 2>&1
```

## Getting help

- **How a screen works:** Help, in the app's menu, has an article for each part of the app, for the people who use that part.
- **A question about installing or running it:** write to insight@staysolved.com. A real person answers.
- **Something is broken:** open an issue on GitHub. The form asks for your version (About, in the user menu, shows it), how you run it and what the app's log says (`docker compose logs app`).
- **A security problem:** privately, as described in [SECURITY.md](SECURITY.md), not in a public issue.

The things first installs run into most are answered above: a first command that stops, port 5000 already in use, and where the setup code is (all under [Install with Docker](#install-with-docker)), a tablet that can't open the page ([Reach it from other computers](#reach-it-from-other-computers)), commands that fail in PowerShell ([On Windows](#on-windows)), and a `mongo` container that stops at once ([The processor](#the-processor)). A forgotten password or PIN is reset by an administrator at your plant, in Setup > User Accounts; there is no reset by email. If that administrator is you, see [If the only administrator has left, or can't sign in](#if-the-only-administrator-has-left-or-cant-sign-in).

## How this is built

One person designs StaySolved and decides what goes in. Most of the code, tests and docs are written with an AI coding assistant (Claude Code) under that direction. Each release's image is published only after the whole test run passes: about 1,600 tests of the server and 500 of the screens. No outside security audit has been done. The history starts with one commit because development was private until now.

## Contributing and security

Bug reports, ideas from the plant floor and corrections to the docs and the translations are welcome, as issues on GitHub. Code from outside isn't being merged yet, because the terms for contributed code are not set. Whatever they become, a version that has been published stays under the AGPL: nobody can take it back from you. To propose a change to the code, open an issue to talk about it. [CONTRIBUTING.md](CONTRIBUTING.md) says more. Please report security problems privately as described in [SECURITY.md](SECURITY.md), not in a public issue.

## Licence

Copyright (C) 2026 Ishan Doshi.

StaySolved is free software under the [GNU Affero General Public License v3.0](LICENSE) (AGPL). In plain words, for a plant:

- **Running it as it is, inside your plant, asks nothing of you** beyond leaving the licence notices in place. No fee, no sign-up, no limit on people, lines or plants.
- **Your plant's records are yours.** The licence covers the app's code, not what you put in it.
- **Setting it up in the app is not changing it.** Your lists, words, fields, rules, roles and Help articles are your data.
- **If you change the code,** the people who use your changed copy over the network, your own staff included, must be able to get its source code under the same licence. The app's About window (in the user menu) links to the source: this project's by default. If you run a changed copy, set `GITHUB_URL` in `server/.env` to where its source is. Nobody else is owed it, unless you give the changed copy to someone outside your plant: then they must be able to get its source too.
- **There is no warranty.** It comes as it is, as with most open-source software.

This is a summary, not legal advice; the [LICENSE](LICENSE) file is what applies. The About window also lists the licences of the software in the browser app; each of the server's packages carries its own in `server/node_modules`. MongoDB, which the Docker install downloads beside the app, is under the SSPL.
