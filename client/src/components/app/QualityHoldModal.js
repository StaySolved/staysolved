// client/src/components/app/QualityHoldModal.js

import React, { useState, useEffect, useMemo } from 'react';
import PropTypes from 'prop-types';
import { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { usePlantTerms } from '../../hooks';
import { useFormSetup } from '../../hooks/useFormSetup';
import Modal from './common/Modal/Modal';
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
  ModalSelect as Select,
  TextInput,
  RequiredIndicator,
  HelperText,
  RadioGroup,
  RadioLabel,
  InfoBox,
  InfoBoxContent,
  ProductBadge,
  BadgeContainer,
  CheckboxListContainer,
  CheckboxListDivider,
  CheckboxRow,
  CheckboxLabel,
  CheckboxLabelHighlight,
  ModalTitleWithIcon,
  ModalLoadingContainer as LoadingContainer,
  SkipButton,
  Spin
} from './common';
import { Loader, ShieldCheck, Package, Tag, AlertCircle, CheckCircle } from 'lucide-react';
import { api } from '../../utils/apiClient';
import HoldWhere, { EMPTY_WHERE, whereIsGiven, whereToSend } from './QualityManagement/HoldWhere';

const QualityHoldModal = ({ 
  isOpen, 
  onClose, 
  onSubmit, 
  onSkip,
  isSubmitting, 
  lineId,
  issueDescription,
  issueProblem
}) => {
  const terms = usePlantTerms();
  const { t } = useTranslation('issues');
  // What the plant chose for the hold form: the clean point and the tag shown, and needed
  const setup = useFormSetup('hold');
  const asks = { cleanPoint: setup.shows('cleanPoint'), tag: setup.shows('tag') };
  const needs = { cleanPoint: setup.needs('cleanPoint'), tag: setup.needs('tag') };
  const [holdData, setHoldData] = useState({
    productOnHold: '',
    notOnHoldReason: '',
    toolingId: '',
    productNames: [],
    cleanPoint: '',
    holdTagNumber: '',
    // How much and where: a quantity in a unit, and each place with its lot
    where: EMPTY_WHERE
  });
  const [error, setError] = useState('');
  const theme = useTheme();

  // Dynamic data from API
  const [toolingsWithProducts, setToolingsWithProducts] = useState([]);
  const [lineProducts, setLineProducts] = useState([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState('');

  // Fetch toolings with products for the line
  useEffect(() => {
    const fetchToolingsWithProducts = async () => {
      if (!isOpen || !lineId) return;
      
      setOptionsLoading(true);
      setOptionsError('');
      
      try {
        const response = await api.quality.getToolingsWithProducts(lineId);
        const toolings = response.data?.toolings || response.toolings || [];
        setToolingsWithProducts(toolings);
        setLineProducts(response.data?.products || response.products || []);
      } catch (err) {
        console.error('Error fetching tooling with products:', err);
        setOptionsError(t('hold.loadFailed', { tooling: terms.lower.tooling }));
        setToolingsWithProducts([]);
        setLineProducts([]);
      } finally {
        setOptionsLoading(false);
      }
    };

    fetchToolingsWithProducts();
  }, [isOpen, lineId, terms, t]);

  // The products to pick from: what the picked tooling makes, or, with none picked (many
  // lines run no tooling), every product that runs on the line
  const availableProducts = useMemo(() => {
    if (!holdData.toolingId) return lineProducts;
    const selectedTooling = toolingsWithProducts.find(m => m._id === holdData.toolingId);
    return selectedTooling?.products || [];
  }, [holdData.toolingId, toolingsWithProducts, lineProducts]);

  // Get current tooling (pre-selected)
  const currentTooling = useMemo(() => {
    return toolingsWithProducts.find(m => m.isCurrent);
  }, [toolingsWithProducts]);

  // Pre-select current tooling when data loads
  useEffect(() => {
    if (currentTooling && !holdData.toolingId) {
      setHoldData(prev => ({
        ...prev,
        toolingId: currentTooling._id
      }));
    }
  }, [currentTooling, holdData.toolingId]);

  const handleProductToggle = (productName) => {
    setHoldData(prev => ({
      ...prev,
      productNames: prev.productNames.includes(productName)
        ? prev.productNames.filter(p => p !== productName)
        : [...prev.productNames, productName]
    }));
  };

  const handleSelectAllProducts = (checked) => {
    if (checked) {
      setHoldData(prev => ({
        ...prev,
        productNames: availableProducts.map(p => p.productName)
      }));
    } else {
      setHoldData(prev => ({
        ...prev,
        productNames: []
      }));
    }
  };

  const handleSubmit = () => {
    setError('');

    // Validation
    if (!holdData.productOnHold) {
      setError(t('hold.needOnHold'));
      return;
    }

    if (holdData.productOnHold === 'no' && !holdData.notOnHoldReason.trim()) {
      setError(t('hold.needReason'));
      return;
    }

    if (holdData.productOnHold === 'yes') {
      if (asks.cleanPoint && needs.cleanPoint && !holdData.cleanPoint.trim()) {
        setError(t('hold.needCleanPoint'));
        return;
      }
      if (asks.tag && needs.tag && !holdData.holdTagNumber.trim()) {
        setError(t('hold.needTag'));
        return;
      }
      if (!whereIsGiven(holdData.where)) {
        setError(t('hold.needLocation'));
        return;
      }
    }

    // Build submission data matching backend schema
    const submissionData = {
      productOnHold: holdData.productOnHold,
      holdInfoCompleted: true
    };

    if (holdData.productOnHold === 'no') {
      submissionData.notOnHoldReason = holdData.notOnHoldReason.trim();
    } else {
      submissionData.cleanPointIdentified = holdData.cleanPoint.trim() ? 'yes' : 'not_applicable';
      submissionData.cleanPointDescription = holdData.cleanPoint.trim();
      
      submissionData.holdDetails = {
        holdTagNumber: holdData.holdTagNumber.trim(),
        ...whereToSend(holdData.where)
      };
      
      if (holdData.toolingId) {
        submissionData.affectedTooling = holdData.toolingId;
      }
      
      if (holdData.productNames.length > 0) {
        submissionData.affectedProductNames = holdData.productNames;
      }
    }

    onSubmit(submissionData);
  };

  const handleSkip = () => {
    if (onSkip) {
      onSkip();
    } else {
      onClose();
    }
  };

  // Reset form when modal closes
  useEffect(() => {
    if (!isOpen) {
      setHoldData({
        productOnHold: '',
        notOnHoldReason: '',
        toolingId: '',
        productNames: [],
        cleanPoint: '',
        holdTagNumber: '',
        where: EMPTY_WHERE
      });
      setError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const allProductsSelected = availableProducts.length > 0 && holdData.productNames.length === availableProducts.length;

  return (
    <Modal.Background onClick={onClose}>
      <Modal.Content onClick={e => e.stopPropagation()} style={{ maxWidth: '600px' }}>
        <Modal.Header>
          <ModalTitleWithIcon>
            <ShieldCheck size={24} />
            {t('hold.title')}
          </ModalTitleWithIcon>
          <Modal.CloseButton onClick={onClose}>×</Modal.CloseButton>
        </Modal.Header>

        <ModalFormContent>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          {optionsError && <ErrorMessage>{optionsError}</ErrorMessage>}

          <InfoBox $variant="warning">
            <AlertCircle size={20} />
            <InfoBoxContent>
              <strong>{t('hold.reportedTitle')}</strong>
              <span>
                {t('hold.reportedText')}
              </span>
            </InfoBoxContent>
          </InfoBox>

          {(issueDescription || issueProblem) && (
            <FormGroup>
              <InputLabel>{t('hold.issue')}</InputLabel>
              <InfoBox $variant="warning" style={{ borderLeft: `3px solid ${theme.colors.status.warning}` }}>
                <InfoBoxContent>
                  <strong>{issueProblem}</strong>
                  {issueDescription && issueProblem !== issueDescription && (
                    <span style={{ color: theme.colors.neutral.text.secondary }}>{issueDescription}</span>
                  )}
                </InfoBoxContent>
              </InfoBox>
            </FormGroup>
          )}

          {optionsLoading ? (
            <LoadingContainer>
              <Spin><Loader size={20} /></Spin>
              {t('hold.loadingOptions')}
            </LoadingContainer>
          ) : (
            <>
              {/* Product On Hold Selection */}
              <FormGroup>
                <InputLabel>
                  {t('hold.onHoldQuestion')}
                  <RequiredIndicator>*</RequiredIndicator>
                </InputLabel>
                <RadioGroup>
                  <RadioLabel>
                    <input
                      type="radio"
                      name="productOnHold"
                      value="yes"
                      checked={holdData.productOnHold === 'yes'}
                      onChange={(e) => setHoldData(prev => ({ 
                        ...prev, 
                        productOnHold: e.target.value,
                        notOnHoldReason: ''
                      }))}
                    />
                    {t('hold.yesOnHold')}
                  </RadioLabel>
                  <RadioLabel>
                    <input
                      type="radio"
                      name="productOnHold"
                      value="no"
                      checked={holdData.productOnHold === 'no'}
                      onChange={(e) => setHoldData(prev => ({ 
                        ...prev, 
                        productOnHold: e.target.value,
                        cleanPoint: '',
                        holdTagNumber: '',
                        where: EMPTY_WHERE,
                        toolingId: '',
                        productNames: []
                      }))}
                    />
                    {t('hold.noOnHold')}
                  </RadioLabel>
                </RadioGroup>
              </FormGroup>

              {/* If NOT on hold - require reason */}
              {holdData.productOnHold === 'no' && (
                <FormGroup>
                  <InputLabel>
                    <AlertCircle size={14} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle' }} />
                    {t('hold.whyNot')}
                    <RequiredIndicator>*</RequiredIndicator>
                  </InputLabel>
                  <TextArea
                    value={holdData.notOnHoldReason}
                    onChange={(e) => setHoldData(prev => ({ 
                      ...prev, 
                      notOnHoldReason: e.target.value.slice(0, 500)
                    }))}
                    placeholder={t('hold.whyNotPlaceholder')}
                    maxLength={500}
                    rows={3}
                  />
                  <CharCount $isNearLimit={holdData.notOnHoldReason.length > 400}>
                    {t('hold.characters', { count: holdData.notOnHoldReason.length, max: 500 })}
                  </CharCount>
                </FormGroup>
              )}

              {/* If ON hold - collect hold details */}
              {holdData.productOnHold === 'yes' && (
                <>
                  {/* Tooling Selection: only on a line that has tooling */}
                  {toolingsWithProducts.length > 0 && (
                  <FormGroup>
                    <InputLabel>
                      <Package size={14} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle' }} />
                      {t('hold.toolingOptional', { tooling: terms.tooling, products: terms.lower.products })}
                    </InputLabel>
                    <Select
                      value={holdData.toolingId}
                      onChange={(e) => {
                        const newToolingId = e.target.value;
                        setHoldData(prev => ({ 
                          ...prev, 
                          toolingId: newToolingId,
                          productNames: []
                        }));
                      }}
                    >
                      <option value="">{t('hold.selectTooling', { tooling: terms.lower.tooling })}</option>
                      {toolingsWithProducts.map(tooling => (
                        <option key={tooling._id} value={tooling._id}>
                          {tooling.name}
                          {tooling.isCurrent ? t('hold.current') : ''}
                        </option>
                      ))}
                    </Select>
                    {currentTooling && (
                      <HelperText>
                        <CheckCircle size={12} style={{ display: 'inline', marginRight: '4px', color: theme.colors.status.success, verticalAlign: 'middle' }} />
                        {t('hold.currentTooling', { name: currentTooling.name })}
                      </HelperText>
                    )}
                  </FormGroup>
                  )}

                  {/* Product Numbers Selection */}
                  {availableProducts.length > 0 && (
                    <FormGroup>
                      <InputLabel>
                        <Tag size={14} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle' }} />
                        {t('hold.affectedProducts', { products: terms.products })}
                      </InputLabel>
                      <CheckboxListContainer>
                        {/* All Products option */}
                        <CheckboxLabelHighlight $selected={allProductsSelected}>
                          <input
                            type="checkbox"
                            checked={allProductsSelected}
                            onChange={(e) => handleSelectAllProducts(e.target.checked)}
                          />
                          {t('hold.allProducts', { products: terms.products, count: availableProducts.length })}
                        </CheckboxLabelHighlight>
                        
                        <CheckboxListDivider />
                        
                        {/* Individual products */}
                        <CheckboxRow>
                          {availableProducts.map(product => (
                            <CheckboxLabel 
                              key={product.productName}
                              $selected={holdData.productNames.includes(product.productName)}
                            >
                              <input
                                type="checkbox"
                                checked={holdData.productNames.includes(product.productName)}
                                onChange={() => handleProductToggle(product.productName)}
                              />
                              {product.productName}
                            </CheckboxLabel>
                          ))}
                        </CheckboxRow>
                      </CheckboxListContainer>
                      {holdData.productNames.length > 0 && (
                        <BadgeContainer>
                          <span style={{ fontSize: '12px', color: theme.colors.neutral.text.secondary, marginRight: '8px' }}>
                            {t('hold.selected', { count: holdData.productNames.length, total: availableProducts.length })}
                          </span>
                          {allProductsSelected ? (
                            <ProductBadge $variant="warning">{t('hold.allProductsBadge', { products: terms.products })}</ProductBadge>
                          ) : (
                            holdData.productNames.map(productName => (
                              <ProductBadge key={productName}>{productName}</ProductBadge>
                            ))
                          )}
                        </BadgeContainer>
                      )}
                    </FormGroup>
                  )}

                  {/* Clean Point: the plant's choice (Plant Settings > Forms) */}
                  {asks.cleanPoint && (
                  <FormGroup>
                    <InputLabel>
                      {t('hold.cleanPoint')}
                      {needs.cleanPoint && <RequiredIndicator>*</RequiredIndicator>}
                    </InputLabel>
                    <TextInput
                      type="text"
                      value={holdData.cleanPoint}
                      onChange={(e) => setHoldData(prev => ({ 
                        ...prev, 
                        cleanPoint: e.target.value.slice(0, 100)
                      }))}
                      placeholder={t('hold.cleanPointPlaceholder')}
                      maxLength={100}
                    />
                    <HelperText>
                      {t('hold.cleanPointHelp')}
                    </HelperText>
                  </FormGroup>
                  )}

                  {/* Hold Tag Number: the plant's choice */}
                  {asks.tag && (
                  <FormGroup>
                    <InputLabel>
                      <Tag size={14} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle' }} />
                      {t('hold.tag')}
                      {needs.tag && <RequiredIndicator>*</RequiredIndicator>}
                    </InputLabel>
                    <TextInput
                      type="text"
                      value={holdData.holdTagNumber}
                      onChange={(e) => setHoldData(prev => ({ 
                        ...prev, 
                        holdTagNumber: e.target.value.slice(0, 50)
                      }))}
                      placeholder={t('hold.tagPlaceholder')}
                      maxLength={50}
                    />
                  </FormGroup>
                  )}

                  {/* How much is on hold, and where: one place or several, each with its lot */}
                  <HoldWhere idPrefix="answer-hold" value={holdData.where} onChange={where => setHoldData(prev => ({ ...prev, where }))} />
                </>
              )}

              <ButtonGroup>
                <SkipButton onClick={handleSkip}>
                  {t('hold.skip')}
                </SkipButton>
                <Button 
                  onClick={handleSubmit}
                  disabled={isSubmitting || !holdData.productOnHold}
                >
                  {isSubmitting ? t('common:actions.saving') : t('hold.save')}
                </Button>
              </ButtonGroup>

              <HelperText style={{ textAlign: 'center', marginTop: '-8px' }}>
                {t('hold.skipHelp')}
              </HelperText>
            </>
          )}
        </ModalFormContent>
      </Modal.Content>
    </Modal.Background>
  );
};

QualityHoldModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  onSkip: PropTypes.func,
  isSubmitting: PropTypes.bool,
  lineId: PropTypes.string,
  issueDescription: PropTypes.string,
  issueProblem: PropTypes.string
};

export default QualityHoldModal;
