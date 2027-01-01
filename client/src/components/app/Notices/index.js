// client/src/components/app/Notices/index.js
// "What I was told", from the user menu: the notices the plant's rules sent this person in
// the app (the server's services/tellService.js), newest first, each leading to where it
// happened. Opening the page counts as having read them; what was new is still marked for
// this visit. The person says here whether they are told in the app and by email.

// 1. React and React hooks
import React, { useEffect, useRef, useState } from 'react';

// 2. React Router
import { Link } from 'react-router-dom';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { formatDate } from '../../../i18n/format';

// 6. Custom hooks
import { useNotices } from '../../../hooks';

// 7. Common components
import { Badge, Content, DashboardSection, EmptyState, FormGroup, InputLabel, LoadingSpinner, PageContainer, PageTitle, SecondaryText, SectionTitle, StatusCard, StatusCardDetail, StatusCardHeader, StatusCardTitle, Switch } from '../common';

function Notices({ user }) {
  const { t } = useTranslation('issues');
  const { notices, unread, loading, markSeen } = useNotices();
  // What was unread when the page opened stays marked while the person reads it
  const fresh = useRef(null);
  if (fresh.current === null && !loading) fresh.current = new Set(notices.filter(notice => !notice.readAt).map(notice => notice._id));
  useEffect(() => { if (!loading && unread > 0) markSeen(); }, [loading, unread, markSeen]);

  const [choice, setChoice] = useState({ app: user?.tell?.app !== false, email: user?.tell?.email !== false });
  const put = async (channel) => {
    const next = { ...choice, [channel]: !choice[channel] };
    setChoice(next);
    const res = await api.tell.choice({ [channel]: next[channel] }).catch(() => null);
    if (res?.data?.tell) setChoice(res.data.tell); else setChoice(choice);
  };

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('notices.title')}</PageTitle>
        {loading ? <LoadingSpinner /> : (
          <DashboardSection data-testid="notices">
            {!notices.length ? <EmptyState titleAs="h2" title={t('notices.none')} message={t('notices.noneHelp')} /> : notices.map(notice => (
              <StatusCard key={notice._id} data-notice={notice._id}>
                <StatusCardHeader>
                  <StatusCardTitle as="h2">{notice.link ? <Link to={notice.link}>{notice.title}</Link> : notice.title}</StatusCardTitle>
                  {fresh.current?.has(notice._id) && <Badge $variant="info">{t('notices.new')}</Badge>}
                </StatusCardHeader>
                <StatusCardDetail>{t(`notices.events.${notice.event.replace('.', '_')}`, { defaultValue: '' })}</StatusCardDetail>
                {notice.body && <StatusCardDetail>{notice.body}</StatusCardDetail>}
                <SecondaryText>{formatDate(notice.at, 'dateTime')}</SecondaryText>
              </StatusCard>
            ))}
          </DashboardSection>
        )}
        <DashboardSection data-testid="notice-choice">
          <SectionTitle>{t('notices.how')}</SectionTitle>
          {['app', 'email'].map(channel => (
            <FormGroup key={channel} data-choice={channel}>
              <InputLabel as="span">{t(channel === 'app' ? 'notices.inApp' : 'notices.byEmail')}</InputLabel>
              <Switch checked={choice[channel]} label={t(channel === 'app' ? 'notices.inApp' : 'notices.byEmail')} onChange={() => put(channel)} />
            </FormGroup>
          ))}
        </DashboardSection>
      </Content>
    </PageContainer>
  );
}

Notices.propTypes = {
  user: PropTypes.object
};

export default Notices;
