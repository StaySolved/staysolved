// client/src/components/app/common/Issues/SeenBefore.js
// "Seen before": how an open issue's problem was fixed before on the same line, from the
// same data as Merlin's past fixes (GET /api/lines/:id/issues/:id/seen-before). Shown on
// an open issue in the line window, and at the top of the resolve form with "Use this fix",
// which fills in the root cause and actions of the fix that held best (never the
// most frequent one when it kept coming back). Hidden under two past fixes.

// 1. React and React hooks
import React from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { localLabel } from '../../../../i18n/names';
import { formatDay } from '../../../../i18n/format';

// 6. Custom hooks
import { useSeenBefore, useLanguage } from '../../../../hooks';

// 7. Common components
import Button from '../Button/Button';

const Box = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
  margin-top: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[3]} 14px;
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  background: ${({ theme }) => theme.colors.site.navyTint};
`;

const Tag = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.colors.site.orangeText};
`;

const Finding = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme }) => theme.colors.primary.text};
`;

const Usual = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.site.body};
`;

const UseRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-top: ${({ theme }) => theme.spacing[2]};
`;

/**
 * The box itself, from the seen-before data.
 * @param {Object} props
 * @param {Object|null} props.data - from useSeenBefore; nothing shows without it
 * @param {Function} [props.onUseFix] - shows "Use this fix"; called with the data
 */
export function SeenBefore({ data, onUseFix }) {
  const { t } = useTranslation('issues');
  const { language } = useLanguage();
  if (!data) return null;
  const { total, topCause, bestFix, didNotHold } = data;
  // The plant's names in the person's language where it gave them
  const lineName = localLabel(data.lineName, data.lineNames, language);
  const says = (fix) => {
    const actions = fix.actionLabels.map((name, i) => localLabel(name, fix.actionNames?.[i], language));
    return actions.length > 0 ? actions.join(', ') : localLabel(fix.rootCauseLabel, fix.rootCauseNames, language);
  };
  // The fix that held is named and offered to copy only once it is proven (settled twice
  // and held); one that held the one time it was tried is said, too soon to call it; with
  // nothing held, what was tried most. Its cause is said first: it is often not the cause of
  // most of the past reports, and the fix is no guess at what is wrong today
  const proven = Boolean(bestFix.proven);
  const fixSays = { fix: says(bestFix), cause: localLabel(bestFix.rootCauseLabel || bestFix.rootCause, bestFix.rootCauseNames, language), day: formatDay(bestFix.lastFixed, 'shortDate') };
  const usual = proven ? 'seenBefore.bestFix' : bestFix.held > 0 ? 'seenBefore.heldOnce' : 'seenBefore.nothingHeld';
  return (
    <Box role="note" aria-label={t('seenBefore.label')}>
      <Tag>{t('seenBefore.label')}</Tag>
      <Finding>{t('seenBefore.finding', { total, line: lineName, times: topCause.times, cause: localLabel(topCause.label, topCause.names, language) })}</Finding>
      <Usual>{t(usual, fixSays)}</Usual>
      {didNotHold && (
        <Usual>{t('seenBefore.didNotHold', { fix: says(didNotHold), count: didNotHold.times, cameBack: didNotHold.cameBack })}</Usual>
      )}
      {onUseFix && proven && (
        <UseRow>
          <Button type="button" $size="sm" onClick={() => onUseFix(data)}>{t('seenBefore.useFix')}</Button>
          <Usual as="span">{t('seenBefore.then')}</Usual>
        </UseRow>
      )}
    </Box>
  );
}

SeenBefore.propTypes = {
  data: PropTypes.shape({
    total: PropTypes.number.isRequired,
    lineName: PropTypes.string,
    lineNames: PropTypes.objectOf(PropTypes.string),
    topCause: PropTypes.shape({ label: PropTypes.string, names: PropTypes.objectOf(PropTypes.string), times: PropTypes.number }).isRequired,
    bestFix: PropTypes.shape({
      rootCause: PropTypes.string,
      rootCauseLabel: PropTypes.string,
      rootCauseNames: PropTypes.objectOf(PropTypes.string),
      actionLabels: PropTypes.arrayOf(PropTypes.string),
      held: PropTypes.number,
      proven: PropTypes.bool,
      lastFixed: PropTypes.string
    }).isRequired,
    didNotHold: PropTypes.shape({
      actionLabels: PropTypes.arrayOf(PropTypes.string),
      times: PropTypes.number,
      cameBack: PropTypes.number
    })
  }),
  onUseFix: PropTypes.func
};

const Against = styled.ul`
  margin: ${({ theme }) => `${theme.spacing[1]} 0 0`};
  padding-left: ${({ theme }) => theme.spacing[5]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.site.body};
