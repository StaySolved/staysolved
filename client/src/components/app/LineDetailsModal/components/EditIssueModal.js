// client/src/components/app/LineDetailsModal/components/EditIssueModal.js
// The small window that edits an issue from the line window: its problem, its comments
// and why it is being changed.

import React, { useState } from 'react';

import PropTypes from 'prop-types';

import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

import { useLocalName, useProblemName } from '../../../../hooks';

import {
  Button,
  ButtonGroup,
  FormGroup,
  InputLabel,
  TextArea,
  CustomInput,
  ModalSelect,
  RequiredIndicator,
  CharCount,
  ModalFormContent,
  ErrorMessage
} from '../../common';
import Modal from '../../common/Modal/Modal';

// Edit modal with constrained width
const EditModalContent = styled(Modal.Content)`
  max-width: 600px;
  width: 90vw;
`;

export function EditIssueModal({ issue, problems, error = null, isSubmitting, onSubmit, onClose }) {
  const { t } = useTranslation('issues');
  const localName = useLocalName();
  const problemName = useProblemName();
  const [form, setForm] = useState({
    description: issue.description,
    additionalComments: issue.additionalComments || '',
    editReason: ''
  });

  // The problem goes by id too: the server stores it, and the name only as a copy
  const save = () => onSubmit({
    ...form,
    problemId: problems.find(p => p.problemName === form.description)?._id
  });

  return (
    <Modal.Background onClick={onClose}>
      <EditModalContent onClick={e => e.stopPropagation()}>
        <Modal.Header>
          <Modal.Title>{t('edit.title')}</Modal.Title>
          <Modal.CloseButton onClick={onClose}>×</Modal.CloseButton>
        </Modal.Header>

        <ModalFormContent>
          {error && <ErrorMessage>{error}</ErrorMessage>}

          {/* One of the plant's problems, not free text */}
          <FormGroup>
            <InputLabel htmlFor="edit-problem">
              {t('edit.problem')} <RequiredIndicator>*</RequiredIndicator>
            </InputLabel>
            <ModalSelect
              id="edit-problem"
              value={form.description}
              onChange={(e) => setForm(prev => ({ ...prev, description: e.target.value }))}
              disabled={isSubmitting}
            >
              {!problems.some(p => p.problemName === form.description) && (
                <option value={form.description}>{problemName(form.description)}</option>
              )}
              {problems.map(p => (
                <option key={p._id || p.problemName} value={p.problemName}>{localName(p, 'problemName')}</option>
              ))}
            </ModalSelect>
          </FormGroup>

          <FormGroup>
            <InputLabel>{t('edit.comments')}</InputLabel>
            <TextArea
              value={form.additionalComments}
              onChange={(e) => setForm(prev => ({ ...prev, additionalComments: e.target.value.slice(0, 1000) }))}
              placeholder={t('edit.commentsPlaceholder')}
              disabled={isSubmitting}
              rows={3}
            />
            <CharCount $isNearLimit={form.additionalComments.length > 800}>
              {t('edit.characters', { count: form.additionalComments.length, max: 1000 })}
            </CharCount>
          </FormGroup>

          <FormGroup>
            <InputLabel>{t('edit.reason')}</InputLabel>
            <CustomInput
              value={form.editReason}
              onChange={(e) => setForm(prev => ({ ...prev, editReason: e.target.value.slice(0, 200) }))}
              placeholder={t('edit.reasonPlaceholder')}
              disabled={isSubmitting}
            />
            <CharCount $isNearLimit={form.editReason.length > 160}>
              {t('edit.characters', { count: form.editReason.length, max: 200 })}
            </CharCount>
          </FormGroup>

          <ButtonGroup>
            <Button 
              onClick={onClose} 
              $variant="secondary" 
              disabled={isSubmitting}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button 
              onClick={save}
              disabled={isSubmitting || !form.description.trim()}
            >
              {isSubmitting ? t('edit.updating') : t('edit.update')}
            </Button>
          </ButtonGroup>
        </ModalFormContent>
      </EditModalContent>
    </Modal.Background>
  );
}

EditIssueModal.propTypes = {
  issue: PropTypes.object.isRequired,
  // The plant's problem list
  problems: PropTypes.array.isRequired,
  error: PropTypes.string,
  isSubmitting: PropTypes.bool.isRequired,
  // Called with { description, problemId, additionalComments, editReason }
  onSubmit: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired
};

export default EditIssueModal;
