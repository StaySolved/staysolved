// client/src/components/app/AIChat/ConversationSidebar.js
// Sidebar listing past conversations with "New Conversation" button.
// Groups: Today, Yesterday, This Week, Earlier.

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { mixins } from '../../../styles/app/theme';
import { useTranslation } from 'react-i18next';
import { Plus, MessageSquare, Archive, Pencil, Check, X } from 'lucide-react';
import { api } from '../../../utils/apiClient';
import { InlineSpinner } from '../common/index';

// ==================== STYLED COMPONENTS ====================

const Overlay = styled.div`
  display: none;

  @media (max-width: ${({ theme }) => theme.breakpoints.lg}) {
    display: ${({ $open }) => ($open ? 'block' : 'none')};
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.4);
    z-index: 1030;
  }
`;

const Sidebar = styled.div`
  width: 260px;
  min-width: 260px;
  border-right: 1px solid ${({ theme }) => theme.colors.neutral.border};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  display: flex;
  flex-direction: column;
  overflow: hidden;

  @media (max-width: ${({ theme }) => theme.breakpoints.lg}) {
    position: fixed;
    top: 0;
    left: 0;
    bottom: 0;
    z-index: 1040;
    box-shadow: ${({ theme }) => theme.shadows.lg};
    transform: translateX(${({ $open }) => ($open ? '0' : '-100%')});
    transition: transform 0.25s ease;
  }
`;

const SidebarHeader = styled.div`
  padding: ${({ theme }) => `${theme.spacing[3]} ${theme.spacing[3]}`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
`;

const NewConversationButton = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  width: 100%;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  background-color: ${({ theme }) => theme.colors.primary.main};
  color: white;
  border: none;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  transition: background-color ${({ theme }) => theme.transitions.fast};

  &:hover {
    background-color: ${({ theme }) => theme.colors.primary.dark};
  }
`;

const ConversationList = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: ${({ theme }) => theme.spacing[2]};

  &::-webkit-scrollbar {
    width: 4px;
  }
  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) => theme.colors.neutral.border};
    border-radius: 2px;
  }
`;

const GroupLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[2]} ${theme.spacing[1]}`};
  margin-top: ${({ theme }) => theme.spacing[2]};

  &:first-child {
    margin-top: 0;
  }
`;

// A row that opens the conversation and holds its own buttons (a <button> can't hold
// buttons or the rename box), so it is a focusable row that Enter or Space opens
const ConversationItem = styled.div.attrs({ role: 'button', tabIndex: 0 })`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  width: 100%;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[2]}`};
  background-color: ${({ $active, theme }) =>
    $active ? theme.colors.primary.light + '20' : 'transparent'};
  border: none;
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  cursor: pointer;
  text-align: left;
  transition: background-color ${({ theme }) => theme.transitions.fast};

  &:hover {
    background-color: ${({ $active, theme }) =>
      $active ? theme.colors.primary.light + '30' : theme.colors.neutral.background.main};
  }
`;

const ConversationTitle = styled.span`
  flex: 1;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const ConversationMeta = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  flex-shrink: 0;
`;

// Real buttons (they were spans: no keyboard, no name for a screen reader)
const ActionIcon = styled.button.attrs({ type: 'button' })`
  flex-shrink: 0;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  min-height: 28px;
  padding: 0;
  border: none;
  background: none;

  &:focus-visible {
    ${mixins.focusRing};
  }
  ${mixins.revealOnHover};

  ${ConversationItem}:hover & {
    opacity: 1;
  }
`;

const RenameInput = styled.input`
  flex: 1;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  border: 1px solid ${({ theme }) => theme.colors.primary.main};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  padding: 2px 4px;
  outline: none;
`;

const LoadingWrapper = styled.div`
  display: flex;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing[4]};
