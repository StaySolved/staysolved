// client/src/components/app/common/Fields/AnswerList.js
// What a record answered to the plant's own fields, read only: each question as it read
// when it was answered, and the answer in words. Answers to fields since retired are shown
// too: the record still holds them.

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { answerSays } from '../../../../utils/fields';

// 6. Custom hooks
import { useLocalName } from '../../../../hooks/useLocalNames';

// 7. Common components
import { DetailList, DetailRow, DetailLabel, DetailValue } from '../Form/ModalFormComponents';

const Note = styled.span`
  display: block;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const Photo = styled.img`
  max-width: 8rem;
  max-height: 8rem;
  border-radius: ${({ theme }) => theme.borderRadius.base};
`;

/**
 * @param {Object} props
 * @param {Object[]} props.answers - the record's answers
 * @param {Object[]} [props.fields] - the fields as they are today (for their names in the person's language)
 */
function AnswerList({ answers, fields = [] }) {
  const { t } = useTranslation();
  const localName = useLocalName();
  if (!answers?.length) return null;
  const byKey = new Map(fields.map(field => [field.key, field]));
  const order = answer => (byKey.get(answer.field)?.order ?? 1000);
  return (
    <DetailList data-testid="answer-list">
      {[...answers].sort((a, b) => order(a) - order(b)).map((answer) => {
        const field = byKey.get(answer.field);
        return (
          <DetailRow key={answer.field}>
            <DetailLabel>{field && !field.retired ? localName(field, 'name') : answer.name}</DetailLabel>
            <DetailValue>
              {answer.type === 'photo'
                ? <a href={answer.value} target="_blank" rel="noreferrer"><Photo src={answer.value} alt={answer.name} /></a>
                : answerSays(answer, { t, localName, field })}
              {answer.ok === false && <Note data-verdict="fail">{t('fields.stands.fail')}</Note>}
              {answer.warn && <Note data-verdict="warn">{t('fields.stands.warn')}</Note>}
              {answer.note && <Note>{answer.note}</Note>}
              {(answer.tries || []).map((before, index) => (
                <Note key={index} data-try={index}>{t('fields.before', { value: answerSays({ ...answer, ...before, says: undefined }, { t, localName, field }) })}</Note>
              ))}
            </DetailValue>
          </DetailRow>
        );
      })}
    </DetailList>
  );
}

AnswerList.propTypes = {
  answers: PropTypes.arrayOf(PropTypes.object),
  fields: PropTypes.arrayOf(PropTypes.object)
};

export default AnswerList;
