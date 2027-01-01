// client/src/components/app/BelongsToField.js
// What a problem belongs to, asked when an issue is resolved or set aside for a long-term
// fix (never when it is reported), and when a fix is corrected. A problem belongs to its
// line unless a person says otherwise: one of the line's stations, a tooling or a product
// that was in the line, one of the plant's own choices (the material), or something else in
// the plant, picked from its tree. Where a line has none of these set up, nothing is asked.

import React, { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import { api } from '../../utils/apiClient';
import { usePlantTerms, useLocalName } from '../../hooks';
import { flattenTree } from './AssetTree/shared/assetTreeUtils';
import { FormGroup, HelperText, InputLabel, Select } from './common';

const NOTHING = { stations: [], toolings: [], products: [], others: [] };
// "Something else in the plant": the thing is then picked from the tree
const ELSEWHERE = 'asset';

/** What an issue says it belongs to, as the form holds it: { kind, id }; the line by default */
export const belongsToOf = issue => (issue?.belongsTo?.kind
  ? { kind: issue.belongsTo.kind, id: String(issue.belongsTo.item || '') }
  : { kind: 'line', id: '' });

/** Whether a form's answer differs from what the issue says now (only then is it sent) */
export const belongsToChanged = (issue, value) => {
  const was = belongsToOf(issue);
  return was.kind !== value.kind || was.id !== value.id;
};

/** What a request carries for it: belongsToKind and, where it is not the line, belongsToId */
export const belongsToFields = value => (value
  ? { belongsToKind: value.kind, ...(value.kind !== 'line' && { belongsToId: value.id }) }
  : {});

function BelongsToField({ lineId, issueId = null, value, onChange, disabled = false }) {
  const { t } = useTranslation('issues');
  const terms = usePlantTerms();
  const localName = useLocalName();
  const [state, setState] = useState({ offered: NOTHING, loaded: false, tree: null });

  useEffect(() => {
    if (!lineId) return undefined;
    let cancelled = false;
    api.belongsTo.forLine(lineId, issueId)
      .then((res) => { if (!cancelled) setState(prev => ({ ...prev, offered: { ...NOTHING, ...res.data }, loaded: true })); })
      // The form works without it: the issue then stays its line's
      .catch(() => { if (!cancelled) setState(prev => ({ ...prev, loaded: true })); });
    return () => { cancelled = true; };
  }, [lineId, issueId]);

  // The plant's tree, read the first time "something else" is picked (or already is the answer)
  const elsewhere = value.kind === ELSEWHERE;
  useEffect(() => {
    if (!elsewhere || state.tree) return undefined;
    let cancelled = false;
    api.assetTree.getTree()
      .then((res) => { if (!cancelled) setState(prev => ({ ...prev, tree: flattenTree(res.data?.tree || res.data || []) })); })
      .catch(() => { if (!cancelled) setState(prev => ({ ...prev, tree: [] })); });
    return () => { cancelled = true; };
  }, [elsewhere, state.tree]);

  const { stations, toolings, products, others } = state.offered;
  const groups = [
    ['station', t('belongsTo.stations'), stations],
    ['tooling', terms.toolings, toolings],
    ['product', terms.products, products],
    ['other', t('belongsTo.others'), others]
  ].filter(([, , items]) => items.length > 0);

  // A line with nothing set up is asked nothing; an answer already given is still shown
  if (!state.loaded || (groups.length === 0 && value.kind === 'line')) return null;

  const pick = (encoded) => {
    const [kind, id = ''] = encoded.split(':');
    onChange({ kind, id });
  };
  // An answer that is no longer among what is offered (a tooling that left the line) is kept as it is
  const known = value.kind === 'line' || elsewhere || groups.some(([kind, , items]) => kind === value.kind && items.some(item => String(item._id) === value.id));

  return (
    <FormGroup data-testid="belongs-to">
      <InputLabel htmlFor="belongsTo">{t('belongsTo.label')}</InputLabel>
      <Select id="belongsTo" value={elsewhere ? `${ELSEWHERE}:` : `${value.kind}:${value.id}`} onChange={event => pick(event.target.value)} disabled={disabled}>
        <option value="line:">{t('belongsTo.theLine', { line: terms.lower.line })}</option>
        {!known && <option value={`${value.kind}:${value.id}`}>{t('belongsTo.asSaid')}</option>}
        {groups.map(([kind, label, items]) => (
          <optgroup key={kind} label={label}>
            {items.map(item => <option key={item._id} value={`${kind}:${item._id}`}>{localName(item, 'name')}</option>)}
          </optgroup>
        ))}
        <option value={`${ELSEWHERE}:`}>{t('belongsTo.elsewhere')}</option>
      </Select>
      {elsewhere && (
        <Select
          aria-label={t('belongsTo.pickFromTree')}
          value={value.id}
          onChange={event => onChange({ kind: ELSEWHERE, id: event.target.value })}
          disabled={disabled || !state.tree}
          style={{ marginTop: '8px' }}
        >
          <option value="">{t('belongsTo.pickFromTree')}</option>
          {(state.tree || []).filter(node => String(node._id) !== String(lineId)).map(node => (
            <option key={node._id} value={node._id}>{`${'  '.repeat(node._depth)}${localName(node, 'name')}`}</option>
          ))}
        </Select>
      )}
      <HelperText>{t('belongsTo.help', { line: terms.lower.line })}</HelperText>
    </FormGroup>
  );
}

BelongsToField.propTypes = {
  lineId: PropTypes.string,
  // The issue it is asked for: what was in the line when it was reported is offered
  issueId: PropTypes.string,
  // { kind: 'line' | 'station' | 'tooling' | 'product' | 'asset' | 'other', id }
  value: PropTypes.shape({ kind: PropTypes.string.isRequired, id: PropTypes.string }).isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

export default BelongsToField;
