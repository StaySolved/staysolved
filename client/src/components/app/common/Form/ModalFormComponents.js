// client/src/components/app/common/Form/ModalFormComponents.js
// Reusable form components specifically designed for modal forms
// These keep the forms of all modals the same

import styled from 'styled-components';
import LabelledGroup from './LabelledGroup';
import { mixins } from '../../../../styles/app/theme';

// ==================== LAYOUT ====================

export const ModalFormContent = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
`;

// Form element with proper spacing between sections
export const ModalForm = styled.form`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
`;

// Standard form group for grouping label + input + helper text (the label is linked to the field)
export const FormGroup = styled(LabelledGroup)`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[2]};
`;

// Section wrapper for grouping related form fields with a header
export const FormSection = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[3]};
`;

// Section header with icon
export const FormSectionHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  color: ${({ theme }) => theme.colors.primary.text};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
`;

// Form actions container (buttons at bottom of form)
export const ModalFormActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[2]};
  padding-top: ${({ theme }) => theme.spacing[4]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  
  flex-direction: column;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: row;
  }
`;

// Input label
export const InputLabel = styled.label`
  display: block;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

// ==================== FORM INPUTS ====================

export const Select = styled.select`
  width: 100%;
  padding: ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-family: inherit;

  /* Gray color for placeholder option */
  &:invalid,
  &:required:invalid {
    color: ${({ theme }) => theme.colors.neutral.text.hint};
  }
  
  option {
    color: ${({ theme }) => theme.colors.neutral.text.primary};
  }
  
  option[value=""] {
    color: ${({ theme }) => theme.colors.neutral.text.hint};
  }

  &:focus {
    ${mixins.fieldFocusRing}
  }

  &:disabled {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
    cursor: not-allowed;
  }
`;

export const MultiSelect = styled(Select)`
  height: 120px;
`;

export const TextInput = styled.input`
  width: 100%;
  padding: ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-family: inherit;

  &:focus {
    ${mixins.fieldFocusRing}
  }

  &:disabled {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
    cursor: not-allowed;
  }
`;

// ==================== INPUTS WITH INLINE CHARACTER COUNT ====================

// Wrapper for inputs that need inline character count (position: relative container)
export const InputWithCountWrapper = styled.div`
  position: relative;
  width: 100%;
`;

// Inline character count for single-line inputs (positioned bottom-right inside input)
export const InlineCharCount = styled.span`
  position: absolute;
  right: ${({ theme }) => theme.spacing[3]};
  bottom: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme, $isNearLimit }) => 
    $isNearLimit ? theme.colors.status.warning : theme.colors.neutral.text.hint};
  pointer-events: none;
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  padding: 0 ${({ theme }) => theme.spacing[1]};
`;

// TextArea with space for inline character count
export const TextAreaWithCount = styled.textarea`
  width: 100%;
  min-height: ${({ $rows = 3 }) => $rows * 1.8}em;
  padding: ${({ theme }) => theme.spacing[3]};
  padding-bottom: ${({ theme }) => theme.spacing[6]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-family: inherit;
  resize: vertical;
  line-height: 1.5;

  &::placeholder {
    color: ${({ theme }) => theme.colors.neutral.text.hint};
  }

  &:focus {
    ${mixins.fieldFocusRing}
  }

  &:disabled {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
    cursor: not-allowed;
  }
`;

// Text input with space for inline character count
export const TextInputWithCount = styled(TextInput)`
  padding-right: ${({ theme }) => theme.spacing[16]};
`;

// ==================== LABELS & INDICATORS ====================

export const RequiredIndicator = styled.span`
  color: ${({ theme }) => theme.colors.status.error};
  margin-left: ${({ theme }) => theme.spacing[1]};
`;

export const HelperText = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme, $variant }) => {
    if ($variant === 'warning') return theme.colors.status.warning;
    if ($variant === 'error') return theme.colors.status.error;
    if ($variant === 'success') return theme.colors.status.success;
    return theme.colors.neutral.text.secondary;
  }};
  margin-top: ${({ theme }) => theme.spacing[1]};
  font-style: ${({ $variant }) => $variant ? 'normal' : 'italic'};
`;

// ==================== RADIO BUTTONS ====================

export const RadioGroup = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[4]};
  padding: ${({ theme }) => theme.spacing[2]} 0;
  flex-wrap: wrap;
