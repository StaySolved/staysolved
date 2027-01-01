// client/src/components/app/LineManagement/components/RetiredLines.js
// The lines the plant has retired, under the list of the ones in use. A retired line is on
// no board and in no list people pick from; what happened on it keeps its name. It can be
// brought back as it was.

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { ArchiveRestore } from 'lucide-react';
import { usePlantTerms, useLocalName } from '../../../../hooks';
import { Badge, Button, SecondaryText } from '../../common';

const Heading = styled.h4`
  margin: ${({ theme }) => `${theme.spacing[4]} 0 ${theme.spacing[2]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const Rows = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
`;

const Row = styled.li`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[3]};

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  }
`;

const Name = styled.span`
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
`;

function RetiredLines({ lines, onBringBack, busy = false }) {
  const { t } = useTranslation('assets');
  const terms = usePlantTerms();
  const localName = useLocalName();
  if (lines.length === 0) return null;

  return (
    <section data-testid="retired-lines">
      <Heading>{t('linePriorityList.retiredHeading', { lines: terms.lines })}</Heading>
      <SecondaryText as="p">{t('linePriorityList.retiredMeans')}</SecondaryText>
      <Rows>
        {lines.map(line => (
          <Row key={line._id}>
            <Name>{localName(line, 'name')}</Name>
            <Badge $variant="neutral">{t('linePriorityList.retiredTag')}</Badge>
            <Button type="button" $size="sm" $variant="secondary" onClick={() => onBringBack(line)} disabled={busy}>
              <ArchiveRestore size={16} />
              {t('linePriorityList.bringBack')}
            </Button>
          </Row>
        ))}
      </Rows>
    </section>
  );
}

RetiredLines.propTypes = {
  lines: PropTypes.arrayOf(PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired
  })).isRequired,
  onBringBack: PropTypes.func.isRequired,
  busy: PropTypes.bool
};

export default RetiredLines;
