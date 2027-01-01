// client/src/components/app/common/Form/FormComponents.js

import styled from 'styled-components';
import { mixins } from '../../../../styles/app/theme';

export const FormSection = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
`;

export const InputLabel = styled.label`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  display: block;
`;

export const CharCount = styled.div`
  text-align: right;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme, $isNearLimit }) => 
    $isNearLimit ? theme.colors.status.warning : theme.colors.neutral.text.secondary};
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

export const CustomInputWrapper = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[2]};
`;

export const InputContainer = styled.div`
  position: relative;
  display: flex;
  align-items: center;
`;

export const CustomInput = styled.input`
  width: 100%;
  padding: ${({ theme }) => theme.spacing[3]};
  padding-right: ${({ theme }) => theme.spacing[12]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  transition: all ${({ theme }) => theme.transitions.base};

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: ${({ theme }) => theme.shadows.sm};
  }

  &:disabled {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
    cursor: not-allowed;
  }
`;

export const InputActionButton = styled.button`
  position: absolute;
  right: ${({ theme }) => theme.spacing[2]};
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.primary.text};
  background-color: ${({ theme }) => theme.colors.primary.main}10;
  border: 1px solid ${({ theme }) => theme.colors.primary.main}20;
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};
  z-index: 1;

  &:hover {
    background-color: ${({ theme }) => theme.colors.primary.main}20;
    border-color: ${({ theme }) => theme.colors.primary.main}30;
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

export const ButtonGroup = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[3]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
  }
`;

const FormComponents = {
  FormSection,
  InputLabel,
  CharCount,
  CustomInputWrapper,
  InputContainer,
  CustomInput,
  InputActionButton,
  ButtonGroup
};

export default FormComponents;
