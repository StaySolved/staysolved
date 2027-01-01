// client/src/components/app/Demo/DemoTour.js
// The demo tour: a card in the corner that walks the plant manager
// through four things hiding in the demo plant's data. Each stop opens its page and draws
// an orange ring around what it talks about (marked data-tour="..."); the card moves or the
// page scrolls so it never covers that (the card and the ring are common/Tour, shared with
// the first-use tour). The stops are the plant's tourStops in
// components/landing/plants.js; the line-history stop finds the note it quotes and gives
// its time; an analytics stop opens Issue Analytics on one line (and station). × and
// Escape end the tour for the session (utils/demoTour.js); the last
// button switches to the technician and opens the line's window. Non-modal: the page
// stays usable while it shows.

// 1. React and React hooks
import React, { useState, useEffect, useCallback } from 'react';

// 3. Third-party libraries
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { endDemoTour, getDemoTour, onDemoTourChange, setDemoTourStop } from '../../../utils/demoTour';

// 6. Custom hooks
import { useDemoInfo } from '../../../hooks';
import { usePlantSettings } from '../context/PlantSettingsContext';
import { useDemoSwitch } from './useDemoSwitch';

// 7. Common components
import { TourCard, TourTitle, TourText, TourQuote, TourOpens, useTourTarget } from '../common';

// 10. Local constants/config
import { plantFor } from '../../landing/plants';
import { toApiParams } from '../IssueAnalytics/config/issueAnalyticsConfig';
import i18n from '../../../i18n';

// Issue Analytics opens on the last 3 months on the demo: the tour's live numbers use the same
const DEMO_ANALYTICS_RANGE = '90';

// A line-history stop shows the days around the note it quotes, or the last two weeks
const HISTORY_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
// Where a raised card sits: under the menu and the demo bar
const RAISED_TOP = 124;

// ==================== HELPERS ====================

/** The element a stop points at: its data-tour mark, or the history entry it is about */
function findTarget(stop) {
  if (stop.target) return document.querySelector(`[data-tour="${stop.target}"]`);
  const text = stop.history && (stop.history.find || stop.history.note);
  if (text) {
    // Entries keep their stored text in data-tour-find: what they show can be in another language
    const card = [...document.querySelectorAll('main [data-tour-card]')].find(c => (c.dataset.tourFind || '').includes(text));
    if (card) return card;
    const xpath = `//main//*[contains(text(), ${JSON.stringify(text)})]`;
    const node = document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
    // The whole Timeline entry (marked data-tour-card), not only its line of text
    return node?.parentElement?.closest('[data-tour-card]') || node?.parentElement || null;
  }
  return null;
}

/**
 * Where a stop goes: a line's id, a station's id on it, and the latest note on it
 * containing some words (its time, for "{time}", and its date, for the history's dates).
 * @param {{ line: string, station?: string, note?: string }} place
 */
async function findLine({ line, station, note }, timezone) {
  const res = await api.lines.getAll();
  const lines = res.data?.lines || res.data || [];
  const match = lines.find(m => m.name === line);
  if (!match) return null;
  const found = { id: match._id };
  if (station) {
    const stations = await api.lines.getStations(match._id);
    found.stationId = (stations.data?.stations || []).find(s => s.name === station)?._id;
  }
  if (note) {
    const issues = await api.lines.getIssuesByLine(match._id);
    const latest = (issues.data?.issues || issues.data || [])
      .flatMap(issue => issue.workNotes || [])
      .filter(n => (n.text || '').includes(note))
      .map(n => new Date(n.createdAt))
      .sort((a, b) => b - a)[0];
    if (latest) {
      found.date = latest;
      found.time = latest.toLocaleTimeString(i18n.language, { hour: 'numeric', minute: '2-digit', timeZone: timezone })
        .replace('AM', 'a.m.').replace('PM', 'p.m.');
    }
  }
  return found;
}

/** A date as YYYY-MM-DD in plant time */
const plantDay = (date, timezone) => date.toLocaleDateString('en-CA', { timeZone: timezone });

// ==================== COMPONENT ====================

