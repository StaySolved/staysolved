// client/src/components/app/LineDashboard/components/MyLinesToday.js
// On the board, for the person signed in: which lines they are on today. Until they say,
// it is their usual lines (set by an administrator on their account). What they say holds
// for the plant's day. With some lines theirs, "Only my lines" narrows the board to them.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { MapPin } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';

// 6. Custom hooks
import { useLocalName, usePlantTerms } from '../../../../hooks';
import { useNotifications } from '../../../../hooks/useNotifications';

// 7. Common components
import { Button, ButtonGroup, SecondaryText, TagMultiSelect } from '../../common';

const Panel = styled.div`
  max-width: 480px;
  margin: ${({ theme }) => `0 0 ${theme.spacing[3]}`};
`;

function MyLinesToday({ lines, only, onChange }) {
  const { t } = useTranslation('issues');
  const terms = usePlantTerms();
  const localName = useLocalName();
  const { showNotification } = useNotifications();
  const [state, setState] = useState({ said: false, lines: [], loaded: false });
  const [open, setOpen] = useState(false);

  // What the server says, kept here and told to the board (the ids, and whether to show only them)
  const take = useCallback((answer, showOnly) => {
    const mine = answer?.lines || [];
    setState({ said: Boolean(answer?.said), lines: mine, loaded: true });
    onChange({ ids: mine.map(line => String(line.id)), only: showOnly && mine.length > 0 });
  }, [onChange]);

  useEffect(() => {
    let cancelled = false;
    api.users.getLinesToday()
      .then((res) => { if (!cancelled) take(res.data, false); })
      .catch(() => { if (!cancelled) setState(prev => ({ ...prev, loaded: true })); });
    return () => { cancelled = true; };
  }, [take]);

  const save = async (call) => {
    try {
      take((await call()).data, only);
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'issues:myLines.failed') });
    }
  };

  if (!state.loaded) return null;
  const ids = state.lines.map(line => String(line.id));
  const named = state.lines.map(line => localName(line, 'name')).join(', ');

  return (
    <div data-testid="my-lines-today">
      <ButtonGroup>
        <Button type="button" $variant="outline" $size="sm" onClick={() => setOpen(value => !value)} aria-expanded={open}>
          <MapPin size={14} aria-hidden="true" />{' '}
          {ids.length ? t('myLines.on', { lines: named }) : t('myLines.none', { lines: terms.lower.lines })}
        </Button>
        {ids.length > 0 && (
          <Button type="button" $variant="sort" $active={only} aria-pressed={only} onClick={() => onChange({ ids, only: !only })}>
            {t('myLines.only', { lines: terms.lower.lines })}
          </Button>
        )}
      </ButtonGroup>
      {open && (
        <Panel>
          <TagMultiSelect
            options={lines}
            selectedValues={ids}
            onChange={picked => save(() => api.users.sayLinesToday(picked))}
            getOptionLabel={line => localName(line, 'name')}
            getOptionValue={line => String(line._id)}
            placeholder={t('myLines.pick', { lines: terms.lower.lines })}
          />
          <SecondaryText as="p">
            {state.said ? t('myLines.saidHelp') : t('myLines.usualHelp', { lines: terms.lower.lines })}
          </SecondaryText>
          {state.said && (
            <Button type="button" $variant="ghost" $size="sm" onClick={() => save(() => api.users.forgetLinesToday())}>
              {t('myLines.usual', { lines: terms.lower.lines })}
            </Button>
          )}
        </Panel>
      )}
    </div>
  );
}

MyLinesToday.propTypes = {
  // The board's lines, to pick from
  lines: PropTypes.arrayOf(PropTypes.shape({ _id: PropTypes.string.isRequired, name: PropTypes.string.isRequired })).isRequired,
  // Whether the board shows only this person's lines
  only: PropTypes.bool.isRequired,
  // ({ ids, only }) => the board keeps them
  onChange: PropTypes.func.isRequired
};

export default MyLinesToday;
