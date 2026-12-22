import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { en } from './en.ts';
import { he } from './he.ts';
import { ru } from './ru.ts';

export const LANGUAGES = [
  { code: 'he', name: 'עברית', dir: 'rtl' },
  { code: 'en', name: 'English', dir: 'ltr' },
  { code: 'ru', name: 'Русский', dir: 'ltr' },
] as const;
export type Language = (typeof LANGUAGES)[number]['code'];

const KEY = 'buildartlab.language';
const known = (code: string | null | undefined): code is Language => LANGUAGES.some((l) => l.code === code);

function firstLanguage(): Language {
  try { const saved = localStorage.getItem(KEY); if (known(saved)) return saved; } catch { /* private window */ }
  // "iw" is what some older Android devices still call Hebrew.
  for (const tag of navigator.languages ?? [navigator.language]) {
    const code = tag.slice(0, 2).toLowerCase().replace('iw', 'he');
    if (known(code)) return code;
  }
  return 'en';
}

function applyToPage(code: Language) {
  const { dir } = LANGUAGES.find((l) => l.code === code)!;
  document.documentElement.lang = code;
  document.documentElement.dir = dir;
  document.title = i18next.t('app.title');
}

export function setLanguage(code: Language): void {
  void i18next.changeLanguage(code);
  applyToPage(code);
  try { localStorage.setItem(KEY, code); } catch { /* it simply won't be remembered */ }
}

void i18next.use(initReactI18next).init({
  resources: { he: { translation: he }, en: { translation: en }, ru: { translation: ru } },
  lng: firstLanguage(),
  fallbackLng: 'en',
  // Keys contain dots and are read as they are.
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false },
  initAsync: false,
});
applyToPage(i18next.language as Language);

export { i18next };
