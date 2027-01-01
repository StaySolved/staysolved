// client/src/components/app/LineManagement/components/LinePriorityList.js

import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { api, ApiError } from '../../../../utils/apiClient';
import { usePlantTerms, useLocalName } from '../../../../hooks';
import { useNotifications } from '../../../../hooks/useNotifications';
import { errorMessage as errorMessageFor } from '../../../../i18n/errors';
import { mixins } from '../../../../styles/app/theme';
import {
  Button,
  IconActionButton,
  LoadingSpinner,
  EmptyState,
  ConfirmationModal,
  SecondaryText,
  Spin,
  useConfirm
} from '../../common';
import RetiredLines from './RetiredLines';
import { 
  GripVertical, 
  Trash2, 
  Save, 
  RotateCcw, 
  AlertTriangle,
  RefreshCw,
  Edit3,
  Cpu,
  Archive
} from 'lucide-react';

// Container
const Container = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
`;

// Table structure
const Table = styled.div`
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  overflow: hidden;
`;

const TableHeader = styled.div`
  display: grid;
  grid-template-columns: 40px 60px 1fr 60px 60px 60px;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    display: none;
  }
`;

const Row = styled.div`
  display: grid;
  grid-template-columns: 40px 60px 1fr 60px 60px 60px;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[3]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  align-items: center;
  transition: background-color ${({ theme }) => theme.transitions.base};
  cursor: ${({ $isDragging }) => $isDragging ? 'grabbing' : 'grab'};
  background-color: ${({ theme, $isDragging }) => 
    $isDragging ? theme.colors.primary.main + '10' : 'transparent'};
  
  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.dark};
  }
  
  &:last-child {
    border-bottom: none;
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    display: flex;
    flex-direction: column;
    gap: ${({ theme }) => theme.spacing[2]};
    align-items: stretch;
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

// Mobile row layout
const MobileRowContent = styled.div`
  display: none;
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
  }
`;

const MobileRowLeft = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const MobileRowRight = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

// Position badge with priority colors
const PositionBadge = styled.div`
  background-color: ${({ theme, $level }) => {
    switch ($level) {
      case 'critical': return theme.colors.status.error;
      case 'high': return theme.colors.status.warning;
      case 'medium': return theme.colors.primary.main;
      default: return theme.colors.neutral.fill.main;
    }
  }};
  color: ${({ theme }) => theme.colors.neutral.white};
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  flex-shrink: 0;
`;

const LineName = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const DragHandle = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  cursor: grab;
  display: flex;
  align-items: center;
  justify-content: center;
  
  &:active {
    cursor: grabbing;
  }
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    display: none;
  }
`;

// Actions container at bottom
const ActionsContainer = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-top: ${({ theme }) => theme.spacing[3]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  
  flex-direction: column;
  align-items: stretch;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: row;
    align-items: center;
  }
`;

const ButtonGroup = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  width: 100%;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: auto;
  }
  
  & > button {
    flex: 1;
    
    @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
      flex: initial;
    }
  }
`;

const ChangesIndicator = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  color: ${({ theme }) => theme.colors.status.warning};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    justify-content: center;
  }
`;

// Desktop-only elements
const DesktopOnly = styled.div`
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    display: none;
  }
`;

