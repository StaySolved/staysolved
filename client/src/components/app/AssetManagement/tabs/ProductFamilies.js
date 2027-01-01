// client/src/components/app/AssetManagement/tabs/ProductFamilies.js
// The plant's families of products: add one, rename it, remove it. A family groups products
// that are run the same way (twelve flavours in one bottle). Removing one takes no product
// with it: its products are left in no family.

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { Layers } from 'lucide-react';
import { api } from '../../../../utils/apiClient';
import { NamedList } from '../shared';

function ProductFamilies({ families, onChanged }) {
  const { t } = useTranslation('assets');
  const words = useMemo(() => ({
    title: t('productFamilies.title'),
    help: t('productFamilies.help'),
    newName: t('productFamilies.newName'),
    add: t('productFamilies.add'),
    save: t('productFamilies.save'),
    cancel: t('productFamilies.cancel'),
    remove: t('productFamilies.remove'),
    removeTitle: t('productFamilies.removeTitle'),
    failed: t('productFamilies.failed'),
    count: count => t('productFamilies.products', { count }),
    added: name => t('productFamilies.added', { name }),
    renamed: name => t('productFamilies.renamed', { name }),
    removed: name => t('productFamilies.removed', { name }),
    renameOne: name => t('productFamilies.rename2', { name }),
    removeOne: name => t('productFamilies.remove2', { name }),
    removeMessage: count => t('productFamilies.removeMessage', { count })
  }), [t]);

  return (
    <NamedList
      testId="product-families"
      icon={Layers}
      items={families.map(family => ({ ...family, count: family.products }))}
      words={words}
      onAdd={name => api.products.families.create({ name })}
      onRename={(family, name) => api.products.families.update(family._id, { name, names: family.names })}
      onRemove={family => api.products.families.delete(family._id)}
      onChanged={onChanged}
    />
  );
}

ProductFamilies.propTypes = {
  families: PropTypes.arrayOf(PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    // How many products sit in it
    products: PropTypes.number
  })).isRequired,
  // After a family was added, renamed or removed
  onChanged: PropTypes.func.isRequired
};

export default ProductFamilies;
