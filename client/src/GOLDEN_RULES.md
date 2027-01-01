# Golden Rules for the StaySolved Web Application

> How the screens are written: shared code in one place, mobile-first layouts and the same patterns on every page.

---

## Table of Contents

1. [File Structure & Organization](#1-file-structure--organization)
2. [Imports & Dependencies](#2-imports--dependencies)
3. [Common Components Reference](#3-common-components-reference)
4. [Styled Components Rules](#4-styled-components-rules)
5. [State Management](#5-state-management)
6. [Custom Hooks](#6-custom-hooks)
7. [Mobile-First Design](#7-mobile-first-design)
8. [Theme Usage](#8-theme-usage)
9. [PropTypes](#9-proptypes)
10. [Component Composition](#10-component-composition)
11. [Common UI Patterns](#11-common-ui-patterns)
12. [Code Examples](#12-code-examples)
13. [Anti-Patterns to Avoid](#13-anti-patterns-to-avoid)
14. [Checklist for New Pages](#14-checklist-for-new-pages)
15. [Text and Languages](#15-text-and-languages)
16. [Testing a Screen](#16-testing-a-screen)

---

## 1. File Structure & Organization

### 1.1 File Header Comment
Every file MUST start with a path comment and purpose description:

```javascript
// client/src/components/app/[ModuleName]/[FileName].js
// [Brief description of what this component does]
```

### 1.2 Import Order (Strict)
Imports MUST follow this exact order with blank lines between groups:

```javascript
// 1. React and React hooks
import React, { useState, useEffect, useCallback, useMemo } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries (styled-components, react-router, etc.)
import styled from 'styled-components';
import { useNavigate, useParams } from 'react-router-dom';

// 4. Icons (lucide-react ONLY)
import { IconName1, IconName2 } from 'lucide-react';

// 5. API and utilities
import { api, ApiError } from '../../../utils/apiClient';
import websocketClient from '../../../utils/websocketClient';
import { hasPermission } from '../../../utils/permissions';

// 6. Custom hooks
import { useCustomHook } from '../../../hooks';

// 7. Common components (ALWAYS from '../common' or '../../common')
import {
  PageContainer,
  Content,
  // ... other common components
} from '../common';

// 8. Theme/mixins (ONLY if needed for custom styled components)
import { mixins } from '../../../styles/app/theme';

// 9. Local/child components
import ChildComponent from './components/ChildComponent';

// 10. Local constants/config
import { CONSTANTS } from './config';
```

### 1.3 Directory Structure for Modules

```
ModuleName/
├── index.js                    # Main component + exports
├── components/                 # Sub-components
│   ├── ComponentA.js
│   └── ComponentB.js
├── hooks/                      # Module-specific hooks (if needed)
│   └── useModuleData.js
├── config/                     # Constants, configurations
│   └── moduleConstants.js
└── utils/                      # Module-specific utilities (if needed)
    └── moduleUtils.js
```

---

## 2. Imports & Dependencies

### 2.1 MANDATORY Common Component Imports
Every page component MUST import from `'../common'` or `'../../common'`. Never recreate these:

```javascript
// ✅ CORRECT - Always import from common
import {
  PageContainer,
  Content,
  PageTitle,
  ErrorMessage,
  Button,
  LoadingSpinner,
  EmptyState
} from '../common';

// ❌ WRONG - Never create your own versions
const PageContainer = styled.div`...`; // DON'T DO THIS
```

### 2.2 Icon Library
ONLY use `lucide-react`. Never use other icon libraries:

```javascript
// ✅ CORRECT
import { Plus, Edit, Trash2, ChevronRight } from 'lucide-react';

// ❌ WRONG
import { FaPlus } from 'react-icons/fa';  // DON'T USE
import AddIcon from '@mui/icons-material/Add';  // DON'T USE
```

### 2.3 Styling
ONLY use `styled-components`. Never use inline styles or CSS modules:

```javascript
// ✅ CORRECT
import styled from 'styled-components';

// ❌ WRONG
import styles from './Component.module.css';  // DON'T USE
<div style={{ padding: '16px' }}>  // DON'T USE
```

---

## 3. Common Components Reference

### 3.1 Page Layout Components
Use these for EVERY page:

| Component | Use Case | Import From |
|-----------|----------|-------------|
| `PageContainer` | Outermost wrapper for every page | `common` |
| `Content` | Content wrapper inside PageContainer | `common` |
| `PageTitle` | Main page heading | `common` |
| `DashboardContainer` | Container for dashboard-style layouts | `common` |
| `DashboardLayout` | Flex layout for dashboard content | `common` |
| `MainContent` | Main content area wrapper | `common` |
| `DashboardSection` | Card-like section with shadow | `common` |
| `Section` | Basic section wrapper | `common` |

**Standard Page Structure:**
```jsx
<PageContainer>
  <Content>
    <PageTitle>Page Name</PageTitle>
    <DashboardLayout>
      {/* or DashboardContainer for more control */}
      <MainContent>
        {/* Page content */}
      </MainContent>
    </DashboardLayout>
  </Content>
</PageContainer>
```

**Every page has one `h1` inside `Content`.** The browser tab is named from it ("Timeline · StaySolved"), and
screen readers start there. Use `PageTitle`; where the design shows no heading, `<VisuallyHidden as="h1">`;
where an `EmptyState` is the whole page ("Page not found"), give it `titleAs="h1"`. Four pages had none and
their tabs all said "StaySolved".

### 3.2 Feedback Components

| Component | Use Case | Props |
|-----------|----------|-------|
| `LoadingSpinner` | Full loading state | `message?: string` |
| `LoadingContainer` | Inline loading text | children |
| `EmptyState` | No data state | `icon?, title?, titleAs?, message?` |
| `ErrorMessage` | Error display | children (error text) |
| `SuccessMessage` | Success display | children |
| `MessageBanner` | Info banner | children |
| `useNotifications()` | "Saved" or "that failed" after an action, shown over the page or window | `showNotification({ type, message })` |

**Usage:**
```jsx
// Loading state
if (loading) {
  return <LoadingSpinner message="Loading data..." />;
}

// Empty state
if (data.length === 0) {
  return (
    <EmptyState 
      icon={Package}
      title="No items found"
      message="Try adjusting your filters."
    />
  );
}

// Error state
{error && <ErrorMessage>{error}</ErrorMessage>}

// After an action: one line at the bottom of the screen, over any open window
const { showNotification } = useNotifications();
showNotification({ type: 'success', message: t('thing.saved') });   // goes after 4 seconds
showNotification({ type: 'error', message: errorMessage(err) });    // stays until closed
```

`showNotification` takes one object. Types: `info`, `success`, `warning` (8 seconds) and
`error`. The app draws the notices in one place (`common/Notices/NoticeProvider.js`); a
screen never keeps its own list. Keep `ErrorMessage` for what belongs to the page itself
(a list that failed to load, a form's problem).

### 3.3 Button Components

| Component | Use Case | Variants |
|-----------|----------|----------|
| `Button` | Primary button | `$variant="primary\|secondary\|sort"`, `$active` |
| `ActionButton` | Icon + text button | - |
| `DangerButton` | Destructive actions | - |
| `WarningButton` | Warning actions | - |
| `SuccessButton` | Positive actions | - |
| `IconButton` | Icon-only button | - |
| `ButtonGroup` | Group of buttons | - |

**Usage:**
```jsx
<ButtonGroup>
  <Button 
    $variant="sort" 
    $active={sortBy === 'name'}
    onClick={() => setSortBy('name')}
  >
    Sort by Name
  </Button>
  <Button $variant="primary">
    <Plus size={16} /> Add New
  </Button>
</ButtonGroup>
```

### 3.4 Form Components

| Component | Use Case |
|-----------|----------|
| `Input`, `Select`, `TextArea` | Basic form inputs |
| `FormGroup` | Form field wrapper |
| `FormSection` | Section within form |
| `InputLabel` | Label with optional required indicator |
| `RequiredIndicator` | Red asterisk |
| `HelperText` | Help text below input |
| `CharCount` | Character counter |
| `SearchBox` | Search input with icon |
| `SearchableSelect` | Dropdown with search |
| `SearchableDropdown` | Dropdown with "Add New" option |

### 3.5 Modal Components

| Component | Use Case |
|-----------|----------|
| `Modal.Background` | Modal backdrop |
| `Modal.Content` | Modal container |
| `Modal.Header` | Modal header |
| `Modal.Title` | Modal title |
| `Modal.CloseButton` | Close button |
| `ConfirmationModal` | Confirm/cancel dialog |
| `ModalFormContent` | Form wrapper in modal |
| `useConfirm()` | Ask "are you sure?" in one line: `if (!(await confirm({ message, confirmText }))) return;` |
| `useSignature()` | Ask for the person's electronic signature: `const signature = await sign({ description }); if (!signature) return;` then send `{ ...data, ...signature }` |

Never `window.confirm`, `window.alert` or `window.prompt`: they can't be translated or styled and some kiosk browsers block them. Never draw your own overlay (`position: fixed`): `Modal.Background` with `Modal.Content` is a real dialog (focus stays inside, Escape closes, a click outside doesn't throw away what was typed).

A route that needs an electronic signature (the server answers "Electronic signature required") must be called with the fields `useSignature()` returns. Five screens once called such routes without asking, and each action was dead.

### 3.6 Data Display Components

| Component | Use Case |
|-----------|----------|
| `Grid` | Responsive grid layout |
| `Table`, `Th`, `Td` | Table components |
| `Card`, `CardHeader`, `CardContent` | Card layout |
| `ListContainer`, `ListItemCard` | List layouts |
| `Badge` | Status/category badges |
| `StatusIndicator` | Connection status |
| `Accordion`, `AccordionItem` | Collapsible sections |

### 3.7 Tab Components

| Component | Use Case |
|-----------|----------|
| `TabContainer` | Tab wrapper |
| `TabList` | Tab button container (basic) |
| `ScrollableTabList` | Tab container with scroll indicators (use for mobile) |
| `Tab` | Individual tab button |
| `TabContent` | Tab content area |

**ScrollableTabList** - Use when tabs may overflow on mobile:
- Shows fade + arrow indicators when content can scroll
- Indicators auto-hide when no scroll is needed
- Drop-in replacement for `TabList`

```jsx
<TabContainer>
  <ScrollableTabList>
    <Tab $active={selectedTab === 'tab1'} onClick={() => setTab('tab1')}>
      Tab One
    </Tab>
    <Tab $active={selectedTab === 'tab2'} onClick={() => setTab('tab2')}>
      Tab Two
    </Tab>
    <Tab $active={selectedTab === 'tab3'} onClick={() => setTab('tab3')}>
      Tab Three
    </Tab>
  </ScrollableTabList>
</TabContainer>

<TabContent>
  {selectedTab === 'tab1' && <Tab1Content />}
  {selectedTab === 'tab2' && <Tab2Content />}
  {selectedTab === 'tab3' && <Tab3Content />}
</TabContent>
```

### 3.8 Stats Components

| Component | Use Case |
|-----------|----------|
| `StatsGrid` | Grid of stat cards |
| `StatsContainer` | Stats wrapper |
| `StatCardComponent` | Individual stat card |
| `StatCard`, `StatContent`, `StatIcon`, `StatInfo`, `StatTitle`, `StatValue` | Stat card parts |

### 3.9 Filter Components

| Component | Use Case |
|-----------|----------|
| `CollapsibleFilterBar` | Collapsible wrapper for filters (compact on mobile) |
| `FilterBar` | Filter container |
| `FilterGroup` | Label + input pair (stacks on mobile) |
| `FilterLabel` | Filter label |
| `FilterSelect` | Filter dropdown |
| `FilterInput` | Text/date input |
| `FilterRow` | Groups related filters horizontally (e.g., date range) |
| `FilterTag` | Active filter tag |
| `SortControl`, `SortSelect`, `SortButton` | Sorting controls |

**CollapsibleFilterBar** - Use to hide filters behind a toggle button:
- `title` - Button text (default: "Filters")
- `activeFilterCount` - Shows badge with count of active filters
- `defaultOpen` - Start expanded (default: false)

```jsx
// Calculate active filters for badge
const activeFilterCount = useMemo(() => {
  let count = 0;
  if (lineFilter !== 'all') count++;
  if (shiftFilter !== 'all') count++;
  return count;
}, [lineFilter, shiftFilter]);

<CollapsibleFilterBar 
  title="Report Filters" 
  activeFilterCount={activeFilterCount}
>
  <FilterBar>
    <FilterGroup>
      <FilterLabel>Machine</FilterLabel>
      <FilterSelect value={...} onChange={...}>
        <option value="all">All Machines</option>
      </FilterSelect>
    </FilterGroup>
    
    {/* Date range - stays side by side on mobile */}
    <FilterRow>
      <FilterGroup>
        <FilterLabel>Start</FilterLabel>
        <FilterInput type="date" value={...} onChange={...} />
      </FilterGroup>
      <FilterGroup>
        <FilterLabel>End</FilterLabel>
        <FilterInput type="date" value={...} onChange={...} />
      </FilterGroup>
    </FilterRow>
  </FilterBar>
</CollapsibleFilterBar>
```

**Mobile Behavior:**
- `CollapsibleFilterBar` shows a compact toggle button when collapsed
- Badge displays active filter count
- `FilterBar` stacks vertically on mobile with full-width inputs
- `FilterRow` keeps related inputs side-by-side (useful for Start/End dates)

### 3.10 File Upload Components

| Component | Use Case |
|-----------|----------|
| `FileInput` | Hidden file input |
| `FileList`, `FileItem` | File list display |
| `FileName`, `FileSize` | File info display |
| `FileActionButton` | File action (remove, etc.) |
| `CompactCameraButton` | Camera capture button |
| `ImageUpload` | Complete image upload component |
| `NamedList` (`AssetManagement/shared`) | A short list of the plant's own names kept on the page that uses it: add, rename, remove, with how many things use each. An item can be of a kind (`kinds`) and carry a number (`number`: a kind of changeover's target time). The families of products and the places a tooling can be while it is out are two of it (`ProductFamilies.js`, `AwayStatuses.js`): a third list is a third thin wrapper, not a third screen |
| `AwayWindow` (`AssetManagement/shared`) | The window that says where a thing is while it is out of its place: a status of the plant's, a note, the date it is due back. The tooling page and the tree both open it |
| `ImportFromFile` | A list brought in from a spreadsheet saved as CSV: the window lists the columns, offers an example, checks every row before anything is saved and says why a row cannot come in. The page gives the columns, the example and two calls (`check`, `bringIn`); `AssetTree/components/TreeFromFile.js` is the pattern. `readCsv` and `rowsByColumn` (`utils/csv.js`) read the file: comma, semicolon or tab, headings in the person's language or by key |
| `FieldsEditor`, `AnswerInputs`, `AnswerList` | Questions the plant writes (`utils/fields.js`). `FieldsEditor` is where a plant writes a form's own fields (name, kind of answer, needed, unit, options; a removed field is retired and can be asked again). `AnswerInputs` shows one box per field by its kind and keeps `{ [field key]: value }` in the form that shows it; `AnswerList` shows a record's answers read only, in words. The lists a person or a thing is picked from come from `useFieldChoices(fields)`. `AssetTree/components/AssetTypeManager.js`, `AssetForm.js` and `AssetDetailPanel.js` are the examples. Never draw a field's box by its type in a screen of your own. |
| `useFormSetup(form)` | What the plant chose for a form (Plant Settings > Forms): `shows(key)` and `needs(key)` for the form's own fields that can be changed, and `fields`, the plant's own, for `AnswerInputs` at the end of the form. The form always sends `answers` (only the keys asked today). `AssetManagement/tabs/ProductsTab.js` is the example. Read the keys into constants above the markup (the wording lint rule reads a key inside JSX as text). |
| `SettingsWindow` (`SetupSheets/`) | A line's settings: what its setup sheet is for, each setting with its standard and what is set now, and by permission change at the line, set back, make it the standard, change the standard, history, copy. Opened from the line's card. The set-up page beside it (`SettingsSetup`) is `FieldsEditor` with `withHeadings` for a kind of line. Never show or save a setting's value any other way. |
| `useCallKinds()`, `callKindIcon(kind)`, `isOtherCall(issue)` (`hooks/useCallKinds.js`, `utils/callKinds.js`) | The plant's kinds of call and the icon of each. A kind shows as its icon and its word, never a colour. A call that is not a problem has no cause and no fix: show "Close", not "Resolve", and never its root cause. |

### 3.11 Chart Components

| Component | Use Case |
|-----------|----------|
| `ChartsGrid` | Grid of charts |
| `ChartCard` | Chart container |
| `ChartTitle` | Chart heading |
| `ChartContainer` | Chart wrapper with height control |
| `ChartEmptyState` | No data state for charts |
| `ChartLegend`, `LegendItem` | Chart legend |
| `MetricsRow`, `MetricCard` | Metrics display |
| `ExpandableChart` | **Mobile fullscreen expand wrapper** |

### 3.12 ExpandableChart Component (Mobile Enhancement)

The `ExpandableChart` component provides mobile-friendly fullscreen chart viewing with landscape orientation hints. **Use this for ALL charts on pages with analytics.**

**Import:**
```javascript
import { ExpandableChart } from '../common';
```

**Props:**

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `title` | string | `'Chart'` | Title displayed in fullscreen modal header |
| `icon` | ReactNode | `null` | Icon displayed with title (use lucide-react) |
| `children` | ReactNode | required | The chart content (ResponsiveContainer + Chart) |
| `expandedHeight` | string | `'100%'` | Height of chart in expanded mode |

**Usage Pattern:**
```jsx
import { BarChart as BarChartIcon } from 'lucide-react';
import { ChartCard, ChartTitle, ChartContainer, ExpandableChart, ChartEmptyState } from '../common';

// Inside your component:
<ChartCard>
  <ChartHeader>
    <BarChartIcon size={16} />
    <ChartTitle>Issues by Machine</ChartTitle>
  </ChartHeader>
  
  {data.length ? (
    <ExpandableChart 
      title="Issues by Machine"
      icon={<BarChartIcon size={20} />}
    >
      <ChartContainer $height="250px">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data}>
            {/* ... chart configuration */}
          </BarChart>
        </ResponsiveContainer>
      </ChartContainer>
    </ExpandableChart>
  ) : (
    <ChartEmptyState>No data available</ChartEmptyState>
  )}
</ChartCard>
```

**Features:**
- Expand button only visible on mobile/tablet (≤992px)
- Opens fullscreen modal on tap
- Shows "Rotate your phone for best view" hint in portrait mode
- Hint auto-hides in landscape orientation
- Close with X button or Escape key
- Prevents body scroll when modal is open

**Best Practices:**
- Always wrap charts with `ExpandableChart` on analytics pages
- Use the same title and icon in both the card header and ExpandableChart
- Ensure charts use `ResponsiveContainer` with `width="100%"` and `height="100%"`
- Place `ChartContainer` with fixed height inside `ExpandableChart`

### 3.13 Card Status & Alert Components

These components provide consistent patterns for status displays, alerts, and transitions.

| Component | Use Case |
|-----------|----------|
| `StatusBanner` | Full-width colored header for cards (status + date) |
| `StatusBannerLabel` | Left label in StatusBanner (status text) |
| `StatusBannerValue` | Right value in StatusBanner (date/time) |
| `NotesDisplay` | Italicized notes/comments box in cards |
| `MetaBadge` | Simple inline metadata display (duration, count) |
| `DismissibleBannerWrapper` | Wrapper for dismissible MessageBanner |
| `DismissibleBannerContent` | Content with .alert-title/.alert-message styling |
| `DismissButton` | Dismiss X button for banners |

**StatusBanner** - Use at top of cards to show status:
```jsx
import { StatusBanner, StatusBannerLabel, StatusBannerValue } from '../common';

<StatusBanner $variant="in_progress">
  <StatusBannerLabel>In Progress</StatusBannerLabel>
  <StatusBannerValue>Jan 25, 2:30 PM</StatusBannerValue>
</StatusBanner>
```

**Variants:** `'scheduled'`, `'in_progress'`, `'completed'`, `'overdue'`, `'error'`, `'warning'`, `'success'`, `'info'`

**NotesDisplay** - Display notes/comments:
```jsx
import { NotesDisplay } from '../common';

<NotesDisplay>This is a note about the changeover...</NotesDisplay>
<NotesDisplay $variant="bordered">This has a left border accent</NotesDisplay>
```

**MetaBadge** - Simple metadata display:
```jsx
import { MetaBadge } from '../common';

<MetaBadge>Duration: 2h 30m</MetaBadge>
<MetaBadge $variant="muted">5 items</MetaBadge>
```

**Dismissible Banner** - Create alerts with dismiss button:
```jsx
import { X } from 'lucide-react';
import {
  MessageBanner,
  DismissibleBannerWrapper,
  DismissibleBannerContent,
  DismissButton
} from '../common';

<MessageBanner $variant="error">
  <DismissibleBannerWrapper>
    <DismissibleBannerContent>
      <div className="alert-title">3 Overdue Items</div>
      <div className="alert-message">These items need attention.</div>
    </DismissibleBannerContent>
    <DismissButton onClick={handleDismiss}>
      <X size={20} />
    </DismissButton>
  </DismissibleBannerWrapper>
</MessageBanner>
```

### 3.14 Transition Display Components

Use for "From → To" patterns like tooling changes, status transitions, or before/after comparisons.

| Component | Use Case |
|-----------|----------|
| `TransitionContainer` | Wrapper for transition display |
| `TransitionRow` | Row with label and value |
| `TransitionLabel` | FROM/TO label (uppercase, small) |
| `TransitionValue` | Value display |
| `TransitionArrow` | Arrow indicator between rows |

**Usage Pattern:**
```jsx
import { ArrowDown } from 'lucide-react';
import {
  TransitionContainer,
  TransitionRow,
  TransitionLabel,
  TransitionValue,
  TransitionArrow
} from '../common';

<TransitionContainer>
  <TransitionRow>
    <TransitionLabel>From</TransitionLabel>
    <TransitionValue>Tooling A, Tooling B</TransitionValue>
  </TransitionRow>
  
  <TransitionArrow>
    <ArrowDown size={16} />
  </TransitionArrow>
  
  <TransitionRow>
    <TransitionLabel>To</TransitionLabel>
    <TransitionValue>Tooling C</TransitionValue>
  </TransitionRow>
</TransitionContainer>
```

**Use Cases:**
- SMED tooling changeovers (From Tooling → To Tooling)
- Status transitions (Previous Status → New Status)
- Version comparisons (v1.0 → v2.0)
- Any before/after display

---

## 4. Styled Components Rules

### 4.1 When to Create Custom Styled Components

**✅ CREATE custom styled component when:**
- The component has truly unique visual requirements not covered by common components
- You need animations specific to this page
- You need to extend a common component with page-specific styling

**❌ DO NOT CREATE when:**
- A common component already exists for that purpose
- You're just adding padding/margin (use theme spacing in the common component)
- The style is reusable across multiple pages (add to common instead)

### 4.2 Naming Convention
Custom styled components MUST use PascalCase and be descriptive:

```javascript
// ✅ CORRECT
const ActionButtons = styled.div`...`;
const ResultsSummary = styled.div`...`;
const StatusUnderline = styled.div`...`;

// ❌ WRONG
const Wrapper = styled.div`...`;  // Too generic
const Div1 = styled.div`...`;     // Not descriptive
const myButton = styled.button`...`;  // Not PascalCase
```

### 4.3 Extending Common Components
When you need to modify a common component, extend it:

```javascript
// ✅ CORRECT - Extend common component
const ResponsiveButton = styled(Button)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    justify-content: center;
  }
`;

// ❌ WRONG - Recreating from scratch
const MyButton = styled.button`
  // ... copying all Button styles
`;
```

### 4.4 Theme Access Pattern
ALWAYS access theme values via the theme prop:

```javascript
// ✅ CORRECT
const Component = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  transition: all ${({ theme }) => theme.transitions.base};
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

// ❌ WRONG - Hardcoded values
const Component = styled.div`
  padding: 16px;           // DON'T hardcode
  color: #212529;          // DON'T hardcode
  font-size: 1rem;         // DON'T hardcode
`;
```

### 4.5 Using Mixins
Import mixins only when needed for DRY styling:

```javascript
import { mixins } from '../../../styles/app/theme';

const FlexContainer = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
`;

const CenteredContent = styled.div`
  ${mixins.flexCenter};
`;

const SpaceBetween = styled.div`
  ${mixins.flexBetween};
`;
```

**Available Mixins:**
- `mixins.flexCenter` - Center content
- `mixins.flexBetween` - Space between items
- `mixins.flexColumn` - Column direction
- `mixins.ellipsis` - Text truncation
- `mixins.hoverShadow` - Hover shadow effect
- `mixins.container` - Responsive container

### 4.6 Transient Props
Use `$` prefix for styled-component props that shouldn't be passed to DOM:

```javascript
// ✅ CORRECT
const Button = styled.button`
  background: ${({ $variant, theme }) => 
    $variant === 'primary' ? theme.colors.primary.main : 'transparent'
  };
  opacity: ${({ $active }) => $active ? 1 : 0.7};
`;

<Button $variant="primary" $active={isActive}>Click</Button>

// ❌ WRONG - Will cause React DOM warnings
const Button = styled.button`
  background: ${({ variant }) => ...};
`;

<Button variant="primary">Click</Button>  // 'variant' passed to DOM
```

---

## 5. State Management

### 5.1 Consolidated State Objects
For components with multiple related state values, use a single state object:

```javascript
// ✅ CORRECT - Single state object
const [dashboardState, setDashboardState] = useState({
  selectedLine: null,
  error: null,
  isLoading: false,
  sortBy: 'priority'
});

// Update specific properties
setDashboardState(prev => ({ ...prev, sortBy: 'name' }));

// ❌ WRONG - Multiple useState for related values
const [selectedLine, setSelectedLine] = useState(null);
const [error, setError] = useState(null);
const [isLoading, setIsLoading] = useState(false);
const [sortBy, setSortBy] = useState('priority');
```

### 5.2 When to Use Separate useState
Use separate useState for truly independent values:

```javascript
// ✅ CORRECT - Independent concerns
const [modalOpen, setModalOpen] = useState(false);
const [selectedItem, setSelectedItem] = useState(null);
```

### 5.3 useCallback for Event Handlers
Wrap event handlers in useCallback to prevent unnecessary re-renders:

```javascript
// ✅ CORRECT
const handleLineClick = useCallback((machine) => {
  setDashboardState(prev => ({ ...prev, selectedLine: machine }));
}, []);

const handleModalClose = useCallback(() => {
  setDashboardState(prev => ({ ...prev, selectedLine: null }));
}, []);
```

### 5.4 useMemo for Expensive Computations
Use useMemo for sorted/filtered lists and permission checks:

```javascript
// ✅ CORRECT
const sortedLines = useMemo(() => {
  const sorted = [...lines];
  return sorted.sort((a, b) => /* sorting logic */);
}, [lines, sortBy]);

const permissions = useMemo(() => ({
  canManage: hasPermission(user, 'MANAGE_LINES'),
  canView: hasPermission(user, 'VIEW_LINES')
}), [user]);
```

---

## 6. Custom Hooks

### 6.1 When to Create a Custom Hook
Create a custom hook when:
- Data fetching logic is complex (multiple API calls)
- WebSocket subscriptions are needed
- Logic is reusable across components
- Component has too much state/effect logic

### 6.2 Hook Naming Convention
All hooks MUST start with `use`:

```javascript
// ✅ CORRECT
export function useDashboardData(user) { ... }
export function useIncidentList() { ... }
export function useLeaveData(userId) { ... }

// ❌ WRONG
export function getDashboardData(user) { ... }  // Not a hook name
export function DashboardData(user) { ... }     // Not a hook name
```

### 6.3 Hook Structure Template

```javascript
// hooks/useModuleData.js

import { useState, useEffect, useCallback, useMemo } from 'react';
import { api, ApiError } from '../utils/apiClient';
import websocketClient from '../utils/websocketClient';

export function useModuleData(userId) {
  // 1. State
  const [state, setState] = useState({
    data: [],
    loading: true,
    error: null
  });

  // 2. Memoized values
  const processedData = useMemo(() => {
    return state.data.filter(/* ... */);
  }, [state.data]);

  // 3. Callbacks
  const fetchData = useCallback(async () => {
    setState(prev => ({ ...prev, loading: true, error: null }));
    try {
      const response = await api.module.getData();
      setState(prev => ({ 
        ...prev, 
        data: response.data,
        loading: false 
      }));
    } catch (err) {
      setState(prev => ({ 
        ...prev, 
        error: err.message,
        loading: false 
      }));
    }
  }, []);

  const updateItem = useCallback(async (id, updates) => {
    // ... update logic
  }, []);

  // 4. Effects
  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // 5. WebSocket subscriptions
  useEffect(() => {
    const handleUpdate = (update) => {
      // ... handle real-time update
    };

    websocketClient.on('module:update', handleUpdate);
    return () => websocketClient.off('module:update', handleUpdate);
  }, []);

  // 6. Return values
  return {
    // Data
    data: processedData,
    loading: state.loading,
    error: state.error,
    
    // Actions
    refresh: fetchData,
    updateItem
  };
}
```

### 6.4 Export Hooks from index.js
All hooks should be exported from `hooks/index.js`:

```javascript
// hooks/index.js
export { useDashboardData } from './useDashboardData';
export { useIncidentList } from './useIncidentList';
// ... etc
```

---

## 7. Mobile-First Design

### 7.1 Breakpoint Reference

| Breakpoint | Value | Use Case |
|------------|-------|----------|
| `xs` | 0px | Base mobile styles |
| `sm` | 576px | Large phones, small tablets |
| `md` | 768px | Tablets |
| `lg` | 992px | Small desktops |
| `xl` | 1200px | Large desktops |
| `xxl` | 1400px | Extra large screens |

### 7.2 Mobile-First Media Query Pattern
Write base styles for mobile, then add breakpoints for larger screens:

```javascript
// ✅ CORRECT - Mobile-first (min-width)
const Component = styled.div`
  // Mobile styles (default)
  padding: ${({ theme }) => theme.spacing[3]};
  flex-direction: column;
  
  // Tablet and up
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[4]};
    flex-direction: row;
  }
  
  // Desktop and up
  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    padding: ${({ theme }) => theme.spacing[6]};
  }
`;
```

### 7.3 Common Mobile Patterns

**Stack to Row:**
```javascript
const ActionButtons = styled.div`
  display: flex;
  flex-direction: column;  // Stack on mobile
  gap: ${({ theme }) => theme.spacing[3]};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: row;   // Row on tablet+
  }
`;
```

**Full Width to Auto:**
```javascript
const StyledButton = styled(Button)`
  width: 100%;              // Full width on mobile
  justify-content: center;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: auto;            // Auto width on tablet+
    justify-content: flex-start;
  }
`;
```

**Reduced Spacing:**
```javascript
const Card = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};      // 12px on mobile
  gap: ${({ theme }) => theme.spacing[3]};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[4]};    // 16px on tablet+
    gap: ${({ theme }) => theme.spacing[4]};
  }
`;
```

**Smaller Text:**
```javascript
const Title = styled.h2`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};   // 18px mobile
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.xl}; // 20px tablet+
  }
`;
```

**Grid Column Changes:**
```javascript
const Grid = styled.div`
  display: grid;
  grid-template-columns: 1fr;                    // 1 column mobile
  gap: ${({ theme }) => theme.spacing[3]};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    grid-template-columns: repeat(2, 1fr);       // 2 columns tablet
  }
  
  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    grid-template-columns: repeat(4, 1fr);       // 4 columns desktop
  }
`;
```

### 7.4 Using Grid Component
The common `Grid` component handles responsiveness automatically:

```jsx
<Grid $minWidth="250px">
  {items.map(item => <Card key={item.id} />)}
</Grid>
```

### 7.5 Responsive Table to Mobile Cards Pattern

For data tables that are difficult to read on mobile, use a pattern where the table is hidden on mobile and replaced with card-based layouts:

```javascript
// Desktop table - hidden on mobile
const TableContainer = styled.div`
  width: 100%;
  overflow-x: auto;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  
  display: none;  // Hidden on mobile
  
  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    display: block;  // Visible on tablet+
  }
`;

// Mobile cards - hidden on desktop
const MobileCardsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    display: none;  // Hidden on tablet+
  }
`;

// Individual mobile card
const ItemCard = styled.div`
  background: ${({ theme }) => theme.colors.neutral.white};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  padding: ${({ theme }) => theme.spacing[3]};
`;
```

**Usage:**
```jsx
{/* Mobile view */}
<MobileCardsList>
  {items.map(item => (
    <ItemCard key={item._id}>
      {/* Card content with stacked details */}
    </ItemCard>
  ))}
</MobileCardsList>

{/* Desktop view */}
<TableContainer>
  <Table>
    {/* Standard table markup */}
  </Table>
</TableContainer>
```

---

## 8. Theme Usage

### 8.1 Color Reference

The app has a light and a dark theme (`styles/app/theme/theme.js` and `darkTheme.js`). A component never knows which one it is in: it asks the theme for a colour **by what the colour is for**, and the theme answers for light or dark. The values are in those two files; `theme.test.js` keeps them in step and checks they can be read.

```javascript
// SURFACES: what things sit on
theme.colors.neutral.background.main     // the page
theme.colors.neutral.background.light    // a card, input, panel, menu, window
theme.colors.neutral.background.dark     // hover, a raised or pressed area
theme.colors.neutral.border.light|main|dark
theme.colors.overlay                     // the veil behind a window

// TEXT on a surface
theme.colors.neutral.text.primary        // normal text
theme.colors.neutral.text.secondary      // labels, captions
theme.colors.neutral.text.hint|disabled
theme.colors.primary.text                // the brand colour as text or an icon (headings, links)
theme.colors.primary.textSoft|textStrong // its hover and active shades

// FILLS that hold text
theme.colors.primary.main|light|dark     // brand buttons, active tabs, bars
theme.colors.primary.contrast            // text on a brand fill
theme.colors.secondary.main|light|dark   // the orange call to action
theme.colors.status.success|warning|error|info
theme.colors.status.onWarning            // text on the amber fill (dark in both themes)
theme.colors.neutral.fill.main|soft|disabled  // grey fills: a resolved card, a switch that is off
theme.colors.neutral.white|black         // white and black, in both themes: text or a mark on a fill

// PALE BOXES
theme.colors.tint.blue|amber|green|red|violet   // behind a selected choice or a small badge
theme.colors.tintText.amber|green|red           // the text on one
```

The rules that keep the dark theme working:

| Don't | Do |
|---|---|
| `background: white`, `#fff` or `neutral.white` for a card, input or panel | `neutral.background.light`. `neutral.white` is only for text or a mark on a coloured fill. |
| `color: primary.main` for a heading, link or icon | `primary.text`. `primary.main` is a fill; in the dark theme it is too dim to read as text. |
| A text grey (`neutral.text.*`) as a background | `neutral.fill.*` for a solid grey fill, `neutral.background.*` for a surface. |
| `neutral.text.primary` for text on amber | `status.onWarning`. |
| A literal grey, white or black (`#6b7280`, `#e5e7eb`, `rgba(0,0,0,.5)` as a veil) | The token for its job. Accent colours of a chart or a category may stay literal: mid-tones read on both. |
| `import { theme }` and reading colours from it in a component | The `theme` prop of a styled component, or `useTheme()`. A static import never switches. |
| A pale box made from a literal (`#fef3c7`) | `theme.colors.tint.*`, or the colour with an alpha suffix (`status.warning + '20'`), which works on any surface. |

Charts (Recharts) are coloured for the dark theme in one place, `styles/app/global/globalStyles.css`. The public pages (landing, install) stay light: `PublicOnly` wraps them in `LightOnly`. The person's choice (same as the device, light, dark) is kept per browser by `utils/colorMode.js` and offered in the user menu. To check a change in dark, pick Dark in that menu.

### 8.2 Spacing Reference

```javascript
theme.spacing[0]   // 0
theme.spacing[1]   // 0.25rem (4px)
theme.spacing[2]   // 0.5rem  (8px)
theme.spacing[3]   // 0.75rem (12px)
theme.spacing[4]   // 1rem    (16px)
theme.spacing[5]   // 1.5rem  (24px)
theme.spacing[6]   // 2rem    (32px)
theme.spacing[8]   // 3rem    (48px)
theme.spacing[10]  // 4rem    (64px)
theme.spacing[12]  // 6rem    (96px)
```

### 8.3 Typography Reference

```javascript
// Font sizes
theme.typography.fontSizes.xs    // 0.75rem  (12px)
theme.typography.fontSizes.sm    // 0.875rem (14px)
theme.typography.fontSizes.base  // 1rem     (16px)
theme.typography.fontSizes.lg    // 1.125rem (18px)
theme.typography.fontSizes.xl    // 1.25rem  (20px)
theme.typography.fontSizes['2xl'] // 1.5rem  (24px)
theme.typography.fontSizes['3xl'] // 1.875rem (30px)
theme.typography.fontSizes['4xl'] // 2.25rem (36px)

// Font weights
theme.typography.fontWeights.light     // 300
theme.typography.fontWeights.regular   // 400
theme.typography.fontWeights.medium    // 500
theme.typography.fontWeights.semibold  // 600
theme.typography.fontWeights.bold      // 700
```

### 8.4 Other Theme Values

```javascript
// Border radius
theme.borderRadius.none  // 0
theme.borderRadius.sm    // 2px
theme.borderRadius.base  // 4px
theme.borderRadius.md    // 6px
theme.borderRadius.lg    // 8px
theme.borderRadius.xl    // 12px
theme.borderRadius.full  // 9999px (pill)

// Shadows
theme.shadows.none
theme.shadows.sm    // Subtle shadow
theme.shadows.base  // Default shadow
theme.shadows.md    // Medium shadow
theme.shadows.lg    // Large shadow
theme.shadows.xl    // Extra large shadow

// Transitions
theme.transitions.fast  // 0.1s
theme.transitions.base  // 0.2s
theme.transitions.slow  // 0.3s

// Z-index
theme.zIndex.dropdown      // 1000
theme.zIndex.sticky        // 1020
theme.zIndex.fixed         // 1030
theme.zIndex.modalBackdrop // 1040
theme.zIndex.modal         // 1050
theme.zIndex.popover       // 1060
theme.zIndex.tooltip       // 1070
```

---

## 9. PropTypes

### 9.1 Always Define PropTypes
Every component MUST have PropTypes defined:

```javascript
ComponentName.propTypes = {
  // Required props
  user: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    permissions: PropTypes.array
  }).isRequired,
  
  // Optional props with defaults
  loading: PropTypes.bool,
  displayMode: PropTypes.oneOf(['normal', 'wall']),
  
  // Arrays
  items: PropTypes.arrayOf(PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired
  })),
  
  // Functions
  onClick: PropTypes.func,
  onSubmit: PropTypes.func.isRequired,
  
  // Union types
  value: PropTypes.oneOfType([
    PropTypes.string,
    PropTypes.number
  ])
};
```

### 9.2 Default Props via Destructuring
Use parameter defaults instead of defaultProps:

```javascript
// ✅ CORRECT - Default via destructuring
function Component({ 
  user = null, 
  loading = false,
  displayMode = 'normal',
  items = []
}) {
  // ...
}

// ❌ WRONG - Separate defaultProps (deprecated pattern)
Component.defaultProps = {
  user: null,
  loading: false
};
```

---

## 10. Component Composition

### 10.1 Extract Sub-Components
Break large components into smaller, focused sub-components:

```
ParentComponent/
├── index.js              # Main component
├── components/
│   ├── ItemCard.js       # Individual item display
│   ├── ItemFilters.js    # Filter controls
│   └── ItemList.js       # List wrapper
```

**When a page or window grows past about 600 lines, make it a folder** with the same name
(`Thing.js` becomes `Thing/index.js`, so nothing that imports it changes). The pattern, as
in `LineDetailsModal/`, `ResolutionManagement/` and `ComplianceReporting/`:

- `index.js` keeps only what ties the page together: its tabs, its messages, which hook
  feeds which screen.
- `hooks/` holds the state and actions of each part (`useReportForm`, `useOptionList`).
  The page calls them, so what a person typed on one tab is still there after a look at
  another.
- `components/` holds the screens, which draw what a hook returns and keep no data of
  their own.
- Parts that work the same way are one hook and one component with a small config
  file for what differs (`ResolutionManagement/config/optionLists.js`), not copies.

Check a split in the browser by doing the same things before and after and comparing
what the screen says; moving code must not change what a person sees.

### 10.2 Sub-Component Pattern

```javascript
// components/ItemCard.js
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { Card, CardContent, Badge } from '../../common';

const StyledCard = styled(Card)`
  cursor: pointer;
  // ... minimal custom styles
`;

export function ItemCard({ item, onClick }) {
  return (
    <StyledCard onClick={() => onClick(item)}>
      <CardContent>
        {/* ... */}
      </CardContent>
    </StyledCard>
  );
}

ItemCard.propTypes = {
  item: PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired
  }).isRequired,
  onClick: PropTypes.func.isRequired
};
```

### 10.3 Config-Driven Tabs Pattern
For tabbed interfaces, use configuration objects:

```javascript
const TAB_CONFIG = [
  { 
    id: 'tab1', 
    label: 'Tab One', 
    icon: Icon1, 
    path: '/module/tab1',
    permissions: ['VIEW_TAB1']
  },
  { 
    id: 'tab2', 
    label: 'Tab Two', 
    icon: Icon2, 
    path: '/module/tab2',
    permissions: ['VIEW_TAB2']
  }
];

// In component
const availableTabs = useMemo(() => {
  return TAB_CONFIG.filter(tab => 
    tab.permissions.some(perm => hasPermission(user, perm))
  );
}, [user]);
```

---

## 11. Common UI Patterns

### 11.1 Inline Filter Layout Pattern

For compact filter rows with inline labels (as opposed to stacked FilterGroup/FilterLabel), use this pattern:

```javascript
// Extend FilterBar with custom margin
const FiltersRow = styled(FilterBar)`
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

// Individual filter item with inline label
const FilterItem = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
    flex-direction: column;
    align-items: stretch;
    gap: ${({ theme }) => theme.spacing[1]};
  }
`;

// Inline label for filters
const FilterLabel = styled.label`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  white-space: nowrap;
`;

// Styled select (no fixed height to prevent text clipping)
const FilterSelect = styled.select`
  min-width: 130px;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  line-height: 1.5;
  background-color: ${({ theme }) => theme.colors.neutral.white};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  cursor: pointer;
  transition: border-color ${({ theme }) => theme.transitions.base};

  /* Never just remove the outline: keyboard users must see where they are.
     Fields use mixins.fieldFocusRing, buttons mixins.focusRing on :focus-visible. */
  &:focus {
    ${mixins.fieldFocusRing}
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
  }
`;
```

**Usage:**
```jsx
<FiltersRow>
  <FilterItem>
    <FilterLabel>Machine</FilterLabel>
    <FilterSelect value={filter} onChange={handleChange}>
      <option value="all">All Machines</option>
      {/* ... options */}
    </FilterSelect>
  </FilterItem>
  
  <FilterItem>
    <FilterLabel>Date</FilterLabel>
    <DateInput type="date" value={date} onChange={handleDateChange} />
  </FilterItem>
</FiltersRow>
```

**Desktop Layout:** `Label | Input   Label | Input   Label | Input` (inline, wrapping)
**Mobile Layout:** Each FilterItem stacks vertically (label above input)

### 11.2 Status Border Indicator Pattern

For cards or table rows that need visual status indicators, use a colored left border:

```javascript
const StatusCard = styled.div`
  background: ${({ theme }) => theme.colors.neutral.white};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-left: 4px solid ${({ $status, theme }) => 
    $status === 'RESOLVED' 
      ? theme.colors.status.success 
      : $status === 'IN_PROGRESS' 
        ? theme.colors.status.warning
        : theme.colors.status.error
  };
`;

// For table rows, use a separate cell
const StatusIndicatorCell = styled.td`
  width: 4px;
  padding: 0 !important;
  background-color: ${({ $status, theme }) => 
    $status === 'RESOLVED' 
      ? theme.colors.status.success 
      : $status === 'IN_PROGRESS' 
        ? theme.colors.status.warning
        : theme.colors.status.error
  };
`;
```

### 11.3 Chart Colors for Recharts

Recharts requires direct hex values (not theme functions). Document colors with their theme equivalents:

```javascript
// Chart colors - using theme-aligned values
// Note: Recharts requires direct hex values, not theme functions
const CHART_COLORS = {
  // Status colors (aligned with theme.colors.status)
  RESOLVED: '#00d084',    // theme.colors.status.success
  IN_PROGRESS: '#ffb100', // theme.colors.status.warning
  OPEN: '#dc3545',        // theme.colors.status.error
  primary: '#03063d',     // theme.colors.primary.main
  
  // Category colors
  category1: '#8b5cf6',
  category2: '#ec4899',
  category3: '#14b8a6',
  // ... etc
};
```

### 11.4 Extending Table Components

When you need custom table cells (bold, centered, etc.), extend the common `Td` or `Th`:

```javascript
// Bold machine name cell
const LineTd = styled(Td)`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
`;

// Empty state cell
const EmptyTableCell = styled(Td)`
  text-align: center;
  padding: ${({ theme }) => theme.spacing[6]};
  font-style: italic;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

// Status header with no padding
const StatusTh = styled(Th)`
  width: 4px;
  padding: 0;
`;
```

---

## 12. Code Examples

### 12.1 Complete Page Template

```javascript
// client/src/components/app/ModuleName/ModuleName.js
// Module description here

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { Plus, Filter } from 'lucide-react';
import { api, ApiError } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';
import { useModuleData } from '../../../hooks';
import {
  PageContainer,
  Content,
  PageTitle,
  DashboardLayout,
  MainContent,
  Button,
  ButtonGroup,
  Grid,
  ErrorMessage,
  LoadingSpinner,
  EmptyState
} from '../common';
import { mixins } from '../../../styles/app/theme';
import ItemCard from './components/ItemCard';
import ItemFilters from './components/ItemFilters';

// ==================== STYLED COMPONENTS ====================
// Only create what's truly unique to this page

const ActionButtons = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
  }
`;

const ResponsiveButton = styled(Button)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
    justify-content: center;
  }
`;

// ==================== COMPONENT ====================

function ModuleName({ user }) {
  // Use custom hook for data management
  const {
    items,
    loading,
    error,
    filters,
    updateFilter,
    clearFilters,
    hasActiveFilters,
    refresh
  } = useModuleData();

  // Local UI state only
  const [selectedItem, setSelectedItem] = useState(null);

  // Memoized permission checks
  const permissions = useMemo(() => ({
    canCreate: hasPermission(user, 'CREATE_ITEMS'),
    canEdit: hasPermission(user, 'EDIT_ITEMS')
  }), [user]);

  // Event handlers
  const handleItemClick = useCallback((item) => {
    setSelectedItem(item);
  }, []);

  const handleModalClose = useCallback(() => {
    setSelectedItem(null);
  }, []);

  // Loading state
  if (loading && items.length === 0) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>Module Name</PageTitle>
          <LoadingSpinner message="Loading items..." />
        </Content>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Content>
        <PageTitle>Module Name</PageTitle>
        
        <DashboardLayout>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          
          <MainContent>
            {/* Action Buttons */}
            <ActionButtons>
              {permissions.canCreate && (
                <ResponsiveButton $variant="primary">
                  <Plus size={16} />
                  Add New
                </ResponsiveButton>
              )}
            </ActionButtons>

            {/* Filters */}
            <ItemFilters
              filters={filters}
              onFilterChange={updateFilter}
              onClearFilters={clearFilters}
              hasActiveFilters={hasActiveFilters}
            />

            {/* Content */}
            {items.length > 0 ? (
              <Grid $minWidth="280px">
                {items.map((item) => (
                  <ItemCard
                    key={item._id}
                    item={item}
                    onClick={handleItemClick}
                  />
                ))}
              </Grid>
            ) : (
              <EmptyState
                icon={Filter}
                title="No items found"
                message={hasActiveFilters 
                  ? 'Try adjusting your filters.'
                  : 'No items have been created yet.'}
              />
            )}
          </MainContent>
        </DashboardLayout>
      </Content>
    </PageContainer>
  );
}

ModuleName.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    permissions: PropTypes.array
  }).isRequired
};

export default ModuleName;
```

### 12.2 Modal Component Template

```javascript
// client/src/components/app/ModuleName/ItemModal.js

import React, { useState, useCallback, useEffect } from 'react';
import PropTypes from 'prop-types';
import Modal from '../common/Modal/Modal';
import {
  Button,
  ErrorMessage,
  FormGroup,
  InputLabel,
  ModalSelect,
  TextArea,
  RequiredIndicator,
  HelperText,
  ModalLoadingContainer,
  ButtonGroup
} from '../common';
import { Loader, CheckCircle } from 'lucide-react';
import { api } from '../../../utils/apiClient';

function ItemModal({ isOpen, onClose, onSubmit, isSubmitting }) {
  const [formData, setFormData] = useState({
    field1: '',
    field2: ''
  });
  const [error, setError] = useState('');
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [options, setOptions] = useState([]);

  // Fetch options when modal opens
  useEffect(() => {
    if (!isOpen) return;
    
    const fetchOptions = async () => {
      setOptionsLoading(true);
      try {
        const response = await api.module.getOptions();
        setOptions(response.data || []);
      } catch (err) {
        setError('Failed to load options');
      } finally {
        setOptionsLoading(false);
      }
    };

    fetchOptions();
  }, [isOpen]);

  // Reset on close
  useEffect(() => {
    if (!isOpen) {
      setFormData({ field1: '', field2: '' });
      setError('');
    }
  }, [isOpen]);

  const handleSubmit = useCallback(() => {
    setError('');

    if (!formData.field1) {
      setError('Field 1 is required');
      return;
    }

    onSubmit(formData);
  }, [formData, onSubmit]);

  if (!isOpen) return null;

  return (
    <Modal.Background onClick={onClose}>
      <Modal.Content onClick={e => e.stopPropagation()}>
        <Modal.Header>
          <Modal.Title>Modal Title</Modal.Title>
          <Modal.CloseButton onClick={onClose} />
        </Modal.Header>

        {optionsLoading ? (
          <ModalLoadingContainer>
            <Loader size={24} className="animate-spin" />
            <span>Loading...</span>
          </ModalLoadingContainer>
        ) : (
          <>
            {error && <ErrorMessage>{error}</ErrorMessage>}

            <FormGroup>
              <InputLabel>
                Field 1 <RequiredIndicator>*</RequiredIndicator>
              </InputLabel>
              <ModalSelect
                value={formData.field1}
                onChange={(e) => setFormData(prev => ({ 
                  ...prev, 
                  field1: e.target.value 
                }))}
              >
                <option value="">Select...</option>
                {options.map(opt => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </ModalSelect>
              <HelperText>Select an option</HelperText>
            </FormGroup>

            <FormGroup>
              <InputLabel>Field 2</InputLabel>
              <TextArea
                value={formData.field2}
                onChange={(e) => setFormData(prev => ({ 
                  ...prev, 
                  field2: e.target.value 
                }))}
                placeholder="Enter details..."
                rows={4}
              />
            </FormGroup>

            <ButtonGroup>
              <Button $variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button 
                $variant="primary" 
                onClick={handleSubmit}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <Loader size={16} className="animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <CheckCircle size={16} />
                    Save
                  </>
                )}
              </Button>
            </ButtonGroup>
          </>
        )}
      </Modal.Content>
    </Modal.Background>
  );
}

ItemModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  isSubmitting: PropTypes.bool
};

export default ItemModal;
```

---

## 13. Anti-Patterns to Avoid

### 13.1 ❌ Creating Duplicate Components

```javascript
// ❌ WRONG - Don't recreate common components
const MyPageContainer = styled.div`
  min-height: 100vh;
  background: #f8f9fa;
`;

// ✅ CORRECT - Use common component
import { PageContainer } from '../common';
```

### 13.2 ❌ Hardcoding Values

```javascript
// ❌ WRONG
const Card = styled.div`
  padding: 16px;
  color: #212529;
  border-radius: 4px;
`;

// ✅ CORRECT
const Card = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  border-radius: ${({ theme }) => theme.borderRadius.base};
`;
```

### 13.2b ❌ Hardcoding Text

Text people see comes from the language files (section 15), never from the code.

```javascript
// ❌ WRONG
<Button onClick={save}>Save</Button>
<Input placeholder="Search lines..." />

// ✅ CORRECT
const { t } = useTranslation('issues');
<Button onClick={save}>{t('common:save')}</Button>
<Input placeholder={t('board.search', { machines: terms.lower.lines })} />
```

### 13.3 ❌ Business Logic in Components

```javascript
// ❌ WRONG - Too much logic in component
function Component() {
  const [data, setData] = useState([]);
  
  useEffect(() => {
    // 50 lines of data fetching logic
  }, []);
  
  // 30 lines of filtering logic
  // 20 lines of sorting logic
}

// ✅ CORRECT - Extract to custom hook
function Component() {
  const { data, loading, error } = useModuleData();
  // Component only handles rendering
}
```

### 13.4 ❌ Inline Styles

```javascript
// ❌ WRONG
<div style={{ padding: '16px', marginBottom: '8px' }}>

// ✅ CORRECT
const Wrapper = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

<Wrapper>
```

### 13.5 ❌ Multiple useState for Related Data

```javascript
// ❌ WRONG
const [name, setName] = useState('');
const [email, setEmail] = useState('');
const [phone, setPhone] = useState('');

// ✅ CORRECT
const [formData, setFormData] = useState({
  name: '',
  email: '',
  phone: ''
});
```

### 13.6 ❌ Desktop-First Media Queries

```javascript
// ❌ WRONG - Desktop-first (max-width)
const Component = styled.div`
  padding: 32px;
  
  @media (max-width: 768px) {
    padding: 16px;
  }
`;

// ✅ CORRECT - Mobile-first (min-width)
const Component = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};  // 16px mobile
  
  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    padding: ${({ theme }) => theme.spacing[6]};  // 32px tablet+
  }
`;
```

### 13.7 ❌ Using Other Icon Libraries

```javascript
// ❌ WRONG
import { FaPlus } from 'react-icons/fa';
import AddIcon from '@mui/icons-material/Add';

// ✅ CORRECT
import { Plus } from 'lucide-react';
```

---

### 13.7b ❌ A clickable div, row or card the keyboard can't reach

```javascript
// ❌ WRONG: a mouse opens it; Tab skips it and a screen reader doesn't call it a button
<NodeRow onClick={() => open(node)}>

// ✅ CORRECT: a <button> where it can be one; otherwise pressable (utils/pressable.js)
<NodeRow {...pressable(() => open(node))}>
```

### 13.8 ❌ Mistakes found by walking every module

Each of these was found more than once when every module was exercised end to end. The shared piece named with each exists so it isn't written again.

| Don't | Do |
|---|---|
| `new Date().toISOString().slice(0, 10)` for "today" (it is the UTC day: tomorrow, every evening in the Americas) | `plantToday()`, `plantDayOffset(-7)`, `plantClockTime()` from `i18n/format` |
| `new Date(value).toLocaleDateString()` for a date-only value such as a due date | `formatDay(value, 'longDate')`; for a moment, `formatDate(value, 'dateTime')` |
| `formatDay(record.doneAt)` for a moment (it reads the UTC day: an evening's record shows as tomorrow's) | `formatDate(value)` for anything with a time; `formatDay` only for a date-only value |
| A page's filters in `useState`, with its own "remember my filters" | Keep the filters in the page's address and use `useViews(page)` with `<ViewBar>`: the page opens as the person left it and holds their saved views |
| `<EmptyState title=... />` alone (it adds "No items found" under your words) | Give `message` its own words, or `message=""` |
| Reading a new field off `user` because the server sends it | Add it to `utils/userShape.js` (and its test) first: only what is named there reaches the app. In a test, build the person in that shape |
| `window.location.href = '/somewhere'` to change page (reloads the whole app) | `const navigate = useNavigate(); navigate('/somewhere')` |
| `<Button variant="danger" size="small">` (ignored: the props are transient) | `<Button $variant="danger" $size="sm">` |
| A `<label>` beside a field, not linked to it | Put both in `FormGroup` or `FilterGroup` (built on `LabelledGroup`, which links them), or give the field an `aria-label` |
| An icon-only button with no name | `aria-label` (and `title`), with `aria-hidden="true"` on the icon |
| A local on/off toggle button | `Switch` from common (`checked`, `onChange`, `label`) |
| A card that walks a person through pages, with its own ring, placement and session state | `TourCard` with `TourTitle`, `TourText` and `useTourTarget` from common, and `createTourState` (`utils/tourState.js`): the demo's tour and the first-use tour share them. Mark what a stop rings with `data-tour="name"`; keep the mark small (a button, a chart, a row), never a whole page |
| A token, id or address in a box with its own copy button and `navigator.clipboard` call | `CopyField` from common (`label`, `value`, `copyLabel`): a browser only copies on https, so on a plant's plain http address it selects the value instead |
| `${mixins.focusRing}` at the top level of a styled component (the ring is then drawn all the time) | Inside `&:focus-visible { ${mixins.focusRing} }` |
| Row actions that appear only on `:hover` | `${mixins.revealOnHover}` on the actions box: it also shows on touch screens and on keyboard focus |
| `useState(true)` for a loading flag that only a click later clears | Start `false`; set it around the request |
| A "mounted" ref that the effect only ever sets to `false` | Set it `true` at the start of the same effect (React's strict mode mounts twice in development) |
| A page that asks for a list its reader may not be allowed to read, inside one `Promise.all` | Ask for optional lists only when `hasPermission(user, ...)`, and don't let them fail the page |
| A menu link or page offered to someone the server will refuse | Declare the page in its module's file (`server/modules/<key>.js`): its path, `any` (the permissions of which one opens it) and its menu entry. The route table and the menus are made from that; neither is written by hand |
| A window whose content lets clicks through to `ModalBackground` (every button inside then closes it) | `<ModalContent onClick={event => event.stopPropagation()}>`, and in its test let the page close the window when it asks (`ImportFromFile.test.js`) |
| Offering a quality report every product of the line | `offeredProducts` and `lineProducts` from `useQualityToolings`: the released ones and what the open run is making; `runProducts` is every product, for the run's own form |
| A form's own ticks for a run's products, its number and its trial box | `RunFields` (`components/app/Runs/RunFields.js`), with `trialOf()` for whether it has to be a trial run: the window that starts a run and the changeover form share it |
| A changeover's toolings, kind or next run written out by hand | `getToolingsArray`, `kindSays`, `nextSays` and `namesToolings` in `SMED/utils/changeoverUtils.js` |
| A form's own picker for what a problem belongs to | `BelongsToField` (`components/app/BelongsToField.js`) with `belongsToOf`, `belongsToChanged` and `belongsToFields`: the resolve form, "Correct the fix" and the deferral form share it, and it asks nothing where the line has nothing set up |
| A button on an issue shown to everyone, or a screen's own check of who may press it | `mayWith(issue, user)` from `utils/issuePermissions.js` (take, resolve, defer, reopen, edit, correct, makePermanent): a person sees the buttons their role lets them use, and the server asks the same |
| Something to show once a file is in (a first PIN, what was made) in a window of its own | `ImportFromFile`'s `afterDone(result)`: shown in the same window under the count, as `People/PeopleFromFile.js` does |
| A person's trades, areas, lines, "reports to" or stand-in asked for in a form of its own | `PersonFields` with `personFieldsOf(person)` and `usePersonChoices()` (`components/app/People`): the form that adds a person and the form that changes one show the same fields |
| A select of shifts for a person, or a crew's pattern worked out or put into words again | `CrewOrShiftSelect` (`components/app/Crews`) with `useCrews()`: one field, a crew or a shift. `crewWorksOn(crew, day)` and `crewSays(crew, t)` from `utils/crews.js`; `useCrewsOn(date, shift)` for the crews on a shift |
| Two charts of median times drawn twice (by shift, by crew) | `MedianTimesChart` (`IssueAnalytics/components`) |
| A week that starts on Monday (`startOf('isoWeek')`), or a weekday's name written out | `startOfPlantWeek(moment)` from `constants/facility.js` (the plant says which day its week starts on) and `weekdayName(day)` from `i18n/format.js` |
| A shift read by its place in the list, or its name or hours written out again | `SHIFTS[key]`, `SHIFT_KEYS` (the plant's order) and `shiftLabel(key)` from `constants/facility.js`: a shift is known by its key, which never changes. A record of the past shows the name it kept (`shiftName`) when the plant no longer has that shift |
| Writing out a run's products and number again (a card, a strip, an issue) | `runSays(run, localName)` from `utils/runs.js`: its products in the person's language, then its number |
| A component's own check of which type may sit under which in the tree | `typeGoesUnder(parentKey, childKey, assetTypes)` and `isRetired(node)` from `AssetTree/shared/assetTreeUtils.js`: the server's rule, once |
| `useApiCall('/products/families')` or any address it does not know (it reads the first word and calls that list: this one answered the products) | `useApiCall` only for the lists it names (`utils/apiUtils.js`); for anything else call `api.…` in an effect, as `ProductsTab.js` does for families |
| One translation key for two different lines | One key per line; a string still showing `{{name}}` on screen means a value wasn't passed |

## 14. Checklist for New Pages

Use this checklist when creating any new page:

### Pre-Development
- [ ] Identify which common components will be needed
- [ ] Check if a similar page exists to use as reference
- [ ] Plan the custom hook if data fetching is complex
- [ ] Review theme values needed (colors, spacing, etc.)

### File Structure
- [ ] The page is declared in its module's file on the server (`server/modules/<key>.js`: path, who may open it, where the menus list it) and its screen is named in `client/src/pages.js`. No route or menu entry is written by hand in `App.js` or `Navbar.js`
- [ ] File header comment with path and description
- [ ] Imports in correct order (see section 1.2)
- [ ] Module directory structure follows convention

### Common Components
- [ ] PageContainer + Content used for page wrapper
- [ ] PageTitle for main heading
- [ ] DashboardLayout or DashboardContainer for layout
- [ ] LoadingSpinner for loading states
- [ ] EmptyState for no-data states
- [ ] ErrorMessage for error display
- [ ] Button variants from common (not custom)

### Styled Components
- [ ] Only truly unique styles created as custom components
- [ ] All theme values accessed via `({ theme }) =>` pattern
- [ ] Transient props use `$` prefix
- [ ] Mobile breakpoints use theme breakpoints
- [ ] Extended common components where needed

### State Management
- [ ] Related state consolidated into objects
- [ ] Event handlers wrapped in useCallback
- [ ] Expensive computations wrapped in useMemo
- [ ] Custom hook for complex data logic

### Mobile Design
- [ ] Base styles are mobile-first
- [ ] Breakpoints use min-width (mobile-first)
- [ ] Touch targets are at least 44px
- [ ] Content stacks vertically on mobile
- [ ] Spacing reduces appropriately on mobile
- [ ] Charts wrapped with `ExpandableChart` for mobile fullscreen viewing

### Code Quality
- [ ] PropTypes defined for all props
- [ ] Default values via destructuring
- [ ] No hardcoded text: every word people see comes from `src/locales` (section 15)
- [ ] No hardcoded colors/spacing/sizes
- [ ] No inline styles
- [ ] Only lucide-react for icons

### Performance
- [ ] Lists use proper keys
- [ ] Large lists are virtualized if needed
- [ ] Images are optimized
- [ ] No unnecessary re-renders

---

## 15. Text and Languages

StaySolved speaks the language of each person using it. Every word
people see, including labels, buttons, placeholders, `aria-label`s, empty states and
error messages, lives in the language files, never in the code. **New
or changed client code has no hard-coded text.**

### 15.1 Where text lives

```
src/locales/
  en/                 English: the source, written by developers
    meta.json         { "name": "English", "beta": false }
    common.json       shared words: buttons, statuses, errors, the language picker
    issues.json       one file per area (issues, nav, pm, quality, ...)
  es/                 another language: the same files, translated
    meta.json         { "name": "Español", "beta": true }
```

- Add new text to the `en` file of its area only. Other languages show English for a
  line they don't have yet, and translators add it later.
- A new area is a new file, e.g. `en/pm.json`. A new language is a new folder: copy
  `en`, translate, set `meta.json`. No code change; `src/i18n/index.js` finds both.
- Keys name the place and the meaning, not the words: `report.title`, not
  `reportAProblem`. Group by screen: `{ "report": { "title": "Report a problem" } }`.

### 15.2 Using it

```javascript
// 3. Third-party libraries
import { useTranslation } from 'react-i18next';

function ReportButton({ onClick }) {
  const { t } = useTranslation('issues');   // the area's file; 'common' is the default
  const terms = usePlantTerms();
  return (
    <Button onClick={onClick} aria-label={t('report.label', { machine: terms.lower.line })}>
      {t('report.title')}
    </Button>
  );
}
```

```json
{ "report": { "title": "Report a problem", "label": "Report a problem on this {{line}}" } }
```

- **Whole sentences, with placeholders.** Never join translated pieces
  (`t('a') + name + t('b')`): word order changes between languages. Pass values in:
  `t('seen.times', { count: 22, machine: 'Line 1' })`.
- **Counts:** use `count` and the `_one` / `_other` keys
  (`"times_one": "Seen once"`, `"times_other": "Seen {{count}} times"`).
- **The plant's words** go in as placeholders: `{{Line}}`, `{{lines}}`, `{{Station}}`, `{{stations}}` and the rest are filled in for every `t()` (capital first as a label shows it, lower case inside a sentence); `usePlantTerms()` is for code that needs the word itself. Write sentences so a
  plant word never needs an article right before it ("Problems on this {{line}}" is
  fine; Spanish gives each word its own gender).
- **The AI assistant's name is the plant's too, and so are "6S" and "Kaizen"** (`{{sixs}}`, `{{kaizen}}`). Never write "Merlin" in a sentence: write `{{ai}}`, which every `t()` fills in with what the plant calls it (`setAiName` in `i18n/index.js`; `usePlantSettings().aiName` where code needs the name itself). `i18n/aiName.test.js` fails when a sentence spells the name out.
- **The app's own name is passed in as well:** write `{{aPP_NAME}}` in the sentence and pass `APP_NAME` from `constants/app.js` (`t('installPage.runOnYourOwnServer', { aPP_NAME: APP_NAME })`), so an install that sets its own name (`REACT_APP_NAME`) shows it everywhere. The public pages' words (`site.json` through `localized()`) get `{{aPP_NAME}}` and `{{email}}` without asking. The demo plants' names are the plants' own and stay written out.
- **Names people typed** (lines, problems, root causes, notes) are data, not text to
  translate: show them as they are. The plant's own lists can hold a name per language, which the plant types where each item is edited.
- **Analytics group by the item** (its id or key), never by a translated name.
- **Server errors:** show the translated message for the error's `code`, else the
  server's text.
- Layouts must work with text about 30% longer than English.

### 15.3 Which language

`context/LanguageContext.js` decides: the person's own language (`User.language`), else
the plant's default (Plant Settings), and the browser's language before sign-in. On the
demo the choice stays in the browser. Read it with `useLanguage()`; pick with
`chooseLanguage(code)`. Pickers use the common `LanguageOptions`, and show only when
`canChoose` (more than one language).

### 15.4 The lint guard

`i18next/no-literal-string` fails the build on hard-coded text in every source file
(`client/.eslintrc.cjs`; tests are left out). A lowercase key or identifier and a colour code
are let through; anything a person reads comes from `src/locales`.

---

## Quick Reference Card

```
┌─────────────────────────────────────────────────────────────────┐
│                    GOLDEN RULES QUICK REFERENCE                  │
├─────────────────────────────────────────────────────────────────┤
│ ALWAYS USE FROM COMMON:                                          │
│   PageContainer, Content, PageTitle, Button, ErrorMessage,       │
│   LoadingSpinner, EmptyState, Grid, DashboardLayout              │
├─────────────────────────────────────────────────────────────────┤
│ THEME ACCESS:                                                    │
│   ${({ theme }) => theme.spacing[4]}                             │
│   ${({ theme }) => theme.colors.primary.main}                    │
│   ${({ theme }) => theme.typography.fontSizes.base}              │
├─────────────────────────────────────────────────────────────────┤
│ BREAKPOINTS (mobile-first):                                      │
│   sm: 576px  │  md: 768px  │  lg: 992px  │  xl: 1200px          │
│   @media (min-width: ${({ theme }) => theme.breakpoints.sm})     │
├─────────────────────────────────────────────────────────────────┤
│ SPACING:                                                         │
│   1: 4px  │  2: 8px  │  3: 12px  │  4: 16px  │  5: 24px         │
├─────────────────────────────────────────────────────────────────┤
│ ICONS: Only lucide-react                                         │
│ STYLING: Only styled-components                                  │
│ PROPS: Use $prefix for transient props                           │
└─────────────────────────────────────────────────────────────────┘
```

---

---

## Compliance & Regulatory Standards (Client-Side)

The app has security and record-keeping features that a plant working under a quality or security standard is often asked for. The following rules ensure the frontend supports them correctly. The app is tied to no industry and no standard, and using it does not by itself make a plant compliant with one.

### 1. Idle Session Timeout
- **An idle timeout** auto-logs out inactive users: the plant's rule `idleMinutes` (Plant Settings > Rules; 15 minutes by default)
- Tracked in `ActivityTrackingContext` via user interaction events (`mousedown`, `keydown`, `scroll`, `touchstart`)
- Warning modal appears at 80% of the timeout (12 minutes of the default 15)
- **Display/kiosk accounts** (`isDisplayAccount: true`) are exempt — pass the flag through to the provider:
```javascript
<ActivityTrackingProvider isAuthenticated={!!user} isDisplayAccount={!!user?.isDisplayAccount}>
```

### 2. Electronic Signature Modal
Critical operations (user termination, admin password reset, permission changes) require re-authentication before the API call.
- Use `ElectronicSignatureModal` from `components/app/common/Modal/ElectronicSignatureModal.js`
- Collects `signature_password` + optional `signature_totp` (if 2FA enabled)
- Inject signature fields into the API request body

### 3. Password Expiry Handling
- Login response may include `passwordExpired: true` — show forced password change UI
- Profile security section shows days until password expiry
- Password change form must reject reuse of last 5 passwords (server enforces, client should show the error)

### 4. 2FA Enforcement
- Login response may include `twoFactorSetupRequired: true` — redirect to profile 2FA setup
- Roles with `requiresTwoFactor: true` enforce this at login time

### 5. Display / Kiosk Account UI
- `UserManagement.js` edit modal includes "Display / Kiosk Account" checkbox
- Display accounts skip idle timeout tracking on both server and client
- When `isDisplayAccount` is set, the idle timeout `useEffect` in `ActivityTrackingContext` exits early

### 6. Compliance Reporting Page
- `ComplianceReporting/`: one tab each for user access, password status, login history, retention, security events, classification and access reviews (a hook and a screen per tab). The audit log is not one of them: it is a page of the core, `AuditLog/`, behind `VIEW_AUDIT_LOG`
- Protected by `VIEW_COMPLIANCE_REPORTS` permission
- Export functionality requires `EXPORT_COMPLIANCE_DATA` permission
- Uses standard patterns: `useNotifications`, `apiClient`, `ElectronicSignatureModal`

### 7. Audit-Aware UI Patterns
- **Never use `window.confirm()`** — always use `ConfirmationModal` for actions that will generate audit entries
- Destructive actions (soft delete, terminate) should collect a `reason` field and pass it to the API
- Show audit metadata (who changed, when) on records where available

### Key Compliance Files (Client)

| File | Purpose |
|------|---------|
| `context/ActivityTrackingContext.js` | Heartbeat + idle timeout (display account bypass) |
| `common/Modal/ElectronicSignatureModal.js` | Re-auth modal for critical ops |
| `common/IdleTimeoutWarning.js` | Idle session warning |
| `ComplianceReporting/` | Compliance dashboard (7 tabs) |
| `AuditLog/` | The audit log's reader (core) |

---

## 16. Testing a Screen

`npm test` in `client/` runs the client's tests (Vitest). A test sits beside what it tests: `LineCard.test.js` next to `LineCard.js`.

- **Show the screen with `createScreen()`** (`src/testUtils/screen.js`). It stands the screen in what every screen of the app has around it (the theme, a router, the notices, the confirm window, English) and gives `button(name)`, `field(label)`, `byText(words)`, `click()`, `type()`, `settle()` and `location()`.
- **Stand in for the server with `fakeServer(routes)`; don't mock a hook or `api`.** The screen's own hooks and the API client then run as they do in the app, and the test reads what was sent: `server.sent('POST', '/lines/m1/issues')[0].body`. Answer with what the real route sends (an issue route answers with the issue itself), and with `refuse(status, code, details, message)` for a refusal. A request with no route gets an empty answer.
- **Each test starts with nothing in memory.** `createScreen()` empties the lists the app keeps between screens (the problem names, `useApiCall`'s lists), so a test reads what its own `fakeServer` answers. Two tests once passed only because an earlier test's list was still there.
- **Let the page close a window when the window asks.** Hold a window in a small page with `useState` for `isOpen`, as a real page does; a test that keeps a window open whatever it asks cannot see it close by mistake (`ImportFromFile.test.js`).
- **Test what a person sees and does.** Find things by their words and labels, not by a class or a test id. Check the words on screen and the request that went out.
- **A screen that reads the list again after a save** needs a route that answers differently the second time (see `afterwards()` in `LineWindow.test.js`).

Examples: `LineDashboard/components/LineCard.test.js` (a part of a screen, no server), `LineDetailsModal/LineWindow.test.js` (report, start, wait for parts, resolve, a refusal, correct a fix) and `AIChat/ProposalCard.test.js` (where a button leads).
