// common/ClassificationBadge.js
// The label that says how sensitive a record is (security and records). A label marks a
// record; it blocks nothing. Labels show only while security and records is switched on:
// useLabelsShown() says so for a column or a field of its own.

import React from 'react';
import PropTypes from 'prop-types';
import { Shield } from 'lucide-react';
import { Badge } from './DashboardLayout/DashboardLayout';
import i18n from '../../../i18n';
import { usePlantSettings } from '../context/PlantSettingsContext';

/** Whether the plant uses labels: security and records is on */
export const useLabelsShown = () => usePlantSettings().isModuleOn('compliance');

const CLASSIFICATION_CONFIG = {
  public:                { variant: 'success', get label() { return i18n.t('common:classificationBadge.public'); } },
  internal:              { variant: 'info',    get label() { return i18n.t('common:classificationBadge.internal'); } },
  confidential:          { variant: 'warning', get label() { return i18n.t('common:classificationBadge.confidential'); } },
  strictly_confidential: { variant: 'error',   get label() { return i18n.t('common:classificationBadge.strictlyConfidential'); } },
};

const ClassificationBadge = ({ classification, showIcon = true }) => {
  const shown = useLabelsShown();
  if (!classification || !shown) return null;
  const cfg = CLASSIFICATION_CONFIG[classification];
  if (!cfg) return null;

  return (
    <Badge $variant={cfg.variant}>
      {showIcon && <Shield size={10} />}
      {cfg.label}
    </Badge>
  );
};

ClassificationBadge.propTypes = {
  classification: PropTypes.string,
  showIcon: PropTypes.bool
};

export default ClassificationBadge;
