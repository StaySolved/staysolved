// client/src/components/app/common/Charts/ExpandableChart.js
// Reusable expandable chart wrapper for mobile fullscreen viewing
// Provides tap-to-expand functionality with landscape orientation hint

import React, { useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Expand, X, Smartphone } from 'lucide-react';
import { IconActionButton } from '../Button/Button';
import i18n from '../../../../i18n';

// =============================================================================
// STYLED COMPONENTS
// =============================================================================

// Wrapper that adds expand functionality to any chart
const ChartWrapper = styled.div`
  position: relative;
  width: 100%;
`;

// Expand button - only visible on mobile/tablet
const ExpandButton = styled.button`
  display: none;
  position: absolute;
  top: ${({ theme }) => theme.spacing[2]};
  right: ${({ theme }) => theme.spacing[2]};
  z-index: 10;
  padding: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};
  box-shadow: ${({ theme }) => theme.shadows.sm};

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.light};
    color: ${({ theme }) => theme.colors.primary.text};
    border-color: ${({ theme }) => theme.colors.primary.main};
  }

  &:active {
    transform: scale(0.95);
  }

  /* Only show on mobile and tablet */
  @media (max-width: ${({ theme }) => theme.breakpoints.lg}) {
    display: flex;
    align-items: center;
    justify-content: center;
  }
`;

// Fullscreen modal overlay
const FullscreenOverlay = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: ${({ theme }) => theme.zIndex.modal};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  display: flex;
  flex-direction: column;
  animation: fadeIn 0.2s ease-out;

  @keyframes fadeIn {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
`;

// Modal header with close button
const ModalHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  flex-shrink: 0;
`;

const ModalTitle = styled.h3`
  margin: 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;


// Rotation hint banner
const RotationHint = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[4]};
  background-color: ${({ theme }) => theme.colors.primary.main}10;
  color: ${({ theme }) => theme.colors.primary.text};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  flex-shrink: 0;

  /* Hide in landscape orientation */
  @media (orientation: landscape) {
    display: none;
  }

  /* Hide on larger screens */
  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    display: none;
  }
`;

const RotateIcon = styled(Smartphone)`
  animation: rotateHint 2s ease-in-out infinite;

  @keyframes rotateHint {
    0%, 100% {
      transform: rotate(0deg);
    }
    25% {
      transform: rotate(-15deg);
    }
    75% {
      transform: rotate(15deg);
    }
  }
`;

// Chart content area in modal
const ModalContent = styled.div`
  flex: 1;
  padding: ${({ theme }) => theme.spacing[4]};
  overflow: auto;
  display: flex;
  align-items: center;
  justify-content: center;

  /* In landscape, use more horizontal space */
  @media (orientation: landscape) {
    padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[4]};
  }
`;

// Expanded chart container - takes full available space
const ExpandedChartContainer = styled.div`
  width: 100%;
  height: 100%;
  min-height: 300px;

  /* In landscape orientation, maximize height */
  @media (orientation: landscape) {
    min-height: calc(100vh - 120px);
  }
`;

// =============================================================================
// COMPONENT
// =============================================================================

// Read by screen readers, not shown
const ChartSummary = styled.p`
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
`;

/**
 * ExpandableChart - Wrapper component that adds mobile fullscreen expand functionality
 * 
 * Usage:
 * <ExpandableChart title="My Chart" icon={<BarChartIcon size={16} />}>
 *   <ResponsiveContainer width="100%" height="100%">
 *     <BarChart data={data}>...</BarChart>
 *   </ResponsiveContainer>
 * </ExpandableChart>
 * 
 * @param {string} title - Chart title displayed in fullscreen modal header
 * @param {ReactNode} icon - Optional icon to display with title
 * @param {ReactNode} children - The chart content (should use ResponsiveContainer with 100% dimensions)
 * @param {string} expandedHeight - Height of chart in expanded mode (default: "100%")
 */
function ExpandableChart({ 
  title = i18n.t('common:expandableChart.chart'), 
  icon = null, 
  children, 
  expandedHeight = '100%',
  summary = ''
}) {
  const { t } = useTranslation('common');
  const summaryId = `chart-summary-${React.useId().replace(/:/g, '')}`;
  const [isExpanded, setIsExpanded] = useState(false);

  const handleExpand = useCallback(() => {
    setIsExpanded(true);
    // Prevent body scroll when modal is open
    document.body.style.overflow = 'hidden';
  }, []);

  const handleClose = useCallback(() => {
    setIsExpanded(false);
    // Restore body scroll
    document.body.style.overflow = '';
  }, []);

  // Handle escape key to close modal
  React.useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape' && isExpanded) {
        handleClose();
      }
    };

    if (isExpanded) {
      document.addEventListener('keydown', handleEscape);
    }

    return () => {
      document.removeEventListener('keydown', handleEscape);
      // Ensure body scroll is restored on unmount
      document.body.style.overflow = '';
    };
  }, [isExpanded, handleClose]);

  return (
    <>
      <ChartWrapper role="figure" aria-label={title} aria-describedby={summary ? summaryId : undefined}>
        {/* What the chart shows, in words, for screen readers */}
        {summary && <ChartSummary id={summaryId}>{summary}</ChartSummary>}
        <ExpandButton 
          onClick={handleExpand}
          title={t('expandableChart.expandChartForBetterView')}
          aria-label={t('expandableChart.expandChart')}
        >
          <Expand size={18} />
        </ExpandButton>
        {children}
      </ChartWrapper>

      {isExpanded && (
        <FullscreenOverlay 
          role="dialog" 
          aria-modal="true" 
          aria-label={t('expandableChart.expandedViewOf', { title })}
        >
          <ModalHeader>
            <ModalTitle>
              {icon}
              {title}
            </ModalTitle>
            <IconActionButton
              $variant="danger"
              onClick={handleClose}
              title={t('expandableChart.close')}
              aria-label={t('expandableChart.closeExpandedView')}
            >
              <X size={20} />
            </IconActionButton>
          </ModalHeader>
          
          <RotationHint>
            <RotateIcon size={18} />
            {t('expandableChart.rotateYourPhoneForBest')}
          </RotationHint>
          
          <ModalContent>
            <ExpandedChartContainer style={{ height: expandedHeight }}>
              {children}
            </ExpandedChartContainer>
          </ModalContent>
        </FullscreenOverlay>
      )}
    </>
  );
}

ExpandableChart.propTypes = {
  title: PropTypes.string,
  /** One or two sentences saying what the chart shows, for screen readers */
  summary: PropTypes.string,
  icon: PropTypes.node,
  children: PropTypes.node.isRequired,
  expandedHeight: PropTypes.string
};

export default ExpandableChart;
