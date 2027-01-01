// client/src/components/app/LineDetailsModal/components/Diagnose.js
// A diagnostic tree walked on a call (the server's services/diagnosisService.js). The trees
// that fit the call are offered; the person answers one step at a time, and what was asked
// and answered is kept with the issue as they go. Walks already kept are listed.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';
import { formatDate } from '../../../../i18n/format';

// 6. Custom hooks
import { useNotifications } from '../../../../hooks/useNotifications';

// 7. Common components
import { Button, ButtonGroup, LoadingSpinner, SecondaryText } from '../../common';

const Panel = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  margin: ${({ theme }) => `${theme.spacing[2]} 0`};
`;

const Step = styled.p`
  margin: ${({ theme }) => `${theme.spacing[2]} 0`};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
`;

const Kept = styled.ul`
  margin: ${({ theme }) => `${theme.spacing[2]} 0`};
  padding-left: ${({ theme }) => theme.spacing[4]};
`;

/**
 * Where a step leads. An answer leads to its target; a step with no answers leads to its
 * first child (by order); null ends the walk.
 */
export function nextOf(tree, node, answer) {
  const byId = new Map(tree.nodes.map(one => [one.nodeId, one]));
  if (answer) return byId.get(node.options.find(option => option.label === answer)?.targetNodeId) || null;
  const children = tree.nodes.filter(one => one.parentId === node.nodeId).sort((a, b) => (a.order || 0) - (b.order || 0));
  return children[0] || null;
}
const firstOf = tree => tree.nodes.filter(node => !node.parentId).sort((a, b) => (a.order || 0) - (b.order || 0))[0] || tree.nodes[0];

function Diagnose({ issue, onClose, onKept }) {
  const { t } = useTranslation('issues');
  const { showNotification } = useNotifications();
  const [trees, setTrees] = useState(null);
  const [kept, setKept] = useState([]);
  const [tree, setTree] = useState(null);
  // The steps answered so far, and the step being shown
  const [steps, setSteps] = useState([]);
  const [node, setNode] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.diagnosticTrees.forIssue(issue._id)
      .then((res) => { if (!cancelled) { setTrees(res?.data?.trees || []); setKept(res?.data?.diagnoses || []); } })
      .catch(() => { if (!cancelled) setTrees([]); });
    return () => { cancelled = true; };
  }, [issue._id]);

  const start = (one) => { setTree(one); setSteps([]); setNode(firstOf(one)); };

  // Each step is kept as it is answered, so a walk left halfway is still on the issue
  const save = async (walked, finished) => {
    setBusy(true);
    try {
      const res = await api.diagnosticTrees.walk(issue._id, { tree: tree._id, steps: walked, finished });
      setKept(res?.data?.diagnoses || []);
      return true;
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'issues:diagnose.failed') });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const go = async (answer) => {
    const walked = [...steps, { nodeId: node.nodeId, ...(answer && { answer }) }];
    const next = nextOf(tree, node, answer);
    if (!(await save(walked, !next))) return;
    if (next) { setSteps(walked); setNode(next); return; }
    // Finished: back to the list of trees, and the issue's notes now say where the walk ended
    setTree(null); setNode(null); setSteps([]);
    if (onKept) onKept();
  };

  if (trees === null) return <Panel data-testid="diagnose"><LoadingSpinner /></Panel>;

  return (
    <Panel data-testid="diagnose">
      {!tree && (
        <>
          {trees.length === 0 && <SecondaryText>{t('diagnose.none')}</SecondaryText>}
          {trees.length > 0 && <SecondaryText>{t('diagnose.pick')}</SecondaryText>}
          <ButtonGroup>
            {trees.map(one => <Button key={one._id} type="button" $variant="outline" $size="sm" onClick={() => start(one)}>{one.name}</Button>)}
            <Button type="button" $variant="ghost" $size="sm" onClick={onClose}>{t('diagnose.close')}</Button>
          </ButtonGroup>
        </>
      )}

      {tree && node && (
        <>
          <SecondaryText>{t('diagnose.step', { tree: tree.name, n: steps.length + 1 })}</SecondaryText>
          <Step>{node.label}</Step>
          {node.notes && <SecondaryText>{node.notes}</SecondaryText>}
          <ButtonGroup>
            {(node.options || []).map(option => (
              <Button key={option.label} type="button" $size="sm" disabled={busy} onClick={() => go(option.label)}>{option.label}</Button>
            ))}
            {!(node.options || []).length && (
              <Button type="button" $size="sm" disabled={busy} onClick={() => go()}>
                {nextOf(tree, node) ? t('diagnose.next') : t('diagnose.finish')}
              </Button>
            )}
            <Button type="button" $variant="ghost" $size="sm" disabled={busy} onClick={() => { setTree(null); setNode(null); setSteps([]); }}>{t('diagnose.stop')}</Button>
          </ButtonGroup>
        </>
      )}

      {kept.length > 0 && !tree && (
        <Kept>
          {kept.map(walk => (
            <li key={walk._id}>
              {walk.endedAt
                ? t('diagnose.kept', { tree: walk.treeName, outcome: walk.outcome?.label || '', name: walk.name, when: formatDate(walk.endedAt, 'dateTime') })
                : t('diagnose.keptOpen', { tree: walk.treeName, count: walk.steps?.length || 0, name: walk.name })}
            </li>
          ))}
        </Kept>
      )}
    </Panel>
  );
}

Diagnose.propTypes = {
  issue: PropTypes.object.isRequired,
  onClose: PropTypes.func.isRequired,
  // Called when a walk is finished (the issue has a new note)
  onKept: PropTypes.func
};

export default Diagnose;
