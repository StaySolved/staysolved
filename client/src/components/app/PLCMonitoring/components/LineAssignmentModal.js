// client/src/components/app/PLCMonitoring/components/LineAssignmentModal.js
// Line Assignment Modal - Assign signals to lines

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

import { Loader, Save, Link2 } from 'lucide-react';

import { api } from '../../../../utils/apiClient';
import { usePlantTerms } from '../../../../hooks';
import { mixins } from '../../../../styles/app/theme';

import Modal from '../../common/Modal/Modal';
import {
  Button,
  ButtonGroup,
  ErrorMessage,
  LoadingSpinner,
  EmptyState,
  Spin
} from '../../common';

// ==================== STYLED COMPONENTS ====================

const SignalInfo = styled.div`
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const SignalName = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

const SignalMeta = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const LineGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: ${({ theme }) => theme.spacing[2]};
  max-height: 350px;
  overflow-y: auto;
  padding: ${({ theme }) => theme.spacing[1]};
`;

const LineCheckbox = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border: 1px solid ${({ theme, $isChecked }) => 
    $isChecked ? theme.colors.primary.main : theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme, $isChecked }) => 
    $isChecked ? theme.colors.primary.main + '10' : theme.colors.neutral.background.light};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.fast};

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary.main};
    background: ${({ theme }) => theme.colors.primary.main + '05'};
  }

  input {
    margin: 0;
    accent-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

const LineName = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const SelectionInfo = styled.div`
  ${mixins.flexBetween};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const SelectionCount = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const SelectionActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const SelectButton = styled.button`
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border: none;
  background: none;
  color: ${({ theme }) => theme.colors.primary.text};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  cursor: pointer;
  text-decoration: underline;

  &:hover {
    color: ${({ theme }) => theme.colors.primary.textStrong};
  }
`;

// ==================== COMPONENT ====================

function LineAssignmentModal({ isOpen, onClose, onSuccess, signal }) {
  const { t } = useTranslation('plc');
  const terms = usePlantTerms();
  // State
  const [lines, setLines] = useState([]);
  const [selectedLines, setSelectedLines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Fetch lines on open
  useEffect(() => {
    if (!isOpen) return;
    
    const fetchLines = async () => {
      setLoading(true);
      setError('');
      try {
        const response = await api.lines.getAll({ fields: 'basic' });
        const activeLines = (response.data?.lines || response.lines || [])
          .filter(m => !m.deletedAt);
        setLines(activeLines);
        
        // Set initial selection from signal
        if (signal?.lines) {
          setSelectedLines(signal.lines.map(m => m._id || m));
        } else {
          setSelectedLines([]);
        }
      } catch (err) {
        setError(err.message || t('lineAssignmentModal.failedToLoad', { lines: terms.lower.lines }));
      } finally {
        setLoading(false);
      }
    };

    fetchLines();
  }, [isOpen, signal, terms, t]);

  // Handlers
  const handleLineToggle = useCallback((lineId) => {
    setSelectedLines(prev => {
      if (prev.includes(lineId)) {
        return prev.filter(id => id !== lineId);
      }
      return [...prev, lineId];
    });
  }, []);

  const handleSelectAll = useCallback(() => {
    setSelectedLines(lines.map(m => m._id));
  }, [lines]);

  const handleClearAll = useCallback(() => {
    setSelectedLines([]);
  }, []);

  const handleSubmit = useCallback(async () => {
    setError('');
    setSubmitting(true);

    try {
      await api.plc.signals.assignLines(signal._id, selectedLines);
      onSuccess?.(t('lineAssignmentModal.assignmentsUpdatedFor', { line: terms.line, name: signal.name }));
    } catch (err) {
      setError(err.message || t('lineAssignmentModal.failedToUpdateAssignments', { line: terms.lower.line }));
    } finally {
      setSubmitting(false);
    }
  }, [signal, selectedLines, onSuccess, terms, t]);

  if (!isOpen) return null;

  return (
    <Modal.Background onClick={onClose}>
      <Modal.Content onClick={e => e.stopPropagation()} style={{ maxWidth: '500px' }}>
        <Modal.Header>
          <Modal.Title>
            <Link2 size={20} style={{ marginRight: 8 }} />
            {t('lineAssignmentModal.assign', { lines: terms.lines })}
          </Modal.Title>
          <Modal.CloseButton onClick={onClose} />
        </Modal.Header>

        {/* Signal Info */}
        {signal && (
          <SignalInfo>
            <SignalName>{signal.name}</SignalName>
            <SignalMeta>
              {signal.nodeId} • {signal.gateway?.name || t('lineAssignmentModal.unknownGateway')}
            </SignalMeta>
          </SignalInfo>
        )}

        {error && <ErrorMessage>{error}</ErrorMessage>}

        {loading ? (
          <LoadingSpinner message={t('lineAssignmentModal.loading', { lines: terms.lower.lines })} />
        ) : lines.length === 0 ? (
          <EmptyState
            title={t('lineAssignmentModal.noAvailable', { lines: terms.lines })}
            message={t('lineAssignmentModal.thereAreNoActiveTo', { lines: terms.lower.lines })}
          />
        ) : (
          <>
            {/* Selection Info */}
            <SelectionInfo>
              <SelectionCount>
                {t('lineAssignmentModal.ofSelected', { count: selectedLines.length, total: lines.length, lines: terms.lower.lines })}
              </SelectionCount>
              <SelectionActions>
                <SelectButton onClick={handleSelectAll}>{t('lineAssignmentModal.selectAll')}</SelectButton>
                <SelectButton onClick={handleClearAll}>{t('lineAssignmentModal.clearAll')}</SelectButton>
              </SelectionActions>
            </SelectionInfo>

            {/* Line Grid */}
            <LineGrid>
              {lines.map(line => (
                <LineCheckbox 
                  key={line._id}
                  $isChecked={selectedLines.includes(line._id)}
                >
                  <input
                    type="checkbox"
                    checked={selectedLines.includes(line._id)}
                    onChange={() => handleLineToggle(line._id)}
                  />
                  <LineName>{line.name}</LineName>
                </LineCheckbox>
              ))}
            </LineGrid>
          </>
        )}

        {/* Actions */}
        <ButtonGroup style={{ marginTop: 24 }}>
          <Button $variant="secondary" onClick={onClose} disabled={submitting}>
            {t('lineAssignmentModal.cancel')}
          </Button>
          <Button $variant="primary" onClick={handleSubmit} disabled={submitting || loading}>
            {submitting ? (
              <>
                <Spin><Loader size={16} /></Spin>
                {t('lineAssignmentModal.saving')}
              </>
            ) : (
              <>
                <Save size={16} />
                {t('lineAssignmentModal.saveAssignments')}
              </>
            )}
          </Button>
        </ButtonGroup>
      </Modal.Content>
    </Modal.Background>
  );
}

LineAssignmentModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSuccess: PropTypes.func,
  signal: PropTypes.object
};

export default LineAssignmentModal;
