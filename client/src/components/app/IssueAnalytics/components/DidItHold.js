// client/src/components/app/IssueAnalytics/components/DidItHold.js
// Under the root-cause chart: of each cause's fixes, how many had the same problem back on
// the same line within a week. A cause can be fixed correctly every time and still come
// back (a worn guide replaced again and again): the bar says how often it was fixed, this
// says whether the fixes hold. The server counts it by the rule "Seen before" uses, and a
// fix too new to judge is said to be that, never that it held. Above the causes, the share
// that held of all the fixes old enough: the one on the plant's numbers.

// 1. React and React hooks
import React from 'react';
import { useTranslation } from 'react-i18next';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';

// 6. Custom hooks
import { usePlantTerms } from '../../../../hooks';

// 7. Common components
import { SecondaryText } from '../../common';

// 10. Local constants/config
import { heldSays } from '../config/issueAnalyticsConfig';

// The causes listed before "and N more"
const ROWS_SHOWN = 6;
// From this share of fixes coming back, the count shows as a problem and not a caution
const MOSTLY = 0.5;

const Section = styled.section`
  margin-top: ${({ theme }) => theme.spacing[4]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};

  h4 {
    margin: 0 0 ${({ theme }) => theme.spacing[1]};
    font-size: ${({ theme }) => theme.typography.fontSizes.base};
    color: ${({ theme }) => theme.colors.neutral.text.primary};
  }
`;

const Rows = styled.ul`
  list-style: none;
  margin: ${({ theme }) => theme.spacing[2]} 0 0;
  padding: 0;
`;

const Row = styled.li`
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

// The whole row opens the fixes behind it, as its bar does
const RowButton = styled.button`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  width: 100%;
  min-height: 44px;
  padding: ${({ theme }) => `${theme.spacing[2]} 0`};
  border: 0;
  background: none;
  font: inherit;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  text-align: left;
  cursor: pointer;
  overflow-wrap: anywhere;

  &:hover span:first-child,
  &:focus-visible span:first-child {
    text-decoration: underline;
  }
`;

// How many came back, as a sentence with a dot in the state's colour (the words carry the
// meaning; the dot only helps the eye down the list)
const Held = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  color: ${({ theme, $state }) => (['held', 'tooNew'].includes($state) ? theme.colors.neutral.text.secondary : theme.colors.neutral.text.primary)};
  font-weight: ${({ theme, $state }) => (['held', 'tooNew'].includes($state) ? theme.typography.fontWeights.regular : theme.typography.fontWeights.semibold)};

  &::before {
    content: '';
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: ${({ theme, $state }) => ({ mostly: theme.colors.status.error, some: theme.colors.status.warning, held: theme.colors.status.success, tooNew: theme.colors.neutral.border.dark }[$state])};
  }
`;

/** What a row's dot says: of its fixes that can be judged, did most come back, some, or none? */
const stateOf = ({ count, cameBackWithinWeek: cameBack = 0, tooNewToJudge: tooNew = 0 }) => {
  if (cameBack > 0) return cameBack / (count - tooNew) >= MOSTLY ? 'mostly' : 'some';
  return tooNew === count ? 'tooNew' : 'held';
};

/**
 * @param {Object[]} rows - the root-cause chart's rows: { key, label, count, cameBackWithinWeek, tooNewToJudge }
 * @param {{ pct: number|null, judged: number, newer: number }} [held] - the share that held, of the
 *   fixes old enough to judge, over every cause
 * @param {number} days - the plant's days within which a return counts (the rule cameBackDays)
 * @param {Function} onOpen - opens the issues and fixes behind one row
 */
function DidItHold({ rows, held = null, days = 7, onOpen }) {
  const { t } = useTranslation('analytics');
  const terms = usePlantTerms();
  const fixed = rows.filter(row => row.count > 0);
  if (!fixed.length) return null;

  // What didn't hold comes first; among those, the most often
  const ordered = [...fixed].sort((a, b) => (b.cameBackWithinWeek || 0) - (a.cameBackWithinWeek || 0) || b.count - a.count);
  const shown = ordered.slice(0, ROWS_SHOWN);

  return (
    <Section aria-label={t('issues.didItHold')}>
      <h4>{t('issues.didItHold')}</h4>
      <SecondaryText>{t('issues.didItHoldIntro', { line: terms.lower.line, days })}</SecondaryText>
      {held && (
        <SecondaryText as="p" data-testid="held-share">
          {held.judged > 0
            ? [t('issues.heldShare', { count: held.judged, pct: held.pct, days }), held.newer > 0 && t('issues.heldNewer', { count: held.newer })].filter(Boolean).join(' ')
            : t('issues.heldNone', { days })}
        </SecondaryText>
      )}
      <Rows>
        {shown.map(row => (
          <Row key={row.key}>
            <RowButton type="button" onClick={() => onOpen(row)}>
              <span>{row.label}</span>
              <Held $state={stateOf(row)}>
                {heldSays(t, { count: row.count, cameBack: row.cameBackWithinWeek, tooNew: row.tooNewToJudge, days })}
              </Held>
            </RowButton>
          </Row>
        ))}
      </Rows>
      {ordered.length > ROWS_SHOWN && <SecondaryText>{t('issues.didItHoldMore', { count: ordered.length - ROWS_SHOWN })}</SecondaryText>}
    </Section>
  );
}

DidItHold.propTypes = {
  rows: PropTypes.arrayOf(PropTypes.shape({
    key: PropTypes.string.isRequired,
    label: PropTypes.string.isRequired,
    count: PropTypes.number.isRequired,
    cameBackWithinWeek: PropTypes.number,
    tooNewToJudge: PropTypes.number
  })).isRequired,
  held: PropTypes.shape({ pct: PropTypes.number, judged: PropTypes.number, newer: PropTypes.number }),
  days: PropTypes.number,
  onOpen: PropTypes.func.isRequired
};

export default DidItHold;
