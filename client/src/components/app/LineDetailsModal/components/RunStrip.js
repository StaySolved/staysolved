// client/src/components/app/LineDetailsModal/components/RunStrip.js
// What the line is making, at the top of its window: the open run (its products, its
// number, since when, the last lot noted), the run a trial run has put on hold, what is
// next, and for whoever may start and end runs the buttons to do it. A line needs no run: with none, the strip says so in one line
// to those who can start one and shows nothing to the rest.

import React, { useState } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Play, Square, History, Plus, Edit3 } from 'lucide-react';
import { useLocalName, usePlantTerms } from '../../../../hooks';
import { formatDate } from '../../../../i18n/format';
import { runSays } from '../../../../utils/runs';
import { Button, IconActionButton, Input, SecondaryText } from '../../common';
import RunForm from './RunForm';
import PastRuns, { correctable } from './PastRuns';

const Strip = styled.section`
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  padding: ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme }) => theme.colors.neutral.background.light};
`;

const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};

  & + & {
    margin-top: ${({ theme }) => theme.spacing[2]};
  }
`;

const Making = styled.p`
  flex: 1;
  min-width: 180px;
  margin: 0;
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  overflow-wrap: anywhere;
`;

const LotForm = styled.form`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  width: 100%;

  input {
    flex: 1;
    min-width: 160px;
  }
