// client/src/components/app/DiagnosticTrees/components/DraftFromFixes.js
// A draft tree from a problem's past fixes (the server's services/diagnosisService.js): pick
// a problem, and the app drafts a tree from the causes recorded for it, most frequent first.
// The draft is read and changed like any tree, and offered on an issue once marked ready.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';

// 6. Custom hooks
import { useNotifications } from '../../../../hooks/useNotifications';
import { useLocalName } from '../../../../hooks';

// 7. Common components
import { Button, DashboardSection, FormGroup, InputLabel, Select } from '../../common';

function DraftFromFixes({ onDrafted }) {
  const { t } = useTranslation('docs');
  const { showNotification } = useNotifications();
  const localName = useLocalName();
  const [problems, setProblems] = useState([]);
  const [problemId, setProblemId] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.problems.getAll()
      .then((res) => { if (!cancelled) setProblems((res?.data?.problems || []).filter(problem => problem.isActive !== false)); })
      .catch(() => { if (!cancelled) setProblems([]); });
    return () => { cancelled = true; };
  }, []);

  const draft = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const res = await api.diagnosticTrees.draft({ problemId });
      showNotification({ type: 'success', message: t('draftFromFixes.drafted') });
      setProblemId('');
      onDrafted(res?.data?.tree);
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'docs:draftFromFixes.failed') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <DashboardSection as="form" onSubmit={draft} data-testid="draft-from-fixes">
      <FormGroup>
        <InputLabel>{t('draftFromFixes.problem')}</InputLabel>
        <Select value={problemId} disabled={busy} onChange={event => setProblemId(event.target.value)}>
          <option value="">{t('draftFromFixes.pick')}</option>
          {problems.map(problem => <option key={problem._id} value={problem._id}>{localName(problem, 'problemName')}</option>)}
        </Select>
      </FormGroup>
      <Button type="submit" $variant="outline" disabled={busy || !problemId}>{t('draftFromFixes.draft')}</Button>
    </DashboardSection>
  );
}

DraftFromFixes.propTypes = {
  // (tree) => once a draft was made, to list it and open it
  onDrafted: PropTypes.func.isRequired
};

export default DraftFromFixes;
