import React, { useContext } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  ThemeModeContext,
  ThemeModeProvider,
} from 'components/contexts/ThemeModeContext';

describe('ThemeModeProvider', () => {
  let matches = false;
  let changeListener: ((event: MediaQueryListEvent) => void) | undefined;

  beforeEach(() => {
    matches = false;
    changeListener = undefined;

    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn(() => ({
        get matches() {
          return matches;
        },
        addEventListener: jest.fn(
          (_event: string, listener: (event: MediaQueryListEvent) => void) => {
            changeListener = listener;
          }
        ),
        removeEventListener: jest.fn(),
      })),
    });

    localStorage.clear();
  });

  const ThemeModeDisplay = () => {
    const { isDarkMode, setThemeMode } = useContext(ThemeModeContext);
    return (
      <>
        <span>{isDarkMode ? 'dark' : 'light'}</span>
        <button type="button" onClick={() => setThemeMode('light_theme')}>
          Choose light
        </button>
      </>
    );
  };

  it('updates with system preference changes in auto mode', () => {
    render(
      <ThemeModeProvider>
        <ThemeModeDisplay />
      </ThemeModeProvider>
    );

    expect(screen.getByText('light')).toBeInTheDocument();

    act(() => {
      matches = true;
      changeListener?.({ matches: true } as MediaQueryListEvent);
    });

    expect(screen.getByText('dark')).toBeInTheDocument();
  });

  it('keeps a manually selected theme when the system preference changes', () => {
    render(
      <ThemeModeProvider>
        <ThemeModeDisplay />
      </ThemeModeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Choose light' }));
    expect(screen.getByText('light')).toBeInTheDocument();

    act(() => {
      matches = true;
      changeListener?.({ matches: true } as MediaQueryListEvent);
    });

    expect(screen.getByText('light')).toBeInTheDocument();
  });
});
