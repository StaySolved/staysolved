// client/src/components/app/SetupSheets/SettingsSetup.js
// The set-up page for settings: each kind of line has its own list of settings (fields, as
// everywhere the plant writes its own questions) and says what a setup sheet is kept for:
// each line alone, or each tooling in it, each product it makes, or both. The values
// themselves are on the sheets, opened from a line's card on the board.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import { useTranslation } from 'react-i18next';

// 4. Icons
import { Save } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';

// 6. Custom hooks
import { usePlantTerms } from '../../../hooks';
import { useNotifications } from '../../../hooks/useNotifications';

// 7. Common components
import {
  Button, Content, DashboardSection, EmptyState, FieldsEditor, FormActions, FormGroup, HelperText, InputLabel, LoadingSpinner,
  PageContainer, PageTitle, SectionTitle, Select, SimpleCheckbox
} from '../common';

function SettingsSetup() {
  const { t } = useTranslation('setup');
  const terms = usePlantTerms();
  const { showNotification } = useNotifications();
  const [kinds, setKinds] = useState(null);
  const [types, setTypes] = useState([]);
  const [id, setId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.setupSheets.kinds()
      .then((res) => {
        if (cancelled) return;
        setKinds(res.data?.kinds || []);
        setTypes(res.data?.types || []);
        setId(current => current || res.data?.kinds?.[0]?._id || '');
      })
      .catch(() => { if (!cancelled) setKinds([]); });
    return () => { cancelled = true; };
  }, []);

  const kind = (kinds || []).find(one => one._id === id);
  const change = values => setKinds(all => all.map(one => (one._id === id ? { ...one, ...values } : one)));

  const save = async () => {
    setSaving(true);
    try {
      const saved = (await api.setupSheets.saveKind(id, { settings: kind.settings, sheetBy: kind.sheetBy })).data.kind;
      setKinds(all => all.map(one => (one._id === id ? saved : one)));
      showNotification({ type: 'success', message: t('settings.saved') });
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'setup:settings.failed') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('settings.setupTitle')}</PageTitle>
        {!kinds && <LoadingSpinner />}
        {kinds && !kind && <EmptyState titleAs="h2" title={t('settings.noKinds', { line: terms.lower.line })} />}
        {kind && (
          <DashboardSection data-testid="settings-setup">
            <HelperText>{t('settings.setupIntro', { line: terms.lower.line })}</HelperText>

            {kinds.length > 1 && (
              <FormGroup>
                <InputLabel>{t('settings.kind', { line: terms.lower.line })}</InputLabel>
                <Select value={id} disabled={saving} onChange={event => setId(event.target.value)}>
                  {kinds.map(one => <option key={one._id} value={one._id}>{t('settings.kindOption', { name: one.name, count: one.lines })}</option>)}
                </Select>
              </FormGroup>
            )}

            <SectionTitle as="h2">{t('settings.sheetBy')}</SectionTitle>
            <SimpleCheckbox>
              <input type="checkbox" checked disabled readOnly />
              {t('settings.byLine', { line: terms.lower.line })}
            </SimpleCheckbox>
            <SimpleCheckbox>
              <input type="checkbox" checked={kind.sheetBy.tooling} disabled={saving} onChange={event => change({ sheetBy: { ...kind.sheetBy, tooling: event.target.checked } })} />
              {t('settings.byTooling', { tooling: terms.lower.tooling })}
            </SimpleCheckbox>
            <SimpleCheckbox>
              <input type="checkbox" checked={kind.sheetBy.product} disabled={saving} onChange={event => change({ sheetBy: { ...kind.sheetBy, product: event.target.checked } })} />
              {t('settings.byProduct', { product: terms.lower.product })}
            </SimpleCheckbox>
            <HelperText>{t('settings.sheetByHelp', { line: terms.lower.line })}</HelperText>

            <SectionTitle as="h2">{t('settings.list')}</SectionTitle>
            <FieldsEditor fields={kind.settings} onChange={settings => change({ settings })} types={types} disabled={saving} withHeadings askNeeded={false} />

            <FormActions align="flex-end">
              <Button $variant="primary" onClick={save} disabled={saving}>
                <Save size={16} aria-hidden="true" /> {saving ? t('settings.saving') : t('settings.saveSettings')}
              </Button>
            </FormActions>
          </DashboardSection>
        )}
      </Content>
    </PageContainer>
  );
}

export default SettingsSetup;
