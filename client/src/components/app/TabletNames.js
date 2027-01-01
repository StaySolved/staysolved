// client/src/components/app/TabletNames.js
// On a shared tablet the plant registered (utils/tablet.js): the sign-in page lists the
// people who sign in with a PIN, those who work where the tablet stands first. A person
// taps their name and types only their PIN; the sign-in itself is the usual one.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../utils/apiClient';
import { tabletToken } from '../../utils/tablet';

// 7. Common components
import { Button, HelperText, SecondaryText } from './common';

const Names = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
  gap: ${({ theme }) => theme.spacing[2]};
  margin: ${({ theme }) => `${theme.spacing[2]} 0 ${theme.spacing[3]}`};
`;

/**
 * @param {Object} props
 * @param {Function} props.onPick - ({ name, badgeNumber }) => void: the person who tapped their name
 * @param {boolean} [props.disabled]
 */
function TabletNames({ onPick, disabled = false }) {
  const { t } = useTranslation('nav');
  const [state, setState] = useState(null);
  const [picked, setPicked] = useState('');
  const [everyone, setEveryone] = useState(false);
  useEffect(() => {
    let active = true;
    const token = tabletToken();
    if (!token) return undefined;
    // (a tablet whose registration was taken back shows the usual sign-in page)
    api.tablets.people(token).then((res) => { if (active) setState(res?.data || null); }).catch(() => {});
    return () => { active = false; };
  }, []);

  if (!state?.people?.length) return null;
  const here = state.people.filter(person => person.here);
  const shown = here.length && !everyone ? here : state.people;
  const pick = (person) => { setPicked(person.name); onPick(person); };

  return (
    <div data-testid="tablet-names">
      <SecondaryText as="p">{t('tablet.tapYourName', { tablet: state.tablet.name })}</SecondaryText>
      <Names>
        {shown.map(person => (
          <Button key={person.badgeNumber} type="button" $variant={picked === person.name ? 'primary' : 'outline'} disabled={disabled} aria-pressed={picked === person.name} onClick={() => pick(person)}>
            {person.name}
          </Button>
        ))}
      </Names>
      {here.length > 0 && here.length < state.people.length && !everyone && (
        <Button type="button" $variant="ghost" $size="sm" disabled={disabled} onClick={() => setEveryone(true)}>{t('tablet.everyone')}</Button>
      )}
      {picked && <HelperText data-picked>{t('tablet.typeYourPin', { name: picked })}</HelperText>}
    </div>
  );
}

TabletNames.propTypes = {
  onPick: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

export default TabletNames;
