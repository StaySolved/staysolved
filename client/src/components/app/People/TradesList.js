// client/src/components/app/People/TradesList.js
// The plant's trades, kept on the page that adds people: electrician, mechanic, die setter.
// A trade says what a person can be asked for on the floor; it is not a permission.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { Wrench } from 'lucide-react';

import { api } from '../../../utils/apiClient';
import { NamedList } from '../AssetManagement/shared';

function TradesList({ onChanged }) {
  const { t } = useTranslation('admin');
  const [trades, setTrades] = useState([]);
  const load = useCallback(async () => {
    try {
      const res = await api.trades.getAll();
      setTrades(res.data?.trades || []);
    } catch {
      setTrades([]);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  const words = useMemo(() => ({
    title: t('trades.title'),
    help: t('trades.help'),
    newName: t('trades.newName'),
    add: t('trades.add'),
    save: t('trades.save'),
    cancel: t('trades.cancel'),
    remove: t('trades.remove'),
    removeTitle: t('trades.removeTitle'),
    failed: t('trades.failed'),
    count: count => t('trades.people', { count }),
    added: name => t('trades.added', { name }),
    renamed: name => t('trades.saved', { name }),
    removed: name => t('trades.removed', { name }),
    renameOne: name => t('trades.change', { name }),
    removeOne: name => t('trades.removeOne', { name }),
    removeMessage: count => t('trades.removeMessage', { count })
  }), [t]);
  return (
    <NamedList
      testId="trades"
      icon={Wrench}
      items={trades.map(trade => ({ ...trade, count: trade.people }))}
      words={words}
      onAdd={name => api.trades.create({ name })}
      onRename={(item, name) => api.trades.update(item._id, { name, names: item.names })}
      onRemove={item => api.trades.delete(item._id)}
      // The list again, and the page's forms offer what the list now holds
      onChanged={() => { load(); onChanged(); }}
    />
  );
}

TradesList.propTypes = {
  // Called after a trade is added, renamed or removed
  onChanged: PropTypes.func.isRequired
};

export default TradesList;
