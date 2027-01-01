// client/src/components/app/common/Modal/DetailListModal.js
// Reusable modal for displaying a list of items with optional notes/details
// Uses existing Modal components and StatusCard list styling

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { ModalBackground, ModalContent, ModalHeader, ModalTitle, CloseButton } from './Modal';
import { StatusCardExpandedList, StatusCardExpandedListItem } from '../ResponsiveData';
import { SecondaryText } from '../DashboardLayout/DashboardLayout';
import i18n from '../../../../i18n';

// Slightly smaller modal for detail lists
const DetailModalContent = styled(ModalContent)`
  max-width: 450px;
`;

// Subtitle under the title
const ModalSubtitle = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

// Container for the list with padding
const ListContainer = styled.div`
  padding: ${({ theme }) => theme.spacing[2]} 0;
`;

// Empty state message
const EmptyMessage = styled.div`
  text-align: center;
  padding: ${({ theme }) => theme.spacing[4]};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  font-style: italic;
`;

/**
 * DetailListModal - Reusable modal for displaying a list of items
 * 
 * @param {boolean} isOpen - Whether modal is visible
 * @param {function} onClose - Callback when modal is closed
 * @param {string} title - Modal title
 * @param {string} subtitle - Optional subtitle (e.g., area name, date)
 * @param {Array} items - Array of items to display
 * @param {function} renderItem - Optional custom render function for each item
 * @param {string} emptyMessage - Message to show when items array is empty
 * @param {string} itemKey - Key to use for item text if items are objects (default: 'description')
 * @param {string} noteKey - Key to use for item notes if items are objects (default: 'notes')
 */
const HeaderEnd = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  flex-shrink: 0;
`;

const DetailListModal = ({
  isOpen,
  onClose,
  title = i18n.t('common:detailListModal.details'),
  subtitle,
  items = [],
  renderItem,
  emptyMessage = i18n.t('common:detailListModal.noItemsToDisplay'),
  itemKey = 'description',
  noteKey = 'notes',
  headerAction = null,
  footer = null
}) => {
  const { t } = useTranslation('common');
  if (!isOpen) return null;

  const handleBackgroundClick = (e) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  return (
    <ModalBackground onClick={handleBackgroundClick}>
      <DetailModalContent onClick={(e) => e.stopPropagation()}>
        <ModalHeader>
          <div>
            <ModalTitle>{title}</ModalTitle>
            {subtitle && <ModalSubtitle>{subtitle}</ModalSubtitle>}
          </div>
          <HeaderEnd>
            {headerAction}
            <CloseButton onClick={onClose} aria-label={t('detailListModal.close')}>
              <X size={20} />
            </CloseButton>
          </HeaderEnd>
        </ModalHeader>

        <ListContainer>
          {items.length > 0 ? (
            <StatusCardExpandedList>
              {items.map((item, idx) => {
                // If custom render function provided, use it
                if (renderItem) {
                  return (
                    <StatusCardExpandedListItem key={item.id || item._id || idx}>
                      {renderItem(item, idx)}
                    </StatusCardExpandedListItem>
                  );
                }

                // Default rendering for string items or objects
                const text = typeof item === 'string' ? item : (item[itemKey] || t('detailListModal.item', { value: idx + 1 }));
                const note = typeof item === 'object' ? item[noteKey] : null;

                return (
                  <StatusCardExpandedListItem key={item.id || item._id || item.taskId || idx}>
                    {text}
                    {note && (
                      <SecondaryText $size="xs" style={{ display: 'block', marginTop: '4px' }}>
                        {t('detailListModal.note', { note })}
                      </SecondaryText>
                    )}
                  </StatusCardExpandedListItem>
                );
              })}
            </StatusCardExpandedList>
          ) : (
            <EmptyMessage>{emptyMessage}</EmptyMessage>
          )}
          {footer}
        </ListContainer>
      </DetailModalContent>
    </ModalBackground>
  );
};

DetailListModal.propTypes = {
  // Shown under the list (what else the record holds)
  footer: PropTypes.node,
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  title: PropTypes.string,
  subtitle: PropTypes.string,
  items: PropTypes.array,
  renderItem: PropTypes.func,
  emptyMessage: PropTypes.string,
  itemKey: PropTypes.string,
  noteKey: PropTypes.string,
  /** A control beside the close button, such as a download */
  headerAction: PropTypes.node
};

export default DetailListModal;
