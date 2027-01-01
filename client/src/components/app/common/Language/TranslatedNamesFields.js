// client/src/components/app/common/Language/TranslatedNamesFields.js
// "Names in other languages" for one of the plant's own things: a problem,
// root cause, action, deferral reason, line, station, tooling or product. One box per
// language other than the plant's default; empty boxes mean "use the plant's name".
// Shows only once the app offers more than one language.

// 1. React and React hooks
import React from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import { useTranslation } from 'react-i18next';

// 6. Custom hooks
import { useLanguage, usePlantSettings } from '../../../../hooks';

// 7. Common components
import { InputLabel } from '../Form/FormComponents';
import { FormGroup, TextInput, HelperText } from '../Form/ModalFormComponents';
import { useLanguageLabel } from './LanguageOptions';

const NAME_MAX_LENGTH = 100;

/**
 * @param {Object} props
 * @param {Object} [props.value] - { es: 'Atasco de producto' }
 * @param {Function} props.onChange - called with the whole names object
 * @param {string} props.idPrefix - unique per form, for the boxes' ids
 * @param {boolean} [props.disabled]
 */
function TranslatedNamesFields({ value = {}, onChange, idPrefix, disabled = false }) {
  const { t } = useTranslation();
  const { languages, canChoose } = useLanguage();
  const { defaultLanguage } = usePlantSettings();
  const languageLabel = useLanguageLabel();
  if (!canChoose) return null;

  return (
    <FormGroup>
      <InputLabel as="span">{t('names.title')}</InputLabel>
      {languages.filter(language => language.code !== defaultLanguage).map(language => (
        <TextInput
          key={language.code}
          id={`${idPrefix}-name-${language.code}`}
          lang={language.code}
          aria-label={t('names.inLanguage', { language: languageLabel(language) })}
          placeholder={languageLabel(language)}
          value={value?.[language.code] || ''}
          maxLength={NAME_MAX_LENGTH}
          disabled={disabled}
          onChange={e => onChange({ ...value, [language.code]: e.target.value })}
        />
      ))}
      <HelperText>{t('names.help')}</HelperText>
    </FormGroup>
  );
}

TranslatedNamesFields.propTypes = {
  value: PropTypes.object,
  onChange: PropTypes.func.isRequired,
  idPrefix: PropTypes.string.isRequired,
  disabled: PropTypes.bool
};

export default TranslatedNamesFields;
