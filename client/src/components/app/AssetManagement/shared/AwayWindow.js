// client/src/components/app/AssetManagement/shared/AwayWindow.js
// The window that says where a thing is while it is out of its place: one of the plant's
// own statuses (on the rack, in repair, at a vendor), a note and the date it is due back.
// For a tooling taken out of its line, and for any asset that leaves (a motor out for
// rewind, a gauge at the lab). The page gives the title and saves what was typed.

import React, { useState } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { useLocalName } from '../../../../hooks';
import {
  Button,
  CloseButton,
  FormGroup,
  Input,
  InputLabel,
  ModalBackground,
  ModalContent,
  ModalFormActions,
  ModalHeader,
  ModalTitle,
  Select
} from '../../common';

const NarrowContent = styled(ModalContent)`
  max-width: 460px;
`;

/** The day a date-only value names, as a date field wants it (YYYY-MM-DD) */
const dayOf = value => (value ? String(value).slice(0, 10) : '');

function AwayWindow({ title, statuses, away = {}, saveLabel, onSave, onClose }) {
  const { t } = useTranslation('assets');
  const localName = useLocalName();
  const [state, setState] = useState({ statusId: away.status?._id || '', note: away.note || '', dueBack: dayOf(away.dueBack), busy: false });

  const save = async (event) => {
    event.preventDefault();
    setState(prev => ({ ...prev, busy: true }));
    // The page says what happened and closes the window; on a refusal it stays for another try
    const saved = await onSave({ statusId: state.statusId || null, note: state.note.trim(), dueBack: state.dueBack || null });
    if (!saved) setState(prev => ({ ...prev, busy: false }));
  };

  return (
    <ModalBackground onClick={onClose}>
      {/* A click inside the window is not a click on the backdrop */}
      <NarrowContent onClick={event => event.stopPropagation()}>
        <ModalHeader>
          <ModalTitle>{title}</ModalTitle>
          <CloseButton onClick={onClose}><X size={20} /></CloseButton>
        </ModalHeader>
        <form onSubmit={save}>
          <FormGroup>
            <InputLabel htmlFor="away-status">{t('toolingWhere.status')}</InputLabel>
            <Select id="away-status" value={state.statusId} onChange={event => setState(prev => ({ ...prev, statusId: event.target.value }))} disabled={state.busy}>
              <option value="">{t('toolingWhere.notSaid')}</option>
              {statuses.map(status => <option key={status._id} value={status._id}>{localName(status, 'name')}</option>)}
            </Select>
          </FormGroup>
          <FormGroup>
            <InputLabel htmlFor="away-note">{t('toolingWhere.note')}</InputLabel>
            <Input id="away-note" value={state.note} onChange={event => setState(prev => ({ ...prev, note: event.target.value }))} maxLength={200} disabled={state.busy} />
          </FormGroup>
          <FormGroup>
            <InputLabel htmlFor="away-due-back">{t('toolingWhere.dueBack')}</InputLabel>
            <Input id="away-due-back" type="date" value={state.dueBack} onChange={event => setState(prev => ({ ...prev, dueBack: event.target.value }))} disabled={state.busy} />
          </FormGroup>
          <ModalFormActions>
            <Button type="button" $variant="ghost" onClick={onClose} disabled={state.busy}>{t('toolingWhere.cancel')}</Button>
            <Button type="submit" $variant="primary" disabled={state.busy}>{saveLabel}</Button>
          </ModalFormActions>
        </form>
      </NarrowContent>
    </ModalBackground>
  );
}

AwayWindow.propTypes = {
  title: PropTypes.string.isRequired,
  // The plant's statuses for a thing that is out
  statuses: PropTypes.array.isRequired,
  // What is said about it now, to start from
  away: PropTypes.shape({ status: PropTypes.object, note: PropTypes.string, dueBack: PropTypes.string }),
  saveLabel: PropTypes.string.isRequired,
  // ({ statusId, note, dueBack }) => Promise<boolean>: true when it was saved
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired
};

export default AwayWindow;
