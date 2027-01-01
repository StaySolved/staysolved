// client/src/utils/actions.js
// What an action says (the server's services/actionService.js), for a screen that shows one
// on another record: an issue set aside carries its action at `deferral.action`.

import { plantToday } from '../i18n/format';

/** Open, with a day that has passed in the plant. An occasion is never late. */
export const actionIsOverdue = action => Boolean(action) && action.state === 'open' && Boolean(action.due?.date) && action.due.date < plantToday();

/** When it is due as stored: a day ('YYYY-MM-DD') or an occasion in words; '' when neither */
export const actionDue = action => action?.due?.date || action?.due?.occasion || '';
