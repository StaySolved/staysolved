// client/src/components/app/Help/HelpArticle.js
// Single help article view with overview, capabilities, and steps

import React, { useState, useEffect, useMemo } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import DOMPurify from 'dompurify';
import {
  ArrowLeft,
  Book,
  ChevronRight,
  FileText,
  ExternalLink
} from 'lucide-react';
import { api, ApiError } from '../../../utils/apiClient';
import {
  PageContainer,
  Content,
  DashboardSection,
  LoadingContainer,
  Button,
  Badge,
  SectionHeader,
  DashboardSectionTitle,
  SecondaryText,
  // Shared empty state
  EmptyState
} from '../common';
import { articleIn } from '../../../i18n/names';
import { useLanguage } from '../../../hooks';
import i18n from '../../../i18n';

// ==================== STYLED COMPONENTS (Page-specific only) ====================

/**
 * ArticleContainer - Centered content container
 */
const ArticleContainer = styled.div`
  max-width: 900px;
  margin: 0 auto;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    max-width: 100%;
  }
`;

/**
 * Breadcrumb - Navigation trail
 * Could be extracted to common if used elsewhere
 */
const Breadcrumb = styled.nav`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  flex-wrap: wrap;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.xs};
    margin-bottom: ${({ theme }) => theme.spacing[3]};
    gap: ${({ theme }) => theme.spacing[1]};
  }
`;

const BreadcrumbLink = styled(Link)`
  color: ${({ theme }) => theme.colors.primary.text};
  text-decoration: none;
  
  &:hover, &:active {
    text-decoration: underline;
  }
`;

const BreadcrumbCurrent = styled.span`
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    display: none;
  }
`;

/**
 * ArticleHeader - Title and meta section
 */
const ArticleHeader = styled.header`
  margin-bottom: ${({ theme }) => theme.spacing[6]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    margin-bottom: ${({ theme }) => theme.spacing[4]};
  }
`;

const ArticleTitle = styled.h1`
  font-size: ${({ theme }) => theme.typography.fontSizes['2xl']};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: ${({ theme }) => `${theme.spacing[2]} 0`};
  line-height: 1.3;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.xl};
    margin: ${({ theme }) => `${theme.spacing[1]} 0`};
  }
`;

const ArticleMeta = styled(SecondaryText)`
  margin-top: ${({ theme }) => theme.spacing[2]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  }
`;

/**
 * Section - Article content section
 */
const Section = styled(DashboardSection)`
  margin-bottom: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    margin-bottom: ${({ theme }) => theme.spacing[3]};
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

/**
 * Overview - Article overview content
 */
const Overview = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  line-height: 1.7;
  
  p {
    margin: 0 0 ${({ theme }) => theme.spacing[3]} 0;
    &:last-child { margin-bottom: 0; }
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
    line-height: 1.6;
  }
`;

/**
 * StepsList - Ordered steps with numbered circles
 */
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
    width: 32px;
    height: 32px;
    background: ${({ theme }) => theme.colors.primary.main};
    color: ${({ theme }) => theme.colors.neutral.white};
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding-left: ${({ theme }) => theme.spacing[8]};
    margin-bottom: ${({ theme }) => theme.spacing[3]};
    
    &::before {
      width: 28px;
      height: 28px;
      font-size: ${({ theme }) => theme.typography.fontSizes.xs};
    }
  }
`;

const StepTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
    margin-bottom: ${({ theme }) => theme.spacing[1]};
  }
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
  margin: ${({ theme }) => theme.spacing[3]} 0 0 0;
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  overflow: hidden;
  
  img {
    width: 100%;
    height: auto;
    display: block;
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    margin-top: ${({ theme }) => theme.spacing[2]};
  }
`;

const ScreenshotCaption = styled.figcaption`
  padding: ${({ theme }) => theme.spacing[2]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  text-align: center;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[1]};
  }
`;

/**
 * AdditionalContent - Rich HTML content section
 */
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

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
    line-height: 1.6;
    
    h3, h4, h5 {
      font-size: ${({ theme }) => theme.typography.fontSizes.base};
      margin: ${({ theme }) => theme.spacing[2]} 0 ${({ theme }) => theme.spacing[1]} 0;
    }
    
    ul, ol {
      padding-left: ${({ theme }) => theme.spacing[3]};
    }
  }
`;

/**
 * PageRouteLink - Link to the actual page
 */
const PageRouteLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  color: ${({ theme }) => theme.colors.primary.text};
  text-decoration: none;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  margin-top: ${({ theme }) => theme.spacing[2]};
  
  &:hover, &:active { text-decoration: underline; }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  }
`;

/**
 * TagsList - Article tags
 */
const TagsList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[1]};
  margin-top: ${({ theme }) => theme.spacing[4]};
  padding-top: ${({ theme }) => theme.spacing[4]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    margin-top: ${({ theme }) => theme.spacing[3]};
    padding-top: ${({ theme }) => theme.spacing[3]};
  }
