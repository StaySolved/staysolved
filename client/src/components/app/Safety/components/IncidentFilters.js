// components/Safety/components/IncidentFilters.js - ALIGNED WITH DASHBOARD STANDARDS

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Calendar } from 'lucide-react';
import { STATUS_OPTIONS } from '../../../app/config/safetyConstants';
import { useIncidentTypes } from '../../../../hooks/useIncidentTypes';
import { Select, Button } from '../../common';
import { mixins } from '../../../../styles/app/theme';
import i18n from '../../../../i18n';

// Styled Components
const FiltersContainer = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  padding: ${({ theme }) => theme.spacing[4]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

const FiltersGrid = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    gap: ${({ theme }) => theme.spacing[2]};
  }
`;

const StyledSelect = styled(Select)`
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[4]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  min-width: 150px;
  
  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: 0 0 0 3px ${({ theme }) => theme.colors.primary.main}20;
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
    min-width: unset;
  }
`;

const DateRangeContainer = styled.div`
  ${mixins.flexBetween};
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    flex-direction: column;
    align-items: stretch;
    gap: ${({ theme }) => theme.spacing[3]};
  }
`;

const DateInputsGroup = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  flex-wrap: wrap;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    align-items: stretch;
  }
`;

const DateInput = styled.input`
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  
  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: 0 0 0 3px ${({ theme }) => theme.colors.primary.main}20;
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
  }
`;

const DateSeparator = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    display: none;
  }
`;


const CalendarIcon = styled(Calendar)`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  flex-shrink: 0;
`;

const STATUS_FILTERS = [
  { value: 'all', get label() { return i18n.t('safety:incidentFilters.allStatuses'); } },
  ...Object.entries(STATUS_OPTIONS).map(([value, config]) => ({
    value,
    label: config.label
  }))
];

// "All", then the plant's kinds of incident
const typeFilters = kinds => [
  { value: 'all', get label() { return i18n.t('safety:incidentFilters.allTypes'); } },
  ...kinds.entries.map(kind => ({ value: kind.key, label: kind.name }))
];

export function IncidentFilters({ 
  filters, 
  onFilterChange, 
  onClearFilters, 
  hasActiveFilters 
}) {
  const { t } = useTranslation('safety');
  const kinds = useIncidentTypes();
  return (
    <FiltersContainer>
      {/* Filter Dropdowns */}
      <FiltersGrid>
        {/* Status Filter */}
        <StyledSelect
          aria-label={t('dashboardFilters.status')}
          value={filters.status}
          onChange={(e) => onFilterChange('status', e.target.value)}
        >
          {STATUS_FILTERS.map(filter => (
            <option key={filter.value} value={filter.value}>
              {filter.label}
            </option>
          ))}
        </StyledSelect>

        {/* Type Filter */}
        <StyledSelect
          aria-label={t('dashboardFilters.type')}
          value={filters.type}
          onChange={(e) => onFilterChange('type', e.target.value)}
        >
          {typeFilters(kinds).map(filter => (
            <option key={filter.value} value={filter.value}>
              {filter.label}
            </option>
          ))}
        </StyledSelect>
      </FiltersGrid>

      {/* Date Range Filters */}
      <DateRangeContainer>
        <DateInputsGroup>
          <CalendarIcon size={16} />
          <DateInput
            type="date"
            aria-label={t('incidentFilters.startDate')}
            value={filters.startDate}
            onChange={(e) => onFilterChange('startDate', e.target.value)}
            placeholder={t('incidentFilters.startDate')}
          />
          <DateSeparator>{t('incidentFilters.to')}</DateSeparator>
          <DateInput
            type="date"
            aria-label={t('incidentFilters.endDate')}
            value={filters.endDate}
            onChange={(e) => onFilterChange('endDate', e.target.value)}
            placeholder={t('incidentFilters.endDate')}
          />
        </DateInputsGroup>
        
        {/* Clear Filters Button */}
        {hasActiveFilters && (
          <Button
            $variant="outline"
            $size="sm"
            onClick={onClearFilters}
          >
            {t('incidentFilters.clearFilters')}
          </Button>
        )}
      </DateRangeContainer>
    </FiltersContainer>
  );
}

IncidentFilters.propTypes = {
  filters: PropTypes.shape({
    status: PropTypes.string,
    type: PropTypes.string,
    startDate: PropTypes.string,
    endDate: PropTypes.string
  }).isRequired,
  onFilterChange: PropTypes.func.isRequired,
  onClearFilters: PropTypes.func.isRequired,
  hasActiveFilters: PropTypes.bool
};
