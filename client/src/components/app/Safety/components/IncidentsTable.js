// components/Safety/components/IncidentsTable.js - ALIGNED WITH DASHBOARD STANDARDS

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Eye, Trash2, FileText } from 'lucide-react';
import { STATUS_OPTIONS } from '../../../app/config/safetyConstants';
import { useIncidentTypes } from '../../../../hooks/useIncidentTypes';
import { Button, IconActionButton } from '../../common';
import { mixins } from '../../../../styles/app/theme';
import { formatDate as formatPlantDate } from '../../../../i18n/format';

// Styled Components
const TableContainer = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  overflow: hidden;
`;

const TableHeader = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  ${mixins.flexBetween};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
    flex-direction: column;
    gap: ${({ theme }) => theme.spacing[2]};
    align-items: flex-start;
  }
`;

const TableTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0;
`;

const TableCount = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const TableWrapper = styled.div`
  overflow-x: auto;
`;

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  min-width: 800px;
`;

const TableHead = styled.thead`
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
`;

const TableHeaderCell = styled.th`
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  text-align: left;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  text-transform: uppercase;
  letter-spacing: 0.05em;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};

  &:last-child {
    text-align: right;
  }
`;

const TableBody = styled.tbody`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
`;

const TableRow = styled.tr`
  transition: background-color ${({ theme }) => theme.transitions.base};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }

  &:last-child {
    border-bottom: none;
  }
`;

const TableCell = styled.td`
  padding: ${({ theme }) => theme.spacing[4]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  vertical-align: top;

  &:last-child {
    text-align: right;
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

const IncidentLink = styled.button`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.primary.text};
  background: none;
  border: none;
  cursor: pointer;
  text-decoration: none;
  padding: 0;
  
  &:hover {
    color: ${({ theme }) => theme.colors.primary.textStrong};
    text-decoration: underline;
  }
`;

const StatusBadge = styled.span`
  display: inline-flex;
  padding: ${({ theme }) => theme.spacing[1]} ${({ theme }) => theme.spacing[2]};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  white-space: nowrap;
  
  background-color: ${({ $status }) => {
    switch ($status) {
      case 'reported': return '#3B82F620';
      case 'under_investigation': return '#8B5CF620';
      case 'action_required': return '#F59E0B20';
      case 'monitored': return '#06B6D420';
      case 'closed': return '#10B98120';
      default: return '#6B728020';
    }
  }};
  
  color: ${({ $status }) => {
    switch ($status) {
      case 'reported': return '#3B82F6';
      case 'under_investigation': return '#8B5CF6';
      case 'action_required': return '#F59E0B';
      case 'monitored': return '#06B6D4';
      case 'closed': return '#10B981';
      default: return '#6B7280';
    }
  }};
`;

const DateTimeContainer = styled.div`
  display: flex;
  flex-direction: column;
`;

const DateTime = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const TimeInfo = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-top: ${({ theme }) => theme.spacing[0.5]};
`;

const LocationContainer = styled.div`
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const TypeContainer = styled.div`
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const ActionButtons = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.spacing[1]};
`;


const LoadingContainer = styled.div`
  ${mixins.flexCenter};
  padding: ${({ theme }) => theme.spacing[8]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const LoadingSpinner = styled.div`
  display: inline-block;
  width: ${({ theme }) => theme.spacing[6]};
  height: ${({ theme }) => theme.spacing[6]};
  border: 2px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: 50%;
  border-top-color: ${({ theme }) => theme.colors.primary.main};
  animation: spin 1s ease-in-out infinite;

  @keyframes spin {
    to { transform: rotate(360deg); }
  }
`;

const EmptyStateContainer = styled.div`
  ${mixins.flexCenter};
  flex-direction: column;
  padding: ${({ theme }) => theme.spacing[12]};
  text-align: center;
`;

const EmptyStateIcon = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

const EmptyStateTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const EmptyStateText = styled.p`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-bottom: ${({ theme }) => theme.spacing[6]};
`;

const PaginationContainer = styled.div`
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  ${mixins.flexBetween};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    gap: ${({ theme }) => theme.spacing[3]};
    align-items: stretch;
  }
`;

const PaginationInfo = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const PaginationButtons = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    justify-content: space-between;
  }
