// client/src/components/app/Runs/RunFields.js
// What a run makes, as fields: tick the products (one, several or none), type a number (a
// job, a batch, a work order), and say whether it is a trial run. Used wherever a run is
// said: the window that starts or corrects one, and the changeover form's "what it makes
// next". A product that is still being introduced runs only as a trial run, and so does
// anything run with a tooling that is still being introduced: the box is then ticked and
// stays ticked, with the reason.

import React from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import { usePlantTerms, useLocalName } from '../../../hooks';
import {
  CheckboxLabel,
  CheckboxListContainer,
  CheckboxRow,
  FormGroup,
  HelperText,
  Input,
  InputLabel,
  SecondaryText
} from '../common';

/**
 * Whether what is said has to be a trial run, and whether it is one.
 * @param {object[]} products - the line's products, each with beingIntroduced
 * @param {{ productIds: string[], trial: boolean }} value
 * @param {string|null} [tooling] - the name of a tooling in the line that is still being introduced
 * @returns {{ needsTrial: boolean, isTrial: boolean }}
 */
export const trialOf = (products, value, tooling = null) => {
  const needsTrial = Boolean(tooling) || products.some(product => product.beingIntroduced && value.productIds.includes(product._id));
  return { needsTrial, isTrial: Boolean(value.trial) || needsTrial };
};

function RunFields({ products, value, onChange, disabled = false, asksTrial = true, tooling = null, id = 'run' }) {
  const { t } = useTranslation('issues');
  const terms = usePlantTerms();
  const localName = useLocalName();
  const { needsTrial, isTrial } = trialOf(products, value, tooling);

  const toggle = productId => onChange({
    ...value,
    productIds: value.productIds.includes(productId) ? value.productIds.filter(one => one !== productId) : [...value.productIds, productId]
  });

  return (
    <>
      {products.length > 0 ? (
        <FormGroup>
          <InputLabel as="p">{t('run.products', { products: terms.products })}</InputLabel>
          <CheckboxListContainer>
            <CheckboxRow>
              {products.map(product => (
                <CheckboxLabel key={product._id} $selected={value.productIds.includes(product._id)}>
                  <input type="checkbox" checked={value.productIds.includes(product._id)} onChange={() => toggle(product._id)} disabled={disabled} />
                  {localName(product, 'productName')}
                  {product.beingIntroduced && <SecondaryText as="span"> {t('run.beingIntroduced')}</SecondaryText>}
                </CheckboxLabel>
              ))}
            </CheckboxRow>
          </CheckboxListContainer>
        </FormGroup>
      ) : (
        <HelperText>{t('run.noProducts', { products: terms.lower.products, line: terms.lower.line })}</HelperText>
      )}

      <FormGroup>
        <InputLabel htmlFor={`${id}-number`}>{t('run.number')}</InputLabel>
        <Input id={`${id}-number`} value={value.number} onChange={event => onChange({ ...value, number: event.target.value })} maxLength={50} disabled={disabled} />
        {/* With nothing to tick, the line above says it: give the run a number */}
        {products.length > 0 && <HelperText>{t('run.numberHelp')}</HelperText>}
      </FormGroup>

      {asksTrial && (
        <FormGroup>
          <CheckboxLabel $selected={isTrial}>
            <input
              type="checkbox"
              checked={isTrial}
              onChange={event => onChange({ ...value, trial: event.target.checked })}
              disabled={disabled || needsTrial}
            />
            {t('run.trialTick')}
          </CheckboxLabel>
          <HelperText>
            {tooling && t('run.trialNeededTooling', { tooling, line: terms.lower.line })}
            {!tooling && (needsTrial ? t('run.trialNeeded') : t('run.trialHelp'))}
          </HelperText>
        </FormGroup>
      )}
    </>
  );
}

RunFields.propTypes = {
  // The products that run on the line: [{ _id, productName, names, beingIntroduced }]
  products: PropTypes.array.isRequired,
  // What is said so far
  value: PropTypes.shape({
    productIds: PropTypes.arrayOf(PropTypes.string).isRequired,
    number: PropTypes.string.isRequired,
    trial: PropTypes.bool
  }).isRequired,
  // (value) => void
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
  // Whether it asks if this is a trial run (not when an open run is corrected)
  asksTrial: PropTypes.bool,
  // The name of a tooling in the line that is still being introduced: a run is then a trial run
  tooling: PropTypes.string,
  // The start of the fields' ids, where two sets could share a page
  id: PropTypes.string
};

export default RunFields;
