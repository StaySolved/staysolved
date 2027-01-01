// client/src/components/app/AssetManagement/tabs/ToolingWhere.js
// Where a tooling is, and the buttons that change it. In a line: "In Press 1", and "Take
// out". Out of any line: where the plant says it is (on the rack, in repair, at a vendor),
// a note and the date it is due back, with "Put in a line" and "Change". Where it sits in
// the plant's tree says whether it is installed, so the two can never disagree.

import React, { useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { LogIn, LogOut, X } from 'lucide-react';
import { api } from '../../../../utils/apiClient';
import { usePlantTerms, useLocalName } from '../../../../hooks';
import { useNotifications } from '../../../../hooks/useNotifications';
import { errorMessage } from '../../../../i18n/errors';
import { formatDay } from '../../../../i18n/format';
import {
  Badge,
  Button,
  CloseButton,
  FormGroup,
  HelperText,
  InputLabel,
  ModalBackground,
  ModalContent,
  ModalFormActions,
  ModalHeader,
  ModalTitle,
  SecondaryText,
  Select
} from '../../common';
import { AwayWindow } from '../shared';

const Where = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const NarrowContent = styled(ModalContent)`
  max-width: 460px;
`;

function ToolingWhere({ tooling, lines, statuses, canManage, onChanged }) {
  const { t } = useTranslation('assets');
  const terms = usePlantTerms();
  const localName = useLocalName();
  const { showNotification } = useNotifications();
  // The window that is open (none, 'in' or 'out') and the line picked in it
  const [state, setState] = useState({ open: null, lineId: '', busy: false });

  const retired = Boolean(tooling.switchedOffAt);
  const away = tooling.away || {};

  const openIn = () => {
    // The lines it fits come first; it can go in any
    const fits = (tooling.associatedLines || [])[0];
    setState(prev => ({ ...prev, open: 'in', lineId: fits?._id || lines[0]?._id || '' }));
  };
  const openOut = () => setState(prev => ({ ...prev, open: 'out' }));
  const close = useCallback(() => setState(prev => ({ ...prev, open: null, busy: false })), []);

  // Runs one of the two changes, says what happened and closes the window; true when saved
  const run = async (change, done) => {
    try {
      await change();
      showNotification({ type: 'success', message: done });
      close();
      onChanged();
      return true;
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'assets:toolingWhere.failed') });
      return false;
    }
  };

  const putIn = async (event) => {
    event.preventDefault();
    setState(prev => ({ ...prev, busy: true }));
    const saved = await run(
      () => api.toolings.install(tooling._id, state.lineId),
      t('toolingWhere.putIn', { name: tooling.name, line: localName(lines.find(line => line._id === state.lineId), 'name') })
    );
    if (!saved) setState(prev => ({ ...prev, busy: false }));
  };
  const takeOut = where => run(() => api.toolings.takeOut(tooling._id, where), t('toolingWhere.saved', { name: tooling.name }));

  const fitsFirst = [...lines].sort((a, b) => {
    const fits = line => (tooling.associatedLines || []).some(x => x._id === line._id);
    return Number(fits(b)) - Number(fits(a)) || a.name.localeCompare(b.name, undefined, { numeric: true });
  });

  return (
    <Where>
      {retired && <Badge $variant="neutral">{t('toolingWhere.retired')}</Badge>}
      {!retired && tooling.installedIn && (
        <>
          <Badge $variant="success">{t('toolingWhere.inLine', { line: localName(tooling.installedIn, 'name') })}</Badge>
          {canManage && (
            <Button type="button" $size="sm" $variant="secondary" onClick={openOut}>
              <LogOut size={14} />
              {t('toolingWhere.takeOut')}
            </Button>
          )}
        </>
      )}
      {!retired && !tooling.installedIn && (
        <>
          <span>
            {away.status ? localName(away.status, 'name') : t('toolingWhere.out')}
            {(away.note || away.dueBack) && (
              <SecondaryText as="div">
                {[away.note, away.dueBack && t('toolingWhere.dueBackOn', { date: formatDay(away.dueBack, 'date') })].filter(Boolean).join(' · ')}
              </SecondaryText>
            )}
          </span>
          {canManage && lines.length > 0 && (
            <Button type="button" $size="sm" $variant="secondary" onClick={openIn}>
              <LogIn size={14} />
              {t('toolingWhere.putInALine', { line: terms.lower.line })}
            </Button>
          )}
          {canManage && (
            <Button type="button" $size="sm" $variant="ghost" onClick={openOut}>
              {t('toolingWhere.change')}
            </Button>
          )}
        </>
      )}

      {state.open === 'out' && (
        <AwayWindow
          title={t(tooling.installedIn ? 'toolingWhere.takeOutTitle' : 'toolingWhere.whereTitle', { name: tooling.name })}
          statuses={statuses}
          away={away}
          saveLabel={t(tooling.installedIn ? 'toolingWhere.takeOut' : 'toolingWhere.save')}
          onSave={takeOut}
          onClose={close}
        />
      )}

      {state.open === 'in' && (
        <ModalBackground onClick={close}>
          {/* A click inside the window is not a click on the backdrop */}
          <NarrowContent onClick={event => event.stopPropagation()}>
            <ModalHeader>
              <ModalTitle>{t('toolingWhere.putInTitle', { name: tooling.name, line: terms.lower.line })}</ModalTitle>
              <CloseButton onClick={close}><X size={20} /></CloseButton>
            </ModalHeader>
            <form onSubmit={putIn}>
              <FormGroup>
                <InputLabel htmlFor="tooling-line">{terms.line}</InputLabel>
                <Select id="tooling-line" value={state.lineId} onChange={event => setState(prev => ({ ...prev, lineId: event.target.value }))} disabled={state.busy}>
                  {fitsFirst.map(line => <option key={line._id} value={line._id}>{localName(line, 'name')}</option>)}
                </Select>
                <HelperText>{t('toolingWhere.putInHelp', { line: terms.lower.line })}</HelperText>
              </FormGroup>
              <ModalFormActions>
                <Button type="button" $variant="ghost" onClick={close} disabled={state.busy}>{t('toolingWhere.cancel')}</Button>
                <Button type="submit" $variant="primary" disabled={state.busy || !state.lineId}>{t('toolingWhere.putInALine', { line: terms.lower.line })}</Button>
              </ModalFormActions>
            </form>
          </NarrowContent>
        </ModalBackground>
      )}
    </Where>
  );
}

ToolingWhere.propTypes = {
  tooling: PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    // The lines it fits
    associatedLines: PropTypes.array,
    // The line it is in now, or null
    installedIn: PropTypes.shape({ _id: PropTypes.string, name: PropTypes.string }),
    // Where it is while it is out: a status of the plant's, a note, the date it is due back
    away: PropTypes.shape({ status: PropTypes.object, note: PropTypes.string, dueBack: PropTypes.string }),
    switchedOffAt: PropTypes.string
  }).isRequired,
  lines: PropTypes.array.isRequired,
  statuses: PropTypes.array.isRequired,
  canManage: PropTypes.bool,
  // After it was put in a line, taken out, or its whereabouts changed
  onChanged: PropTypes.func.isRequired
};

export default ToolingWhere;
