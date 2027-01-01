// client/src/components/app/DocumentControl/components/AuthoredDocumentViewer.js
// Read-only modal for viewing authored (rich-text) documents created via AuthoredDocumentForm

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import DOMPurify from 'dompurify';
import { X, FileText, BookOpen, Layers, Tag, Calendar, User } from 'lucide-react';
import { usePlantTerms } from '../../../../hooks';
import {
  ModalBackground,
  ModalContent,
  ModalHeader,
  ModalTitle,
  CloseButton,
  Button,
  Badge
} from '../../common';
import { DOCUMENT_CATEGORY_LABELS } from '../../../../utils/assetConstants';
import { REVIEW_STATUS_CONFIG } from '../documentConstants';
import { formatDate } from '../documentUtils';

// ==================== STYLED COMPONENTS ====================

const StyledModalContent = styled(ModalContent)`
  max-width: 650px;
  width: 95vw;
  max-height: 80vh;
  display: flex;
  flex-direction: column;
`;

const ModalBody = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  overflow-y: auto;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
    gap: ${({ theme }) => theme.spacing[3]};
  }
`;

const TitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  flex-wrap: wrap;
`;

const LineNames = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[1]};
  margin-top: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const SectionLabel = styled.h4`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;
`;

const OverviewContent = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  line-height: 1.7;

  p {
    margin: 0 0 ${({ theme }) => theme.spacing[3]} 0;
    &:last-child { margin-bottom: 0; }
  }

  ul, ol {
    margin: 0 0 ${({ theme }) => theme.spacing[3]} 0;
    padding-left: ${({ theme }) => theme.spacing[4]};
  }

  li {
    margin-bottom: ${({ theme }) => theme.spacing[1]};
  }

  img {
    max-width: 100%;
    border-radius: ${({ theme }) => theme.borderRadius.base};
    margin: ${({ theme }) => theme.spacing[2]} 0;
  }
`;

const StepsList = styled.ol`
  list-style: none;
  padding: 0;
  margin: 0;
  counter-reset: step-counter;
`;

const StepItem = styled.li`
  counter-increment: step-counter;
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  padding-left: ${({ theme }) => theme.spacing[10]};
  position: relative;

  &:last-child { margin-bottom: 0; }

  &::before {
    content: counter(step-counter);
    position: absolute;
    left: 0;
    top: 0;
    width: 28px;
    height: 28px;
    background: ${({ theme }) => theme.colors.primary.main};
    color: ${({ theme }) => theme.colors.neutral.white};
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
    font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding-left: ${({ theme }) => theme.spacing[8]};
  }
`;

const StepTitle = styled.h5`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0 0 ${({ theme }) => theme.spacing[1]} 0;
`;

const StepDescription = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  line-height: 1.6;

  p {
    margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;
    &:last-child { margin-bottom: 0; }
  }
`;

const StepScreenshot = styled.figure`
  margin: ${({ theme }) => theme.spacing[2]} 0 0 0;
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  overflow: hidden;

  img {
    width: 100%;
    height: auto;
    display: block;
  }
`;

const ScreenshotCaption = styled.figcaption`
  padding: ${({ theme }) => theme.spacing[1]} ${({ theme }) => theme.spacing[2]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  text-align: center;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const AdditionalContent = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  line-height: 1.7;

  h3, h4, h5 {
    color: ${({ theme }) => theme.colors.neutral.text.primary};
    margin: ${({ theme }) => theme.spacing[3]} 0 ${({ theme }) => theme.spacing[2]} 0;
  }

  p { margin: 0 0 ${({ theme }) => theme.spacing[3]} 0; }

  ul, ol {
    margin: 0 0 ${({ theme }) => theme.spacing[3]} 0;
    padding-left: ${({ theme }) => theme.spacing[4]};
  }

  li { margin-bottom: ${({ theme }) => theme.spacing[1]}; }

  img {
    max-width: 100%;
    border-radius: ${({ theme }) => theme.borderRadius.base};
    margin: ${({ theme }) => theme.spacing[3]} 0;
  }
`;

const TagsList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const ReviewRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  flex-wrap: wrap;
`;

const Divider = styled.hr`
  border: none;
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  margin: 0;
`;

const Footer = styled.div`
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    align-items: stretch;
  }
`;

const FooterMeta = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
`;

// ==================== COMPONENT ====================

