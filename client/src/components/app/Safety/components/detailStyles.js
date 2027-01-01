// client/src/components/app/Safety/components/detailStyles.js
// Layout pieces shared by the sections of the incident details page (overview, type
// details, causes, witnesses, photos, investigation, corrective actions). Everything
// else comes from the common components.

import styled from 'styled-components';
import { DashboardSection, SectionCardTitle } from '../../common';

/** One section of the incident page: a bordered white card; cards stack with a gap. */
export const DetailCard = styled(DashboardSection)`
  margin-bottom: 0;
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};

  & + & {
    margin-top: ${({ theme }) => theme.spacing[3]};
  }
`;

/** The section's title, with its icon: <DetailTitle><FileText size={20} /> Overview</DetailTitle> */
export const DetailTitle = styled(SectionCardTitle)`
  margin-bottom: ${({ theme }) => theme.spacing[4]};

  svg {
    color: ${({ theme, $iconColor }) => $iconColor || theme.colors.primary.text};
    flex-shrink: 0;
  }
`;

/** Small grey count or note next to a title, e.g. "(2)". */
export const TitleNote = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.regular};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

/** Uppercase label above a group, e.g. "WHEN & WHERE". */
export const Subheading = styled.h4`
  margin: 0 0 ${({ theme }) => theme.spacing[3]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme, $plain }) => ($plain ? theme.colors.neutral.text.primary : theme.colors.neutral.text.secondary)};
  text-transform: ${({ $plain }) => ($plain ? 'none' : 'uppercase')};
  letter-spacing: ${({ $plain }) => ($plain ? 'normal' : '0.05em')};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

/** Children stacked with even gaps. */
export const Stack = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme, $gap = 3 }) => theme.spacing[$gap]};
`;

/** One column on phones, two from tablets up. */
export const Columns = styled.div`
  display: grid;
  grid-template-columns: 1fr;
  gap: ${({ theme, $gap = 5 }) => theme.spacing[$gap]};

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    grid-template-columns: repeat(${({ $count = 2 }) => $count}, 1fr);
  }
`;

/** An icon beside a label and its value(s). */
export const InfoItem = styled.div`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[3]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};

  > svg {
    flex-shrink: 0;
    margin-top: 2px;
    color: ${({ theme }) => theme.colors.neutral.text.hint};
  }
`;

export const InfoLabel = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

export const InfoValue = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme, $muted }) => ($muted ? theme.colors.neutral.text.hint : theme.colors.neutral.text.secondary)};
  white-space: ${({ $preWrap }) => ($preWrap ? 'pre-wrap' : 'normal')};
  text-transform: ${({ $capitalize }) => ($capitalize ? 'capitalize' : 'none')};
`;

/** "Name: Jo Carter" on one line. */
export const InlineField = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};

  strong {
    font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
    color: ${({ theme }) => theme.colors.neutral.text.primary};
    margin-right: ${({ theme }) => theme.spacing[2]};
  }
`;

/** A block set apart from the rest of the card: below a line, or tinted. */
export const Divided = styled.div`
  margin-top: ${({ theme }) => theme.spacing[5]};
  padding-top: ${({ theme }) => theme.spacing[5]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

/**
 * A tinted box. $color tints it (with a coloured left edge when $accent is set);
 * without one it's light grey.
 */
export const Panel = styled.div`
  margin-top: ${({ theme, $flush }) => ($flush ? 0 : theme.spacing[4])};
  padding: ${({ theme }) => theme.spacing[4]};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  background: ${({ theme, $color }) => ($color ? `${$color}12` : theme.colors.neutral.background.main)};
  border: 1px solid ${({ theme, $color }) => ($color ? `${$color}33` : theme.colors.neutral.border.light)};
  ${({ $accent, $color }) => $accent && $color && `border-left: 4px solid ${$color};`}
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

/** Chips that wrap onto new lines. */
export const Chips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
`;

/** A rounded label, tinted with $color (neutral grey without). */
export const Chip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[3]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme, $small }) => ($small ? theme.typography.fontSizes.xs : theme.typography.fontSizes.sm)};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  background: ${({ theme, $color }) => ($color ? `${$color}1a` : theme.colors.neutral.background.dark)};
  color: ${({ theme, $color }) => $color || theme.colors.neutral.text.primary};
  border: 1px solid ${({ theme, $color }) => ($color ? `${$color}40` : theme.colors.neutral.border.light)};
`;
