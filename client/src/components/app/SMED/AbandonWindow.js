// client/src/components/app/SMED/AbandonWindow.js
// Giving up a changeover that was started: it asks why, and says that nothing changes on
// the line. (One that has not started is cancelled instead.)

import React, { useState } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

import Modal from '../common/Modal/Modal';
import { usePlantTerms } from '../../../hooks';
import { Button, FormGroup, HelperText, Input, InputLabel, ModalFormActions } from '../common';

const NarrowContent = styled(Modal.Content)`
  max-width: 460px;
`;

function AbandonWindow({ changeoverId, onAbandon, onClose }) {
  const { t } = useTranslation('smed');
  const terms = usePlantTerms();
  const [state, setState] = useState({ reason: '', busy: false });

  const send = async (event) => {
    event.preventDefault();
    setState(prev => ({ ...prev, busy: true }));
    if (await onAbandon(state.reason.trim())) onClose();
    else setState(prev => ({ ...prev, busy: false }));
  };

  return (
    <Modal.Background onClick={onClose}>
      {/* A click inside the window is not a click on the backdrop */}
      <NarrowContent onClick={event => event.stopPropagation()}>
        <Modal.Header>
          <Modal.Title>{t('abandon.title', { id: changeoverId })}</Modal.Title>
          <Modal.CloseButton onClick={onClose}>×</Modal.CloseButton>
        </Modal.Header>
        <form onSubmit={send}>
          <FormGroup>
            <InputLabel htmlFor="abandon-reason">{t('abandon.reason')}</InputLabel>
            <Input id="abandon-reason" value={state.reason} onChange={event => setState(prev => ({ ...prev, reason: event.target.value }))} maxLength={300} disabled={state.busy} />
            <HelperText>{t('abandon.help', { line: terms.lower.line })}</HelperText>
          </FormGroup>
          <ModalFormActions>
            <Button type="button" $variant="ghost" onClick={onClose} disabled={state.busy}>{t('abandon.keep')}</Button>
            <Button type="submit" $variant="danger" disabled={state.busy || !state.reason.trim()}>{t('abandon.abandon')}</Button>
          </ModalFormActions>
        </form>
      </NarrowContent>
    </Modal.Background>
  );
}

AbandonWindow.propTypes = {
  changeoverId: PropTypes.string.isRequired,
  // (reason) => Promise<boolean>: true when it was saved
  onAbandon: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired
};

export default AbandonWindow;
