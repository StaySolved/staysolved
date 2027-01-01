// client/src/components/app/HeldStrip.js
// What the signed-in person sent while the network was down (utils/outbox.js), at the top of
// every page until it reaches the server: plainly "not sent", with each thing, when it was
// made, and why the server refused one. It is sent by itself (hooks/useOutbox.js).

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { formatDate } from '../../i18n/format';

// 6. Custom hooks
import { useOutbox } from '../../hooks/useOutbox';

// 7. Common components
import { Button, ButtonGroup, MessageBanner, useConfirm } from './common';

const Strip = styled.div`
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]} 0;
`;

const List = styled.ul`
  margin: ${({ theme }) => `${theme.spacing[2]} 0`};
  padding-left: ${({ theme }) => theme.spacing[5]};
`;

function HeldStrip({ user }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { held, sendNow, remove, sending } = useOutbox(user?.id);
  if (!held.length) return null;

  const removeOne = async (item) => {
    if (!await confirm({ title: t('held.remove'), message: t('held.removeAsk', { title: item.title }), variant: 'danger', confirmText: t('held.remove') })) return;
    remove(item.key);
  };

  return (
    <Strip data-testid="held">
      <MessageBanner $variant="warning" role="status">
        <strong>{t('held.notSent', { count: held.length })}</strong> {t('held.help')}
        <List>
          {held.map(item => (
            <li key={item.key} data-held={item.key}>
              {item.title} ({formatDate(item.at, 'time')})
              {item.photosLeft ? ` ${t('held.photosLeft')}` : ''}
              {item.state === 'refused' ? ` ${t('held.refused', { why: item.why || t('held.noReason') })}` : ''}
              {' '}
              <Button type="button" $variant="ghost" $size="sm" onClick={() => removeOne(item)}>{t('held.remove')}</Button>
            </li>
          ))}
        </List>
        <ButtonGroup>
          <Button type="button" $size="sm" disabled={sending} onClick={sendNow}>{t('held.sendNow')}</Button>
        </ButtonGroup>
      </MessageBanner>
    </Strip>
  );
}

HeldStrip.propTypes = {
  user: PropTypes.object
};

export default HeldStrip;
