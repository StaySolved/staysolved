// client/src/components/app/common/index.js

export {
  default as Button,
  LogoutButton,
  ActionButton,
  DangerButton,
  WarningButton,
  SuccessButton,
  IconActionButton,
  ToggleChip,
  PaginationButton,
  TextLinkButton
} from './Button/Button';

export { default as Input, Select } from './Input/Input';
export { default as TextArea } from './Input/TextArea';
export { default as LabelledGroup } from './Form/LabelledGroup';
export { default as Switch } from './Form/Switch';
export { default as CopyField } from './CopyField/CopyField';
export { default as ImportFromFile } from './ImportFromFile/ImportFromFile';
export { default as TourCard, TourTitle, TourText, TourQuote, TourOpens } from './Tour/TourCard';
export { useTourTarget } from './Tour/useTourTarget';

export { PageContainer, Content, Section, Form, List, ListItem, StatusItem } from './Layout/Layout';

export { default as ClassificationBadge, useLabelsShown } from './ClassificationBadge';

export { 
  default as Card, 
  CardWithBorder,
  CardHeader, 
  CardTitle, 
  CardSubtitle, 
  CardContent, 
  CardActions 
} from './Card/Card';

export { ModalBackground, ModalContent, ModalHeader, ModalTitle, CloseButton } from './Modal/Modal';

// Confirmation Modal
export { default as ConfirmationModal } from './Modal/ConfirmationModal';
export { ConfirmProvider, useConfirm } from './Modal/ConfirmProvider';
export { SignatureProvider, useSignature } from './Modal/SignatureProvider';
export { NoticeProvider, useNotifications } from './Notices/NoticeProvider';

// Detail List Modal
export { default as DetailListModal } from './Modal/DetailListModal';

// Electronic Signature Modal
export { default as ElectronicSignatureModal } from './Modal/ElectronicSignatureModal';

export { Navbar, NavContent, NavLink, DropdownContainer, DropdownContent } from './Navigation/Navigation';

export { Table, Th, Td } from './Table/Table';

export { PageTitle, SectionTitle, ErrorMessage, SuccessMessage, VisuallyHidden } from './Typography/Typography';
export { AppLogo } from './Typography/AppLogo';

export { FormRow, FormActions, HeaderActions } from './Form/FormLayout';

export { default as Grid } from './Grid/Grid';

export { default as SearchBox } from './Search/SearchBox';

export { default as Pagination } from './Pagination/Pagination';

export { 
  FormSection, 
  InputLabel, 
  CharCount, 
  CustomInputWrapper,
  InputContainer, 
  CustomInput, 
  InputActionButton 
} from './Form/FormComponents';

export {
  ModalFormContent,
  ModalForm,
  FormGroup,
  FormSection as ModalFormSection,
  FormSectionHeader,
  ModalFormActions,
  InputLabel as ModalInputLabel,
  Select as ModalSelect,
  MultiSelect,
  TextInput,
  // Inputs with inline character count
  InputWithCountWrapper,
  InlineCharCount,
  TextAreaWithCount,
  TextInputWithCount,
  RequiredIndicator,
  HelperText,
  RadioGroup,
  RadioLabel,
  LoadingContainer as ModalLoadingContainer,
  InfoBox,
  InfoBoxContent,
  ContextBox,
  ContextTitle,
  ContextGrid,
  ContextItem,
  SelectionGrid,
  SelectionCard,
  SelectionLabel,
  ProductBadge,
  BadgeContainer,
  StatusBadge,
  CheckboxListContainer,
  CheckboxListDivider,
  CheckboxRow,
  CheckboxLabel,
  CheckboxLabelHighlight,
  SimpleCheckbox,
  ModalTitleWithIcon,
  DetailList,
  DetailRow,
  DetailLabel,
  DetailValue,
  ReasonBox,
  ReasonLabel,
  ActionSection,
  ActionDivider,
  ActionLabel,
  DurationBadge,
  DurationRow,
  DurationText,
  TwoColumnGrid,
  TextAreaFooter,
  CharacterCount,
  SkipButton
} from './Form/ModalFormComponents';

