// client/src/components/app/SMED/ChangeoverKinds.js
// The plant's kinds of changeover: add one, rename it, remove it. Each is one of two things
// the app knows (to the next run, or inside a run) and can carry a target time. A
// changeover keeps its kind's name as it was, so a kind can be removed whatever used it.

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { Shuffle } from 'lucide-react';

import { api } from '../../../utils/apiClient';
import { NamedList } from '../AssetManagement/shared';

function ChangeoverKinds({ kinds, onChanged }) {
  const { t } = useTranslation('smed');

  const words = useMemo(() => ({
    title: t('kinds.title'),
    help: t('kinds.help'),
    newName: t('kinds.newName'),
    kind: t('kinds.meaning'),
    number: t('kinds.target'),
    add: t('kinds.add'),
    save: t('kinds.save'),
    cancel: t('kinds.cancel'),
    remove: t('kinds.remove'),
    removeTitle: t('kinds.removeTitle'),
    failed: t('kinds.failed'),
    count: count => t('kinds.used', { count }),
    added: name => t('kinds.added', { name }),
    renamed: name => t('kinds.saved', { name }),
    removed: name => t('kinds.removed', { name }),
    renameOne: name => t('kinds.change', { name }),
    removeOne: name => t('kinds.removeOne', { name }),
    removeMessage: () => t('kinds.removeMessage')
  }), [t]);
  const meanings = useMemo(() => [
    { value: 'between', label: t('kinds.between') },
    { value: 'inside', label: t('kinds.inside') }
  ], [t]);
  const target = useMemo(() => ({ key: 'targetMinutes', min: 1, max: 1440, show: minutes => t('kinds.targetIs', { minutes }) }), [t]);

  return (
    <NamedList
      testId="changeover-kinds"
      icon={Shuffle}
      items={kinds.map(kind => ({ ...kind, count: kind.changeovers }))}
      words={words}
      kinds={meanings}
      number={target}
      onAdd={(name, kind, targetMinutes) => api.changeovers.kinds.create({ name, kind, targetMinutes })}
      onRename={(item, name, kind, targetMinutes) => api.changeovers.kinds.update(item._id, { name, kind, targetMinutes, names: item.names })}
      onRemove={item => api.changeovers.kinds.delete(item._id)}
      onChanged={onChanged}
    />
  );
}

ChangeoverKinds.propTypes = {
  kinds: PropTypes.arrayOf(PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    kind: PropTypes.oneOf(['between', 'inside']).isRequired,
    targetMinutes: PropTypes.number,
    // How many changeovers were of it
    changeovers: PropTypes.number
  })).isRequired,
  onChanged: PropTypes.func.isRequired
};

export default ChangeoverKinds;
