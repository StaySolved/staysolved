// client/src/components/app/WallSound.js
// The wall display's sound for a new urgent call, with the display's own switch for it.
// The urgent calls open now are known by id: one that was not there at the last look makes
// the sound (not the ones the page opened with). The choice is kept in this browser. A
// browser lets a page make sound only after someone has touched it, so after a reload the
// switch says to tap it.

// 1. React and React hooks
import React, { useEffect, useMemo, useRef, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { chimeIsReady, playChime, readyChime } from '../../utils/chime';

const SoundButton = styled.button`
  position: fixed;
  right: ${({ theme }) => theme.spacing[3]};
  bottom: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  cursor: pointer;
`;

const KEPT = 'wallSound';
const kept = () => { try { return window.localStorage.getItem(KEPT) === 'on'; } catch (error) { return false; } };

function WallSound({ lines, loading = false }) {
  const { t } = useTranslation('common');
  const urgentIds = useMemo(() => lines.flatMap(line => [...(line.openIssues || []), ...(line.inProgressIssues || [])])
    .filter(issue => issue.urgent).map(issue => String(issue._id)).sort().join(','), [lines]);
  const known = useRef(null);
  const [on, setOn] = useState(kept);
  const [ready, setReady] = useState(chimeIsReady);

  useEffect(() => {
    if (loading) return;
    const now = new Set(urgentIds ? urgentIds.split(',') : []);
    const fresh = known.current && [...now].some(id => !known.current.has(id));
    known.current = now;
    if (fresh && on) playChime();
  }, [urgentIds, loading, on]);

  const toggle = () => {
    const next = !(on && ready);
    if (next) setReady(readyChime());
    setOn(next);
    try { window.localStorage.setItem(KEPT, next ? 'on' : 'off'); } catch (error) { /* this browser keeps nothing: the choice lasts until the page is closed */ }
    // (it plays once as it is turned on, so the person hears what it is)
    if (next) playChime();
  };

  return (
    <SoundButton type="button" onClick={toggle} aria-pressed={on && ready} data-testid="wall-sound">
      {on && ready ? t('wallDashboard.soundOn') : on ? t('wallDashboard.soundTap') : t('wallDashboard.soundOff')}
    </SoundButton>
  );
}

WallSound.propTypes = {
  // The board's lines, each with its open and in-progress calls
  lines: PropTypes.arrayOf(PropTypes.object).isRequired,
  loading: PropTypes.bool
};

export default WallSound;