`;

export const RadioLabel = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  
  input {
    width: 18px;
    height: 18px;
    accent-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

// ==================== LOADING STATE ====================

export const LoadingContainer = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[4]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// ==================== INFO/ALERT BOXES ====================

const infoBoxVariants = {
  info: {
    bg: '10',
    border: '30',
    getColor: (theme) => theme.colors.status.info
  },
  warning: {
    bg: '20',
    border: '30',
    getColor: (theme) => theme.colors.status.warning
  },
  success: {
    bg: '20',
    border: '30',
    getColor: (theme) => theme.colors.status.success
  },
  error: {
    bg: '20',
    border: '30',
    getColor: (theme) => theme.colors.status.error
  }
};

export const InfoBox = styled.div`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ $variant = 'info', theme }) => {
    const config = infoBoxVariants[$variant] || infoBoxVariants.info;
    return config.getColor(theme) + config.bg;
  }};
  border: 1px solid ${({ $variant = 'info', theme }) => {
    const config = infoBoxVariants[$variant] || infoBoxVariants.info;
    return config.getColor(theme) + config.border;
  }};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  
  svg {
    flex-shrink: 0;
    color: ${({ $variant = 'info', theme }) => {
      const config = infoBoxVariants[$variant] || infoBoxVariants.info;
      return config.getColor(theme);
    }};
    margin-top: 2px;
  }
`;

export const InfoBoxContent = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[1]};
`;

// ==================== CONTEXT/DETAIL BOXES ====================

export const ContextBox = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border-left: 4px solid ${({ theme, $color }) => $color || theme.colors.primary.main};
`;

export const ContextTitle = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

export const ContextGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

export const ContextItem = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  
  svg {
    flex-shrink: 0;
    color: ${({ theme }) => theme.colors.neutral.text.secondary};
  }
  
  strong {
    color: ${({ theme }) => theme.colors.neutral.text.primary};
  }
`;

// ==================== SELECTION CARDS (for disposition-style selection) ====================

export const SelectionGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(${({ $minWidth }) => $minWidth || '150px'}, 1fr));
  gap: ${({ theme }) => theme.spacing[2]};
`;

export const SelectionCard = styled.label`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[3]};
  border: 2px solid ${({ $selected, $color, theme }) => $selected ? ($color || theme.colors.status.info) : theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ $selected, $color, theme }) => $selected ? `${$color || theme.colors.status.info}15` : theme.colors.neutral.background.light};
  cursor: pointer;
  transition: all 0.2s ease;
  text-align: center;

  &:hover {
    border-color: ${({ $color, theme }) => $color || theme.colors.status.info};
    background-color: ${({ $color, theme }) => `${$color || theme.colors.status.info}10`};
  }

  input {
    display: none;
  }

  svg {
    color: ${({ $selected, $color, theme }) => $selected ? ($color || theme.colors.status.info) : theme.colors.neutral.text.secondary};
  }
`;

export const SelectionLabel = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme, $selected }) => $selected ? theme.colors.neutral.text.primary : theme.colors.neutral.text.secondary};
`;

// ==================== BADGES & TAGS ====================

export const ProductBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  background-color: ${({ theme, $variant }) => {
    if ($variant === 'warning') return theme.colors.tint.amber;
    if ($variant === 'success') return theme.colors.tint.green;
    return theme.colors.primary.light;
  }};
  color: ${({ theme, $variant }) => {
    if ($variant === 'warning') return theme.colors.tintText.amber;
    if ($variant === 'success') return theme.colors.tintText.green;
    return theme.colors.primary.textStrong;
  }};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

export const BadgeContainer = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[1]};
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

// ==================== CHECKBOX LIST (for product selection, etc.) ====================

export const CheckboxListContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

export const CheckboxListDivider = styled.div`
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  margin: ${({ theme }) => theme.spacing[1]} 0;
`;

export const CheckboxRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
`;

export const CheckboxLabel = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  background-color: ${({ theme, $selected }) => $selected ? theme.colors.tint.blue : theme.colors.neutral.background.light};
  border: 1px solid ${({ theme, $selected }) => $selected ? '#3b82f6' : theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  cursor: ${({ $disabled }) => $disabled ? 'not-allowed' : 'pointer'};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  transition: all 0.15s ease;
  opacity: ${({ $disabled }) => $disabled ? 0.5 : 1};
  
  &:hover {
    border-color: ${({ theme, $disabled }) => $disabled ? theme.colors.neutral.border.light : '#3b82f6'};
  }
  
  input {
    width: 16px;
    height: 16px;
  }
`;

export const CheckboxLabelHighlight = styled(CheckboxLabel)`
  background-color: ${({ theme, $selected }) => $selected ? theme.colors.tint.amber : theme.colors.neutral.background.light};
  border: 1px solid ${({ theme, $selected }) => $selected ? '#f59e0b' : theme.colors.neutral.border.light};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

// ==================== MODAL TITLE WITH ICON ====================

export const ModalTitleWithIcon = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.primary.text};
  margin: 0;
`;

// ==================== DETAIL LIST (for displaying key-value pairs) ====================

export const DetailList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

export const DetailRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: ${({ theme }) => theme.spacing[2]} 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  
  &:last-child {
    border-bottom: none;
  }
`;

export const DetailLabel = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

export const DetailValue = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
`;

// ==================== STATUS BADGE ====================

