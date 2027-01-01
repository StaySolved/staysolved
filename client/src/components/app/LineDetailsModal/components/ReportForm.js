// client/src/components/app/LineDetailsModal/components/ReportForm.js
// The "report a problem" form at the top of the line window: the line's most-reported
// problems as tiles, the problem search, then the station, tooling, comments and photos,
// and for a quality problem the tooling and products it affects. State and sending are
// in hooks/useReportForm.js.

import React from 'react';

import PropTypes from 'prop-types';

import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

import { AlertTriangle, Camera, HelpCircle, Loader, Search, X } from 'lucide-react';

import { formatFileSize } from '../../../../utils/imageProcessing';

import { useLocalName, useProblemName, usePlantTerms } from '../../../../hooks';

import {
  ButtonGroup,
  ActionButton,
  CharCount,
  SecondaryText,
  FormSection,
  FormGroup,
  InputLabel,
  TextArea,
  ModalSelect,
  RequiredIndicator,
  HelperText,
  SearchableSelect,
  SearchInput,
  SearchIcon,
  DropdownList,
  DropdownItem,
  CheckboxListContainer,
  CheckboxListDivider,
  CheckboxRow,
  CheckboxLabel,
  CheckboxLabelHighlight,
  FileInput,
  ProcessingStatus,
  FileList,
  FileItem,
  FileInfo,
  FileName,
  FileSize,
  FileActions,
  FileActionButton,
  CameraButtonLabel,
  InfoBox,
  InfoBoxContent,
  ModalLoadingContainer,
  Spin,
  AnswerInputs
} from '../../common';

import { mixins } from '../../../../styles/app/theme';
import { callKindIcon } from '../../../../utils/callKinds';

// The server's limit for a report's comment. The box stops there and counts down near it.
const MAX_COMMENT_LENGTH = 1000;

const ProblemTiles = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
`;

const ProblemTile = styled.button`
  min-height: 56px;
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[3]};
  border: 2px solid ${({ theme, $selected }) => ($selected ? theme.colors.secondary.main : theme.colors.site.line)};
  border-radius: ${({ theme }) => theme.site.radius.button};
  background: ${({ theme, $selected }) => ($selected ? theme.colors.site.orangeTint : theme.colors.site.surface)};
  color: ${({ theme }) => theme.colors.primary.text};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme, $selected }) => ($selected ? theme.typography.fontWeights.bold : theme.typography.fontWeights.semibold)};
  text-align: left;
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.secondary.main};
  }

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.secondary.main};
    outline-offset: 2px;
  }

  &:disabled {
    cursor: default;
    opacity: 0.6;
  }
`;

const TilesCaption = styled.p`
  margin: 0 0 ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// Quality form wrapper