export { 
  SearchableSelect, 
  SearchInput, 
  SearchIcon, 
  DropdownList, 
  DropdownItem 
} from './Search/SearchableSelect';
export { default as useCombobox } from './Search/useCombobox';

export { 
  FileUploadSection, 
  CameraOptionsContainer, 
  CameraButton, 
  FileInput, 
  ProcessingStatus, 
  FileList, 
  FileItem, 
  FileInfo, 
  FileName, 
  FileSize, 
  FileActions, 
  FileActionButton,
  CompactCameraButton,
  CameraButtonLabel,
  ImageUpload
} from './FileUpload';

export { 
  WorkManagementSection, 
  WorkManagementHeader, 
  WorkersBadge, 
  WorkersDisplay, 
  WorkerItem, 
  WorkerInfo, 
  WorkerName, 
  WorkerStatus, 
  WorkerTime, 
  WorkControlsContainer, 
  WorkButton, 
  StatusSelect, 
  PauseStatusDisplay, 
  PauseIcon, 
  PauseInfo, 
  PauseReason, 
  PauseTime 
} from './WorkManagement/WorkComponents';

export { 
  IssuesList, 
  IssueItem, 
  IssueHeader, 
  IssueContent, 
  IssueActions, 
  IssueActionButton, 
  IssueDescription, 
  IssueComments, 
  CommentsHeader, 
  CommentsText, 
  AttachmentsSection, 
  AttachmentsHeader, 
  AttachmentsList, 
  AttachmentItem, 
  EditHistory, 
  EditHistoryHeader, 
  IssueStatus, 
  ResolutionDetails, 
  ResolutionList, 
  IssueAuditTrail, 
  AuditEntry, 
  UserName, 
  TimeStamp 
} from './Issues/IssueComponents';

export { SeenBefore, SeenBeforeForIssue } from './Issues/SeenBefore';

export { 
  ImageViewerModal, 
  ImageViewerContent, 
  ImageViewerHeader, 
  ImageContainer, 
  ViewerImage,
  PhotoThumbLink,
  PhotoThumb
} from './ImageViewer/ImageViewerComponents';

export { 
  TabContainer, 
  TabList, 
  Tab, 
  TabContent,
  ScrollableTabList
} from './Tabs/Tabs';

export { 
  StatsGrid,
  StatsContainer,
  StatCard,
  StatCardComponent,
  StatInfo,
  StatTitle,
  StatValue,
  StatSubtitle
} from './Stats/StatsGrid';

export { 
  Accordion, 
  AccordionItem, 
  AccordionSubSection, 
  AccordionSubSectionTitle 
} from './Accordion/Accordion';

export { default as LoadingSpinner } from './LoadingSpinner/LoadingSpinner';
export { default as EmptyState } from './EmptyState/EmptyState';
export { default as StatusIndicator } from './StatusIndicator/StatusIndicator';
export { default as ConnectionStatus } from './StatusIndicator/ConnectionStatus';
export { default as ButtonGroup } from './ButtonGroup/ButtonGroup';

// Tag-based Multi-Select Component
export { default as TagMultiSelect } from './Form/TagMultiSelect';

// Dashboard Layout Components
export { 
  // Layout
  DashboardContainer,
  MainContent,
  DashboardSection,
  ContentGrid,
  FlexBetween,
  ActionButtons,
  // Section
  SectionHeader,
  SectionTitle as DashboardSectionTitle,
  // Text
  SecondaryText,
  MetaText,
  // Feedback
  MessageBanner,
  LoadingContainer,
  InlineSpinner,
  Spin,
  // Badge
  Badge,
  MetaBadge,
  // List
  ListContainer,
  ListItemCard,
  // Card Header / Status Banner
  StatusBanner,
  StatusBannerLabel,
  StatusBannerValue,
  NotesDisplay,
  // Dismissible Banner
  DismissibleBannerWrapper,
  DismissibleBannerContent,
  DismissButton,
  // Transition Display (From → To patterns)
  TransitionContainer,
  TransitionRow,
  TransitionLabel,
  TransitionValue,
  TransitionArrow,
  // Progress
  ProgressBarContainer,
  ProgressBarFill,
  // Stats
  StatRow,
  StatLabel,
  StatValue as DashboardStatValue,
  // Button
  IconButton,
  // Field
  FieldGroup,
  FieldLabel,
  FieldValue,
  // Page Header
  PageHeader,
  PageHeaderTitle,
  PageHeaderActions,
  // Section Card (header/content split pattern)
  SectionCard,
  SectionCardHeader,
  SectionCardTitle,
  SectionCardHeaderControls,
  SectionCardContent
} from './DashboardLayout/DashboardLayout';