function AuthoredDocumentViewer({ isOpen, onClose, document: doc }) {
  const { t } = useTranslation('docs');
  const terms = usePlantTerms();
  if (!isOpen || !doc) return null;

  const categoryLabel = DOCUMENT_CATEGORY_LABELS[doc.category] || doc.category;
  const lines = doc.lineIds || [];
  const steps = doc.steps ? [...doc.steps].sort((a, b) => (a.order || 0) - (b.order || 0)) : [];
  const tags = doc.tags || [];
  const createdByName = doc.uploadedBy?.name || doc.uploadedBy?.email || 'Unknown';
  const reviewCfg = doc.reviewStatus ? REVIEW_STATUS_CONFIG[doc.reviewStatus] : null;

  return (
    <ModalBackground onClick={onClose}>
      <StyledModalContent onClick={(e) => e.stopPropagation()}>
        <ModalHeader>
          <ModalTitle>
            <FileText size={18} />
            <TitleRow>
              {doc.title}
              <Badge $variant="info">{categoryLabel}</Badge>
            </TitleRow>
          </ModalTitle>
          <CloseButton onClick={onClose}><X size={18} /></CloseButton>
        </ModalHeader>

        <ModalBody>
          {/* Line names */}
          {lines.length > 0 && (
            <LineNames>
              <Layers size={12} />
              {lines.map((m, i) => (
                <span key={m._id || i}>
                  {m.name || m.displayName || t('authoredDocumentViewer.unknown', { line: terms.lower.line })}
                  {i < lines.length - 1 ? ',' : ''}
                </span>
              ))}
            </LineNames>
          )}

          {/* Overview */}
          {doc.overview && (
            <div>
              <SectionLabel>
                <BookOpen size={16} />
               {t('authoredDocumentViewer.overview')}
              </SectionLabel>
              <OverviewContent
                dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(doc.overview) }}
              />
            </div>
          )}

          {/* Steps */}
          {steps.length > 0 && (
            <div>
              <SectionLabel>
                <FileText size={16} />
               {t('authoredDocumentViewer.steps')}
              </SectionLabel>
              <StepsList>
                {steps.map((step, index) => (
                  <StepItem key={step._id || index}>
                    <StepTitle>{step.title}</StepTitle>
                    <StepDescription
                      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(step.description) }}
                    />
                    {step.screenshot?.url && (
                      <StepScreenshot>
                        <img src={step.screenshot.url} alt={step.screenshot.alt || step.title} />
                        {step.screenshot.alt && (
                          <ScreenshotCaption>{step.screenshot.alt}</ScreenshotCaption>
                        )}
                      </StepScreenshot>
                    )}
                  </StepItem>
                ))}
              </StepsList>
            </div>
          )}

          {/* Additional Content */}
          {doc.additionalContent && (
            <div>
              <SectionLabel>{t('authoredDocumentViewer.additionalInformation')}</SectionLabel>
              <AdditionalContent
                dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(doc.additionalContent) }}
              />
            </div>
          )}

          {/* Tags */}
          {tags.length > 0 && (
            <>
              <Divider />
              <div>
                <SectionLabel>
                  <Tag size={14} />
                 {t('authoredDocumentViewer.tags')}
                </SectionLabel>
                <TagsList>
                  {tags.map((tag, index) => (
                    <Badge key={index} $variant="neutral">{tag}</Badge>
                  ))}
                </TagsList>
              </div>
            </>
          )}

          {/* Review Date */}
          {doc.reviewDate && (
            <ReviewRow>
              <Calendar size={12} />
             {t('authoredDocumentViewer.reviewDate', { date: formatDate(doc.reviewDate) })}
              {reviewCfg && (
                <Badge $variant={reviewCfg.variant}>
                  {reviewCfg.label}
                </Badge>
              )}
            </ReviewRow>
          )}
        </ModalBody>

        <Footer>
          <FooterMeta>
            <User size={12} />
            {doc.createdAt
              ? t('authoredDocumentViewer.createdByOn', { name: createdByName, date: formatDate(doc.createdAt) })
              : t('authoredDocumentViewer.createdBy', { name: createdByName })}
          </FooterMeta>
          <Button $variant="outline" onClick={onClose}>{t('authoredDocumentViewer.close')}</Button>
        </Footer>
      </StyledModalContent>
    </ModalBackground>
  );
}

AuthoredDocumentViewer.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  document: PropTypes.shape({
    title: PropTypes.string,
    category: PropTypes.string,
    overview: PropTypes.string,
    steps: PropTypes.arrayOf(PropTypes.shape({
      title: PropTypes.string,
      description: PropTypes.string,
      screenshot: PropTypes.shape({
        url: PropTypes.string,
        alt: PropTypes.string
      }),
      order: PropTypes.number
    })),
    additionalContent: PropTypes.string,
    lineIds: PropTypes.array,
    tags: PropTypes.arrayOf(PropTypes.string),
    reviewDate: PropTypes.string,
    reviewStatus: PropTypes.oneOf(['current', 'due_soon', 'overdue']),
    uploadedBy: PropTypes.shape({
      name: PropTypes.string,
      email: PropTypes.string
    }),
    createdAt: PropTypes.string
  })
};

export default AuthoredDocumentViewer;
