#!/usr/bin/env python3
"""Counts one day's visits to the demo site from the apps' own request logs, and keeps only totals.

    0 0 * * * sleep 120 && /opt/staysolved/deploy/count-visits.py >> $HOME/staysolved-count.log 2>&1

Run it just after midnight, from cron, as whoever runs the site (docker-compose.demo.yml). It
reads yesterday's requests of each plant's app and adds one line per plant to
~/staysolved-visits.csv (VISITS_FILE for another place): page views, different visitors,
demo sign-ins, the sites people came from, the names on shared links (?from=linkedin or
?utm_source=linkedin), and which search engines and AI assistants read the site. No address
and no browser is written anywhere: they are used to tell people from crawlers and to count a
visitor once, and forgotten when the script ends.

Most of what asks a new site for its front page is a program looking for holes, and many say
they are a browser. So a visit counts only from a browser that also ran the page: it asks for
the demo's details as it opens.

What it cannot see: a page opened from another page of the site (the browser does that by
itself), and what the capped log has already dropped on a very busy day (30 MB per plant,
docker-compose.yml). An update makes the apps anew and their logs start empty, so count just
before it. The count at midnight then adds the rest of the day:

    count-visits.py --day today          before "docker compose up -d" of an update
    count-visits.py --day 2027-01-14     another day
    count-visits.py --read file          count a saved log and print it, writing nothing
"""
import argparse
import csv
import datetime
import os
import re
import subprocess
import sys
from collections import Counter
from urllib.parse import parse_qs, urlsplit

APPS = {'cookie': 'app', 'medical': 'app-medical', 'automotive': 'app-automotive'}
PAGES = {'/': 'home', '/install': 'install'}
NUMBERS = ['home', 'install', 'visitors', 'signins']
LISTS = ['came_from', 'link_names', 'crawlers']
COLUMNS = ['day', 'plant', *NUMBERS, *LISTS, 'counted_at']

# One request in the "combined" log format (server/middleware/requestLogger.js)
REQUEST = re.compile(r'(?P<address>\S+) - \S+ \[[^\]]+\] "(?P<method>[A-Z]+) (?P<path>\S+) HTTP/[\d.]+" '
                     r'(?P<status>\d{3}) \S+ "(?P<referrer>[^"]*)" "(?P<browser>[^"]*)"')
# The crawlers worth knowing by name; any other robot is left out of every number
CRAWLERS = ['Googlebot', 'Google-InspectionTool', 'bingbot', 'DuckDuckBot', 'Applebot', 'YandexBot', 'OAI-SearchBot',
            'ChatGPT-User', 'GPTBot', 'Claude-SearchBot', 'Claude-User', 'ClaudeBot', 'PerplexityBot', 'Perplexity-User',
            'LinkedInBot', 'facebookexternalhit', 'Slackbot', 'Twitterbot', 'redditbot']
ROBOT = re.compile(r'bot|crawl|spider|slurp|preview|monitor|uptime|scan|headless|lighthouse|python|curl|wget|go-http|java/|'
                   r'okhttp|axios|node|libwww|httpclient|facebookexternalhit|inspectiontool|-user/', re.I)
LINK_NAMES = ('from', 'utm_source', 'ref')
# What the page itself asks for as it opens (client/src/App.js, useDemoInfo.js)
RAN_THE_PAGE = ('/api/auth/me', '/api/demo')
# The page, or "unchanged since you last had it". A redirect is no view: the page it leads to is
SEEN = ('200', '304')


def plain(text):
    """What a stranger sent, fit for a spreadsheet: short, letters and digits first, no formula"""
    return re.sub(r'[^a-z0-9._-]', '', text.lower()).lstrip('._-')[:40]


def site_of(referrer):
    """The site a visitor came from, or '' (none, this site itself, or nonsense)"""
    try:
        host = plain(urlsplit(referrer).hostname or '').removeprefix('www.')
    except ValueError:
        return ''
    return '' if host == 'staysolved.com' or host.endswith('.staysolved.com') else host


def count(lines):
    """The totals of these log lines: {'home': 3, ..., 'came_from': Counter, ...}"""
    totals = Counter()
    came_from, link_names, crawlers, visitors = Counter(), Counter(), Counter(), set()
    views, browsers = [], set()
    for line in lines:
        found = REQUEST.search(line)
        if not found:
            continue
        # (not urlsplit: a stranger's "//[" makes it raise, and one such line must not stop the count)
        (path, _, query), status = found['path'].partition('?'), found['status']
        name = next((one for one in CRAWLERS if one.lower() in found['browser'].lower()), None)
        if name:
            crawlers[name] += path in PAGES and status in SEEN
            continue
        if ROBOT.search(found['browser']) or len(found['browser']) < 20:
            continue
        who = (found['address'], found['browser'])
        if path in RAN_THE_PAGE:
            browsers.add(who)
        if found['method'] == 'POST' and path == '/api/auth/login' and status == '200':
            totals['signins'] += 1
        if found['method'] == 'GET' and path in PAGES and status in SEEN:
            views.append((who, path, query, found['referrer']))
    for who, path, query, referrer in views:
        if who not in browsers:
            continue
        totals[PAGES[path]] += 1
        visitors.add(who)
        site = site_of(referrer)
        if site:
            came_from[site] += 1
        asked = parse_qs(query)
        key = next((one for one in LINK_NAMES if one in asked), None)
        if key:
            link_names[plain(asked[key][0]) or 'other'] += 1
    return {'home': totals['home'], 'install': totals['install'], 'visitors': len(visitors), 'signins': totals['signins'],
            'came_from': came_from, 'link_names': link_names, 'crawlers': +crawlers}


