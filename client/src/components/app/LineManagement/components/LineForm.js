// client/src/components/app/LineManagement/components/LineForm.js

import React, { useState, useCallback, useEffect, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { api, ApiError } from '../../../../utils/apiClient';
import { usePlantTerms, useLocalName } from '../../../../hooks';
import {
  ErrorMessage,
  SuccessMessage,
  FormGroup,
  InputLabel,
  HelperText,
  Select,
  Spin,
  TranslatedNamesFields
} from '../../common';
import {
  Form,
  StyledInput,
  SubmitButton
} from '../../AssetManagement/shared';
import validationRules from '../../../../utils/validationRules';
import { Plus, RefreshCw, Save } from 'lucide-react';
import { errorMessage as errorMessageFor } from '../../../../i18n/errors';

const CharacterCount = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme, $isNearLimit }) =>
    $isNearLimit ? theme.colors.status.warning : theme.colors.neutral.text.secondary};
  text-align: right;
`;

const LineForm = ({
  existingLine = null,
  onLineAdded = () => {},
  onLineUpdated = () => {},
  onError = () => {},
  onClearMessages = () => {}
}) => {
  const { t } = useTranslation('assets');
  const isEditMode = !!existingLine;
  const terms = usePlantTerms();

  const [lineName, setLineName] = useState(existingLine?.name || '');
  // Names in other languages
  const [names, setNames] = useState(existingLine?.names || {});
  // A line's kind is a type of the plant's tree, and its place the node it sits under
  // (an area, or the plant). The server says what there is to pick from.
  const localName = useLocalName();
  const [choices, setChoices] = useState({ kinds: [], places: [], defaultPlace: null });
  const [kindId, setKindId] = useState(existingLine?.kind?._id || '');
  const [placeId, setPlaceId] = useState(existingLine?.parent || '');
  const [localError, setLocalError] = useState(null);
  const [localSuccess, setLocalSuccess] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let showing = true;
    api.lines.choices()
      .then(({ data }) => {
        if (!showing) return;
        setChoices(data);
        // A new line starts as the plant's first kind, where the plant's other lines are
        setKindId(current => current || data.kinds[0]?._id || '');
        if (!existingLine) setPlaceId(current => current || data.defaultPlace || '');
      })
      // Without the choices the form still adds a line: of the plant's first kind, at the top
      .catch(() => {});
    return () => { showing = false; };
  }, [existingLine]);

  // Update form when existingLine changes
  useEffect(() => {
    if (existingLine) {
      setLineName(existingLine.name || '');
      setNames(existingLine.names || {});
      setKindId(existingLine.kind?._id || '');
      setPlaceId(existingLine.parent || '');
    }
  }, [existingLine]);

  const showKinds = choices.kinds.length > 1;
  const showPlaces = choices.places.length > 0;

  const clearLocalMessages = useCallback(() => {
    setLocalError(null);
    setLocalSuccess(null);
    onClearMessages?.();
  }, [onClearMessages]);

  const validateInput = useCallback((value) => {
    return validationRules.lineName(value, terms.line);
  }, [terms]);

  const handleInputChange = useCallback((e) => {
    const value = e.target.value;
    setLineName(value);
    clearLocalMessages();
  }, [clearLocalMessages]);

  const handleSubmit = useCallback(async (e) => {
    e.preventDefault();

    clearLocalMessages();

    const error = validateInput(lineName);
    if (error) {
      setLocalError(error);
      return;
    }

    setIsSubmitting(true);

    try {
      const payload = {
        name: lineName.trim(),
        names,
        ...(showKinds && kindId && { typeId: kindId }),
        ...(showPlaces && { parentId: placeId || null })
      };

      let response;
      if (isEditMode) {
        response = await api.lines.update(existingLine._id, payload);
        setLocalSuccess(t('lineForm.updatedSuccessfully', { line: terms.line }));
        onLineUpdated?.(response.data);
      } else {
        response = await api.lines.create(payload);
        // The kind and the place stay: the next line is often beside this one
        setLineName('');
        setNames({});
        setLocalSuccess(t('lineForm.addedSuccessfully', { line: terms.line }));
        onLineAdded?.(response.data);
      }

      setTimeout(() => {
        setLocalSuccess(null);
      }, 3000);

    } catch (err) {
      console.error(`Error ${isEditMode ? 'updating' : 'adding'} line:`, err);
      const fallbackKey = isEditMode ? 'assets:lineForm.updateFailed' : 'assets:lineForm.addFailed';
      const values = { line: terms.lower.line };
      const errorMessage = err instanceof ApiError ? errorMessageFor(err, fallbackKey, values) : t(fallbackKey, values);

      setLocalError(errorMessage);
      onError?.(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  }, [lineName, names, kindId, placeId, showKinds, showPlaces, isEditMode, existingLine, validateInput, clearLocalMessages, onLineAdded, onLineUpdated, onError, terms, t]);

  const isFormValid = useMemo(() => {
    return lineName.trim() && !validateInput(lineName);
  }, [lineName, validateInput]);

  return (
    <Form onSubmit={handleSubmit} noValidate>
      <FormGroup>
        <InputLabel htmlFor="line-name">
          {t('lineForm.name', { line: terms.line })}
        </InputLabel>
        <StyledInput
          id="line-name"
          type="text"
          placeholder={t('lineForm.enterName', { line: terms.lower.line })}
          value={lineName}
          onChange={handleInputChange}
          required
          disabled={isSubmitting}
          data-testid="line-name-input"
          maxLength={50}
        />
        <CharacterCount $isNearLimit={lineName.length > 40}>
          {t('lineForm.n50Characters', { count: lineName.length })}
        </CharacterCount>
        <HelperText>
          {t('lineForm.useAClearUniqueName')}
        </HelperText>
      </FormGroup>

      <TranslatedNamesFields value={names} onChange={setNames} idPrefix="line" disabled={isSubmitting} />

      {showKinds && (
        <FormGroup>
          <InputLabel htmlFor="line-kind">{t('lineForm.kind', { line: terms.lower.line })}</InputLabel>
          <Select id="line-kind" value={kindId} onChange={e => setKindId(e.target.value)} disabled={isSubmitting}>
            {choices.kinds.map(kind => <option key={kind._id} value={kind._id}>{localName(kind, 'name')}</option>)}
          </Select>
          <HelperText>{t('lineForm.kindHelp')}</HelperText>
        </FormGroup>
      )}

      {showPlaces && (
        <FormGroup>
          <InputLabel htmlFor="line-place">{t('lineForm.place')}</InputLabel>
          <Select id="line-place" value={placeId} onChange={e => setPlaceId(e.target.value)} disabled={isSubmitting}>
            <option value="">{t('lineForm.placeTop')}</option>
            {choices.places.map(place => <option key={place._id} value={place._id}>{place.path}</option>)}
          </Select>
          <HelperText>{t('lineForm.placeHelp', { lines: terms.lower.lines })}</HelperText>
        </FormGroup>
      )}

      <SubmitButton
        type="submit"
        disabled={isSubmitting || !isFormValid}
        data-testid={isEditMode ? "update-line-button" : "add-line-button"}
      >
        {isSubmitting ? (
          <>
            <Spin><RefreshCw size={16} /></Spin>
            {isEditMode ? t('lineForm.updating') : t('lineForm.adding')}
          </>
        ) : (
          <>
            {isEditMode ? <Save size={16} /> : <Plus size={16} />}
            {isEditMode ? t('lineForm.update', { line: terms.line }) : t('lineForm.add', { line: terms.line })}
          </>
        )}
      </SubmitButton>

      {localError && (
        <ErrorMessage role="alert">
          {localError}
        </ErrorMessage>
      )}
      {localSuccess && (
        <SuccessMessage role="alert">
          {localSuccess}
        </SuccessMessage>
      )}
    </Form>
  );
};

LineForm.propTypes = {
  existingLine: PropTypes.shape({
    _id: PropTypes.string,
    name: PropTypes.string,
    names: PropTypes.object,
    kind: PropTypes.shape({ _id: PropTypes.string, name: PropTypes.string }),
    // The node it sits under: an area, the plant, or nothing
    parent: PropTypes.string
  }),
  onLineAdded: PropTypes.func,
  onLineUpdated: PropTypes.func,
  onError: PropTypes.func,
  onClearMessages: PropTypes.func,
};

export default React.memo(LineForm);
