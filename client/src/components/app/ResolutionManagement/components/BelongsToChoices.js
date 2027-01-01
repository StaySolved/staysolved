// client/src/components/app/ResolutionManagement/components/BelongsToChoices.js
// What a problem can belong to that is not a thing in the plant: the material, the weather,
// a supplier. The plant names its own. (A station, a tooling, a product or anything else in
// the plant's tree is offered from what the plant has.) An issue keeps the name of what it
// belongs to, so a choice can be renamed or removed whatever used it.

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Tag } from 'lucide-react';

import { api } from '../../../../utils/apiClient';
import { usePlantTerms } from '../../../../hooks';
import { NamedList } from '../../AssetManagement/shared';

function BelongsToChoices() {
  const { t } = useTranslation('issues');
  const terms = usePlantTerms();
  const [choices, setChoices] = useState([]);

  const load = useCallback(() => {
    api.belongsTo.choices.getAll().then(res => setChoices(res.data?.choices || [])).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  const words = useMemo(() => ({
    title: t('belongsToChoices.title'),
    help: t('belongsToChoices.help', { line: terms.lower.line }),
    newName: t('belongsToChoices.newName'),
    add: t('belongsToChoices.add'),
    save: t('belongsToChoices.save'),
    cancel: t('belongsToChoices.cancel'),
    remove: t('belongsToChoices.remove'),
    removeTitle: t('belongsToChoices.removeTitle'),
    failed: t('belongsToChoices.failed'),
    count: count => t('belongsToChoices.used', { count }),
    added: name => t('belongsToChoices.added', { name }),
    renamed: name => t('belongsToChoices.saved', { name }),
    removed: name => t('belongsToChoices.removed', { name }),
    renameOne: name => t('belongsToChoices.change', { name }),
    removeOne: name => t('belongsToChoices.removeOne', { name }),
    removeMessage: () => t('belongsToChoices.removeMessage')
  }), [t, terms]);

  return (
    <NamedList
      testId="belongs-to-choices"
      icon={Tag}
      items={choices.map(choice => ({ ...choice, count: choice.issues }))}
      words={words}
      onAdd={name => api.belongsTo.choices.create({ name })}
      onRename={(choice, name) => api.belongsTo.choices.update(choice._id, { name, names: choice.names })}
      onRemove={choice => api.belongsTo.choices.delete(choice._id)}
      onChanged={load}
    />
  );
}

export default BelongsToChoices;
