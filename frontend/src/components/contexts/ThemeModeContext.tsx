import React, { useMemo } from 'react';
import type { FC, PropsWithChildren } from 'react';
import type { ThemeDropDownValue } from 'components/NavBar/NavBar';

interface ThemeModeContextProps {
  isDarkMode: boolean;
  themeMode: ThemeDropDownValue;
  setThemeMode: (value: string | number) => void;
}

export const ThemeModeContext = React.createContext<ThemeModeContextProps>({
  isDarkMode: false,
  themeMode: 'auto_theme',
  setThemeMode: () => {},
});

export const ThemeModeProvider: FC<PropsWithChildren<unknown>> = ({
  children,
}) => {
  const [themeMode, setThemeModeState] =
    React.useState<ThemeDropDownValue>('auto_theme');
  const [isSystemDarkMode, setIsSystemDarkMode] = React.useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  React.useLayoutEffect(() => {
    const mode = localStorage.getItem('mode');
    setThemeModeState((mode as ThemeDropDownValue) ?? 'auto_theme');
  }, [setThemeModeState]);

  React.useEffect(() => {
    const matchDark = window.matchMedia('(prefers-color-scheme: dark)');
    const updateSystemTheme = (event: MediaQueryListEvent) => {
      setIsSystemDarkMode(event.matches);
    };

    if (themeMode === 'auto_theme') {
      setIsSystemDarkMode(matchDark.matches);
      if (matchDark.addEventListener) {
        matchDark.addEventListener('change', updateSystemTheme);
      } else {
        matchDark.addListener(updateSystemTheme);
      }
    }

    return () => {
      if (themeMode === 'auto_theme') {
        if (matchDark.removeEventListener) {
          matchDark.removeEventListener('change', updateSystemTheme);
        } else {
          matchDark.removeListener?.(updateSystemTheme);
        }
      }
    };
  }, [themeMode]);

  const isDarkMode = React.useMemo(() => {
    if (themeMode === 'auto_theme') {
      return isSystemDarkMode;
    }
    return themeMode === 'dark_theme';
  }, [isSystemDarkMode, themeMode]);

  const setThemeMode = React.useCallback(
    (value: string | number) => {
      setThemeModeState(value as ThemeDropDownValue);
      localStorage.setItem('mode', value as string);
    },
    [setThemeModeState]
  );

  const contextValue = useMemo(
    () => ({
      isDarkMode,
      themeMode,
      setThemeMode,
    }),
    [isDarkMode, themeMode, setThemeMode]
  );

  return (
    <ThemeModeContext.Provider value={contextValue}>
      {children}
    </ThemeModeContext.Provider>
  );
};