`;

const StillStuck = styled.p`
  margin: ${({ theme }) => `${theme.spacing[4]} 0 0`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// ==================== COMPONENT ====================

function HelpArticle() {
  const { t } = useTranslation('help');
  const { slug } = useParams();
  const navigate = useNavigate();
  const [rawArticle, setArticle] = useState(null);
  const { language } = useLanguage();
  // The article in the person's language when it has a version in it
  const article = useMemo(() => articleIn(rawArticle, language), [rawArticle, language]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchArticle = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await api.help.getBySlug(slug);
        setArticle(response.data.article);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : t('helpArticle.failedToLoadArticle'));
      } finally {
        setLoading(false);
      }
    };
    
    if (slug) fetchArticle();
  }, [slug, t]);

  if (loading) {
    return (
      <PageContainer>
        <Content>
          <LoadingContainer>{t('helpArticle.loadingArticle')}</LoadingContainer>
        </Content>
      </PageContainer>
    );
  }

  if (error || !article) {
    return (
      <PageContainer>
        <Content>
          <ArticleContainer>
            <Button $variant="ghost" onClick={() => navigate('/help')} style={{ marginBottom: '16px' }}>
              <ArrowLeft size={16} />
              {t('helpArticle.backToHelpCenter')}
            </Button>
            <EmptyState
              icon={Book}
              title={t('helpArticle.articleNotFound')}
              message={error || t('helpArticle.theArticleYouAreLooking')}
            >
              <Button $variant="primary" onClick={() => navigate('/help')} style={{ marginTop: '16px' }}>
                {t('helpArticle.goToHelpCenter')}
              </Button>
            </EmptyState>
          </ArticleContainer>
        </Content>
      </PageContainer>
    );
  }

  const formatDate = (dateStr) => {
    return new Date(dateStr).toLocaleDateString(i18n.language, {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  return (
    <PageContainer>
      <Content>
        <ArticleContainer>
          {/* Breadcrumb */}
          <Breadcrumb aria-label={t('helpArticle.breadcrumb')}>
            <BreadcrumbLink to="/help">{t('helpArticle.helpCenter')}</BreadcrumbLink>
            <ChevronRight size={14} aria-hidden="true" />
            <span>{t(`help:categories.${article.category}`, { defaultValue: article.category })}</span>
            <ChevronRight size={14} aria-hidden="true" />
            <BreadcrumbCurrent aria-current="page">{article.title}</BreadcrumbCurrent>
          </Breadcrumb>

          {/* Header */}
          <ArticleHeader>
            <Badge $variant="info">{t(`help:categories.${article.category}`, { defaultValue: article.category })}</Badge>
            <ArticleTitle>{article.title}</ArticleTitle>
            {/* An article that came with the app has no author, and its date is the server's */}
            {!article.builtIn && (
              <ArticleMeta $size="sm">
                {t('helpArticle.lastUpdated', { date: formatDate(article.updatedAt || article.createdAt) })}
                {article.createdBy?.name && ` • ${t('helpArticle.byName', { name: article.createdBy.name })}`}
              </ArticleMeta>
            )}
            
            {article.pageRoute && (
              <PageRouteLink to={article.pageRoute}>
                <ExternalLink size={14} />
                {t('helpArticle.goToThisPage')}
              </PageRouteLink>
            )}
          </ArticleHeader>

          {/* Overview */}
          <Section>
            <SectionHeader>
              <Book size={20} />
              <DashboardSectionTitle>{t('helpArticle.overview')}</DashboardSectionTitle>
            </SectionHeader>
            <Overview dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(article.overview) }} />
          </Section>


          {/* Steps */}
          {article.steps && article.steps.length > 0 && (
            <Section>
              <SectionHeader>
                <FileText size={20} />
                <DashboardSectionTitle>{t('helpArticle.howTo')}</DashboardSectionTitle>
              </SectionHeader>
              <StepsList>
                {article.steps
                  .sort((a, b) => a.order - b.order)
                  .map((step, index) => (
                    <StepItem key={index}>
                      <StepTitle>{step.title}</StepTitle>
                      <StepDescription dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(step.description) }} />
                      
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
            </Section>
          )}

          {/* Additional Content */}
          {article.additionalContent && (
            <Section>
              <AdditionalContent dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(article.additionalContent) }} />
            </Section>
          )}

          {/* Help ends with a person: nothing here can answer every question */}
          <StillStuck>{t('helpArticle.stillStuck')}</StillStuck>

          {/* Tags */}
          {article.tags && article.tags.length > 0 && (
            <TagsList>
              {article.tags.map((tag, index) => (
                <Badge key={index} $variant="neutral">{tag}</Badge>
              ))}
            </TagsList>
          )}
        </ArticleContainer>
      </Content>
    </PageContainer>
  );
}

export default HelpArticle;