`;

function RunStrip({ line, making, products, canManage }) {
  const { t } = useTranslation('issues');
  const localName = useLocalName();
  const terms = usePlantTerms();
  // Which window is open ('start', 'correct', 'past' or none), and the lot being typed
  const [state, setState] = useState({ open: null, noting: false, lot: '', why: '' });
  const { run, held, next, past, busy, changeover, firstPiece } = making;

  if (!making.loaded) return null;
  // Nothing to say, and nobody here who could say it
  if (!run && !next && !past.length && !changeover && !canManage) return null;

  // "Changeover in progress → Die B", or by its kind where it names no tooling
  const changeoverSays = () => {
    const to = (changeover.toToolings || []).map(tooling => localName(tooling, 'name')).join(', ');
    if (to) return t('board.changingTo', { what: to });
    return t('board.kindInProgress', { kind: changeover.kind?.name ? localName(changeover.kind, 'name') : t('board.aChangeover') });
  };

  const noteLot = async (event) => {
    event.preventDefault();
    const note = state.lot.trim();
    if (note && await making.noteLot(note)) setState(prev => ({ ...prev, noting: false, lot: '' }));
  };
  const lastLot = run?.lots?.[run.lots.length - 1];

  return (
    <Strip data-testid="run-strip" aria-label={t('run.title', { line: terms.lower.line })}>
      <Row>
        <Making>
          {run ? t(run.trial ? 'run.makingTrial' : 'run.making', { what: runSays(run, localName) }) : t('run.nothingSaid', { line: terms.lower.line })}
          {run && <SecondaryText as="span"> {t('run.since', { when: formatDate(run.startedAt, 'dateTime') })}</SecondaryText>}
        </Making>
        {/* Quiet buttons: the report tiles below are what most people open the window for, and
            the first strong button on a phone must not be "End" (a demo walk) */}
        {canManage && run && (
          <>
            <Button type="button" $size="sm" $variant="outline" onClick={() => setState(prev => ({ ...prev, noting: !prev.noting }))} disabled={busy}>
              <Plus size={14} />
              {t('run.noteALot')}
            </Button>
            <Button type="button" $size="sm" $variant="outline" onClick={making.end} disabled={busy}>
              <Square size={14} />
              {t('run.end')}
            </Button>
            {/* Started with the wrong thing, or noted late: corrected, with a reason */}
            <IconActionButton type="button" onClick={() => setState(prev => ({ ...prev, open: 'correct' }))} disabled={busy} title={t('run.correct', { what: runSays(run, localName) })}>
              <Edit3 size={16} />
            </IconActionButton>
          </>
        )}
        {canManage && (
          <Button type="button" $size="sm" $variant={run ? 'ghost' : 'primary'} onClick={() => setState(prev => ({ ...prev, open: 'start' }))} disabled={busy}>
            <Play size={14} />
            {run ? t('run.startAnother') : t('run.start')}
          </Button>
        )}
        {past.length > 0 && (
          <Button type="button" $size="sm" $variant="ghost" onClick={() => setState(prev => ({ ...prev, open: 'past' }))}>
            <History size={14} />
            {t('run.past')}
          </Button>
        )}
      </Row>

      {run && lastLot && <Row><SecondaryText>{t('run.lastLot', { note: lastLot.note, when: formatDate(lastLot.at, 'time') })}</SecondaryText></Row>}

      {/* A changeover in progress: during one to the next run the line makes nothing, and this says why */}
      {changeover && (
        <Row data-testid="strip-changeover">
          <SecondaryText>
            {changeoverSays()}
            {runSays(changeover.nextRun, localName) && ` ${t(changeover.nextRun.trial ? 'run.thenTrial' : 'run.then', { what: runSays(changeover.nextRun, localName) })}`}
          </SecondaryText>
        </Row>
      )}

      {held && <Row><SecondaryText>{t('run.onHold', { what: runSays(held, localName) })}</SecondaryText></Row>}

      {state.noting && run && (
        <Row>
          <LotForm onSubmit={noteLot}>
            <Input
              aria-label={t('run.lotLabel')}
              placeholder={t('run.lotPlaceholder')}
              value={state.lot}
              onChange={event => setState(prev => ({ ...prev, lot: event.target.value }))}
              maxLength={200}
              disabled={busy}
            />
            <Button type="submit" $size="sm" $variant="primary" disabled={busy || !state.lot.trim()}>{t('run.saveLot')}</Button>
          </LotForm>
        </Row>
      )}

      {next && (
        <Row>
          <Making as="p">{t(next.trial ? 'run.nextTrial' : 'run.next', { what: runSays(next, localName) })}</Making>
          {canManage && (
            <>
              <Button type="button" $size="sm" $variant="primary" onClick={async () => { if (await making.startPlanned(firstPiece ? state.why.trim() : undefined)) setState(prev => ({ ...prev, why: '' })); }} disabled={busy || (firstPiece && !state.why.trim())}>
                <Play size={14} />
                {t('run.startIt')}
              </Button>
              <Button type="button" $size="sm" $variant="ghost" onClick={making.dropPlanned} disabled={busy}>{t('run.drop')}</Button>
            </>
          )}
        </Row>
      )}
      {/* Where the plant asks why a run starts before the line's first piece is accepted */}
      {next && canManage && firstPiece && (
        <Row>
          <LotForm as="div">
            <Input
              aria-label={t('run.firstPieceReason')}
              placeholder={t('run.firstPieceReason')}
              value={state.why}
              onChange={event => setState(prev => ({ ...prev, why: event.target.value }))}
              maxLength={300}
              disabled={busy}
            />
          </LotForm>
          <SecondaryText as="p">{t('run.firstPieceWaits', { name: firstPiece.name, line: terms.lower.line })}</SecondaryText>
        </Row>
      )}

      {state.open === 'start' && (
        <RunForm
          line={line}
          products={products}
          hasOpenRun={Boolean(run)}
          openIsTrial={Boolean(run?.trial)}
          hasHeldRun={Boolean(held)}
          tooling={making.introducing?.[0] ? localName(making.introducing[0], 'name') : null}
          firstPiece={firstPiece}
          onStart={making.start}
          onClose={() => setState(prev => ({ ...prev, open: null }))}
        />
      )}
      {state.open === 'correct' && run && (
        <RunForm
          line={line}
          products={products}
          title={t('run.correctTitle', { what: runSays(run, localName) })}
          initial={correctable(run)}
          reason
          onSave={changes => making.correct(run._id, changes)}
          onClose={() => setState(prev => ({ ...prev, open: null }))}
        />
      )}
      {state.open === 'past' && (
        <PastRuns
          line={line}
          runs={past}
          products={products}
          canManage={canManage}
          onCorrect={making.correct}
          onClose={() => setState(prev => ({ ...prev, open: null }))}
        />
      )}
    </Strip>
  );
}

RunStrip.propTypes = {
  line: PropTypes.shape({ _id: PropTypes.string, name: PropTypes.string }).isRequired,
  // What useLineRun gives: the runs and their actions
  making: PropTypes.shape({
    loaded: PropTypes.bool,
    busy: PropTypes.bool,
    run: PropTypes.object,
    held: PropTypes.object,
    next: PropTypes.object,
    past: PropTypes.array,
    // The toolings in the line that are still being introduced
    introducing: PropTypes.array,
    // The changeover in progress on the line, if any: { kind, toToolings, nextRun }
    changeover: PropTypes.object,
    // The first piece that waits on the line ({ name }), where the plant asks why a run starts before it
    firstPiece: PropTypes.shape({ name: PropTypes.string }),
    start: PropTypes.func,
    startPlanned: PropTypes.func,
    dropPlanned: PropTypes.func,
    end: PropTypes.func,
    noteLot: PropTypes.func,
    correct: PropTypes.func
  }).isRequired,
  // The products that run on this line: [{ _id, productName, names }]
  products: PropTypes.array.isRequired,
  // Whether the person may start and end runs
  canManage: PropTypes.bool
};

export default RunStrip;
