// client/src/components/app/LineDetailsModal/components/IssueCard.js
// One issue in the line window's list: what was reported and by whom, what has happened
// to it since (notes, photos, recurrences, the fix), and the buttons to act on it.

import React, { useState } from 'react';

import PropTypes from 'prop-types';

import styled from 'styled-components';
import { useTranslation, Trans } from 'react-i18next';

import { CheckCircle, Edit, Eye, PauseCircle, Trash2, UserCircle } from 'lucide-react';

import { formatDate } from '../../../../i18n/format';
import { mayWith } from '../../../../utils/issuePermissions';
import { hasPermission } from '../../../../utils/permissions';
import { callKindIcon, isOtherCall } from '../../../../utils/callKinds';
import OffIt from './OffIt';
import MoveReport from './MoveReport';
import Diagnose from './Diagnose';

import { useLocalName, useProblemName, useResolutionNames, usePlantTerms, usePlantSettings } from '../../../../hooks';
import { runSays } from '../../../../utils/runs';

import {
  Button,
  ButtonGroup,
  ActionButton,
  SecondaryText,
  IssueItem,
  IssueHeader,
  IssueContent,
  IssueActions,
  IssueActionButton,
  IssueDescription,
  IssueComments,
  CommentsHeader,
  CommentsText,
  AttachmentsSection,
  AttachmentsHeader,
  AttachmentsList,
  AttachmentItem,
  EditHistory,
  EditHistoryHeader,
  ResolutionDetails,
  IssueAuditTrail,
  AuditEntry,
  UserName,
  TimeStamp,
  SeenBeforeForIssue,
  AnswerList,
  HelperText
} from '../../common';

import { AccentSection, AccentSectionHeader } from './AccentSection';
import { ButtonIcon } from './ButtonIcon';
import { IssueDeferral } from './IssueDeferral';
import { IssueRecurrences } from './IssueRecurrences';
import { MerlinAnalysis } from './MerlinAnalysis';
import { MonitoringInfo, MonitoringControls } from './Monitoring';
import { PartsWaitControls } from './PartsWait';
import { WorkNotesSection } from './WorkNotesSection';

// Each issue's status in words, not only the colour of its stripe
const IssueStatusWord = styled.p`
  margin: 0 0 ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

// The versions of a fix from before it was corrected, folded away under the fix
const EarlierFix = styled.details`
  margin-top: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};

  /* Kept as a list item so the browser's own open/closed marker shows */
  summary {
    cursor: pointer;
    padding: ${({ theme }) => theme.spacing[3]} 0;
  }

  p {
    margin: 0 0 ${({ theme }) => theme.spacing[2]};
    overflow-wrap: anywhere;
  }