const statusBadgeVariants = {
  approved: { bg: '20', getColor: (theme) => theme.colors.status.success },
  success: { bg: '20', getColor: (theme) => theme.colors.status.success },
  denied: { bg: '20', getColor: (theme) => theme.colors.status.error },
  error: { bg: '20', getColor: (theme) => theme.colors.status.error },
  pending: { bg: '20', getColor: (theme) => theme.colors.status.warning },
  warning: { bg: '20', getColor: (theme) => theme.colors.status.warning },
  cancelled: { bg: '', getColor: (theme) => theme.colors.neutral.text.secondary, useBgDark: true },
  info: { bg: '20', getColor: (theme) => theme.colors.status.info }
};

export const StatusBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  text-transform: capitalize;
  background-color: ${({ $status = 'info', theme }) => {
    const config = statusBadgeVariants[$status] || statusBadgeVariants.info;
    if (config.useBgDark) return theme.colors.neutral.background.dark;
    return config.getColor(theme) + config.bg;
  }};
  color: ${({ $status = 'info', theme }) => {
    const config = statusBadgeVariants[$status] || statusBadgeVariants.info;
    return config.getColor(theme);
  }};
`;

// ==================== TWO COLUMN GRID (for date ranges, etc.) ====================

export const TwoColumnGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: ${({ theme }) => theme.spacing[4]};
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    grid-template-columns: 1fr;
    gap: ${({ theme }) => theme.spacing[3]};
  }
`;

// ==================== SIMPLE CHECKBOX (inline, without card styling) ====================

export const SimpleCheckbox = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  cursor: pointer;
  
  input {
    width: 16px;
    height: 16px;
    cursor: pointer;
    accent-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

// ==================== REASON/NOTES BOX ====================

export const ReasonBox = styled.div`
  margin-top: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

export const ReasonLabel = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

// ==================== ACTION SECTION (for modal button groups) ====================

export const ActionSection = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  justify-content: flex-end;
  
  &:not(:last-child) {
    margin-bottom: ${({ theme }) => theme.spacing[2]};
  }
`;

export const ActionDivider = styled.div`
  width: 100%;
  height: 1px;
  background-color: ${({ theme }) => theme.colors.neutral.border.light};
  margin: ${({ theme }) => theme.spacing[2]} 0;
`;

export const ActionLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

// ==================== DURATION DISPLAY (for showing calculated values) ====================

export const DurationBadge = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.primary.main}10;
  border: 1px solid ${({ theme }) => theme.colors.primary.main}30;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  margin-top: ${({ theme }) => theme.spacing[3]};
`;

export const DurationRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
`;

export const DurationText = styled.span`
  color: ${({ theme }) => theme.colors.primary.text};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

// ==================== CHARACTER COUNT WITH FOOTER ====================

export const TextAreaFooter = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

export const CharacterCount = styled.span`
  color: ${({ theme, $isNearLimit }) => 
    $isNearLimit ? theme.colors.status.warning : theme.colors.neutral.text.secondary};
`;

// ==================== SKIP/SECONDARY BUTTON ====================

export const SkipButton = styled.button`
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[4]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  font-family: inherit;
  background-color: ${({ theme }) => theme.colors.neutral.background.dark};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  border: none;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};
  
  &:hover:not(:disabled) {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }
  
  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

// Default export for convenience
const ModalFormComponents = {
  // Layout
  ModalFormContent,
  ModalForm,
  FormGroup,
  FormSection,
  FormSectionHeader,
  ModalFormActions,
  InputLabel,
  // Inputs
  Select,
  MultiSelect,
  TextInput,
  // Inputs with inline character count
  InputWithCountWrapper,
  InlineCharCount,
  TextAreaWithCount,
  TextInputWithCount,
  // Labels
  RequiredIndicator,
  HelperText,
  // Radio
  RadioGroup,
  RadioLabel,
  // Loading
  LoadingContainer,
  // Info boxes
  InfoBox,
  InfoBoxContent,
  // Context boxes
  ContextBox,
  ContextTitle,
  ContextGrid,
  ContextItem,
  // Selection cards
  SelectionGrid,
  SelectionCard,
  SelectionLabel,
  // Badges
  ProductBadge,
  BadgeContainer,
  StatusBadge,
  // Checkboxes
  CheckboxListContainer,
  CheckboxListDivider,
  CheckboxRow,
  CheckboxLabel,
  CheckboxLabelHighlight,
  SimpleCheckbox,
  // Title
  ModalTitleWithIcon,
  // Detail list
  DetailList,
  DetailRow,
  DetailLabel,
  DetailValue,
  // Reason/Notes
  ReasonBox,
  ReasonLabel,
  // Actions
  ActionSection,
  ActionDivider,
  ActionLabel,
  // Duration
  DurationBadge,
  DurationRow,
  DurationText,
  // Grid
  TwoColumnGrid,
  // Character count
  TextAreaFooter,
  CharacterCount,
  // Buttons
  SkipButton
};

export default ModalFormComponents;
