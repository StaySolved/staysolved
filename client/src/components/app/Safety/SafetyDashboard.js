// components/Safety/SafetyDashboard.js

import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useDashboard } from '../../../hooks/useDashboard';
import { hasPermission } from '../../../utils/permissions';
import { Shield, Plus, Download, Filter, AlertTriangle } from 'lucide-react';
import {
  PageContainer,
  Content,
  ErrorMessage,
  StatsGrid,
  StatCardComponent,
  SearchBox,
  LoadingSpinner,
  Card,
  CardContent,
  DashboardContainer,
  MainContent,
  DashboardSection,
  ActionButtons,
  FlexBetween,
  IconButton,
  PageTitle
} from '../common';

// Component imports
import { DashboardFilters } from './components/DashboardFilters';
import { IncidentsTable } from './components/IncidentsTable';
import { AnalyticsSection } from './components/AnalyticsSection';
import NearMiss from './NearMiss';

// Safety-specific styled components
// (none currently - all extracted to common)

export default function SafetyDashboard({ user }) {
  const { t } = useTranslation('safety');
  const navigate = useNavigate();
  const {
    incidents,
    analytics,
    stats,
    loading,
    analyticsLoading,
    error,
    filters,
    searchTerm,
    setSearchTerm,
    updateFilter,
    pagination,
    changePage,
    exportData,
    deleteIncident
  } = useDashboard();

  const [showFilters, setShowFilters] = useState(false);

  // Permissions
  const canView = hasPermission(user, 'VIEW_SAFETY_INCIDENTS');
  // Safety incident reporting is intentionally open to all authenticated users (no permission gate)
  const canManage = hasPermission(user, 'MANAGE_SAFETY_INCIDENTS');

  const handleNavigate = (path) => {
    navigate(path);
  };

  // Access denied
  if (!canView) {
    return (
      <PageContainer>
        <Content>
          <DashboardContainer>
            <ErrorMessage>{t('safetyDashboard.youDonTHavePermission')}</ErrorMessage>
          </DashboardContainer>
        </Content>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Content>
        <DashboardContainer>
          {/* The page's heading: it names the browser's tab too */}
          <PageTitle>{t('safetyDashboard.title')}</PageTitle>
          {error && <ErrorMessage>{error}</ErrorMessage>}

          <MainContent>
            <DashboardSection>
              {/* Action Buttons */}
              <ActionButtons>
                <IconButton
                  $variant="secondary"
                  onClick={() => exportData('csv')}
                  disabled={loading}
                >
                  <Download size={16} />
                  {t('safetyDashboard.exportData')}
                </IconButton>
                <IconButton
                  $variant="primary"
                  onClick={() => handleNavigate('/safety/incidents/new')}
                >
                  <Plus size={16} />
                  {t('safetyDashboard.reportIncident')}
                </IconButton>
              </ActionButtons>
              {/* A near miss in two taps: what could have happened, and where */}
              <NearMiss onReported={() => changePage(1)} />

              {/* Stats Grid */}
              <StatsGrid>
                <StatCardComponent
                  title={t('safetyDashboard.totalIncidents')}
                  value={stats.total || 0}
                  icon={Shield}
                  variant="blue"
                  subtitle={filters.dateRange && filters.dateRange !== 'all' ? t('safetyDashboard.lastDays', { dateRange: filters.dateRange }) : t('safetyDashboard.allTime')}
                />
                <StatCardComponent
                  title={t('safetyDashboard.openIncidents')}
                  value={stats.open || 0}
                  icon={AlertTriangle}
                  variant="orange"
                  subtitle={t('safetyDashboard.requireAttention')}
                />
                <StatCardComponent
                  title={t('safetyDashboard.criticalIncidents')}
                  value={stats.critical || 0}
                  icon={AlertTriangle}
                  variant="red"
                  subtitle={t('safetyDashboard.highPriority')}
                />
                <StatCardComponent
                  title={t('safetyDashboard.avgResolution')}
                  value={t('shared.days', { count: stats.avgResolution || 0 })}
                  icon={Shield}
                  variant="green"
                  subtitle={t('safetyDashboard.timeToClose')}
                />
              </StatsGrid>

              {/* Analytics Charts */}
              <AnalyticsSection 
                analytics={analytics}
                loading={analyticsLoading}
              />

              {/* Search and Filters */}
              <Card>
                <CardContent>
                  <SearchBox
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder={t('safetyDashboard.searchIncidents')}
                    maxWidth="100%"
                    margin={3}
                  />

                  <FlexBetween $marginBottom={3}>
                    <IconButton
                      $variant="outline"
                      onClick={() => setShowFilters(!showFilters)}
                    >
                      <Filter size={16} />
                      {t('safetyDashboard.filters')}
                    </IconButton>
                  </FlexBetween>

                  {showFilters && (
                    <DashboardFilters
                      filters={filters}
                      onFilterChange={updateFilter}
                    />
                  )}
                </CardContent>
              </Card>

              {/* Incidents Table */}
              {loading ? (
                <LoadingSpinner message={t('safetyDashboard.loadingSafetyIncidents')} />
              ) : (
                <IncidentsTable
                  incidents={incidents}
                  loading={loading}
                  pagination={pagination}
                  onPageChange={changePage}
                  onDelete={canManage ? deleteIncident : null}
                  onNavigate={handleNavigate}
                />
              )}
            </DashboardSection>
          </MainContent>
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}

SafetyDashboard.propTypes = {
  user: PropTypes.object
};