const QualityFormWrapper = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
`;

export function ReportForm({ line, report }) {
  const { t } = useTranslation('issues');
  // What the plant chose for this form (Plant Settings > Forms)
  const asks = { station: report.setup.shows('station'), comments: report.setup.shows('comments'), photo: report.setup.shows('photo') };
  const needs = { comments: report.setup.needs('comments'), photo: report.setup.needs('photo') };
  const terms = usePlantTerms();
  // The plant's names in the person's language; the plant's own names stay the values
  const localName = useLocalName();
  const problemName = useProblemName();
  const { form, quality } = report;

  return (
    <FormSection {...report.watch}>
      {report.topProblems.length > 0 && (
        <>
          <TilesCaption>{t('report.tilesCaption')}</TilesCaption>
          <ProblemTiles role="group" aria-label={t('report.tilesLabel', { name: localName(line, 'name') })}>
            {report.topProblems.map(problem => (
              <ProblemTile
                key={problem._id || problem.problemName}
                type="button"
                $selected={form.selectedProblem === problem.problemName}
                aria-pressed={form.selectedProblem === problem.problemName}
                disabled={report.isSubmitting}
                onClick={() => report.selectProblem(problem)}
              >
                {localName(problem, 'problemName')}
              </ProblemTile>
            ))}
          </ProblemTiles>
        </>
      )}
      <SearchableSelect ref={report.combo.containerRef}>
        <SearchInput
          {...report.combo.inputProps}
          aria-label={t('report.searchPlaceholder')}
          value={form.searchTerm || (form.selectedKindId ? '' : problemName(form.selectedProblem))}
          onChange={(e) => {
            report.update({ searchTerm: e.target.value, isDropdownOpen: true });
          }}
          onFocus={() => report.update({ isDropdownOpen: true })}
          placeholder={report.problems.loading ? t('report.loadingProblems') : t('report.searchPlaceholder')}
          disabled={report.isSubmitting || report.problems.loading}
        />
        <SearchIcon aria-hidden="true">
          <Search size={18} />
        </SearchIcon>
        {report.listOpen && (
          <DropdownList {...report.combo.listProps}>
            {report.problems.filteredProblems.map((problem, index) => (
              <DropdownItem
                key={problem._id || problem.problemName}
                {...report.combo.optionProps(index, form.selectedProblem === problem.problemName)}
                onClick={() => report.selectProblem(problem)}
              >
                {localName(problem, 'problemName')}
              </DropdownItem>
            ))}
          </DropdownList>
        )}
      </SearchableSelect>

      {/* Nothing in the list fits, and the plant's other kinds of call: an icon and a word each */}
      <>
          <TilesCaption>{t('report.otherKinds')}</TilesCaption>
          <ProblemTiles role="group" aria-label={t('report.otherKinds')} data-testid="call-kinds">
            <ProblemTile type="button" $selected={form.somethingElse} aria-pressed={form.somethingElse} disabled={report.isSubmitting} onClick={report.selectSomethingElse}>
              <HelpCircle size={16} aria-hidden="true" /> {t('report.somethingElse')}
            </ProblemTile>
            {report.otherKinds.map((kind) => {
              const Icon = callKindIcon(kind);
              return (
                <ProblemTile
                  key={kind._id}
                  type="button"
                  $selected={form.selectedKindId === kind._id}
                  aria-pressed={form.selectedKindId === kind._id}
                  disabled={report.isSubmitting}
                  onClick={() => report.selectKind(kind)}
                >
                  <Icon size={16} aria-hidden="true" /> {localName(kind, 'name')}
                </ProblemTile>
              );
            })}
          </ProblemTiles>
      </>
      {form.somethingElse && (
        <FormGroup>
          <InputLabel htmlFor="report-own-words">{t('report.ownWords')}</InputLabel>
          <TextArea
            id="report-own-words"
            value={form.ownWords}
            onChange={event => report.update({ ownWords: event.target.value.slice(0, 300) })}
            maxLength={300}
            rows={2}
            disabled={report.isSubmitting}
          />
          <HelperText>{t('report.ownWordsHelp')}</HelperText>
        </FormGroup>
      )}

      {/* Recurrence mode banner */}
      {report.isRecurrenceMode && form.selectedProblem && (
        <InfoBox $variant="warning">
          <AlertTriangle size={18} />
          <InfoBoxContent>
            <strong>{t('report.recurringTitle')}</strong>
            <p>{t('report.recurringText', { line: terms.lower.line })}
            {report.matchingActiveIssue?.status === 'long_term_action' && t('report.recurringReopen')}</p>
          </InfoBoxContent>
        </InfoBox>
      )}

      {/* Station: only when this line's Line has stations in the asset tree */}
      {form.selectedProblem && report.stations.length > 0 && asks.station && (
        <FormGroup>
          <InputLabel htmlFor="report-station">{t('report.station')}</InputLabel>
          <ModalSelect
            id="report-station"
            value={form.selectedStationId}
            onChange={(e) => report.update({ selectedStationId: e.target.value })}
            disabled={report.isSubmitting}
          >
            <option value="">{t('report.wholeLine', { line: terms.lower.line })}</option>
            {report.stations.map((station) => (
              <option key={station._id} value={station._id}>
                {localName(station, 'name')}{station.assetType ? ` (${station.assetType})` : ''}
              </option>
            ))}
          </ModalSelect>
        </FormGroup>
      )}

      {/* Urgent, and who it asks for: asked once something is picked, never required */}
      {/* (the tick is outside the group below: a group names its first field by its first label) */}
      {form.selectedProblem && (
        <CheckboxRow>
          <CheckboxLabel $selected={form.urgent}>
            <input type="checkbox" checked={form.urgent} disabled={report.isSubmitting} onChange={event => report.update({ urgent: event.target.checked })} />
            {t('report.urgent')}
          </CheckboxLabel>
          {/* Stopped, or only running badly: asked, never required; a second tap takes it back */}
          {['stopped', 'running_badly'].map(state => (
            <CheckboxLabel key={state} $selected={form.lineState === state}>
              <input type="checkbox" checked={form.lineState === state} disabled={report.isSubmitting} onChange={event => report.update({ lineState: event.target.checked ? state : '' })} />
              {t(`report.lineState.${state}`, { line: terms.line })}
            </CheckboxLabel>
          ))}
        </CheckboxRow>
      )}
      {form.selectedProblem && (report.askable.trades.length > 0 || report.askable.people.length > 0) && (
        <FormGroup>
          <InputLabel htmlFor="report-ask-for">{t('report.askFor')}</InputLabel>
          <ModalSelect id="report-ask-for" value={form.askFor} disabled={report.isSubmitting} onChange={event => report.update({ askFor: event.target.value })}>
            <option value="">{t('report.askForNobody')}</option>
            {report.askable.trades.map(trade => <option key={trade._id} value={`trade:${trade._id}`}>{localName(trade, 'name')}</option>)}
            {report.askable.people.map(person => <option key={person._id} value={`person:${person._id}`}>{person.name}</option>)}
          </ModalSelect>
        </FormGroup>
      )}

      <div>
        {asks.comments && (
        <>
        <InputLabel htmlFor="report-comments">
          {needs.comments && t('report.commentsNeeded')}
          {!needs.comments && (report.isRecurrenceMode ? t('report.detailsRequired') : t('report.commentsOptional'))}
        </InputLabel>
        <TextArea
          id="report-comments"
          value={form.additionalComments}
          onChange={(e) => report.update({ additionalComments: e.target.value.slice(0, MAX_COMMENT_LENGTH) })}
          maxLength={MAX_COMMENT_LENGTH}
          placeholder={report.isRecurrenceMode
            ? t('report.detailsPlaceholder')
            : t('report.commentsPlaceholder')}
          disabled={report.isSubmitting}
          rows={3}
        />
        {form.additionalComments.length > MAX_COMMENT_LENGTH * 0.8 && (
          <CharCount $isNearLimit>{t('report.characters', { count: form.additionalComments.length, max: MAX_COMMENT_LENGTH })}</CharCount>
        )}
        </>
        )}
        {/* The plant's own fields on the report form */}
        <AnswerInputs
          fields={report.setup.fields}
          values={form.answers}
          onChange={(key, value) => report.update({ answers: { ...form.answers, [key]: value } })}
          columns={1}
          disabled={report.isSubmitting}
        />
        {needs.photo && asks.photo && <SecondaryText>{t('report.photoNeeded')}</SecondaryText>}
        {/* Visitors share the demo plant */}
        {report.demoLocked && <SecondaryText>{t('report.demoShared')}</SecondaryText>}
        <FileInput
          id="camera-input"
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => report.addFiles(e.target.files)}
          disabled={report.isSubmitting || report.isProcessingImages}
        />

        <FileInput
          id="file-input"
          type="file"
          multiple
          accept="image/*"
          onChange={(e) => report.addFiles(e.target.files)}
          disabled={report.isSubmitting || report.isProcessingImages}
        />

        {report.isProcessingImages && (
          <ProcessingStatus>{t('report.processingImages')}</ProcessingStatus>
        )}

        {form.selectedFiles.length > 0 && (
          <FileList>
            {form.selectedFiles.map((file, index) => (
              <FileItem key={`file-${file.name}-${file.lastModified || index}`}>
                <FileInfo>
                  <FileName>{file.name}</FileName>
                  <FileSize>{formatFileSize(file.size)}</FileSize>
                </FileInfo>
                <FileActions>
                  <FileActionButton
                    $variant="danger"
                    onClick={() => report.removeFile(index)}
                    title={t('report.removeFile')}
                    disabled={report.isProcessingImages}
                  >
                    <X size={16} />
                  </FileActionButton>
                </FileActions>
              </FileItem>
            ))}
          </FileList>
        )}
      </div>

      {/* Quality Tooling/Products Selection */}
      {form.selectedProblemIsQuality && (
        <div>
          {quality.toolingsLoading ? (
            <ModalLoadingContainer>
              <Spin><Loader size={24} /></Spin>
              <span>{t('report.loadingToolings', { toolings: terms.lower.toolings })}</span>
            </ModalLoadingContainer>
          ) : (
            <QualityFormWrapper>
              {/* Tooling is optional: a line may run none. Picking one narrows the products to what it makes. */}
              {quality.toolings.length > 0 && (
              <FormGroup>
                <InputLabel htmlFor="report-quality-tooling">
                  {t('report.selectTooling', { tooling: terms.tooling })}
                </InputLabel>
                <ModalSelect
                  id="report-quality-tooling"
                  value={quality.selectedTooling}
                  onChange={(e) => quality.selectTooling(e.target.value)}
                  disabled={report.isSubmitting}
                >
                  <option value="">{t('report.selectToolingOption', { tooling: terms.lower.tooling })}</option>
                  {quality.toolings.map((tooling) => (
                    <option key={tooling._id} value={tooling._id}>
                      {localName(tooling, 'name')}{tooling.description ? ` - ${tooling.description}` : ''}
                    </option>
                  ))}
                </ModalSelect>
              </FormGroup>
              )}

              {quality.offeredProducts.length === 0 && !quality.selectedTooling && (
                <HelperText>{t('report.noProductsText', { products: terms.lower.products, line: terms.lower.line })}</HelperText>
              )}

              {quality.offeredProducts.length > 0 && (
                <FormGroup>
                  <InputLabel>
                    {t('report.selectProducts', { products: terms.products })} <RequiredIndicator>*</RequiredIndicator>
                  </InputLabel>
                  {quality.productsWithActiveIssue.length > 0 && (
                    <HelperText $variant="warning">
                      {t('report.productsActive', { products: terms.lower.products })}
                    </HelperText>
                  )}
                  <CheckboxListContainer>
                    <CheckboxLabelHighlight $selected={quality.allAvailableSelected}>
                      <input
                        type="checkbox"
                        checked={quality.allAvailableSelected}
                        onChange={(e) => {
                          if (e.target.checked) {
                            quality.selectAllAvailableProducts();
                          } else {
                            quality.deselectAllProducts();
                          }
                        }}
                        disabled={report.isSubmitting || quality.availableProducts.length === 0}
                      />
                      {t('report.selectAllProducts', { products: terms.products, available: quality.availableProducts.length, total: quality.offeredProducts.length })}
                    </CheckboxLabelHighlight>

                    <CheckboxListDivider />

                    <CheckboxRow>
                      {quality.offeredProducts.map((product) => {
                        const isDisabled = quality.isProductDisabled(product.productName);
                        return (
                          <CheckboxLabel
                            key={product._id}
                            $selected={quality.isProductSelected(product._id)}
                            $disabled={isDisabled}
                          >
                            <input
                              type="checkbox"
                              checked={quality.isProductSelected(product._id)}
                              onChange={() => quality.toggleProduct(product._id)}
                              disabled={report.isSubmitting || isDisabled}
                            />
                            {localName(product, 'productName')}
                          </CheckboxLabel>
                        );
                      })}
                    </CheckboxRow>
                  </CheckboxListContainer>
                </FormGroup>
              )}
            </QualityFormWrapper>
          )}
        </div>
      )}

      <ButtonGroup>
        {!report.demoMode && asks.photo && (
          <ActionButton
            type="button"
            onClick={() => {
              const isMobile = navigator.userAgent.match(/iPhone|iPad|iPod|Android/i);
              document.getElementById(isMobile ? 'camera-input' : 'file-input').click();
            }}
            disabled={report.isSubmitting || report.isProcessingImages}
          >
            <Camera size={14} />
            <CameraButtonLabel />
          </ActionButton>
        )}
        <ActionButton
          $status={report.isRecurrenceMode ? 'in_progress' : 'resolved'}
          onClick={report.submit}
          disabled={
            report.isSubmitting ||
            !form.selectedProblem ||
            report.isProcessingImages ||
            (form.selectedProblemIsQuality && !quality.isValid)
          }
        >
          {report.submitText}
        </ActionButton>
      </ButtonGroup>
    </FormSection>
  );
}

ReportForm.propTypes = {
  line: PropTypes.object.isRequired,
  // What useReportForm returns
  report: PropTypes.object.isRequired
};

export default ReportForm;