function DemoTour() {
  const { t } = useTranslation('nav');
  const { demoMode, timezone } = usePlantSettings();
  const demo = useDemoInfo();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const switchTo = useDemoSwitch();
  const [tour, setTour] = useState(getDemoTour);
  const [line, setLine] = useState(null);

  useEffect(() => onDemoTourChange(() => setTour(getDemoTour())), []);

  const plant = demo?.enabled ? plantFor(demo.plant.key) : null;
  const stops = plant ? plant.tourStops.filter(s => s.title) : [];
  const active = Boolean(demoMode && tour && stops.length > 0);
  const index = active ? Math.min(tour.stop, stops.length - 1) : 0;
  const stop = active ? stops[index] : null;

  // History and analytics stops: the line (and station, and note) they open
  const history = stop?.history;
  const place = history || stop?.analytics;
  useEffect(() => {
    if (!place) return undefined;
    let cancelled = false;
    findLine(place, timezone)
      .then((found) => { if (!cancelled) setLine(found && { ...found, place }); })
      .catch(() => { if (!cancelled) setLine(null); });
    return () => { cancelled = true; };
  }, [place, timezone]);
  const here = line?.place === place ? line : null;

  const page = (() => {
    if (!stop) return null;
    if (!place) return stop.page;
    if (!here) return null;
    if (!history) return `/issue-analytics?line=${here.id}${here.stationId ? `&station=${here.stationId}` : ''}`;
    // The days around the note, or the last two weeks
    const to = here.date ? new Date(here.date.getTime() + DAY_MS) : new Date();
    const from = new Date((here.date ? here.date.getTime() : to.getTime()) - (here.date ? DAY_MS : HISTORY_DAYS * DAY_MS));
    const search = history.search ?? (history.note ? history.note.split(' ').slice(0, 2).join(' ') : '');
    return `/timeline?line=${here.id}&from=${plantDay(from, timezone)}&to=${plantDay(to, timezone)}${search ? `&search=${encodeURIComponent(search)}` : ''}`;
  })();

  // A stop with live numbers ("{count} of {total} problems"): the same as the page shows
  const [numbers, setNumbers] = useState(null);
  const live = stop?.live;
  useEffect(() => {
    if (live !== 'topRootCause') return undefined;
    let cancelled = false;
    api.analytics.getIssues(toApiParams({ range: DEMO_ANALYTICS_RANGE }))
      .then((res) => {
        const top = res.data?.byRootCause?.[0];
        if (!cancelled && top) setNumbers({ count: top.count, total: res.data.summary.issues });
      })
      .catch(() => { if (!cancelled) setNumbers(null); });
    return () => { cancelled = true; };
  }, [live]);

  // Each stop opens its page (only when the stop changes, so visitors can wander off)
  useEffect(() => {
    if (page && `${pathname}${search}` !== page) navigate(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follow the stop, not every page change
  }, [page]);

  // Where the stop's target is, and where the card goes to stay off it
  const where = useTourTarget({
    active: Boolean(stop),
    stopKey: `${index}:${pathname}`,
    find: () => findTarget(stop),
    side: stop?.side,
    raisedTop: RAISED_TOP
  });

  const close = useCallback(() => endDemoTour(), []);

  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active, close]);

  const finish = async () => {
    const { role, line } = plant.tourFinish || {};
    endDemoTour();
    if (!role) return;
    const found = line ? await findLine({ line }, timezone).catch(() => null) : null;
    switchTo(role, found ? `/dashboard?line=${found.id}` : '/dashboard');
  };

  if (!active) return null;

  const last = index === stops.length - 1;
  // The note's time ("1:53 a.m.") ends the sentence itself
  const time = here?.time || t('demo.tourAtNight');
  // Until the page's numbers arrive, the stop's own wording without them (bodyWaiting)
  // Without the note's time, the stop's own sentence for it (bodyNight)
  const base = !here?.time && stop.bodyNight ? stop.bodyNight : stop.body;
  const body = (numbers || !stop.bodyWaiting ? base : stop.bodyWaiting)
    .replace('{time}.', time.endsWith('.') ? time : `${time}.`).replace('{time}', time)
    .replace('{count}', numbers?.count ?? '').replace('{total}', numbers?.total ?? '');

  return (
    <TourCard
      label={t('demo.tourLabel')}
      index={index}
      total={stops.length}
      place={where}
      raisedTop={RAISED_TOP}
      onClose={close}
      onBack={() => setDemoTourStop(index - 1)}
      onNext={last ? finish : () => setDemoTourStop(index + 1)}
      nextLabel={stop.next}
    >
      <TourTitle>{stop.title}</TourTitle>
      <TourText>{body}</TourText>
      {stop.quote && (
        <TourQuote>
          <blockquote>{stop.quote}</blockquote>
          {stop.quoteBy && <figcaption>{stop.quoteBy}</figcaption>}
        </TourQuote>
      )}
      {stop.opens && <TourOpens>{stop.opens}</TourOpens>}
    </TourCard>
  );
}

export default DemoTour;
