// client/src/components/app/AIChat/MessageBubble.js
// Encapsulates user/assistant message rendering with markdown, tools, proposals, and agent transparency.

import React, { useState, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { MessageCircle, FileText } from 'lucide-react';
import { BOT_CONFIG, UI_TEXT } from '../../../utils/aiChatConstants';
import ToolResultCard from './ToolResultCard';
import ProposalCard from './ProposalCard';
import AgentTransparencyPanel from './AgentTransparencyPanel';
import PageReferenceViewer from './PageReferenceViewer';

// ==================== STYLED COMPONENTS ====================

const Bubble = styled.li`
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme, $isUser }) =>
    $isUser ? theme.colors.primary.light + '20' : theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  max-width: 95%;
  word-wrap: break-word;
  box-shadow: ${({ theme }) => theme.shadows.sm};
  margin-left: ${({ $isUser }) => ($isUser ? 'auto' : '0')};
  position: relative;

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    padding: ${({ theme }) => theme.spacing[4]};
    max-width: 85%;
  }

  ${({ $isUser, theme }) => !$isUser && `
    border-left: 3px solid ${theme.colors.secondary.main};
  `}

  ${({ $isError, theme }) => $isError && `
    background-color: ${theme.colors.status.error}20;
    border-left: 3px solid ${theme.colors.status.error};
  `}
`;

const Author = styled.strong`
  color: ${({ theme, $isUser }) =>
    $isUser ? theme.colors.primary.text : theme.colors.secondary.main};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const AuthorHeader = styled.div`
  display: flex;
  align-items: center;
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const Note = styled.p`
  margin: ${({ theme }) => theme.spacing[3]} 0 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const MarkdownContent = styled.div`
  line-height: 1.6;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};

  p {
    margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;
    &:last-child { margin-bottom: 0; }
  }

  h1, h2, h3, h4, h5, h6 {
    margin: ${({ theme }) => theme.spacing[3]} 0 ${({ theme }) => theme.spacing[2]} 0;
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
    color: ${({ theme }) => theme.colors.neutral.text.primary};
    &:first-child { margin-top: 0; }
  }
  h1 { font-size: ${({ theme }) => theme.typography.fontSizes.lg}; }
  h2 { font-size: ${({ theme }) => theme.typography.fontSizes.base}; }
  h3 { font-size: ${({ theme }) => theme.typography.fontSizes.sm}; font-weight: ${({ theme }) => theme.typography.fontWeights.semibold}; }

  ul, ol {
    margin: ${({ theme }) => theme.spacing[1]} 0 ${({ theme }) => theme.spacing[2]} 0;
    padding-left: ${({ theme }) => theme.spacing[5]};
  }

  /* The chat list has no bullets, and lists inherit that */
  ul { list-style: disc; }
  ol { list-style: decimal; }

  li {
    margin-bottom: ${({ theme }) => theme.spacing[1]};
    &:last-child { margin-bottom: 0; }
  }

  strong {
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
    color: ${({ theme }) => theme.colors.neutral.text.primary};
  }

  em { font-style: italic; }

  code {
    background: ${({ theme }) => theme.colors.neutral.background.main};
    padding: 1px 4px;
    border-radius: 3px;
    font-size: 0.9em;
    font-family: 'SFMono-Regular', Consolas, monospace;
  }

  pre {
    background: ${({ theme }) => theme.colors.neutral.background.main};
    padding: ${({ theme }) => theme.spacing[3]};
    border-radius: ${({ theme }) => theme.borderRadius.base};
    overflow-x: auto;
    margin: ${({ theme }) => theme.spacing[2]} 0;
    code { background: none; padding: 0; }
  }

  blockquote {
    border-left: 3px solid ${({ theme }) => theme.colors.primary.main};
    margin: ${({ theme }) => theme.spacing[2]} 0;
    padding: ${({ theme }) => theme.spacing[1]} ${({ theme }) => theme.spacing[3]};
    color: ${({ theme }) => theme.colors.neutral.text.secondary};
    background: ${({ theme }) => theme.colors.neutral.background.main};
    border-radius: 0 ${({ theme }) => theme.borderRadius.base} ${({ theme }) => theme.borderRadius.base} 0;
  }

  hr {
    border: none;
    border-top: 1px solid ${({ theme }) => theme.colors.neutral.border};
    margin: ${({ theme }) => theme.spacing[3]} 0;
  }

  table {
    border-collapse: collapse;
    width: 100%;
    margin: ${({ theme }) => theme.spacing[2]} 0;
  }

  th, td {
    border: 1px solid ${({ theme }) => theme.colors.neutral.border};
    padding: ${({ theme }) => theme.spacing[2]};
    text-align: left;
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  }

  th {
    background: ${({ theme }) => theme.colors.neutral.background.main};
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  }
`;

const PageRefLink = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: ${({ theme }) => theme.colors.secondary.light}20;
  color: ${({ theme }) => theme.colors.secondary.main};
  border: 1px solid ${({ theme }) => theme.colors.secondary.light};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  padding: 2px 8px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  cursor: pointer;
  text-decoration: none;
  &:hover {
    background: ${({ theme }) => theme.colors.secondary.light}40;
    text-decoration: none;
  }
`;

