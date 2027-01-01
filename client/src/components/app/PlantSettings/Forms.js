// client/src/components/app/PlantSettings/Forms.js
// The plant's set-up of the app's forms: for each form that can be changed, which of its
// own fields are shown and which are needed, and the plant's own fields, asked at the end
// of that form. It also says how many fields the form asks and how long people take to fill it. A form keeps its layout. The forms themselves read this with
// useFormSetup(); the server's config/forms.js says what each form lets a plant change.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { Save } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';

// 6. Custom hooks
import { usePlantTerms } from '../../../hooks';
import { loadForms } from '../../../hooks/useFormSetup';
import { useNotifications } from '../../../hooks/useNotifications';

// 7. Common components
import {
  Button, DashboardSection, SectionTitle, HelperText, FormGroup, InputLabel, Select, FormActions, SimpleCheckbox, FieldsEditor
} from '../common';

const Rows = styled.div`
  display: flex;
  flex-direction: column;
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[4]};
  padding: ${({ theme }) => `${theme.spacing[2]} 0`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const Name = styled.span`
  flex: 1 1 160px;
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const Usage = styled.p`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
  margin: ${({ theme }) => `0 0 ${theme.spacing[3]}`};
  padding: ${({ theme }) => theme.spacing[3]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const Part = styled.h3`
  margin: ${({ theme }) => `${theme.spacing[4]} 0 ${theme.spacing[2]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

function Forms() {
  const { t } = useTranslation('admin');
  const terms = usePlantTerms();
  const { showNotification } = useNotifications();
  const [forms, setForms] = useState([]);
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  // How many fields each form asks and how long people take to fill it: { [form key]: { asks, fills } }
  const [usage, setUsage] = useState({});
  const readUsage = () => api.forms.usage()
    .then(res => setUsage(Object.fromEntries((res.data?.forms || []).map(one => [one.key, one]))))
    .catch(() => setUsage({}));

  useEffect(() => {
    let cancelled = false;
    loadForms(true).then((read) => {
      if (cancelled) return;
      setForms(read);
      setKey(current => current || read[0]?.key || '');
    });
    readUsage();
    return () => { cancelled = true; };
  }, []);

  const form = forms.find(one => one.key === key);
  if (!form) return null;

  // The plant's words where a form or a field is named by one
  const words = { product: terms.product, products: terms.products, tooling: terms.tooling, toolings: terms.toolings, line: terms.line, lines: terms.lines };
  const change = values => setForms(all => all.map(one => (one.key === key ? { ...one, ...values } : one)));
  const setOwn = (name, values) => change({ builtIn: form.builtIn.map(field => (field.key === name ? { ...field, ...values } : field)) });

  // "40 seconds", "about 3 minutes"
  const howLong = seconds => (seconds < 90 ? t('forms.seconds', { count: seconds }) : t('forms.minutes', { count: Math.round(seconds / 60) }));

  const save = async () => {
    setSaving(true);
    try {
      await api.forms.save(key, {
        builtIn: form.builtIn.map(field => ({ key: field.key, hidden: field.hidden, required: field.required })),
        fields: form.fields
      });
      // What the forms read, and what this section shows (new fields have their keys now)
      setForms(await loadForms(true));
      readUsage();
      showNotification({ type: 'success', message: t('forms.saved') });
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'admin:forms.saveFailed') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardSection data-testid="forms-setup">
      <SectionTitle>{t('forms.title')}</SectionTitle>
      <HelperText>{t('forms.intro')}</HelperText>

      {forms.length > 1 && (
        <FormGroup>
          <InputLabel>{t('forms.which')}</InputLabel>
          <Select value={key} onChange={event => setKey(event.target.value)} disabled={saving}>
            {forms.map(one => <option key={one.key} value={one.key}>{t(`forms.names.${one.key}`, words)}</option>)}
          </Select>
        </FormGroup>
      )}

      {usage[form.key] && (
        <Usage data-testid="form-usage">
          <span>{t('forms.asks', usage[form.key].asks)}</span>
          <span>
            {usage[form.key].fills.count
              ? t('forms.filled', { count: usage[form.key].fills.count, days: usage[form.key].fills.days, time: howLong(usage[form.key].fills.seconds) })
              : t('forms.filledNone', { days: usage[form.key].fills.days })}
          </span>
        </Usage>
      )}

      <Part>{t('forms.ownFields', { form: t(`forms.names.${form.key}`, words) })}</Part>
      <Rows>
        {form.builtIn.map(field => (
          <Row key={field.key} data-own-field={field.key}>
            <Name>{t(`forms.fields.${form.key}.${field.key}`, words)}</Name>
            <SimpleCheckbox>
              <input
                type="checkbox"
                checked={!field.hidden}
                disabled={saving || !field.canHide}
                onChange={event => setOwn(field.key, { hidden: !event.target.checked, ...(event.target.checked ? {} : { required: false }) })}
              />
              {t('forms.shown')}
            </SimpleCheckbox>
            <SimpleCheckbox>
              <input
                type="checkbox"
                checked={field.required}
                disabled={saving || !field.canRequire || field.hidden}
                onChange={event => setOwn(field.key, { required: event.target.checked })}
              />
              {t('forms.needed')}
            </SimpleCheckbox>
          </Row>
        ))}
      </Rows>

      <Part>{t('forms.yourFields')}</Part>
      <HelperText>{t('forms.yourFieldsHelp')}</HelperText>
      <FieldsEditor fields={form.fields} onChange={fields => change({ fields })} disabled={saving} />

      <FormActions align="flex-end">
        <Button $variant="primary" onClick={save} disabled={saving}>
          <Save size={16} aria-hidden="true" /> {saving ? t('forms.saving') : t('forms.save')}
        </Button>
      </FormActions>
    </DashboardSection>
  );
}

export default Forms;
