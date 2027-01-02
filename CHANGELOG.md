# Changes

What changed in each release of StaySolved, newest first. A release is a version tag; `docker compose pull app` downloads its image, and About, in the user menu, shows which version an install runs.

## 0.1.1

For the public demo site. Nothing changes for a plant that runs the app, and there is nothing to do beyond the commands under "Update and back up".

- **Fixed:** the demo site's front page and install guide waited for the sign-in check before they showed, and the site's `robots.txt` told search engines not to ask for it. So a search engine saw "Initializing application..." and no more. Both pages show at once now, also when the server answers slowly or not at all.
- **Fixed:** `robots.txt` closed the sitemap, the site's icon and every link with something like `?utm_source=newsletter` on its end.
- **Changed:** the server sends both pages with their words in them (drawn while the client is built), for visitors on slow connections and for whatever reads a page without running JavaScript.
- **New:** `deploy/count-visits.py` adds up the demo site's visits once a night from the request log and keeps totals only. The privacy note at the foot of the site says so.

## 0.1.0

The first release: the app as the [README](README.md) describes it. Nothing was released before it, so there is nothing to compare it with.

From here on, each release lists:

- **New:** what people can now do.
- **Changed:** what works differently, and anything an administrator has to do when updating beyond the commands under "Update and back up" in the README.
- **Fixed:** what was wrong.
- **Security:** what was fixed, with credit to whoever reported it if they want it.
