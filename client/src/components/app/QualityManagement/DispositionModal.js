// client/src/components/app/QualityManagement/DispositionModal.js
// Modal for dispositioning quality holds (scrap, rework, release, etc.)
// UPDATED: Now supports per-product disposition with quantities

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useList } from '../../../hooks/useList';
import { usePlantTerms } from '../../../hooks';
import Modal from '../common/Modal/Modal';
import { 
  Button, 
  ErrorMessage, 
  InputLabel, 
  CharCount, 
  ButtonGroup, 
  TextArea,
  // Shared modal form components
  ModalFormContent,
  FormGroup,
  TextInput,
  HelperText,
  RequiredIndicator,
  ContextBox,
  ContextTitle,
  ContextGrid,
  ContextItem,
  ModalSelect as Select,
  RadioGroup,
  RadioLabel,
  ModalTitleWithIcon,
  InfoBox,
  InfoBoxContent,
  IconActionButton,
  SecondaryText,
  FormRow,
  Input
} from '../common';
import { useHoldWords } from './HoldWhere';
import { 
  Package,
  Tag,
  MapPin,
  ShieldCheck,
  AlertCircle,
  CheckCircle,
  Clock,
  Plus,
  Trash2
} from 'lucide-react';
import i18n from '../../../i18n';
import { formatDay } from '../../../i18n/format';

// ==================== CONSTANTS ====================

// ==================== STYLED COMPONENTS ====================

const StatusBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  background-color: ${({ $status, theme }) => {
    switch ($status) {
      case 'open': return `${theme.colors.status.warning}20`;
      case 'in_progress': return `${theme.colors.status.info}20`;
      case 'resolved': return `${theme.colors.status.success}20`;
      case 'long_term_action': return `${theme.colors.primary.main}15`;
      default: return theme.colors.neutral.background.light;
    }
  }};
  color: ${({ $status, theme }) => {
    switch ($status) {
      case 'open': return theme.colors.status.warning;
      case 'in_progress': return theme.colors.status.info;
      case 'resolved': return theme.colors.status.success;
      case 'long_term_action': return theme.colors.primary.text;
      default: return theme.colors.neutral.text.secondary;
    }
  }};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  text-transform: uppercase;
`;

const SectionDivider = styled.div`
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  margin: ${({ theme }) => theme.spacing[2]} 0;
  padding-top: ${({ theme }) => theme.spacing[3]};
`;

const SectionTitle = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const ResolutionInfoBox = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => `${theme.colors.status.success}15`};
  border: 1px solid ${({ theme }) => `${theme.colors.status.success}40`};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const ResolutionHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.status.success};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const ResolutionDetail = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  
  &:last-child {
    margin-bottom: 0;
  }
  
  strong {
    color: ${({ theme }) => theme.colors.status.success};
  }
`;

const DeferralInfoBox = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => `${theme.colors.primary.main}10`};
  border: 1px solid ${({ theme }) => `${theme.colors.primary.main}30`};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const DeferralHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.primary.text};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const RadioOptionContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const RadioOptionLabel = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const RadioOptionDescription = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const TimestampText = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.status.success};
  margin-top: ${({ theme }) => theme.spacing[2]};
`;

// Product-level disposition styles
const ProductDispositionCard = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const ProductHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  padding-bottom: ${({ theme }) => theme.spacing[2]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const ProductName = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.primary.text};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const DispositionEntryRow = styled.div`
  display: grid;
  grid-template-columns: 1fr 100px auto;
  gap: ${({ theme }) => theme.spacing[2]};
  align-items: end;
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    grid-template-columns: 1fr;
    gap: ${({ theme }) => theme.spacing[1]};
  }
`;


const ProductValidationStatus = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ $isComplete, theme }) => 
    $isComplete ? theme.colors.status.success : theme.colors.status.warning};
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

const CompactSelect = styled(Select)`
  min-width: 0;
`;

const CompactInput = styled(TextInput)`
  min-width: 0;
