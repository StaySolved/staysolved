// client/src/components/app/common/Language/EditNamesModal.js
// A small window to give one of the plant's things its names in other languages,
// for lists edited row by row (root causes, actions, deferral reasons).

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { errorMessage } from '../../../../i18n/errors';

// 7. Common components
import Modal from '../Modal/Modal';
import Button from '../Button/Button';
import { ErrorMessage } from '../Typography/Typography';
import { ModalFormContent, ModalFormActions } from '../Form/ModalFormComponents';
import TranslatedNamesFields from './TranslatedNamesFields';

/**
 * @param {Object} props
 * @param {Object|null} props.item - the thing being named ({ label, names }); null closes the window
 * @param {string} props.nameField - its own name's field, e.g. 'label'
 * @param {Function} props.onSave - async, called with the names object
 * @param {Function} props.onClose
 */
function EditNamesModal({ item, nameField, onSave, onClose }) {
  const { t } = useTranslation();
  const [state, setState] = useState({ names: {}, saving: false, error: '' });

  useEffect(() => {
    setState({ names: item?.names || {}, saving: false, error: '' });
  }, [item]);

  if (!item) return null;

  const save = async () => {
    setState(prev => ({ ...prev, saving: true, error: '' }));
    try {
      await onSave(state.names);
      onClose();
    } catch (err) {
      setState(prev => ({ ...prev, saving: false, error: errorMessage(err) }));
    }
  };

  return (
    <Modal.Background onClick={onClose}>
      <Modal.Content onClick={e => e.stopPropagation()}>
        <Modal.Header>
          <Modal.Title>{item[nameField]}</Modal.Title>
          <Modal.CloseButton onClick={onClose}>×</Modal.CloseButton>
        </Modal.Header>
        <ModalFormContent>
          {state.error && <ErrorMessage>{state.error}</ErrorMessage>}
          <TranslatedNamesFields
            value={state.names}
            onChange={names => setState(prev => ({ ...prev, names }))}
            idPrefix={`edit-${item._id}`}
            disabled={state.saving}
          />
          <ModalFormActions>
            <Button $variant="secondary" onClick={onClose} disabled={state.saving}>{t('actions.cancel')}</Button>
            <Button onClick={save} disabled={state.saving}>{state.saving ? t('actions.saving') : t('actions.save')}</Button>
          </ModalFormActions>
        </ModalFormContent>
      </Modal.Content>
    </Modal.Background>
  );
}

EditNamesModal.propTypes = {
  item: PropTypes.object,
  nameField: PropTypes.string.isRequired,
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired
};

export default EditNamesModal;
