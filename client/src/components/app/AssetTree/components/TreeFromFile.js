// client/src/components/app/AssetTree/components/TreeFromFile.js
// The plant's tree brought in from a spreadsheet saved as CSV: one row for each place
// (the plant, its areas, lines and stations), each saying what it sits under. The window
// itself is the app's shared one (common/ImportFromFile); here are the tree's columns, an
// example made of this plant's own types, and why a row cannot come in.

import React, { useMemo, useCallback } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { api } from '../../../../utils/apiClient';
import { ImportFromFile } from '../../common';

const ROLE_ORDER = ['plant', 'area', 'line', 'station'];

function TreeFromFile({ isOpen, onClose, assetTypes, onDone }) {
  const { t } = useTranslation('assets');

  // The names a file can use for "type" are the plant's own: the ones a tree is built of
  // first (plant, area, line, station), then the rest
  const typeNames = useMemo(
    () => assetTypes
      .filter(type => !type.deletedAt && type.role !== 'tooling' && type.key !== 'product')
      .map((type, i) => ({ name: type.name, place: ROLE_ORDER.indexOf(type.role) === -1 ? ROLE_ORDER.length : ROLE_ORDER.indexOf(type.role), i }))
      .sort((a, b) => a.place - b.place || a.i - b.i)
      .map(type => type.name),
    [assetTypes]
  );

  const columns = useMemo(() => [
    { key: 'name', label: t('treeFile.name'), required: true, help: t('treeFile.nameHelp') },
    { key: 'type', label: t('treeFile.type'), required: true, help: t('treeFile.typeHelp', { types: typeNames.join(', ') }) },
    { key: 'under', label: t('treeFile.under'), help: t('treeFile.underHelp') },
    { key: 'order', label: t('treeFile.order'), help: t('treeFile.orderHelp') },
    { key: 'description', label: t('treeFile.description'), help: t('treeFile.descriptionHelp') }
  ], [t, typeNames]);

  // An example with this plant's types: a plant, an area in it, a line in the area, a station on the line
  const exampleRows = useMemo(() => {
    const typeOf = (role, fallback) => assetTypes.find(type => type.role === role && !type.deletedAt)?.name || fallback;
    const plant = t('treeFile.example.plant');
    const area = t('treeFile.example.area');
    const line = t('treeFile.example.line');
    return [
      columns.map(column => column.label),
      [plant, typeOf('plant', 'Plant'), '', '', ''],
      [area, typeOf('area', 'Area'), plant, '1', ''],
      [line, typeOf('line', 'Line'), area, '1', ''],
      [t('treeFile.example.station'), typeOf('station', 'Production Machine'), `${area} > ${line}`, '1', t('treeFile.example.stationNote')]
    ];
  }, [assetTypes, columns, t]);

  // The server answers each row with what it would do; a refusal comes with a reason to say in words
  const send = useCallback(check => async (rows) => {
    const { data } = await api.assetTree.importRows(rows, check);
    return {
      ...data,
      rows: data.rows.map(row => ({
        ...row,
        message: row.reason ? t(`treeFile.reasons.${row.reason}`, { ...row.values, defaultValue: t('treeFile.reasons.COULD_NOT_SAVE') }) : ''
      }))
    };
  }, [t]);
  const check = useMemo(() => send(true), [send]);
  const bringIn = useMemo(() => send(false), [send]);

  return (
    <ImportFromFile
      isOpen={isOpen}
      onClose={onClose}
      title={t('treeFile.title')}
      intro={t('treeFile.intro')}
      columns={columns}
      exampleRows={exampleRows}
      exampleName={t('treeFile.exampleName')}
      check={check}
      bringIn={bringIn}
      onDone={onDone}
    />
  );
}

TreeFromFile.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  assetTypes: PropTypes.array.isRequired,
  // After rows were brought in
  onDone: PropTypes.func.isRequired
};

export default TreeFromFile;
