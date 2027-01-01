// client/src/components/app/AssetManagement/shared/index.js
// Export all shared Asset Management components, hooks, and utilities

export {
  // Layout
  FormListGrid,
  StickyFormCard,
  ListCard,
  ListCardHeader,
  ListCardTitle,

  // Form
  FormHeader,
  FormTitle,
  FormContent,
  Form,
  FormCloseButton,
  StyledInput,

  // Multi-Selector (styled primitives)
  MultiSelector,
  SelectedItems,
  SelectionChip,
  EmptySelection,
  SelectorSearchContainer,
  SelectorSearchIcon,
  SelectorSearchInput,
  OptionsList,
  OptionItem,

  // Filter/Controls
  ControlsBar,
  FilterContainer,
  FilterInput,

  // Buttons
  AssetButton,
  SubmitButton,
  TableActionButton,

  // Table
  ResponsiveTable,
  TableContainer,
  TableActionButtons,
  SortableHeader,
  SortIcon,

  // Misc
  CountBadge,

  // Section Headers
  AssetSectionHeader,
  AssetSectionTitle,
  ActionButtonsRow
} from './AssetManagementComponents';

// Hooks
export { useAssetForm } from './useAssetForm';
export { useAssetSort, useAssetFilter, useSortedAndFiltered } from './useAssetList';

// Components
export { default as AssetMultiSelector } from './AssetMultiSelector';
export { default as NamedList } from './NamedList';
export { default as AwayWindow } from './AwayWindow';
export { StageSelect, StageBadge } from './StageParts';