// ==================== COMPONENT ====================

function MessageBubble({ message, showAgentDetails = false }) {
  const { t } = useTranslation('merlin');
  const [pageViewer, setPageViewer] = useState(null);

  const handlePageRefClick = useCallback((docId, pageNum, title) => {
    setPageViewer({ documentId: docId, pageNumber: pageNum, sourceTitle: title });
  }, []);

  // Custom markdown renderers for page-ref links (kept between renders: a new one each time
  // made React throw the links away and build them again)
  const markdownComponents = useMemo(() => ({
    a: ({ href, children }) => {
      // Check for page-ref protocol: page-ref:DOCUMENT_ID:PAGE_NUMBER
      const pageRefMatch = href?.match(/^page-ref:([a-f0-9]{24}):(\d+)$/);
      if (pageRefMatch) {
        const [, docId, page] = pageRefMatch;
        const pageNum = parseInt(page, 10);
        const title = typeof children === 'string' ? children : String(children);
        return (
          <PageRefLink
            onClick={() => handlePageRefClick(docId, pageNum, title)}
            title={t('messageBubble.viewPage', { pageNum })}
          >
            <FileText size={12} />
            {children}
          </PageRefLink>
        );
      }
      // Regular link
      return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
    }
  }), [handlePageRefClick, t]);

  return (
    <Bubble
      $isUser={message.isUser}
      $isError={message.isError}
      data-testid={`chat-message-${message.id}`}
    >
      <AuthorHeader>
        <Author $isUser={message.isUser}>
          {message.isUser ? (
            UI_TEXT.USER_LABEL
          ) : (
            <>
              <MessageCircle size={16} />
              {BOT_CONFIG.NAME}
            </>
          )}
        </Author>
      </AuthorHeader>

      {message.isUser ? (
        <div style={{ lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{message.text}</div>
      ) : (
        <>
          <MarkdownContent>
            <ReactMarkdown
              components={markdownComponents}
              urlTransform={(url) => {
                // Allow page-ref protocol for document page links
                if (url.startsWith('page-ref:')) return url;
                return defaultUrlTransform(url);
              }}
            >{message.text}</ReactMarkdown>
          </MarkdownContent>

          {message.toolResults?.length > 0 && (
            <ToolResultCard toolResults={message.toolResults} />
          )}

          {message.note && <Note>{message.note}</Note>}

          {message.proposals?.map((proposal, pIdx) => (
            <ProposalCard key={`proposal-${message.id}-${pIdx}`} proposal={proposal} />
          ))}

          {showAgentDetails && message.agentMetadata && (
            <AgentTransparencyPanel agentMetadata={message.agentMetadata} />
          )}
        </>
      )}

      {pageViewer && (
        <PageReferenceViewer
          documentId={pageViewer.documentId}
          pageNumber={pageViewer.pageNumber}
          sourceTitle={pageViewer.sourceTitle}
          totalPages={0}
          onClose={() => setPageViewer(null)}
        />
      )}
    </Bubble>
  );
}

MessageBubble.propTypes = {
  message: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
    text: PropTypes.string.isRequired,
    isUser: PropTypes.bool,
    isError: PropTypes.bool,
    toolResults: PropTypes.array,
    note: PropTypes.string,
    proposals: PropTypes.array,
    agentMetadata: PropTypes.object
  }).isRequired,
  showAgentDetails: PropTypes.bool
};

export default MessageBubble;
