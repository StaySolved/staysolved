// client/src/components/app/common/Language/LanguageOptions.js
// The choices of a language picker: each language in its own name, marked
// "(beta)" until a native speaker has checked it, and optionally "Plant default
// (English)" first, with the value "" (a person who follows the plant's default).

// 1. React and React hooks
import React, { useCallback } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import { useTranslation } from 'react-i18next';

// 6. Custom hooks
import { useLanguage, usePlantSettings } from '../../../../hooks';

/** A language's name as pickers show it, e.g. "Español (beta)" */
export const useLanguageLabel = () => {
  const { t } = useTranslation();
  return useCallback(language => (language.beta ? t('language.beta', { name: language.name }) : language.name), [t]);
};

/**
 * <option>s for a <select>
 * @param {Object} props
 * @param {boolean} [props.withPlantDefault] - start with "Plant default (...)", value ""
 */
function LanguageOptions({ withPlantDefault = false }) {
  const { t } = useTranslation();
  const { languages } = useLanguage();
  const { defaultLanguage } = usePlantSettings();
  const label = useLanguageLabel();
  const plantDefault = languages.find(language => language.code === defaultLanguage) || languages[0];

  return (
    <>
      {withPlantDefault && <option value="">{t('language.plantDefault', { name: plantDefault.name })}</option>}
      {languages.map(language => <option key={language.code} value={language.code}>{label(language)}</option>)}
    </>
  );
}

LanguageOptions.propTypes = {
  withPlantDefault: PropTypes.bool
};

export default LanguageOptions;