def written(value):
    """A cell: a number, or "google.com 4, linkedin.com 1" """
    return ', '.join(f'{name} {times}' for name, times in value.most_common(20)) if isinstance(value, Counter) else value


def read_list(cell):
    """The other way: "google.com 4, linkedin.com 1" back to a Counter"""
    return Counter({name: int(times) for name, times in (one.rsplit(' ', 1) for one in cell.split(', ') if one)})


def docker(*command):
    """What a docker command says"""
    folder = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    answer = subprocess.run(['docker', *command], cwd=folder, env={'SITE_DOMAIN': 'staysolved.com', **os.environ}, stdin=subprocess.DEVNULL,
                            capture_output=True, text=True, errors='replace', check=False)
    if answer.returncode:
        sys.exit(f"docker {' '.join(command[:1])} failed: {answer.stderr.strip()}")
    return answer.stdout


COMPOSE = ('compose', '-f', 'docker-compose.yml', '-f', 'docker-compose.demo.yml')


def requests_of(app, day):
    """That day's log of one app, by this computer's clock"""
    start, end = (datetime.datetime.combine(one, datetime.time()).astimezone() for one in (day, day + datetime.timedelta(days=1)))
    return docker(*COMPOSE, 'logs', '--no-log-prefix', '--no-color', '--since', start.isoformat(), '--until', end.isoformat(), app).splitlines()


def made_at(app):
    """When this app's container was made, which is when its log began"""
    container = docker(*COMPOSE, 'ps', '-aq', app).split()
    made = docker('inspect', '-f', '{{.Created}}', container[0]).strip() if container else ''
    return datetime.datetime.fromisoformat(re.sub(r'\.\d+', '', made).replace('Z', '+00:00')) if made else None


def row_for(plant, app, day, saved):
    """One plant's day. Counted before, the new count takes its place, unless the log began
    after that count (an update in between): then the two are parts of one day."""
    row = {'day': day.isoformat(), 'plant': plant, **count(requests_of(app, day))}
    made = made_at(app) if saved and saved.get('counted_at') else None
    if made and made > datetime.datetime.fromisoformat(saved['counted_at']):
        row.update({name: row[name] + int(saved[name]) for name in NUMBERS})
        row.update({name: row[name] + read_list(saved[name]) for name in LISTS})
    row.update({name: written(row[name]) for name in LISTS})
    return {**row, 'counted_at': datetime.datetime.now().astimezone().isoformat(timespec='seconds')}


def day_of(text):
    today = datetime.date.today()
    return {'today': today, 'yesterday': today - datetime.timedelta(days=1)}.get(text) or datetime.date.fromisoformat(text)


def main():
    options = argparse.ArgumentParser(description='Count one day of visits to the demo site')
    options.add_argument('--day', default='yesterday', type=day_of, help='yesterday (the default), today or a date like 2027-01-14')
    options.add_argument('--read', help='a saved log to count and print, writing nothing')
    chosen = options.parse_args()
    if chosen.read:
        with open(chosen.read, encoding='utf-8', errors='replace') as log:
            for name, value in count(log).items():
                print(f'{name}: {written(value)}')
        return
    target = os.environ.get('VISITS_FILE') or os.path.expanduser('~/staysolved-visits.csv')
    saved = []
    if os.path.exists(target):
        with open(target, newline='', encoding='utf-8') as file:
            saved = list(csv.DictReader(file))
    that_day = {row['plant']: row for row in saved if row['day'] == chosen.day.isoformat()}
    rows = [row_for(plant, app, chosen.day, that_day.get(plant)) for plant, app in APPS.items()]
    kept = [row for row in saved if row['day'] != chosen.day.isoformat()]
    with open(target + '.new', 'w', newline='', encoding='utf-8') as file:
        table = csv.DictWriter(file, COLUMNS)
        table.writeheader()
        table.writerows(sorted(kept + rows, key=lambda row: row['day']))
    os.replace(target + '.new', target)
    for row in rows:
        print(f"{row['day']} {row['plant']}: {row['home']} home, {row['install']} install, {row['visitors']} visitors, {row['signins']} sign-ins")


if __name__ == '__main__':
    main()
