import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { PreferencesContext, type AppLanguage, type AppTheme } from './preferencesContext';
import { getTrainerId, onTrainerAuthStateChange, supabase, captureTrainerIdentity, isTrainerIdentityCurrent } from './supabase';
import { isVerifiedLegacyTrainer } from './serverCompatibility';
import { loadEntitlement, useEntitlement } from './entitlements';
import { setEntitlementSnapshot } from './entitlementState';
import { useTrialActivity } from './trialActivity';
import { accentThemeStorageKey, normalizeAccentTheme, readAccentTheme, type AccentTheme } from './themes';
import { hasProAccess } from './subscriptionConfig';

const textDictionary: Record<string, string> = {
  'Максимальная выгода': 'Best value',
  'За месяц': 'For one month',
  'За первый месяц, далее 199 ₽/мес.': 'For your first month, then RUB 199/month',
  'Приглашай коллег — получай Pro': 'Invite colleagues — get Pro',
  'Ожидается первая оплата': 'Awaiting first payment',
  'Наград начислено': 'Rewards granted',
  'Зарегистрировались': 'Registered',
  'Скопировать код': 'Copy code',
  'Код скопирован': 'Code copied',
  'Не удалось загрузить доступное предложение.': 'Unable to load your available offer.',
  'Проверяем предложение…': 'Checking your offer…',
  'Продлить Pro': 'Renew Pro',
  'Оплата пока не подключена. Денежные средства не списываются.': 'Payments are not connected yet. You will not be charged.',
  'Получи 10 дополнительных дней Pro за каждого тренера, который оплатит подписку по твоему приглашению.': 'Get 10 extra Pro days for each trainer who pays for a subscription through your invitation.',
  'Настройки': 'Settings',
  'Профиль тренера': 'Trainer profile',
  'Имя, фото, контакты': 'Name, photo, contacts',
  'Подписка': 'Subscription',
  'Уведомления': 'Notifications',
  'Уведомления пока недоступны.': 'Notifications are not available yet.',
  'Придумайте новый пароль для входа в CoachMode.': 'Choose a new password to sign in to CoachMode.',
  'Управление тренировками и клиентами': 'Manage workouts and clients',
  'Код приглашения (необязательно)': 'Referral code (optional)',
  'Я ознакомился и принимаю': 'I have read and accept the',
  'Политику конфиденциальности': 'Privacy Policy',
  'Напоминания и рассылка': 'Reminders and email',
  'Конфиденциальность': 'Privacy',
  'Данные и доступ': 'Data and access',
  'Помощь': 'Help',
  'Чем можем помочь?': 'How can we help?',
  'Частые вопросы': 'Frequently asked questions',
  'Как добавить клиента?': 'How do I add a client?',
  'Откройте вкладку «Клиенты» и нажмите «Добавить». Заполните имя и при необходимости цель, вес и ограничения.': 'Open the Clients tab and tap Add. Enter a name and, if needed, a goal, weight, and limitations.',
  'Как создать тренировку?': 'How do I create a workout?',
  'Откройте «Конструктор», выберите клиента, добавьте упражнения и сохраните тренировку или шаблон.': 'Open the Workout Builder, select a client, add exercises, and save the workout or template.',
  'Как использовать шаблоны?': 'How do I use templates?',
  'В конструкторе нажмите «Шаблон» и выберите готовый, свой или клиентский шаблон. Текущий список упражнений будет заменён.': 'In the builder, tap Template and choose a ready-made, personal, or client template. The current exercise list will be replaced.',
  'Где посмотреть предыдущие тренировки клиента?': 'Where can I view a client’s previous workouts?',
  'Откройте профиль клиента и раздел завершённых тренировок. Последние тренировки также доступны для быстрого просмотра в пустой тренировке и конструкторе.': 'Open the client profile and completed workouts. Recent workouts are also available for quick preview in an empty workout and the builder.',
  'Как посмотреть прошлые показатели упражнения?': 'How do I view previous exercise performance?',
  'При добавлении упражнения в тренировку приложение показывает последние найденные вес и повторения этого клиента.': 'When an exercise is added, the app shows the client’s latest recorded weight and reps.',
  'Как изменить или удалить тренировку?': 'How do I edit or delete a workout?',
  'Используйте действия на карточке тренировки. Редактирование открывает конструктор, а удаление требует отдельного подтверждения.': 'Use the actions on the workout card. Editing opens the builder, while deletion requires confirmation.',
  'Что происходит после достижения лимита клиентов на Free?': 'What happens when I reach the Free client limit?',
  'На Free доступно до трёх активных клиентов. При добавлении четвёртого приложение предложит перейти на Pro.': 'Free supports up to three active clients. When adding a fourth, the app will suggest upgrading to Pro.',
  'Как перейти на Pro?': 'How do I upgrade to Pro?',
  'Откройте «Настройки» → «Подписка», выберите Pro и подтвердите условия. Реальная оплата будет подключена позже.': 'Open Settings → Subscription, choose Pro, and confirm the terms. Real payments will be connected later.',
  'Связаться с нами': 'Contact us',
  'Сообщить о проблеме': 'Report a problem',
  'Опишите ошибку или непонятное поведение': 'Describe an error or unexpected behavior',
  'Предложить улучшение': 'Suggest an improvement',
  'Расскажите, чего не хватает CoachMode': 'Tell us what CoachMode is missing',
  'Сообщение увидит команда CoachMode': 'The CoachMode team will see your message',
  'Что произошло?': 'What happened?',
  'Что вы хотели бы добавить или изменить?': 'What would you like to add or change?',
  'Почему это было бы полезно?': 'Why would this be useful?',
  'Необязательно': 'Optional',
  'Скриншоты и вложения появятся позже': 'Screenshots and attachments are coming later',
  'Отправить': 'Send',
  'Отправляем…': 'Sending…',
  'Спасибо! Сообщение отправлено.': 'Thank you! Your message was sent.',
  'Режим приложения': 'App mode',
  'Пользователь': 'User',
  'Админ': 'Admin',
  'Обращения': 'Feedback',
  'Входящие': 'Inbox',
  'В архиве': 'Archived',
  'Очистить решённые': 'Clear resolved',
  'Убрать из входящих': 'Remove from inbox',
  'Поиск по имени или email': 'Search by name or email',
  'Без имени': 'No name',
  'Убрать нерешённое обращение?': 'Remove unresolved feedback?',
  'Новые': 'New',
  'В работе': 'In progress',
  'Решённые': 'Resolved',
  'Проблемы': 'Problems',
  'Идеи': 'Ideas',
  'Проблема': 'Problem',
  'Идея': 'Idea',
  'Новое': 'New',
  'Решено': 'Resolved',
  'Обращений пока нет': 'No feedback yet',
  'Не удалось загрузить обращения': 'Could not load feedback',
  'Повторить': 'Retry',
  'Почему это полезно': 'Why it is useful',
  'Экран': 'Screen',
  'Устройство': 'Device',
  'Не указан': 'Not specified',
  'Не указано': 'Not specified',
  'Изменить статус': 'Change status',
  'Выйти': 'Log out',
  'Выйти из аккаунта?': 'Log out of your account?',
  'Вы сможете войти позже с помощью email и пароля.': 'You can sign in later with your email and password.',
  'Отмена': 'Cancel',
  'CoachMode v1.0': 'CoachMode v1.0',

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
  'Похоже на': 'Similar to',
  'Найти похожее стандартное упражнение': 'Find a similar standard exercise',
  'Изменить': 'Change',
  'Использовать': 'Use',
  'Возможно': 'Suggested',
  'Поиск по стандартной библиотеке': 'Search the standard library',
  'Поможет CoachMode точнее предлагать это упражнение при заменах. Можно оставить пустым.': 'Helps CoachMode suggest this exercise more accurately as a replacement. You can leave it empty.',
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
  'Безлимит клиентов и весь конструктор': 'Unlimited clients and the full workout builder',
  'Тарифы': 'Plans',
  'Выберите возможности для вашей работы': 'Choose the features for your work',
  'Период подписки': 'Billing period',
  'Ежемесячно': 'Monthly',
  'Каждые 6 месяцев': 'Every 6 months',
  '6 месяцев': '6 months',
  'Pro — 1 месяц': 'Pro — 1 month',
  'Pro — 6 месяцев': 'Pro — 6 months',
  'Приветственное предложение': 'Welcome offer',
  'При первой успешной покупке': 'On your first successful purchase',
  'Скидка 30%': '30% off',
  'Экономия 50%': 'Save 50%',
  'Далее — 199 ₽ в месяц.': 'Then RUB 199 per month.',
  'За один месяц доступа.': 'For one month of access.',
  'Экономия относительно шести ежемесячных платежей.': 'Savings compared with six monthly payments.',
  'Приветственное предложение — один раз для любого платного тарифа. Пробный Pro — 14 дней без карты. Скидки не суммируются.': 'The welcome offer applies once to either paid plan. Pro trial: 14 days, no card needed. Discounts cannot be combined.',
  'Скидки не суммируются. После окончания подписки действует Free, ваши данные сохраняются.': 'Discounts cannot be combined. Your account returns to Free when the subscription ends; your data is retained.',
  'Оплата каждый месяц': 'Billed monthly',
  'Бесплатно': 'Free',
  'До 3 активных клиентов': 'Up to 3 active clients',
  'Основной функционал приложения': 'Core app features',
  'Конструктор тренировок': 'Workout builder',
  'Без ограничений по количеству клиентов': 'Unlimited clients',
  'Весь функционал конструктора': 'Full workout builder',
  'История и аналитика прогресса': 'Workout history and progress analytics',
  'Выбрать Pro': 'Choose Pro',
  'Цена появится позже': 'Pricing coming later',
  'Скоро': 'Coming soon',
  'Все возможности Pro': 'All Pro features',
  'AI-помощник тренера': 'AI coach assistant',
  'AI-подсказки и анализ тренировок': 'AI workout guidance and analysis',
  'В разработке': 'In development',
  'Оплата пока не подключена. Нажатие не изменит ваш текущий тариф.': 'Payments are not connected yet. Your current plan will not change.',
  'Подтверждение подписки': 'Confirm subscription',
  'Проверьте выбранные условия': 'Review your selection',
  'Выбранный тариф': 'Selected plan',
  '1 месяц': '1 month',
  '1 год': '1 year',
  'К оплате': 'Total',
  'Возможности Pro': 'Pro features',
  'Перейти к оплате': 'Continue to payment',
  'Вернуться к тарифам': 'Back to plans',
  'На этом тестовом этапе платёж не создаётся, деньги не списываются, а тариф пользователя не изменяется.': 'At this test stage no payment is created, no money is charged, and the user plan is not changed.',
  'Оформление подписки': 'Subscription checkout',
  'Платёжная система будет подключена позже': 'The payment system will be connected later',
  'Сейчас это тестовый этап оформления. Платёж не создан, деньги не списаны, тариф не изменён.': 'This is a test checkout. No payment was created, no money was charged, and the plan was not changed.',
  'Оплата успешно завершена': 'Payment completed successfully',
  'После подключения оплаты здесь будет показано подтверждение от сервера. Статус подписки будет обновляться только после проверки платежа.': 'Once payments are connected, server confirmation will appear here. Subscription status will update only after payment verification.',
  'Оплата не завершена': 'Payment was not completed',
  'Платёж был отменён или не прошёл. Тариф и данные аккаунта не изменены.': 'The payment was cancelled or failed. The plan and account data were not changed.',
  'Вернуться в CoachMode': 'Return to CoachMode',
  'Достигнут лимит Free': 'Free plan limit reached',
  'Посмотреть Pro': 'View Pro',
  'Пока остаться на Free': 'Stay on Free for now',
  'Текущий тариф Pro': 'Current Pro plan',

  'Конструктор': 'Builder',
  'Новая тренировка': 'New workout',
  'Название тренировки (напр., Верх тяга)': 'Workout name (e.g. Upper pull)',
  'Дата': 'Date',
  'Время': 'Time',
  'Шаблон': 'Template',
  'Шаблоны': 'Templates',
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
  'Далее': 'Next',
  'Вес, кг': 'Weight, kg',
  'Вес, lb': 'Weight, lb',
  'Время, сек': 'Time, sec',
  'Килограммы (кг)': 'Kilograms (kg)',
  'Фунты (lb)': 'Pounds (lb)',
  'Время (секунды)': 'Time (seconds)',
  'Изменить тип измерения?': 'Change measurement type?',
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

Object.assign(textDictionary, {
  'Одинаковые': 'Same sets',
  'По подходам': 'Per set',
  'Прошлый раз': 'Previous performance',
  'Комментарий тренера': 'Coach comment',
  'Действия упражнения': 'Exercise actions',
  'Применить ко всем подходам': 'Apply to all sets',
  'Выбрать шаблон': 'Choose a template',
  'Более ранних выполнений нет.': 'No earlier performances.',
  'Индивидуальные значения сохранены. Общие значения заменят их только после применения.': 'Individual values are retained. Apply shared values explicitly to replace them.',
  'План по подходам': 'Per-set targets',
  'Показатели для нового выполнения': 'Targets for the new session',
  'Использовать прошлые показатели': 'Use previous results',
  'Только структура': 'Structure only',
  'Другие действия': 'More actions',
  'Целевой RPE': 'Target RPE',
  'на основе выполнения': 'based on performed sets',
  'на основе плана': 'based on saved plan',
  'индивидуальный план': 'individual targets',
  'Общие значения применяются ко всем подходам. Ниже можно изменить каждый отдельно.': 'Shared values apply to all sets. Edit each set separately below.',
  'Нижняя панель': 'Bottom navigation',
  'До 5 вкладок.': 'Up to 5 tabs.',
  'Разделы и их порядок': 'Sections and order',
  'Настройки остаются доступными всегда.': 'Settings always remain available.',
  'Сохраняем…': 'Saving…',
  'Не удалось сохранить настройку панели.': 'Could not save navigation settings.',
  'Добавить раздел': 'Add a section',
  'Восстановить стандартную панель': 'Restore default navigation',
  'Скрытый раздел можно открыть отсюда.': 'Open a hidden section here.',
  'Всегда': 'Always',
  'Просмотр или повтор': 'Preview or repeat',
  'Комментарий к тренировке': 'Workout comment',
  'Комментарий к упражнению': 'Exercise comment',
  'Прошлая тренировка': 'Previous workout',
  'Ранее': 'Previously',
  'Назад': 'Back',
  'Закрыть': 'Close',
  'Удалить': 'Delete',
  'Удаляем...': 'Deleting...',
  'Сохранить изменения': 'Save changes',
  'Сбросить': 'Reset',
  'Создать': 'Create',
  'Показать': 'Show',
  'Скрыть': 'Hide',
  'Все': 'All',
  'Нет': 'None',
  'Не выбрано': 'Not selected',
  'Без даты': 'No date',
  'Дата тренировки': 'Workout date',
  'Дата и время': 'Date and time',
  'Время записи': 'Booking time',
  'Выбрать время': 'Choose time',
  'Выберите дату': 'Choose date',
  'Выберите клиента': 'Choose a client',
  'Клиент не найден': 'Client not found',
  'Телефон': 'Phone',
  'Город': 'City',
  'О себе': 'About',
  'Заметки': 'Notes',
  'Комментарии': 'Comments',
  'Замеры и комментарии': 'Measurements and comments',
  'Данные не заполнены': 'No data added',
  'Следующая тренировка': 'Next workout',
  'Предыдущая тренировка': 'Previous workout',
  'Предыдущие тренировки': 'Previous workouts',
  'Удерживайте для просмотра': 'Hold to preview',
  'Тап — повторить · удержание — просмотр': 'Tap to repeat · hold to preview',
  'В тренировке нет упражнений': 'No exercises in this workout',
  'Проверяем историю…': 'Checking history…',
  'Не удалось загрузить историю': 'Could not load history',
  'Ранее не выполнялось': 'Not performed before',
  'История временно недоступна': 'History is temporarily unavailable',
  'История тренировок': 'Workout history',
  'Показать историю': 'Show history',
  'Свернуть историю': 'Hide history',
  'Тренировка не запланирована': 'No workout scheduled',
  'Редактировать профиль': 'Edit profile',
  'Редактировать данные': 'Edit data',
  'Редактировать тренировку': 'Edit workout',
  'Редактировать замер': 'Edit measurement',
  'Дата замера': 'Measurement date',
  'Замеров пока нет': 'No measurements yet',
  'не указан': 'Not specified',
  'Грудь': 'Chest',
  'Талия': 'Waist',
  'Ягодицы': 'Glutes',
  'Бицепс': 'Biceps',
  'Бедро': 'Thigh',
  'Икры': 'Calves',
  'Сохранить профиль': 'Save profile',
  'Удалить тренировку': 'Delete workout',
  'Удалить шаблон': 'Delete template',
  'Удалить черновик': 'Delete draft',
  'Удалить упражнение': 'Delete exercise',
  'Удалить подход': 'Delete set',
  'Удалить шаблон?': 'Delete template?',
  'Удалить тренировку?': 'Delete workout?',
  'Удалить черновик?': 'Delete draft?',
  'Ваших шаблонов нет': 'You have no templates',
  'Готовых шаблонов нет': 'No ready-made templates',
  'Шаблонов для этого клиента нет': 'No templates for this client',
  'Клиенты': 'Clients',
  'Записи клиента': 'Client bookings',
  'Без клиента - сохранить как шаблон': 'No client — save as template',
  'Текущие упражнения будут заменены': 'Current exercises will be replaced',
  'Название': 'Name',
  'Название упражнения': 'Exercise name',
  'Категория': 'Category',
  'Основной паттерн': 'Primary pattern',
  'Оборудование': 'Equipment',
  'Дополнительный параметр': 'Additional parameter',
  'Дополнительные заметки': 'Additional notes',
  '(необязательно)': '(optional)',
  'Выберите категорию': 'Choose a category',
  'Выберите паттерн': 'Choose a pattern',
  'Без оборудования': 'No equipment',
  'Гантели': 'Dumbbells',
  'Штанга': 'Barbell',
  'Блок': 'Cable machine',
  'Тренажёр': 'Machine',
  'Гравитрон': 'Assisted pull-up machine',
  'Гиря': 'Kettlebell',
  'Резинка': 'Resistance band',
  'TRX': 'TRX',
  'Сани': 'Sled',
  'Канаты': 'Battle ropes',
  'Предплечья': 'Forearms',
  'Сгибатели бедра': 'Hip flexors',
  'Отводящие': 'Abductors',
  'Хват': 'Grip',
  'Постановка ног': 'Stance',
  'Выбрать ширину хвата': 'Choose grip width',
  'Выбрать постановку ног': 'Choose stance width',
  'Узкий': 'Narrow',
  'Узкая': 'Narrow',
  'Средний': 'Medium',
  'Средняя': 'Medium',
  'Широкий': 'Wide',
  'Широкая': 'Wide',
  'Подходы': 'Sets',
  'Повторы': 'Reps',
  'Отдых(с)': 'Rest (s)',
  'Противовес': 'Assistance',
  'Противовес (кг)': 'Assistance (kg)',
  'База': 'Baseline',
  'База противовеса': 'Assistance baseline',
  'Подходы не заданы. Добавьте первый подход перед выполнением.': 'No sets yet. Add the first set before starting.',
  'После подтверждения тренировка будет перенесена в завершенные.': 'After confirmation, the workout will be moved to completed.',
  'Завершить': 'Finish',
  'Тренировка не открылась': 'Workout could not be opened',
  'Удерживайте для перемещения': 'Hold to reorder',
  'Скрытые упражнения': 'Hidden exercises',
  'Создать и добавить': 'Create and add',
  'История клиента': 'Client history',
  'Предыдущих показателей по упражнению пока нет.': 'No previous results for this exercise yet.',
  'Подсказка': 'Suggestion',
  'Применить': 'Apply',
  'Отклонить': 'Dismiss',
  'Точно': 'High confidence',
  'Возможно': 'Possible',
  'Неуверенно': 'Low confidence',
  'Запланировано': 'Scheduled',
  'Завершена': 'Completed',
  'Черновик': 'Draft',
  'Пропущена': 'Skipped',
  'Время сохранено': 'Time saved',
  'Открыть клиента': 'Open client',
  'Открыть тренировку': 'Open workout',
  'Убрать из расписания': 'Remove from schedule',
  'Новая запись': 'New booking',
  'Создание аккаунта': 'Create account',
  'Присоединяйтесь к тренерам CoachMode': 'Join trainers on CoachMode',
  'Запомнить меня': 'Remember me',
  'Забыли пароль?': 'Forgot password?',
  'Восстановление пароля': 'Password recovery',
  'Отправить ссылку': 'Send link',
  'Новый пароль': 'New password',
  'Сохранить пароль': 'Save password',
  'Назад ко входу': 'Back to sign in',
  'Аккаунт создан!': 'Account created!',
  'Проверьте почту и подтвердите email': 'Check your inbox and confirm your email',
  'Перейти ко входу': 'Go to sign in',
  'Политика конфиденциальности': 'Privacy Policy',
  'Закрытая тестовая версия': 'Closed test version',
  'Статус документа': 'Document status',
  'Какие данные обрабатываются': 'Data we process',
  'Зачем нужны данные': 'Why we process data',
  'Данные клиентов и ответственность тренера': 'Client data and trainer responsibility',
  'Где обрабатываются данные': 'Where data is processed',
  'Искусственный интеллект': 'Artificial intelligence',
  'Хранение и удаление': 'Storage and deletion',
  'Безопасность и ограничения': 'Security and limitations',
  'Изменения Политики': 'Policy changes',
  '\u041d\u043e\u0432\u044b\u0439': 'New',
  '\u041f\u043e\u0438\u0441\u043a...': 'Search...',
  '\u0428\u0430\u0431\u043b\u043e\u043d\u044b \u043a\u043b\u0438\u0435\u043d\u0442\u043e\u0432 \u043d\u0435 \u043d\u0430\u0439\u0434\u0435\u043d\u044b': 'No client templates found',
  '\u0428\u0430\u0431\u043b\u043e\u043d\u044b \u043d\u0435 \u043d\u0430\u0439\u0434\u0435\u043d\u044b': 'No templates found',
  '\u041d\u0435\u0438\u0437\u0432\u0435\u0441\u0442\u043d\u044b\u0439 \u043a\u043b\u0438\u0435\u043d\u0442': 'Unknown client',
  '\u042d\u0442\u043e \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0435 \u043d\u0435\u043b\u044c\u0437\u044f \u043e\u0442\u043c\u0435\u043d\u0438\u0442\u044c.': 'This action cannot be undone.',
  '\u0418\u0437\u043c\u0435\u043d\u0438\u0442\u044c \u0444\u043e\u0442\u043e': 'Change photo',
  '\u0423\u0434\u0430\u043b\u0435\u043d\u0438\u0435 \u0430\u043a\u043a\u0430\u0443\u043d\u0442\u0430': 'Delete account',
  '\u0423\u0434\u0430\u043b\u0438\u0442\u044c \u0430\u043a\u043a\u0430\u0443\u043d\u0442': 'Delete account',
  '\u0423\u0434\u0430\u043b\u0438\u0442\u044c \u0430\u043a\u043a\u0430\u0443\u043d\u0442?': 'Delete account?',
  '\u041d\u0430\u043f\u043e\u043c\u0438\u043d\u0430\u043d\u0438\u044f \u043e \u0442\u0440\u0435\u043d\u0438\u0440\u043e\u0432\u043a\u0430\u0445': 'Workout reminders',
  '\u041e\u0431\u043d\u043e\u0432\u043b\u0435\u043d\u0438\u044f \u043a\u043b\u0438\u0435\u043d\u0442\u043e\u0432': 'Client updates',
  '\u0418\u0437\u043c\u0435\u043d\u0435\u043d\u0438\u044f \u0432 \u043f\u0440\u043e\u0444\u0438\u043b\u044f\u0445': 'Profile changes',
  '\u041d\u0435\u0434\u0435\u043b\u044c\u043d\u044b\u0439 \u043e\u0442\u0447\u0451\u0442': 'Weekly report',
  '\u0421\u0432\u043e\u0434\u043a\u0430 \u0430\u043a\u0442\u0438\u0432\u043d\u043e\u0441\u0442\u0438': 'Activity summary',
  '\u041d\u043e\u0432\u043e\u0441\u0442\u0438 \u0438 \u0430\u043a\u0446\u0438\u0438': 'News and offers',
  '\u0420\u0430\u0441\u0441\u044b\u043b\u043a\u0430 \u043e\u0431\u043d\u043e\u0432\u043b\u0435\u043d\u0438\u0439': 'Product updates',
  'Push-\u0443\u0432\u0435\u0434\u043e\u043c\u043b\u0435\u043d\u0438\u044f': 'Push notifications',
  '\u041e\u0441\u043d\u043e\u0432\u043d\u043e\u0439 \u0441\u043f\u043e\u0441\u043e\u0431 \u0441\u0432\u044f\u0437\u0438': 'Primary contact method',
  '\u0422\u0438\u043f\u044b \u0443\u0432\u0435\u0434\u043e\u043c\u043b\u0435\u043d\u0438\u0439': 'Notification types',
  '\u0412\u0440\u0435\u043c\u044f \u043d\u0430\u043f\u043e\u043c\u0438\u043d\u0430\u043d\u0438\u044f': 'Reminder time',
  '\u0427\u0430\u0441\u044b': 'Hours',
  '\u041c\u0438\u043d\u0443\u0442\u044b': 'Minutes',
  '\u041c\u0435\u0441\u044f\u0447\u043d\u043e': 'Monthly',
  '\u0422\u0435\u043a\u0443\u0449\u0438\u0439': 'Current',
  '\u0414\u043e 3 \u043a\u043b\u0438\u0435\u043d\u0442\u043e\u0432': 'Up to 3 clients',
  '\u0411\u0430\u0437\u043e\u0432\u044b\u0435 \u0448\u0430\u0431\u043b\u043e\u043d\u044b': 'Basic templates',
  '\u0411\u0435\u0437\u043b\u0438\u043c\u0438\u0442 \u043a\u043b\u0438\u0435\u043d\u0442\u043e\u0432': 'Unlimited clients',
  'AI-\u043f\u043e\u043c\u043e\u0449\u043d\u0438\u043a \u0442\u0440\u0435\u043d\u0435\u0440\u0430': 'AI coaching assistant',
  '\u0410\u043d\u0430\u043b\u0438\u0442\u0438\u043a\u0430 \u043f\u0440\u043e\u0433\u0440\u0435\u0441\u0441\u0430': 'Progress analytics',
  '\u041f\u043e\u0434\u0440\u043e\u0431\u043d\u0435\u0435 \u043e\u0431 AI-\u043f\u043e\u043c\u043e\u0449\u043d\u0438\u043a\u0435': 'Learn more about the AI assistant',
  '\u041e\u0442\u043c\u0435\u043d\u0430 \u043f\u043e\u0434\u043f\u0438\u0441\u043a\u0438 \u0432 \u043b\u044e\u0431\u043e\u0435 \u0432\u0440\u0435\u043c\u044f': 'Cancel anytime',
  '\u0412\u0441\u0435 \u0446\u0435\u043d\u044b \u0443\u043a\u0430\u0437\u0430\u043d\u044b \u0432 \u0440\u0443\u0431\u043b\u044f\u0445': 'All prices are in rubles',
  '\u0423\u0434\u0430\u043b\u0438\u0442\u044c \u0437\u0430\u043c\u0435\u0440': 'Delete measurement',
  '\u0423\u0434\u0430\u043b\u0438\u0442\u044c \u044d\u0442\u043e\u0442 \u0437\u0430\u043c\u0435\u0440?': 'Delete this measurement?',
  '\u041a\u043e\u043c\u043c\u0435\u043d\u0442\u0430\u0440\u0438\u0439': 'Comment',
  '\u0418\u0437\u043c\u0435\u043d\u0438\u0442\u044c \u043a\u043e\u043c\u043c\u0435\u043d\u0442\u0430\u0440\u0438\u0439': 'Edit comment',
  '\u041a\u043e\u043c\u043c\u0435\u043d\u0442\u0430\u0440\u0438\u0439 \u043a \u0443\u043f\u0440\u0430\u0436\u043d\u0435\u043d\u0438\u044e...': 'Exercise comment...',
  '\u0417\u0430\u043c\u0435\u043d\u0438\u0442\u044c \u043a\u043b\u0438\u0435\u043d\u0442\u0430': 'Change client',
  '\u0423\u0434\u0430\u043b\u0438\u0442\u044c \u0437\u0430\u043f\u0438\u0441\u044c?': 'Delete booking?',
  '\u041f\u0443\u0441\u0442\u0430\u044f \u0437\u0430\u043f\u0438\u0441\u044c \u043a\u043b\u0438\u0435\u043d\u0442\u0430 \u0431\u0443\u0434\u0435\u0442 \u0443\u0434\u0430\u043b\u0435\u043d\u0430.': 'The empty client booking will be deleted.',
  '\u041f\u0440\u043e\u0432\u0435\u0440\u0438\u0442\u044c': 'Review',
  '\u0412 \u0448\u0430\u0431\u043b\u043e\u043d\u0435 \u043f\u043e\u043a\u0430 \u043d\u0435\u0442 \u0443\u043f\u0440\u0430\u0436\u043d\u0435\u043d\u0438\u0439': 'This template has no exercises yet',
});

Object.assign(textDictionary, {
  'Оформление': 'Appearance',
  'Стандартная': 'Standard',
  'Оливковая': 'Olive',
  'Песочная': 'Sand',
  'Пыльная роза': 'Dusty Rose',
  'Изменить пароль': 'Change password',
  'Новый пароль': 'New password',
  'Повторите пароль': 'Confirm password',
  'Сохранить пароль': 'Save password',
  'Пароль изменён': 'Password changed',
  'Заполните оба поля.': 'Fill in both fields.',
  'Пароли не совпадают.': 'Passwords do not match.',
  'Пароль должен содержать не менее 6 символов.': 'Password must have at least 6 characters.',
  'Для смены пароля войдите в аккаунт заново и повторите попытку.': 'Sign in again before changing your password.',
  'Пароль не соответствует требованиям безопасности аккаунта. Выберите более длинный и сложный пароль.': 'Choose a longer, stronger password to meet account requirements.',
  'Новый пароль должен отличаться от текущего.': 'Choose a password different from the current one.',
  'Сессия завершилась. Войдите в аккаунт заново.': 'Your session ended. Sign in again.',
  'Не удалось изменить пароль. Проверьте подключение и попробуйте ещё раз.': 'Could not change your password. Check your connection and try again.',
  'Минимум 6 символов. Если для аккаунта действуют более строгие требования, приложение сообщит о них.': 'At least 6 characters. The app will show any stronger account requirements.',
  'Доступно в CoachMode Pro': 'Available in CoachMode Pro',
  'Безлимит клиентов и дополнительные возможности персонализации.': 'Unlimited clients and extra personalization options.',
  'До 3 клиентов бесплатно · Pro для персонализации': 'Up to 3 clients free · Pro for personalization',
  'До 3 клиентов': 'Up to 3 clients',
  'Полный функционал': 'Full functionality',
  'История тренировок': 'Workout history',
  'Проведение тренировок': 'Conduct workouts',
  '∞ клиентов': 'Unlimited clients',
  'Эксклюзивные темы': 'Exclusive themes',
  'Цветовые метки клиентов': 'Client color labels',
  'Любимые упражнения ⭐': 'Favorite exercises ⭐',
  'Подключение позже': 'Coming later',
  'Ваш тариф': 'Your plan',
  'Оплата пока не подключена. Free сохраняет все рабочие возможности CoachMode.': 'Payments are not connected yet. Free keeps every core CoachMode workflow.',
  'Безлимит клиентов и персонализация': 'Unlimited clients and personalization',
  'Цветовая метка · Pro': 'Color label · Pro',
  'Без метки': 'No label',
  'Цветовая метка клиента': 'Client color label',
  'Любимые упражнения': 'Favorite exercises',
  'Добавить в любимые': 'Add to favorites',
  'Убрать из любимых': 'Remove from favorites',
  'Не удалось сохранить избранное. Попробуйте ещё раз.': 'Could not save favorites. Try again.',
  'Избранное временно недоступно.': 'Favorites are temporarily unavailable.',
});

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
    if (value.startsWith('Ограничение клиента:')) return value.replace(/^Ограничение клиента:/, 'Client limitation:');
    if (value.startsWith('Показать историю (')) return value.replace(/^Показать историю/, 'Show history');
    if (value.startsWith('Скрытые упражнения (')) return value.replace(/^Скрытые упражнения/, 'Hidden exercises');
    if (/^Подх \d+$/.test(value)) return value.replace(/^Подх/, 'Set');
    if (value.includes(' подх.')) return value.replace(' подх.', ' sets').replace(' кг ср.', ' kg avg.').replace('повт.', 'reps');
    if (value.startsWith('Было:')) return value.replace(/^Было:/, 'Previous:');
    if (value.startsWith('Предлагаю:')) return value.replace(/^Предлагаю:/, 'Suggested:');
    if (value.startsWith('Последний раз:')) return value.replace(/^Последний раз:/, 'Last time:');
    if (value.startsWith('Завершена ·')) return value.replace(/^Завершена/, 'Completed');
    if (value.startsWith('Ещё ')) return value.replace(/^Ещё /, 'More: ');
    if (value.endsWith(' упр.')) return value.replace(' упр.', ' exercises');
    if (value.includes(' подходов')) return value.replace('подходов', 'sets');
  } else {
    if (value.startsWith('For ')) return value.replace(/^For /, 'Для ');
    if (value.startsWith('Found:')) return value.replace(/^Found:/, 'Найдено:');
    if (value.startsWith('Client limitation:')) return value.replace(/^Client limitation:/, 'Ограничение клиента:');
    if (value.startsWith('Show history (')) return value.replace(/^Show history/, 'Показать историю');
    if (value.startsWith('Hidden exercises (')) return value.replace(/^Hidden exercises/, 'Скрытые упражнения');
    if (/^Set \d+$/.test(value)) return value.replace(/^Set/, 'Подх');
    if (value.includes(' sets')) return value.replace(' sets', ' подх.').replace(' kg avg.', ' кг ср.').replace('reps', 'повт.');
    if (value.startsWith('Previous:')) return value.replace(/^Previous:/, 'Было:');
    if (value.startsWith('Suggested:')) return value.replace(/^Suggested:/, 'Предлагаю:');
    if (value.startsWith('Last time:')) return value.replace(/^Last time:/, 'Последний раз:');
    if (value.startsWith('Completed ·')) return value.replace(/^Completed/, 'Завершена');
    if (value.startsWith('More: ')) return value.replace(/^More: /, 'Ещё ');
    if (value.endsWith(' exercises')) return value.replace(' exercises', ' упр.');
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
      if (!parent || parent.closest('[data-no-translate], [translate="no"]') || ['SCRIPT', 'STYLE', 'TEXTAREA'].includes(parent.tagName)) {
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
    if (element.closest('[data-no-translate], [translate="no"]')) return;
    ['placeholder', 'title', 'aria-label'].forEach(attribute => {
      const value = element.getAttribute(attribute);
      if (!value) return;
      const next = translateRaw(value, language);
      if (next !== value) element.setAttribute(attribute, next);
    });
  });
};

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [activeTrainerId, setActiveTrainerId] = useState(() => getTrainerId());
  const [theme, setThemeState] = useState<AppTheme>(() =>
    localStorage.getItem('coachflowTheme') === 'dark' ? 'dark' : 'light'
  );
  const [accentTheme, setAccentThemeState] = useState<AccentTheme>(() => {
    const trainerId = getTrainerId();
    return trainerId && hasProAccess(trainerId) ? readAccentTheme(trainerId) : 'standard';
  });
  const { entitlement } = useEntitlement(activeTrainerId);
  const pro = hasProAccess(activeTrainerId);
  const [savingAccent, setSavingAccent] = useState(false);
  useTrialActivity(savingAccent);
  const [language, setLanguageState] = useState<AppLanguage>(() =>
    localStorage.getItem('coachflowLanguage') === 'en' ? 'en' : 'ru'
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('coachflowTheme', theme);
  }, [theme]);

  useEffect(() => onTrainerAuthStateChange((_authenticated, trainerId) => {
    setActiveTrainerId(trainerId);
    setAccentThemeState(trainerId && hasProAccess(trainerId) ? readAccentTheme(trainerId) : 'standard');
  }), []);

  useEffect(() => {
    document.documentElement.dataset.cfTheme = pro ? accentTheme : 'standard';
  }, [accentTheme, activeTrainerId, entitlement, pro]);

  useEffect(() => {
    if (!entitlement) {
      if (isVerifiedLegacyTrainer(activeTrainerId)) setAccentThemeState(hasProAccess(activeTrainerId) ? readAccentTheme(activeTrainerId) : 'standard');
      return;
    }
    if (entitlement.trainer_id !== activeTrainerId) return;
    setAccentThemeState(normalizeAccentTheme(entitlement.effective_accent_theme));
    if (entitlement.preferred_accent_theme) {
      localStorage.setItem(accentThemeStorageKey(activeTrainerId), entitlement.preferred_accent_theme);
    } else if (hasProAccess(activeTrainerId) && localStorage.getItem(accentThemeStorageKey(activeTrainerId)) !== null) {
      const identity = captureTrainerIdentity();
      void supabase.rpc('set_my_accent_theme', { p_theme: readAccentTheme(activeTrainerId), p_only_if_unset: true }).then(({data,error}) => {
        if (!error && data && isTrainerIdentityCurrent(identity)) setEntitlementSnapshot(data);
      });
    }
  }, [entitlement, activeTrainerId]);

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
  const setAccentTheme = useCallback((nextTheme: AccentTheme) => {
    const trainerId = getTrainerId();
    if (!trainerId) return;
    const normalized = normalizeAccentTheme(nextTheme);
    if (normalized !== 'standard' && !hasProAccess(trainerId)) return;
    if (!hasProAccess(trainerId)) { setAccentThemeState('standard'); return; }
    if (savingAccent) return;
    const identity = captureTrainerIdentity();
    setSavingAccent(true);
    void loadEntitlement().then(async rights => {
      if (!isTrainerIdentityCurrent(identity)) return;
      if (!rights) {
        if (!hasProAccess(trainerId)) throw new Error('Pro required');
        localStorage.setItem(accentThemeStorageKey(trainerId), normalized);
        setAccentThemeState(normalized);
        return;
      }
      const {data,error} = await supabase.rpc('set_my_accent_theme', { p_theme: normalized });
      if (!isTrainerIdentityCurrent(identity)) return;
      if (error) {
        window.dispatchEvent(new CustomEvent('coachflow:preference-error'));
        return;
      }
      setEntitlementSnapshot(data);
      localStorage.setItem(accentThemeStorageKey(trainerId), normalized);
      setAccentThemeState(normalized);
    }).catch(() => window.dispatchEvent(new CustomEvent('coachflow:preference-error'))).finally(() => setSavingAccent(false));
  }, [savingAccent]);
  const setLanguage = useCallback((nextLanguage: AppLanguage) => setLanguageState(nextLanguage), []);
  const t = useCallback((text: string) => translateRaw(text, language), [language]);

  const value = useMemo(() => ({
    theme,
    accentTheme,
    language,
    setTheme,
    setAccentTheme,
    setLanguage,
    t,
  }), [accentTheme, language, setAccentTheme, setLanguage, setTheme, t, theme]);

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  );
}
