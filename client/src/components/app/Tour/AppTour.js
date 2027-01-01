// client/src/components/app/Tour/AppTour.js
// The first-use tour: a card that walks a person through the pages they can use and says
// what each is for. Each stop opens its page and rings what it talks about; "How to do it"
// opens the Help article behind the stop. The stops are the built-in Help articles marked
// as stops (server/seeds/help, "tour"), so the tour covers what this person's role may
// use and the modules that are on, in their language and the plant's own words.
// A person is offered it once, the first time they sign in (PUT /api/users/me/tour notes
// the answer), and can start it any time from Help. Not on the demo, which has its own
// tour, and not for a wall display's account. Not modal: the page stays usable.

// 1. React and React hooks
import React, { useState, useEffect, useCallback, useMemo } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { endAppTour, getAppTour, onAppTourChange, setAppTourStop, startAppTour } from '../../../utils/appTour';
import { articleIn } from '../../../i18n/names';

// 6. Custom hooks
import { useLanguage, usePlantSettings } from '../../../hooks';

// 7. Common components
import { TourCard, TourTitle, TourText, TourOpens, useTourTarget } from '../common';

// Where a raised card sits: under the menu bar
const RAISED_TOP = 76;
// Pages where the offer would be in the way: the first administrator's set-up steps
const NO_OFFER_ON = ['/getting-started'];
// Who answered the offer in this browser session (their record says so after a reload).
// By person: the next one to sign in on a shared tablet gets their own offer.
const ANSWERED = 'staysolved-app-tour-answered';

const whoAnswered = () => {
  try { return sessionStorage.getItem(ANSWERED); } catch { return null; }
};
const noteAnswered = (userId) => {
  try { sessionStorage.setItem(ANSWERED, userId); } catch { /* asked again after a reload at worst */ }
};

// ==================== STYLED COMPONENTS ====================

const HowTo = styled(TourOpens)`
  a {
    color: ${({ theme }) => theme.colors.primary.text};
    text-decoration: underline;
  }
`;

// ==================== COMPONENT ====================

function AppTour({ user = null }) {
  const { t } = useTranslation('nav');
  const { demoMode, loaded } = usePlantSettings();
  const { language } = useLanguage();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();

  // 1. State
  const [tour, setTour] = useState(getAppTour);
  // The person's stops: null until asked for
  const [stops, setStops] = useState(null);
  const [answeredBy, setAnsweredBy] = useState(whoAnswered);

  // 2. Computed values
  const userId = user ? String(user.id || user._id) : null;
  const answered = Boolean(userId && answeredBy === userId);
  const allowed = Boolean(user && loaded && !demoMode && !user.isDisplayAccount);
  const running = allowed && Boolean(tour);
  const wallDisplay = new URLSearchParams(search).get('display') === 'wall';
  const offering = allowed && !running && !user.tourSeen && !answered
    && !wallDisplay && !NO_OFFER_ON.includes(pathname) && Boolean(stops?.length);
  // The tour ends in Help, where it can be taken again
  const list = useMemo(() => [
    ...(stops || []),
    { slug: null, title: t('tour.endTitle'), overview: t('tour.endText'), pageRoute: '/help', target: 'help-search' }
  ], [stops, t]);
  const index = running ? Math.min(tour.stop, list.length - 1) : 0;
  const stop = running && stops ? articleIn(list[index], language) : null;
  const page = stop?.pageRoute || null;

  // 4. Effects
  useEffect(() => onAppTourChange(() => setTour(getAppTour())), []);

  // The stops this person gets, once the tour runs or could be offered
  const wanted = allowed && stops === null && (running || (!user.tourSeen && !answered));
  useEffect(() => {
    if (!wanted) return undefined;
    let cancelled = false;
    api.help.getTour()
      .then((res) => { if (!cancelled) setStops(res.data?.stops || []); })
      .catch(() => { if (!cancelled) setStops([]); });
    return () => { cancelled = true; };
  }, [wanted]);

  // Each stop opens its page (only when the stop changes, so people can wander off)
  useEffect(() => {
    if (page && `${pathname}${search}` !== page) navigate(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follow the stop, not every page change
  }, [page]);

  // Where the stop's target is, and where the card goes to stay off it
  const where = useTourTarget({
    active: Boolean(stop),
    stopKey: `${index}:${pathname}`,
    find: () => (stop?.target ? document.querySelector(`[data-tour="${stop.target}"]`) : null),
    raisedTop: RAISED_TOP
  });

  // 5. Event handlers
  // Taken or turned down, the offer is not made again
  const answer = useCallback((start) => {
    noteAnswered(userId);
    setAnsweredBy(userId);
    api.users.markTourSeen().catch(() => {});
    if (start) startAppTour();
  }, [userId]);

  const close = useCallback(() => endAppTour(), []);

  // Started from Help before the offer was answered: that is the answer
  useEffect(() => {
    if (running && !user.tourSeen && !answered) answer(false);
  }, [running, user, answered, answer]);

  useEffect(() => {
    if (!running && !offering) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (running) close(); else answer(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [running, offering, close, answer]);

  if (offering) {
    return (
      <TourCard
        label={t('tour.appLabel')}
        place={where}
        raisedTop={RAISED_TOP}
        onClose={() => answer(false)}
        onBack={() => answer(false)}
        backLabel={t('tour.notNow')}
        onNext={() => answer(true)}
        nextLabel={t('tour.start')}
      >
        <TourTitle>{t('tour.offerTitle')}</TourTitle>
        <TourText>{t('tour.offerText', { count: stops.length })}</TourText>
      </TourCard>
    );
  }

  if (!stop) return null;

  const last = index === list.length - 1;

  return (
    <TourCard
      label={t('tour.appLabel')}
      index={index}
      total={list.length}
      place={where}
      raisedTop={RAISED_TOP}
      onClose={close}
      onBack={() => setAppTourStop(index - 1)}
      onNext={last ? close : () => setAppTourStop(index + 1)}
      nextLabel={last ? t('tour.done') : t('tour.next')}
    >
      <TourTitle>{stop.title}</TourTitle>
      <TourText>{stop.overview}</TourText>
      {stop.slug && (
        <HowTo><Link to={`/help/${stop.slug}`}>{t('tour.howTo')}</Link></HowTo>
      )}
    </TourCard>
  );
}

AppTour.propTypes = {
  // The person signed in: tourSeen says the offer was answered, isDisplayAccount a wall screen
  user: PropTypes.shape({ tourSeen: PropTypes.bool, isDisplayAccount: PropTypes.bool })
};

export default AppTour;