// SearchableDropdown with Add New functionality
export { default as SearchableDropdown } from './Search/SearchableDropdown';

// Filter Components
export {
  FilterBar,
  FilterGroup,
  FilterLabel,
  FilterSelect,
  FilterInput,
  FilterRow,
  SearchInputWrapper,
  SearchIconContainer,
  FilterActions,
  FilterDivider,
  ActiveFiltersContainer,
  FilterTag,
  SortControl,
  SortSelect,
  SortButton,
  CollapsibleFilterBar,
  SearchableFilterSelect
} from './Filter';

// Chart Components
export {
  CHART_COLORS,
  STATUS_COLORS,
  ChartsGrid,
  ChartCard,
  ChartTitle,
  ChartContainer,
  ChartEmptyState,
  ChartLegend,
  LegendItem,
  LegendColor,
  MetricsRow,
  MetricCard,
  MetricValue,
  MetricLabel,
  MetricChange,
  DataTableContainer,
  DataTable,
  tooltipStyles,
  ExpandableChart
} from './Charts';

// FormList Layout Components (list + sticky form two-column pattern)
export {
  FormListGrid,
  StickyFormCard,
  ListCard,
  ListCardHeader,
  ListCardTitle,
  CountBadge,
  FormHeader,
  FormTitle,
  FormContent,
  FormCloseButton,
  ControlsBar,
  SubmitButton
} from './FormListLayout/FormListLayout';

// Management Patterns (shared across Problem, Resolution, Role, User management pages)
export {
  MgmtSearchContainer,
  MgmtSearchIcon,
  MgmtSearchInput,
  MgmtResponsiveTable,
  MgmtTableContainer,
  MgmtActionButton,
  MgmtActionButtonsGroup,
  MgmtCardBody,
  MgmtStyledButton,
  MgmtStyledInput,
  MgmtStyledTextArea,
  MgmtHelpText,
  MgmtSectionHeader,
  MgmtSectionTitle,
  MgmtBulkImportSection,
  MgmtToggleButton,
  MgmtQualityBadge,
  MgmtCheckboxGroup,
  MgmtCheckboxLabel,
  MgmtCheckbox
} from './ManagementPatterns/ManagementPatterns';

// Responsive Data Components (Table/Mobile Cards Pattern)
export {
  // Table/Mobile toggle containers
  ResponsiveTableContainer,
  MobileCardsList,
  // Status card components
  StatusCard,
  StatusCardHeader,
  StatusCardTitle,
  StatusCardDetail,
  StatusCardLabel,
  // Expandable card components
  StatusCardExpandIcon,
  StatusCardExpandableContent,
  StatusCardExpandedList,
  StatusCardExpandedListItem,
  // Table cell extensions
  StatusIndicatorCell,
  StatusTh,
  BoldTd,
  EmptyTableCell,
  CenteredTd,
  NumericTd
} from './ResponsiveData';

// Language pickers
export { default as LanguageOptions, useLanguageLabel } from './Language/LanguageOptions';
export { default as TranslatedNamesFields } from './Language/TranslatedNamesFields';
// Questions the plant writes: the editor for a list of fields, the inputs for their answers
// and the answers read only (utils/fields.js)
export { default as FieldsEditor } from './Fields/FieldsEditor';
export { default as AnswerInputs } from './Fields/AnswerInputs';
export { default as AnswerList } from './Fields/AnswerList';
export { default as EditNamesModal } from './Language/EditNamesModal';
export { default as ViewBar } from './Views/ViewBar';
