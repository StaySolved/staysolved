// client/src/components/app/PlantSettings/WordingSettings.js
// Plant Settings > Wording: the plant's own words for lines, tooling, products
// and setup sheets. Every screen reads them through usePlantTerms().
// Also step 2 of the setup wizard (onSaved moves the wizard on).

// 1. React and React hooks
import React, { useState, useEffect, useCallback, useMemo } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons (lucide-react ONLY)
import { Save, RotateCcw } from 'lucide-react';

// 5. API and utilities
import { api, ApiError } from '../../../utils/apiClient';

// 6. Custom hooks
import { usePlantSettings, useLanguage } from '../../../hooks';

// 7. Common components
import {
  DashboardSection, SectionTitle,
  Button, ErrorMessage, SuccessMessage, InfoBox,
  FormRow, FormGroup, InputLabel, TextInput, HelperText, FormActions,
  useLanguageLabel
} from '../common';

// 10. Local constants/config
import { TERM_KEYS, DEFAULT_TERMINOLOGY, TERM_MAX_LENGTH } from '../../../constants/terminology';
import i18n from '../../../i18n';

// The improvement methods a plant may have its own name for (each a module's key)
const METHODS = ['sixs', 'kaizen'];

const WORD_FORMS = ['singular', 'plural'];

// What each word stands for, shown under its inputs
const TERM_HELP = {
  get line() { return i18n.t('admin:wordingSettings.whatGetsTrackedOnThe'); },
  get tooling() { return i18n.t('admin:wordingSettings.whatGetsSwappedOnA'); },
  get product() { return i18n.t('admin:wordingSettings.whatThePlantMakes'); },
  get setupSheet() { return i18n.t('admin:wordingSettings.theSavedSettingsForOne'); }
};

// ==================== STYLED COMPONENTS ====================

const TermBlock = styled.div`
  padding: ${({ theme }) => theme.spacing[3]} 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};

  &:last-of-type {
    border-bottom: none;
  }
`;

const TermName = styled.h4`
  margin: 0 0 ${({ theme }) => theme.spacing[1]} 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const SectionIntro = styled.p`
  margin: 0 0 ${({ theme }) => theme.spacing[3]} 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// ==================== COMPONENT ====================

