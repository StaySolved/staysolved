// client/src/components/app/SixS/Audits.js
// The audits page. An audit is a kind of check (components/app/Checks): this is the Checks
// page for that one kind. A new audit starts with a score question under each of the six
// headings, for the plant to reword, add to or remove.

// 1. React and React hooks
import React, { useMemo } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 9. Local/child components
import Checks from '../Checks';

const KIND = 'audit';
const HEADINGS = ['sort', 'setInOrder', 'shine', 'standardize', 'sustain', 'safety'];

function Audits({ user }) {
  const { t } = useTranslation(['improve', 'nav']);
  const starter = useMemo(() => ({
    name: '', kind: KIND, place: { item: null }, secondPerson: false, onFail: 'nothing', target: 80,
    when: { every: 'month', count: 1, whileRunning: false },
    fields: [
      ...HEADINGS.map(heading => ({ uid: `start-${heading}`, name: t(`audits.asks.${heading}`), type: 'score', max: 5, required: true, group: t(`audits.headings.${heading}`) })),
      { uid: 'start-recommendations', name: t('audits.recommendations'), type: 'text', required: false }
    ]
  }), [t]);

  return <Checks user={user} kind={KIND} title={t('nav:menu.auditZones')} starter={starter} />;
}

Audits.propTypes = {
  user: PropTypes.object
};

export default Audits;
