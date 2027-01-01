// components/Safety/components/DashboardFilters.js - ALIGNED WITH DASHBOARD STANDARDS

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import LabelledGroup from '../../common/Form/LabelledGroup';
import { useTranslation } from 'react-i18next';
import { STATUS_OPTIONS } from '../../../app/config/safetyConstants';
import { useIncidentTypes } from '../../../../hooks/useIncidentTypes';
import { Select } from '../../common';
import i18n from '../../../../i18n';

const DATE_RANGES = [
  { value: '7', get label() { return i18n.t('safety:dashboardFilters.last7Days'); } },
  { value: '30', get label() { return i18n.t('safety:dashboardFilters.last30Days'); } },
  { value: '90', get label() { return i18n.t('safety:dashboardFilters.last90Days'); } },
  { value: '365', get label() { return i18n.t('safety:dashboardFilters.lastYear'); } },
  { value: 'all', get label() { return i18n.t('safety:dashboardFilters.allTime'); } }
];

const FiltersContainer = styled.div`
  margin-top: ${({ theme }) => theme.spacing[4]};
  padding-top: ${({ theme }) => theme.spacing[4]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const FiltersGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    grid-template-columns: 1fr;
    gap: ${({ theme }) => theme.spacing[3]};
  }
`;

const FilterGroup = styled(LabelledGroup)`
  display: flex;
  flex-direction: column;
`;

const FilterLabel = styled.label`
  display: block;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

const StyledSelect = styled(Select)`
  width: 100%;
  padding: ${({ theme }) => theme.spacing[2]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  
  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: 0 0 0 3px ${({ theme }) => theme.colors.primary.main}20;
  }
`;

export function DashboardFilters({ filters, onFilterChange }) {
  const { t } = useTranslation('safety');
  // The plant's kinds of incident
  const kinds = useIncidentTypes();
  return (
    <FiltersContainer>
      <FiltersGrid>
        {/* Status Filter */}
        <FilterGroup>
          <FilterLabel>{t('dashboardFilters.status')}</FilterLabel>
          <StyledSelect
            value={filters.status}
            onChange={(e) => onFilterChange('status', e.target.value)}
          >
            <option value="">{t('dashboardFilters.allStatuses')}</option>
            {Object.entries(STATUS_OPTIONS).map(([key, config]) => (
              <option key={key} value={key}>{config.label}</option>
            ))}
          </StyledSelect>
        </FilterGroup>

        {/* Type Filter */}
        <FilterGroup>
          <FilterLabel>{t('dashboardFilters.type')}</FilterLabel>
          <StyledSelect
            value={filters.type}
            onChange={(e) => onFilterChange('type', e.target.value)}
          >
            <option value="">{t('dashboardFilters.allTypes')}</option>
            {kinds.entries.map(kind => (
              <option key={kind.key} value={kind.key}>{kind.name}</option>
            ))}
          </StyledSelect>
        </FilterGroup>

        {/* Date Range Filter */}
        <FilterGroup>
          <FilterLabel>{t('dashboardFilters.dateRange')}</FilterLabel>
          <StyledSelect
            value={filters.dateRange}
            onChange={(e) => onFilterChange('dateRange', e.target.value)}
          >
            {DATE_RANGES.map(range => (
              <option key={range.value} value={range.value}>
                {range.label}
              </option>
            ))}
          </StyledSelect>
        </FilterGroup>
      </FiltersGrid>
    </FiltersContainer>
  );
}

DashboardFilters.propTypes = {
  filters: PropTypes.shape({
    status: PropTypes.string,
    type: PropTypes.string,
    // Days back, or 'all'
    dateRange: PropTypes.string
  }).isRequired,
  onFilterChange: PropTypes.func.isRequired
};
