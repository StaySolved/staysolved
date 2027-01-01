// client/src/components/app/KaizenManagement/KaizenLeaderboard.js
// Kaizen contributors leaderboard with responsive table/card layout

// 1. React and React hooks
import React from 'react';
import { useTranslation } from 'react-i18next';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Icons (lucide-react ONLY)
import { Trophy, Award, Medal, Users } from 'lucide-react';

// 4. Custom hooks
import { useKaizenLeaderboard } from '../../../hooks';

// 5. Common components
import {
  PageContainer,
  Content,
  PageTitle,
  ErrorMessage,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  StatsGrid,
  StatCardComponent,
  LoadingSpinner,
  EmptyState,
  Table,
  Th,
  Td,
  Badge,
  SecondaryText,
  // Responsive components
  ResponsiveTableContainer,
  MobileCardsList,
  StatusCard,
  StatusCardHeader,
  StatusCardTitle,
  StatusCardDetail,
  StatusCardLabel
} from '../common';

// ============= CONSTANTS =============

const RANK_CONFIG = {
  1: { color: '#f59e0b', icon: Trophy, label: '1st', variant: 'warning' },
  2: { color: '#94a3b8', icon: Award, label: '2nd', variant: 'neutral' },
  3: { color: '#cd7f32', icon: Medal, label: '3rd', variant: 'warning' },
  default: { color: '#6b7280', icon: Users, label: '', variant: 'neutral' }
};

// ============= HELPER FUNCTIONS =============

const getRankConfig = (rank) => RANK_CONFIG[rank] || RANK_CONFIG.default;

const formatScore = (score) => score > 0 ? `+${score}` : score.toString();

// ============= COMPONENT =============

function KaizenLeaderboard() {
  const { t } = useTranslation('improve');
  const {
    contributors,
    loading,
    error,
    formattedLastUpdate,
    totalSuggestions,
    bestScore,
    contributorCount
  } = useKaizenLeaderboard();

  if (loading && contributors.length === 0) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('kaizenLeaderboard.kaizenLeaderboard')}</PageTitle>
          <LoadingSpinner message={t('kaizenLeaderboard.loadingLeaderboardData')} />
        </Content>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('kaizenLeaderboard.kaizenLeaderboard')}</PageTitle>

        {error && <ErrorMessage>{error}</ErrorMessage>}

        {/* ============= STATS OVERVIEW ============= */}
        {contributors.length > 0 && (
          <StatsGrid>
            <StatCardComponent
              title={t('kaizenLeaderboard.topContributors')}
              value={contributorCount}
              variant="blue"
            />
            <StatCardComponent
              title={t('kaizenLeaderboard.bestScore')}
              value={formatScore(bestScore)}
              variant="green"
            />
            <StatCardComponent
              title={t('kaizenLeaderboard.totalSuggestions')}
              value={totalSuggestions}
              variant="orange"
            />
            <StatCardComponent
              title=""
              value=""
              variant="neutral"
            />
          </StatsGrid>
        )}

        <Card>
          <CardHeader>
            <CardTitle>
              <Trophy size={20} style={{ marginRight: '8px' }} />
              {t('kaizenLeaderboard.communityLeaderboard')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {contributors.length > 0 ? (
              <>
                {/* ============= MOBILE VIEW - Cards ============= */}
                <MobileCardsList>
                  {contributors.map((contributor, index) => {
                    const rank = index + 1;
                    const config = getRankConfig(rank);
                    const IconComponent = config.icon;
                    
                    return (
                      <StatusCard
                        key={contributor._id}
                        $statusColor={config.color}
                        data-testid={`contributor-mobile-${rank}`}
                      >
                        <StatusCardHeader>
                          <StatusCardTitle>{contributor.user.name}</StatusCardTitle>
                          <Badge $variant={config.variant}>
                            <IconComponent size={12} />
                            #{rank}
                          </Badge>
                        </StatusCardHeader>
                        <StatusCardDetail>
                          <StatusCardLabel>{t('kaizenLeaderboard.score')}</StatusCardLabel>
                          <span style={{ 
                            color: contributor.totalScore > 0 ? '#10b981' : contributor.totalScore < 0 ? '#ef4444' : 'inherit',
                            fontWeight: 600
                          }}>
                            {formatScore(contributor.totalScore)}
                          </span>
                        </StatusCardDetail>
                        <StatusCardDetail>
                          <StatusCardLabel>{t('kaizenLeaderboard.suggestions')}</StatusCardLabel>
                          {contributor.totalSuggestions}
                        </StatusCardDetail>
                        <StatusCardDetail $noMargin>
                          <StatusCardLabel>{t('kaizenLeaderboard.approved')}</StatusCardLabel>
                          {contributor.approvedSuggestions}
                        </StatusCardDetail>
                      </StatusCard>
                    );
                  })}
                </MobileCardsList>

                {/* ============= DESKTOP VIEW - Table ============= */}
                <ResponsiveTableContainer>
                  <Table>
                    <thead>
                      <tr>
                        <Th>{t('kaizenLeaderboard.rank')}</Th>
                        <Th>{t('kaizenLeaderboard.contributor')}</Th>
                        <Th style={{ textAlign: 'center' }}>{t('kaizenLeaderboard.score2')}</Th>
                        <Th style={{ textAlign: 'center' }}>{t('kaizenLeaderboard.suggestions2')}</Th>
                        <Th style={{ textAlign: 'center' }}>{t('kaizenLeaderboard.approved2')}</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {contributors.map((contributor, index) => {
                        const rank = index + 1;
                        const config = getRankConfig(rank);
                        const IconComponent = config.icon;
                        
                        return (
                          <tr key={contributor._id} data-testid={`contributor-row-${rank}`}>
                            <Td>
                              <Badge $variant={config.variant}>
                                <IconComponent size={14} />
                                #{rank}
                              </Badge>
                            </Td>
                            <Td style={{ fontWeight: 500 }}>
                              {contributor.user.name}
                            </Td>
                            <Td style={{ 
                              textAlign: 'center',
                              fontWeight: 600,
                              color: contributor.totalScore > 0 ? '#10b981' : contributor.totalScore < 0 ? '#ef4444' : 'inherit'
                            }}>
                              {formatScore(contributor.totalScore)}
                            </Td>
                            <Td style={{ textAlign: 'center' }}>
                              {contributor.totalSuggestions}
                            </Td>
                            <Td style={{ textAlign: 'center' }}>
                              {contributor.approvedSuggestions}
                            </Td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </Table>
                </ResponsiveTableContainer>

                {/* ============= LAST UPDATED ============= */}
                {formattedLastUpdate && (
                  <SecondaryText style={{ textAlign: 'center', marginTop: '16px' }}>
                    {t('kaizenLeaderboard.lastUpdated', { formattedLastUpdate })}
                  </SecondaryText>
                )}
              </>
            ) : (
              <EmptyState
                icon={Trophy}
                title={t('kaizenLeaderboard.noContributorsYet')}
                message={t('kaizenLeaderboard.beTheFirstToSubmit')}
              />
            )}
          </CardContent>
        </Card>
      </Content>
    </PageContainer>
  );
}

KaizenLeaderboard.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string
  })
};

export default KaizenLeaderboard;
