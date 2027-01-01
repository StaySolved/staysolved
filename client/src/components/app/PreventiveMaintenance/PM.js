// client/src/components/app/PreventiveMaintenance/PM.js
// The PM page. PM is a kind of check (components/app/Checks): this is the Checks page for
// that one kind, with the PM tasks the app suggests from root causes that keep coming back
// shown above it for whoever manages checks. Taking a suggestion opens a PM check's form
// with the task added as a question.

// 1. React and React hooks
import React, { useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';

// 9. Local/child components
import Checks from '../Checks';
import PMSuggestions from './PMSuggestions';

const KIND = 'pm';

function PM({ user }) {
  const { t } = useTranslation('nav');
  // The plan being written from a suggestion, and the suggestion it came from
  const [taken, setTaken] = useState(null);
  const [refresh, setRefresh] = useState(0);

  const add = (suggestion, task, plan) => {
    const question = { uid: `suggested-${Date.now()}`, name: task.slice(0, 80), type: 'pass_fail', required: true };
    const seed = plan
      ? { ...plan, fields: [...plan.fields, question] }
      // A new check for it: weekly, or every two weeks, as the failures were apart
      : { name: task.slice(0, 120), kind: KIND, place: { item: suggestion.line._id }, fields: [question], secondPerson: false, onFail: 'nothing', when: { every: 'week', count: suggestion.frequency === 'weekly' ? 1 : 2 } };
    setTaken({ seed, suggestion });
  };

  // Saved: the suggestion is noted as added to that check (the comparison four weeks on reads it)
  const done = async (saved) => {
    const { suggestion } = taken;
    setTaken(null);
    if (!saved?._id) return;
    await api.pm.suggestions.added({ lineId: suggestion.line._id, rootCause: suggestion.rootCause.key, planId: saved._id }).catch(() => {});
    setRefresh(count => count + 1);
  };

  return (
    <Checks
      user={user}
      kind={KIND}
      title={t('menu.pmOverview')}
      above={hasPermission(user, 'MANAGE_CHECKS') ? <PMSuggestions onAdd={add} refresh={refresh} /> : null}
      seed={taken?.seed || null}
      onSeedDone={done}
    />
  );
}

PM.propTypes = {
  user: PropTypes.object
};

export default PM;