function WordingSettings({ onSaved, saveLabel }) {
  const { terminology, terminologyNames, defaultLanguage, aiName, names, isModuleOn, refreshPlantSettings } = usePlantSettings();
  const { t } = useTranslation('admin');
  // The words in other languages, once the app offers a second language
  const { languages, canChoose } = useLanguage();
  const languageLabel = useLanguageLabel();
  const otherLanguages = canChoose ? languages.filter(language => language.code !== defaultLanguage) : [];
  const [form, setForm] = useState(terminology);
  const [namesForm, setNamesForm] = useState(terminologyNames || {});
  // What the plant calls the AI assistant
  const [assistant, setAssistant] = useState(aiName);
  useEffect(() => { setAssistant(aiName); }, [aiName]);
  // Its own names for 6S and Kaizen, while those modules are on
  const [methods, setMethods] = useState({ sixs: names.sixs, kaizen: names.kaizen });
  useEffect(() => { setMethods({ sixs: names.sixs, kaizen: names.kaizen }); }, [names.sixs, names.kaizen]);
  const [status, setStatus] = useState({ saving: false, error: '', success: '' });

  // Follow saves from this page and from other admins
  useEffect(() => { setForm(terminology); }, [terminology]);
  useEffect(() => { setNamesForm(terminologyNames || {}); }, [terminologyNames]);

  const handleNameChange = useCallback((code, key, field, value) => {
    setNamesForm(prev => ({
      ...prev,
      [code]: { ...prev[code], [key]: { singular: '', plural: '', ...prev[code]?.[key], [field]: value } }
    }));
    setStatus(prev => ({ ...prev, success: '', error: '' }));
  }, []);

  const hasChanges = useMemo(
    () => TERM_KEYS.some(key => WORD_FORMS.some(f => form[key][f] !== terminology[key][f]))
      || JSON.stringify(namesForm) !== JSON.stringify(terminologyNames || {})
      || assistant.trim() !== aiName
      || METHODS.some(key => (methods[key] || '').trim() !== names[key]),
    [form, terminology, namesForm, terminologyNames, assistant, aiName, methods, names]
  );

  const isUsingDefaults = useMemo(
    () => TERM_KEYS.every(key => WORD_FORMS.every(f => form[key][f] === DEFAULT_TERMINOLOGY[key][f])),
    [form]
  );

  const handleChange = useCallback((key, field, value) => {
    setForm(prev => ({ ...prev, [key]: { ...prev[key], [field]: value } }));
    setStatus(prev => ({ ...prev, success: '', error: '' }));
  }, []);

  const handleResetDefaults = useCallback(() => {
    setForm(DEFAULT_TERMINOLOGY);
    setStatus(prev => ({ ...prev, success: '', error: '' }));
  }, []);

  const handleSave = useCallback(async () => {
    const trimmed = TERM_KEYS.reduce((acc, key) => {
      acc[key] = { singular: form[key].singular.trim(), plural: form[key].plural.trim() };
      return acc;
    }, {});
    const empty = TERM_KEYS.find(key => !trimmed[key].singular || !trimmed[key].plural);
    if (empty) {
      setStatus({ saving: false, success: '', error: t('wordingSettings.fillInBothWordsFor', { singular: t(`common:terms.${empty}.singular`) }) });
      return;
    }

    setStatus({ saving: true, error: '', success: '' });
    try {
      await api.plantSettings.updateTerminology(trimmed, namesForm, assistant.trim() || undefined, Object.fromEntries(METHODS.filter(key => (methods[key] || '').trim()).map(key => [key, methods[key].trim()])));
      await refreshPlantSettings();
      setStatus({ saving: false, error: '', success: t('wordingSettings.wordingSavedEveryScreenNow') });
      if (onSaved) onSaved();
    } catch (err) {
      setStatus({ saving: false, success: '', error: err instanceof ApiError ? err.message : t('wordingSettings.failedToSaveTheWording') });
    }
  }, [form, namesForm, assistant, methods, refreshPlantSettings, onSaved, t]);

  return (
    <DashboardSection>
      <SectionTitle>{t('wordingSettings.wording')}</SectionTitle>
      <SectionIntro>
        {t('wordingSettings.chooseTheWordsYourPlant')}
      </SectionIntro>

      {status.error && <ErrorMessage>{status.error}</ErrorMessage>}
      {status.success && <SuccessMessage>{status.success}</SuccessMessage>}

      {TERM_KEYS.map(key => (
        <TermBlock key={key}>
          <TermName>{t(`common:terms.${key}.singular`)}</TermName>
          <FormRow columns={2}>
            <FormGroup>
              <InputLabel htmlFor={`term-${key}-singular`}>{t('wordingSettings.one')}</InputLabel>
              <TextInput
                id={`term-${key}-singular`}
                value={form[key].singular}
                maxLength={TERM_MAX_LENGTH}
                placeholder={DEFAULT_TERMINOLOGY[key].singular}
                onChange={(e) => handleChange(key, 'singular', e.target.value)}
              />
            </FormGroup>
            <FormGroup>
              <InputLabel htmlFor={`term-${key}-plural`}>{t('wordingSettings.many')}</InputLabel>
              <TextInput
                id={`term-${key}-plural`}
                value={form[key].plural}
                maxLength={TERM_MAX_LENGTH}
                placeholder={DEFAULT_TERMINOLOGY[key].plural}
                onChange={(e) => handleChange(key, 'plural', e.target.value)}
              />
            </FormGroup>
          </FormRow>
          <HelperText>{TERM_HELP[key]}</HelperText>
          {otherLanguages.map(language => (
            <FormRow columns={2} key={language.code}>
              {WORD_FORMS.map(field => (
                <FormGroup key={field}>
                  <InputLabel htmlFor={`term-${key}-${field}-${language.code}`}>
                    {t(field === 'singular' ? 'common:names.wordOne' : 'common:names.wordMany', { language: languageLabel(language) })}
                  </InputLabel>
                  <TextInput
                    id={`term-${key}-${field}-${language.code}`}
                    lang={language.code}
                    value={namesForm[language.code]?.[key]?.[field] || ''}
                    maxLength={TERM_MAX_LENGTH}
                    onChange={(e) => handleNameChange(language.code, key, field, e.target.value)}
                  />
                </FormGroup>
              ))}
            </FormRow>
          ))}
        </TermBlock>
      ))}

      {otherLanguages.length > 0 && <HelperText>{t('common:names.wordsHelp')}</HelperText>}

      <InfoBox $variant="info">
        {t('wordingSettings.onlyTheWordsChangeData')}
      </InfoBox>

      <FormGroup>
        <InputLabel htmlFor="assistant-name">{t('wordingSettings.assistantName')}</InputLabel>
        <TextInput id="assistant-name" value={assistant} maxLength={30} disabled={status.saving} onChange={(event) => { setAssistant(event.target.value); setStatus(prev => ({ ...prev, success: '', error: '' })); }} />
        <HelperText>{t('wordingSettings.assistantNameHelp')}</HelperText>
      </FormGroup>

      {METHODS.filter(key => isModuleOn(key)).map(key => (
        <FormGroup key={key}>
          <InputLabel htmlFor={`method-name-${key}`}>{t(`wordingSettings.methodName.${key}`)}</InputLabel>
          <TextInput id={`method-name-${key}`} value={methods[key] || ''} maxLength={30} disabled={status.saving} onChange={(event) => { setMethods(prev => ({ ...prev, [key]: event.target.value })); setStatus(prev => ({ ...prev, success: '', error: '' })); }} />
        </FormGroup>
      ))}

      <FormActions align="flex-end">
        <Button $variant="outline" onClick={handleResetDefaults} disabled={status.saving || isUsingDefaults}>
          <RotateCcw size={16} /> {t('wordingSettings.useDefaultWords')}
        </Button>
        <Button $variant="primary" onClick={handleSave} disabled={status.saving || (!hasChanges && !onSaved)}>
          <Save size={16} /> {status.saving ? t('wordingSettings.saving') : (saveLabel || t('wordingSettings.saveWording'))}
        </Button>
      </FormActions>
    </DashboardSection>
  );
}

WordingSettings.propTypes = {
  onSaved: PropTypes.func,
  saveLabel: PropTypes.string
};

export default WordingSettings;
