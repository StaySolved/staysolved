// client/src/components/app/PLCMonitoring/plcValue.js
// A PLC signal's value, ready to show. One place for the line's signal window and the
// history window, which each had their own copy, written for type names the server never
// sends ('Boolean', 'Float') and for a bare value where the server sends
// { value, quality, timestamp }: the screen read "[object Object]".

import i18n from '../../../i18n';
import { formatNumber } from '../../../i18n/format';

// The server's names (models/PLCSignal.js), IEC 61131 types
const DECIMAL_TYPES = ['REAL', 'LREAL'];

/** The value itself, whether the server's { value, ... } or a bare value from a live update */
export const rawValue = current => (current && typeof current === 'object' && 'value' in current ? current.value : current);

/** e.g. "ON", "150.40 °C", "12 pcs", or a dash when the PLC has sent nothing yet */
export function formatPlcValue(current, dataType, unit) {
  const value = rawValue(current);
  if (value === undefined || value === null) return '—';
  if (dataType === 'BOOL') return value ? i18n.t('plc:value.on') : i18n.t('plc:value.off');
  const suffix = unit ? ` ${unit}` : '';
  if (DECIMAL_TYPES.includes(dataType)) {
    const number = parseFloat(value);
    return Number.isNaN(number) ? String(value) + suffix : formatNumber(number, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + suffix;
  }
  return String(value) + suffix;
}
