// client/src/components/app/PLCMonitoring/components/SignalHistoryModal.js
// Modal for viewing signal history with timechart visualization

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts';

import { 
  BarChart2,
  Clock,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Minus
} from 'lucide-react';

import { api } from '../../../../utils/apiClient';
import { mixins } from '../../../../styles/app/theme';

import Modal from '../../common/Modal/Modal';
import {
  Button,
  LoadingSpinner,
  ErrorMessage,
  EmptyState,
  ToggleChip
} from '../../common';
import { errorMessage } from '../../../../i18n/errors';
import i18n from '../../../../i18n';
import { formatPlcValue } from '../plcValue';
import { formatDate } from '../../../../i18n/format';

// ==================== STYLED COMPONENTS ====================

const ModalContent = styled(Modal.Content)`
  max-width: 800px;
  width: 95vw;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100vw;
    max-height: 90vh;
  }
`;

const SignalInfo = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[3]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const SignalDetails = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const SignalName = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const SignalMeta = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const CurrentValue = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const ValueDisplay = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme, $trend }) => {
    switch ($trend) {
      case 'up': return theme.colors.status.success;
      case 'down': return theme.colors.status.error;
      default: return theme.colors.neutral.text.primary;
    }
  }};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const TimeRangeSelector = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  flex-wrap: wrap;
`;


const ChartContainer = styled.div`
  width: 100%;
  height: 300px;
  margin-bottom: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    height: 250px;
  }
`;

const StatsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    grid-template-columns: repeat(2, 1fr);
  }
`;

const StatCard = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  text-align: center;
`;

const StatLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  text-transform: uppercase;
`;

