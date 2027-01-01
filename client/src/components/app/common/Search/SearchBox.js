// client/src/components/app/common/Search/SearchBox.js

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { Search } from 'lucide-react';
import { Input } from '../Input/Input';
import i18n from '../../../../i18n';

const SearchContainer = styled.div`
  position: relative;
  margin-bottom: ${({ theme, $margin = 4 }) => theme.spacing[$margin]};
`;

const SearchIcon = styled(Search)`
  position: absolute;
  left: ${({ theme }) => theme.spacing[3]};
  top: 50%;
  transform: translateY(-50%);
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  pointer-events: none;
`;

const StyledSearchInput = styled(Input)`
  max-width: ${({ $maxWidth = '400px' }) => $maxWidth};
  width: 100%;
  padding-left: ${({ $hasIcon, theme }) => $hasIcon ? theme.spacing[10] : theme.spacing[4]};
  
  &::placeholder {
    color: ${({ theme }) => theme.colors.neutral.text.hint};
  }
  
  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: 0 0 0 3px ${({ theme }) => theme.colors.primary.main}20;
  }
`;

const SearchBox = ({ 
  value, 
  onChange, 
  placeholder = i18n.t('common:searchBox.search'), 
  maxWidth = '400px',
  margin = 4,
  showIcon = true,
  ...props 
}) => {
  return (
    <SearchContainer $margin={margin}>
      {showIcon && <SearchIcon size={20} />}
      <StyledSearchInput
        type="text"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        $maxWidth={maxWidth}
        $hasIcon={showIcon}
        {...props}
      />
    </SearchContainer>
  );
};

SearchBox.propTypes = {
  value: PropTypes.string,
  onChange: PropTypes.func,
  placeholder: PropTypes.string,
  maxWidth: PropTypes.string,
  margin: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  showIcon: PropTypes.bool
};

export default SearchBox;