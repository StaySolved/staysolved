// client/src/components/app/SMED/Checklists.js
// The changeover checklists page. A changeover's checklist is a kind of check
// (components/app/Checks): this is the Checks page for that one kind. A new one is asked
// for by a changeover as it starts.

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 9. Local/child components
import Checks from '../Checks';

const KIND = 'changeover';
const STARTER = { name: '', kind: KIND, place: { item: null }, fields: [], secondPerson: false, onFail: 'nothing', when: { every: null, event: 'changeover', changeoverKind: null, count: 1, whileRunning: false } };

function Checklists({ user }) {
  const { t } = useTranslation('nav');
  return <Checks user={user} kind={KIND} title={t('menu.changeoverChecklists')} starter={STARTER} />;
}

Checklists.propTypes = {
  user: PropTypes.object
};

export default Checklists;
