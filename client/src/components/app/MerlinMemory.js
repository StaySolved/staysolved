// client/src/components/app/MerlinMemory.js
// What Merlin remembers about the person signed in, with a button to clear it.
// Merlin keeps how someone likes answers, the lines they ask about and what
// they are interested in. It keeps no skill levels and nothing about what someone got wrong.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../utils/apiClient';
import { errorMessage } from '../../i18n/errors';

// 6. Custom hooks
import { usePlantSettings } from './context/PlantSettingsContext';

// 8. Components
import { Button, DashboardSectionTitle, ErrorMessage, SecondaryText } from './common';

const List = styled.ul`
  margin: ${({ theme }) => `${theme.spacing[2]} 0`};
  padding-left: ${({ theme }) => theme.spacing[5]};
  line-height: 1.5;
`;

function MerlinMemory() {
  const { t } = useTranslation('merlin');
  const { demoMode } = usePlantSettings();
  const [state, setState] = useState({ loading: true, profile: null, error: '' });
  // Also while Merlin is switched off: what it kept before can still be seen and cleared
  const show = !demoMode;

  const load = useCallback(async () => {
    try {
      const res = await api.ai.getMyProfile();
      setState({ loading: false, profile: res.data?.profile || null, error: '' });
    } catch (err) {
      setState({ loading: false, profile: null, error: errorMessage(err, 'merlin:memory.loadFailed') });
    }
  }, []);

  useEffect(() => { if (show) load(); }, [show, load]);

  const clear = async () => {
    try {
      await api.ai.clearMyProfile();
      setState({ loading: false, profile: null, error: '' });
    } catch (err) {
      setState(prev => ({ ...prev, error: errorMessage(err, 'merlin:memory.clearFailed') }));
    }
  };

  const { profile, loading, error } = state;
  // Nothing kept and nothing to say: leave the page as it is
  if (!show || (!loading && !profile && !error)) return null;
  const depth = profile?.communicationStyle?.preferredDepth;
  const lines = profile ? [
    depth && t('memory.depth', { depth: t(`memory.depths.${depth}`, { defaultValue: depth }) }),
    profile.lines?.length > 0 && t('memory.lines', { lines: profile.lines.join(', ') }),
    ...(profile.notes || [])
  ].filter(Boolean) : [];

  return (
    <>
      <DashboardSectionTitle>{t('memory.title')}</DashboardSectionTitle>
      <SecondaryText>{t('memory.intro')}</SecondaryText>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {!loading && lines.length === 0 && <SecondaryText as="p">{t('memory.nothing')}</SecondaryText>}
      {lines.length > 0 && (
        <>
          {/* eslint-disable-next-line react/no-array-index-key -- plain lines of text */}
          <List>{lines.map((line, i) => <li key={i}>{line}</li>)}</List>
          <Button type="button" $variant="outline" $size="sm" onClick={clear}>{t('memory.clear')}</Button>
        </>
      )}
    </>
  );
}

export default MerlinMemory;
