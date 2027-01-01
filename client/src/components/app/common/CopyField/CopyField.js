// client/src/components/app/common/CopyField/CopyField.js
// A value someone has to copy: an address, an id, a token that is shown once. The value in
// a box, with a button that copies it and shows a tick for two seconds.
//
//   <CopyField label={t('...')} value={token} copyLabel={t('...')} />
//
// A browser only lets a page copy on https (or localhost). On a plant's plain http
// address the button selects the value instead, ready for Ctrl+C.

// 1. React and React hooks
import React, { useCallback, useEffect, useRef, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';

// 4. Icons
import { Copy, Check } from 'lucide-react';

// 7. Styles
import { mixins } from '../../../../styles/app/theme';

const SHOW_TICK_MS = 2000;

const Wrapper = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
  min-width: 0;
`;

const Label = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const Box = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[3]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme }) => theme.colors.neutral.background.dark};
`;

const Value = styled.code`
  flex: 1;
  min-width: 0;
  font-family: ${({ theme }) => theme.typography.fontFamily.mono};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  word-break: break-all;
`;

const CopyButton = styled.button`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  cursor: pointer;

  &:focus-visible {
    ${mixins.focusRing}
  }

  /* Inside an info box, which colours its icons: this one keeps the button's colour */
  && svg {
    color: inherit;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.primary.text};
    border-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

function CopyField({ label, value, copyLabel }) {
  const [copied, setCopied] = useState(false);
  const valueRef = useRef(null);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), SHOW_TICK_MS);
    } catch (err) {
      // No clipboard here (plain http): select the value so it can be copied by hand
      const selection = window.getSelection();
      selection.removeAllRanges();
      const range = document.createRange();
      range.selectNodeContents(valueRef.current);
      selection.addRange(range);
    }
  }, [value]);

  return (
    <Wrapper>
      {label && <Label>{label}</Label>}
      <Box>
        <Value ref={valueRef}>{value}</Value>
        <CopyButton type="button" onClick={copy} title={copyLabel} aria-label={copyLabel}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
        </CopyButton>
      </Box>
    </Wrapper>
  );
}

CopyField.propTypes = {
  label: PropTypes.string,
  value: PropTypes.string.isRequired,
  // What the button does, for its tooltip and for a screen reader
  copyLabel: PropTypes.string.isRequired
};

export default CopyField;
