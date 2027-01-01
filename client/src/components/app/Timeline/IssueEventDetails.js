// client/src/components/app/Timeline/IssueEventDetails.js
// What opens when an issue entry on the Line Timeline is clicked:
// the problem, where and when it was reported, and how it was fixed, with a link that
// opens the line's window on the board.

// 1. React and React hooks
import React, { useEffect } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

// 4. Icons
import { X } from 'lucide-react';

// 5. API and utilities
import { formatDate } from '../../../i18n/format';
import { localLabel, fixInLanguage } from '../../../i18n/names';

// 6. Custom hooks
import { useProblemName, usePlantTerms, useLanguage } from '../../../hooks';

// 7. Common components
import { ModalBackground, ModalContent, ModalHeader, ModalTitle, CloseButton } from '../common/Modal/Modal';

const Content = styled(ModalContent)`
  max-width: 520px;
`;

const Body = styled.dl`
  display: grid;
  grid-template-columns: auto 1fr;
  gap: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[4]};
  margin: 0;
  padding: ${({ theme }) => theme.spacing[2]} 0 ${({ theme }) => theme.spacing[4]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};

  dt {
    color: ${({ theme }) => theme.colors.neutral.text.secondary};
  }

  dd {
    margin: 0;
    color: ${({ theme }) => theme.colors.neutral.text.primary};
  }
`;

const LineLink = styled(Link)`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.primary.text};
`;


/** @param {{ event: Object|null, onClose: Function }} props - event: an issue entry; null closes it */
function IssueEventDetails({ event, onClose }) {
  const { t } = useTranslation('reports');
  const problemName = useProblemName();
  const terms = usePlantTerms();
  const { language } = useLanguage();
  useEffect(() => {
    if (!event) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [event, onClose]);

  if (!event) return null;
  const meta = event.metadata || {};
  const problem = problemName(meta.problem || event.description);
  const fix = fixInLanguage(meta.fix, language);
  const rows = [
    ['where', [localLabel(meta.lineName, meta.lineNames, language), meta.station && localLabel(meta.station, meta.stationNames, language)].filter(Boolean).join(' · ')],
    ['when', formatDate(event.timestamp, 'dateTime')],
    ['status', fix ? t('issues:statuses.resolved') : (meta.status && t(`issues:statuses.${meta.status}`, { defaultValue: meta.status })) || null],
    ['fixedBy', fix?.fixedBy?.join(', ')],
    ['fixedAt', fix?.resolvedAt ? formatDate(fix.resolvedAt, 'dateTime') : null],
    ['rootCause', fix?.rootCause],
    ['actions', fix?.actions?.join(', ')],
    ['details', fix?.details]
  ].filter(([, value]) => value);

  return (
    <ModalBackground onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <Content role="dialog" aria-label={problem} onClick={e => e.stopPropagation()}>
        <ModalHeader>
          <ModalTitle>{problem}</ModalTitle>
          <CloseButton onClick={onClose} aria-label={t('timeline.close')}><X size={20} /></CloseButton>
        </ModalHeader>
        <Body>
          {rows.map(([name, value]) => (
            <React.Fragment key={name}>
              <dt>{t(`timeline.details.${name}`)}</dt>
              <dd>{value}</dd>
            </React.Fragment>
          ))}
        </Body>
        {meta.lineId && (
          <LineLink to={`/dashboard?line=${meta.lineId}`}>{t('timeline.openOnBoard', { line: localLabel(meta.lineName, meta.lineNames, language) || terms.lower.line })}</LineLink>
        )}
      </Content>
    </ModalBackground>
  );
}

IssueEventDetails.propTypes = {
  event: PropTypes.shape({
    timestamp: PropTypes.string,
    description: PropTypes.string,
    metadata: PropTypes.object
  }),
  onClose: PropTypes.func.isRequired
};

export default IssueEventDetails;
