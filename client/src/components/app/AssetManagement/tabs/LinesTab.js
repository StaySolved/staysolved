// client/src/components/app/AssetManagement/tabs/LinesTab.js
// Uses shared AssetManagement components and common components

import { useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import PropTypes from 'prop-types';
import { useApiCall } from '../../../../utils/apiUtils';
import { usePlantTerms } from '../../../../hooks';
import {
  ErrorMessage,
  SuccessMessage,
  CardContent,
  StatsGrid,
  StatCardComponent,
  LoadingSpinner,
  EmptyState,
  DashboardSection
} from '../../common';
import LineForm from '../../LineManagement/components/LineForm';
import LinePriorityList from '../../LineManagement/components/LinePriorityList';
import { useNotifications } from '../../../../hooks/useNotifications';
import { Settings, Cpu, X, Server, Activity, Wrench } from 'lucide-react';

// Import shared Asset Management components
import {
  FormListGrid,
  StickyFormCard,
  ListCard,
  ListCardHeader,
  ListCardTitle,
  FormHeader,
  FormTitle,
  FormContent,
  FormCloseButton,
  AssetSectionHeader,
  AssetSectionTitle,
  CountBadge
} from '../shared';

function LinesTab({ user }) {
  const { t } = useTranslation('assets');
  const terms = usePlantTerms();
  const { 
    data: linesData, 
    loading, 
    error: fetchError, 
    refetch: refreshLines 
  } = useApiCall('/lines?retired=include', 'get', null, 0);

  const [globalError, setGlobalError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [editingLine, setEditingLine] = useState(null);
  const { showNotification } = useNotifications();

  const lines = useMemo(() => {
    return linesData?.data?.lines || [];
  }, [linesData?.data?.lines]);

  // The count is of the lines in use
  const totalLines = useMemo(() => lines.filter(line => !line.switchedOffAt).length, [lines]);

  // Calculate some simple stats
  const stats = useMemo(() => {
    const withAttributes = lines.filter(m => 
      m.attributes && Object.keys(m.attributes).length > 0
    ).length;
    
    return {
      total: totalLines,
      withAttributes,
      withoutAttributes: totalLines - withAttributes
    };
  }, [lines, totalLines]);

  const handleLineAdded = useCallback(async (newLine) => {
    try {
      setSuccessMessage(t('linesTab.addedSuccessfully', { line: terms.line }));
      await refreshLines();

      showNotification({
        type: 'success',
        message: t('linesTab.addedSuccessfully2', { line: terms.line, lineName: newLine.name })
      });

      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (error) {
      console.error('Error refreshing machines after add:', error);
      setGlobalError(t('linesTab.wasAddedButFailedTo', { line: terms.line }));
    }
  }, [refreshLines, showNotification, terms, t]);

  const handleLineUpdated = useCallback(async (updatedLine) => {
    try {
      setSuccessMessage(t('linesTab.updatedSuccessfully', { line: terms.line }));
      setEditingLine(null);
      await refreshLines();

      showNotification({
        type: 'success',
        message: t('linesTab.updatedSuccessfully2', { line: terms.line, lineName: updatedLine.name })
      });

      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (error) {
      console.error('Error refreshing machines after update:', error);
      setGlobalError(t('linesTab.wasUpdatedButFailedTo', { line: terms.line }));
    }
  }, [refreshLines, showNotification, terms, t]);

  const handleEditLine = useCallback((line) => {
    setEditingLine(line);
    setGlobalError('');
    setSuccessMessage('');
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingLine(null);
    setGlobalError('');
    setSuccessMessage('');
  }, []);

  const handleLineDeleted = useCallback(async (lineId, lineName) => {
    try {
      setSuccessMessage(t('linesTab.deletedSuccessfully', { line: terms.line }));
      await refreshLines();

      showNotification({
        type: 'success',
        message: t('linesTab.deletedSuccessfully2', { line: terms.line, lineName })
      });

      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (error) {
      console.error('Error refreshing machines after delete:', error);
      setGlobalError(t('linesTab.wasDeletedButFailedTo', { line: terms.line }));
    }
  }, [refreshLines, showNotification, terms, t]);

  const handlePrioritySaved = useCallback(async () => {
    try {
      setSuccessMessage(t('linesTab.priorityOrderSavedSuccessfully'));
      await refreshLines();
      
      showNotification({
        type: 'success',
        message: t('linesTab.priorityOrderUpdated', { line: terms.line })
      });

      window.dispatchEvent(new CustomEvent('rankingsUpdated'));

      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (error) {
      console.error('Error refreshing machines after priority save:', error);
      setGlobalError(t('linesTab.priorityWasSavedButFailed'));
    }
  }, [refreshLines, showNotification, terms, t]);

  const handleError = useCallback((error) => {
    setGlobalError(error);
    setTimeout(() => setGlobalError(''), 5000);
  }, []);

  const clearMessages = useCallback(() => {
    setGlobalError('');
    setSuccessMessage('');
  }, []);

  if (loading) {
    return <LoadingSpinner message={t('linesTab.loading', { lines: terms.lower.lines })} />;
  }

  return (
    <>
      {/* Error/Success Messages */}
      {(fetchError || globalError) && (
        <ErrorMessage role="alert">
          {fetchError || globalError}
        </ErrorMessage>
      )}
      
      {successMessage && (
        <SuccessMessage role="alert">
          {successMessage}
        </SuccessMessage>
      )}

      <DashboardSection>
        {/* Statistics Section */}
        <AssetSectionHeader>
          <Activity size={20} />
          <AssetSectionTitle>{t('linesTab.overview')}</AssetSectionTitle>
        </AssetSectionHeader>
        
        <StatsGrid>
          <StatCardComponent
            title={t('linesTab.total', { lines: terms.lines })}
            value={stats.total}
            icon={Server}
            variant="blue"
            subtitle={t('linesTab.registeredInSystem')}
          />
          <StatCardComponent
            title={t('linesTab.withAttributes')}
            value={stats.withAttributes}
            icon={Wrench}
            variant="green"
            subtitle={t('linesTab.configuredForFiltering')}
          />
          <StatCardComponent
            title={t('linesTab.withoutAttributes')}
            value={stats.withoutAttributes}
            icon={Cpu}
            variant="orange"
            subtitle={t('linesTab.needConfiguration')}
          />
        </StatsGrid>

        {/* Main Content Grid */}
        <AssetSectionHeader>
          <Cpu size={20} />
          <AssetSectionTitle>{t('linesTab.configuration', { line: terms.line })}</AssetSectionTitle>
        </AssetSectionHeader>

        <FormListGrid>
          {/* Priority List Section */}
          <ListCard>
            <ListCardHeader>
              <ListCardTitle>
                <Cpu size={20} />
                {t('linesTab.priorityOrder')}
                <CountBadge>{t('linesTab.total2', { totalLines })}</CountBadge>
              </ListCardTitle>
            </ListCardHeader>
            <CardContent>
              {lines.length === 0 ? (
                <EmptyState
                  icon={Cpu}
                  title={t('linesTab.noAvailable', { lines: terms.lower.lines })}
                  message={t('linesTab.addYourFirstUsingThe', { line: terms.lower.line })}
                />
              ) : (
                <LinePriorityList
                  lines={lines}
                  loading={loading}
                  onLineDeleted={handleLineDeleted}
                  onLineEdit={handleEditLine}
                  onPrioritySaved={handlePrioritySaved}
                  onError={handleError}
                  onClearMessages={clearMessages}
                  onLineChanged={refreshLines}
              />
              )}
            </CardContent>
          </ListCard>

          {/* Form Section */}
          <StickyFormCard>
            <FormHeader>
              <FormTitle>
                <Settings size={20} />
                {editingLine ? t('linesTab.edit', { line: terms.line }) : t('linesTab.addNew', { line: terms.line })}
              </FormTitle>
              {editingLine && (
                <FormCloseButton 
                  type="button"
                  onClick={handleCancelEdit}
                  title={t('linesTab.cancelEditing')}
                >
                  <X size={20} />
                </FormCloseButton>
              )}
            </FormHeader>
            <FormContent>
              <LineForm
                existingLine={editingLine}
                onLineAdded={handleLineAdded}
                onLineUpdated={handleLineUpdated}
                onError={handleError}
                onClearMessages={clearMessages}
              />
            </FormContent>
          </StickyFormCard>
        </FormListGrid>
      </DashboardSection>
    </>
  );
}

LinesTab.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string,
    permissions: PropTypes.array
  })
};

export default LinesTab;
