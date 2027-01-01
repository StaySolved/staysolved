// client/src/components/app/AssetManagement/tabs/AwayStatuses.js
// The plant's own words for where a tooling is while it is out of its line: on the rack,
// in repair, at a vendor. Add one, rename it, remove it. Removing one takes nothing with
// it: what was out with it is still out, with no place said.

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { MapPin } from 'lucide-react';
import { api } from '../../../../utils/apiClient';
import { usePlantTerms } from '../../../../hooks';
import { NamedList } from '../shared';

function AwayStatuses({ statuses, onChanged }) {
  const { t } = useTranslation('assets');
  const terms = usePlantTerms();
  const words = useMemo(() => ({
    title: t('awayStatuses.title', { tooling: terms.lower.tooling }),
    help: t('awayStatuses.help', { tooling: terms.lower.tooling, line: terms.lower.line }),
    newName: t('awayStatuses.newName'),
    add: t('productFamilies.add'),
    save: t('productFamilies.save'),
    cancel: t('productFamilies.cancel'),
    remove: t('productFamilies.remove'),
    removeTitle: t('awayStatuses.removeTitle'),
    failed: t('productFamilies.failed'),
    count: count => t('awayStatuses.inUse', { count }),
    added: name => t('awayStatuses.added', { name }),
    renamed: name => t('productFamilies.renamed', { name }),
    removed: name => t('awayStatuses.removed', { name }),
    renameOne: name => t('productFamilies.rename2', { name }),
    removeOne: name => t('productFamilies.remove2', { name }),
    removeMessage: count => t('awayStatuses.removeMessage', { count })
  }), [t, terms]);

  return (
    <NamedList
      testId="away-statuses"
      icon={MapPin}
      items={statuses.map(status => ({ ...status, count: status.inUse }))}
      words={words}
      onAdd={name => api.toolings.awayStatuses.create({ name })}
      onRename={(status, name) => api.toolings.awayStatuses.update(status._id, { name, names: status.names })}
      onRemove={status => api.toolings.awayStatuses.delete(status._id)}
      onChanged={onChanged}
    />
  );
}

AwayStatuses.propTypes = {
  statuses: PropTypes.arrayOf(PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    // How many things are out with it
    inUse: PropTypes.number
  })).isRequired,
  onChanged: PropTypes.func.isRequired
};

export default AwayStatuses;