function LinePriorityList({ 
  lines: everyLine, 
  loading = false, 
  onLineDeleted = () => {}, 
  onLineEdit = () => {},
  onLineChanged = () => {},
  onPrioritySaved = () => {}, 
  onError = () => {}, 
  onClearMessages = () => {} 
}) {
  const { t } = useTranslation('assets');
  const [priorityValues, setPriorityValues] = useState({});
  const terms = usePlantTerms();
  const [hasChanges, setHasChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [draggedItem, setDraggedItem] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const originalOrderRef = useRef([]);
  const localName = useLocalName();
  const confirm = useConfirm();
  const { showNotification } = useNotifications();
  const [retiring, setRetiring] = useState(false);

  // The order is of the lines in use; the retired ones are listed under them
  const lines = useMemo(() => everyLine.filter(line => !line.switchedOffAt), [everyLine]);
  const retiredLines = useMemo(() => everyLine.filter(line => line.switchedOffAt), [everyLine]);

  // Retire a line, or bring one back: it leaves or rejoins the board and the lists people pick from
  const setRetired = useCallback(async (line, retired) => {
    if (retired && !(await confirm({
      title: t('linePriorityList.retireTitle', { line: terms.lower.line }),
      message: t('linePriorityList.retireMessage'),
      itemName: line.name,
      variant: 'warning',
      confirmText: t('linePriorityList.retire')
    }))) return;
    setRetiring(true);
    try {
      await (retired ? api.lines.retire(line._id) : api.lines.bringBack(line._id));
      showNotification({ type: 'success', message: t(retired ? 'linePriorityList.retiredDone' : 'linePriorityList.broughtBack', { lineName: line.name }) });
      onLineChanged();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessageFor(err, retired ? 'assets:linePriorityList.retireFailed' : 'assets:linePriorityList.bringBackFailed') });
    } finally {
      setRetiring(false);
    }
  }, [confirm, showNotification, onLineChanged, terms, t]);

  // Initialize priority values from lines
  useEffect(() => {
    if (lines.length > 0) {
      // Sort: lines with adminRank first (by rank), then unranked (by name)
      const sorted = [...lines].sort((a, b) => {
        if (a.adminRank && b.adminRank) return a.adminRank - b.adminRank;
        if (a.adminRank && !b.adminRank) return -1;
        if (!a.adminRank && b.adminRank) return 1;
        return (a.name || '').localeCompare(b.name || '');
      });

      // Assign sequential positions 1..N
      const initialValues = {};
      sorted.forEach((line, index) => {
        initialValues[line._id] = index + 1;
      });
      setPriorityValues(initialValues);
      originalOrderRef.current = { ...initialValues };
      setHasChanges(false);
    }
  }, [lines]);

  // Drag and drop handlers
  const handleDragStart = useCallback((e, lineId) => {
    setDraggedItem(lineId);
  }, []);

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
  }, []);

  const handleDrop = useCallback((e, targetLineId) => {
    if (!draggedItem) return;
    e.preventDefault();
    
    const draggedPosition = parseInt(priorityValues[draggedItem]);
    const targetPosition = parseInt(priorityValues[targetLineId]);
    
    if (draggedPosition !== targetPosition) {
      setPriorityValues(prev => {
        const newValues = { ...prev };
        newValues[draggedItem] = targetPosition;
        
        if (draggedPosition < targetPosition) {
          Object.entries(prev).forEach(([lineId, position]) => {
            const pos = parseInt(position);
            if (lineId !== draggedItem && pos > draggedPosition && pos <= targetPosition) {
              newValues[lineId] = pos - 1;
            }
          });
        } else {
          Object.entries(prev).forEach(([lineId, position]) => {
            const pos = parseInt(position);
            if (lineId !== draggedItem && pos >= targetPosition && pos < draggedPosition) {
              newValues[lineId] = pos + 1;
            }
          });
        }
        
        return newValues;
      });
      setHasChanges(true);
    }
    
    setDraggedItem(null);
  }, [draggedItem, priorityValues]);

  // Delete handler
  const handleDeleteLine = useCallback((lineId, lineName) => {
    setConfirmDialog({
      title: t('linePriorityList.delete', { line: terms.line }),
      message: t('linePriorityList.areYouSureYouWant', { line: terms.lower.line }),
      itemName: lineName,
      warningMessage: t('linePriorityList.thisWillRemoveTheFrom', { line: terms.lower.line }),
      variant: 'danger',
      confirmText: t('linePriorityList.delete2'),
      onConfirm: async () => {
        setConfirmDialog(null);
        onClearMessages?.();

        try {
          await api.lines.delete(lineId);

          setPriorityValues(prev => {
            const newValues = { ...prev };
            delete newValues[lineId];

            const remainingLines = Object.entries(newValues)
              .sort(([,a], [,b]) => parseInt(a) - parseInt(b))
              .reduce((acc, [id], index) => {
                acc[id] = index + 1;
                return acc;
              }, {});

            originalOrderRef.current = { ...remainingLines };
            return remainingLines;
          });

          setHasChanges(false);
          onLineDeleted?.(lineId, lineName);

        } catch (err) {
          console.error('Error deleting machine:', err);
          const errorMessage = err instanceof ApiError
            ? err.message
            : t('linePriorityList.errorDeletingPleaseTryAgain', { line: terms.lower.line });
          onError?.(errorMessage);
        }
      }
    });
  }, [onLineDeleted, onError, onClearMessages, terms, t]);

  // Save priority order
  const savePriorityOrder = useCallback(async () => {
    onClearMessages?.();
    setIsSaving(true);

    try {
      // The plant's order is a number on each line
      const order = Object.entries(priorityValues).map(([lineId, position]) => ({
        lineId,
        position: parseInt(position, 10)
      }));

      await api.lines.setOrder(order);

      setHasChanges(false);
      originalOrderRef.current = { ...priorityValues };
      onPrioritySaved?.();

    } catch (err) {
      console.error('Error saving priority order:', err);
      const errorMessage = err instanceof ApiError 
        ? err.message 
        : t('linePriorityList.failedToSavePriorityOrder');
      onError?.(errorMessage);
    } finally {
      setIsSaving(false);
    }
  }, [priorityValues, onPrioritySaved, onError, onClearMessages, t]);

  // Reset order
  const resetOrder = useCallback(() => {
    setPriorityValues({ ...originalOrderRef.current });
    setHasChanges(false);
  }, []);

  // Get priority level for visual indicator
  const getPriorityLevel = useCallback((position, total) => {
    const percentage = position / total;
    if (percentage <= 0.25) return 'critical';
    if (percentage <= 0.5) return 'high';
    if (percentage <= 0.75) return 'medium';
    return 'normal';
  }, []);

  // Under a line's name: its kind and the area it is in, where the plant has them
  const whereOf = line => [line.kind && localName(line.kind, 'name'), line.area && localName(line.area, 'name')].filter(Boolean).join(' · ');

  // Sort lines by priority
  const sortedLines = [...lines].sort((a, b) => {
    const posA = parseInt(priorityValues[a._id]) || 999;
    const posB = parseInt(priorityValues[b._id]) || 999;
    return posA - posB;
  });

  // Loading state
  if (loading) {
    return <LoadingSpinner message={t('linePriorityList.loading', { lines: terms.lower.lines })} />;
  }

  // Empty state
  if (everyLine.length === 0) {
    return (
      <EmptyState
        icon={Cpu}
        title={t('linePriorityList.noAvailable', { lines: terms.lower.lines })}
        message={t('linePriorityList.addYourFirstUsingThe', { line: terms.lower.line })}
      />
    );
  }

  return (
    <>
    <Container>
      {lines.length > 0 && (
      <Table>
        <TableHeader>
          <div></div>
          <div>#</div>
          <div>{terms.line}</div>
          <div>{t('linePriorityList.edit')}</div>
          <div>{t('linePriorityList.retire')}</div>
          <div>{t('linePriorityList.delete2')}</div>
        </TableHeader>

        {sortedLines.map((line, currentIndex) => {
          const currentPosition = currentIndex + 1;
          const priorityLevel = getPriorityLevel(currentPosition, sortedLines.length);
          const isDragging = draggedItem === line._id;

          return (
            <Row 
              key={line._id}
              $isDragging={isDragging}
              draggable
              onDragStart={(e) => handleDragStart(e, line._id)}
              onDragOver={handleDragOver}
              onDrop={(e) => handleDrop(e, line._id)}
            >
              {/* Desktop Layout */}
              <DesktopOnly>
                <DragHandle>
                  <GripVertical size={16} />
                </DragHandle>
              </DesktopOnly>
              
              <DesktopOnly>
                <PositionBadge $level={priorityLevel}>
                  {currentPosition}
                </PositionBadge>
              </DesktopOnly>
              
              <DesktopOnly>
                <LineName>{line.name}</LineName>
                {whereOf(line) && <SecondaryText>{whereOf(line)}</SecondaryText>}
              </DesktopOnly>
              
              <DesktopOnly>
                <IconActionButton
                  onClick={() => onLineEdit(line)}
                  title={t('linePriorityList.edit2', { lineName: line.name })}
                >
                  <Edit3 size={16} />
                </IconActionButton>
              </DesktopOnly>

              <DesktopOnly>
                <IconActionButton
                  onClick={() => setRetired(line, true)}
                  disabled={retiring}
                  title={t('linePriorityList.retire2', { lineName: line.name })}
                >
                  <Archive size={16} />
                </IconActionButton>
              </DesktopOnly>
              
              <DesktopOnly>
                <IconActionButton
                  $variant="danger"
                  onClick={() => handleDeleteLine(line._id, line.name)}
                  title={t('linePriorityList.delete3', { lineName: line.name })}
                >
                  <Trash2 size={16} />
                </IconActionButton>
              </DesktopOnly>

              {/* Mobile Layout */}
              <MobileRowContent>
                <MobileRowLeft>
                  <PositionBadge $level={priorityLevel}>
                    {currentPosition}
                  </PositionBadge>
                  <div>
                    <LineName>{line.name}</LineName>
                    {whereOf(line) && <SecondaryText>{whereOf(line)}</SecondaryText>}
                  </div>
                </MobileRowLeft>
                <MobileRowRight>
                  <IconActionButton
                    onClick={() => onLineEdit(line)}
                    title={t('linePriorityList.edit2', { lineName: line.name })}
                  >
                    <Edit3 size={16} />
                  </IconActionButton>
                  <IconActionButton
                    onClick={() => setRetired(line, true)}
                    disabled={retiring}
                    title={t('linePriorityList.retire2', { lineName: line.name })}
                  >
                    <Archive size={16} />
                  </IconActionButton>
                  <IconActionButton
                    $variant="danger"
                    onClick={() => handleDeleteLine(line._id, line.name)}
                    title={t('linePriorityList.delete3', { lineName: line.name })}
                  >
                    <Trash2 size={16} />
                  </IconActionButton>
                </MobileRowRight>
              </MobileRowContent>
            </Row>
          );
        })}
      </Table>
      )}

      <RetiredLines lines={retiredLines} onBringBack={line => setRetired(line, false)} busy={retiring} />

      {/* Save/Reset Actions */}
      {hasChanges && (
        <ActionsContainer>
          <ChangesIndicator>
            <AlertTriangle size={16} />
            {isSaving ? t('linePriorityList.savingChanges') : t('linePriorityList.youHaveUnsavedChanges')}
          </ChangesIndicator>
          
          <ButtonGroup>
            <Button $size="sm"
              onClick={resetOrder}
              disabled={!hasChanges || isSaving}
              $variant="secondary"
            >
              <RotateCcw size={16} />
              {t('linePriorityList.reset')}
            </Button>
            
            <Button $size="sm"
              onClick={savePriorityOrder}
              disabled={!hasChanges || isSaving}
              $variant="primary"
            >
              {isSaving ? (
                <>
                  <Spin><RefreshCw size={16} /></Spin>
                  {t('linePriorityList.saving')}
                </>
              ) : (
                <>
                  <Save size={16} />
                  {t('linePriorityList.saveOrder')}
                </>
              )}
            </Button>
          </ButtonGroup>
        </ActionsContainer>
      )}
    </Container>

    <ConfirmationModal
      isOpen={!!confirmDialog}
      onClose={() => setConfirmDialog(null)}
      onConfirm={confirmDialog?.onConfirm || (() => {})}
      title={confirmDialog?.title || t('linePriorityList.confirm')}
      message={confirmDialog?.message || t('linePriorityList.areYouSure')}
      itemName={confirmDialog?.itemName}
      warningMessage={confirmDialog?.warningMessage}
      variant={confirmDialog?.variant || 'danger'}
      confirmText={confirmDialog?.confirmText || t('linePriorityList.confirm')}
    />
    </>
  );
}

LinePriorityList.propTypes = {
  lines: PropTypes.arrayOf(
    PropTypes.shape({
      _id: PropTypes.string.isRequired,
      name: PropTypes.string.isRequired,
      adminRank: PropTypes.number,
      // Its kind (a type of the plant's tree) and the area it is in
      kind: PropTypes.shape({ name: PropTypes.string }),
      area: PropTypes.shape({ name: PropTypes.string }),
      // Set when the line is retired
      switchedOffAt: PropTypes.string
    })
  ).isRequired,
  loading: PropTypes.bool,
  onLineDeleted: PropTypes.func,
  onLineEdit: PropTypes.func,
  // After a line was retired or brought back
  onLineChanged: PropTypes.func,
  onPrioritySaved: PropTypes.func,
  onError: PropTypes.func,
  onClearMessages: PropTypes.func,
};

export default React.memo(LinePriorityList);
