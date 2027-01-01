// client/src/components/app/AIChat/RecordedMerlin.js
// Merlin on the demo site. The demo never calls an AI, so Merlin offers a few questions
// about the demo plant with answers recorded once from the real Merlin
// (GET /api/demo/merlin; recorded by server/simulator/recordMerlin.js).

import React, { useState, useEffect, useRef, useCallback } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { MessageCircle } from 'lucide-react';
import { api } from '../../../utils/apiClient';
import { BOT_CONFIG } from '../../../utils/aiChatConstants';
import { APP_NAME } from '../../../constants/app';
import {
  Button,
  DashboardContainer,
  DashboardSection,
  ListContainer,
  LoadingSpinner,
  MessageBanner,
  PageContainer,
  PageTitle,
  Content,
  ErrorMessage
} from '../common';
import MessageBubble from './MessageBubble';

// Under each answer: visitors share the plant, so today's changes aren't in the recording

// ==================== STYLED COMPONENTS ====================

const Questions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[3]};
`;

const QuestionButton = styled(Button)`
  text-align: left;
  white-space: normal;
`;

const Conversation = styled(ListContainer)`
  list-style: none;
  margin: ${({ theme }) => theme.spacing[4]} 0 0;
  padding: 0;
`;

const Intro = styled.p`
  margin: 0;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};

  svg {
    color: ${({ theme }) => theme.colors.secondary.main};
    flex-shrink: 0;
  }
`;

// ==================== COMPONENT ====================

function RecordedMerlin() {
  const { t } = useTranslation('merlin');
  const [answers, setAnswers] = useState(null);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState([]);
  const endRef = useRef(null);

  useEffect(() => {
    api.demo.merlin()
      .then(response => setAnswers(response.data?.answers || []))
      .catch(() => setError(t('recordedMerlin.merlinSRecordedAnswersCould')));
  }, [t]);

  useEffect(() => {
    if (messages.length > 0) endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const ask = useCallback((item) => {
    setMessages(prev => [
      ...prev,
      { id: `q${prev.length}`, text: item.question, isUser: true },
      { id: `a${prev.length}`, text: item.answer, isUser: false, toolResults: item.toolResults, note: t('recordedMerlin.note') }
    ]);
  }, [t]);

  const asked = new Set(messages.filter(m => m.isUser).map(m => m.text));

  return (
    <PageContainer>
      <Content>
        <PageTitle>{BOT_CONFIG.NAME}</PageTitle>
        <DashboardContainer>
          <MessageBanner $variant="info">
            {t('recordedMerlin.theseAnswersWereRecordedFrom', { nAME: BOT_CONFIG.NAME, nAME2: BOT_CONFIG.NAME, aPP_NAME: APP_NAME })}
          </MessageBanner>

          <DashboardSection>
            {error && <ErrorMessage>{error}</ErrorMessage>}
            {!answers && !error && <LoadingSpinner />}
            {answers && answers.length === 0 && (
              <Intro>{t('recordedMerlin.noAnswersHaveBeenRecorded')}</Intro>
            )}
            {answers && answers.length > 0 && (
              <>
                <Intro>
                  <MessageCircle size={16} />
                  {t('recordedMerlin.pickAQuestionToSee', { nAME: BOT_CONFIG.NAME })}
                </Intro>
                <Questions>
                  {answers.map(item => (
                    <QuestionButton
                      key={item.question}
                      $variant="outline"
                      onClick={() => ask(item)}
                      disabled={asked.has(item.question)}
                    >
                      {item.question}
                    </QuestionButton>
                  ))}
                </Questions>
              </>
            )}

            {messages.length > 0 && (
              <Conversation as="ul">
                {messages.map(message => (
                  <MessageBubble key={message.id} message={message} />
                ))}
                <div ref={endRef} />
              </Conversation>
            )}
          </DashboardSection>
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}

export default RecordedMerlin;