const StatValue = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const RefreshInfo = styled.div`
  ${mixins.flexBetween};
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

// ==================== CONSTANTS ====================

const TIME_RANGES = [
  { key: '1h', label: '1 Hour', hours: 1 },
  { key: '6h', label: '6 Hours', hours: 6 },
  { key: '24h', label: '24 Hours', hours: 24 },
  { key: '7d', label: '7 Days', hours: 168 },
  { key: '30d', label: '30 Days', hours: 720 }
];

// ==================== COMPONENT ====================

function SignalHistoryModal({ isOpen, onClose, signal }) {
  const { t } = useTranslation('plc');
  // State
  const [state, setState] = useState({
    data: [],
    stats: null,
    loading: true,
    error: null,
    timeRange: '24h'
  });

  // Format value based on data type
  const formatValue = formatPlcValue;

  // Fetch history data
  const fetchHistory = useCallback(async () => {
    if (!signal?._id) return;

    setState(prev => ({ ...prev, loading: true, error: null }));

    try {
      const rangeConfig = TIME_RANGES.find(r => r.key === state.timeRange);
      const startDate = new Date();
      startDate.setHours(startDate.getHours() - rangeConfig.hours);

      // The server takes the range as from and to, and answers with one point per time
      // bucket ({ timestamp, lastValue, minValue, maxValue }) and { minValue, maxValue,
      // avgValue, count }. This window asked and read both in shapes the server never had.
      const from = startDate.toISOString();
      const to = new Date().toISOString();
      const [historyResponse, statsResponse] = await Promise.all([
        api.plc.history.getChartData(signal._id, from, to),
        api.plc.history.getStats(signal._id, from, to)
      ]);

      const chartData = historyResponse.data?.chartData || [];
      const serverStats = statsResponse.data?.stats || {};
      const statsData = { min: serverStats.minValue, max: serverStats.maxValue, avg: serverStats.avgValue, count: serverStats.count };

      // Process chart data for recharts: the value each bucket ended on
      const processedData = chartData.map((point) => {
        const value = point.lastValue ?? point.value;
        return {
          timestamp: new Date(point.timestamp).getTime(),
          value: signal.dataType === 'BOOL' ? (value ? 1 : 0) : parseFloat(value) || 0,
          displayTime: formatDate(point.timestamp, 'time')
        };
      });

      setState(prev => ({
        ...prev,
        data: processedData,
        stats: statsData,
        loading: false
      }));
    } catch (err) {
      setState(prev => ({
        ...prev,
        error: errorMessage(err, 'plc:signalHistoryModal.failedToLoadHistory'),
        loading: false
      }));
    }
  }, [signal, state.timeRange]);

  // Fetch on open or time range change
  useEffect(() => {
    if (isOpen && signal) {
      fetchHistory();
    }
  }, [isOpen, signal, fetchHistory]);

  // Change time range
  const handleTimeRangeChange = useCallback((range) => {
    setState(prev => ({ ...prev, timeRange: range }));
  }, []);

  // Calculate trend
  const trend = useMemo(() => {
    if (!state.data || state.data.length < 2) return 'neutral';
    
    const first = state.data[0]?.value;
    const last = state.data[state.data.length - 1]?.value;
    
    if (last > first) return 'up';
    if (last < first) return 'down';
    return 'neutral';
  }, [state.data]);

  // Trend icon
  const TrendIcon = useMemo(() => {
    switch (trend) {
      case 'up': return TrendingUp;
      case 'down': return TrendingDown;
      default: return Minus;
    }
  }, [trend]);

  if (!isOpen) return null;

  return (
    <Modal.Background onClick={onClose}>
      <ModalContent onClick={e => e.stopPropagation()}>
        <Modal.Header>
          <Modal.Title>
            <BarChart2 size={20} style={{ marginRight: 8 }} />
            {t('signalHistoryModal.signalHistory')}
          </Modal.Title>
          <Modal.CloseButton onClick={onClose} />
        </Modal.Header>

        {/* Signal Info */}
        {signal && (
          <SignalInfo>
            <SignalDetails>
              <SignalName>{signal.name}</SignalName>
              <SignalMeta>
                {signal.nodeId} • {signal.gateway?.name || t('signalHistoryModal.unknownGateway')}
              </SignalMeta>
            </SignalDetails>
            <CurrentValue>
              <ValueDisplay $trend={trend}>
                {formatValue(signal.currentValue, signal.dataType, signal.unit)}
                <TrendIcon size={20} />
              </ValueDisplay>
              <SignalMeta>{t('signalHistoryModal.currentValue')}</SignalMeta>
            </CurrentValue>
          </SignalInfo>
        )}

        {/* Time Range Selector */}
        <TimeRangeSelector>
          {TIME_RANGES.map(range => (
            <ToggleChip
              key={range.key}
              $active={state.timeRange === range.key}
              onClick={() => handleTimeRangeChange(range.key)}
            >
              {range.label}
            </ToggleChip>
          ))}
        </TimeRangeSelector>

        {/* Loading State */}
        {state.loading && (
          <LoadingSpinner message={t('signalHistoryModal.loadingHistory')} />
        )}

        {/* Error State */}
        {state.error && !state.loading && (
          <ErrorMessage>{state.error}</ErrorMessage>
        )}

        {/* Chart */}
        {!state.loading && !state.error && state.data.length > 0 && (
          <>
            <ChartContainer>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={state.data}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
                  <XAxis 
                    dataKey="displayTime" 
                    tick={{ fontSize: 12 }}
                    interval="preserveStartEnd"
                  />
                  <YAxis 
                    tick={{ fontSize: 12 }}
                    domain={signal?.dataType === 'BOOL' ? [0, 1] : ['auto', 'auto']}
                    tickFormatter={(value) => {
                      if (signal?.dataType === 'BOOL') {
                        return value === 1 ? 'ON' : 'OFF';
                      }
                      return value;
                    }}
                  />
                  <Tooltip 
                    formatter={(value) => [
                      formatValue(value, signal?.dataType, signal?.unit),
                      'Value'
                    ]}
                    labelFormatter={(label) => `Time: ${label}`}
                  />
                  <Line 
                    type={signal?.dataType === 'BOOL' ? 'stepAfter' : 'monotone'}
                    dataKey="value" 
                    stroke="#3B82F6" 
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartContainer>

            {/* Stats */}
            {state.stats && (
              <StatsGrid>
                <StatCard>
                  <StatLabel>{t('signalHistoryModal.min')}</StatLabel>
                  <StatValue>
                    {formatValue(state.stats.min, signal?.dataType, signal?.unit)}
                  </StatValue>
                </StatCard>
                <StatCard>
                  <StatLabel>{t('signalHistoryModal.max')}</StatLabel>
                  <StatValue>
                    {formatValue(state.stats.max, signal?.dataType, signal?.unit)}
                  </StatValue>
                </StatCard>
                <StatCard>
                  <StatLabel>{t('signalHistoryModal.average')}</StatLabel>
                  <StatValue>
                    {formatValue(state.stats.avg, signal?.dataType, signal?.unit)}
                  </StatValue>
                </StatCard>
                <StatCard>
                  <StatLabel>{t('signalHistoryModal.dataPoints')}</StatLabel>
                  <StatValue>{state.stats.count || state.data.length}</StatValue>
                </StatCard>
              </StatsGrid>
            )}
          </>
        )}

        {/* Empty State */}
        {!state.loading && !state.error && state.data.length === 0 && (
          <EmptyState
            icon={BarChart2}
            title={t('signalHistoryModal.noHistoryAvailable')}
            message={t('signalHistoryModal.noHistoricalDataHasBeen')}
          />
        )}

        {/* Refresh Info */}
        <RefreshInfo>
          <span>
            <Clock size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />
            {t('signalHistoryModal.lastUpdated', { time: new Date().toLocaleTimeString(i18n.language) })}
          </span>
          <Button 
            $variant="secondary" 
            onClick={fetchHistory}
            disabled={state.loading}
            style={{ padding: '4px 12px', fontSize: '12px' }}
          >
            <RefreshCw size={14} style={{ marginRight: 4 }} />
            {t('signalHistoryModal.refresh')}
          </Button>
        </RefreshInfo>
      </ModalContent>
    </Modal.Background>
  );
}

SignalHistoryModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  signal: PropTypes.shape({
    _id: PropTypes.string,
    name: PropTypes.string,
    nodeId: PropTypes.string,
    dataType: PropTypes.string,
    unit: PropTypes.string,
    currentValue: PropTypes.any,
    gateway: PropTypes.shape({
      name: PropTypes.string
    })
  })
};

export default SignalHistoryModal;
