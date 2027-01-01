// client/src/components/app/KaizenManagement/KaizenList.js
// Kaizen suggestions list with filtering, pagination, and stats

// 1. React and React hooks
import React, { useMemo } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useList } from '../../../hooks/useList';

// 4. Icons (lucide-react ONLY)
import { Target, Filter } from 'lucide-react';

// 5. Custom hooks
import { useKaizenList, useViews } from '../../../hooks';

// 6. Common components
import {
  PageContainer,
  Content,
  PageTitle,
  ErrorMessage,
  LoadingSpinner,
  EmptyState,
  Pagination,
  CollapsibleFilterBar,
  FilterBar,
  FilterGroup,
  FilterLabel,
  FilterSelect,
  StatsGrid,
  StatCardComponent,
  SecondaryText,
  ListContainer,
  ViewBar
} from '../common';

// 7. Local components
import KaizenItem from './KaizenItem';
import i18n from '../../../i18n';

// ============= CONSTANTS =============
const SORT_OPTIONS = [
  { value: 'createdAt', get label() { return i18n.t('improve:kaizenList.dateCreated'); } },
  { value: 'totalScore', get label() { return i18n.t('improve:kaizenList.voteScore'); } },
  { value: 'priorityLevel', get label() { return i18n.t('improve:kaizenList.priorityLevel'); } }
];

const STATUS_OPTIONS = [
  { value: '', get label() { return i18n.t('improve:kaizenList.allStatuses'); } },
  { value: 'pending', get label() { return i18n.t('improve:kaizenList.pendingReview'); } },
  { value: 'approved', get label() { return i18n.t('improve:kaizenList.approved'); } },
  { value: 'in_progress', get label() { return i18n.t('improve:kaizenList.inProgress'); } },
  { value: 'completed', get label() { return i18n.t('improve:kaizenList.completed'); } },
  { value: 'rejected', get label() { return i18n.t('improve:kaizenList.rejected'); } }
];

// ============= STYLED COMPONENTS =============
// Only truly unique layout component

const ContentWrapper = styled.div`
  max-width: 900px;
  margin: 0 auto;
  width: 100%;
`;

const ResultsInfo = styled.div`
  text-align: center;
  padding: ${({ theme }) => theme.spacing[2]} 0;
`;

