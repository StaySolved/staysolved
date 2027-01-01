// client/src/utils/assetConstants.js
// Shared constants and utilities for the Asset Tree module

// Explicit icon registry — prevents webpack tree-shaking.
// `import * as LucideIcons` gets tree-shaken by webpack in production builds
// because the dynamic lookup `LucideIcons[name]` can't be statically analyzed.
// Instead, we import each icon explicitly and map kebab-case names to components.
import {
  // Infrastructure / Organizational
  Building,
  Building2,
  MapPin,
  LayoutGrid,
  Warehouse,
  Factory,
  // Production
  Server,
  Cog,
  Wrench,
  Zap,
  // Production — utility equipment
  ThermometerSnowflake,
  Wind,
  Droplets,
  AirVent,
  ArrowRightLeft,
  Scissors,
  // Control
  Cpu,
  Monitor,
  Bot,
  Camera,
  ScanLine,
  Gauge,
  // Field devices
  GitBranch,
  Activity,
  Thermometer,
  Signal,
  Waves,
  // Network
  Network,
  Shield,
  Wifi,
  Globe,
  Router,
  // Tooling
  Box,
  Package,
  Layers,
  Hexagon,
  // General
  Settings,
  Database,
  HardDrive,
  Truck,
  CircuitBoard,
  Radio,
  Power,
  Cable,
  Plug,
  Lightbulb,
  Fan,
  Eye,
  Bluetooth,
  Usb,
  Printer
} from 'lucide-react';
import i18n from '../i18n';

/**
 * Registry of supported Lucide icon names (kebab-case) to their components.
 * Add entries here when new icon names are used in asset type definitions.
 */
const ICON_REGISTRY = {
  // Infrastructure / Organizational
  building: Building,
  'building-2': Building2,
  'map-pin': MapPin,
  'layout-grid': LayoutGrid,
  warehouse: Warehouse,
  factory: Factory,
  // Production
  server: Server,
  cog: Cog,
  wrench: Wrench,
  zap: Zap,
  // Production — utility & line equipment
  'thermometer-snowflake': ThermometerSnowflake,
  wind: Wind,
  droplets: Droplets,
  'air-vent': AirVent,
  'arrow-right-left': ArrowRightLeft,
  scissors: Scissors,
  // Control
  cpu: Cpu,
  monitor: Monitor,
  bot: Bot,
  camera: Camera,
  'scan-line': ScanLine,
  gauge: Gauge,
  // Field devices
  'git-branch': GitBranch,
  activity: Activity,
  thermometer: Thermometer,
  signal: Signal,
  waves: Waves,
  // Network
  network: Network,
  shield: Shield,
  wifi: Wifi,
  globe: Globe,
  router: Router,
  // Tooling
  box: Box,
  package: Package,
  layers: Layers,
  hexagon: Hexagon,
  // General
  settings: Settings,
  database: Database,
  'hard-drive': HardDrive,
  truck: Truck,
  'circuit-board': CircuitBoard,
  radio: Radio,
  power: Power,
  cable: Cable,
  plug: Plug,
  lightbulb: Lightbulb,
  fan: Fan,
  eye: Eye,
  bluetooth: Bluetooth,
  usb: Usb,
  printer: Printer
};

/**
 * Convert a kebab-case Lucide icon name to its component.
 * Falls back to Box if the icon is not found in the registry.
 *
 * @param {string} iconName - kebab-case icon name (e.g. 'cpu', 'git-branch')
 * @returns {React.ComponentType} The Lucide icon component
 */
export function getIconComponent(iconName) {
  if (!iconName) return Box;
  return ICON_REGISTRY[iconName] || Box;
}

/**
 * List of available icon options for dropdowns/pickers.
 */
export const AVAILABLE_ICONS = Object.keys(ICON_REGISTRY).sort();

/**
 * Purdue Model level options for select dropdowns.
 */
export const PURDUE_LEVEL_OPTIONS = [
  { value: '0', get label() { return i18n.t('assets:constants.level0Process'); } },
  { value: '1', get label() { return i18n.t('assets:constants.level1BasicControl'); } },
  { value: '2', get label() { return i18n.t('assets:constants.level2Supervisory'); } },
  { value: '3', get label() { return i18n.t('assets:constants.level3OperationsMes'); } },
  { value: '4', get label() { return i18n.t('assets:constants.level4Enterprise'); } },
  { value: '5', get label() { return i18n.t('assets:constants.level5InternetDmz'); } }
];

/**
 * Purdue level numeric-to-label map for display purposes.
 */
export const PURDUE_LABELS = Object.fromEntries(
  PURDUE_LEVEL_OPTIONS.map(o => [Number(o.value), o.label])
);

/**
 * Criticality → Badge variant mapping for asset criticality display.
 */
export const CRITICALITY_VARIANT = { critical: 'error', high: 'warning', medium: 'warning', low: 'success' };

/**
 * Document categories for asset documents (dropdowns).
 */
export const DOCUMENT_CATEGORIES = [
  { value: 'manual', get label() { return i18n.t('assets:constants.manual'); }, get shortLabel() { return i18n.t('assets:constants.manual'); } },
  { value: 'specification', get label() { return i18n.t('assets:constants.specification'); }, get shortLabel() { return i18n.t('assets:constants.spec'); } },
  { value: 'sop', label: 'SOP', shortLabel: 'SOP' },
  { value: 'work_instruction', get label() { return i18n.t('assets:constants.workInstruction'); }, shortLabel: 'WI' },
  { value: 'pfmea', label: 'PFMEA', shortLabel: 'PFMEA' },
  { value: 'layout', get label() { return i18n.t('assets:constants.plantLayout'); }, get shortLabel() { return i18n.t('assets:constants.layout'); } },
  { value: 'policy', get label() { return i18n.t('assets:constants.policy'); }, get shortLabel() { return i18n.t('assets:constants.policy'); } },
  { value: 'troubleshooting', get label() { return i18n.t('assets:constants.troubleshootingGuide'); }, get shortLabel() { return i18n.t('assets:constants.troubleshooting'); } },
  { value: 'maintenance', get label() { return i18n.t('assets:constants.maintenance'); }, get shortLabel() { return i18n.t('assets:constants.maintenance'); } },
  { value: 'safety', get label() { return i18n.t('assets:constants.safety'); }, get shortLabel() { return i18n.t('assets:constants.safety'); } },
  { value: 'training', get label() { return i18n.t('assets:constants.training'); }, get shortLabel() { return i18n.t('assets:constants.training'); } },
  { value: 'reference', get label() { return i18n.t('assets:constants.reference'); }, get shortLabel() { return i18n.t('assets:constants.reference'); } },
  { value: 'other', get label() { return i18n.t('assets:constants.other'); }, get shortLabel() { return i18n.t('assets:constants.other'); } }
];

/**
 * Short-label map for badge display (e.g. "Spec" instead of "Specification").
 */
export const DOCUMENT_CATEGORY_LABELS = Object.fromEntries(
  DOCUMENT_CATEGORIES.map(c => [c.value, c.shortLabel])
);
