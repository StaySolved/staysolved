// client/src/components/app/AssetManagement/shared/ProductLimits.js
// A product's own limits (a weight, a length), stored on the product once (the server's
// services/limitService.js). An inspection check's reading that follows one takes it from
// the product that is running, so the same check serves every product.

// 1. React and React hooks
import React, { useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';

// 6. Custom hooks
import { useNotifications } from '../../../../hooks/useNotifications';

// 7. Common components
import { Button, HelperText, IconActionButton, Input, SectionTitle } from '../../common';

const Row = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(6rem, 1fr));
  gap: ${({ theme }) => theme.spacing[2]};
  align-items: center;
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const NUMBERS = ['min', 'max', 'warnMin', 'warnMax'];
const BLANK = { name: '', unit: '', min: '', max: '', warnMin: '', warnMax: '' };

function ProductLimits({ product, onSaved }) {
  const { t } = useTranslation('assets');
  const { showNotification } = useNotifications();
  const [limits, setLimits] = useState(() => (product.limits || []).map(limit => ({ ...BLANK, ...limit })));
  const [saving, setSaving] = useState(false);
  const change = (index, values) => setLimits(prev => prev.map((one, at) => (at === index ? { ...one, ...values } : one)));

  const save = async () => {
    setSaving(true);
    try {
      await api.products.saveLimits(product._id, limits.filter(limit => limit.name.trim()));
      showNotification({ type: 'success', message: t('productLimits.saved') });
      if (onSaved) onSaved();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'assets:productLimits.failed') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-testid="product-limits">
      <SectionTitle as="h3">{t('productLimits.title')}</SectionTitle>
      <HelperText>{t('productLimits.help')}</HelperText>
      {limits.map((limit, index) => (
        <Row key={limit.key || `new-${index}`} data-limit={limit.key || index}>
          <Input aria-label={t('productLimits.name')} placeholder={t('productLimits.name')} value={limit.name} maxLength={80} disabled={saving || Boolean(limit.key)} onChange={event => change(index, { name: event.target.value })} />
          <Input aria-label={t('productLimits.unit')} placeholder={t('productLimits.unit')} value={limit.unit || ''} maxLength={20} disabled={saving} onChange={event => change(index, { unit: event.target.value })} />
          {NUMBERS.map(one => (
            <Input key={one} type="number" step="any" aria-label={t(`productLimits.${one}`)} placeholder={t(`productLimits.${one}`)} value={limit[one] ?? ''} disabled={saving} onChange={event => change(index, { [one]: event.target.value })} />
          ))}
          <IconActionButton type="button" disabled={saving} onClick={() => setLimits(prev => prev.filter((one, at) => at !== index))} aria-label={t('productLimits.remove', { name: limit.name })}>
            <X size={16} aria-hidden="true" />
          </IconActionButton>
        </Row>
      ))}
      <Button type="button" $variant="outline" $size="sm" disabled={saving} onClick={() => setLimits(prev => [...prev, { ...BLANK }])}>{t('productLimits.add')}</Button>{' '}
      <Button type="button" $size="sm" disabled={saving} onClick={save}>{t('productLimits.save')}</Button>
    </div>
  );
}

ProductLimits.propTypes = {
  product: PropTypes.object.isRequired,
  onSaved: PropTypes.func
};

export default ProductLimits;
