// client/src/components/app/LineDetailsModal/components/RunForm.js
// The window that starts a run, or plans what comes next: tick what the line makes (one
// product, several, or none), type a number (a job, a batch, a work order), or both. A job
// shop types a number and ticks nothing. A trial run is a tick: it puts the open run on
// hold, and a product that is still being introduced runs only as one. The same window
// corrects a run afterwards (onSave), with a reason.

import React, { useState } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Play, CalendarPlus } from 'lucide-react';
import Modal from '../../common/Modal/Modal';
import { useLocalName, usePlantTerms } from '../../../../hooks';
import { convertESTInputToUTC, formatUTCForESTInput } from '../../../../utils/timezone/timezoneUtils';
import RunFields, { trialOf } from '../../Runs/RunFields';
import {
  Button,
  FormGroup,
  HelperText,
  Input,
  InputLabel,
  ModalFormActions
} from '../../common';

const NarrowContent = styled(Modal.Content)`
  max-width: 480px;
`;

// When it started and when it ended, side by side where there is room
const TwoFields = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[3]};

  > * {
    flex: 1;
    min-width: 200px;
  }
`;

function RunForm({ line, products, hasOpenRun = false, openIsTrial = false, hasHeldRun = false, tooling = null, firstPiece = null, initial = { number: '', productIds: [] }, title = null, reason = false, onStart, onSave = null, onClose }) {
  // A correction can move when the run started and ended, in the plant's time
  const was = { started: formatUTCForESTInput(initial.startedAt), ended: formatUTCForESTInput(initial.endedAt) };
  const { t } = useTranslation('issues');
  const localName = useLocalName();
  const [state, setState] = useState({ number: initial.number || '', productIds: initial.productIds || [], trial: Boolean(initial.trial), reason: '', firstPieceReason: '', busy: false, ...was });
  const terms = usePlantTerms();
  // Where the plant asks why a run starts before the line's first piece is accepted
  const asksWhy = !onSave && Boolean(firstPiece);

  // A product that is still being introduced runs only as a trial run, and so does anything
  // run with a tooling that is still being introduced (Runs/RunFields.js)
  const { isTrial } = trialOf(products, state, !onSave ? tooling : null);
  // Whether it was a trial is said at the start, and corrected once the run has ended
  const asksTrial = !onSave || Boolean(initial.endedAt);
  const what = { number: state.number.trim(), productIds: state.productIds, ...(!onSave && isTrial && { trial: true }) };
  const saysSomething = Boolean(what.number || what.productIds.length);
  // What starting now does to the run that is open, said before it is done
  const whatStartingDoes = () => {
    if (isTrial && hasOpenRun && !openIsTrial) return t('run.trialHolds');
    if (!isTrial && hasHeldRun) return t('run.endsHeldToo');
    return hasOpenRun ? t('run.endsTheOpenOne') : null;
  };
  // Only a time that was changed is sent: the others stay as they are, to the second
  const times = {
    ...(state.started && state.started !== was.started && { startedAt: convertESTInputToUTC(state.started) }),
    ...(state.ended && state.ended !== was.ended && { endedAt: convertESTInputToUTC(state.ended) })
  };

  // Runs the page's call; the window closes when it was saved and stays for another try when not
  const send = async (call) => {
    setState(prev => ({ ...prev, busy: true }));
    if (await call()) onClose();
    else setState(prev => ({ ...prev, busy: false }));
  };

  return (
    <Modal.Background onClick={onClose}>
      {/* A click inside the window is not a click on the backdrop */}
      <NarrowContent onClick={event => event.stopPropagation()}>
        <Modal.Header>
          <Modal.Title>{title || t('run.formTitle', { line: localName(line, 'name') })}</Modal.Title>
          <Modal.CloseButton onClick={onClose}>×</Modal.CloseButton>
        </Modal.Header>

        <RunFields
          products={products}
          value={state}
          onChange={said => setState(prev => ({ ...prev, ...said }))}
          disabled={state.busy}
          asksTrial={asksTrial}
          tooling={!onSave ? tooling : null}
        />

        {reason && was.started && (
          <TwoFields>
            <FormGroup>
              <InputLabel htmlFor="run-started">{t('run.startedAt')}</InputLabel>
              <Input id="run-started" type="datetime-local" value={state.started} onChange={event => setState(prev => ({ ...prev, started: event.target.value }))} disabled={state.busy} />
            </FormGroup>
            {was.ended && (
              <FormGroup>
                <InputLabel htmlFor="run-ended">{t('run.endedAt')}</InputLabel>
                <Input id="run-ended" type="datetime-local" value={state.ended} onChange={event => setState(prev => ({ ...prev, ended: event.target.value }))} disabled={state.busy} />
              </FormGroup>
            )}
          </TwoFields>
        )}

        {reason && (
          <FormGroup>
            <InputLabel htmlFor="run-reason">{t('run.reason')}</InputLabel>
            <Input id="run-reason" value={state.reason} onChange={event => setState(prev => ({ ...prev, reason: event.target.value }))} maxLength={300} disabled={state.busy} />
          </FormGroup>
        )}

        {!onSave && whatStartingDoes() && <HelperText>{whatStartingDoes()}</HelperText>}

        {asksWhy && (
          <FormGroup>
            <InputLabel htmlFor="run-first-piece">{t('run.firstPieceReason')}</InputLabel>
            <Input id="run-first-piece" value={state.firstPieceReason} onChange={event => setState(prev => ({ ...prev, firstPieceReason: event.target.value }))} maxLength={300} disabled={state.busy} />
            <HelperText>{t('run.firstPieceWaits', { name: firstPiece.name, line: terms.lower.line })}</HelperText>
          </FormGroup>
        )}

        <ModalFormActions>
          <Button type="button" $variant="ghost" onClick={onClose} disabled={state.busy}>{t('run.cancel')}</Button>
          {onSave ? (
            <Button type="button" $variant="primary" onClick={() => send(() => onSave({ ...what, ...times, ...(asksTrial && isTrial !== Boolean(initial.trial) && { trial: isTrial }), reason: state.reason.trim() }))} disabled={state.busy || !saysSomething || !state.reason.trim()}>
              {t('run.saveCorrection')}
            </Button>
          ) : (
            <>
              <Button type="button" $variant="secondary" onClick={() => send(() => onStart(what, true))} disabled={state.busy || !saysSomething}>
                <CalendarPlus size={16} />
                {t('run.planAsNext')}
              </Button>
              <Button type="button" $variant="primary" onClick={() => send(() => onStart({ ...what, ...(asksWhy && { firstPieceReason: state.firstPieceReason.trim() }) }, false))} disabled={state.busy || !saysSomething || (asksWhy && !state.firstPieceReason.trim())}>
                <Play size={16} />
                {t('run.startNow')}
              </Button>
            </>
          )}
        </ModalFormActions>
      </NarrowContent>
    </Modal.Background>
  );
}

RunForm.propTypes = {
  line: PropTypes.shape({ _id: PropTypes.string, name: PropTypes.string }).isRequired,
  // The products that run on this line
  products: PropTypes.array.isRequired,
  // Starting a run ends the one that is open, or with a trial run puts it on hold: the form
  // says which. openIsTrial: the open run is itself a trial; hasHeldRun: one is on hold
  hasOpenRun: PropTypes.bool,
  openIsTrial: PropTypes.bool,
  hasHeldRun: PropTypes.bool,
  // The name of a tooling in the line that is still being introduced: a run is then a trial run
  tooling: PropTypes.string,
  // The first piece that waits on the line ({ name }), where the plant asks why a run starts before it
  firstPiece: PropTypes.shape({ name: PropTypes.string }),
  // For a correction: what the run says now, the window's title and a reason to give
  initial: PropTypes.shape({ number: PropTypes.string, productIds: PropTypes.array, trial: PropTypes.bool, startedAt: PropTypes.string, endedAt: PropTypes.string }),
  title: PropTypes.string,
  reason: PropTypes.bool,
  // (what, planned) => Promise<boolean>: start it now, or plan it as next
  onStart: PropTypes.func,
  // ({ number, productIds, reason, startedAt?, endedAt?, trial? }) => Promise<boolean>: save a correction
  onSave: PropTypes.func,
  onClose: PropTypes.func.isRequired
};

export default RunForm;