// ============= COMPONENT =============
function KaizenList({ user = null }) {
  const { t } = useTranslation('improve');
  // Its filters live in its address: it opens the way the person left it, and keeps their views
  const views = useViews('/kaizen');
  // Use custom hook for data management
  const {
    kaizens,
    loading,
    error,
    filters,
    hasActiveFilters,
    activeFilterCount,
    handleFilterChange,
    pagination,
    handlePageChange,
    handleKaizenUpdate,
    handleKaizenDelete,
    stats,
    saved
  } = useKaizenList();

  // The plant's impact areas, in its own words (Plant Settings > Lists)
  const { entries: areas, nameOf: areaName } = useList('kaizen_impact_areas');
  const allAreasLabel = t('kaizenList.allImpactAreas');

  // Memoized filter options rendering
  const filterContent = useMemo(() => (
    <FilterBar>
      <FilterGroup>
        <FilterLabel>
          <Filter size={14} />
          {t('kaizenList.status')}
        </FilterLabel>
        <FilterSelect
          value={filters.status}
          onChange={(e) => handleFilterChange('status', e.target.value)}
          data-testid="status-filter"
        >
          {STATUS_OPTIONS.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </FilterSelect>
      </FilterGroup>

      <FilterGroup>
        <FilterLabel>
          <Target size={14} />
          {t('kaizenList.impactArea')}
        </FilterLabel>
        <FilterSelect
          value={filters.impactArea}
          onChange={(e) => handleFilterChange('impactArea', e.target.value)}
          data-testid="impact-area-filter"
        >
          <option value="">{allAreasLabel}</option>
          {areas.map(option => (
            <option key={option.key} value={option.key}>
              {areaName(option.key)}
            </option>
          ))}
        </FilterSelect>
      </FilterGroup>

      <FilterGroup>
        <FilterLabel>{t('kaizenList.sortBy')}</FilterLabel>
        <FilterSelect
          value={filters.sortBy}
          onChange={(e) => handleFilterChange('sortBy', e.target.value)}
          data-testid="sort-by-filter"
        >
          {SORT_OPTIONS.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </FilterSelect>
      </FilterGroup>

      <FilterGroup>
        <FilterLabel>{t('kaizenList.order')}</FilterLabel>
        <FilterSelect
          value={filters.sortOrder}
          onChange={(e) => handleFilterChange('sortOrder', e.target.value)}
          data-testid="sort-order-filter"
        >
          <option value="desc">{t('kaizenList.newestFirst')}</option>
          <option value="asc">{t('kaizenList.oldestFirst')}</option>
        </FilterSelect>
      </FilterGroup>
    </FilterBar>
  ), [filters, handleFilterChange, t, areas, areaName, allAreasLabel]);

  // ============= RENDER LOADING STATE =============
  if (loading && kaizens.length === 0) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('kaizenList.kaizenSuggestions')}</PageTitle>
          <ContentWrapper>
            <LoadingSpinner message={t('kaizenList.loadingSuggestions')} />
          </ContentWrapper>
        </Content>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('kaizenList.kaizenSuggestions')}</PageTitle>
        <ViewBar page="/kaizen" views={views} user={user} />

        <ContentWrapper>
          {error && <ErrorMessage>{error}</ErrorMessage>}

          {/* ============= STATS OVERVIEW ============= */}
          <StatsGrid>
            <StatCardComponent
              title={t('kaizenList.totalIdeas')}
              value={stats.total}
              variant="blue"
            />
            <StatCardComponent
              title={t('kaizenList.pendingReview')}
              value={stats.pending}
              variant="orange"
            />
            <StatCardComponent
              title={t('kaizenList.approved')}
              value={stats.approved}
              variant="green"
            />
            <StatCardComponent
              title={t('kaizenList.inProgress')}
              value={stats.inProgress}
              variant="purple"
            />
            <StatCardComponent
              title={t('kaizenList.completed')}
              value={stats.completed}
              variant="green"
            />
          </StatsGrid>
          {/* What the kaizens that are done saved, by unit */}
          {saved.length > 0 && (
            <SecondaryText as="p" data-testid="kaizen-saved">
              {t('kaizenList.savedSoFar', { what: saved.map(one => t('kaizenList.savedOne', { amount: one.amount, unit: one.unit, count: one.count })).join('; ') })}
            </SecondaryText>
          )}

          {/* ============= FILTERS ============= */}
          <CollapsibleFilterBar
            title={t('kaizenList.filterSort')}
            activeFilterCount={activeFilterCount}
            defaultOpen={false}
          >
            {filterContent}
          </CollapsibleFilterBar>

          {/* ============= RESULTS INFO ============= */}
          {pagination.totalKaizens > 0 && (
            <ResultsInfo>
              <SecondaryText>
                {t(hasActiveFilters ? 'kaizenList.showingFiltered' : 'kaizenList.showing', { shown: kaizens.length, total: pagination.totalKaizens })}
              </SecondaryText>
            </ResultsInfo>
          )}

          {/* ============= KAIZEN LIST ============= */}
          {kaizens.length > 0 ? (
            <>
              <ListContainer>
                {kaizens.map(kaizen => (
                  <KaizenItem
                    key={kaizen._id}
                    kaizen={kaizen}
                    currentUser={user}
                    onVoteComplete={handleKaizenUpdate}
                    onDelete={handleKaizenDelete}
                    onStatusChange={handleKaizenUpdate}
                  />
                ))}
              </ListContainer>

              {/* ============= PAGINATION ============= */}
              <Pagination
                currentPage={pagination.currentPage}
                totalPages={pagination.totalPages}
                totalItems={pagination.totalKaizens}
                itemsPerPage={pagination.limit}
                onPageChange={handlePageChange}
                itemName="suggestions"
              />
            </>
          ) : (
            <EmptyState
              icon={Target}
              title={t('kaizenList.noSuggestionsFound')}
              message={hasActiveFilters
                ? t('kaizenList.tryAdjustingYourFiltersTo')
                : t('kaizenList.beTheFirstToSubmit')
              }
            />
          )}
        </ContentWrapper>
      </Content>
    </PageContainer>
  );
}

// ============= PROPTYPES =============
KaizenList.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    permissions: PropTypes.array
  })
};

export default KaizenList;