`;

const QualityProductsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const QualityProductBadge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

export function IssueCard({
  issue,
  lineId,
  user = null,
  focused = false,
  canEdit = false,
  statusBusy = false,
  deferBusy = false,
  olderDuplicate = null,
  productNameOf,
  actions
}) {
  const { t } = useTranslation('issues');
  const terms = usePlantTerms();
  // The plant's names in the person's language; the plant's own names stay the values
  const localName = useLocalName();
  const problemName = useProblemName();
  // The plant's own names for root causes and actions (not their keys written as words)
  const { rootCauseName, actionName } = useResolutionNames();
  // The people who fixed it, and anyone who can manage lines, may correct the recorded fix
  const corrections = issue.resolution?.corrections || [];
  const lastCorrection = corrections[corrections.length - 1];
  // A fix marked temporary, until someone says it was made permanent
  const temporary = issue.status === 'resolved' && issue.resolution?.temporary?.isTemporary ? issue.resolution.temporary : null;
  // What this person's role lets them do with this issue: only those buttons are shown
  const may = mayWith(issue, user);
  // "I'm off it" was tapped: its small form is open
  const [leaving, setLeaving] = useState(false);
  // "Move to another line" was tapped
  const [moving, setMoving] = useState(false);
  // A diagnostic tree walked on this call, where the plant uses trees and the person may
  const [diagnosing, setDiagnosing] = useState(false);
  // The rarer actions on an open call wait behind "More", so a thumb finds the main ones
  const [showMore, setShowMore] = useState(false);
  const { isModuleOn, demoHistoryBefore } = usePlantSettings();
  // On the demo site, a fix from before the plant was loaded is its history and stays as
  // it is (server/middleware/demoLock.js): its buttons would only answer "view only"
  const demoHistory = issue.status === 'resolved' && !!demoHistoryBefore && new Date(issue.resolvedAt) < new Date(demoHistoryBefore);
  const canDiagnose = may.take && isModuleOn('diagnostic_trees') && hasPermission(user, 'VIEW_DIAGNOSTIC_TREES');
  // A call of another kind (waiting for material, need help): no cause, no fix, closed with one tap
  const otherCall = isOtherCall(issue);
  const closesInOneTap = otherCall && !issue.kind?.asksFix;
  const KindIcon = callKindIcon(issue.kind);
  const canCorrect = may.correct && !demoHistory;

  // What waits behind "More" on an open call: handing it on, moving it, the line's state and
  // urgency. Each is said once in a while; the main ones (seen, on it, resolve) stay in front.
  const moreButtons = [
    may.leave && !leaving && (
      <Button key="off-it" $variant="outline" $size="sm" onClick={() => setLeaving(true)} disabled={statusBusy}>
        {t('list.offIt')}
      </Button>
    ),
    // Sent on the wrong line: to the right one
    may.edit && !moving && (
      <Button key="move" $variant="outline" $size="sm" onClick={() => setMoving(true)} disabled={statusBusy}>
        {t('move.button', { line: terms.lower.line })}
      </Button>
    ),
    // Stopped, running badly, or back to running: said as it changes
    ...((may.take || may.edit) ? ['stopped', 'running_badly'].filter(state => state !== issue.lineState).map(state => (
      <Button key={state} $variant="outline" $size="sm" onClick={() => actions.setLineState(issue, state)} disabled={statusBusy}>
        {t(`list.say.${state}`)}
      </Button>
    )) : []),
    (may.take || may.edit) && issue.lineState && (
      <Button key="running" $variant="outline" $size="sm" onClick={() => actions.setLineState(issue, null)} disabled={statusBusy}>
        {t('list.say.running')}
      </Button>
    ),
    // Urgent or not: said by the person who sent it, or whoever may change reports
    may.edit && (
      <Button key="urgent" $variant="outline" $size="sm" onClick={() => actions.setUrgent(issue, !issue.urgent)} disabled={statusBusy}>
        {issue.urgent ? t('list.notUrgent') : t('list.makeUrgent')}
      </Button>
    )
  ].filter(Boolean);

  return (
      <IssueItem $status={issue.status} data-issue-id={issue._id} $focused={focused}>
        <IssueHeader>
          <IssueContent>
            <IssueStatusWord>{t(`statuses.${issue.status}`)}</IssueStatusWord>
            <IssueDescription>
              {/* A call that is not a problem says its kind: an icon and a word */}
              {otherCall ? <><KindIcon size={16} aria-hidden="true" /> {localName(issue.kind, 'name') || issue.description}</> : problemName(issue.description)}
            </IssueDescription>
            {/* Urgent, and who it asks for */}
            {(issue.lineState || issue.urgent || issue.asksFor?.trade?.name || issue.asksFor?.person?.name) && issue.status !== 'resolved' && (
              <SecondaryText data-testid="call-marks">
                {[issue.lineState && t(`list.lineState.${issue.lineState}`, { line: terms.line }), issue.urgent && t('list.urgent'), issue.asksFor?.trade?.name && t('list.asksFor', { who: localName(issue.asksFor.trade, 'name') }), issue.asksFor?.person?.name && t('list.asksFor', { who: issue.asksFor.person.name })].filter(Boolean).join(' · ')}
              </SecondaryText>
            )}
            {/* Who has said "seen, coming", while nobody has started */}
            {issue.status === 'open' && issue.seen?.length > 0 && (
              <SecondaryText data-testid="call-seen">{t('list.seenBy', { names: issue.seen.map(one => one.name).join(', ') })}</SecondaryText>
            )}
            {/* Reported in the person's own words: not in the plant's list until its keeper adds it */}
            {issue.unlisted?.at && !issue.problem && <SecondaryText>{t('list.notInList')}</SecondaryText>}

            {issue.station?.name && (
              <SecondaryText>
                {t('list.station', { name: localName(issue.station, 'name') })}
              </SecondaryText>
            )}

            {/* Where a person said it is not the line's own: a station, a tooling, the material... */}
            {issue.belongsTo?.kind && (
              <SecondaryText data-testid="issue-belongs-to">
                {t('list.belongsTo', { what: localName(issue.belongsTo, 'name') })}
              </SecondaryText>
            )}

            {/* What the line was making when it was reported: a fact, never a cause */}
            {issue.run && runSays(issue.run, localName) && (
              <SecondaryText>
                {t(issue.run.trial ? 'list.runTrial' : 'list.run', { what: runSays(issue.run, localName) })}
              </SecondaryText>
            )}

            {issue.status !== 'resolved' && (
              <SeenBeforeForIssue lineId={lineId} issueId={issue._id} />
            )}

            {issue.additionalComments && (
              <IssueComments>
                <CommentsHeader>
                  {t('list.additionalComments')}
                </CommentsHeader>
                <CommentsText>{issue.additionalComments}</CommentsText>
              </IssueComments>
            )}

            {/* What the report answered to the plant's own fields */}
            <AnswerList answers={issue.answers} />

            {issue.attachments?.length > 0 && (
              <AttachmentsSection>
                <AttachmentsHeader>
                  {t('list.images', { count: issue.attachments.length })}
                </AttachmentsHeader>
                <AttachmentsList>
                  {issue.attachments.map((attachment, index) => (
                    <AttachmentItem
                      key={`${attachment.filename}-${index}`}
                      onClick={() => actions.viewImage(attachment)}
                      title={t('list.viewImage')}
                    >
                      <Eye size={14} />
                      {attachment.originalName}
                    </AttachmentItem>
                  ))}
                </AttachmentsList>
              </AttachmentsSection>
            )}

            {issue.isQualityRelated && issue.qualityHold?.affectedProductNames?.length > 0 && (
              <AccentSection>
                <AccentSectionHeader>
                  {t('list.affectedProducts', { products: terms.products, count: issue.qualityHold.affectedProductNames.length })}
                </AccentSectionHeader>
                <QualityProductsList>
                  {issue.qualityHold.affectedProductNames.map((productName, index) => (
                    <QualityProductBadge key={`${productName}-${index}`}>
                      {productNameOf(productName)}
                    </QualityProductBadge>
                  ))}
                </QualityProductsList>
              </AccentSection>
            )}

        <MonitoringInfo monitoring={issue.monitoring} />

            {issue.status !== 'resolved' && issue.aiAnalysis && (
              <MerlinAnalysis analysis={issue.aiAnalysis} />
            )}

        <IssueRecurrences recurrences={issue.recurrences} />

            {issue.status !== 'resolved' && (
              <WorkNotesSection
                lineId={lineId}
                issue={issue}
                user={user}
              />
            )}

            {issue.hasBeenEdited && issue.editInfo && (
              <EditHistory>
                <EditHistoryHeader>
                  {t('list.lastEdited', { name: issue.editInfo.editedBy?.name || t('list.unknown'), time: formatDate(issue.editInfo.editedAt, 'dateTime') })}
                </EditHistoryHeader>
              </EditHistory>
            )}

            <IssueAuditTrail>
              <AuditEntry>
                <UserCircle size={16} />
                <UserName>{issue.createdBy.name}</UserName>
                <TimeStamp>{formatDate(issue.createdAt, 'dateTime')}</TimeStamp>
              </AuditEntry>

              {issue.status === 'resolved' && issue.resolvedBy?.length > 0 && (
                <AuditEntry>
                  <CheckCircle size={16} />
                  <span>{issue.resolvedBy.map((u, index) => (
                    <React.Fragment key={`resolved-${u._id}-${index}`}>
                      {index > 0 && ', '}
                      <UserName>{u.name}</UserName>
                    </React.Fragment>
                  ))}</span>
                  {issue.resolvedAt && (
                    <TimeStamp>{formatDate(issue.resolvedAt, 'dateTime')}</TimeStamp>
                  )}
                </AuditEntry>
              )}
            </IssueAuditTrail>

            {issue.status === 'resolved' && issue.resolution && (
              <ResolutionDetails>
                <p>
                  <Trans t={t} i18nKey="list.rootCause" values={{ cause: issue.resolution.rootCause ? rootCauseName(issue.resolution.rootCause) : t('list.notIdentified') }} components={{ strong: <strong /> }} />
                </p>
                <p>
                  <strong>{t('list.actionsTaken')}</strong>{' '}
                  {issue.resolution.actionsTaken.map((action, idx) => (
                    <React.Fragment key={action}>
                      {idx > 0 && ', '}
                      {actionName(action)}
                    </React.Fragment>
                  ))}
                </p>
                {issue.resolution.additionalComments && (
                  <p><Trans t={t} i18nKey="list.comments" values={{ comments: issue.resolution.additionalComments }} components={{ strong: <strong /> }} /></p>
                )}
                {/* What the fix answered to the plant's own fields */}
                <AnswerList answers={issue.resolution.answers} />
                {lastCorrection && (
                  <p>
                    {t('list.correctedBy', {
                      name: lastCorrection.correctedBy?.name || t('notes.system'),
                      date: formatDate(lastCorrection.correctedAt, 'dateTime'),
                      reason: lastCorrection.reason
                    })}
                  </p>
                )}
              </ResolutionDetails>
            )}

            {temporary && (
              <AccentSection $variant={temporary.madePermanentAt ? undefined : 'warning'}>
                <AccentSectionHeader $variant={temporary.madePermanentAt ? undefined : 'warning'}>
                  {temporary.madePermanentAt ? t('list.wasTemporaryFix') : t('list.temporaryFix')}
                </AccentSectionHeader>
                {temporary.needs && <SecondaryText>{t('list.temporaryNeeds', { needs: temporary.needs })}</SecondaryText>}
                {temporary.madePermanentAt ? (
                  <SecondaryText>
                    {t('list.madePermanentBy', {
                      name: temporary.madePermanentBy?.name || t('notes.system'),
                      date: formatDate(temporary.madePermanentAt, 'dateTime')
                    })}
                  </SecondaryText>
                ) : may.makePermanent && !demoHistory && (
                  <ButtonGroup>
                    <Button $variant="outline" $size="sm" onClick={() => actions.madePermanent(issue)} disabled={statusBusy}>
                      <ButtonIcon><CheckCircle size={14} /></ButtonIcon>
                      {t('list.madePermanent')}
                    </Button>
                  </ButtonGroup>
                )}
              </AccentSection>
            )}

            {issue.status === 'resolved' && corrections.length > 0 && (
              <EarlierFix>
                <summary>{t('list.earlierFix', { count: corrections.length })}</summary>
                {corrections.map((before, index) => (
                  <p key={`correction-${before.correctedAt}-${index}`}>
                    {t('list.earlierFixLine', {
                      date: formatDate(before.correctedAt, 'dateTime'),
                      cause: before.rootCause ? rootCauseName(before.rootCause) : t('list.notIdentified'),
                      actions: (before.actionsTaken || []).map(actionName).join(', ')
                    })}
                    {before.additionalComments ? ` ${t('list.earlierFixDetails', { details: before.additionalComments })}` : ''}
                  </p>
                ))}
              </EarlierFix>
            )}

            {canCorrect && (
              <ButtonGroup>
                <Button $variant="outline" $size="sm" onClick={() => actions.correctFix(issue)} disabled={statusBusy}>
                  <ButtonIcon><Edit size={14} /></ButtonIcon>
                  {t('list.correctFix')}
                </Button>
              </ButtonGroup>
            )}

            {demoHistory && (
              <HelperText data-testid="demo-history">{t('list.demoHistory')}</HelperText>
            )}

            {/* Work notes of a resolved issue (history view): read, and one added after the fix */}
            {issue.status === 'resolved' && (
              <WorkNotesSection
                lineId={lineId}
                issue={issue}
                user={user}
                canAdd={!demoHistory}
              />
            )}

            {/* Monitoring Controls */}
            {issue.status === 'in_progress' && may.resolve && (
              <MonitoringControls
                lineId={lineId}
                issue={issue}
                user={user}
                onUpdate={() => actions.refresh()}
              />
            )}

            {/* Waiting for parts: work stops until a part arrives */}
            {issue.status === 'in_progress' && (
              <PartsWaitControls
                lineId={lineId}
                issue={issue}
                user={user}
                canAct={may.take}
                onUpdate={() => actions.refresh()}
              />
            )}

            {diagnosing && canDiagnose && <Diagnose issue={issue} onClose={() => setDiagnosing(false)} onKept={() => actions.refresh()} />}

            {moving && may.edit && (
              <MoveReport issue={issue} lineId={String(lineId)} onMove={actions.move} onCancel={() => setMoving(false)} />
            )}

            {leaving && may.leave && (
              <OffIt issue={issue} me={user?.id} onLeave={async (one, body) => { const done = await actions.offIt(one, body); if (done) setLeaving(false); return done; }} onCancel={() => setLeaving(false)} />
            )}

            {/* Action Buttons */}
            {issue.status !== 'resolved' && issue.status !== 'long_term_action' && (
              <ButtonGroup>
                {issue.status === 'in_progress' && may.defer && !otherCall && (
                  <Button
                    $variant="warning"
                    $size="sm"
                    onClick={() => actions.defer(issue)}
                    disabled={deferBusy}
                  >
                    <ButtonIcon><PauseCircle size={14} /></ButtonIcon>
                    {deferBusy ? t('list.deferring') : t('list.defer')}
                  </Button>
                )}
                {/* The same problem is open twice on this line: fold this report into the older one */}
                {olderDuplicate && may.resolve && (
                  <Button
                    $variant="outline"
                    $size="sm"
                    onClick={() => actions.merge(issue, olderDuplicate)}
                  >
                    {t('list.mergeDuplicate')}
                  </Button>
                )}
                {/* Say you're on it, instead of a work note quietly doing it */}
                {/* "Seen, coming": the person who sent it then knows someone is on the way */}
                {may.see && (
                  <Button $variant="outline" $size="sm" onClick={() => actions.seen(issue)} disabled={statusBusy}>
                    {t('list.seen')}
                  </Button>
                )}
                {issue.status === 'open' && may.take && (
                  <ActionButton
                    onClick={() => actions.changeStatus(issue._id, 'in_progress')}
                    disabled={statusBusy}
                  >
                    {t('list.onIt')}
                  </ActionButton>
                )}
                {/* A tree that fits this call, walked step by step and kept with it */}
                {canDiagnose && !diagnosing && (
                  <Button $variant="outline" $size="sm" onClick={() => setDiagnosing(true)} disabled={statusBusy}>
                    {t('diagnose.button')}
                  </Button>
                )}
                {/* The rarer ones, behind "More" when there are two or more */}
                {moreButtons.length > 1 && (
                  <Button $variant="outline" $size="sm" onClick={() => setShowMore(open => !open)} aria-expanded={showMore}>
                    {showMore ? t('list.fewer') : t('list.more')}
                  </Button>
                )}
                {(moreButtons.length === 1 || showMore) && moreButtons}
                {closesInOneTap && may.close && (
                  <ActionButton onClick={() => actions.closeCall(issue)} $status="resolved" disabled={statusBusy}>
                    {statusBusy ? t('list.updating') : t('call.close')}
                  </ActionButton>
                )}
                {may.resolve && !closesInOneTap && (
                  <ActionButton
                    onClick={() => actions.changeStatus(issue._id, 'resolved')}
                    $status="resolved"
                    disabled={statusBusy}
                  >
                    {statusBusy ? t('list.updating') : t('list.resolve')}
                  </ActionButton>
                )}
              </ButtonGroup>
            )}

        {issue.status === 'long_term_action' && (
          <IssueDeferral issue={issue} actions={actions} may={may} statusBusy={statusBusy} deferBusy={deferBusy} />
        )}
          </IssueContent>

          {canEdit && (
            <IssueActions>
              <IssueActionButton
                $variant="edit"
                onClick={() => actions.edit(issue)}
                title={t('list.editIssue')}
              >
                <Edit size={16} />
              </IssueActionButton>
              <IssueActionButton
                $variant="delete"
                onClick={() => actions.remove(issue)}
                title={t('list.deleteIssue')}
              >
                <Trash2 size={16} />
              </IssueActionButton>
            </IssueActions>
          )}
        </IssueHeader>
      </IssueItem>
  );
}

IssueCard.propTypes = {
  issue: PropTypes.object.isRequired,
  lineId: PropTypes.string.isRequired,
  user: PropTypes.object,
  // Opened from this issue on the board
  focused: PropTypes.bool,
  // The person may edit or delete it
  canEdit: PropTypes.bool,
  statusBusy: PropTypes.bool,
  deferBusy: PropTypes.bool,
  // An older active issue for the same problem and station, if this one repeats it
  olderDuplicate: PropTypes.object,
  // A product's name in the person's language
  productNameOf: PropTypes.func.isRequired,
  // What useIssueActions returns
  actions: PropTypes.object.isRequired
};

export default IssueCard;
