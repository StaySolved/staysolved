// client/src/utils/callKinds.js
// The kinds of call the floor can send (the server's models/CallKind.js): the icon each one
// shows. A kind has an icon and a word, never a colour: on the board colour means state.

import { AlertTriangle, Package, ClipboardCheck, Hand, Wrench, Truck, Thermometer, Droplet, Zap, Users, Brush, HelpCircle } from 'lucide-react';

/** The icons a kind can have, by the name the server keeps */
export const CALL_KIND_ICONS = {
  'alert-triangle': AlertTriangle,
  package: Package,
  'clipboard-check': ClipboardCheck,
  hand: Hand,
  wrench: Wrench,
  truck: Truck,
  thermometer: Thermometer,
  droplet: Droplet,
  zap: Zap,
  users: Users,
  broom: Brush,
  'help-circle': HelpCircle
};

/** The icon of a kind, or of what an issue keeps of its kind */
export const callKindIcon = kind => CALL_KIND_ICONS[kind?.icon] || HelpCircle;

/** Whether an issue is a call that is not a problem (it then has no cause and no fix) */
export const isOtherCall = issue => issue?.isProblem === false;
