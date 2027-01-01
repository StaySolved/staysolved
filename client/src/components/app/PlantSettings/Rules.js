// client/src/components/app/PlantSettings/Rules.js
// Plant Settings > Rules (the server's services/ruleService.js): the numbers the app
// follows, each starting at the value it always had. A plant changes one within its limits.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';
import { usePlantSettings } from '../../../hooks';

// 7. Common components
import { Button, DashboardSection, SectionTitle, HelperText, FormGroup, InputLabel, Input, Switch, FormActions } from '../common';

const Heading = styled.h3`
  margin: ${({ theme }) => `${theme.spacing[4]} 0 ${theme.spacing[2]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const Short = styled(Input)`
  max-width: 8rem;
`;

function Rules() {
  const { t } = useTranslation('admin');
  const { showNotification } = useNotifications();
  const { refreshPlantSettings } = usePlantSettings();
  const [rules, setRules] = useState([]);
  // What was changed and not saved yet: { [key]: value }
  const [changed, setChanged] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.plantSettings.getRules();
      setRules(res?.data?.rules || []);
    } catch (error) {
      setRules([]);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const valueOf = rule => (rule.key in changed ? changed[rule.key] : rule.value);
  const put = (rule, value) => setChanged(prev => ({ ...prev, [rule.key]: value }));
  // A number box may be empty or out of its limits while it is typed; it is saved once it is right
  const ready = rules.every((rule) => {
    const value = valueOf(rule);
    return rule.type === 'yes_no' || (Number.isInteger(value) && value >= rule.min && value <= rule.max);
  });
  const dirty = rules.some(rule => rule.key in changed && changed[rule.key] !== rule.value);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await api.plantSettings.saveRules(Object.fromEntries(rules.filter(rule => rule.key in changed).map(rule => [rule.key, changed[rule.key]])));
      setRules(res?.data?.rules || []);
      setChanged({});
      // (the idle time-out, for one, is followed by this browser from the plant's settings)
      refreshPlantSettings();
      showNotification({ type: 'success', message: t('rules.saved') });
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'admin:rules.failed') });
    } finally {
      setSaving(false);
    }
  };

  if (!rules.length) return null;

  return (
    <DashboardSection as="form" onSubmit={save} data-testid="rules-setup">
      <SectionTitle>{t('rules.title')}</SectionTitle>
      <HelperText>{t('rules.help')}</HelperText>
      {rules.map((rule, index) => (
        <React.Fragment key={rule.key}>
        {/* A heading where a new group of rules starts */}
        {rule.group && rule.group !== rules[index - 1]?.group && <Heading>{t(`rules.groups.${rule.group}`)}</Heading>}
        <FormGroup data-rule={rule.key}>
          <InputLabel>{t(`rules.items.${rule.key}`, { defaultValue: rule.says })}</InputLabel>
          {rule.type === 'yes_no' ? (
            <Switch checked={valueOf(rule) === true} disabled={saving} label={t(`rules.items.${rule.key}`, { defaultValue: rule.says })} onChange={() => put(rule, !valueOf(rule))} />
          ) : (
            <>
              <Short
                type="number"
                inputMode="numeric"
                min={rule.min}
                max={rule.max}
                step={1}
                value={Number.isNaN(valueOf(rule)) ? '' : valueOf(rule)}
                disabled={saving}
                onChange={event => put(rule, event.target.value === '' ? NaN : Number(event.target.value))}
              />
              <HelperText>{t('rules.limits', { min: rule.min, max: rule.max, usual: rule.default })}</HelperText>
            </>
          )}
        </FormGroup>
        </React.Fragment>
      ))}
      <FormActions>
        <Button type="submit" disabled={saving || !dirty || !ready}>{t('rules.save')}</Button>
      </FormActions>
    </DashboardSection>
  );
}

export default Rules;
