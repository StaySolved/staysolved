// components/Safety/SafetyIncidentList.js
// Safety incident listing page with filters, pagination, and export

import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useIncidentList } from '../../../hooks/useIncidentList';
import { IncidentCard } from './components/IncidentCard';
import { IncidentFilters } from './components/IncidentFilters';
import { Shield, Plus, FileSpreadsheet } from 'lucide-react';
import {
  PageContainer,
  Content,
  PageTitle,
  ErrorMessage,
  DashboardContainer,
  LoadingSpinner,
  EmptyState,
  // Using common components instead of custom duplicates
  ActionButtons,
  IconButton,
  MainContent,
  ListContainer,
  SecondaryText,
  Pagination
} from '../common';

export default function SafetyIncidentList() {
  const { t } = useTranslation('safety');
  const navigate = useNavigate();
  const {
    incidents,
    loading,
    error,
    exporting,
    filters,
    updateFilter,
    clearFilters,
    hasActiveFilters,
    pagination,
    changePage,
    exportIncidents
  } = useIncidentList();

  const handleNavigate = (path) => {
    // In a real app, use your router's navigation
    navigate(path);
  };

  if (loading && incidents.length === 0) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('safetyIncidentList.safetyIncidents')}</PageTitle>
          <LoadingSpinner message={t('safetyIncidentList.loadingIncidents')} />
        </Content>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('safetyIncidentList.safetyIncidents')}</PageTitle>
        <DashboardContainer>
          {error && <ErrorMessage>{error}</ErrorMessage>}

          <MainContent>
            {/* Action Buttons - using common ActionButtons + IconButton */}
            <ActionButtons>
              <IconButton
                $variant="secondary"
                onClick={() => exportIncidents('csv')}
                disabled={exporting}
                title={t('safetyIncidentList.exportAsCsv')}
              >
                <FileSpreadsheet size={16} />
                {t('safetyIncidentList.export')}
              </IconButton>
              
              <IconButton
                $variant="primary"
                onClick={() => handleNavigate('/safety/incidents/new')}
              >
                <Plus size={16} />
                {t('safetyIncidentList.reportIncident')}
              </IconButton>
            </ActionButtons>

            {/* Filters */}
            <IncidentFilters
              filters={filters}
              onFilterChange={updateFilter}
              onClearFilters={clearFilters}
              hasActiveFilters={hasActiveFilters}
            />

            {/* Results Summary - using common SecondaryText */}
            <SecondaryText>
              {t(hasActiveFilters ? 'safetyIncidentList.showingFiltered' : 'safetyIncidentList.showing', { shown: incidents.length, total: pagination.totalItems })}
            </SecondaryText>

            {/* Incidents List - using common ListContainer */}
            {incidents.length > 0 ? (
              <>
                <ListContainer>
                  {incidents.map((incident) => (
                    <IncidentCard
                      key={incident._id}
                      incident={incident}
                      onClick={() => handleNavigate(`/safety/incidents/${incident._id}`)}
                    />
                  ))}
                </ListContainer>

                {/* Pagination */}
                <Pagination
                  currentPage={pagination.page}
                  totalPages={pagination.totalPages}
                  totalItems={pagination.totalItems}
                  itemsPerPage={pagination.itemsPerPage}
                  onPageChange={changePage}
                  itemName="incidents"
                />
              </>
            ) : (
              <EmptyState 
                icon={Shield}
                title={t('safetyIncidentList.noIncidentsFound')}
                message={hasActiveFilters 
                  ? t('safetyIncidentList.tryAdjustingYourFiltersOr')
                  : t('safetyIncidentList.noSafetyIncidentsHaveBeen')}
              />
            )}
          </MainContent>
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}
