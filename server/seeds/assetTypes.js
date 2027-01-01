// server/seeds/assetTypes.js
// Default system asset types for the Asset Tree
// Run via POST /api/asset-types/seed or directly via node

const AssetType = require('../models/AssetType');
const { fieldsFrom } = require('../services/fieldService');

const DEFAULT_ASSET_TYPES = [
  // ==================== ORGANIZATIONAL ====================
  {
    key: 'company_hq',
    role: 'other',
    name: 'Company HQ',
    description: 'Company headquarters — top-level organizational node',
    category: 'infrastructure',
    icon: 'building-2',
    color: '#7c3aed',
    defaultPurdueLevel: null,
    fieldVisibility: { criticality: false, purdueLevel: false, securityZone: false, location: false },
    fields: [
      { key: 'company_name', name: 'Company Name', type: 'text' },
      { key: 'headquarters_address', name: 'Headquarters Address', type: 'text' }
    ],
    allowedLinks: [],
    allowedChildTypes: ['country', 'plant']
  },
  {
    key: 'country',
    role: 'other',
    name: 'Country',
    description: 'Country-level grouping for multi-national operations',
    category: 'infrastructure',
    icon: 'globe',
    color: '#06b6d4',
    defaultPurdueLevel: null,
    fieldVisibility: { criticality: false, purdueLevel: false, securityZone: false, location: false },
    fields: [
      { key: 'country_code', name: 'Country Code', type: 'text' }
    ],
    allowedLinks: [],
    allowedChildTypes: ['plant']
  },
  {
    key: 'plant',
    role: 'plant',
    name: 'Plant',
    description: 'Manufacturing plant or facility',
    category: 'infrastructure',
    icon: 'factory',
    color: '#8b5cf6',
    defaultPurdueLevel: null,
    fieldVisibility: { criticality: true, purdueLevel: false, securityZone: false, location: true },
    fields: [
      { key: 'plant_code', name: 'Plant Code', type: 'text' },
      { key: 'address', name: 'Address', type: 'text' },
      { key: 'city', name: 'City', type: 'text' },
      { key: 'country', name: 'Country', type: 'text' },
      { key: 'square_footage', name: 'Square Footage', type: 'number' }
    ],
    allowedLinks: [],
    // (tooling: a tool crib or a die store is an area that holds what is out of the lines)
    allowedChildTypes: ['area', 'production_line', 'tooling', 'chiller', 'air_compressor', 'cooling_tower', 'ac_unit', 'network_switch', 'firewall']
  },

  {
    key: 'area',
    role: 'area',
    name: 'Area',
    description: 'A part of the plant: a department, a hall, a value stream. Lines and other assets sit in it',
    category: 'infrastructure',
    icon: 'layout-grid',
    color: '#0891b2',
    defaultPurdueLevel: null,
    fieldVisibility: { criticality: false, purdueLevel: false, securityZone: false, location: true },
    fields: [],
    allowedLinks: [],
    // (tooling: a tool crib or a die store is an area that holds what is out of the lines)
    allowedChildTypes: ['area', 'production_line', 'tooling', 'chiller', 'air_compressor', 'cooling_tower', 'ac_unit', 'network_switch', 'firewall']
  },

  // ==================== PRODUCTION ====================
  {
    key: 'production_line',
    role: 'line',
    name: 'Line',
    description: 'A line: what the board shows, and what problems, changeovers and settings belong to',
    category: 'production',
    icon: 'factory',
    color: '#2563eb',
    defaultPurdueLevel: 2,
    fieldVisibility: { criticality: true, purdueLevel: true, securityZone: false, location: true },
    fields: [
      { key: 'line_code', name: 'Line Code', type: 'text' },
      { key: 'process_type', name: 'Process Type', type: 'choice', options: ['Machining', 'Molding', 'Forming', 'Assembly', 'Packaging', 'Other'] }
    ],
    allowedLinks: [],
    allowedChildTypes: ['production_machine', 'robot', 'plc', 'hmi', 'vision_system', 'conveyor', 'network_switch', 'tooling']
  },
  {
    key: 'production_machine',
    role: 'station',
    name: 'Production Machine',
    description: 'Individual production machine within a line',
    category: 'production',
    icon: 'server',
    color: '#3b82f6',
    defaultPurdueLevel: 2,
    fieldVisibility: { criticality: true, purdueLevel: true, securityZone: false, location: true },
    fields: [
      { key: 'manufacturer', name: 'Manufacturer', type: 'text' },
      { key: 'model', name: 'Model', type: 'text' },
      { key: 'serial_number', name: 'Serial Number', type: 'text' },
      { key: 'year_installed', name: 'Year Installed', type: 'number' },
      { key: 'rated_capacity', name: 'Rated Capacity', type: 'text' }
    ],
    allowedLinks: [],
    allowedChildTypes: ['plc', 'hmi', 'vision_system', 'valve_block', 'sensor']
  },
  {
    key: 'conveyor',
    role: 'station',
    name: 'Conveyor',
    description: 'Conveyor belt or transport system',
    category: 'production',
    icon: 'arrow-right-left',
    color: '#0891b2',
    defaultPurdueLevel: 1,
    fieldVisibility: { criticality: true, purdueLevel: true, securityZone: false, location: true },
    fields: [
      { key: 'manufacturer', name: 'Manufacturer', type: 'text' },
      { key: 'model', name: 'Model', type: 'text' },
      { key: 'length_m', name: 'Length (m)', type: 'number' },
      { key: 'belt_type', name: 'Belt Type', type: 'text' }
    ],
    allowedLinks: [],
    allowedChildTypes: ['sensor']
  },
  // ==================== UTILITY EQUIPMENT ====================
  {
    key: 'chiller',
    role: 'other',
    name: 'Chiller',
    description: 'Chiller unit for process cooling',
    category: 'production',
    icon: 'thermometer-snowflake',
    color: '#0ea5e9',
    defaultPurdueLevel: 2,
    fieldVisibility: { criticality: true, purdueLevel: true, securityZone: false, location: true },
    fields: [
      { key: 'manufacturer', name: 'Manufacturer', type: 'text' },
      { key: 'model', name: 'Model', type: 'text' },
      { key: 'serial_number', name: 'Serial Number', type: 'text' },
      { key: 'capacity_tons', name: 'Capacity (Tons)', type: 'number' },
      { key: 'refrigerant_type', name: 'Refrigerant Type', type: 'text' }
    ],
    allowedLinks: [],
    allowedChildTypes: ['sensor']
  },
  {
    key: 'air_compressor',
    role: 'other',
    name: 'Air Compressor',
    description: 'Compressed air supply unit',
    category: 'production',
    icon: 'wind',
    color: '#6366f1',
    defaultPurdueLevel: 2,
    fieldVisibility: { criticality: true, purdueLevel: true, securityZone: false, location: true },
    fields: [
      { key: 'manufacturer', name: 'Manufacturer', type: 'text' },
      { key: 'model', name: 'Model', type: 'text' },
      { key: 'serial_number', name: 'Serial Number', type: 'text' },
      { key: 'pressure_psi', name: 'Max Pressure (PSI)', type: 'number' },
      { key: 'cfm_rating', name: 'CFM Rating', type: 'number' }
    ],
    allowedLinks: [],
    allowedChildTypes: ['sensor']
  },
  {
    key: 'cooling_tower',
    role: 'other',
    name: 'Cooling Tower',
    description: 'Cooling tower for heat rejection',
    category: 'production',
    icon: 'droplets',
    color: '#0284c7',
    defaultPurdueLevel: 2,
    fieldVisibility: { criticality: true, purdueLevel: true, securityZone: false, location: true },
    fields: [
      { key: 'manufacturer', name: 'Manufacturer', type: 'text' },
      { key: 'model', name: 'Model', type: 'text' },
      { key: 'serial_number', name: 'Serial Number', type: 'text' },
      { key: 'capacity_tons', name: 'Capacity (Tons)', type: 'number' }
    ],
    allowedLinks: [],
    allowedChildTypes: ['sensor']
  },
  {
    key: 'ac_unit',
    role: 'other',
    name: 'AC Unit',
    description: 'Air conditioning unit for climate control',
    category: 'production',
    icon: 'air-vent',
    color: '#38bdf8',
    defaultPurdueLevel: 2,
    fieldVisibility: { criticality: true, purdueLevel: true, securityZone: false, location: true },
    fields: [
      { key: 'manufacturer', name: 'Manufacturer', type: 'text' },
      { key: 'model', name: 'Model', type: 'text' },
      { key: 'serial_number', name: 'Serial Number', type: 'text' },
      { key: 'btu_capacity', name: 'BTU Capacity', type: 'number' }
    ],
    allowedLinks: [],
    allowedChildTypes: ['sensor']
  },

  // ==================== CONTROL ====================
  {
    key: 'plc',
    role: 'station',
    name: 'PLC',
    description: 'Programmable Logic Controller',
    category: 'control',
    icon: 'cpu',
    color: '#ef4444',
    defaultPurdueLevel: 1,
    fieldVisibility: { criticality: true, purdueLevel: true, securityZone: true, location: true },
    fields: [
      { key: 'manufacturer', name: 'Manufacturer', type: 'choice', options: ['Allen-Bradley', 'Siemens', 'Omron', 'Mitsubishi', 'Beckhoff', 'Schneider', 'ABB', 'Other'] },
      { key: 'model', name: 'Model', type: 'text' },
      { key: 'firmware', name: 'Firmware Version', type: 'text' },
      { key: 'ip_address', name: 'IP Address', type: 'text' },
      { key: 'mac_address', name: 'MAC Address', type: 'text' },
      { key: 'protocol', name: 'Communication Protocol', type: 'choice', options: ['EtherNet/IP', 'Profinet', 'Modbus TCP', 'OPC UA', 'EtherCAT', 'CC-Link', 'Other'] },
      { key: 'program_name', name: 'Program Name', type: 'text' },
      { key: 'last_program_update', name: 'Last Program Update', type: 'text' }
    ],
    allowedLinks: [{ linkType: 'plcGateway', required: false }],
    allowedChildTypes: ['sensor']
  },
  {
    key: 'hmi',
    role: 'station',
    name: 'HMI',
    description: 'Human-Machine Interface panel or SCADA terminal',
    category: 'control',
    icon: 'monitor',
    color: '#f97316',
    defaultPurdueLevel: 2,
    fieldVisibility: { criticality: true, purdueLevel: true, securityZone: true, location: true },
    fields: [
      { key: 'manufacturer', name: 'Manufacturer', type: 'choice', options: ['Allen-Bradley', 'Siemens', 'Omron', 'Wonderware', 'Ignition', 'Other'] },
      { key: 'model', name: 'Model', type: 'text' },
      { key: 'screen_size', name: 'Screen Size', type: 'text' },
      { key: 'firmware', name: 'Firmware Version', type: 'text' },
      { key: 'ip_address', name: 'IP Address', type: 'text' },
      { key: 'software', name: 'Software Platform', type: 'text' }
    ],
    allowedLinks: [],
    allowedChildTypes: []
  },
  {
    key: 'robot',
    role: 'station',
    name: 'Robot',
    description: 'Industrial robot (articulated, SCARA, delta, etc.)',
    category: 'control',
    icon: 'bot',
    color: '#10b981',
    defaultPurdueLevel: 1,
    fieldVisibility: { criticality: true, purdueLevel: true, securityZone: true, location: true },
    fields: [
      { key: 'manufacturer', name: 'Manufacturer', type: 'choice', options: ['Fanuc', 'ABB', 'KUKA', 'Yaskawa', 'Universal Robots', 'Staubli', 'Other'] },
      { key: 'model', name: 'Model', type: 'text' },
      { key: 'robot_type', name: 'Robot Type', type: 'choice', options: ['Articulated', 'SCARA', 'Delta', 'Cartesian', 'Collaborative', 'Other'] },
      { key: 'payload_kg', name: 'Payload (kg)', type: 'number' },
      { key: 'reach_mm', name: 'Reach (mm)', type: 'number' },
      { key: 'controller_model', name: 'Controller Model', type: 'text' },
      { key: 'ip_address', name: 'IP Address', type: 'text' },
      { key: 'firmware', name: 'Firmware Version', type: 'text' }
    ],
    allowedLinks: [],
    allowedChildTypes: ['sensor', 'valve_block']
  },
  {
    key: 'vision_system',
    role: 'station',
    name: 'Vision System',
    description: 'Machine vision camera or inspection system',
    category: 'control',
    icon: 'camera',
    color: '#06b6d4',
    defaultPurdueLevel: 2,
    fieldVisibility: { criticality: true, purdueLevel: true, securityZone: true, location: true },
    fields: [
      { key: 'manufacturer', name: 'Manufacturer', type: 'choice', options: ['Cognex', 'Keyence', 'Basler', 'SICK', 'Omron', 'Banner', 'Other'] },
      { key: 'model', name: 'Model', type: 'text' },
      { key: 'resolution', name: 'Resolution', type: 'text' },
      { key: 'lens_type', name: 'Lens Type', type: 'text' },
      { key: 'ip_address', name: 'IP Address', type: 'text' },
      { key: 'inspection_type', name: 'Inspection Type', type: 'choice', options: ['Defect Detection', 'Dimensional', 'Color', 'Label/OCR', 'Alignment', 'Other'] }
    ],
    allowedLinks: [],
    allowedChildTypes: ['sensor']
  },

  // ==================== FIELD DEVICES ====================
  {
    key: 'valve_block',
    role: 'station',
    name: 'Valve Block',
    description: 'Pneumatic or hydraulic valve block/manifold',
    category: 'field_device',
    icon: 'git-branch',
    color: '#84cc16',
    defaultPurdueLevel: 0,
    fieldVisibility: { criticality: true, purdueLevel: true, securityZone: true, location: true },
    fields: [
      { key: 'manufacturer', name: 'Manufacturer', type: 'choice', options: ['Festo', 'SMC', 'Parker', 'Bosch Rexroth', 'Norgren', 'Other'] },
      { key: 'model', name: 'Model', type: 'text' },
      { key: 'valve_type', name: 'Type', type: 'choice', options: ['Pneumatic', 'Hydraulic', 'Proportional', 'Servo'] },
      { key: 'num_stations', name: 'Number of Stations', type: 'number' },
      { key: 'bus_protocol', name: 'Fieldbus Protocol', type: 'choice', options: ['IO-Link', 'PROFIBUS', 'DeviceNet', 'AS-Interface', 'Ethernet/IP', 'None', 'Other'] }
    ],
    allowedLinks: [],
    allowedChildTypes: ['sensor']
  },
  {
    key: 'sensor',
    role: 'station',
    name: 'Sensor',
    description: 'Field sensor or actuator (temperature, pressure, proximity, etc.)',
    category: 'field_device',
    icon: 'activity',
    color: '#eab308',
    defaultPurdueLevel: 0,
    fieldVisibility: { criticality: true, purdueLevel: true, securityZone: true, location: true },
    fields: [
      { key: 'manufacturer', name: 'Manufacturer', type: 'text' },
      { key: 'model', name: 'Model', type: 'text' },
      { key: 'sensor_type', name: 'Sensor Type', type: 'choice', options: ['Temperature', 'Pressure', 'Proximity', 'Photoelectric', 'Flow', 'Level', 'Position', 'Force', 'Vibration', 'Current', 'Other'] },
      { key: 'signal_type', name: 'Signal Type', type: 'choice', options: ['4-20mA', '0-10V', 'Digital (NPN)', 'Digital (PNP)', 'IO-Link', 'HART', 'Thermocouple', 'RTD', 'Other'] },
      { key: 'range', name: 'Measurement Range', type: 'text' },
      { key: 'unit', name: 'Unit', type: 'text' }
    ],
    allowedLinks: [],
    allowedChildTypes: []
  },

  // ==================== NETWORK ====================
  {
    key: 'network_switch',
    role: 'other',
    name: 'Network Switch',
    description: 'Industrial or managed network switch',
    category: 'network',
    icon: 'network',
    color: '#64748b',
    defaultPurdueLevel: null,
    fieldVisibility: { criticality: true, purdueLevel: true, securityZone: true, location: true },
    fields: [
      { key: 'manufacturer', name: 'Manufacturer', type: 'choice', options: ['Cisco', 'Siemens', 'Hirschmann', 'Moxa', 'Phoenix Contact', 'Stratix', 'Other'] },
      { key: 'model', name: 'Model', type: 'text' },
      { key: 'ip_address', name: 'IP Address', type: 'text' },
      { key: 'mac_address', name: 'MAC Address', type: 'text' },
      { key: 'num_ports', name: 'Number of Ports', type: 'number' },
      { key: 'managed', name: 'Managed', type: 'yes_no' },
      { key: 'firmware', name: 'Firmware Version', type: 'text' },
      { key: 'vlan_config', name: 'VLAN Configuration', type: 'text' }
    ],
    allowedLinks: [],
    allowedChildTypes: []
  },
  {
    key: 'firewall',
    role: 'other',
    name: 'Firewall',
    description: 'Network firewall or security appliance (DMZ boundary)',
    category: 'network',
    icon: 'shield',
    color: '#dc2626',
    defaultPurdueLevel: 3,
    fieldVisibility: { criticality: true, purdueLevel: true, securityZone: true, location: true },
    fields: [
      { key: 'manufacturer', name: 'Manufacturer', type: 'choice', options: ['Palo Alto', 'Fortinet', 'Cisco', 'Checkpoint', 'Sophos', 'Other'] },
      { key: 'model', name: 'Model', type: 'text' },
      { key: 'ip_address', name: 'IP Address', type: 'text' },
      { key: 'firmware', name: 'Firmware Version', type: 'text' },
      { key: 'zone_inside', name: 'Inside Zone', type: 'text' },
      { key: 'zone_outside', name: 'Outside Zone', type: 'text' },
      { key: 'last_rule_update', name: 'Last Rule Update', type: 'text' }
    ],
    allowedLinks: [],
    allowedChildTypes: []
  },

  // ==================== TOOLING ====================
  {
    key: 'tooling',
    role: 'tooling',
    name: 'Tooling',
    description: 'Mold, die, fixture or other changeable tooling',
    category: 'tooling',
    icon: 'box',
    color: '#d946ef',
    defaultPurdueLevel: null,
    fieldVisibility: { criticality: true, purdueLevel: false, securityZone: false, location: true },
    fields: [
      { key: 'manufacturer', name: 'Manufacturer', type: 'text' },
      { key: 'num_cavities', name: 'Number of Cavities', type: 'number' },
      { key: 'material', name: 'Tooling Material', type: 'text' },
      { key: 'cycle_count', name: 'Total Cycle Count', type: 'number' }
    ],
    allowedLinks: [],
    allowedChildTypes: []
  }
];

