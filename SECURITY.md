# Security

## Reporting a vulnerability

Please don't open a public issue for a security problem. Email **insight@staysolved.com** with:

- what the problem is and where (a URL, a file, an API route),
- how to reproduce it, and
- what someone could do with it.

No reply time is promised: one person maintains the project. Once it's fixed, we'll credit you in the release notes ([CHANGELOG.md](CHANGELOG.md)) if you'd like.

Please test only against your own install or the public demo, without harming its data or other visitors, and don't try to get at anyone else's data.

## Supported versions

Only the latest release gets security fixes. A fix goes into a new release, listed on the Releases page on GitHub and in [CHANGELOG.md](CHANGELOG.md); to hear of one, watch the repository on GitHub for releases. Keep your install up to date, release by release: back up, check out the new release's tag, then `docker compose pull` and `docker compose up -d` (the README's "Update and back up").

StaySolved is built and kept up by one person, and no company stands behind it. No outside security audit has been done.

## How it keeps your plant's data

What follows is what the code does today. Where something is weaker than you might expect, it says so under "Known limits".

**Where the data is.** Everything is in your own MongoDB database and, for photos and documents, on your server's disk (or your own S3 or Cloudinary account if you set one). Nothing is sent to us. What can leave the server, and only once you set it up: email, your chat channels (Teams, Slack, Telegram), your AI provider for Merlin, and Claude through the connector. Setup > About this install lists what your install uses.

**Sign-in.**
- Passwords and PINs are stored only as bcrypt hashes (cost 12). A forgotten one is reset by an administrator; there is no reset by email. A reset ends every sign-in that person has, at once. Someone with an email then has to choose a password of their own at the next sign-in; a PIN stays as the administrator set it.
- After 5 failed attempts an account is locked for 15 minutes (both are the plant's rules, Plant Settings > Rules): while it is locked even the right password is refused, and so are its tokens, but someone already signed in works on. Failed sign-ins from one address are also limited to 20 in 15 minutes (`LOGIN_FAILURES_PER_ADDRESS` in `server/.env` raises it, up to 1,000), and wrong two-factor codes to 5 in 5 minutes.
- Removing a person, their last day passing or a password change stops their open sessions at the next request, and their live updates within a minute.
- Two-factor sign-in (an authenticator app's code) can be required for a role or a person. Its secret is stored encrypted (as below), and its backup codes as bcrypt hashes, each working once.
- The session is two cookies the page's scripts cannot read (`httpOnly`), sent only over HTTPS when the page comes over HTTPS, and `SameSite=Strict` in production. The token that renews a session is stored only as a SHA-256 hash. The sign-in lasts a day, or 30 days with "remember me", and a person is signed out after 15 minutes idle by default (a plant's rule; a wall display's account is never signed out for being idle).
- Nobody reaches past what they hold: a person can give a role, change a role, reset someone's password or two-factor, or make a token or display link for someone, only where everything involved is within their own permissions. Only the Administrator acts on the Administrator.
- Signed actions (role and permission changes, changeover checklists and others the plant picks) ask for the person's password again, and are refused when their audit entry can't be written.

**Tokens.** The tokens the app makes (the Claude connector, the spreadsheet links, wall display links, shared tablets, PLC gateways) are shown once and stored only as a SHA-256 hash. Each can be revoked where it was made, and About this install lists them all but the PLC gateways'.

**Secrets saved in the app** (chat channel addresses, bot tokens, AI keys, two-factor secrets) are encrypted with AES-256 under a key made from `LLM_CONFIG_SECRET`, or `JWT_SECRET` where that is not set. Keep `server/.env` with your backups: without it a restored database can't read them.

**Photos and documents** open only for someone signed in (files kept on Cloudinary are served by Cloudinary).

**The page itself** is served with a content security policy that runs only the app's own scripts and refuses to be framed by another site. Request bodies are cleaned of database operators before they are read.

**What is recorded, and for how long.**
- The audit log records who changed what, when, from which address and why. The app never changes an entry. It keeps every entry unless the plant sets how many years to keep them (Plant Settings > Rules); then entries older than that are removed once a day, and the log records how many went.
- Each person's sign-in sessions (when they started and were last active) are kept for 365 days, then removed by the database.
- The server prints each request (the address it came from, the path, the result and the browser) to its output. `docker-compose.yml` keeps the newest 30 MB of it (`docker compose logs app` reads it), so copy it early if something looks wrong. Errors also go to files of 5 MB inside the container, the newest five kept until the container is replaced.

## Known limits

- **On plain http, passwords and PINs cross the network unencrypted.** That is the default on a plant network. Keep the app on a network you trust, or put HTTPS in front of it (the README's "Reach it from other computers").
- **The database has no password inside Docker.** MongoDB is on Docker's private network and its port is not published. Keep it that way: anyone who can reach port 27017 can read and change everything.
- **A backup holds everything but the keys.** Passwords, tokens and two-factor secrets in it can't be used without `server/.env`, but the plant's records in it can be read. Treat backups as secret.
- **The encryption of saved secrets has no integrity check** (AES-256-CBC). Changing them takes write access to the database, which is already everything.
- **The audit log is not tamper-proof.** Someone with direct access to the database can still change it.
- **Access to the server is access to the app.** Whoever can run commands on it can make a person in the app its administrator and give them a new password (`scripts/restoreAdministrator.js`, written to the audit log).

## If you think your install was broken into

1. Take the server off the network, and keep a copy of the database and the server's logs as they are.
2. Change `JWT_SECRET` in `server/.env` and run `docker compose up -d` (a restart alone keeps the old secret). Everyone is signed out. If `LLM_CONFIG_SECRET` is not set, saved channel addresses, AI keys and two-factor secrets can no longer be read: enter the first two again and change them at their source (a new webhook, a new key), and reset each person's two-factor so they set it up again.
3. Revoke every token where it was made, and make new ones only for what you need: Plant Settings has the Claude connector, the read-only tokens, the wall display links and the shared tablets, and each PLC gateway gets a new token under PLC Configuration > Gateways. Setup > About this install lists them all but the gateways'.
4. Reset the passwords and PINs of the administrators and anyone else who matters, and read the audit log for what was changed.
5. If you think a flaw in the app let them in, tell us as above.

## Running it safely

- Set a long random `JWT_SECRET` (at least 32 characters).
- Put HTTPS in front of anything reachable from outside your plant network (see the README).
- Keep the MongoDB port private. Docker Compose doesn't publish it.
- Back up the database and the photos regularly, and keep the backups off the server (the README's "Update and back up" has the commands, and how to restore).
