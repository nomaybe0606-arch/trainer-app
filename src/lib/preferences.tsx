import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type AppTheme = 'light' | 'dark';
export type AppLanguage = 'ru' | 'en';

interface PreferencesContextValue {
  theme: AppTheme;
  language: AppLanguage;
  setTheme: (theme: AppTheme) => void;
  setLanguage: (language: AppLanguage) => void;
  t: (text: string) => string;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

const textDictionary: Record<string, string> = {
  'Настройки': 'Settings',
  'Профиль тренера': 'Trainer profile',
  'Имя, фото, контакты': 'Name, photo, contacts',
  'Подписка': 'Subscription',
  'Уведомления': 'Notifications',
  'Напоминания и рассылка': 'Reminders and email',
  'Конфиденциальность': 'Privacy',
  'Данные и доступ': 'Data and access',
  'Помощь': 'Help',
  'Выйти': 'Log out',
  'Выйти из аккаунта?': 'Log out of your account?',
  'Вы сможете войти позже с помощью email и пароля.': 'You can sign in later with your email and password.',
  'Отмена': 'Cancel',
  'CoachFlow v1.0': 'CoachFlow v1.0',

  'Тема': 'Theme',
  'Светлая': 'Light',
  'Темная': 'Dark',
  'Темная тема': 'Dark theme',
  'Язык': 'Language',
  'Русский': 'Russian',
  'Английский': 'English',
  'Интерфейс приложения': 'App interface',
  'Внешний вид': 'Appearance',

  'Клиенты': 'Clients',
  'Клиент': 'Client',
  'Добавить': 'Add',
  'Добавить клиента': 'Add client',
  'Новый клиент': 'New client',
  'Имя': 'First name',
  'Фамилия': 'Last name',
  'Вес (кг)': 'Weight (kg)',
  'Вес': 'Weight',
  'Цель': 'Goal',
  'Ограничения по здоровью': 'Health limitations',
  'Ограничения': 'Limitations',
  'Клиентов пока нет': 'No clients yet',
  'Ничего не найдено': 'Nothing found',
  'Цель не указана': 'Goal not set',
  'Удалить клиента?': 'Delete client?',
  'Удалить клиента': 'Delete client',

  'Сегодня': 'Today',
  'Клиентов': 'Clients',
  'Записей': 'Bookings',
  'Завершено': 'Completed',
  'Записать на дату': 'Schedule on date',
  'Записать': 'Schedule',
  'Записать на': 'Schedule for',
  'Убрать из расписания?': 'Remove from schedule?',
  'Тренировка останется в плане клиента, но пропадет из календаря на эту дату.': 'The workout will stay in the client plan, but disappear from this calendar date.',
  'Убрать': 'Remove',
  'Сохранено': 'Saved',
  'Изменить время': 'Change time',
  'Сохранить время': 'Save time',
  'Отменить изменение времени': 'Cancel time change',
  'Обновить до Pro': 'Upgrade to Pro',
  'Безлимит клиентов и AI-подсказки': 'Unlimited clients and AI suggestions',

  'Конструктор': 'Builder',
  'Новая тренировка': 'New workout',
  'Название тренировки (напр., Верх тяга)': 'Workout name (e.g. Upper pull)',
  'Дата': 'Date',
  'Время': 'Time',
  'Шаблон': 'Template',
  'Шаблоны': 'Templates',
  'Умное заполнение': 'Smart fill',
  'Сохранить': 'Save',
  'Сохранить шаблон': 'Save template',
  'Сохранить как шаблон': 'Save as template',
  'Добавить упражнение': 'Add exercise',
  'Создать своё упражнение': 'Create custom exercise',
  'Создать упражнение': 'Create exercise',
  'Выбрать шаблон': 'Choose template',
  'Готовые': 'Ready-made',
  'Мои': 'Mine',
  'Начните создавать тренировку': 'Start creating a workout',
  'Добавьте упражнения или выберите шаблон': 'Add exercises or choose a template',
  'Сохранить как шаблон?': 'Save as template?',
  'Выйти без сохранения тренировки? Изменения будут потеряны.': 'Leave without saving the workout? Changes will be lost.',

  'Данные клиента': 'Client data',
  'Редактировать': 'Edit',
  'Готово': 'Done',
  'План': 'Plan',
  'Выполнение': 'Completion',
  'Из шаблона': 'From template',
  'Последний вес': 'Latest weight',
  'Замеры': 'Measurements',
  'Добавить замер': 'Add measurement',
  'История': 'History',
  'Завершенные тренировки': 'Completed workouts',
  'Запланированные тренировки': 'Planned workouts',
  'Нет запланированных тренировок': 'No planned workouts',
  'Нет завершенных тренировок': 'No completed workouts',
  'Поиск по дате': 'Search by date',
  'Найти': 'Find',
  'Тренировок не найдено': 'No workouts found',

  'Тренировка': 'Workout',
  'Результаты': 'Results',
  'Завершить тренировку': 'Finish workout',
  'Завершить тренировку?': 'Finish workout?',
  'Тренировка завершена': 'Workout completed',
  'Все результаты сохранены': 'All results are saved',
  'Сохраняем...': 'Saving...',
  'Не сохранено': 'Not saved',
  'Упражнений нет': 'No exercises',
  'Добавить подход': 'Add set',
  'Подх': 'Set',
  'кг x': 'kg x',
  'Повт': 'Reps',

  'Войти': 'Sign in',
  'Создать аккаунт': 'Create account',
  'Пароль': 'Password',
  'Подтвердите пароль': 'Confirm password',
  'Уже есть аккаунт?': 'Already have an account?',
  'или': 'or',
  'Начать': 'Start',
};

const reverseDictionary = Object.fromEntries(
  Object.entries(textDictionary).map(([ru, en]) => [en, ru])
);

const placeholders: Record<string, string> = {
  'Поиск клиентов...': 'Search clients...',
  'Поиск упражнений...': 'Search exercises...',
  'Поиск...': 'Search...',
  'Имя': 'First name',
  'Фамилия': 'Last name',
  'Набор массы': 'Muscle gain',
  'Травмы, ограничения движений': 'Injuries, movement limitations',
  'Набор массы, похудение...': 'Muscle gain, fat loss...',
  'Травмы, ограничения по здоровью...': 'Injuries, health limitations...',
  'Название шаблона': 'Template name',
  'Название шаблона (необязательно)': 'Template name (optional)',
  'Заметки о прогрессе...': 'Progress notes...',
};

const reversePlaceholders = Object.fromEntries(
  Object.entries(placeholders).map(([ru, en]) => [en, ru])
);

const translateRaw = (value: string, language: AppLanguage) => {
  const dictionary = language === 'en' ? textDictionary : reverseDictionary;
  const attrDictionary = language === 'en' ? placeholders : reversePlaceholders;
  const direct = dictionary[value] ?? attrDictionary[value];
  if (direct) return direct;

  if (language === 'en') {
    if (value.startsWith('Для ')) return value.replace(/^Для /, 'For ');
    if (value.startsWith('Найдено:')) return value.replace(/^Найдено:/, 'Found:');
    if (value.endsWith(' упр.')) return value.replace(' упр.', ' exercises');
    if (value.includes(' подходов')) return value.replace('подходов', 'sets');
  } else {
    if (value.startsWith('For ')) return value.replace(/^For /, 'Для ');
    if (value.startsWith('Found:')) return value.replace(/^Found:/, 'Найдено:');
    if (value.endsWith(' exercises')) return value.replace(' exercises', ' упр.');
    if (value.includes(' sets')) return value.replace('sets', 'подходов');
  }

  return value;
};

const translatePreservingWhitespace = (value: string, language: AppLanguage) => {
  const match = value.match(/^(\s*)(.*?)(\s*)$/s);
  if (!match) return value;
  const [, before, body, after] = match;
  if (!body.trim()) return value;
  return `${before}${translateRaw(body, language)}${after}`;
};

const translateDocument = (language: AppLanguage) => {
  const root = document.getElementById('root');
  if (!root) return;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || ['SCRIPT', 'STYLE', 'TEXTAREA', 'OPTION'].includes(parent.tagName)) {
        return NodeFilter.FILTER_REJECT;
      }
      return node.nodeValue?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });

  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);

  nodes.forEach(node => {
    const next = translatePreservingWhitespace(node.nodeValue ?? '', language);
    if (next !== node.nodeValue) node.nodeValue = next;
  });

  root.querySelectorAll<HTMLElement>('[placeholder], [title], [aria-label]').forEach(element => {
    ['placeholder', 'title', 'aria-label'].forEach(attribute => {
      const value = element.getAttribute(attribute);
      if (!value) return;
      const next = translateRaw(value, language);
      if (next !== value) element.setAttribute(attribute, next);
    });
  });
};

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>(() =>
    localStorage.getItem('coachflowTheme') === 'dark' ? 'dark' : 'light'
  );
  const [language, setLanguageState] = useState<AppLanguage>(() =>
    localStorage.getItem('coachflowLanguage') === 'en' ? 'en' : 'ru'
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('coachflowTheme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = language;
    localStorage.setItem('coachflowLanguage', language);
    translateDocument(language);

    const root = document.getElementById('root');
    if (!root) return;

    const observer = new MutationObserver(() => translateDocument(language));
    observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'title', 'aria-label'] });
    return () => observer.disconnect();
  }, [language]);

  const setTheme = useCallback((nextTheme: AppTheme) => setThemeState(nextTheme), []);
  const setLanguage = useCallback((nextLanguage: AppLanguage) => setLanguageState(nextLanguage), []);
  const t = useCallback((text: string) => translateRaw(text, language), [language]);

  const value = useMemo(() => ({
    theme,
    language,
    setTheme,
    setLanguage,
    t,
  }), [language, setLanguage, setTheme, t, theme]);

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  );
}

export const usePreferences = () => {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error('usePreferences must be used inside PreferencesProvider');
  return context;
};
