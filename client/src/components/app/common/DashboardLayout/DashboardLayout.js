// client/src/components/app/common/DashboardLayout/DashboardLayout.js
// Common dashboard layout and UI components

import styled, { css, keyframes } from 'styled-components';
import { mixins } from '../../../../styles/app/theme';
import { Section } from '../Layout/Layout';

// =============================================================================
// LAYOUT COMPONENTS
// =============================================================================

/**
 * DashboardContainer - Main wrapper for dashboard pages. It grows with its content;
 * the page itself scrolls (PageContainer), so there is only one scrollbar.
 */
export const DashboardContainer = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
  width: 100%;
  flex: 1 0 auto;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    gap: ${({ theme }) => theme.spacing[3]};
  }
`;

/**
 * MainContent - Flex column wrapper for main dashboard content
 */
export const MainContent = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
  min-width: 0;
  width: 100%;
  flex: 1 0 auto;
`;

/**
 * DashboardSection - White card-like section with padding, border-radius, and shadow
 */
export const DashboardSection = styled(Section)`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  padding: ${({ theme }) => theme.spacing[4]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.sm};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

/**
 * ContentGrid - Responsive two-column grid layout
 * Props: $columns (default: 2)
 */
export const ContentGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr;
  gap: ${({ theme }) => theme.spacing[3]};

  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    grid-template-columns: ${({ $columns = 2 }) => `repeat(${$columns}, 1fr)`};
    gap: ${({ theme }) => theme.spacing[4]};
  }
`;

/**
 * FlexBetween - Flex row with space-between alignment
 * Props: $marginBottom (spacing key, e.g., 2, 3, 4)
 */
export const FlexBetween = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  ${({ theme, $marginBottom }) => $marginBottom && css`
    margin-bottom: ${theme.spacing[$marginBottom]};
  `}
`;

/**
 * ActionButtons - Container for action buttons (mobile-first stacking)
 */
export const ActionButtons = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: row;
    gap: ${({ theme }) => theme.spacing[3]};
    margin-bottom: ${({ theme }) => theme.spacing[4]};
  }
`;

// =============================================================================
// SECTION COMPONENTS
// =============================================================================

/**
 * SectionHeader - Header row for dashboard sections
 * Props: $withBorder (adds bottom border like Profile)
 */
export const SectionHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  
  ${({ theme, $withBorder }) => $withBorder && css`
    padding-bottom: ${theme.spacing[2]};
    margin-bottom: ${theme.spacing[4]};
    border-bottom: 2px solid ${theme.colors.primary.main};
  `}

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    margin-bottom: ${({ theme }) => theme.spacing[2]};
  }
`;

/**
 * SectionTitle - Title text for dashboard sections
 * Uses lg (18px) for proper hierarchy below page title
 */
export const SectionTitle = styled.h3`
  color: ${({ theme }) => theme.colors.primary.text};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin: 0;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  }
