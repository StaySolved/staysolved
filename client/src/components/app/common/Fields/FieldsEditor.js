// client/src/components/app/common/Fields/FieldsEditor.js
// Where a plant writes its own fields for a form (utils/fields.js): a name, the kind of
// answer, whether it is needed, and what goes with the kind (a unit, the options). The
// form that shows it keeps the list and sends it as it is. A saved field keeps its kind,
// and one that is removed is retired: records that answered it keep their answers, and it
// can be asked again.

// 1. React and React hooks
import React, { useRef, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useLists } from '../../../../hooks/useList';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';

// 5. API and utilities
import { RECORD_FIELD_TYPES } from '../../../../utils/fields';

// 7. Common components
import Button from '../Button/Button';
import Input, { Select } from '../Input/Input';
import { HelperText, SimpleCheckbox } from '../Form/ModalFormComponents';
import TranslatedNamesFields from '../Language/TranslatedNamesFields';

const List = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const Row = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme, $retired }) => ($retired ? theme.colors.neutral.background.light : 'transparent')};
`;

const Line = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};

  & + & {
    margin-top: ${({ theme }) => theme.spacing[2]};
  }
`;

const Grow = styled.div`
  flex: 1 1 180px;
  min-width: 0;
`;

const Spacer = styled.span`
  flex: 1;
`;

const Narrow = styled.div`
  flex: 0 1 220px;
`;

const Retired = styled(List)`
  margin-top: ${({ theme }) => theme.spacing[3]};
`;

const Kind = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const Option = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme, $retired }) => ($retired ? theme.colors.neutral.text.secondary : theme.colors.neutral.text.primary)};
  text-decoration: ${({ $retired }) => ($retired ? 'line-through' : 'none')};
`;

const Bare = styled.button`
  display: inline-flex;
  align-items: center;
  padding: ${({ theme }) => theme.spacing[1]};
  border: 0;
  background: none;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  cursor: pointer;
