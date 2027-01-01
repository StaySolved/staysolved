// client/src/components/app/LineDetailsModal/components/WorkNotesSection.js
// The work notes of one issue in the line window. A note can be added after the fix too
//: what was seen later, a part that was ordered; the fix itself is
// changed only by correcting it.

import React from 'react';

import PropTypes from 'prop-types';

import { useTranslation } from 'react-i18next';

import { useWorkNotes } from '../../../../hooks';

import { IssueComments, CommentsHeader } from '../../common';

import WorkNotesTimeline from '../../WorkNotesTimeline';

export function WorkNotesSection({ lineId, issue, user, canAdd = true }) {
  const notesHook = useWorkNotes({
    lineId,
    issueId: issue._id,
    user,
    enabled: true,
    // An action's answer carries the issue's notes: load the list again when there are more
    refreshKey: issue.workNotes?.length ?? null
  });
  const { t } = useTranslation('issues');

  return (
    <IssueComments>
      <CommentsHeader>
        {t('window.workNotes')}
      </CommentsHeader>
      <WorkNotesTimeline
        notes={notesHook.notes}
        loading={notesHook.loading}
        adding={notesHook.adding}
        error={notesHook.error}
        onAddNote={notesHook.addNote}
        canAdd={!!user && canAdd}
      />
    </IssueComments>
  );
}

WorkNotesSection.propTypes = {
  lineId: PropTypes.string.isRequired,
  issue: PropTypes.object.isRequired,
  user: PropTypes.object,
  // false where a note would be refused (the demo's history)
  canAdd: PropTypes.bool
};

export default WorkNotesSection;
