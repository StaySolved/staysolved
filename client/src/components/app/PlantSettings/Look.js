// client/src/components/app/PlantSettings/Look.js
// Plant Settings > Look (the server's services/lookService.js): the plant's accent colour,
// its default for light or dark, and its logo. The colour is the one for buttons and
// links to press; on the board colour keeps meaning state. A colour that could not be
// read on a light or a dark screen is refused, and the page says so.

// 1. React and React hooks
import React, { useState } from 'react';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';
import { accentShades } from '../../../utils/accent';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';
import { usePlantSettings } from '../../../hooks';

// 7. Common components
import { Button, ButtonGroup, DashboardSection, FormGroup, HelperText, Input, InputLabel, SectionTitle, Select } from '../common';

const Swatch = styled.span`
  display: inline-block;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[4]}`};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ $shades }) => $shades.main};
  color: ${({ $shades }) => $shades.contrast};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
`;

const Logo = styled.img`
  display: block;
  max-height: 3rem;
  max-width: 12rem;
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const Narrow = styled(Input)`
  max-width: 10rem;
`;

const MODES = ['system', 'light', 'dark'];
const isColour = value => /^#[0-9a-f]{6}$/i.test(value);

function Look() {
  const { t } = useTranslation('admin');
  const { showNotification } = useNotifications();
  const { look, refreshPlantSettings } = usePlantSettings();
  const [accent, setAccent] = useState(look.accent || '');
  const [busy, setBusy] = useState(false);

  const run = async (work) => {
    setBusy(true);
    try {
      await work();
      await refreshPlantSettings();
      showNotification({ type: 'success', message: t('look.saved') });
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'admin:look.failed') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <DashboardSection data-testid="look">
      <SectionTitle>{t('look.title')}</SectionTitle>
      <HelperText>{t('look.help')}</HelperText>

      <FormGroup>
        <InputLabel htmlFor="look-accent">{t('look.accent')}</InputLabel>
        <Narrow id="look-accent" value={accent} placeholder="#0a7d4f" maxLength={7} disabled={busy} onChange={event => setAccent(event.target.value.trim())} />
        <HelperText>{t('look.accentHelp')}</HelperText>
        {isColour(accent) && <Swatch $shades={accentShades(accent.toLowerCase())} data-testid="look-swatch">{t('look.sample')}</Swatch>}
        <ButtonGroup>
          <Button type="button" disabled={busy || !isColour(accent) || accent.toLowerCase() === look.accent} onClick={() => run(() => api.look.save({ accent }))}>{t('look.saveAccent')}</Button>
          {look.accent && <Button type="button" $variant="ghost" disabled={busy} onClick={() => run(async () => { await api.look.save({ accent: '' }); setAccent(''); })}>{t('look.ownColour')}</Button>}
        </ButtonGroup>
      </FormGroup>

      <FormGroup>
        <InputLabel htmlFor="look-mode">{t('look.mode')}</InputLabel>
        <Select id="look-mode" value={look.mode || 'system'} disabled={busy} onChange={event => run(() => api.look.save({ mode: event.target.value }))}>
          {MODES.map(mode => <option key={mode} value={mode}>{t(`look.modes.${mode}`)}</option>)}
        </Select>
        <HelperText>{t('look.modeHelp')}</HelperText>
      </FormGroup>

      <FormGroup>
        <InputLabel htmlFor="look-logo">{t('look.logo')}</InputLabel>
        {look.logo && <Logo src={look.logo} alt={t('look.logoAlt')} />}
        <Input id="look-logo" type="file" accept="image/*" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) run(() => api.look.saveLogo(file)); }} />
        {look.logo && <Button type="button" $variant="ghost" $size="sm" disabled={busy} onClick={() => run(() => api.look.removeLogo())}>{t('look.removeLogo')}</Button>}
      </FormGroup>
    </DashboardSection>
  );
}

export default Look;
