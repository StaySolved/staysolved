// client/src/components/app/LineDetailsModal/components/MoveReport.js
// A report sent on the wrong line: pick the line it belongs on. It keeps who reported it
// and when, and leaves this line's window.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';

// 6. Custom hooks
import { useLocalName, usePlantTerms } from '../../../../hooks';

// 7. Common components
import { Button, ButtonGroup, FormGroup, InputLabel, Select } from '../../common';

function MoveReport({ issue, lineId, onMove, onCancel }) {
  const { t } = useTranslation('issues');
  const terms = usePlantTerms();
  const localName = useLocalName();
  const [lines, setLines] = useState([]);
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.lines.getAll({ fields: 'basic' })
      .then((res) => { if (!cancelled) setLines((res?.data?.lines || []).filter(line => String(line._id) !== String(lineId))); })
      .catch(() => { if (!cancelled) setLines([]); });
    return () => { cancelled = true; };
  }, [lineId]);

  const move = async () => {
    setBusy(true);
    const done = await onMove(issue, lines.find(line => String(line._id) === to));
    if (!done) setBusy(false);
  };

  return (
    <div data-testid="move-report">
      <FormGroup>
        <InputLabel>{t('move.to', { line: terms.lower.line })}</InputLabel>
        <Select value={to} disabled={busy} onChange={event => setTo(event.target.value)}>
          <option value="">{t('move.pick', { line: terms.lower.line })}</option>
          {lines.map(line => <option key={line._id} value={line._id}>{localName(line, 'name')}</option>)}
        </Select>
      </FormGroup>
      <ButtonGroup>
        <Button type="button" $size="sm" disabled={busy || !to} onClick={move}>{t('move.move')}</Button>
        <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={onCancel}>{t('offIt.cancel')}</Button>
      </ButtonGroup>
    </div>
  );
}

MoveReport.propTypes = {
  issue: PropTypes.object.isRequired,
  // The line it is on now, left out of the list
  lineId: PropTypes.string.isRequired,
  // (issue, line) => true when it went through
  onMove: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired
};

export default MoveReport;