`;

// ==================== HELPERS ====================

function groupConversations(conversations) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const weekAgo = new Date(today);
  weekAgo.setDate(weekAgo.getDate() - 7);

  const groups = { Today: [], Yesterday: [], 'This Week': [], Earlier: [] };

  for (const conv of conversations) {
    const date = new Date(conv.lastMessageAt || conv.updatedAt);
    if (date >= today) {
      groups.Today.push(conv);
    } else if (date >= yesterday) {
      groups.Yesterday.push(conv);
    } else if (date >= weekAgo) {
      groups['This Week'].push(conv);
    } else {
      groups.Earlier.push(conv);
    }
  }

  return groups;
}

// ==================== COMPONENT ====================

function ConversationSidebar({ currentConversationId, onSelectConversation, onNewConversation, open, onClose }) {
  const { t } = useTranslation('merlin');
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');

  const fetchConversations = useCallback(async () => {
    try {
      const response = await api.ai.conversations.list({ limit: 50 });
      setConversations(response.data.conversations || []);
    } catch (err) {
      console.error('Failed to fetch conversations:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  // Refresh list when conversation changes (e.g. after first message creates a title)
  useEffect(() => {
    if (currentConversationId) {
      const timer = setTimeout(fetchConversations, 2000);
      return () => clearTimeout(timer);
    }
  }, [currentConversationId, fetchConversations]);

  const handleArchive = async (e, conversationId) => {
    e.stopPropagation();
    try {
      await api.ai.conversations.archive(conversationId);
      setConversations(prev => prev.filter(c => c._id !== conversationId));
      if (currentConversationId === conversationId) {
        onNewConversation();
      }
    } catch (err) {
      console.error('Failed to archive conversation:', err);
    }
  };

  const startRename = (e, conv) => {
    e.stopPropagation();
    setRenamingId(conv._id);
    setRenameValue(conv.title || '');
  };

  const confirmRename = async (e) => {
    e.stopPropagation();
    if (renameValue.trim() && renamingId) {
      try {
        await api.ai.conversations.rename(renamingId, renameValue.trim());
        setConversations(prev =>
          prev.map(c => c._id === renamingId ? { ...c, title: renameValue.trim() } : c)
        );
      } catch (err) {
        console.error('Failed to rename conversation:', err);
      }
    }
    setRenamingId(null);
  };

  const cancelRename = (e) => {
    e.stopPropagation();
    setRenamingId(null);
  };

  const groups = groupConversations(conversations);

  const handleSelect = (conversationId) => {
    onSelectConversation(conversationId);
    if (onClose) onClose();
  };

  const handleNew = () => {
    onNewConversation();
    if (onClose) onClose();
  };

  return (
    <>
      <Overlay $open={open} onClick={onClose} />
      <Sidebar $open={open}>
        <SidebarHeader>
          <NewConversationButton onClick={handleNew}>
            <Plus size={16} />
           {t('conversationSidebar.newConversation')}
          </NewConversationButton>
        </SidebarHeader>

        <ConversationList>
        {loading ? (
          <LoadingWrapper>
            <InlineSpinner />
          </LoadingWrapper>
        ) : conversations.length === 0 ? (
          <GroupLabel style={{ textTransform: 'none', fontWeight: 'normal' }}>
           {t('conversationSidebar.noConversationsYet')}
          </GroupLabel>
        ) : (
          Object.entries(groups).map(([label, convs]) =>
            convs.length > 0 && (
              <React.Fragment key={label}>
                <GroupLabel>{t(`conversationSidebar.groups.${label}`)}</GroupLabel>
                {convs.map(conv => (
                  <ConversationItem
                    key={conv._id}
                    $active={conv._id === currentConversationId}
                    aria-current={conv._id === currentConversationId ? 'true' : undefined}
                    onClick={() => handleSelect(conv._id)}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        handleSelect(conv._id);
                      }
                    }}
                  >
                    <MessageSquare size={14} style={{ flexShrink: 0, opacity: 0.5 }} />
                    {renamingId === conv._id ? (
                      <>
                        <RenameInput
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') confirmRename(e);
                            if (e.key === 'Escape') cancelRename(e);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={t('conversationSidebar.rename')}
                          autoFocus
                        />
                        <ActionIcon onClick={confirmRename} style={{ opacity: 1 }} aria-label={t('conversationSidebar.saveName')} title={t('conversationSidebar.saveName')}><Check size={14} aria-hidden="true" /></ActionIcon>
                        <ActionIcon onClick={cancelRename} style={{ opacity: 1 }} aria-label={t('common:actions.cancel')} title={t('common:actions.cancel')}><X size={14} aria-hidden="true" /></ActionIcon>
                      </>
                    ) : (
                      <>
                        <ConversationTitle>
                          {conv.title || t('conversationSidebar.untitled')}
                        </ConversationTitle>
                        <ConversationMeta>{conv.messageCount || 0}</ConversationMeta>
                        <ActionIcon onClick={(e) => startRename(e, conv)} aria-label={t('conversationSidebar.rename')} title={t('conversationSidebar.rename')}><Pencil size={12} aria-hidden="true" /></ActionIcon>
                        <ActionIcon onClick={(e) => handleArchive(e, conv._id)} aria-label={t('conversationSidebar.archive')} title={t('conversationSidebar.archive')}><Archive size={12} aria-hidden="true" /></ActionIcon>
                      </>
                    )}
                  </ConversationItem>
                ))}
              </React.Fragment>
            )
          )
        )}
      </ConversationList>
    </Sidebar>
    </>
  );
}

ConversationSidebar.propTypes = {
  currentConversationId: PropTypes.string,
  onSelectConversation: PropTypes.func.isRequired,
  onNewConversation: PropTypes.func.isRequired,
  open: PropTypes.bool,
  onClose: PropTypes.func
};

export default ConversationSidebar;
