// client/src/components/app/AIChat/ToolResultCard.js
// Collapsible "Data Retrieved" section shown in chat messages when Merlin uses tools

import React, { useState } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, Database, Search, BarChart3, Wrench, FileText, Thermometer, GitBranch, Eye } from 'lucide-react';
import { TOOL_DISPLAY_NAMES } from '../../../utils/aiChatConstants';
import i18n from '../../../i18n';
import { pressable } from '../../../utils/pressable';

// ==================== STYLED COMPONENTS ====================

const Container = styled.div`
  margin-top: ${({ theme }) => theme.spacing[2]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  overflow: hidden;
`;

const Header = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  width: 100%;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border: none;
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  transition: background-color ${({ theme }) => theme.transitions.fast};

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.dark || theme.colors.neutral.border.main};
  }
`;

const HeaderLabel = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const ToolCount = styled.span`
  margin-left: auto;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

const ToolList = styled.div`
  padding: ${({ theme }) => theme.spacing[2]};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const ToolItem = styled.div`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main}50;
`;

const ToolIcon = styled.div`
  flex-shrink: 0;
  color: ${({ theme }) => theme.colors.primary.text};
  margin-top: 2px;
`;

const ToolInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const ToolName = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const ToolSummary = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-top: 2px;
  line-height: 1.4;
`;

// ==================== HELPERS ====================

const TOOL_ICONS = {
  query_data: Database,
  get_line_context: Wrench,
  get_line_parameters: Thermometer,
  get_diagnostic_tree: GitBranch,
  search_everything: Search,
  get_statistics: BarChart3,
  query_work_notes: FileText,
  view_document_page: Eye
};

function getToolIcon(toolName) {
  return TOOL_ICONS[toolName] || Database;
}

function getToolSummaryText(toolResult) {
  if (!toolResult) return '';

  // Server sends a pre-computed summary string from merlinTools.summarizeToolResult()
  if (toolResult.summary) return toolResult.summary;

  const displayName = TOOL_DISPLAY_NAMES[toolResult.toolName] || toolResult.toolName;
  return i18n.t('merlin:toolResultCard.completed', { displayName });
}

// ==================== COMPONENT ====================

function ToolResultCard({ toolResults }) {
  const { t } = useTranslation('merlin');
  const [isExpanded, setIsExpanded] = useState(false);

  if (!toolResults || toolResults.length === 0) return null;

  return (
    <Container>
      <Header {...pressable(() => setIsExpanded(prev => !prev))}>
        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <Database size={14} />
        <HeaderLabel>{t('toolResultCard.dataRetrieved')}</HeaderLabel>
        <ToolCount>{t('toolResultCard.toolsUsed', { count: toolResults.length })}</ToolCount>
      </Header>
      {isExpanded && (
        <ToolList>
          {toolResults.map((toolResult, index) => {
            const IconComponent = getToolIcon(toolResult.toolName);
            const displayName = TOOL_DISPLAY_NAMES[toolResult.toolName] || toolResult.toolName;
            const summary = getToolSummaryText(toolResult);

            return (
              <ToolItem key={`${toolResult.toolName}-${index}`}>
                <ToolIcon><IconComponent size={14} /></ToolIcon>
                <ToolInfo>
                  <ToolName>{displayName}</ToolName>
                  {summary && <ToolSummary>{summary}</ToolSummary>}
                </ToolInfo>
              </ToolItem>
            );
          })}
        </ToolList>
      )}
    </Container>
  );
}

ToolResultCard.propTypes = {
  toolResults: PropTypes.arrayOf(PropTypes.shape({
    toolName: PropTypes.string.isRequired,
    summary: PropTypes.string,
    type: PropTypes.string
  }))
};

export default ToolResultCard;
