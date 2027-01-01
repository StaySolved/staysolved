// client/src/components/app/Safety/NearMiss.js
// A near miss in two taps (the server's POST /api/safety/near-miss): what could have
// happened, and where, from the plant's areas and lines. It is reported now, by the person,
// as the plant's kind that counts as a near miss, and is looked at like any incident.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';
import { useLocalName } from '../../../hooks/useLocalNames';

// 7. Common components
import { Button, ButtonGroup, DashboardSection, FormGroup, InputLabel, Select, TextArea } from '../common';

// The kinds of place a near miss is said to be at
const PLACES = ['area', 'line'];

function NearMiss({ onReported = () => {} }) {
  const { t } = useTranslation('safety');
  const localName = useLocalName();
  const { showNotification } = useNotifications();
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState('');
  const [area, setArea] = useState('');
  const [places, setPlaces] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    api.forms.things().then(res => setPlaces((res?.data?.things || []).filter(thing => PLACES.includes(thing.role)))).catch(() => setPlaces([]));
  }, [open]);

  const send = async () => {
    setBusy(true);
    try {
      await api.safety.nearMiss({ words: words.trim(), ...(area && { area }) });
      showNotification({ type: 'success', message: t('nearMiss.thanks') });
      setWords('');
      setArea('');
      setOpen(false);
      onReported();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'safety:nearMiss.failed') });
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <Button type="button" $variant="outline" onClick={() => setOpen(true)} data-testid="near-miss-open">
        <AlertTriangle size={16} aria-hidden="true" /> {t('nearMiss.open')}
      </Button>
    );
  }
  return (
    <DashboardSection data-testid="near-miss">
      <FormGroup>
        <InputLabel htmlFor="near-miss-words">{t('nearMiss.words')}</InputLabel>
        <TextArea id="near-miss-words" rows={3} maxLength={2000} value={words} disabled={busy} onChange={e => setWords(e.target.value)} />
      </FormGroup>
      {places.length > 0 && (
        <FormGroup>
          <InputLabel htmlFor="near-miss-where">{t('nearMiss.where')}</InputLabel>
          <Select id="near-miss-where" value={area} disabled={busy} onChange={e => setArea(e.target.value)}>
            <option value="">{t('nearMiss.notSaid')}</option>
            {places.map(place => <option key={place._id} value={place._id}>{localName(place, 'name')}</option>)}
          </Select>
        </FormGroup>
      )}
      <ButtonGroup>
        <Button type="button" disabled={busy || words.trim().length < 10} onClick={send}>{t('nearMiss.send')}</Button>
        <Button type="button" $variant="ghost" disabled={busy} onClick={() => setOpen(false)}>{t('nearMiss.cancel')}</Button>
      </ButtonGroup>
    </DashboardSection>
  );
}

NearMiss.propTypes = {
  // Told once a near miss was reported, to read the page again
  onReported: PropTypes.func
};

export default NearMiss;