`;

/**
 * What is open against the problem on its line (a temporary fix, an action, a PM suggestion),
 * each with who owns it, or nobody. Nothing shows where nothing is open.
 * @param {Object[]} props.items - from useSeenBefore's openAgainst
 */
export function OpenAgainst({ items }) {
  const { t } = useTranslation('issues');
  const { language } = useLanguage();
  if (!items?.length) return null;
  const owner = item => t('seenBefore.owner', { name: item.owner || t('seenBefore.nobody') });
  const says = (item) => {
    if (item.kind === 'temporary') return t(item.what ? 'seenBefore.againstTemporaryNeeds' : 'seenBefore.againstTemporary', { date: formatDay(item.since, 'shortDate'), by: (item.by || []).join(', '), needs: item.what.trim().replace(/[.\s]+$/, '') });
    if (item.kind === 'action') return t(item.due && /^\d{4}-\d{2}-\d{2}$/.test(item.due) ? 'seenBefore.againstActionDue' : 'seenBefore.againstAction', { what: item.what, due: item.due && /^\d{4}-\d{2}-\d{2}$/.test(item.due) ? formatDay(item.due, 'shortDate') : item.due }) + (item.parked ? ` ${t('seenBefore.parked')}` : '');
    return t('seenBefore.againstPm', { cause: localLabel(item.what, item.names, language), count: item.times });
  };
  return (
    <Box role="note" aria-label={t('seenBefore.openAgainst')} data-testid="open-against">
      <Tag>{t('seenBefore.openAgainst')}</Tag>
      <Against>
        {items.map((item, index) => (
          <li key={`${item.kind}-${index}`} data-against={item.kind}>
            {item.kind === 'problem_solving' && <><Link to={`/problem-solving/${item.item}`}>{t('problemSolving:offer.opened', { number: item.what })}</Link> {owner(item)}</>}
            {item.kind === 'problem_solving_offer' && (
              <>{t('problemSolving:offer.says', { count: item.times, days: item.days })} <Link to={`/problem-solving?problem=${item.problem}&line=${item.line}`}>{t('problemSolving:offer.open')}</Link></>
            )}
            {!item.kind.startsWith('problem_solving') && <>{says(item)} {owner(item)}</>}
          </li>
        ))}
      </Against>
    </Box>
  );
}

OpenAgainst.propTypes = {
  items: PropTypes.arrayOf(PropTypes.shape({ kind: PropTypes.string.isRequired, what: PropTypes.string, owner: PropTypes.string }))
};

/** The box for one issue, fetching its data (the line window's open issues), and what is open against its problem */
export function SeenBeforeForIssue({ lineId, issueId }) {
  const { seenBefore, openAgainst } = useSeenBefore(lineId, issueId);
  return (
    <>
      <SeenBefore data={seenBefore} />
      <OpenAgainst items={openAgainst} />
    </>
  );
}

SeenBeforeForIssue.propTypes = {
  lineId: PropTypes.string.isRequired,
  issueId: PropTypes.string.isRequired
};

export default SeenBefore;
