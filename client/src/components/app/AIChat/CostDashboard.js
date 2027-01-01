// client/src/components/app/AIChat/CostDashboard.js
// Superadmin-only cost/usage dashboard panel.
// Shows: total cost by period, cost by model, cost by agent, avg cost per conversation.

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { DollarSign, BarChart3, RefreshCw, Zap, MessageSquare } from 'lucide-react';
import { api } from '../../../utils/apiClient';
import { InlineSpinner, SecondaryText, SectionHeader, ToggleChip } from '../common/index';

const COST_PERIODS = ['1d', '7d', '30d'];

// ==================== STYLED COMPONENTS ====================

const Panel = styled.div`
  flex: 1;
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border};
  background-color: ${({ theme }) => theme.colors.neutral.background};
  overflow-y: auto;
  max-height: 300px;

  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    max-width: 400px;
    border-left: 1px solid ${({ theme }) => theme.colors.neutral.border};
    border-top: none;
    max-height: none;
  }
`;

const PanelHeader = styled(SectionHeader)`
  padding: 12px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  margin: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
`;

const Title = styled.span`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const RefreshButton = styled.button`
  display: flex;
  align-items: center;
  border: none;
  background: none;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  padding: 4px;
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  transition: all ${({ theme }) => theme.transitions.fast};

  &:hover {
    color: ${({ theme }) => theme.colors.primary.text};
    background: ${({ theme }) => theme.colors.neutral.background.main};
  }
`;

const Content = styled.div`
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const StatCard = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main}50;
  border-radius: ${({ theme }) => theme.borderRadius.base};
`;

const StatLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  text-transform: uppercase;
  letter-spacing: 0.05em;
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

const StatNumber = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const BreakdownTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};

  th, td {
    padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
    text-align: left;
  }

  th {
    color: ${({ theme }) => theme.colors.neutral.text.hint};
    font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
    border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.main}30;
  }

  td {
    color: ${({ theme }) => theme.colors.neutral.text.secondary};
  }

  tr:hover td {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }
`;

const PeriodSelector = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[1]};
`;


const LoadingWrapper = styled.div`
  display: flex;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing[4]};
`;

// ==================== COMPONENT ====================

function CostDashboard({ onClose }) {
  const { t } = useTranslation('merlin');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState('7d');

  const fetchUsage = useCallback(async () => {
    setLoading(true);
    try {
      const days = period === '1d' ? 1 : period === '7d' ? 7 : 30;
      const from = new Date();
      from.setDate(from.getDate() - days);

      const response = await api.ai.usage.getSummary({
        from: from.toISOString(),
        groupBy: 'model'
      });

      // Normalize server shape: { totals: {...}, breakdown: [...] }
      const raw = response.data;
      const totals = raw.totals || {};
      setData({
        totalCost: totals.totalCost || 0,
        totalTokens: totals.totalTokens || 0,
        totalRequests: totals.requestCount || 0,
        avgCostPerRequest: totals.requestCount
          ? totals.totalCost / totals.requestCount
          : null,
        byModel: (raw.breakdown || []).map(b => ({
          ...b,
          count: b.requestCount
        }))
      });
    } catch (err) {
      console.error('Failed to fetch usage data:', err);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    fetchUsage();
  }, [fetchUsage]);

  const formatCost = (cost) => {
    if (!cost || cost === 0) return '$0.00';
    if (cost < 0.01) return `$${cost.toFixed(4)}`;
    return `$${cost.toFixed(2)}`;
  };

  return (
    <Panel>
      <PanelHeader>
        <Title>
          <DollarSign size={16} />
         {t('costDashboard.aiCostDashboard')}
        </Title>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <RefreshButton onClick={fetchUsage} title={t('costDashboard.refresh')}>
            <RefreshCw size={14} />
          </RefreshButton>
          {onClose && (
            <RefreshButton onClick={onClose} title={t('costDashboard.close')}>
              <BarChart3 size={14} />
            </RefreshButton>
          )}
        </div>
      </PanelHeader>

      <Content>
        <PeriodSelector>
          {COST_PERIODS.map(p => (
            <ToggleChip key={p} $active={period === p} onClick={() => setPeriod(p)}>
              {t(`costDashboard.periods.${p}`)}
            </ToggleChip>
          ))}
        </PeriodSelector>

        {loading ? (
          <LoadingWrapper><InlineSpinner /></LoadingWrapper>
        ) : !data ? (
          <SecondaryText>{t('costDashboard.unableToLoadUsageData')}</SecondaryText>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 8 }}>
              <StatCard style={{ flex: 1 }}>
                <StatLabel>{t('costDashboard.totalCost')}</StatLabel>
                <StatNumber>{formatCost(data.totalCost)}</StatNumber>
              </StatCard>
              <StatCard style={{ flex: 1 }}>
                <StatLabel>{t('costDashboard.totalTokens')}</StatLabel>
                <StatNumber>
                  {data.totalTokens
                    ? data.totalTokens < 1000
                      ? data.totalTokens
                      : `${(data.totalTokens / 1000).toFixed(1)}k`
                    : '0'}
                </StatNumber>
              </StatCard>
            </div>

            <StatCard>
              <StatLabel>
                <Zap size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
               {t('costDashboard.requests')}
              </StatLabel>
              <StatNumber>{data.totalRequests || 0}</StatNumber>
              {data.avgCostPerRequest != null && (
                <SecondaryText style={{ marginTop: 4 }}>
                 {t('costDashboard.avgPerRequest', { cost: formatCost(data.avgCostPerRequest) })}
                </SecondaryText>
              )}
            </StatCard>

            {data.byModel && data.byModel.length > 0 && (
              <StatCard>
                <StatLabel>
                  <MessageSquare size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                 {t('costDashboard.byModel')}
                </StatLabel>
                <BreakdownTable>
                  <thead>
                    <tr>
                      <th>{t('costDashboard.model')}</th>
                      <th>{t('costDashboard.requests')}</th>
                      <th>{t('costDashboard.tokens')}</th>
                      <th>{t('costDashboard.cost')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byModel.map((row, i) => (
                      <tr key={i}>
                        <td>{row.model || row._id}</td>
                        <td>{row.count || 0}</td>
                        <td>{row.totalTokens ? `${(row.totalTokens / 1000).toFixed(1)}k` : '0'}</td>
                        <td>{formatCost(row.totalCost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </BreakdownTable>
              </StatCard>
            )}

          </>
        )}
      </Content>
    </Panel>
  );
}

CostDashboard.propTypes = {
  onClose: PropTypes.func
};

export default CostDashboard;
