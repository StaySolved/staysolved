// client/src/components/app/LineDetailsModal/components/IssueRecurrences.js
// The times an issue was reported again while it was still active: who, when and what
// they added.

import React from 'react';

import PropTypes from 'prop-types';

import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

import { AlertTriangle } from 'lucide-react';

import { formatDate } from '../../../../i18n/format';

import { AnswerList, SecondaryText } from '../../common';

import { AccentSection, AccentSectionHeader } from './AccentSection';

const RecurrenceEntry = styled.div`
  padding: ${({ theme }) => theme.spacing[2]} 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
  &:last-child { border-bottom: none; }
`;

const RecurrenceInfo = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const RecurrenceNotes = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin: ${({ theme }) => theme.spacing[1]} 0 0 0;
`;

export function IssueRecurrences({ recurrences }) {
  const { t } = useTranslation('issues');

  if (!recurrences?.length) return null;

  return (
      <AccentSection $variant="warning">
        <AccentSectionHeader $variant="warning">
          <AlertTriangle size={14} />
          {t('list.recurrences', { count: recurrences.length })}
        </AccentSectionHeader>
        {recurrences.map((rec, index) => (
          <RecurrenceEntry key={rec._id || index}>
            <RecurrenceInfo>
              <strong>{rec.reportedBy?.name || t('list.unknown')}</strong>
              <SecondaryText>
                {formatDate(rec.reportedAt, 'dateTime')}
              </SecondaryText>
            </RecurrenceInfo>
            {rec.notes && (
              <RecurrenceNotes>{rec.notes}</RecurrenceNotes>
            )}
            <AnswerList answers={rec.answers} />
            {rec.attachments?.length > 0 && (
              <SecondaryText>
                {t('list.attachments', { count: rec.attachments.length })}
              </SecondaryText>
            )}
          </RecurrenceEntry>
        ))}
      </AccentSection>
  );
}

IssueRecurrences.propTypes = {
  recurrences: PropTypes.array
};

export default IssueRecurrences;