`;

// =============================================================================
// TEXT COMPONENTS
// =============================================================================

/**
 * SecondaryText - Muted text for metadata, captions, labels
 * Props: $bold, $size ('xs' | 'sm' | 'base')
 */
export const SecondaryText = styled.div`
  font-size: ${({ theme, $size = 'sm' }) => theme.typography.fontSizes[$size]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-weight: ${({ theme, $bold }) => 
    $bold ? theme.typography.fontWeights.medium : theme.typography.fontWeights.normal
  };
  line-height: 1.4;
`;

/**
 * MetaText - Secondary text with bottom margin (for lists)
 */
export const MetaText = styled(SecondaryText)`
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  
  &:last-child {
    margin-bottom: 0;
  }
`;

// =============================================================================
// FEEDBACK COMPONENTS
// =============================================================================

/**
 * MessageBanner - Info/warning/success/error message with left border accent
 * Props: $variant ('info' | 'warning' | 'success' | 'error')
 */
export const MessageBanner = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme, $variant = 'info' }) => {
    switch ($variant) {
      case 'warning': return theme.colors.status.warning + '20';
      case 'success': return theme.colors.status.success + '20';
      case 'error': return theme.colors.status.error + '20';
      default: return theme.colors.status.info + '20';
    }
  }};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border-left: 3px solid ${({ theme, $variant = 'info' }) => {
    switch ($variant) {
      case 'warning': return theme.colors.status.warning;
      case 'success': return theme.colors.status.success;
      case 'error': return theme.colors.status.error;
      default: return theme.colors.status.info;
    }
  }};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  margin-top: 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[2]};
    margin-bottom: ${({ theme }) => theme.spacing[3]};
  }
`;

/**
 * LoadingContainer - Centered loading state display
 */
export const LoadingContainer = styled.div`
  ${mixins.flexCenter};
  padding: ${({ theme }) => theme.spacing[6]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  text-align: center;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[4]};
    font-size: ${({ theme }) => theme.typography.fontSizes.base};
  }
`;

const spin = keyframes`
  to { transform: rotate(360deg); }
`;

/**
 * InlineSpinner - Small inline loading spinner
 * Props: $size (default: 16)
 */
export const InlineSpinner = styled.div`
  display: inline-block;
  width: ${({ $size = 16 }) => $size}px;
  height: ${({ $size = 16 }) => $size}px;
  border: 2px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: 50%;
  border-top-color: ${({ theme }) => theme.colors.primary.main};
  animation: ${spin} 1s ease-in-out infinite;
`;

/**
 * Spin - Spins whatever it wraps, e.g. a loading icon: <Spin><Loader size={16} /></Spin>
 */
export const Spin = styled.span`
  display: inline-flex;
  animation: ${spin} 1s linear infinite;
`;

// =============================================================================
// BADGE COMPONENTS
// =============================================================================

/**
 * Badge - Status badge/pill with color variants
 * Props: $variant ('success' | 'warning' | 'error' | 'info' | 'neutral')
 *        $color (optional hex color — overrides $variant when provided)
 *        $asWritten (a sentence, "Due: the week of Nov 30": kept as written, not in Title Case)
 */
export const Badge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  text-transform: ${({ $asWritten }) => ($asWritten ? 'none' : 'capitalize')};

  /* Title Case is English; other languages write their badges as they should read */
  html:not([lang|='en']) & {
    text-transform: none;
  }

  background-color: ${({ theme, $variant = 'neutral', $color }) => {
    if ($color) return $color + '15';
    switch ($variant) {
      case 'success': return theme.colors.status.success + '20';
      case 'warning': return theme.colors.status.warning + '20';
      case 'error': return theme.colors.status.error + '20';
      case 'info': return theme.colors.status.info + '20';
      default: return theme.colors.neutral.background.main;
    }
  }};
  color: ${({ theme, $variant = 'neutral', $color }) => {
    if ($color) return $color;
    switch ($variant) {
      case 'success': return theme.colors.status.success;
      case 'warning': return theme.colors.status.warning;
      case 'error': return theme.colors.status.error;
      case 'info': return theme.colors.status.info;
      default: return theme.colors.neutral.text.secondary;
    }
  }};
`;

/**
 * MetaBadge - Simple inline metadata badge for displaying small pieces of info
 * Use for: duration, counts, dates, or any small metadata in cards
 * Props: $variant ('default' | 'muted')
 * 
 * Example: <MetaBadge>Duration: 2h 30m</MetaBadge>
 */
export const MetaBadge = styled.span`
  display: inline-block;
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  background-color: ${({ theme, $variant }) => 
    $variant === 'muted' 
      ? theme.colors.neutral.background.main 
      : theme.colors.neutral.background.light
  };
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// =============================================================================
// LIST COMPONENTS
// =============================================================================

/**
 * ListContainer - Flex column container for list items
 */
export const ListContainer = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[2]};
`;

/**
 * ListItemCard - Card-style list item with hover effect
 * Props: $hoverable (default: true)
 */
export const ListItemCard = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  transition: all 0.2s ease;

  ${({ $hoverable = true }) => $hoverable && css`
    &:hover {
      box-shadow: ${({ theme }) => theme.shadows.sm};
    }
  `}
`;

