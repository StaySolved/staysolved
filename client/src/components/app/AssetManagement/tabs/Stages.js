// client/src/components/app/AssetManagement/tabs/Stages.js
// The plant's stages for a product or a tooling: add one, rename it, remove it. Each is of
// one of two kinds the app knows: being introduced, or released. A stage that anything is
// at cannot be removed: move those first.

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { Milestone } from 'lucide-react';
import { api } from '../../../../utils/apiClient';
import { NamedList } from '../shared';

function Stages({ stages, onChanged }) {
  const { t } = useTranslation('assets');
  const words = useMemo(() => ({
    title: t('stages.title'),
    help: t('stages.help'),
    newName: t('stages.newName'),
    kind: t('stages.kind'),
    add: t('productFamilies.add'),
    save: t('productFamilies.save'),
    cancel: t('productFamilies.cancel'),
    remove: t('productFamilies.remove'),
    removeTitle: t('stages.removeTitle'),
    failed: t('productFamilies.failed'),
    count: count => t('stages.inUse', { count }),
    added: name => t('stages.added', { name }),
    renamed: name => t('stages.saved', { name }),
    removed: name => t('stages.removed', { name }),
    renameOne: name => t('stages.change', { name }),
    removeOne: name => t('productFamilies.remove2', { name }),
    removeMessage: () => t('stages.removeMessage')
  }), [t]);
  const kinds = useMemo(() => [
    { value: 'introducing', label: t('stages.kinds.introducing') },
    { value: 'released', label: t('stages.kinds.released') }
  ], [t]);

  return (
    <NamedList
      testId="stages"
      icon={Milestone}
      items={stages.map(stage => ({ ...stage, count: stage.inUse }))}
      words={words}
      kinds={kinds}
      onAdd={(name, kind) => api.products.stages.create({ name, kind })}
      onRename={(stage, name, kind) => api.products.stages.update(stage._id, { name, kind, names: stage.names })}
      onRemove={stage => api.products.stages.delete(stage._id)}
      onChanged={onChanged}
    />
  );
}

Stages.propTypes = {
  stages: PropTypes.arrayOf(PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    kind: PropTypes.oneOf(['introducing', 'released']).isRequired,
    // How many products and toolings are at it
    inUse: PropTypes.number
  })).isRequired,
  onChanged: PropTypes.func.isRequired
};

export default Stages;