`;


export function IncidentsTable({ 
  incidents, 
  loading, 
  pagination, 
  onPageChange, 
  onDelete, 
  onNavigate 
}) {
  const { t } = useTranslation('safety');
  // The plant's kinds of incident, by name
  const kinds = useIncidentTypes();
  const formatDate = dateString => (dateString ? formatPlantDate(dateString, 'longDate') : '');

  const formatTime = dateString => (dateString ? formatPlantDate(dateString, 'time') : '');

  const getIncidentTypeLabels = (types) => {
    if (!types || !Array.isArray(types)) return t('incidentsTable.unknown');
    return types.map(type => kinds.nameOf(type)).join(', ');
  };

  if (loading) {
    return (
      <TableContainer>
        <LoadingContainer>
          <LoadingSpinner />
          <span style={{ marginLeft: '12px' }}>{t('incidentsTable.loadingIncidents')}</span>
        </LoadingContainer>
      </TableContainer>
    );
  }

  if (incidents.length === 0) {
    return (
      <TableContainer>
        <EmptyStateContainer>
          <EmptyStateIcon>
            <FileText size={48} />
          </EmptyStateIcon>
          <EmptyStateTitle>{t('incidentsTable.noIncidentsFound')}</EmptyStateTitle>
          <EmptyStateText>
            {t('incidentsTable.tryAdjustingYourFiltersOr')}
          </EmptyStateText>
        </EmptyStateContainer>
      </TableContainer>
    );
  }

  return (
    <TableContainer>
      <TableHeader>
        <TableTitle>{t('incidentsTable.recentIncidents')}</TableTitle>
        <TableCount>
          {t('incidentsTable.totalIncidents', { totalItems: pagination.totalItems })}
        </TableCount>
      </TableHeader>

      <TableWrapper>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell>{t('incidentsTable.incident')}</TableHeaderCell>
              <TableHeaderCell>{t('incidentsTable.dateTime')}</TableHeaderCell>
              <TableHeaderCell>{t('incidentsTable.type')}</TableHeaderCell>
              <TableHeaderCell>{t('incidentsTable.location')}</TableHeaderCell>
              <TableHeaderCell>{t('incidentsTable.status')}</TableHeaderCell>
              <TableHeaderCell>{t('incidentsTable.reporter')}</TableHeaderCell>
              <TableHeaderCell>{t('incidentsTable.actions')}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {incidents.map((incident) => {
              return (
                <TableRow key={incident._id}>
                  <TableCell>
                    <IncidentLink
                      onClick={() => onNavigate(`/safety/incidents/${incident._id}`)}
                    >
                      {incident.incidentNumber || t('incidentsTable.na')}
                    </IncidentLink>
                  </TableCell>
                  <TableCell>
                    <DateTimeContainer>
                      <DateTime>{formatDate(incident.dateOccurred)}</DateTime>
                      <TimeInfo>
                        {incident.timeOccurred || formatTime(incident.dateOccurred)}
                      </TimeInfo>
                    </DateTimeContainer>
                  </TableCell>
                  <TableCell>
                    <TypeContainer title={getIncidentTypeLabels(incident.incidentTypes)}>
                      {getIncidentTypeLabels(incident.incidentTypes)}
                    </TypeContainer>
                  </TableCell>
                  <TableCell>
                    <LocationContainer title={`${incident.areaDescription} - ${incident.location}`}>
                      {incident.areaDescription || t('incidentsTable.na')}
                      {incident.location && ` - ${incident.location}`}
                    </LocationContainer>
                  </TableCell>
                  <TableCell>
                    <StatusBadge $status={incident.status}>
                      {STATUS_OPTIONS[incident.status]?.label || incident.status}
                    </StatusBadge>
                  </TableCell>
                  <TableCell>
                    {incident.reporterName || t('incidentsTable.anonymous')}
                  </TableCell>
                  <TableCell>
                    <ActionButtons>
                      <IconActionButton
                        onClick={() => onNavigate(`/safety/incidents/${incident._id}`)}
                        title={t('incidentsTable.viewDetails')}
                      >
                        <Eye size={16} color="#3B82F6" />
                      </IconActionButton>
                      {onDelete && (
                        <IconActionButton
                          $variant="danger"
                          onClick={() => onDelete(incident._id)}
                          title={t('incidentsTable.delete')}
                        >
                          <Trash2 size={16} />
                        </IconActionButton>
                      )}
                    </ActionButtons>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableWrapper>

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <PaginationContainer>
          <PaginationInfo>
            {t('incidentsTable.showingRange', { from: ((pagination.currentPage - 1) * pagination.itemsPerPage) + 1, to: Math.min(pagination.currentPage * pagination.itemsPerPage, pagination.totalItems), total: pagination.totalItems })}
          </PaginationInfo>
          <PaginationButtons>
            <Button
              $variant="outline"
              $size="sm"
              onClick={() => onPageChange(pagination.currentPage - 1)}
              disabled={pagination.currentPage === 1}
            >
              {t('incidentsTable.previous')}
            </Button>
            <Button
              $variant="outline"
              $size="sm"
              onClick={() => onPageChange(pagination.currentPage + 1)}
              disabled={pagination.currentPage === pagination.totalPages}
            >
              {t('incidentsTable.next')}
            </Button>
          </PaginationButtons>
        </PaginationContainer>
      )}
    </TableContainer>
  );
}

IncidentsTable.propTypes = {
  // Incidents as the list sends them
  incidents: PropTypes.arrayOf(PropTypes.object).isRequired,
  loading: PropTypes.bool,
  pagination: PropTypes.shape({
    currentPage: PropTypes.number,
    totalPages: PropTypes.number,
    totalItems: PropTypes.number,
    itemsPerPage: PropTypes.number
  }).isRequired,
  onPageChange: PropTypes.func.isRequired,
  // Only for someone who may delete incidents
  onDelete: PropTypes.func,
  onNavigate: PropTypes.func.isRequired
};