// =============================================================================
// CARD HEADER COMPONENTS (Status banners, etc.)
// =============================================================================

/**
 * StatusBanner - Full-width colored status header for cards
 * Use at top of cards to show status with a date/time on the right
 * Props: $variant ('scheduled' | 'in_progress' | 'completed' | 'overdue' | 'error' | 'warning' | 'success' | 'info')
 * 
 * Example:
 * <StatusBanner $variant="in_progress">
 *   <StatusBannerLabel>In Progress</StatusBannerLabel>
 *   <StatusBannerValue>Jan 25, 2:30 PM</StatusBannerValue>
 * </StatusBanner>
 */
export const StatusBanner = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  
  ${({ $variant, theme }) => {
    switch ($variant) {
      case 'overdue':
      case 'error':
        return `
          background-color: ${theme.colors.status.error};
          color: white;
        `;
      case 'in_progress':
      case 'info':
        return `
          background-color: ${theme.colors.status.info};
          color: white;
        `;
      case 'scheduled':
      case 'warning':
        return `
          background-color: ${theme.colors.status.warning};
          color: ${theme.colors.status.onWarning};
        `;
      case 'completed':
      case 'success':
        return `
          background-color: ${theme.colors.status.success};
          color: white;
        `;
      default:
        return `
          background-color: ${theme.colors.neutral.background.light};
          color: ${theme.colors.neutral.text.primary};
        `;
    }
  }}
`;

/**
 * StatusBannerLabel - Left side label in StatusBanner (usually status text)
 */
export const StatusBannerLabel = styled.span`
  text-transform: uppercase;
  letter-spacing: 0.5px;
`;

/**
 * StatusBannerValue - Right side value in StatusBanner (usually date/time)
 */
export const StatusBannerValue = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

/**
 * NotesDisplay - Styled container for displaying notes/comments in cards
 * Props: $variant ('default' | 'bordered') - bordered adds left accent
 * 
 * Example: <NotesDisplay>This is a note about the item...</NotesDisplay>
 */
export const NotesDisplay = styled.div`
  margin-top: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-style: italic;
  
  ${({ $variant, theme }) => $variant === 'bordered' && css`
    border-left: 3px solid ${theme.colors.primary.light};
    font-style: normal;
  `}
`;

// =============================================================================
// DISMISSIBLE BANNER COMPONENTS
// =============================================================================

/**
 * DismissibleBannerWrapper - Wrapper for MessageBanner that adds space for dismiss button
 * Use inside MessageBanner to create dismissible alerts
 * 
 * Example:
 * <MessageBanner $variant="error">
 *   <DismissibleBannerWrapper>
 *     <DismissibleBannerContent>
 *       <div className="alert-title">Error Title</div>
 *       <div className="alert-message">Error message here</div>
 *     </DismissibleBannerContent>
 *     <DismissButton onClick={handleDismiss}><X size={20} /></DismissButton>
 *   </DismissibleBannerWrapper>
 * </MessageBanner>
 */
export const DismissibleBannerWrapper = styled.div`
  position: relative;
  padding-right: ${({ theme }) => theme.spacing[8]};
`;

/**
 * DismissibleBannerContent - Content container with title and message styling
 * Use className="alert-title" and className="alert-message" for children
 */
export const DismissibleBannerContent = styled.div`
  .alert-title {
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
    color: ${({ theme, $variant = 'error' }) => {
      switch ($variant) {
        case 'warning': return theme.colors.status.warning;
        case 'success': return theme.colors.status.success;
        case 'info': return theme.colors.status.info;
        default: return theme.colors.status.error;
      }
    }};
    margin-bottom: ${({ theme }) => theme.spacing[1]};
  }
  
  .alert-message {
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
    color: ${({ theme }) => theme.colors.neutral.text.secondary};
  }