`;

// ==================== HELPER FUNCTIONS ====================

const getRootCauseLabel = (key, rootCauses) => {
  if (!key) return i18n.t('quality:dispositionModal.notSpecified');
  const found = rootCauses?.find(rc => rc.key === key);
  return found?.label || key;
};

const getActionLabels = (keys, actions) => {
  if (!keys || keys.length === 0) return i18n.t('quality:dispositionModal.noneSpecified');
  return keys.map(key => {
    const found = actions?.find(a => a.key === key);
    return found?.label || key;
  }).join(', ');
};

// ==================== MAIN COMPONENT ====================

function DispositionModal({ 
  isOpen, 
  onClose, 
  onSubmit, 
  onResolveAndDisposition,
  isSubmitting, 
  issue,
  rootCauses,
  actionsTaken
}) {
  const { t } = useTranslation('quality');
  // The plant's dispositions, in its own words (Plant Settings > Lists)
  const dispositions = useList('dispositions');
  // How much is on hold, where the hold says: the dispositions add up to it
  const holdWords = useHoldWords();
  const terms = usePlantTerms();
  // Initialize product dispositions from affected products
  const initializeProductDispositions = useCallback((affectedProducts) => {
    if (!affectedProducts || affectedProducts.length === 0) return [];
    return affectedProducts.map(productName => ({
      productName,
      dispositions: [{ status: '', quantity: '' }]
    }));
  }, []);

  const [formData, setFormData] = useState({
    notes: ''
  });
  const [productDispositions, setProductDispositions] = useState([]);
  const [closeIssue, setCloseIssue] = useState(false);
  // A hold that names no products is dispositioned as a whole: one disposition, and how much
  const [whole, setWhole] = useState({ status: '', quantity: '' });
  const [error, setError] = useState('');

  // Get affected products from issue
  const affectedProducts = useMemo(() => {
    return issue?.qualityHold?.affectedProductNames || [];
  }, [issue?.qualityHold?.affectedProductNames]);

  // Check if we have products to disposition
  const hasAffectedProducts = affectedProducts.length > 0;

  // Reset form when modal opens/closes or issue changes
  useEffect(() => {
    if (isOpen && issue) {
      setProductDispositions(initializeProductDispositions(affectedProducts));
      setFormData({ notes: '' });
      setCloseIssue(false);
      setWhole({ status: '', quantity: '' });
      setError('');
    }
  }, [isOpen, issue, affectedProducts, initializeProductDispositions]);

  // Handlers for product-level dispositions
  const handleProductDispositionChange = useCallback((productIndex, dispIndex, field, value) => {
    setProductDispositions(prev => {
      const updated = [...prev];
      updated[productIndex] = {
        ...updated[productIndex],
        dispositions: updated[productIndex].dispositions.map((d, i) => 
          i === dispIndex ? { ...d, [field]: value } : d
        )
      };
      return updated;
    });
  }, []);

  const handleAddDisposition = useCallback((productIndex) => {
    setProductDispositions(prev => {
      const updated = [...prev];
      updated[productIndex] = {
        ...updated[productIndex],
        dispositions: [...updated[productIndex].dispositions, { status: '', quantity: '' }]
      };
      return updated;
    });
  }, []);

  const handleRemoveDisposition = useCallback((productIndex, dispIndex) => {
    setProductDispositions(prev => {
      const updated = [...prev];
      updated[productIndex] = {
        ...updated[productIndex],
        dispositions: updated[productIndex].dispositions.filter((_, i) => i !== dispIndex)
      };
      return updated;
    });
  }, []);

  const handleNotesChange = useCallback((e) => {
    setFormData(prev => ({ ...prev, notes: e.target.value.slice(0, 1000) }));
  }, []);

  // How much the form says so far, against how much is on hold
  const onHold = issue?.qualityHold?.quantity?.amount || null;
  const said = hasAffectedProducts
    ? productDispositions.reduce((sum, product) => sum + product.dispositions.reduce((part, d) => part + (Number(d.quantity) || 0), 0), 0)
    : Number(whole.quantity) || 0;

  // Validate that all products have at least one complete disposition
  const validateProductDispositions = useCallback(() => {
    for (const product of productDispositions) {
      const validDispositions = product.dispositions.filter(
        d => d.status && d.quantity && parseInt(d.quantity) > 0
      );
      if (validDispositions.length === 0) {
        return { valid: false, message: t('dispositionModal.pleaseAddAtLeastOne', { productName: product.productName }) };
      }
    }
    return { valid: true };
  }, [productDispositions, t]);

  // Check if a specific product has complete dispositions
  const isProductComplete = useCallback((productData) => {
    return productData.dispositions.some(d => d.status && d.quantity && parseInt(d.quantity) > 0);
  }, []);

  const handleSubmit = useCallback(() => {
    setError('');
    // Where the hold says how much, the dispositions add up to all of it
    if (onHold && said !== onHold) {
      setError(t('dispositionModal.addUp', { said, of: holdWords(issue.qualityHold).quantity }));
      return;
    }

    if (hasAffectedProducts) {
      // A concession says its limit
      if (productDispositions.some(product => product.dispositions.some(d => dispositions.meansOf(d.status) === 'concession' && !(d.concession?.limit || '').trim()))) {
        setError(t('dispositionModal.needLimit'));
        return;
      }
      // Validate product-level dispositions
      const validation = validateProductDispositions();
      if (!validation.valid) {
        setError(validation.message);
        return;
      }

      // Build submission data for product-level disposition
      const submissionData = {
        productDispositions: productDispositions.map(product => ({
          productName: product.productName,
          dispositions: product.dispositions
            .filter(d => d.status && d.quantity && parseInt(d.quantity) > 0)
            .map(d => ({
              status: d.status,
              quantity: parseInt(d.quantity),
              // A concession's limit, and until when where it was given
              ...(dispositions.meansOf(d.status) === 'concession' && { concession: { limit: (d.concession?.limit || '').trim(), ...(d.concession?.until && { until: d.concession.until }) } })
            }))
        })),
        notes: formData.notes
      };

      // If user wants to close the issue, trigger the resolution flow
      if (closeIssue && issue?.status !== 'resolved' && !issue?.standalone) {
        onResolveAndDisposition(submissionData);
        return;
      }

      onSubmit(submissionData);
    } else {
      // No products named on the hold: the whole of it gets one disposition
      if (!whole.status) {
        setError(t('dispositionModal.pickWhole'));
        return;
      }
      const submissionData = { status: whole.status, quantityDispositioned: whole.quantity.trim(), notes: formData.notes };
      if (closeIssue && issue?.status !== 'resolved' && !issue?.standalone) {
        onResolveAndDisposition(submissionData);
        return;
      }
      onSubmit(submissionData);
    }
  }, [onHold, said, holdWords, issue?.qualityHold, dispositions, hasAffectedProducts, validateProductDispositions, productDispositions, formData.notes, closeIssue, issue?.status, issue?.standalone, onResolveAndDisposition, onSubmit, whole, t]);

  if (!isOpen || !issue) return null;

  const qualityHold = issue.qualityHold || {};
  const holdDetails = qualityHold.holdDetails || {};
  const issueStatus = issue.status || 'open';
  // (a hold that comes from no issue has nothing to resolve)
  const isResolved = issueStatus === 'resolved' || issue.standalone === true;
  const isDeferred = issueStatus === 'long_term_action';
  const resolution = issue.resolution || {};
  const deferral = issue.deferral || {};

  // Check if all products are complete
  const allProductsComplete = productDispositions.every(isProductComplete);

  return (
    <Modal.Background onClick={onClose}>
      <Modal.Content onClick={e => e.stopPropagation()} style={{ maxWidth: '700px' }}>
        <Modal.Header>
          <ModalTitleWithIcon>
            <ShieldCheck size={24} />
            {t('dispositionModal.dispositionQualityHold')}
          </ModalTitleWithIcon>
          <Modal.CloseButton onClick={onClose}>×</Modal.CloseButton>
        </Modal.Header>

        <ModalFormContent>
          {onHold && (
            <SecondaryText as="p" data-testid="disposition-total">
              {t('dispositionModal.total', { said, of: holdWords(issue.qualityHold).quantity, left: Math.max(0, onHold - said) })}
            </SecondaryText>
          )}
          {error && <ErrorMessage>{error}</ErrorMessage>}

          {/* Issue Info */}
          <ContextBox>
            <ContextTitle>
              {issue.description}
              <StatusBadge $status={issueStatus} style={{ marginLeft: '8px' }}>
                {issueStatus === 'long_term_action' ? t('dispositionModal.deferred') : issueStatus.replace('_', ' ')}
              </StatusBadge>
            </ContextTitle>
            <ContextGrid>
              {holdDetails.holdTagNumber && (
                <ContextItem>
                  <Tag size={14} />
                  <span><strong>{t('dispositionModal.tag')}</strong> {holdDetails.holdTagNumber}</span>
                </ContextItem>
              )}
              {holdDetails.location && (
                <ContextItem>
                  <MapPin size={14} />
                  <span><strong>{t('dispositionModal.location')}</strong> {holdDetails.location}</span>
                </ContextItem>
              )}
            </ContextGrid>
          </ContextBox>

          {/* Section 1: Product-Level Dispositions */}
          <SectionTitle>
            <span>{t('dispositionModal.n1DispositionBy', { product: terms.product })}</span>
          </SectionTitle>

          {hasAffectedProducts ? (
            <>
              <HelperText style={{ marginBottom: '16px' }}>
                {t('dispositionModal.enterTheDispositionAndQuantity', { product: terms.lower.product })}
              </HelperText>

              {productDispositions.map((product, productIndex) => (
                <ProductDispositionCard key={product.productName}>
                  <ProductHeader>
                    <ProductName>
                      <Package size={16} />
                      {product.productName}
                    </ProductName>
                    <ProductValidationStatus $isComplete={isProductComplete(product)}>
                      {isProductComplete(product) ? (
                        <>
                          <CheckCircle size={14} />
                          {t('dispositionModal.complete')}
                        </>
                      ) : (
                        <>
                          <AlertCircle size={14} />
                          {t('dispositionModal.needsDisposition')}
                        </>
                      )}
                    </ProductValidationStatus>
                  </ProductHeader>

                  {product.dispositions.map((disp, dispIndex) => (
                    <React.Fragment key={dispIndex}>
                    <DispositionEntryRow>
                      <FormGroup style={{ marginBottom: 0 }}>
                        {dispIndex === 0 && (
                          <InputLabel>
                            {t('dispositionModal.disposition')} <RequiredIndicator>*</RequiredIndicator>
                          </InputLabel>
                        )}
                        <CompactSelect
                          value={disp.status}
                          onChange={(e) => handleProductDispositionChange(productIndex, dispIndex, 'status', e.target.value)}
                        >
                          <option value="">{t('dispositionModal.select')}</option>
                          {dispositions.entries.map(option => (
                            <option key={option.key} value={option.key}>
                              {dispositions.nameOf(option.key)}
                            </option>
                          ))}
                        </CompactSelect>
                      </FormGroup>

                      <FormGroup style={{ marginBottom: 0 }}>
                        {dispIndex === 0 && (
                          <InputLabel>
                            {t('dispositionModal.qtyPcs')} <RequiredIndicator>*</RequiredIndicator>
                          </InputLabel>
                        )}
                        <CompactInput
                          type="number"
                          min="1"
                          value={disp.quantity}
                          onChange={(e) => handleProductDispositionChange(productIndex, dispIndex, 'quantity', e.target.value)}
                          placeholder="0"
                        />
                      </FormGroup>

                      <IconActionButton
                        $variant="danger"
                        type="button"
                        onClick={() => handleRemoveDisposition(productIndex, dispIndex)}
                        disabled={product.dispositions.length === 1}
                        title={product.dispositions.length === 1 ? t('dispositionModal.atLeastOneDispositionRequired') : t('dispositionModal.removeDisposition')}
                      >
                        <Trash2 size={16} />
                      </IconActionButton>
                    </DispositionEntryRow>
                    {/* Released under a concession: its limit, and until when */}
                    {dispositions.meansOf(disp.status) === 'concession' && (
                      <FormRow columns={2} data-concession={`${productIndex}-${dispIndex}`}>
                        <FormGroup>
                          <InputLabel htmlFor={`concession-limit-${productIndex}-${dispIndex}`}>{t('dispositionModal.concessionLimit')}</InputLabel>
                          <Input id={`concession-limit-${productIndex}-${dispIndex}`} maxLength={300} value={disp.concession?.limit || ''} onChange={e => handleProductDispositionChange(productIndex, dispIndex, 'concession', { ...disp.concession, limit: e.target.value })} />
                        </FormGroup>
                        <FormGroup>
                          <InputLabel htmlFor={`concession-until-${productIndex}-${dispIndex}`}>{t('dispositionModal.concessionUntil')}</InputLabel>
                          <Input id={`concession-until-${productIndex}-${dispIndex}`} type="date" value={disp.concession?.until || ''} onChange={e => handleProductDispositionChange(productIndex, dispIndex, 'concession', { ...disp.concession, until: e.target.value })} />
                        </FormGroup>
                      </FormRow>
                    )}
                    </React.Fragment>
                  ))}

                  <Button
                    $variant="dashed"
                    $size="sm"
                    type="button"
                    onClick={() => handleAddDisposition(productIndex)}
                  >
                    <Plus size={14} />
                    {t('dispositionModal.addAnotherDisposition')}
                  </Button>
                </ProductDispositionCard>
              ))}
            </>
          ) : (
            <>
              <FormGroup>
                <InputLabel htmlFor="whole-disposition">{t('dispositionModal.wholeHold')}</InputLabel>
                <CompactSelect id="whole-disposition" value={whole.status} onChange={event => setWhole(prev => ({ ...prev, status: event.target.value }))}>
                  <option value="">{t('dispositionModal.select')}</option>
                  {dispositions.entries.map(option => <option key={option.key} value={option.key}>{dispositions.nameOf(option.key)}</option>)}
                </CompactSelect>
              </FormGroup>
              <FormGroup>
                <InputLabel htmlFor="whole-quantity">{t('dispositionModal.wholeQuantity')}</InputLabel>
                <TextInput id="whole-quantity" value={whole.quantity} maxLength={100} onChange={event => setWhole(prev => ({ ...prev, quantity: event.target.value }))} />
              </FormGroup>
            </>
          )}

          {/* General Notes */}
          <FormGroup>
            <InputLabel>{t('dispositionModal.dispositionNotes')}</InputLabel>
            <TextArea
              value={formData.notes}
              onChange={handleNotesChange}
              placeholder={t('dispositionModal.additionalNotesAboutTheDisposition')}
              maxLength={1000}
              rows={2}
            />
            <CharCount $isNearLimit={formData.notes.length > 900}>
              {formData.notes.length}/1000
            </CharCount>
          </FormGroup>

          {/* (a hold that comes from no issue has no issue to resolve) */}
          {!issue.standalone && (
            <>
          {/* Section 2: Issue Status */}
          <SectionDivider />
          <SectionTitle>
            <span>{t('dispositionModal.n2IssueStatus')}</span>
          </SectionTitle>

          {/* Show resolution info if resolved */}
          {isResolved && (
            <ResolutionInfoBox>
              <ResolutionHeader>
                <CheckCircle size={18} />
                {t('dispositionModal.issueResolvedByTechnician')}
              </ResolutionHeader>
              <ResolutionDetail>
                <strong>{t('dispositionModal.rootCause')}</strong> {getRootCauseLabel(resolution.rootCause, rootCauses)}
              </ResolutionDetail>
              <ResolutionDetail>
                <strong>{t('dispositionModal.actionsTaken')}</strong> {getActionLabels(resolution.actionsTaken, actionsTaken)}
              </ResolutionDetail>
              {resolution.additionalComments && (
                <ResolutionDetail>
                  <strong>{t('dispositionModal.details')}</strong> {resolution.additionalComments}
                </ResolutionDetail>
              )}
              {resolution.resolvedBy?.name && (
                <TimestampText>
                  {t('dispositionModal.resolvedByOn', { name: resolution.resolvedBy.name, value: new Date(resolution.resolvedAt).toLocaleString(i18n.language) })}
                </TimestampText>
              )}
            </ResolutionInfoBox>
          )}

          {/* Show deferral info if deferred */}
          {isDeferred && (
            <DeferralInfoBox>
              <DeferralHeader>
                <Clock size={18} />
                {t('dispositionModal.issueDeferredToLongTerm')}
              </DeferralHeader>
              {deferral.reason?.label && (
                <ResolutionDetail>
                  <strong>{t('dispositionModal.reason')}</strong> {deferral.reason.label}
                </ResolutionDetail>
              )}
              {deferral.action?.what && (
                <ResolutionDetail>
                  <strong>{t('dispositionModal.plannedAction')}</strong> {deferral.action.what}
                </ResolutionDetail>
              )}
              {deferral.action?.due?.date && (
                <ResolutionDetail>
                  <strong>{t('dispositionModal.targetDate')}</strong> {formatDay(deferral.action.due.date)}
                </ResolutionDetail>
              )}
            </DeferralInfoBox>
          )}

          {/* Show options if not resolved */}
          {!isResolved && !isDeferred && (
            <>
              <InfoBox $variant="warning">
                <AlertCircle size={18} />
                <InfoBoxContent>
                  <strong>{t('dispositionModal.issueNotYetResolved')}</strong>
                  <span>{t('dispositionModal.theTechnicianHasNotResolved')}</span>
                </InfoBoxContent>
              </InfoBox>

              <FormGroup>
                <InputLabel>{t('dispositionModal.whatDoYouWantTo')}</InputLabel>
                <RadioGroup style={{ flexDirection: 'column', gap: '12px' }}>
                  <RadioLabel>
                    <input
                      type="radio"
                      name="closeIssue"
                      checked={!closeIssue}
                      onChange={() => setCloseIssue(false)}
                    />
                    <RadioOptionContainer>
                      <RadioOptionLabel>{t('dispositionModal.keepIssueOpen')}</RadioOptionLabel>
                      <RadioOptionDescription>{t('dispositionModal.technicianWillResolveItLater')}</RadioOptionDescription>
                    </RadioOptionContainer>
                  </RadioLabel>
                  <RadioLabel>
                    <input
                      type="radio"
                      name="closeIssue"
                      checked={closeIssue}
                      onChange={() => setCloseIssue(true)}
                    />
                    <RadioOptionContainer>
                      <RadioOptionLabel>{t('dispositionModal.closeIssueNow')}</RadioOptionLabel>
                      <RadioOptionDescription>{t('dispositionModal.youLlFillOutThe')}</RadioOptionDescription>
                    </RadioOptionContainer>
                  </RadioLabel>
                </RadioGroup>
              </FormGroup>
            </>
          )}

          {/* Show info if deferred */}
          {isDeferred && (
            <HelperText style={{ marginTop: '8px' }}>
              <AlertCircle size={12} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle' }} />
              {t('dispositionModal.thisIssueIsDeferredYou')}
            </HelperText>
          )}
            </>
          )}

          <ButtonGroup>
            <Button $variant="secondary" onClick={onClose}>
              {t('dispositionModal.cancel')}
            </Button>
            <Button 
              onClick={handleSubmit}
              disabled={isSubmitting || (hasAffectedProducts ? !allProductsComplete : !whole.status)}
            >
              {isSubmitting 
                ? t('dispositionModal.processing') 
                : closeIssue && !isResolved
                  ? t('dispositionModal.continueToResolution')
                  : t('dispositionModal.completeDisposition')
              }
            </Button>
          </ButtonGroup>
        </ModalFormContent>
      </Modal.Content>
    </Modal.Background>
  );
}

DispositionModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  onResolveAndDisposition: PropTypes.func,
  isSubmitting: PropTypes.bool,
  issue: PropTypes.shape({
    _id: PropTypes.string,
    description: PropTypes.string,
    status: PropTypes.string,
    resolution: PropTypes.shape({
      rootCause: PropTypes.string,
      actionsTaken: PropTypes.arrayOf(PropTypes.string),
      additionalComments: PropTypes.string,
      resolvedAt: PropTypes.string,
      resolvedBy: PropTypes.shape({
        name: PropTypes.string
      })
    }),
    deferral: PropTypes.shape({
      reason: PropTypes.shape({
        label: PropTypes.string
      }),
      // The action it was set aside with: { what, due: { date }, owner }
      action: PropTypes.object
    }),
    qualityHold: PropTypes.shape({
      holdDetails: PropTypes.shape({
        holdTagNumber: PropTypes.string,
        location: PropTypes.string
      }),
      affectedProductNames: PropTypes.arrayOf(PropTypes.string),
      quantity: PropTypes.shape({ amount: PropTypes.number, unit: PropTypes.string })
    }),
    // A hold placed with no issue
    standalone: PropTypes.bool
  }),
  rootCauses: PropTypes.array,
  actionsTaken: PropTypes.array
};

export default DispositionModal;
