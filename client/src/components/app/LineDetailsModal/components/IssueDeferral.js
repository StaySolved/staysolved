// client/src/components/app/LineDetailsModal/components/IssueDeferral.js
// An issue put on long-term action: why it was deferred, until when, and the buttons to
// resume it, reopen it or resolve it directly.

import React from 'react';

import PropTypes from 'prop-types';

import styled from 'styled-components';
import { useTranslation, Trans } from 'react-i18next';

import { AlertTriangle, Clock, PlayCircle, RotateCcw } from 'lucide-react';

import { formatDay } from '../../../../i18n/format';
import { actionIsOverdue } from '../../../../utils/actions';

import { Button, ButtonGroup, ActionButton, SecondaryText } from '../../common';

import { ButtonIcon } from './ButtonIcon';

// Deferral info box with conditional styling - flattened design with left border only
const DeferralInfoBox = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  padding-left: ${({ theme }) => theme.spacing[3]};
  border-left: 3px solid ${({ $isOverdue, theme }) => 
    $isOverdue 
      ? theme.colors.status.error 
      : theme.colors.status.warning
  };
  overflow: hidden;
  min-width: 0;
`;

const DeferralHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  flex-wrap: wrap;
`;

const DeferralStatus = styled.strong`
  color: ${({ $isOverdue, theme }) => 
    $isOverdue 
      ? theme.colors.status.error 
      : theme.colors.status.warning
  };
`;

const DeferralDetail = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  word-wrap: break-word;
  overflow-wrap: break-word;
`;

// Long-term action controls container
const LongTermActionControls = styled.div`
  margin-top: ${({ theme }) => theme.spacing[3]};
`;

export function IssueDeferral({ issue, actions, may, statusBusy = false, deferBusy = false }) {
  const { t } = useTranslation('issues');
  // What is to be done, whose it is and by when: the action the issue was set aside with
  const action = issue.deferral?.action;
  const overdue = actionIsOverdue(action);

  return (
      <LongTermActionControls>
        {issue.deferral && (
          <DeferralInfoBox $isOverdue={overdue}>
            <DeferralHeader>
              {overdue ? (
                <AlertTriangle size={16} />
              ) : (
                <Clock size={16} />
              )}
              <DeferralStatus $isOverdue={overdue}>
                {overdue ? t('list.overdue') : t('list.deferred')}
              </DeferralStatus>
              {action?.due?.date && (
                <SecondaryText>
                  {t('list.target', { date: formatDay(action.due.date) })}
                </SecondaryText>
              )}
            </DeferralHeader>
            <DeferralDetail>
              <Trans t={t} i18nKey="list.reason" values={{ reason: issue.deferral.reasonLabel || issue.deferral.reason?.label || t('list.notSpecified') }} components={{ strong: <strong /> }} />
            </DeferralDetail>
            <DeferralDetail>
              <Trans t={t} i18nKey="list.plannedAction" values={{ action: action?.what || t('list.notSpecified') }} components={{ strong: <strong /> }} />
            </DeferralDetail>
            {action?.owner?.name && (
              <DeferralDetail>
                <Trans t={t} i18nKey="list.actionOwner" values={{ name: action.owner.name }} components={{ strong: <strong /> }} />
              </DeferralDetail>
            )}
          </DeferralInfoBox>
        )}

        {/* Each button for whoever's role lets them use it (utils/issuePermissions.js) */}
        <ButtonGroup>
          {may.take && (
            <ActionButton
              onClick={() => actions.resume(issue._id)}
              $status="in_progress"
              disabled={deferBusy}
            >
              <ButtonIcon><PlayCircle size={14} /></ButtonIcon>
              {deferBusy ? t('list.resuming') : t('list.resume')}
            </ActionButton>
          )}
          {may.reopen && (
            <Button
              $variant="secondary"
              $size="sm"
              onClick={() => actions.reopen(issue._id)}
              disabled={deferBusy}
            >
              <ButtonIcon><RotateCcw size={14} /></ButtonIcon>
              {t('list.reopen')}
            </Button>
          )}
          {may.resolve && (
            <ActionButton
              onClick={() => actions.changeStatus(issue._id, 'resolved')}
              $status="resolved"
              disabled={statusBusy}
            >
              {statusBusy ? t('list.updating') : t('list.resolveDirectly')}
            </ActionButton>
          )}
        </ButtonGroup>
      </LongTermActionControls>
  );
}

IssueDeferral.propTypes = {
  issue: PropTypes.object.isRequired,
  // What useIssueActions returns
  actions: PropTypes.object.isRequired,
  // What this person may do with the issue (utils/issuePermissions.js, mayWith)
  may: PropTypes.shape({ take: PropTypes.bool, reopen: PropTypes.bool, resolve: PropTypes.bool }).isRequired,
  statusBusy: PropTypes.bool,
  deferBusy: PropTypes.bool
};

export default IssueDeferral;
