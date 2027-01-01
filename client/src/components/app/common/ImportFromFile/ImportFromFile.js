// client/src/components/app/common/ImportFromFile/ImportFromFile.js
// A list brought in from a spreadsheet saved as CSV. The window says which columns the file
// needs and offers an example; the file is checked row by row before anything is saved, and
// each row that cannot come in says why. Bringing the same file in again adds nothing twice
// (the server answers "already there"). The page that uses it gives the columns, the example
// and the two calls: check the rows, and bring them in.

import React, { useState, useCallback, useRef } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Download, FileUp, Upload, X } from 'lucide-react';
import { ModalBackground, ModalContent, ModalHeader, ModalTitle, CloseButton } from '../Modal/Modal';
import Button from '../Button/Button';
import { ErrorMessage, SuccessMessage } from '../Typography/Typography';
import { Table, Th, Td } from '../Table/Table';
import { FileInput } from '../FileUpload';
import { ModalFormActions, HelperText } from '../Form/ModalFormComponents';
import { MessageBanner } from '../DashboardLayout/DashboardLayout';
import { readCsv, rowsByColumn, downloadCsv } from '../../../../utils/csv';
import { errorMessage } from '../../../../i18n/errors';

// A file of more rows than this is refused before it is sent
export const MAX_ROWS = 2000;