`;

/**
 * DismissButton - Dismiss button for banners (positioned absolute top-right)
 */
export const DismissButton = styled.button`
  position: absolute;
  top: 0;
  right: 0;
  background: none;
  border: none;
  padding: ${({ theme }) => theme.spacing[1]};
  cursor: pointer;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  transition: all ${({ theme }) => theme.transitions.base};
  
  &:hover {
    background-color: ${({ theme }) => theme.colors.status.error}20;
    color: ${({ theme }) => theme.colors.status.error};
  }
`;

// =============================================================================
// TRANSITION DISPLAY COMPONENTS (From → To patterns)
// =============================================================================

/**
 * TransitionContainer - Container for "From → To" transition displays
 * Use for: tooling changes, status transitions, before/after comparisons
 * 
 * Example:
 * <TransitionContainer>
 *   <TransitionRow>
 *     <TransitionLabel>From</TransitionLabel>
 *     <TransitionValue>Tooling A, Tooling B</TransitionValue>
 *   </TransitionRow>
 *   <TransitionArrow><ArrowDown size={16} /></TransitionArrow>
 *   <TransitionRow>
 *     <TransitionLabel>To</TransitionLabel>
 *     <TransitionValue>Tooling C</TransitionValue>
 *   </TransitionRow>
 * </TransitionContainer>
 */
export const TransitionContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

/**
 * TransitionRow - Row containing label and value for transition display
 */
export const TransitionRow = styled.div`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[2]};
`;

/**
 * TransitionLabel - Label for transition row (FROM, TO, etc.)
 * Props: $minWidth (default: 40px)
 */
export const TransitionLabel = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  text-transform: uppercase;
  min-width: ${({ $minWidth = '40px' }) => $minWidth};
  padding-top: 2px;
`;

/**
 * TransitionValue - Value display for transition row
 */
export const TransitionValue = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  word-break: break-word;
  flex: 1;
`;

/**
 * TransitionArrow - Arrow indicator between from/to rows
 */
export const TransitionArrow = styled.div`
  display: flex;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing[1]} 0;
  color: ${({ theme }) => theme.colors.neutral.text.tertiary};
`;

// =============================================================================
// PROGRESS COMPONENTS
// =============================================================================

/**
 * ProgressBarContainer - Container for progress bar
 */
export const ProgressBarContainer = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  height: ${({ $height = 8 }) => $height}px;
  overflow: hidden;
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

/**
 * ProgressBarFill - Fill element for progress bar
 * Props: $percentage, $variant ('success' | 'warning' | 'error' | 'info' | 'primary')
 */
export const ProgressBarFill = styled.div`
  height: 100%;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  width: ${({ $percentage = 0 }) => `${$percentage}%`};
  transition: width 0.3s ease;
  background-color: ${({ theme, $variant = 'success' }) => {
    switch ($variant) {
      case 'warning': return theme.colors.status.warning;
      case 'error': return theme.colors.status.error;
      case 'info': return theme.colors.status.info;
      case 'primary': return theme.colors.primary.main;
      default: return theme.colors.status.success;
    }
  }};
`;

// =============================================================================
// STAT COMPONENTS
// =============================================================================

/**
 * StatRow - Key-value row with divider
 */
export const StatRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[2]} 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};

  &:last-child {
    border-bottom: none;
  }
`;

/**
 * StatLabel - Label for stat row
 */
export const StatLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

/**
 * StatValue - Value for stat row
 */
export const StatValue = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

// =============================================================================
// BUTTON COMPONENTS
// =============================================================================

