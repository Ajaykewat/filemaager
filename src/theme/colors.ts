import { useColorScheme } from 'react-native';

export interface ThemePalette {
  mode: 'light' | 'dark';
  background: string;
  backdropGradient: [string, string, string];
  orbPrimary: string;
  orbSecondary: string;
  orbAccent: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  glassFill: string;
  glassFillStrong: string;
  glassBorder: string;
  glassHighlight: string;
  blurTint: 'dark' | 'light';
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
  background: '#060913',
  backdropGradient: ['#070B18', '#111633', '#090D1C'],
  orbPrimary: 'rgba(99, 102, 241, 0.28)',
  orbSecondary: 'rgba(236, 72, 153, 0.2)',
  orbAccent: 'rgba(14, 165, 233, 0.16)',
  surface: 'rgba(19, 27, 46, 0.68)',
  surfaceElevated: 'rgba(30, 41, 68, 0.64)',
  surfaceMuted: 'rgba(51, 65, 85, 0.45)',
  glassFill: 'rgba(22, 31, 54, 0.56)',
  glassFillStrong: 'rgba(15, 23, 42, 0.78)',
  glassBorder: 'rgba(255, 255, 255, 0.15)',
  glassHighlight: 'rgba(255, 255, 255, 0.22)',
  blurTint: 'dark',
  border: 'rgba(255, 255, 255, 0.12)',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  primary: '#818CF8',
  primarySoft: 'rgba(129, 140, 248, 0.2)',
  danger: '#FB7185',
  dangerSoft: 'rgba(244, 63, 94, 0.22)',
  success: '#34D399',
  successSoft: 'rgba(16, 185, 129, 0.22)',
  warning: '#FBBF24',
  warningSoft: 'rgba(245, 158, 11, 0.22)',
  like: '#FB7185',
  bookmark: '#FBBF24',
  tabBarBg: 'rgba(13, 19, 36, 0.82)',
  overlayCard: 'rgba(9, 13, 22, 0.78)',
};

export const lightPalette: ThemePalette = {
  mode: 'light',
  background: '#EEF2FF',
  backdropGradient: ['#EEF2FF', '#F8FAFC', '#FCE7F3'],
  orbPrimary: 'rgba(99, 102, 241, 0.2)',
  orbSecondary: 'rgba(236, 72, 153, 0.14)',
  orbAccent: 'rgba(14, 165, 233, 0.14)',
  surface: 'rgba(255, 255, 255, 0.72)',
  surfaceElevated: 'rgba(255, 255, 255, 0.58)',
  surfaceMuted: 'rgba(148, 163, 184, 0.24)',
  glassFill: 'rgba(255, 255, 255, 0.65)',
  glassFillStrong: 'rgba(255, 255, 255, 0.86)',
  glassBorder: 'rgba(255, 255, 255, 0.85)',
  glassHighlight: 'rgba(99, 102, 241, 0.2)',
  blurTint: 'light',
  border: 'rgba(15, 23, 42, 0.09)',
  text: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#64748B',
  primary: '#4F46E5',
  primarySoft: 'rgba(79, 70, 229, 0.14)',
  danger: '#E11D48',
  dangerSoft: 'rgba(225, 29, 72, 0.14)',
  success: '#059669',
  successSoft: 'rgba(5, 150, 105, 0.14)',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.14)',
  like: '#E11D48',
  bookmark: '#D97706',
  tabBarBg: 'rgba(255, 255, 255, 0.82)',
  overlayCard: 'rgba(15, 23, 42, 0.72)',
};

export function useTheme(): ThemePalette {
  const scheme = useColorScheme();
  return scheme === 'light' ? lightPalette : darkPalette;
}
