// client/src/components/app/ComplianceReporting/hooks/useClassification.js
// The Classification tab: how many records sit at each level, and the list of one kind
// of record where they are classified one at a time or many at once.

import { useState, useEffect, useCallback } from 'react';

import { api } from '../../../../utils/apiClient';
import i18n from '../../../../i18n';
import { errorMessage } from '../../../../i18n/errors';

import { useNotifications } from '../../../../hooks/useNotifications';

/**
 * @param {Object} options
 * @param {boolean} options.active - the tab is open (it loads when opened)
 * @param {Function} options.setLoading - the page's loading flag
 * @param {Function} options.setError - the page's error line
 */
export function useClassification({ active, setLoading, setError }) {
  const { showNotification } = useNotifications();

  const [classificationData, setClassificationData] = useState({});
  const [classificationDrilldown, setClassificationDrilldown] = useState(null); // { entityType, items, pagination }
  const [classificationDrilldownFilter, setClassificationDrilldownFilter] = useState('');
  const [classificationSearchTerm, setClassificationSearchTerm] = useState('');
  const [bulkSelectedEntities, setBulkSelectedEntities] = useState([]);
  const [bulkClassificationLevel, setBulkClassificationLevel] = useState('');

  const fetchClassificationData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.dataClassification.summary();
      const data = response.data?.data || response.data;
      setClassificationData(data);
    } catch (err) {
      setError(errorMessage(err, 'compliance:errors.loadLabels'));
    } finally {
      setLoading(false);
    }
  }, [setLoading, setError]);

  useEffect(() => {
    if (active) fetchClassificationData();
  }, [active, fetchClassificationData]);

  // Classification drill-down
  const fetchClassificationEntities = useCallback(async (entityType, page = 1, classFilter = '', search = '') => {
    setLoading(true);
    try {
      const params = { page, limit: 25 };
      if (classFilter) params.classification = classFilter;
      if (search) params.search = search;
      const response = await api.dataClassification.list(entityType, params);
      const data = response.data?.data || response.data;
      setClassificationDrilldown({ entityType, items: data.items || [], pagination: data.pagination || { page: 1, pages: 1, total: 0 } });
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'compliance:labels.loadFailed') });
    } finally {
      setLoading(false);
    }
  }, [showNotification, setLoading]);

  const handleClassifyEntity = async (entityType, entityId, classification) => {
    try {
      await api.dataClassification.set(entityType, entityId, { classification });
      showNotification({ type: 'success', message: i18n.t('compliance:labels.changed', { label: i18n.t(`compliance:labels.levels.${classification}`) }) });
      fetchClassificationEntities(entityType, classificationDrilldown?.pagination?.page || 1, classificationDrilldownFilter, classificationSearchTerm);
      fetchClassificationData();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'compliance:labels.changeFailed') });
    }
  };

  const handleBulkClassify = async () => {
    if (!bulkClassificationLevel || bulkSelectedEntities.length === 0) {
      showNotification({ type: 'warning', message: i18n.t('compliance:labels.pickFirst') });
      return;
    }
    try {
      const entities = bulkSelectedEntities.map(id => ({ entityType: classificationDrilldown.entityType, entityId: id }));
      await api.dataClassification.bulkSet({ classification: bulkClassificationLevel, entities });
      showNotification({ type: 'success', message: `${entities.length} entities classified as ${bulkClassificationLevel.replace(/_/g, ' ')}` });
      setBulkSelectedEntities([]);
      setBulkClassificationLevel('');
      fetchClassificationEntities(classificationDrilldown.entityType, classificationDrilldown?.pagination?.page || 1, classificationDrilldownFilter, classificationSearchTerm);
      fetchClassificationData();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'compliance:labels.bulkFailed') });
    }
  };

  const handleCloseDrilldown = () => {
    setClassificationDrilldown(null);
    setClassificationDrilldownFilter('');
    setClassificationSearchTerm('');
    setBulkSelectedEntities([]);
    setBulkClassificationLevel('');
  };

  return {
    classificationData,

    // One kind of record, opened from the summary
    classificationDrilldown,
    classificationDrilldownFilter,
    setClassificationDrilldownFilter,
    classificationSearchTerm,
    setClassificationSearchTerm,
    fetchClassificationEntities,
    handleClassifyEntity,
    handleCloseDrilldown,

    // Classifying many at once
    bulkSelectedEntities,
    setBulkSelectedEntities,
    bulkClassificationLevel,
    setBulkClassificationLevel,
    handleBulkClassify
  };
}

export default useClassification;
