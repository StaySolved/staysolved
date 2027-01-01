// client/src/components/app/AboutModal.js
// About this app, from the user menu: the version, whose copyright it is, that it is free
// software under the AGPL-3.0 with no warranty (with a link to the licence's own text), where
// its source is, and the licences of the software the browser app includes. The source link
// comes from the server: this project's repository, or, where a plant changed the code, its
// own copy (GITHUB_URL on the server), because under the AGPL it offers the changed source to
// the people who use it.

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';

// 5. API and utilities
import { APP_NAME } from '../../constants/app';

// 6. Custom hooks
import { usePlantSettings } from './context/PlantSettingsContext';

// 8. Components
import Modal from './common/Modal/Modal';

// The copyright line of the NOTICE file, the same in every language
export const COPYRIGHT = 'Copyright (C) 2026 Ishan Doshi';
// The licence's short name, which the sentence about it holds in every language: it opens
// the licence's own text
const LICENCE = 'AGPL-3.0';
const LICENCE_URL = 'https://www.gnu.org/licenses/agpl-3.0.html';

const Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.neutral.text.primary};

  p {
    margin: 0;
  }

  a {
    color: ${({ theme }) => theme.colors.primary.text};
    text-decoration: underline;
  }
`;

function AboutModal({ onClose }) {
  const { t } = useTranslation('nav');
  const { about } = usePlantSettings();
  const [before, after] = t('about.licence', { app: APP_NAME }).split(LICENCE);
  return (
    <Modal.Background onClick={onClose}>
      <Modal.Content onClick={e => e.stopPropagation()}>
        <Modal.Header>
          <Modal.Title>{t('about.title', { app: APP_NAME })}</Modal.Title>
          <Modal.CloseButton onClick={onClose}>×</Modal.CloseButton>
        </Modal.Header>
        <Body>
          {about?.version && <p>{t('about.version', { version: about.version })}</p>}
          <p>{COPYRIGHT}</p>
          <p>{before}<a href={LICENCE_URL} target="_blank" rel="noopener noreferrer">{LICENCE}</a>{after}</p>
          {about?.sourceUrl && (
            <p><a href={about.sourceUrl} target="_blank" rel="noopener noreferrer">{t('about.source')}</a></p>
          )}
          <p><a href="/third-party-notices.txt" target="_blank" rel="noopener noreferrer">{t('about.notices')}</a></p>
        </Body>
      </Modal.Content>
    </Modal.Background>
  );
}

AboutModal.propTypes = {
  onClose: PropTypes.func.isRequired
};

export default AboutModal;