/**
 * Seeds the default asset types.
 * Uses upsert to be idempotent — safe to run multiple times.
 * @param {string} userId - The user ID to set as createdBy
 * @returns {Object} { created: number, updated: number, total: number }
 */
async function seedAssetTypes(userId) {
  let created = 0;
  let updated = 0;

  for (const { fields: ownFields, ...typeData } of DEFAULT_ASSET_TYPES) {
    const existing = await AssetType.findOne({ key: typeData.key });

    if (existing) {
      // Bring the type up to date. Its fields are the
      // plant's by now: the app's own are only added where the plant has none of that key.
      const has = new Set(existing.fields.map(field => field.key));
      const added = ownFields.filter(field => !has.has(field.key));
      const kept = existing.toObject().fields;
      existing.set({
        ...typeData,
        fields: added.length ? fieldsFrom([...kept.filter(field => !field.retired), ...added], kept) : kept,
        lastModifiedBy: userId
      });
      await existing.save();
      updated++;
    } else {
      await AssetType.create({
        ...typeData,
        fields: fieldsFrom(ownFields),
        createdBy: userId
      });
      created++;
    }
  }

  return {
    created,
    updated,
    total: DEFAULT_ASSET_TYPES.length
  };
}

module.exports = { seedAssetTypes, DEFAULT_ASSET_TYPES };
