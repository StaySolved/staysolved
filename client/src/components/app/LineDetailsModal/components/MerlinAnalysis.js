// client/src/components/app/LineDetailsModal/components/MerlinAnalysis.js
// What Merlin made of an open issue (likely causes, actions that worked before, whether
// it keeps coming back), folded shut until asked for. The analysis is stored on the issue.

import React, { useState } from 'react';

import PropTypes from 'prop-types';

import styled from 'styled-components';
import { useTranslation, Trans } from 'react-i18next';

import { AlertTriangle, Sparkles } from 'lucide-react';

const MerlinAnalysisContainer = styled.div`
  margin-top: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  background: ${({ theme }) => theme.colors.primary.main}08;
  border: 1px solid ${({ theme }) => theme.colors.primary.main}20;
  border-radius: ${({ theme }) => theme.borderRadius.base};
`;

const MerlinAnalysisHeader = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  width: 100%;
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.primary.text};
`;

const MerlinHeaderTimestamp = styled.span`
  margin-left: auto;
  font-size: 10px;
  font-weight: ${({ theme }) => theme.typography.fontWeights.normal};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const AnalysisBody = styled.div`
  margin-top: ${({ theme }) => theme.spacing[2]};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const AnalysisSectionLabel = styled.span`
  font-size: 10px;
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-right: ${({ theme }) => theme.spacing[2]};
  flex-shrink: 0;
`;

const AnalysisChipRow = styled.div`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const AnalysisChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px ${({ theme }) => theme.spacing[2]};
  background: ${({ theme }) => theme.colors.neutral.background};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: 999px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  white-space: nowrap;
`;

const ChipConfidence = styled.span`
  font-size: 10px;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const AnalysisSummaryText = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin: 0;
  line-height: 1.4;
`;

const PatternAlertInline = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px ${({ theme }) => theme.spacing[2]};
  background: ${({ theme }) => theme.colors.status.warning}15;
  border: 1px solid ${({ theme }) => theme.colors.status.warning}40;
  border-radius: 999px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.status.warning};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

export function MerlinAnalysis({ analysis }) {
  const [expanded, setExpanded] = useState(false);
  const { t } = useTranslation('issues');

  if (!analysis || !analysis.analyzedAt) return null;

  const timeAgo = (() => {
    const diff = Date.now() - new Date(analysis.analyzedAt).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return t('common:time.justNow');
    if (mins < 60) return t('common:time.minutesShort', { count: mins });
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return t('common:time.hoursShort', { count: hrs });
    return t('common:time.daysShort', { count: Math.floor(hrs / 24) });
  })();

  return (
    <MerlinAnalysisContainer>
      <MerlinAnalysisHeader onClick={() => setExpanded(prev => !prev)}>
        <Sparkles size={12} />
        {t('merlin.title')}
        {analysis.patternAlert?.isRecurring && (
          <PatternAlertInline>
            <AlertTriangle size={10} />
            {t('merlin.recurring')}
          </PatternAlertInline>
        )}
        <MerlinHeaderTimestamp>{timeAgo}</MerlinHeaderTimestamp>
      </MerlinAnalysisHeader>

      {expanded && (
        <AnalysisBody>
          {analysis.patternAlert?.isRecurring && (
            <AnalysisSummaryText>
              <Trans t={t} i18nKey="merlin.pattern" values={{ cause: analysis.patternAlert.rootCause, count: analysis.patternAlert.count, timeframe: analysis.patternAlert.timeframe }} components={{ strong: <strong /> }} />
            </AnalysisSummaryText>
          )}

          {analysis.suggestedRootCauses?.length > 0 && (
            <AnalysisChipRow>
              <AnalysisSectionLabel>{t('merlin.causes')}</AnalysisSectionLabel>
              {analysis.suggestedRootCauses.map(s => (
                <AnalysisChip key={s.key}>
                  {s.label} <ChipConfidence>{s.confidence}%</ChipConfidence>
                </AnalysisChip>
              ))}
            </AnalysisChipRow>
          )}

          {analysis.suggestedActions?.length > 0 && (
            <AnalysisChipRow>
              <AnalysisSectionLabel>{t('merlin.actions')}</AnalysisSectionLabel>
              {analysis.suggestedActions.map(s => (
                <AnalysisChip key={s.key}>
                  {s.label} <ChipConfidence>{s.confidence}%</ChipConfidence>
                </AnalysisChip>
              ))}
            </AnalysisChipRow>
          )}

          {analysis.summary && (
            <AnalysisSummaryText>{analysis.summary}</AnalysisSummaryText>
          )}
        </AnalysisBody>
      )}
    </MerlinAnalysisContainer>
  );
}

MerlinAnalysis.propTypes = {
  analysis: PropTypes.shape({
    suggestedRootCauses: PropTypes.array,
    suggestedActions: PropTypes.array,
    summary: PropTypes.string,
    patternAlert: PropTypes.object,
    analyzedAt: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)])
  })
};

export default MerlinAnalysis;
