# StaySolved: a note for your IT person or contractor

Someone at your plant would like to try StaySolved. This page says what it is, what it needs and what it touches, so you can set it up in an afternoon.

## What it is

A web app for the plant floor: operators report machine problems from a tablet or phone, technicians log the fix and the root cause, and managers see which problems come back most and take longest to fix. It is free and open source (AGPL-3.0). There is no cloud service and no account with us: it runs on a computer you control.

## What it needs

- **A computer** that runs Docker: a spare PC, a company server or a small cloud VM. Two CPU cores, 2 GB of memory and 10 GB of disk to start on Linux. Windows and macOS need Docker Desktop, which asks for 8 GB of memory and, above 250 employees or $10 million in yearly revenue, a paid subscription (see the README's "On Windows" before you start there; we have not run it on Windows ourselves yet).
- **Docker, Docker Compose 2.24 or newer and git.** `docker compose version` shows it; an older one refuses `docker-compose.yml` at the first command. The app and its database (MongoDB 8) each run in a container. MongoDB has its own licence, the SSPL: free to run for your own plant, but not an open-source licence by the OSI's definition.
- **A processor with AVX or ARMv8.2**, which MongoDB 8 needs. Intel Core and AMD processors have had AVX since about 2011; many Celeron, Pentium and Atom processors don't, even recent ones. The README's "The processor" says how to check, and what to do without it.

## What it opens on the network

- **One port, 5000 (HTTP),** for the web page and its live updates. People on the plant network open `http://server-address:5000`, so a firewall between them has to let TCP 5000 in from that network. On Linux, Docker publishes the port past `ufw`: a `ufw` rule neither opens nor closes it. To close it to the network, set `STAYSOLVED_PORT=127.0.0.1:5000` in a file named `.env` beside `docker-compose.yml`.
- **For anything outside the plant network, put HTTPS in front of it.** The README has the four steps with Caddy, which gets a certificate by itself.
- MongoDB is not exposed: only the app container reaches it, over Docker's private network. That is why it runs without a password; never publish its port.

## What leaves the building

Nothing, unless you switch on an extra. Each extra sends only what it needs, and only once it is set up: in `server/.env`, or, for the AI provider's key and the chat channels, by an administrator in the app (Setup > About this install lists what is set up, wherever it was):

- The AI assistant (Merlin) sends questions and plant data, with the name, role and shift of the person asking, to the AI provider you choose.
- The Claude connector (off until an administrator switches it on in the app, not in `server/.env`) lets a person's Claude read the plant's records: what it reads goes to Anthropic under the plant's own Claude account. Claude reaches the server from Anthropic's addresses on port 443, or, for a server on the plant network only, through a small program on the person's own computer.
- The plant's rules for who is told send what they name (a new problem with who reported it, a late action, a hold still open) to Teams, Slack, Telegram or your webhook, and by email to the people they name.
- If an administrator switches on read-only tokens, the spreadsheet or tool pointed at them fetches the plant's numbers.
- Photos go to Cloudinary or an S3 bucket if you set one up (otherwise they stay on the server's disk).
- Email goes through your mail server. There is no password reset by email: an administrator resets a password.

Two things are fetched, and nothing is sent with them. Training videos load from YouTube or Vimeo in the viewer's browser, where a training links one. And the first time someone uploads a scanned PDF, the server downloads the text-reading data for the plant's language and English (a few MB each) from `cdn.jsdelivr.net`. A server with no way out to the internet skips this, and scanned pages stay unread; PDFs with real text are read as usual.

## Install

The README's "Install with Docker" is the whole procedure: clone the repository, check out the latest release's tag, copy `server/.env.example` to `server/.env`, set `JWT_SECRET`, then `docker compose pull app` and `docker compose up -d`. The page then asks for the first administrator and a setup code, so nobody else can get there first: `docker compose logs app` shows the code ("Setup code: ..."). Both containers start again by themselves after a restart, as soon as Docker is running.

## Keep it safe and up to date

- **Back up** the database, the photos and `server/.env` regularly, and keep the copies somewhere other than this server. Keep `server/.env` as safely as a password: the keys saved in the app are encrypted with its `JWT_SECRET`, so a restore without it loses them. The README's "Update and back up" has a script for every night, the commands by hand, and how to restore. Try a restore once before you need one.
- **Update** release by release: back up, then `git fetch --tags`, `git checkout` the new release's tag, `docker compose pull` and `docker compose up -d`. The compose file of a release names that release's image, which is published only after the tests pass on it; read CHANGELOG.md first. An update can change how records are stored, and only forward: **to go back, check out the earlier release and restore the backup taken before the update.**
- **About this install** (Setup, for whoever holds its permission; an administrator sees it at once) is one read-only page: what the install uses, where the plant's data leaves the server, every token with when it was last used (a PLC gateway's is on the gateway's own page), a saved key that can no longer be read, and when the last backup was once you set `BACKUP_MARKER_FILE` (the README says how).
- **A wall display** signs itself in with a link made under Plant Settings > Wall display links: set it as the start page of the screen's browser, and the display comes back after a power cut with no keyboard. The link works like a password for a read-only view of the board, so keep it on that computer only; it can be taken back at any time.
- **A shared tablet** is registered under Plant Settings > Shared tablets. Its sign-in page then lists the names of people who sign in with a badge number and a PIN, so each taps their name and types only the PIN. It signs nobody in by itself; its registration is a token kept in that browser and can be taken back.
- **When the network drops,** a report or a check's answers are kept in that browser and sent by themselves when the server answers; each page says "Not sent" until then. They belong to the person who made them and are sent only while that person is signed in on that device. Opening the app with no network at all is not offered.
- **A test copy** (`TEST_COPY=true`) says TEST COPY on every page and sends nothing to a chat channel or by email. Use it to try a restore or a new version; the README has the commands that keep it apart from the real plant.
- **Locked out?** If the only administrator has left or can't sign in, `scripts/restoreAdministrator.js` gives that role to a person already in the app, or gives that person a one-time password. It is run on the server, so only someone with access to the server can do it. The README's "Update and back up" has the command.
- **Security:** `SECURITY.md` says how sign-ins, tokens and saved secrets are stored, what is recorded and for how long, its known limits, what to do if you think the install was broken into, and how to report a security problem.
- **The licence (AGPL-3.0)** asks nothing of a plant that runs it as it is: the README's "Licence" says what it means in plain words.

## Questions

Write to insight@staysolved.com. A real person answers. For something that is broken, open an issue on GitHub; the README's "Getting help" says what to include.
