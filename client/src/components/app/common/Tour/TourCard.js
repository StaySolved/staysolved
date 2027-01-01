// client/src/components/app/common/Tour/TourCard.js
// The card of a guided tour and the ring it draws around what a stop talks about. Used by
// the demo's tour (Demo/DemoTour.js) and the first-use tour (Tour/AppTour.js). The card
// sits in a corner (a sheet across the bottom on phones) and is not modal: the page stays
// usable while it shows. Where it sits, and where the ring goes, comes from useTourTarget.
// A tour fills the card with TourTitle, TourText and, where it has them, TourQuote and
// TourOpens. The look is the public site's (theme.site and theme.colors.site), in both themes.

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
// The card's fonts, served from this site (also loaded by the public pages)
import '@fontsource/barlow/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';

// 4. Icons
import { X } from 'lucide-react';

// A long tour says "Stop 9 of 16" and leaves the dots out: they wouldn't fit the card
const MAX_DOTS = 8;

// ==================== STYLED COMPONENTS ====================

const Card = styled.div`
  position: fixed;
  ${({ $raised, $raisedTop }) => ($raised ? `top: ${$raisedTop}px;` : 'bottom: 36px;')}
  ${({ $side }) => ($side === 'left' ? 'left: 40px;' : 'right: 40px;')}
  z-index: ${({ theme }) => theme.zIndex.popover};
  width: 410px;
  max-width: calc(100vw - 32px);
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 22px;
  border-radius: ${({ theme }) => theme.site.radius.panel};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  box-shadow: ${({ theme }) => theme.site.tourShadow};
  font-family: ${({ theme }) => theme.typography.fontFamily.siteBody};
  color: ${({ theme }) => theme.colors.site.ink};
  line-height: normal;

  /* Phones: a sheet across the bottom */
  @media (max-width: ${({ theme }) => theme.site.phoneMax}) {
    top: auto;
    left: ${({ theme }) => theme.site.gutterPhone};
    right: ${({ theme }) => theme.site.gutterPhone};
    bottom: ${({ theme }) => theme.site.gutterPhone};
    width: auto;
    max-width: none;
    padding: 18px;
  }

  button:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.secondary.main};
    outline-offset: 2px;
  }
`;

const Head = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const Where = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  font-size: ${({ theme }) => theme.site.fontSizes.label};

  p {
    margin: 0;
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
    color: ${({ theme }) => theme.colors.site.muted};
  }

  p:first-child {
    font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
    letter-spacing: 0.06em;
    color: ${({ theme }) => theme.colors.site.orangeText};
  }
`;

const Dots = styled.div`
  display: flex;
  gap: 6px;
`;

const Dot = styled.span`
  width: ${({ $on }) => ($on ? '18px' : '8px')};
  height: 8px;
  border-radius: 4px;
  background: ${({ theme, $on }) => ($on ? theme.colors.secondary.main : theme.colors.site.chipBorder)};
`;

const Close = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: ${({ theme }) => theme.colors.site.muted};
  cursor: pointer;
`;

export const TourTitle = styled.h2`
  margin: 0;
  font-family: ${({ theme }) => theme.typography.fontFamily.siteHeading};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  font-size: ${({ theme }) => theme.site.fontSizes.tourTitle};
  line-height: 1.12;
  color: ${({ theme }) => theme.colors.primary.text};
`;

export const TourText = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.site.fontSizes.small};
  line-height: ${({ theme }) => theme.site.lineHeights.body};
  color: ${({ theme }) => theme.colors.site.body};
`;

export const TourQuote = styled.figure`
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 14px 16px;
  border-radius: ${({ theme }) => theme.site.radius.button};
  background: ${({ theme }) => theme.colors.site.surface};

  blockquote {
    margin: 0;
    font-size: ${({ theme }) => theme.site.fontSizes.small};
    line-height: 1.5;
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
    color: ${({ theme }) => theme.colors.primary.text};
  }

  figcaption {
    font-size: ${({ theme }) => theme.site.fontSizes.label};
    color: ${({ theme }) => theme.colors.site.muted};
  }
`;

export const TourOpens = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.site.fontSizes.label};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.site.muted};
`;

