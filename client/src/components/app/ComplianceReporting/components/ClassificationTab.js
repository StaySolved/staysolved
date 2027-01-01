// client/src/components/app/ComplianceReporting/components/ClassificationTab.js
// The Classification tab: how many records sit at each level, then one kind of record
// with its filters, where records are classified one at a time or many at once.
// Data and actions in hooks/useClassification.js.

import React from 'react';

import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { useTheme } from 'styled-components';

import { Search, Edit3, ChevronLeft, X } from 'lucide-react';

import { Button, LoadingSpinner, Table, Th, Td, Pagination } from '../../common';
import ClassificationBadge from '../../common/ClassificationBadge';

import {
  FilterRow,
  FilterGroup,
  FilterLabel,
  SmallInput,
  SmallSelect,
  SummaryCards,
  SummaryCard,
  SummaryValue,
  SummaryLabel,
  EmptyRow,
  SectionTitle
} from './complianceStyles';
import { formatDateShort } from '../utils/format';

// The labels, least sensitive first, and the colour each is counted in
const LEVELS = ['public', 'internal', 'confidential', 'strictly_confidential'];
const LEVEL_STATUS = { strictly_confidential: 'error', confidential: 'warning', internal: 'info', public: 'success' };

export function ClassificationTab({ classification, loading, canManageClassifications }) {
  const {
    classificationData,
    classificationDrilldown,
    classificationDrilldownFilter,
    setClassificationDrilldownFilter,
    classificationSearchTerm,
    setClassificationSearchTerm,
    fetchClassificationEntities,
    handleClassifyEntity,
    handleCloseDrilldown,
    bulkSelectedEntities,
    setBulkSelectedEntities,
    bulkClassificationLevel,
    setBulkClassificationLevel,
    handleBulkClassify
  } = classification;
  const { t } = useTranslation('compliance');
  const theme = useTheme();
  const kindName = kind => t(`labels.kinds.${kind}`, { defaultValue: kind });

  return (
    loading && !classificationDrilldown ? <LoadingSpinner /> : (
      <>
        <SummaryCards>
          {LEVELS.map(level => {
            const total = Object.values(classificationData.summary || {}).reduce((sum, entity) => sum + (entity[level] || 0), 0);
            return (
              <SummaryCard key={level}>
                <SummaryValue $color={theme.colors.status[LEVEL_STATUS[level]]}>{total}</SummaryValue>
                <SummaryLabel>{t(`labels.levels.${level}`)}</SummaryLabel>
              </SummaryCard>
            );
          })}
        </SummaryCards>

        {!classificationDrilldown ? (
          <Table>
            <thead>
              <tr>
                <Th>{t('retention.kind')}</Th>
                {LEVELS.map(level => <Th key={level}>{t(`labels.levels.${level}`)}</Th>)}
                <Th>{t('labels.total')}</Th>
                {canManageClassifications && <Th>{t('common.actions')}</Th>}
              </tr>
            </thead>
            <tbody>
              {Object.keys(classificationData.summary || {}).length === 0 ? (
                <tr><EmptyRow colSpan={canManageClassifications ? 7 : 6}>{t('labels.none')}</EmptyRow></tr>
              ) : Object.entries(classificationData.summary || {}).map(([entity, levels]) => (
                <tr key={entity}>
                  <Td style={{ fontWeight: 500 }}>{kindName(entity)}</Td>
                  <Td>{levels.public || 0}</Td>
                  <Td>{levels.internal || 0}</Td>
                  <Td>{levels.confidential || 0}</Td>
                  <Td>{levels.strictly_confidential || 0}</Td>
                  <Td style={{ fontWeight: 500 }}>{levels.total || 0}</Td>
                  {canManageClassifications && (
                    <Td>
                      <Button $size="sm" $variant="outline" onClick={() => fetchClassificationEntities(entity)} title={t('labels.manage')}>
                        <Edit3 size={12} /> {t('labels.manage')}
                      </Button>
                    </Td>
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <Button $size="sm" $variant="outline" onClick={handleCloseDrilldown}>
                <ChevronLeft size={12} /> {t('labels.back')}
              </Button>
              <SectionTitle style={{ margin: 0 }}>
                {kindName(classificationDrilldown.entityType)} ({classificationDrilldown.pagination?.total || 0})
              </SectionTitle>
            </div>

            <FilterRow>
              <FilterGroup>
                <FilterLabel>{t('labels.label')}</FilterLabel>
                <SmallSelect
                  value={classificationDrilldownFilter}
                  onChange={e => {
                    setClassificationDrilldownFilter(e.target.value);
                    fetchClassificationEntities(classificationDrilldown.entityType, 1, e.target.value, classificationSearchTerm);
                  }}
                >
                  <option value="">{t('labels.allLevels')}</option>
                  {LEVELS.map(level => <option key={level} value={level}>{t(`labels.levels.${level}`)}</option>)}
                </SmallSelect>
              </FilterGroup>
              <FilterGroup>
                <FilterLabel>{t('labels.search')}</FilterLabel>
                <SmallInput
                  aria-label={t('labels.searchName')}
                  placeholder={t('labels.searchName')}
                  value={classificationSearchTerm}
                  onChange={e => setClassificationSearchTerm(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && fetchClassificationEntities(classificationDrilldown.entityType, 1, classificationDrilldownFilter, classificationSearchTerm)}
                />
              </FilterGroup>
              <Button $variant="outline" onClick={() => fetchClassificationEntities(classificationDrilldown.entityType, 1, classificationDrilldownFilter, classificationSearchTerm)} style={{ height: 36 }}>
                <Search size={14} /> {t('security.filter')}
              </Button>
            </FilterRow>

            {bulkSelectedEntities.length > 0 && (
              <FilterRow>
                <span style={{ fontSize: 13, fontWeight: 500 }}>{t('labels.selected', { count: bulkSelectedEntities.length })}</span>
                <SmallSelect value={bulkClassificationLevel} onChange={e => setBulkClassificationLevel(e.target.value)}>
                  <option value="">{t('labels.setLabel')}</option>
                  {LEVELS.map(level => <option key={level} value={level}>{t(`labels.levels.${level}`)}</option>)}
                </SmallSelect>
                <Button $size="sm" $variant="primary" onClick={handleBulkClassify} disabled={!bulkClassificationLevel}>
                  {t('labels.apply')}
                </Button>
                <Button $size="sm" $variant="outline" onClick={() => setBulkSelectedEntities([])}>
                  <X size={12} /> {t('labels.clear')}
                </Button>
              </FilterRow>
            )}

            {loading ? <LoadingSpinner /> : (
              <>
                <Table>
                  <thead>
                    <tr>
                      <Th style={{ width: 32 }}>
                        <input
                          type="checkbox"
                          checked={bulkSelectedEntities.length > 0 && bulkSelectedEntities.length === (classificationDrilldown.items || []).length}
                          onChange={e => {
                            if (e.target.checked) {
                              setBulkSelectedEntities((classificationDrilldown.items || []).map(i => i._id));
                            } else {
                              setBulkSelectedEntities([]);
                            }
                          }}
                        />
                      </Th>
                      <Th>{t('common.name')}</Th>
                      <Th>{t('labels.label')}</Th>
                      <Th>{t('labels.by')}</Th>
                      <Th>{t('labels.at')}</Th>
                      <Th>{t('common.actions')}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {(classificationDrilldown.items || []).length === 0 ? (
                      <tr><EmptyRow colSpan={6}>{t('labels.noRecords')}</EmptyRow></tr>
                    ) : (classificationDrilldown.items || []).map(entity => (
                      <tr key={entity._id}>
                        <Td>
                          <input
                            type="checkbox"
                            checked={bulkSelectedEntities.includes(entity._id)}
                            onChange={e => {
                              if (e.target.checked) {
                                setBulkSelectedEntities(prev => [...prev, entity._id]);
                              } else {
                                setBulkSelectedEntities(prev => prev.filter(id => id !== entity._id));
                              }
                            }}
                          />
                        </Td>
                        <Td style={{ fontWeight: 500 }}>{entity.name}</Td>
                        <Td><ClassificationBadge classification={entity.classification} /></Td>
                        <Td>{entity.classifiedBy || '-'}</Td>
                        <Td>{formatDateShort(entity.classifiedAt)}</Td>
                        <Td>
                          <SmallSelect
                            value=""
                            onChange={e => {
                              if (e.target.value) handleClassifyEntity(classificationDrilldown.entityType, entity._id, e.target.value);
                            }}
                            style={{ width: 150 }}
                          >
                            <option value="">{t('labels.change')}</option>
                            {LEVELS
                              .filter(l => l !== entity.classification)
                              .map(l => <option key={l} value={l}>{t(`labels.levels.${l}`)}</option>)}
                          </SmallSelect>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                {classificationDrilldown.pagination?.pages > 1 && (
                  <Pagination
                    currentPage={classificationDrilldown.pagination.page}
                    totalPages={classificationDrilldown.pagination.pages}
                    onPageChange={(p) => fetchClassificationEntities(classificationDrilldown.entityType, p, classificationDrilldownFilter, classificationSearchTerm)}
                  />
                )}
              </>
            )}
          </>
        )}
      </>
    )
  );
}

ClassificationTab.propTypes = {
  // What useClassification returns
  classification: PropTypes.object.isRequired,
  loading: PropTypes.bool.isRequired,
  canManageClassifications: PropTypes.bool.isRequired
};

export default ClassificationTab;
