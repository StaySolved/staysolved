// client/src/components/app/AIChat/ProposalCard.js
// Actionable proposal cards rendered in chat messages when Merlin suggests actions

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Calendar, Edit3, AlertTriangle, ArrowRight, Shield, GraduationCap } from 'lucide-react';
import { PROPOSAL_TYPES } from '../../../utils/aiChatConstants';
import { usePlantTerms } from '../../../hooks';
import i18n from '../../../i18n';

// ==================== STYLED COMPONENTS ====================

const Card = styled.div`
  margin-top: ${({ theme }) => theme.spacing[2]};
  border: 1px solid ${({ theme, $variant }) =>
    $variant === 'warning' ? theme.colors.status.warning + '40'
    : theme.colors.primary.main + '25'};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  overflow: hidden;
  background-color: ${({ theme, $variant }) =>
    $variant === 'warning' ? theme.colors.status.warning + '08'
    : theme.colors.primary.main + '05'};
`;

const CardHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.main}30;
`;

const CardIcon = styled.div`
  flex-shrink: 0;
  color: ${({ theme, $variant }) =>
    $variant === 'warning' ? theme.colors.status.warning
    : theme.colors.primary.text};
`;

const CardTitle = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const CardBody = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
`;

const ProposalDetail = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  line-height: 1.5;
  margin-bottom: ${({ theme }) => theme.spacing[2]};

  &:last-child {
    margin-bottom: 0;
  }
`;

const DetailLabel = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  text-transform: uppercase;
  letter-spacing: 0.5px;
  display: block;
  margin-bottom: 2px;
`;

const CardFooter = styled.div`
  display: flex;
  justify-content: flex-end;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.main}30;
`;

const ActionButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[3]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.primary.text};
  background: none;
  border: 1px solid ${({ theme }) => theme.colors.primary.main}40;
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.fast};

  &:hover {
    background-color: ${({ theme }) => theme.colors.primary.main}10;
    border-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

// ==================== PROPOSAL RENDERERS ====================

/** The card's footer: one button that opens the page where the proposal can be acted on */
function OpenPage({ to, label }) {
  const navigate = useNavigate();
  return (
    <CardFooter>
      <ActionButton type="button" onClick={() => navigate(to)}>
        {label} <ArrowRight size={14} aria-hidden="true" />
      </ActionButton>
    </CardFooter>
  );
}

OpenPage.propTypes = {
  to: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired
};

function PMTaskProposal({ proposal }) {
  const { t } = useTranslation('merlin');
  return (
    <>
      <CardBody>
        <ProposalDetail>
          <DetailLabel>{t('proposalCard.suggestedPmTask')}</DetailLabel>
          {proposal.title}
        </ProposalDetail>
        {proposal.description && (
          <ProposalDetail>
            <DetailLabel>{t('proposalCard.description')}</DetailLabel>
            {proposal.description}
          </ProposalDetail>
        )}
        {proposal.frequency && (
          <ProposalDetail>
            <DetailLabel>{t('proposalCard.frequency')}</DetailLabel>
            {proposal.frequency}
          </ProposalDetail>
        )}
        {proposal.rationale && (
          <ProposalDetail>
            <DetailLabel>{t('proposalCard.rationale')}</DetailLabel>
            {proposal.rationale}
          </ProposalDetail>
        )}
      </CardBody>
      <OpenPage to="/pm" label={t('proposalCard.viewPmModule')} />
    </>
  );
}

function IssueUpdateProposal({ proposal }) {
  const { t } = useTranslation('merlin');
  return (
    <>
      <CardBody>
        {proposal.issueDescription && (
          <ProposalDetail>
            <DetailLabel>{t('proposalCard.issue')}</DetailLabel>
            {proposal.issueDescription}
          </ProposalDetail>
        )}
        {proposal.suggestedAction && (
          <ProposalDetail>
            <DetailLabel>{t('proposalCard.suggestedAction')}</DetailLabel>
            {proposal.suggestedAction}
          </ProposalDetail>
        )}
        {proposal.rationale && (
          <ProposalDetail>
            <DetailLabel>{t('proposalCard.rationale')}</DetailLabel>
            {proposal.rationale}
          </ProposalDetail>
        )}
      </CardBody>
      {/* An issue is opened in its line's window on the board */}
      {proposal.lineId && (
        <OpenPage to={`/dashboard?line=${proposal.lineId}`} label={t('proposalCard.viewIssue')} />
      )}
    </>
  );
}

function RecurringPatternProposal({ proposal }) {
  const { t } = useTranslation('merlin');
  const terms = usePlantTerms();
  return (
    <CardBody>
      {proposal.pattern && (
        <ProposalDetail>
          <DetailLabel>{t('proposalCard.patternDetected')}</DetailLabel>
          {proposal.pattern}
        </ProposalDetail>
      )}
      {proposal.count !== undefined && (
        <ProposalDetail>
          <DetailLabel>{t('proposalCard.occurrences')}</DetailLabel>
          {proposal.timeframe ? t('proposalCard.timesIn', { count: proposal.count, timeframe: proposal.timeframe }) : t('proposalCard.times', { count: proposal.count })}
        </ProposalDetail>
      )}
      {proposal.affectedLines?.length > 0 && (
        <ProposalDetail>
          <DetailLabel>{t('proposalCard.affected', { lines: terms.lines })}</DetailLabel>
          {proposal.affectedLines.join(', ')}
        </ProposalDetail>
      )}
      {proposal.recommendation && (
        <ProposalDetail>
          <DetailLabel>{t('proposalCard.recommendation')}</DetailLabel>
          {proposal.recommendation}
        </ProposalDetail>
      )}
    </CardBody>
  );
}

function SafetyActionProposal({ proposal }) {
  const { t } = useTranslation('merlin');
  return (
    <>
      <CardBody>
        {proposal.actionDescription && (
          <ProposalDetail>
            <DetailLabel>{t('proposalCard.suggestedAction')}</DetailLabel>
            {proposal.actionDescription}
          </ProposalDetail>
        )}
        {proposal.actionType && (
          <ProposalDetail>
            <DetailLabel>{t('proposalCard.actionType')}</DetailLabel>
            {proposal.actionType.replace(/_/g, ' ')}
          </ProposalDetail>
        )}
        {proposal.affectedArea && (
          <ProposalDetail>
            <DetailLabel>{t('proposalCard.affectedArea')}</DetailLabel>
            {proposal.affectedArea}
          </ProposalDetail>
        )}
        {proposal.rationale && (
          <ProposalDetail>
            <DetailLabel>{t('proposalCard.rationale')}</DetailLabel>
            {proposal.rationale}
          </ProposalDetail>
        )}
      </CardBody>
      {proposal.incidentNumber && <OpenPage to="/safety" label={t('proposalCard.viewSafetyModule')} />}
    </>
  );
}

function TrainingAssignmentProposal({ proposal }) {
  const { t } = useTranslation('merlin');
  return (
    <>
      <CardBody>
        {proposal.trainingTitle && (
          <ProposalDetail>
            <DetailLabel>{t('proposalCard.suggestedTraining')}</DetailLabel>
            {proposal.trainingTitle}
          </ProposalDetail>
        )}
        {proposal.category && (
          <ProposalDetail>
            <DetailLabel>{t('proposalCard.category')}</DetailLabel>
            {proposal.category}
          </ProposalDetail>
        )}
        {proposal.targetAudience && (
          <ProposalDetail>
            <DetailLabel>{t('proposalCard.targetAudience')}</DetailLabel>
            {proposal.targetAudience}
          </ProposalDetail>
        )}
        {proposal.rationale && (
          <ProposalDetail>
            <DetailLabel>{t('proposalCard.rationale')}</DetailLabel>
            {proposal.rationale}
          </ProposalDetail>
        )}
      </CardBody>
      <OpenPage to="/training" label={t('proposalCard.viewTrainingModule')} />
    </>
  );
}

// ==================== MAIN COMPONENT ====================

const PROPOSAL_CONFIG = {
  [PROPOSAL_TYPES.PM_TASK]: {
    icon: Calendar,
    get title() { return i18n.t('merlin:proposalCard.pmTaskSuggestion'); },
    variant: 'primary',
    Component: PMTaskProposal
  },
  [PROPOSAL_TYPES.ISSUE_UPDATE]: {
    icon: Edit3,
    get title() { return i18n.t('merlin:proposalCard.issueUpdateSuggestion'); },
    variant: 'primary',
    Component: IssueUpdateProposal
  },
  [PROPOSAL_TYPES.RECURRING_PATTERN]: {
    icon: AlertTriangle,
    get title() { return i18n.t('merlin:proposalCard.recurringPatternAlert'); },
    variant: 'warning',
    Component: RecurringPatternProposal
  },
  [PROPOSAL_TYPES.SAFETY_ACTION]: {
    icon: Shield,
    get title() { return i18n.t('merlin:proposalCard.safetyActionSuggestion'); },
    variant: 'warning',
    Component: SafetyActionProposal
  },
  [PROPOSAL_TYPES.TRAINING_ASSIGNMENT]: {
    icon: GraduationCap,
    get title() { return i18n.t('merlin:proposalCard.trainingSuggestion'); },
    variant: 'primary',
    Component: TrainingAssignmentProposal
  }
};

function ProposalCard({ proposal }) {
  if (!proposal || !proposal.proposalType) return null;

  const config = PROPOSAL_CONFIG[proposal.proposalType];
  if (!config) return null;

  const { icon: IconComponent, title, variant, Component } = config;

  return (
    <Card $variant={variant}>
      <CardHeader>
        <CardIcon $variant={variant}>
          <IconComponent size={16} />
        </CardIcon>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <Component proposal={proposal} />
    </Card>
  );
}

ProposalCard.propTypes = {
  proposal: PropTypes.shape({
    proposalType: PropTypes.oneOf(Object.values(PROPOSAL_TYPES)).isRequired,
    title: PropTypes.string,
    description: PropTypes.string,
    frequency: PropTypes.string,
    rationale: PropTypes.string,
    issueId: PropTypes.string,
    lineId: PropTypes.string,
    issueDescription: PropTypes.string,
    suggestedAction: PropTypes.string,
    pattern: PropTypes.string,
    count: PropTypes.number,
    timeframe: PropTypes.string,
    affectedLines: PropTypes.arrayOf(PropTypes.string),
    recommendation: PropTypes.string
  })
};

PMTaskProposal.propTypes = { proposal: PropTypes.object.isRequired };
IssueUpdateProposal.propTypes = { proposal: PropTypes.object.isRequired };
RecurringPatternProposal.propTypes = { proposal: PropTypes.object.isRequired };
SafetyActionProposal.propTypes = { proposal: PropTypes.object.isRequired };
TrainingAssignmentProposal.propTypes = { proposal: PropTypes.object.isRequired };

export default ProposalCard;
