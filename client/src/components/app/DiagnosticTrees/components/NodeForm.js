// client/src/components/app/DiagnosticTrees/components/NodeForm.js
// Modal for creating/editing a single node in a diagnostic tree

import React, { useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { X, Plus, Trash2 } from 'lucide-react';
import { api } from '../../../../utils/apiClient';
import { useNotifications } from '../../../../hooks/useNotifications';
import {
  ModalBackground,
  ModalContent,
  ModalHeader,
  ModalTitle,
  CloseButton,
  Button,
  Input,
  Select,
  TextArea,
  FormGroup,
  InputLabel,
  HelperText,
  ModalFormActions,
  FormSection,
  FormSectionHeader,
  LoadingSpinner,
  IconActionButton
} from '../../common';
import i18n from '../../../../i18n';
import { errorMessage } from '../../../../i18n/errors';

// ==================== STYLED COMPONENTS ====================
const WideModalContent = styled(ModalContent)`
  max-width: 580px;
  width: 95%;
`;

const FormBody = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  overflow-y: auto;
  max-height: 70vh;
`;

const OptionRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const OptionInput = styled(Input)`
  flex: 1;
`;

const OptionSelect = styled(Select)`
  flex: 1;
`;



// ==================== CONSTANTS ====================
const NODE_TYPES = [
  { value: 'question', get label() { return i18n.t('docs:nodeForm.questionAskTheUserSomething'); } },
  { value: 'check', get label() { return i18n.t('docs:nodeForm.checkVerifyACondition'); } },
  { value: 'action', get label() { return i18n.t('docs:nodeForm.actionDoSomething'); } },
  { value: 'root_cause', get label() { return i18n.t('docs:nodeForm.rootCauseIdentifiedCause'); } },
  { value: 'info', get label() { return i18n.t('docs:nodeForm.infoAdditionalInformation'); } }
];

// ==================== COMPONENT ====================
function NodeForm({ treeId, node, parentNodeId, existingNodes, onSuccess, onClose }) {
  const { t } = useTranslation('docs');
  const { showNotification } = useNotifications();
  const isEditing = !!node;

  // Form state
  const [nodeType, setNodeType] = useState(node?.nodeType || 'question');
  const [label, setLabel] = useState(node?.label || '');
  const [notes, setNotes] = useState(node?.notes || '');
  const [options, setOptions] = useState(
    node?.options?.length > 0
      ? node.options.map(opt => ({ label: opt.label, targetNodeId: opt.targetNodeId || '' }))
      : []
  );
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});

  // ==================== OPTION HANDLERS ====================
  const addOption = useCallback(() => {
    setOptions(prev => [...prev, { label: '', targetNodeId: '' }]);
  }, []);

  const updateOption = useCallback((index, field, value) => {
    setOptions(prev => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  }, []);

  const removeOption = useCallback((index) => {
    setOptions(prev => prev.filter((_, i) => i !== index));
  }, []);

  // Filter nodes available as targets (exclude self and descendants for editing)
  const availableTargetNodes = existingNodes.filter(n => {
    if (isEditing && n.nodeId === node.nodeId) return false;
    return true;
  });

  // ==================== SUBMIT ====================
  const handleSubmit = async (e) => {
    e.preventDefault();

    // Validate
    const newErrors = {};
    if (!label.trim()) newErrors.label = t('nodeForm.labelIsRequired');
    if (!nodeType) newErrors.nodeType = t('nodeForm.nodeTypeIsRequired');

    // Validate options
    const validOptions = options.filter(opt => opt.label.trim());
    if (nodeType === 'question' && validOptions.length === 0) {
      newErrors.options = t('nodeForm.questionNodesShouldHaveAt');
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    try {
      setSaving(true);
      setErrors({});

      const payload = {
        nodeType,
        label: label.trim(),
        notes: notes.trim(),
        options: validOptions.map(opt => ({
          label: opt.label.trim(),
          targetNodeId: opt.targetNodeId || ''
        }))
      };

      if (isEditing) {
        // Update existing node
        await api.diagnosticTrees.updateNode(treeId, node.nodeId, payload);
        showNotification({ type: 'success', message: t('nodeForm.nodeUpdated') });
      } else {
        // Create new node
        payload.nodeId = `node_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        payload.parentId = parentNodeId || null;
        payload.order = existingNodes.filter(n => n.parentId === (parentNodeId || null)).length;
        await api.diagnosticTrees.addNode(treeId, payload);
        showNotification({ type: 'success', message: t('nodeForm.nodeAdded') });
      }

      onSuccess();
    } catch (error) {
      console.error('Save failed:', error);
      const message = errorMessage(error, 'docs:nodeForm.failedToSaveNode');
      showNotification({ type: 'error', message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackground onClick={onClose}>
      <WideModalContent onClick={(e) => e.stopPropagation()}>
        <ModalHeader>
          <ModalTitle>{isEditing ? t('nodeForm.editNode') : t('nodeForm.addNode')}</ModalTitle>
          <CloseButton onClick={onClose}><X size={18} /></CloseButton>
        </ModalHeader>

        <form onSubmit={handleSubmit}>
          <FormBody>
            <FormSection>
              <FormGroup>
                <InputLabel>{t('nodeForm.nodeType')}</InputLabel>
                <Select value={nodeType} onChange={(e) => setNodeType(e.target.value)}>
                  {NODE_TYPES.map(t => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </Select>
                {errors.nodeType && <HelperText $variant="error">{errors.nodeType}</HelperText>}
              </FormGroup>

              <FormGroup>
                <InputLabel>{t('nodeForm.label')}</InputLabel>
                <TextArea
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder={
                    nodeType === 'question' ? t('nodeForm.eGDoesTheFilm')
                    : nodeType === 'check' ? t('nodeForm.eGCheckTheFilm')
                    : nodeType === 'action' ? t('nodeForm.eGChangeTheFilm')
                    : nodeType === 'root_cause' ? t('nodeForm.eGMisalignedSpliceCausing')
                    : t('nodeForm.enterDescriptiveText')
                  }
                  rows={2}
                />
                {errors.label && <HelperText $variant="error">{errors.label}</HelperText>}
              </FormGroup>

              <FormGroup>
                <InputLabel>{t('nodeForm.notesOptional')}</InputLabel>
                <TextArea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t('nodeForm.engineerNotesTipsOrContext')}
                  rows={2}
                />
              </FormGroup>
            </FormSection>

            {/* Options section — primarily for question nodes but available for all */}
            <FormSection>
              <FormSectionHeader>{t('nodeForm.optionsBranches')}</FormSectionHeader>
              <HelperText style={{ marginBottom: '8px' }}>
                {nodeType === 'question'
                  ? t('nodeForm.addAnswerChoicesThatBranch')
                  : t('nodeForm.optionallyAddBranchingPathsFrom')}
              </HelperText>

              {options.map((opt, index) => (
                <OptionRow key={index}>
                  <OptionInput
                    value={opt.label}
                    onChange={(e) => updateOption(index, 'label', e.target.value)}
                    placeholder={t('nodeForm.optionLabelEGYes', { value: index + 1 })}
                  />
                  <OptionSelect
                    value={opt.targetNodeId}
                    onChange={(e) => updateOption(index, 'targetNodeId', e.target.value)}
                  >
                    <option value="">{t('nodeForm.noTargetLinkLater')}</option>
                    {availableTargetNodes.map(n => (
                      <option key={n.nodeId} value={n.nodeId}>
                        {n.label.length > 40 ? n.label.slice(0, 40) + '...' : n.label}
                      </option>
                    ))}
                  </OptionSelect>
                  <IconActionButton $variant="danger" $size="sm" type="button" onClick={() => removeOption(index)} title={t('nodeForm.removeOption')}>
                    <Trash2 size={14} />
                  </IconActionButton>
                </OptionRow>
              ))}

              {errors.options && <HelperText $variant="error">{errors.options}</HelperText>}

              <Button $variant="dashed" $size="sm" type="button" onClick={addOption}>
                <Plus size={13} />
               {t('nodeForm.addOption')}
              </Button>
            </FormSection>
          </FormBody>

          <ModalFormActions>
            <Button type="button" $variant="secondary" onClick={onClose}>{t('nodeForm.cancel')}</Button>
            <Button type="submit" $variant="primary" disabled={saving}>
              {saving ? <LoadingSpinner /> : (isEditing ? t('nodeForm.update') : t('nodeForm.addNode'))}
            </Button>
          </ModalFormActions>
        </form>
      </WideModalContent>
    </ModalBackground>
  );
}

NodeForm.propTypes = {
  treeId: PropTypes.string.isRequired,
  node: PropTypes.object,
  parentNodeId: PropTypes.string,
  existingNodes: PropTypes.array.isRequired,
  onSuccess: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired
};

export default NodeForm;
