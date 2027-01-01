// client/src/components/app/common/Modal/Modal.js

// Every window is a Modal.Background holding a Modal.Content. They behave as dialogs
//: the content is role="dialog" with aria-modal, named by its
// title, and takes focus when it opens; focus goes back to what opened it when it closes;
// Tab stays inside and Escape closes only the window on top (dialogStack.js). The backdrop's
// onClick is the window's close: a tap on the backdrop calls it only when the press started
// and ended there, and never once something was typed in the window, so a near-miss can't
// throw away a half-written report.

import React, { forwardRef, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import i18n from '../../../../i18n';
import { mixins } from '../../../../styles/app/theme';
import { pushDialog } from './dialogStack';

let titleIds = 0;

/** Sets a ref of either kind */
const assignRef = (ref, value) => {
  if (typeof ref === 'function') ref(value);
  else if (ref) ref.current = value;
};

const Backdrop = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: ${({ theme }) => theme.colors.overlay};
  ${mixins.flexCenter};
  z-index: ${({ theme }) => theme.zIndex.modal};
  padding: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[2]};
  }
`;

const Content = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  padding: ${({ theme }) => theme.spacing[4]};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  box-shadow: ${({ theme }) => theme.shadows.lg};
  width: 100%;
  max-width: 500px;
  max-height: 90vh;
  overflow-y: auto;
  position: relative;

  /* The window takes focus when it opens so screen readers read its title; it isn't a control */
  &:focus {
    outline: none;
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
    max-width: 100%;
  }

  /* Scrollbar styling */
  &::-webkit-scrollbar {
    width: 8px;
  }

  &::-webkit-scrollbar-track {
    background: ${({ theme }) => theme.colors.neutral.background};
  }

  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) => theme.colors.neutral.border};
    border-radius: 4px;
  }
`;

/** The dark backdrop: one open window. onClick is its close (see the file's header). */
export const ModalBackground = forwardRef(function ModalBackground({ onClick, onMouseDown, onInput, onChange, children, ...props }, ref) {
  const elementRef = useRef(null);
  const closeRef = useRef(onClick);
  closeRef.current = onClick;
  const pressedOnBackdrop = useRef(false);
  const edited = useRef(false);

  const setRef = useCallback((element) => {
    elementRef.current = element;
    assignRef(ref, element);
  }, [ref]);

  // Open: join the stack, take focus; closed: leave it, give focus back
  useEffect(() => {
    const element = elementRef.current;
    if (!element) return undefined;
    const opener = document.activeElement;
    const leave = pushDialog({
      element,
      close: () => closeRef.current?.({ target: element, currentTarget: element, stopPropagation() {}, preventDefault() {} })
    });
    const dialog = element.querySelector('[role="dialog"]') || element;
    if (!element.contains(document.activeElement)) dialog.focus?.({ preventScroll: true });
    return () => {
      leave();
      if (opener?.isConnected && typeof opener.focus === 'function') opener.focus({ preventScroll: true });
    };
  }, []);

  // Typing in this window (not in a window opened on top of it) protects it from a backdrop tap
  const ownWindow = target => target?.closest?.('[data-modal-backdrop]') === elementRef.current;
  const markEdited = (event) => { if (ownWindow(event.target)) edited.current = true; };

  return (
    <Backdrop
      {...props}
      ref={setRef}
      data-modal-backdrop=""
      onMouseDown={(event) => {
        pressedOnBackdrop.current = event.target === event.currentTarget;
        onMouseDown?.(event);
      }}
      onInput={(event) => { markEdited(event); onInput?.(event); }}
      onChange={(event) => { markEdited(event); onChange?.(event); }}
      onClick={(event) => {
        const onBackdrop = event.target === event.currentTarget && pressedOnBackdrop.current;
        pressedOnBackdrop.current = false;
        if (!onClick) return;
        // Clicks inside the window that reach here (a few windows don't stop them) still count
        if (event.target !== event.currentTarget) { onClick(event); return; }
        if (onBackdrop && !edited.current) onClick(event);
      }}
    >
      {children}
    </Backdrop>
  );
});

/** The window itself: a dialog named by its title */
export const ModalContent = forwardRef(function ModalContent({ children, ...props }, ref) {
  const elementRef = useRef(null);
  const setRef = useCallback((element) => {
    elementRef.current = element;
    assignRef(ref, element);
  }, [ref]);

  // Named by its first heading (Modal.Title), unless the window names itself
  useLayoutEffect(() => {
    const element = elementRef.current;
    if (!element || props['aria-label'] || props['aria-labelledby']) return;
    const heading = element.querySelector('h1, h2, h3, h4, h5, h6');
    if (!heading) return;
    if (!heading.id) { titleIds += 1; heading.id = `modal-title-${titleIds}`; }
    element.setAttribute('aria-labelledby', heading.id);
  });

  return (
    <Content role="dialog" aria-modal="true" tabIndex={-1} {...props} ref={setRef}>
      {children}
    </Content>
  );
});

ModalBackground.propTypes = {
  onClick: PropTypes.func,
  onMouseDown: PropTypes.func,
  onInput: PropTypes.func,
  onChange: PropTypes.func,
  children: PropTypes.node
};

ModalContent.propTypes = {
  children: PropTypes.node,
  'aria-label': PropTypes.string,
  'aria-labelledby': PropTypes.string
};

export const ModalHeader = styled.div`
  ${mixins.flexBetween};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  padding-bottom: ${({ theme }) => theme.spacing[3]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    margin-bottom: ${({ theme }) => theme.spacing[3]};
  }
`;

export const ModalTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.primary.text};
  margin: 0;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  }
`;

export const CloseButton = styled.button.attrs(props => ({
  type: 'button',
  'aria-label': props['aria-label'] || i18n.t('common:shared.close')
}))`
  background: none;
  border: none;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  cursor: pointer;
  padding: ${({ theme }) => theme.spacing[1]};
  line-height: 1;
  transition: color ${({ theme }) => theme.transitions.base};
  /* 44px square, easy to hit with gloves */
  ${mixins.flexCenter};
  min-width: 44px;
  min-height: 44px;
  flex-shrink: 0;

  &:focus-visible {
    ${mixins.focusRing}
  }

  &:hover {
    color: ${({ theme }) => theme.colors.neutral.text.primary};
  }
`;

const Modal = {
  Background: ModalBackground,
  Content: ModalContent,
  Header: ModalHeader,
  Title: ModalTitle,
  CloseButton: CloseButton,
};

export default Modal;