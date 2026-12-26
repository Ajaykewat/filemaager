import { useColorScheme } from 'react-native';

export interface ThemePalette {
  mode: 'light' | 'dark';
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primarySoft: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  like: string;
  bookmark: string;
  tabBarBg: string;
  overlayCard: string;
}

export const darkPalette: ThemePalette = {
  mode: 'dark',
  background: '#090D16',
  surface: '#111827',
  surfaceElevated: '#1A2334',
  surfaceMuted: '#1E293B',
  border: '#243045',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#8896AB',
  primary: '#6366F1',
  primarySoft: 'rgba(99, 102, 241, 0.18)',
  danger: '#F43F5E',
  dangerSoft: 'rgba(244, 63, 94, 0.18)',
  success: '#10B981',
  successSoft: 'rgba(16, 185, 129, 0.18)',
  warning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.18)',
  like: '#FB7185',
  bookmark: '#FBBF24',
  tabBarBg: '#0E1525',
  overlayCard: 'rgba(9, 13, 22, 0.78)',
};

export const lightPalette: ThemePalette = {
  mode: 'light',
  background: '#F6F8FC',
  surface: '#FFFFFF',
  surfaceElevated: '#F1F5F9',
  surfaceMuted: '#E2E8F0',
  border: '#E2E8F0',
  text: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#64748B',
  primary: '#4F46E5',
  primarySoft: 'rgba(79, 70, 229, 0.12)',
  danger: '#E11D48',
  dangerSoft: 'rgba(225, 29, 72, 0.12)',
  success: '#059669',
  successSoft: 'rgba(5, 150, 105, 0.12)',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.12)',
  like: '#E11D48',
  bookmark: '#D97706',
  tabBarBg: '#FFFFFF',
  overlayCard: 'rgba(15, 23, 42, 0.72)',
};

export function useTheme(): ThemePalette {
  const scheme = useColorScheme();
  return scheme === 'light' ? lightPalette : darkPalette;
}
