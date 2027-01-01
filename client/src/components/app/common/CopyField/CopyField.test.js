// client/src/components/app/common/CopyField/CopyField.test.js
// The copy button copies the value where the browser lets it (https), and selects it for
// Ctrl+C where it doesn't (a plant's plain http address).

// render() below is react-dom's own (a root's), not Testing Library's, which this project doesn't use
/* eslint-disable testing-library/no-unnecessary-act, testing-library/no-render-in-setup */

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from 'styled-components';

import { theme } from '../../../../styles/app/theme';
import CopyField from './CopyField';

let container;
let root;
const button = () => container.querySelector('button');

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(
    <ThemeProvider theme={theme}>
      <CopyField label="Token" value="ssc_abc123" copyLabel="Copy the token" />
    </ThemeProvider>
  ));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('a value to copy', () => {
  it('shows the value and names its button', () => {
    expect(container.textContent).toContain('Token');
    expect(container.querySelector('code').textContent).toBe('ssc_abc123');
    expect(button().getAttribute('aria-label')).toBe('Copy the token');
  });

  it('copies it where the browser allows', async () => {
    const writeText = vi.fn().mockResolvedValue();
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await act(async () => { button().click(); });
    expect(writeText).toHaveBeenCalledWith('ssc_abc123');
  });

  it('selects it where the browser has no clipboard (plain http)', async () => {
    vi.stubGlobal('navigator', {});
    await act(async () => { button().click(); });
    expect(window.getSelection().toString()).toBe('ssc_abc123');
  });
});
