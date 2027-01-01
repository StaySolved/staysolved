// client/src/components/app/AIChat/AgentTransparencyPanel.js
// Collapsible "Agent Details" panel shown below assistant messages — superadmin only.
// Shows orchestrator routing decision, per-agent breakdown (model, tokens, duration, summary).

import React, { useState } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, Brain, Cpu, Clock, Zap } from 'lucide-react';
import { AGENT_DISPLAY_NAMES } from '../../../utils/aiChatConstants';
import { pressable } from '../../../utils/pressable';

// ==================== STYLED COMPONENTS ====================

const Container = styled.div`
  margin-top: ${({ theme }) => theme.spacing[2]};
  border: 1px solid ${({ theme }) => theme.colors.secondary.main}25;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  overflow: hidden;
  background-color: ${({ theme }) => theme.colors.secondary.main}05;
`;

const Header = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  width: 100%;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  background-color: ${({ theme }) => theme.colors.secondary.main}08;
  border: none;
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  transition: background-color ${({ theme }) => theme.transitions.fast};

  &:hover {
    background-color: ${({ theme }) => theme.colors.secondary.main}15;
  }
`;

const HeaderLabel = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.secondary.main};
`;

const HeaderMeta = styled.span`
  margin-left: auto;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

const Body = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const RoutingDecision = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  padding: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  line-height: 1.4;
`;

const RoutingLabel = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const AgentRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main}30;
  border-radius: ${({ theme }) => theme.borderRadius.sm};
`;

const AgentIcon = styled.div`
  flex-shrink: 0;
  color: ${({ theme }) => theme.colors.secondary.main};
`;

const AgentInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const AgentName = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const AgentDetail = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: 2px;
`;

const Stat = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
`;

const TotalRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.main}30;
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

// ==================== HELPERS ====================

function formatDuration(ms) {
  if (!ms) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatTokens(count) {
  if (!count) return '0';
  if (count < 1000) return String(count);
  return `${(count / 1000).toFixed(1)}k`;
}

// ==================== COMPONENT ====================

function AgentTransparencyPanel({ agentMetadata }) {
  const { t } = useTranslation('merlin');
  const [isExpanded, setIsExpanded] = useState(false);

  if (!agentMetadata || !agentMetadata.agentsInvoked || agentMetadata.agentsInvoked.length === 0) {
    return null;
  }

  const { orchestratorDecision, agentsInvoked, totalTokens, totalDurationMs } = agentMetadata;

  return (
    <Container>
      <Header {...pressable(() => setIsExpanded(prev => !prev))}>
        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <Brain size={14} />
        <HeaderLabel>{t('agentTransparencyPanel.agentDetails')}</HeaderLabel>
        <HeaderMeta>
          {t('agentTransparencyPanel.summary', { count: agentsInvoked.length, tokens: formatTokens(totalTokens), duration: formatDuration(totalDurationMs) })}
        </HeaderMeta>
      </Header>

      {isExpanded && (
        <Body>
          {orchestratorDecision && (
            <RoutingDecision>
              <RoutingLabel>{t('agentTransparencyPanel.routing')} </RoutingLabel>
              {orchestratorDecision}
            </RoutingDecision>
          )}

          {agentsInvoked.map((agent, index) => (
            <AgentRow key={`${agent.agentId}-${index}`}>
              <AgentIcon><Cpu size={14} /></AgentIcon>
              <AgentInfo>
                <AgentName>{AGENT_DISPLAY_NAMES[agent.agentId] || agent.agentId}</AgentName>
                <AgentDetail>
                  <Stat>{agent.model}</Stat>
                  <Stat><Zap size={10} />{t('agentTransparencyPanel.tok', { tokens: formatTokens(agent.tokens) })}</Stat>
                  <Stat><Clock size={10} />{formatDuration(agent.durationMs)}</Stat>
                </AgentDetail>
                {agent.summary && (
                  <AgentDetail style={{ marginTop: 4 }}>
                    {agent.summary.length > 120 ? agent.summary.slice(0, 120) + '...' : agent.summary}
                  </AgentDetail>
                )}
              </AgentInfo>
            </AgentRow>
          ))}

          <TotalRow>
            <span>{t('agentTransparencyPanel.totalTokens', { tokens: formatTokens(totalTokens) })}</span>
            <span>{formatDuration(totalDurationMs)}</span>
          </TotalRow>
        </Body>
      )}
    </Container>
  );
}

AgentTransparencyPanel.propTypes = {
  agentMetadata: PropTypes.shape({
    orchestratorDecision: PropTypes.string,
    agentsInvoked: PropTypes.arrayOf(PropTypes.shape({
      agentId: PropTypes.string.isRequired,
      model: PropTypes.string,
      tokens: PropTypes.number,
      durationMs: PropTypes.number,
      summary: PropTypes.string
    })),
    totalTokens: PropTypes.number,
    totalDurationMs: PropTypes.number
  })
};

export default AgentTransparencyPanel;
