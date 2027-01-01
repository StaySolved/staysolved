// client/src/components/app/People/PeopleFromFile.js
// The plant's people brought in from a spreadsheet saved as CSV: one row for each person,
// with their email or badge number (or neither, for a person on record with no sign-in) and,
// where the file says them, their role, crew or shift, trades, areas, lines, who they
// report to, language and last day. The window is the app's shared one (common/ImportFromFile).
// The file holds no passwords: once the rows are in, each new person's first PIN or first
// password is shown here, once, for the supervisor to hand out.

import React, { useMemo, useCallback } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';

import { api } from '../../../utils/apiClient';
import { downloadCsv } from '../../../utils/csv';
import { usePlantTerms } from '../../../hooks';
import { ImportFromFile, Button, Table, Th, Td, MessageBanner } from '../common';

const COLUMNS = ['name', 'email', 'badge', 'role', 'crew', 'shift', 'trades', 'areas', 'lines', 'reportsTo', 'language', 'lastDay'];

/** The people just added who sign in, each with what they were given to sign in with the first time */
function FirstSignIns({ created }) {
  const { t } = useTranslation('admin');
  const given = created.filter(person => person.firstPin || person.firstPassword);
  if (!given.length) return null;
  const rows = [
    [t('peopleFile.firstName'), t('peopleFile.firstSignIn'), t('peopleFile.firstPin'), t('peopleFile.firstPassword')],
    ...given.map(person => [person.name, person.signIn, person.firstPin || '', person.firstPassword || ''])
  ];
  return (
    <div data-testid="first-sign-ins">
      <MessageBanner $variant="warning" role="status">
        <strong>{t('peopleFile.firstTitle')}</strong>
        <div>{t('peopleFile.firstHelp')}</div>
      </MessageBanner>
      <Table>
        <thead>
          <tr>{rows[0].map(heading => <Th key={heading} scope="col">{heading}</Th>)}</tr>
        </thead>
        <tbody>
          {given.map(person => (
            <tr key={person._id}>
              <Td>{person.name}</Td>
              <Td>{person.signIn}</Td>
              <Td>{person.firstPin || ''}</Td>
              <Td>{person.firstPassword || ''}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Button type="button" $variant="outline" $size="sm" onClick={() => downloadCsv(t('peopleFile.firstFile'), rows)} style={{ marginTop: 8 }}>
        <Download size={14} aria-hidden="true" /> {t('peopleFile.firstSave')}
      </Button>
    </div>
  );
}

FirstSignIns.propTypes = {
  created: PropTypes.arrayOf(PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    signIn: PropTypes.string,
    firstPin: PropTypes.string,
    firstPassword: PropTypes.string
  })).isRequired
};

function PeopleFromFile({ isOpen, onClose }) {
  const { t } = useTranslation('admin');
  const terms = usePlantTerms();
  const words = useMemo(() => ({ lines: terms.lower.lines }), [terms]);
  const columns = useMemo(() => COLUMNS.map(key => ({
    key, label: t(`peopleFile.${key}`), required: key === 'name', help: t(`peopleFile.${key}Help`, words)
  })), [t, words]);
  const exampleRows = useMemo(() => [
    columns.map(column => column.label),
    [t('peopleFile.example.lead'), 'pam@example.com', '', '', '', '', '', '', '', '', '', ''],
    [t('peopleFile.example.operator'), '', '1001', '', '', '', '', '', '', 'pam@example.com', 'es', ''],
    [t('peopleFile.example.contractor'), '', '', '', '', '', '', '', '', '', '', '']
  ], [columns, t]);
  // The server answers each row with what it would do; a refusal comes with a reason to say in words
  const send = useCallback(check => async (rows) => {
    const { data } = await api.users.importRows(rows, check);
    return {
      ...data,
      rows: data.rows.map(row => ({
        ...row,
        message: row.reason ? t(`peopleFile.reasons.${row.reason}`, { ...row.values, defaultValue: t('peopleFile.reasons.COULD_NOT_SAVE') }) : ''
      }))
    };
  }, [t]);
  const check = useMemo(() => send(true), [send]);
  const bringIn = useMemo(() => send(false), [send]);
  const afterDone = useCallback(result => <FirstSignIns created={result.created || []} />, []);

  return (
    <ImportFromFile
      isOpen={isOpen}
      onClose={onClose}
      title={t('peopleFile.title')}
      intro={t('peopleFile.intro')}
      columns={columns}
      exampleRows={exampleRows}
      exampleName={t('peopleFile.exampleName')}
      check={check}
      bringIn={bringIn}
      afterDone={afterDone}
    />
  );
}

PeopleFromFile.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  // The page reads its people again when the window closes: the first PINs stay on screen until then
  onClose: PropTypes.func.isRequired
};

export default PeopleFromFile;
