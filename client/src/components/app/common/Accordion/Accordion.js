// client/src/components/app/common/Accordion/Accordion.js

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { ChevronRight } from 'lucide-react';
import { mixins } from '../../../../styles/app/theme';

// Helper function to get variant colors
const getVariantColor = (variant, theme) => {
  switch (variant) {
    // Generic status variants (for reuse across dashboards)
    case 'warning':
    case 'orange':
    case 'fire':
    case 'hazard':
      return '#F59E0B';
    case 'success':
    case 'green':
    case 'environmental':
      return theme.colors.status.success;
    case 'info':
    case 'blue':
      return '#3B82F6';
    case 'error':
    case 'red':
    case 'injury':
      return theme.colors.status.error;
    case 'purple':
    case 'damage':
    case 'security':
      return '#8B5CF6';
    default:
      return theme.colors.neutral.text.secondary;
  }
};

const AccordionContainer = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  padding: ${({ theme }) => theme.spacing[4]};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[6]};
  }
`;

// Standalone section that can be used outside AccordionContainer
const AccordionSection = styled.div`
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  overflow: hidden;
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  
  &:last-child {
    margin-bottom: 0;
  }
`;

const AccordionHeader = styled.button`
  width: 100%;
  ${mixins.flexBetween};
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  background-color: ${({ $isOpen, $variant, theme }) => {
    const color = getVariantColor($variant, theme);
    return $isOpen ? `${color}15` : theme.colors.neutral.background.light;
  }};
  border: none;
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};
  
  &:hover {
    background-color: ${({ $variant, theme }) => {
      const color = getVariantColor($variant, theme);
      return `${color}20`;
    }};
  }
`;

const AccordionTitle = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const AccordionIcon = styled.div`
  color: ${({ $variant, theme }) => getVariantColor($variant, theme)};
  display: flex;
  align-items: center;
`;

const AccordionBadge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 24px;
  padding: 0 ${({ theme }) => theme.spacing[2]};
  background-color: ${({ $variant, theme }) => getVariantColor($variant, theme)};
  color: white;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  margin-left: ${({ theme }) => theme.spacing[2]};
`;

const ChevronIcon = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  transition: transform ${({ theme }) => theme.transitions.base};
  transform: ${({ $isOpen }) => $isOpen ? 'rotate(90deg)' : 'rotate(0deg)'};
  display: flex;
  align-items: center;
`;

const AccordionContent = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
`;

// Main Accordion Container Component
export function Accordion({ children, ...props }) {
  return <AccordionContainer {...props}>{children}</AccordionContainer>;
}

// Accordion Item Component
export function AccordionItem({ 
  title, 
  icon: Icon, 
  variant = 'default', 
  isOpen, 
  onToggle, 
  count,
  children 
}) {
  return (
    <AccordionSection>
      <AccordionHeader 
        type="button"
        $isOpen={isOpen}
        $variant={variant}
        onClick={onToggle}
      >
        <AccordionTitle>
          <AccordionIcon $variant={variant}>
            <Icon size={20} />
          </AccordionIcon>
          {title}
          {count !== undefined && (
            <AccordionBadge $variant={variant}>{count}</AccordionBadge>
          )}
        </AccordionTitle>
        <ChevronIcon $isOpen={isOpen}>
          <ChevronRight size={20} />
        </ChevronIcon>
      </AccordionHeader>
      {isOpen && (
        <AccordionContent>
          {children}
        </AccordionContent>
      )}
    </AccordionSection>
  );
}

Accordion.propTypes = {
  children: PropTypes.node
};

AccordionItem.propTypes = {
  title: PropTypes.node,
  icon: PropTypes.elementType.isRequired,
  variant: PropTypes.string,
  isOpen: PropTypes.bool,
  onToggle: PropTypes.func,
  count: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  children: PropTypes.node
};

// Styled content sections for accordion items
export const AccordionSubSection = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  
  &:last-child {
    margin-bottom: 0;
  }
`;

export const AccordionSubSectionTitle = styled.h4`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  text-transform: uppercase;
  letter-spacing: 0.05em;
`;
