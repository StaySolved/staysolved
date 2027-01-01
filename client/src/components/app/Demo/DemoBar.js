// client/src/components/app/Demo/DemoBar.js
// The demo bar: on the demo site, under the menu, who you are and
// one-click switches to the operator, the technician and the shift supervisor (and the
// plant manager when you are someone else), the language (kept in this browser)
// and "Exit demo". A switch keeps you on the same page when the new role can see it.
// Phones get one line and a "Switch" button.

// 1. React and React hooks
import React, { useState } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation, Trans } from 'react-i18next';

// 5. API and utilities
import { endDemoTour } from '../../../utils/demoTour';

// 6. Custom hooks
import { useDemoInfo, useLanguage } from '../../../hooks';
import { usePlantSettings } from '../context/PlantSettingsContext';
import { useDemoSwitch } from './useDemoSwitch';

// 7. Common components
import { LanguageOptions } from '../common';

// 10. Local constants/config
import { plantFor } from '../../landing/plants';

// The roles offered, in this order; the plant manager only when you are someone else
const SWITCH_ROLES = ['operator', 'technician', 'supervisor'];

const Bar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]} 20px;
  min-height: 52px;
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[10]};
  background: ${({ theme }) => theme.colors.site.bar};
  color: ${({ theme }) => theme.colors.neutral.white};
  font-family: ${({ theme }) => theme.typography.fontFamily.siteBody};
  font-size: ${({ theme }) => theme.site.fontSizes.caption};

  @media (max-width: ${({ theme }) => theme.site.phoneMax}) {
    padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[4]};
  }
`;

const Who = styled.p`
  margin: 0;

  strong {
    font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  }
`;

const OnDesktop = styled.span`
  @media (max-width: ${({ theme }) => theme.site.phoneMax}) {
    display: none;
  }
`;

const OnPhone = styled.span`
  display: none;

  @media (max-width: ${({ theme }) => theme.site.phoneMax}) {
    display: inline;
  }
`;

const Choices = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};

  > span {
    color: ${({ theme }) => theme.colors.site.onNavyMuted};
  }

  @media (max-width: ${({ theme }) => theme.site.phoneMax}) {
    display: ${({ $open }) => ($open ? 'flex' : 'none')};
    order: 3;
    width: 100%;
  }
`;

const BarButton = styled.button`
  min-height: 36px;
  padding: 0 ${({ theme }) => theme.spacing[3]};
  border-radius: ${({ theme, $pill }) => ($pill ? theme.site.radius.pill : theme.site.radius.button)};
  border: ${({ theme, $pill }) => ($pill ? `1px solid ${theme.colors.site.onNavyLine}` : '0')};
  background: transparent;
  color: ${({ theme }) => theme.colors.neutral.white};
  font-family: inherit;
  font-size: ${({ theme }) => theme.site.fontSizes.caption};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  text-decoration: ${({ $link }) => ($link ? 'underline' : 'none')};
  text-underline-offset: 3px;
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.neutral.white};
  }

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.secondary.main};
    outline-offset: 2px;
  }

  &:disabled {
    cursor: default;
    color: ${({ theme }) => theme.colors.site.onNavyMuted};
  }
`;

const End = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

// The language, as a small select that matches the pills
const BarSelect = styled.select`
  min-height: 36px;
  padding: 0 ${({ theme }) => theme.spacing[2]};
  border-radius: ${({ theme }) => theme.site.radius.pill};
  border: 1px solid ${({ theme }) => theme.colors.site.onNavyLine};
  background: transparent;
  color: ${({ theme }) => theme.colors.neutral.white};
  font-family: inherit;
  font-size: ${({ theme }) => theme.site.fontSizes.caption};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  cursor: pointer;

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.secondary.main};
    outline-offset: 2px;
  }

  /* The open list is drawn by the browser on white */
  option {
    color: ${({ theme }) => theme.colors.neutral.text.primary};
  }
`;

const PhoneSwitch = styled(BarButton)`
  display: none;

  @media (max-width: ${({ theme }) => theme.site.phoneMax}) {
    display: inline-flex;
    align-items: center;
  }
`;

const firstName = name => (name || '').split(' ')[0];

function DemoBar({ user, onExit }) {
  const { demoMode } = usePlantSettings();
  const demo = useDemoInfo();
  const switchTo = useDemoSwitch();
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const { t } = useTranslation('nav');
  const { language, canChoose, chooseLanguage } = useLanguage();

  if (!demoMode || !demo?.enabled || !user) return null;

  const plant = plantFor(demo.plant.key);
  const loginFor = role => demo.logins.find(l => l.role === role);
  const me = demo.logins.find(l => l.email === user.email);
  const roleName = (role) => {
    const short = plant.roles[role]?.short || role;
    return t(`demo.roles.${short}`, { defaultValue: short }).toLowerCase();
  };
  const label = login => `${firstName(login.name)}, ${roleName(login.role)}`;
  const roles = [...SWITCH_ROLES, ...(me?.role !== 'plant_manager' ? ['plant_manager'] : [])]
    .filter(role => role !== me?.role && loginFor(role));

  const choose = (role) => {
    setSwitching(true);
    switchTo(role, `${pathname}${search}`);
  };

  const exit = () => {
    endDemoTour();
    onExit();
  };

  return (
    <Bar role="region" aria-label={t('demo.region')}>
      <Who>
        <OnDesktop><Trans t={t} i18nKey="demo.youAre" values={{ who: me ? label(me) : user.name }} components={{ strong: <strong /> }} /></OnDesktop>
        <OnPhone>{t('demo.phoneWho', { who: me ? label(me) : user.name })}</OnPhone>
      </Who>
      <Choices $open={open}>
        <span>{t('demo.switchTo')}</span>
        {roles.map(role => (
          <BarButton key={role} type="button" $pill disabled={switching} onClick={() => choose(role)}>
            {label(loginFor(role))}
          </BarButton>
        ))}
      </Choices>
      <End>
        <PhoneSwitch type="button" $pill aria-expanded={open} onClick={() => setOpen(value => !value)}>{t('demo.switch')}</PhoneSwitch>
        {canChoose && (
          <BarSelect aria-label={t('common:language.label')} value={language} onChange={e => chooseLanguage(e.target.value)}>
            <LanguageOptions />
          </BarSelect>
        )}
        {/* The way back to the site without leaving the demo */}
        <BarButton as={Link} to="/install" $link>{t('demo.install')}</BarButton>
        <BarButton type="button" $link onClick={exit}>{t('demo.exit')}</BarButton>
      </End>
    </Bar>
  );
}

DemoBar.propTypes = {
  user: PropTypes.shape({ name: PropTypes.string, email: PropTypes.string }),
  onExit: PropTypes.func.isRequired
};

export default DemoBar;
