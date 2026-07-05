import { createContext, useContext } from 'react';

export type AppTheme = 'light' | 'dark';
export type AppLanguage = 'ru' | 'en';

export interface PreferencesContextValue {
  theme: AppTheme;
  language: AppLanguage;
  setTheme: (theme: AppTheme) => void;
  setLanguage: (language: AppLanguage) => void;
  t: (text: string) => string;
}

export const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export const usePreferences = () => {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error('usePreferences must be used inside PreferencesProvider');
  return context;
};