const Intro = styled.p`
  margin: 0 0 ${({ theme }) => theme.spacing[3]};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const Scroll = styled.div`
  max-height: 40vh;
  overflow: auto;
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const Counts = styled.p`
  margin: 0 0 ${({ theme }) => theme.spacing[2]};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const START = { step: 'pick', fileName: '', rows: [], unknown: [], result: null, error: '', busy: false };

function ImportFromFile({ isOpen, onClose, title, intro, columns, exampleRows, exampleName, check, bringIn, onDone = () => {}, afterDone = null }) {
  const { t } = useTranslation('common');
  const [state, setState] = useState(START);
  const input = useRef(null);

  const close = useCallback(() => {
    setState(START);
    onClose();
  }, [onClose]);

  const fail = useCallback((error) => setState(prev => ({ ...prev, busy: false, error })), []);

  const readFile = useCallback(async (event) => {
    const file = event.target.files?.[0];
    // The same file can be chosen again after it was corrected
    event.target.value = '';
    if (!file) return;
    setState({ ...START, fileName: file.name, busy: true });
    try {
      const { rows, missing, unknown } = rowsByColumn(readCsv(await file.text()), columns);
      if (missing.length) return fail(t('importFromFile.missingColumns', { columns: missing.join(', ') }));
      if (!rows.length) return fail(t('importFromFile.noRows'));
      if (rows.length > MAX_ROWS) return fail(t('importFromFile.tooManyRows', { max: MAX_ROWS }));
      const result = await check(rows);
      return setState({ ...START, step: 'checked', fileName: file.name, rows, unknown, result });
    } catch (err) {
      return fail(errorMessage(err, 'common:importFromFile.checkFailed'));
    }
  }, [columns, check, fail, t]);

  const save = useCallback(async () => {
    setState(prev => ({ ...prev, busy: true, error: '' }));
    try {
      const result = await bringIn(state.rows);
      setState(prev => ({ ...prev, step: 'done', busy: false, result }));
      onDone(result);
    } catch (err) {
      fail(errorMessage(err, 'common:importFromFile.saveFailed'));
    }
  }, [bringIn, state.rows, onDone, fail]);

  if (!isOpen) return null;

  const { step, result, busy } = state;
  const refused = result ? result.rows.filter(row => row.action === 'refused') : [];

  return (
    <ModalBackground onClick={close}>
      {/* A click inside the window is not a click on the backdrop: without this every button would close it */}
      <ModalContent onClick={event => event.stopPropagation()}>
        <ModalHeader>
          <ModalTitle>{title}</ModalTitle>
          <CloseButton onClick={close}><X size={20} /></CloseButton>
        </ModalHeader>

        {step === 'pick' && (
          <>
            <Intro>{intro}</Intro>
            <Scroll>
              <Table>
                <thead>
                  <tr>
                    <Th scope="col">{t('importFromFile.column')}</Th>
                    <Th scope="col">{t('importFromFile.holds')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {columns.map(column => (
                    <tr key={column.key}>
                      <Td><strong>{column.label}</strong>{column.required ? ` (${t('importFromFile.needed')})` : ''}</Td>
                      <Td>{column.help}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Scroll>
            <HelperText>{t('importFromFile.howToSave')}</HelperText>
          </>
        )}

        {step !== 'pick' && result && (
          <>
            <Counts data-testid="import-counts">
              {step === 'done'
                ? t('importFromFile.done', { count: result.added })
                : t('importFromFile.counts', { add: result.add, same: result.same, refused: result.refused })}
            </Counts>
            {state.unknown.length > 0 && step === 'checked' && (
              <MessageBanner>{t('importFromFile.unknownColumns', { columns: state.unknown.join(', ') })}</MessageBanner>
            )}
            {refused.length > 0 && (
              <Scroll>
                <Table>
                  <thead>
                    <tr>
                      <Th scope="col">{t('importFromFile.line')}</Th>
                      <Th scope="col">{t('importFromFile.name')}</Th>
                      <Th scope="col">{t('importFromFile.why')}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {refused.map(row => (
                      <tr key={row.line}>
                        <Td>{row.line}</Td>
                        <Td>{row.name}</Td>
                        <Td>{row.message}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </Scroll>
            )}
          </>
        )}

        {step === 'done' && result.added > 0 && <SuccessMessage role="status">{t('importFromFile.saved')}</SuccessMessage>}
        {/* What the page has to say about what was brought in (a person's first PIN, shown once) */}
        {step === 'done' && afterDone && afterDone(result)}
        {state.error && <ErrorMessage role="alert">{state.error}</ErrorMessage>}

        <FileInput ref={input} type="file" accept=".csv,text/csv" onChange={readFile} data-testid="import-file" />
        <Actions>
          {step === 'pick' && (
            <Button type="button" $variant="ghost" onClick={() => downloadCsv(exampleName, exampleRows)}>
              <Download size={16} />
              {t('importFromFile.example')}
            </Button>
          )}
        </Actions>
        <ModalFormActions>
          <Button type="button" $variant="ghost" onClick={close} disabled={busy}>
            {step === 'done' ? t('shared.close') : t('actions.cancel')}
          </Button>
          {step !== 'done' && (
            <Button type="button" $variant={step === 'pick' ? 'primary' : 'ghost'} onClick={() => input.current?.click()} disabled={busy}>
              <FileUp size={16} />
              {busy && step === 'pick' ? t('importFromFile.checking') : t(step === 'pick' ? 'importFromFile.choose' : 'importFromFile.chooseAnother')}
            </Button>
          )}
          {step === 'checked' && (
            <Button type="button" $variant="primary" onClick={save} disabled={busy || result.add === 0}>
              <Upload size={16} />
              {busy ? t('importFromFile.saving') : t('importFromFile.bringIn', { count: result.add })}
            </Button>
          )}
        </ModalFormActions>
      </ModalContent>
    </ModalBackground>
  );
}

ImportFromFile.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  title: PropTypes.string.isRequired,
  intro: PropTypes.string.isRequired,
  // What the file's columns are: the heading, whether a row needs it and what it holds
  columns: PropTypes.arrayOf(PropTypes.shape({
    key: PropTypes.string.isRequired,
    label: PropTypes.string.isRequired,
    required: PropTypes.bool,
    help: PropTypes.string.isRequired
  })).isRequired,
  // An example file: the headings, then a few rows
  exampleRows: PropTypes.arrayOf(PropTypes.array).isRequired,
  exampleName: PropTypes.string.isRequired,
  /** Both take the rows by column key and answer
   *  { rows: [{ line, name, action: 'add' | 'same' | 'refused', message }], add, same, refused, added } */
  check: PropTypes.func.isRequired,
  bringIn: PropTypes.func.isRequired,
  onDone: PropTypes.func,
  // (result) => what to show under the count once the rows are in; none: nothing more
  afterDone: PropTypes.func
};

export default ImportFromFile;