/**
 * IconButton - Button with icon, responsive (full-width on mobile, auto on desktop)
 * Extends the base Button styling pattern
 * Props: $variant ('primary' | 'secondary' | 'outline' | 'danger' | 'success' | 'warning')
 */
export const IconButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};
  width: 100%;
  text-decoration: none;
  
  background-color: ${({ theme, $variant = 'primary' }) => {
    switch ($variant) {
      case 'secondary': return theme.colors.secondary.main;
      case 'outline': return 'transparent';
      case 'danger': return theme.colors.status.error;
      case 'success': return theme.colors.status.success;
      case 'warning': return theme.colors.status.warning;
      default: return theme.colors.primary.main;
    }
  }};
  
  color: ${({ theme, $variant = 'primary' }) => {
    switch ($variant) {
      case 'outline': return theme.colors.primary.text;
      case 'warning': return theme.colors.status.onWarning;
      default: return theme.colors.primary.contrast;
    }
  }};
  
  border: ${({ theme, $variant }) => 
    $variant === 'outline' 
      ? `1px solid ${theme.colors.primary.main}`
      : 'none'
  };

  &:hover:not(:disabled) {
    background-color: ${({ theme, $variant = 'primary' }) => {
      switch ($variant) {
        case 'secondary': return theme.colors.secondary.light;
        case 'outline': return theme.colors.primary.main + '10';
        case 'danger': return theme.colors.status.error + 'dd';
        case 'success': return theme.colors.status.success + 'dd';
        case 'warning': return theme.colors.status.warning + 'dd';
        default: return theme.colors.primary.light;
      }
    }};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: auto;
    justify-content: flex-start;
  }
`;

// =============================================================================
// FIELD COMPONENTS
// =============================================================================

/**
 * FieldGroup - Container for label + value pair
 * Props: $spacing ('sm' | 'md' | 'lg') - bottom margin
 */
export const FieldGroup = styled.div`
  margin-bottom: ${({ theme, $spacing = 'md' }) => {
    switch ($spacing) {
      case 'sm': return theme.spacing[2];
      case 'lg': return theme.spacing[6];
      default: return theme.spacing[4];
    }
  }};
  
  &:last-child {
    margin-bottom: 0;
  }
`;

/**
 * FieldLabel - Label text for form fields or display fields
 */
export const FieldLabel = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

/**
 * FieldValue - Value text for display fields
 */
export const FieldValue = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

// =============================================================================
// PAGE HEADER COMPONENTS
// =============================================================================

/**
 * PageHeader - Standard page header with title and actions
 * Uses FlexBetween as base, adds standard margins and responsive behavior
 */
export const PageHeader = styled(FlexBetween)`
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[3]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    align-items: stretch;
    gap: ${({ theme }) => theme.spacing[2]};
  }
`;

/**
 * PageHeaderTitle - Container for page title with optional back button
 */
export const PageHeaderTitle = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    gap: ${({ theme }) => theme.spacing[2]};
  }
`;

/**
 * PageHeaderActions - Container for page-level action buttons
 */
export const PageHeaderActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
    
    button {
      flex: 1;
      justify-content: center;
    }
  }
`;

// =============================================================================
// SECTION CARD COMPONENTS (card with header/content split pattern)
// =============================================================================

/**
 * SectionCard - DashboardSection variant with no padding (header/content manage their own)
 */
export const SectionCard = styled(DashboardSection)`
  padding: 0;
`;

/**
 * SectionCardHeader - Header area with border-bottom separator
 */
export const SectionCardHeader = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[4]};
  }
`;

/**
 * SectionCardTitle - Title within a SectionCard header
 */
export const SectionCardTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  }
`;

/**
 * SectionCardHeaderControls - Right-aligned controls area in SectionCardHeader
 */
export const SectionCardHeaderControls = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  flex-wrap: wrap;
`;

/**
 * SectionCardContent - Padded content area of a SectionCard
 */
export const SectionCardContent = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[4]};
  }
`;

export default DashboardContainer;
