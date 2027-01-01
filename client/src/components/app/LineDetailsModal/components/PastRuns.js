// client/src/components/app/LineDetailsModal/components/PastRuns.js
// What the line made: its last runs, newest first, each with when and by whom, and how
// often it was corrected. Whoever may start and end runs can correct one (its products, its
// number, when it started and ended), saying why; what it said before is kept.

import React, { useState } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Edit3 } from 'lucide-react';
import Modal from '../../common/Modal/Modal';
import { useLocalName } from '../../../../hooks';
import { formatDate } from '../../../../i18n/format';
import { runSays } from '../../../../utils/runs';
import { IconActionButton, SecondaryText } from '../../common';
import RunForm from './RunForm';

const Rows = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 60vh;
  overflow: auto;
`;

const Row = styled.li`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[3]} 0`};

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  }
`;

const What = styled.div`
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
`;

/** What a run says now, as the correction form starts with it */
export const correctable = run => ({
  number: run.number,
  productIds: run.products.map(p => String(p.product)),
  trial: Boolean(run.trial),
  startedAt: run.startedAt,
  endedAt: run.endedAt || null
});

function PastRuns({ line, runs, products, canManage, onCorrect, onClose }) {
  const { t } = useTranslation('issues');
  const localName = useLocalName();
  const [correcting, setCorrecting] = useState(null);

  if (correcting) {
    return (
      <RunForm
        line={line}
        products={products}
        title={t('run.correctTitle', { what: runSays(correcting, localName) })}
        initial={correctable(correcting)}
        reason
        onSave={changes => onCorrect(correcting._id, changes)}
        onClose={() => setCorrecting(null)}
      />
    );
  }

  return (
    <Modal.Background onClick={onClose}>
      <Modal.Content onClick={event => event.stopPropagation()}>
        <Modal.Header>
          <Modal.Title>{t('run.pastTitle', { line: localName(line, 'name') })}</Modal.Title>
          <Modal.CloseButton onClick={onClose}>×</Modal.CloseButton>
        </Modal.Header>
        <Rows>
          {runs.map(run => (
            <Row key={run._id}>
              <What>
                <strong>{runSays(run, localName)}</strong>
                {run.trial && <SecondaryText as="span"> · {t('run.trialTag')}</SecondaryText>}
                <SecondaryText as="div">
                  {t('run.fromTo', { from: formatDate(run.startedAt, 'dateTime'), to: formatDate(run.endedAt, 'dateTime') })}
                  {run.startedBy?.name ? ` · ${run.startedBy.name}` : ''}
                </SecondaryText>
                {run.corrections?.length > 0 && (
                  <SecondaryText as="div">
                    {t('run.correctedLast', { count: run.corrections.length, reason: run.corrections[run.corrections.length - 1].reason })}
                  </SecondaryText>
                )}
              </What>
              {canManage && (
                <IconActionButton onClick={() => setCorrecting(run)} title={t('run.correct', { what: runSays(run, localName) })}>
                  <Edit3 size={16} />
                </IconActionButton>
              )}
            </Row>
          ))}
        </Rows>
      </Modal.Content>
    </Modal.Background>
  );
}

PastRuns.propTypes = {
  line: PropTypes.shape({ _id: PropTypes.string, name: PropTypes.string }).isRequired,
  runs: PropTypes.array.isRequired,
  products: PropTypes.array.isRequired,
  canManage: PropTypes.bool,
  // (runId, { number, productIds, reason }) => Promise<boolean>
  onCorrect: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired
};

export default PastRuns;