`;

const idOf = field => field.key || field.uid;

/**
 * @param {Object} props
 * @param {Object[]} props.fields - the list, saved fields and new ones
 * @param {Function} props.onChange - called with the whole new list
 * @param {string[]} [props.types] - the kinds of answer this form may ask
 * @param {boolean} [props.disabled]
 * @param {boolean} [props.withHeadings] - each field can sit under a heading
 * @param {Object[]} [props.watchable] - [{ key, name }]: the products' limits a reading can follow, where the
 *   form is an inspection (a reading then also takes a warning limit and a sample size)
 * @param {boolean} [props.withSteps] - each field is a step: the minutes it is expected to take, and the steps that come first
 */
function FieldsEditor({ fields, onChange, types = RECORD_FIELD_TYPES, disabled = false, withHeadings = false, askNeeded = true, withSteps = false, watchable = null }) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [type, setType] = useState(types[0]);
  // For a field that chooses from one of the plant's lists: which list
  const lists = useLists();
  const [listKey, setListKey] = useState('');
  const [open, setOpen] = useState(null);
  const [optionText, setOptionText] = useState({});
  const made = useRef(0);

  const asked = fields.filter(field => !field.retired);
  const retired = fields.filter(field => field.retired);
  const put = next => onChange([...next, ...retired.filter(field => !next.includes(field))]);
  const change = (field, values) => onChange(fields.map(one => (one === field ? { ...one, ...values } : one)));

  const add = () => {
    if (!name.trim()) return;
    made.current += 1;
    put([...asked, { uid: `new-${made.current}`, name: name.trim(), type, required: false, ...(type === 'choice' ? { options: [] } : {}), ...(type === 'list' ? { list: listKey } : {}) }]);
    setName('');
  };
  const move = (index, by) => {
    const next = [...asked];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    put(next);
  };
  // A saved field is retired, not lost; a new one just goes
  const remove = field => (field.key ? onChange([...asked.filter(one => one !== field), ...retired, { ...field, retired: true }]) : onChange(fields.filter(one => one !== field)));
  const askAgain = field => onChange([...asked, { ...field, retired: false }, ...retired.filter(one => one !== field)]);

  const addOption = (field) => {
    const text = (optionText[idOf(field)] || '').trim();
    if (!text || (field.options || []).some(option => option.name.toLowerCase() === text.toLowerCase())) return;
    change(field, { options: [...(field.options || []), { name: text }] });
    setOptionText(prev => ({ ...prev, [idOf(field)]: '' }));
  };
  // A saved option is retired (things that picked it keep it); a new one just goes
  const dropOption = (field, option) => change(field, {
    options: option.key
      ? field.options.map(one => (one === option ? { ...one, retired: !one.retired } : one))
      : field.options.filter(one => one !== option)
  });

  return (
    <div data-testid="fields-editor">
      {asked.length > 0 && (
        <List>
          {asked.map((field, index) => (
            <Row key={idOf(field)} data-field={idOf(field)}>
              <Line>
                <Grow>
                  <Input
                    aria-label={t('fields.name')}
                    value={field.name}
                    maxLength={80}
                    disabled={disabled}
                    onChange={event => change(field, { name: event.target.value })}
                  />
                </Grow>
              </Line>
              <Line>
                <Kind>{t(`fields.types.${field.type}`)}</Kind>
                {askNeeded && (
                  <SimpleCheckbox>
                    <input type="checkbox" checked={Boolean(field.required)} disabled={disabled} onChange={event => change(field, { required: event.target.checked })} />
                    {t('fields.required')}
                  </SimpleCheckbox>
                )}
                <Spacer />
                <Bare type="button" disabled={disabled || index === 0} onClick={() => move(index, -1)} aria-label={t('fields.moveUp', { name: field.name })}><ArrowUp size={16} aria-hidden="true" /></Bare>
                <Bare type="button" disabled={disabled || index === asked.length - 1} onClick={() => move(index, 1)} aria-label={t('fields.moveDown', { name: field.name })}><ArrowDown size={16} aria-hidden="true" /></Bare>
                <Bare type="button" disabled={disabled} onClick={() => remove(field)} aria-label={t('fields.remove', { name: field.name })}><X size={16} aria-hidden="true" /></Bare>
              </Line>

              {(field.type === 'number' || field.type === 'reading') && (
                <Line>
                  <Grow>
                    <Input aria-label={t('fields.unit')} placeholder={t('fields.unitExample')} value={field.unit || ''} maxLength={20} disabled={disabled} onChange={event => change(field, { unit: event.target.value })} />
                  </Grow>
                  {field.type === 'reading' && (
                    <>
                      <Grow>
                        <Input type="number" step="any" aria-label={t('fields.lowest')} placeholder={t('fields.lowest')} value={field.min ?? ''} disabled={disabled} onChange={event => change(field, { min: event.target.value })} />
                      </Grow>
                      <Grow>
                        <Input type="number" step="any" aria-label={t('fields.highest')} placeholder={t('fields.highest')} value={field.max ?? ''} disabled={disabled} onChange={event => change(field, { max: event.target.value })} />
                      </Grow>
                    </>
                  )}
                </Line>
              )}

              {watchable && field.type === 'reading' && (
                <>
                  <Line data-inspect={idOf(field)}>
                    <Grow>
                      <Input type="number" step="any" aria-label={t('fields.warnLowest')} placeholder={t('fields.warnLowest')} value={field.warnMin ?? ''} disabled={disabled} onChange={event => change(field, { warnMin: event.target.value })} />
                    </Grow>
                    <Grow>
                      <Input type="number" step="any" aria-label={t('fields.warnHighest')} placeholder={t('fields.warnHighest')} value={field.warnMax ?? ''} disabled={disabled} onChange={event => change(field, { warnMax: event.target.value })} />
                    </Grow>
                    <Grow>
                      <Input type="number" min={1} max={32} step={1} aria-label={t('fields.pieces')} placeholder={t('fields.pieces')} value={field.pieces ?? ''} disabled={disabled || Boolean(field.key && field.pieces)} onChange={event => change(field, { pieces: event.target.value })} />
                    </Grow>
                  </Line>
                  {watchable.length > 0 && (
                    <Line>
                      <Grow>
                        <Select aria-label={t('fields.follows')} value={field.watch || ''} disabled={disabled} onChange={event => change(field, { watch: event.target.value })}>
                          <option value="">{t('fields.ownLimits')}</option>
                          {watchable.map(limit => <option key={limit.key} value={`product:${limit.key}`}>{t('fields.followsProduct', { name: limit.name })}</option>)}
                        </Select>
                      </Grow>
                    </Line>
                  )}
                </>
              )}

              {withHeadings && (
                <Line>
                  <Grow>
                    <Input aria-label={t('fields.heading')} placeholder={t('fields.headingExample')} value={field.group || ''} maxLength={40} disabled={disabled} onChange={event => change(field, { group: event.target.value })} />
                  </Grow>
                </Line>
              )}

              {withSteps && (
                <Line>
                  <Grow>
                    <Input type="number" min={0} max={1440} step={1} aria-label={t('fields.minutes')} placeholder={t('fields.minutes')} value={field.minutes ?? ''} disabled={disabled} onChange={event => change(field, { minutes: event.target.value })} />
                  </Grow>
                </Line>
              )}
              {withSteps && asked.length > 1 && (
                <Line data-after={idOf(field)}>
                  <Kind>{t('fields.comesAfter')}</Kind>
                  {asked.filter(other => other !== field).map(other => (
                    <SimpleCheckbox key={idOf(other)}>
                      <input
                        type="checkbox"
                        checked={(field.after || []).includes(idOf(other))}
                        disabled={disabled}
                        onChange={event => change(field, { after: event.target.checked ? [...(field.after || []), idOf(other)] : (field.after || []).filter(one => one !== idOf(other)) })}
                      />
                      {other.name}
                    </SimpleCheckbox>
                  ))}
                </Line>
              )}

              {field.type === 'choice' && (
                <>
                  <Line>
                    {(field.options || []).map(option => (
                      <Option key={option.key || option.name} $retired={option.retired}>
                        {option.name}
                        <Bare type="button" disabled={disabled} onClick={() => dropOption(field, option)} aria-label={option.retired ? t('fields.offerAgain', { name: option.name }) : t('fields.remove', { name: option.name })}>
                          {option.retired ? <Plus size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
                        </Bare>
                      </Option>
                    ))}
                  </Line>
                  <Line>
                    <Grow>
                      <Input
                        aria-label={t('fields.addOption')}
                        placeholder={t('fields.optionPlaceholder')}
                        value={optionText[idOf(field)] || ''}
                        maxLength={80}
                        disabled={disabled}
                        onChange={event => setOptionText(prev => ({ ...prev, [idOf(field)]: event.target.value }))}
                        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addOption(field); } }}
                      />
                    </Grow>
                    <Button type="button" $variant="outline" $size="sm" disabled={disabled} onClick={() => addOption(field)}>{t('fields.addOption')}</Button>
                  </Line>
                </>
              )}

              <Line>
                <Button type="button" $variant="ghost" $size="sm" aria-expanded={open === idOf(field)} onClick={() => setOpen(open === idOf(field) ? null : idOf(field))}>
                  {open === idOf(field) ? t('fields.less') : t('fields.more')}
                </Button>
              </Line>
              {open === idOf(field) && (
                <>
                  <Line>
                    <Grow>
                      <Input aria-label={t('fields.help')} placeholder={t('fields.help')} value={field.help || ''} maxLength={300} disabled={disabled} onChange={event => change(field, { help: event.target.value })} />
                    </Grow>
                  </Line>
                  <TranslatedNamesFields value={field.names || {}} onChange={names => change(field, { names })} idPrefix={`field-${idOf(field)}`} disabled={disabled} />
                </>
              )}
            </Row>
          ))}
        </List>
      )}

      <Line>
        <Grow>
          <Input
            aria-label={t('fields.newName')}
            placeholder={t('fields.newName')}
            value={name}
            maxLength={80}
            disabled={disabled}
            onChange={event => setName(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add(); } }}
          />
        </Grow>
        <Narrow>
          <Select aria-label={t('fields.kind')} value={type} disabled={disabled} onChange={event => setType(event.target.value)}>
            {types.map(one => <option key={one} value={one}>{t(`fields.types.${one}`)}</option>)}
          </Select>
        </Narrow>
        {type === 'list' && (
          <Narrow>
            <Select aria-label={t('fields.whichList')} value={listKey} disabled={disabled} onChange={event => setListKey(event.target.value)}>
              <option value="">{t('fields.whichList')}</option>
              {lists.map(one => <option key={one.key} value={one.key}>{one.name}</option>)}
            </Select>
          </Narrow>
        )}
        <Button type="button" $variant="outline" $size="sm" disabled={disabled || !name.trim() || (type === 'list' && !listKey)} onClick={add}>
          <Plus size={14} aria-hidden="true" /> {t('fields.add')}
        </Button>
      </Line>
      <HelperText>{t('fields.kindFixed')}</HelperText>

      {retired.length > 0 && (
        <Retired data-testid="fields-retired">
          <HelperText>{t('fields.retiredNote')}</HelperText>
          {retired.map(field => (
            <Row key={idOf(field)} $retired>
              <Line>
                <Grow>{field.name} <Kind>{t(`fields.types.${field.type}`)}</Kind></Grow>
                <Button type="button" $variant="outline" $size="sm" disabled={disabled} onClick={() => askAgain(field)}>{t('fields.askAgain')}</Button>
              </Line>
            </Row>
          ))}
        </Retired>
      )}
    </div>
  );
}

FieldsEditor.propTypes = {
  fields: PropTypes.arrayOf(PropTypes.object).isRequired,
  onChange: PropTypes.func.isRequired,
  types: PropTypes.arrayOf(PropTypes.string),
  disabled: PropTypes.bool,
  // Each field can sit under a heading (a setup sheet groups its settings)
  withHeadings: PropTypes.bool,
  // Each field is a step of a checklist: expected minutes, and the steps that come first
  withSteps: PropTypes.bool,
  // The products' limits a reading can follow (an inspection check)
  watchable: PropTypes.arrayOf(PropTypes.object),
  // False where nothing is ever refused for an empty field (a setup sheet is filled a value at a time)
  askNeeded: PropTypes.bool
};

export default FieldsEditor;
