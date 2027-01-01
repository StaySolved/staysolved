// client/src/components/app/AssetManagement/tabs/ProductsFromFile.js
// The plant's products brought in from a spreadsheet saved as CSV: one row for each product,
// with its revision, its family, its stage, the lines it runs on and the toolings it is made
// with where the file says them. The window is the app's shared one (common/ImportFromFile),
// the same the plant's tree comes in through; here are the products' columns, an example,
// and why a row cannot come in.

import React, { useMemo, useCallback } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import { api } from '../../../../utils/apiClient';
import { usePlantTerms } from '../../../../hooks';
import { ImportFromFile } from '../../common';

function ProductsFromFile({ isOpen, onClose, onDone }) {
  const { t } = useTranslation('assets');
  const terms = usePlantTerms();
  const words = useMemo(() => ({ product: terms.lower.product, products: terms.lower.products, lines: terms.lower.lines, toolings: terms.lower.toolings }), [terms]);

  const columns = useMemo(() => [
    { key: 'name', label: t('productFile.name'), required: true, help: t('productFile.nameHelp', words) },
    { key: 'revision', label: t('productFile.revision'), help: t('productFile.revisionHelp') },
    { key: 'family', label: t('productFile.family'), help: t('productFile.familyHelp') },
    { key: 'stage', label: t('productFile.stage'), help: t('productFile.stageHelp') },
    { key: 'lines', label: t('productFile.lines'), help: t('productFile.linesHelp', words) },
    { key: 'toolings', label: t('productFile.toolings'), help: t('productFile.toolingsHelp', words) }
  ], [t, words]);

  const exampleRows = useMemo(() => [
    columns.map(column => column.label),
    [t('productFile.example.first'), 'B', '', '', t('productFile.example.line'), ''],
    [t('productFile.example.second'), '', '', '', `${t('productFile.example.line')}; ${t('productFile.example.otherLine')}`, '']
  ], [columns, t]);

  // The server answers each row with what it would do; a refusal comes with a reason to say in words
  const send = useCallback(check => async (rows) => {
    const { data } = await api.products.importRows(rows, check);
    return {
      ...data,
      rows: data.rows.map(row => ({
        ...row,
        message: row.reason ? t(`productFile.reasons.${row.reason}`, { ...row.values, defaultValue: t('productFile.reasons.COULD_NOT_SAVE') }) : ''
      }))
    };
  }, [t]);
  const check = useMemo(() => send(true), [send]);
  const bringIn = useMemo(() => send(false), [send]);

  return (
    <ImportFromFile
      isOpen={isOpen}
      onClose={onClose}
      title={t('productFile.title', words)}
      intro={t('productFile.intro', words)}
      columns={columns}
      exampleRows={exampleRows}
      exampleName={t('productFile.exampleName')}
      check={check}
      bringIn={bringIn}
      onDone={onDone}
    />
  );
}

ProductsFromFile.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  // After rows were brought in
  onDone: PropTypes.func.isRequired
};

export default ProductsFromFile;