const Buttons = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  padding-top: 4px;
`;

const Back = styled.button`
  min-height: ${({ theme }) => theme.site.control.header};
  padding: 0 ${({ theme }) => theme.spacing[4]};
  border: 1px solid ${({ theme }) => theme.colors.site.chipBorder};
  border-radius: ${({ theme }) => theme.site.radius.button};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  color: ${({ theme }) => theme.colors.primary.text};
  font-family: inherit;
  font-size: ${({ theme }) => theme.site.fontSizes.small};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  cursor: pointer;

  &:disabled {
    cursor: default;
    color: ${({ theme }) => theme.colors.site.disabled};
    border-color: ${({ theme }) => theme.colors.site.line};
  }
`;

const Next = styled.button`
  min-height: ${({ theme }) => theme.site.control.header};
  padding: 0 20px;
  border: 0;
  border-radius: ${({ theme }) => theme.site.radius.button};
  background: ${({ theme }) => theme.colors.secondary.main};
  color: ${({ theme }) => theme.colors.primary.text};
  font-family: inherit;
  font-size: ${({ theme }) => theme.site.fontSizes.small};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.colors.secondary.light};
  }
`;

const Ring = styled.div`
  position: fixed;
  z-index: ${({ theme }) => theme.zIndex.popover - 1};
  border: 3px solid ${({ theme }) => theme.colors.secondary.main};
  border-radius: 14px;
  pointer-events: none;
`;

// ==================== COMPONENT ====================

/**
 * @param {Object} props
 * @param {string} props.label - what the tour is, for screen readers
 * @param {number} props.index - the stop showing, from 0
 * @param {number} props.total - how many stops; 0 for a card that is not a stop (an offer)
 * @param {{ rect, side, raised, cardRef }} props.place - from useTourTarget
 * @param {number} props.raisedTop - where a raised card sits, under the bars at the top
 * @param {Function} props.onClose
 * @param {Function} [props.onBack] - without it there is no Back button
 * @param {string} [props.backLabel] - "Back" unless given
 * @param {Function} props.onNext
 * @param {string} props.nextLabel
 */
function TourCard({ label, index = 0, total = 0, place, raisedTop, onClose, onBack = null, backLabel = '', onNext, nextLabel, children }) {
  const { t } = useTranslation('nav');
  const { rect, side, raised, cardRef } = place;

  return (
    <>
      {rect && (
        <Ring
          aria-hidden="true"
          style={{ top: rect.top - 9, left: rect.left - 9, width: rect.width + 18, height: rect.height + 18 }}
        />
      )}
      <Card ref={cardRef} role="dialog" aria-label={label} $side={side} $raised={raised} $raisedTop={raisedTop}>
        <Head>
          <Where>
            <p>{t('tour.label')}</p>
            {total > 0 && <p>{t('tour.stop', { number: index + 1, total })}</p>}
            {total > 0 && total <= MAX_DOTS && (
              <Dots aria-hidden="true">
                {Array.from({ length: total }, (unused, i) => <Dot key={i} $on={i === index} />)}
              </Dots>
            )}
          </Where>
          <Close type="button" aria-label={t('tour.close')} onClick={onClose}><X size={18} strokeWidth={2.2} aria-hidden="true" /></Close>
        </Head>
        {children}
        <Buttons>
          {onBack
            ? <Back type="button" disabled={total > 0 && index === 0} onClick={onBack}>{backLabel || t('tour.back')}</Back>
            : <span />}
          <Next type="button" onClick={onNext}>{nextLabel}</Next>
        </Buttons>
      </Card>
    </>
  );
}

TourCard.propTypes = {
  label: PropTypes.string.isRequired,
  index: PropTypes.number,
  total: PropTypes.number,
  place: PropTypes.shape({ rect: PropTypes.object, side: PropTypes.string, raised: PropTypes.bool, cardRef: PropTypes.object }).isRequired,
  raisedTop: PropTypes.number.isRequired,
  onClose: PropTypes.func.isRequired,
  onBack: PropTypes.func,
  backLabel: PropTypes.string,
  onNext: PropTypes.func.isRequired,
  nextLabel: PropTypes.string.isRequired,
  children: PropTypes.node
};

export default TourCard;
