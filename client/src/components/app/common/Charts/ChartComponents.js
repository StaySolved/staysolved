// client/src/components/app/common/Charts/ChartComponents.js
// Shared chart wrapper components for analytics dashboards
// Based on patterns from PMAnalytics and QualityAnalytics

import styled from 'styled-components';
import Card from '../Card/Card';

/**
 * Standard chart colors used across the application
 */
export const CHART_COLORS = {
  primary: '#3b82f6',
  success: '#22c55e',
  warning: '#f59e0b',
  danger: '#ef4444',
  error: '#ef4444',
  info: '#06b6d4',
  purple: '#8b5cf6',
  pink: '#ec4899',
  neutral: '#6b7280'
};

/**
 * Status-based colors for task/issue visualizations
 */
export const STATUS_COLORS = {
  overdue: '#ef4444',
  today: '#f59e0b',
  upcoming: '#3b82f6',
  completed: '#22c55e',
  onTrack: '#22c55e',
  inProgress: '#f59e0b',
  open: '#3b82f6'
};

/**
 * ChartsGrid - Responsive grid for multiple charts
 * Default: 2 columns on desktop, 1 on mobile
 */
export const ChartsGrid = styled.div`
  display: grid;
  /* minmax(0, ...) keeps wide chart content from stretching a column past the screen */
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: ${({ theme }) => theme.spacing[4]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.lg}) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

/**
 * ChartCard - Card wrapper for individual charts
 */
export const ChartCard = styled(Card)`
  padding: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

/**
 * ChartTitle - Title for chart sections
 */
export const ChartTitle = styled.h3`
  margin: 0 0 ${({ theme }) => theme.spacing[3]} 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};

  svg {
    color: ${({ theme }) => theme.colors.primary.text};
  }
`;

/**
 * ChartContainer - Fixed height container for ResponsiveContainer
 */
export const ChartContainer = styled.div`
  height: ${({ $height }) => $height || '300px'};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    height: ${({ $mobileHeight, $height }) => $mobileHeight || ($height ? `calc(${$height} - 50px)` : '250px')};
  }
`;

/**
 * ChartEmptyState - Display when no data available
 */
export const ChartEmptyState = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 200px;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  text-align: center;
  
  svg {
    margin-bottom: ${({ theme }) => theme.spacing[2]};
    opacity: 0.5;
  }
`;

/**
 * ChartLegend - Custom legend container
 */
export const ChartLegend = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-top: ${({ theme }) => theme.spacing[3]};
`;

/**
 * LegendItem - Individual legend item
 */
export const LegendItem = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

/**
 * LegendColor - Color indicator for legend
 */
export const LegendColor = styled.span`
  display: inline-block;
  width: 12px;
  height: 12px;
  border-radius: ${({ $rounded }) => $rounded ? '50%' : '2px'};
  background-color: ${({ $color }) => $color};
`;

/**
 * MetricsRow - Row of metric cards above charts
 */
export const MetricsRow = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

/**
 * MetricCard - Individual metric display
 */
export const MetricCard = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[3]};
  text-align: center;
`;

/**
 * MetricValue - Large value display in metric card
 */
export const MetricValue = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes['2xl']};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme, $color }) => $color || theme.colors.primary.text};
`;

/**
 * MetricLabel - Label below metric value
 */
export const MetricLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

/**
 * MetricChange - Percentage change indicator
 */
export const MetricChange = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme, $positive }) => 
    $positive ? theme.colors.status.success : theme.colors.status.error
  };
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

/**
 * DataTableContainer - Scrollable container for data tables
 */
export const DataTableContainer = styled.div`
  overflow-x: auto;
  margin-top: ${({ theme }) => theme.spacing[3]};
`;

/**
 * DataTable - Styled table for tabular data
 */
export const DataTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  
  th, td {
    padding: ${({ theme }) => theme.spacing[3]};
    text-align: left;
    border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  }
  
  th {
    background-color: ${({ theme }) => theme.colors.neutral.background.light};
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
    color: ${({ theme }) => theme.colors.neutral.text.primary};
    white-space: nowrap;
  }
  
  tbody tr:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.light};
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.xs};
    
    th, td {
      padding: ${({ theme }) => theme.spacing[2]};
    }
  }
`;

/**
 * Custom Recharts tooltip styles
 */
export const tooltipStyles = {
  contentStyle: {
    backgroundColor: 'white',
    border: '1px solid #e5e7eb',
    borderRadius: '8px',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
    padding: '12px'
  },
  labelStyle: {
    fontWeight: 600,
    marginBottom: '4px'
  }
};

// Default export for convenience
const ChartDefaults = {
  CHART_COLORS,
  STATUS_COLORS,
  tooltipStyles
};

export default ChartDefaults;
