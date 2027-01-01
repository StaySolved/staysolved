// client/src/components/app/SMED/sections/NextRunSection.js
// What the line makes after a changeover to the next run, said when the changeover is
// scheduled: the same fields as starting a run. It starts as the changeover is completed.
// Left empty, nothing starts: a line needs no run.

import React from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import { usePlantTerms } from '../../../../hooks';
import RunFields from '../../Runs/RunFields';
import { HelperText, InputLabel } from '../../common';

export function NextRunSection({ products, next, onChange, disabled }) {
  const { t } = useTranslation('smed');
  const terms = usePlantTerms();

  return (
    <div data-testid="next-run">
      <InputLabel as="h3">{t('nextRun.title', { line: terms.lower.line })}</InputLabel>
      <HelperText>{t('nextRun.help')}</HelperText>
      <RunFields products={products} value={next} onChange={said => onChange('next', said)} disabled={disabled} id="next-run" />
    </div>
  );
}

NextRunSection.propTypes = {
  // The products that run on the line picked: [{ _id, productName, names, beingIntroduced }]
  products: PropTypes.array.isRequired,
  // { productIds, number, trial }
  next: PropTypes.object.isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

export default NextRunSection;
