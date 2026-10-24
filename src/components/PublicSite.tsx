import { useEffect, type ReactNode } from 'react';
import {
  ArrowRight,
  CalendarCheck2,
  Check,
  Dumbbell,
  History,
  LayoutTemplate,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { PublicRoute } from '../lib/publicRoutes';

const siteDescription = 'Создание и проведение тренировок, история клиентов и отслеживание прогрессии.';

const metadata: Record<PublicRoute, { title: string; description: string }> = {
  '/': {
    title: 'CoachFlow — сервис для фитнес-тренеров',
    description: siteDescription,
  },
  '/pricing': {
    title: 'Тарифы CoachFlow',
    description: 'Тарифы Free, Pro и будущий AI-тариф CoachFlow.',
  },
  '/offer': {
    title: 'Публичная оферта CoachFlow',
    description: 'Условия предоставления доступа к онлайн-сервису CoachFlow.',
  },
  '/privacy': {
    title: 'Политика конфиденциальности CoachFlow',
    description: 'Информация об обработке данных в сервисе CoachFlow.',
  },
  '/contacts': {
    title: 'Контакты и реквизиты CoachFlow',
    description: 'Контактная информация и реквизиты исполнителя CoachFlow.',
  },
};

const footerLinks = [
  { href: '/pricing', label: 'Тарифы' },
  { href: '/offer', label: 'Оферта' },
  { href: '/privacy', label: 'Политика конфиденциальности' },
  { href: '/contacts', label: 'Контакты и реквизиты' },
];

const featureCards = [
  { icon: Users, title: 'Клиенты', text: 'Карточки клиентов, цели, заметки и замеры.' },
  { icon: LayoutTemplate, title: 'Конструктор', text: 'Создание тренировок и повторно используемых шаблонов.' },
  { icon: CalendarCheck2, title: 'Проведение', text: 'Рабочий экран тренировки с упражнениями и подходами.' },
  { icon: History, title: 'История', text: 'Сохранённые тренировки и результаты выполнения.' },
  { icon: TrendingUp, title: 'Прогрессия', text: 'Динамика рабочих показателей клиента.' },
  { icon: Dumbbell, title: 'Упражнения', text: 'Каталог упражнений и быстрые замены в тренировке.' },
];

const freeFeatures = [
  'До 3 клиентов',
  'Основной функционал',
  'История тренировок',
  'Проведение тренировок',
];

const proFeatures = [
  'Без ограничения количества клиентов',
  'Эксклюзивные темы',
  'Цветовые метки клиентов',
  'Любимые упражнения',
];

const aiFeatures = [
  'Все возможности Pro',
  'AI-возможности будут описаны перед запуском тарифа',
];

const offerSections = [
  {
    title: '1. Общие положения',
    paragraphs: [
      'Настоящий документ является проектом публичной оферты о предоставлении доступа к онлайн-сервису CoachFlow. До ручной юридической проверки и запуска платёжной функции документ не должен использоваться для приёма оплаты.',
      'Исполнитель — Мартиросов Владислав Арамович, плательщик налога на профессиональный доход, ИНН 260703626187. Дата вступления оферты в силу: 16 сентября 2026 года.',
    ],
  },
  {
    title: '2. Термины',
    paragraphs: [
      'CoachFlow — онлайн-сервис для фитнес-тренеров, предназначенный для создания и проведения тренировок, ведения клиентов, истории и прогрессии.',
      'Пользователь — дееспособное лицо, создавшее аккаунт и использующее сервис. Тариф — набор доступных возможностей и срок доступа, указанные на странице «Тарифы».',
    ],
  },
  {
    title: '3. Предмет оферты',
    paragraphs: [
      'Исполнитель предоставляет Пользователю право доступа к возможностям CoachFlow в пределах выбранного тарифа, а Пользователь принимает условия оферты и, для платного тарифа, оплачивает доступ после запуска платёжной функции.',
      'CoachFlow предоставляет программные инструменты для организации тренировочного процесса и не оказывает медицинские услуги.',
    ],
  },
  {
    title: '4. Порядок предоставления доступа к CoachFlow',
    paragraphs: [
      'Для использования сервиса Пользователь создаёт аккаунт и обеспечивает сохранность данных для входа. Бесплатные возможности доступны согласно действующим ограничениям тарифа Free.',
      'Порядок активации платного доступа будет опубликован до начала приёма платежей. В текущей версии сайта оплата и автоматическая активация тарифа не выполняются.',
    ],
  },
  {
    title: '5. Тарифы и порядок оплаты',
    paragraphs: [
      'Тариф Free предоставляется без оплаты. Стоимость тарифа Pro: 99 ₽ за месяц или 949 ₽ за год. Актуальный состав тарифов указывается на странице «Тарифы».',
      'Способ и момент оплаты, а также платёжный оператор будут указаны на сайте после подключения приёма платежей. Автоматические регулярные списания в текущей версии не используются.',
    ],
  },
  {
    title: '6. Срок предоставления доступа',
    paragraphs: [
      'Срок платного доступа и дата его начала должны быть показаны Пользователю до оплаты. Доступ предоставляется на выбранный оплаченный период — один месяц или один год — без автоматического продления.',
    ],
  },
  {
    title: '7. Отмена и прекращение использования',
    paragraphs: [
      'Пользователь может прекратить использование сервиса и удалить аккаунт доступным в приложении способом. Прекращение использования само по себе не создаёт новый платёж и не означает автоматическое списание средств.',
      'Исполнитель может ограничить доступ при нарушении условий оферты, требований закона или безопасности других пользователей, уведомив Пользователя, когда это возможно.',
    ],
  },
  {
    title: '8. Возвраты',
    paragraphs: [
      'Запрос на возврат направляется по адресу coachflow2026@proton.me с указанием аккаунта и обстоятельств обращения. Решение принимается с учётом фактически предоставленного периода доступа, причины обращения и применимых требований законодательства.',
      'Точные сроки и способ возврата должны быть дополнительно проверены владельцем до запуска оплаты и согласованы с фактическим платёжным сценарием.',
    ],
  },
  {
    title: '9. Права и обязанности Пользователя',
    paragraphs: [
      'Пользователь обязуется предоставлять достоверные данные аккаунта, не передавать доступ третьим лицам, соблюдать закон и права клиентов, данные которых он вносит в CoachFlow.',
      'Пользователь вправе использовать оплаченные возможности в течение срока доступа и обращаться по вопросам работы сервиса и обработки данных.',
    ],
  },
  {
    title: '10. Права и обязанности Исполнителя',
    paragraphs: [
      'Исполнитель обеспечивает доступность оплаченных возможностей в рамках выбранного тарифа, принимает разумные меры защиты данных и сообщает о существенных изменениях условий.',
      'Исполнитель вправе обновлять сервис, проводить технические работы и изменять состав будущих тарифов до их покупки. Уже оплаченный объём доступа не должен ухудшаться без законного основания.',
    ],
  },
  {
    title: '11. Ответственность',
    paragraphs: [
      'Стороны несут ответственность в соответствии с применимым законодательством. Пользователь самостоятельно отвечает за законность внесения данных своих клиентов и за профессиональные решения, принятые на основании тренировочной информации.',
      'Сервис не заменяет медицинскую консультацию и не гарантирует конкретный спортивный результат.',
    ],
  },
  {
    title: '12. Персональные данные',
    paragraphs: [
      'Порядок обработки персональных данных описан в Политике конфиденциальности CoachFlow, доступной по ссылке ниже. Пользователь обязан иметь законное основание для внесения данных своих клиентов.',
    ],
    link: { href: '/privacy', label: 'Открыть Политику конфиденциальности' },
  },
  {
    title: '13. Изменение условий',
    paragraphs: [
      'Исполнитель может изменять оферту, публикуя новую редакцию на этой странице и указывая дату вступления в силу. Изменения не применяются задним числом к уже завершённым периодам доступа, если иное не требуется законом.',
    ],
  },
  {
    title: '14. Контактная информация и реквизиты',
    paragraphs: [
      'Исполнитель: Мартиросов Владислав Арамович. Статус: плательщик налога на профессиональный доход (самозанятый). ИНН: 260703626187. Email: coachflow2026@proton.me.',
    ],
    link: { href: '/contacts', label: 'Контакты и реквизиты' },
  },
];

const privacySections = [
  {
    title: '1. Оператор и статус документа',
    paragraphs: [
      'Оператор персональных данных: Мартиросов Владислав Арамович, ИНН 260703626187. Контакт по вопросам обработки данных: coachflow2026@proton.me. Дата вступления Политики в силу: 16 сентября 2026 года.',
      'Это проект документа для ручной проверки владельцем перед публикацией и началом коммерческого использования CoachFlow.',
    ],
  },
  {
    title: '2. Какие данные обрабатываются',
    items: [
      'Данные аккаунта тренера: имя, контакты, фотография и сведения профиля.',
      'Данные клиентов, внесённые тренером: имя, контакты, фотография, цели, ограничения, заметки и замеры.',
      'Тренировочные данные: расписание, упражнения, подходы, веса, повторения, RPE, история и показатели прогресса.',
      'Технические данные: IP-адрес, браузер, устройство, данные сессии и диагностические журналы.',
      'Локальные данные браузера, необходимые для сессии, настроек и восстановления незавершённых действий.',
    ],
  },
  {
    title: '3. Цели обработки',
    items: [
      'Регистрация, вход и управление аккаунтом.',
      'Ведение клиентов, тренировок, шаблонов и истории результатов.',
      'Отображение прогресса, обеспечение безопасности и диагностика ошибок.',
      'Обработка обращений и выполнение запросов пользователя по его данным.',
    ],
  },
  {
    title: '4. Данные клиентов тренера',
    paragraphs: [
      'Тренер самостоятельно определяет законное основание для внесения данных клиента, уведомляет клиента об использовании сервиса и добавляет только сведения, необходимые для тренировочного процесса.',
      'CoachFlow не предназначен для хранения паспортных данных, платёжных реквизитов, медицинских документов или диагнозов. Тренеру не следует вносить избыточные чувствительные сведения.',
    ],
  },
  {
    title: '5. Инфраструктура и передача данных',
    paragraphs: [
      'В текущей версии авторизация и база данных работают через Supabase, а веб-приложение размещено на Vercel. Их инфраструктура может находиться за пределами Российской Федерации.',
      'Отдельному AI-провайдеру персональные данные сейчас не передаются. Перед запуском таких функций Политика должна быть обновлена.',
    ],
  },
  {
    title: '6. Хранение, защита и удаление',
    paragraphs: [
      'Данные хранятся, пока существует аккаунт или пока они нужны для заявленных целей, с учётом обязательных сроков хранения. Для разграничения доступа используются авторизация и изоляция данных тренеров.',
      'Пользователь может удалить аккаунт штатным способом или направить запрос на исправление и удаление данных по адресу coachflow2026@proton.me. Резервные копии и технические журналы могут обновляться по отдельному циклу хранения.',
    ],
  },
  {
    title: '7. Права пользователя',
    paragraphs: [
      'Пользователь вправе запросить сведения об обработке, исправление неточных данных, прекращение обработки или удаление данных в случаях, предусмотренных применимым законодательством. Для защиты аккаунта может потребоваться подтверждение личности.',
    ],
  },
  {
    title: '8. Изменения и контакты',
    paragraphs: [
      'Новая редакция Политики публикуется на этой странице с обновлённой датой. Вопросы можно направить по адресу coachflow2026@proton.me.',
    ],
  },
];

export default function PublicSite({ route }: { route: PublicRoute }) {
  useEffect(() => {
    document.title = metadata[route].title;
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    description?.setAttribute('content', metadata[route].description);
  }, [route]);

  return (
    <div className="min-h-[100dvh] bg-[var(--cf-surface-tint)] text-gray-900 dark:bg-[var(--cf-canvas)]">
      <PublicHeader />
      {route === '/' && <LandingPage />}
      {route === '/pricing' && <PricingPage />}
      {route === '/offer' && (
        <LegalDocument
          eyebrow="Юридическая информация"
          title="Публичная оферта"
          subtitle="Условия предоставления сервиса CoachFlow"
          sections={offerSections}
        />
      )}
      {route === '/privacy' && (
        <LegalDocument
          eyebrow="Обработка данных"
          title="Политика конфиденциальности"
          subtitle="Публичный проект политики CoachFlow"
          sections={privacySections}
        />
      )}
      {route === '/contacts' && <ContactsPage />}
      <PublicFooter />
    </div>
  );
}

function PublicHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-gray-100 bg-white/80 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <a href="/" className="flex items-center gap-2 font-bold text-gray-900" aria-label="CoachFlow — главная">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-600 text-white">
            <Dumbbell className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>CoachFlow</span>
        </a>
        <nav className="flex items-center gap-2" aria-label="Основная навигация">
          <a href="/pricing" className="hidden rounded-xl px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 sm:inline-flex">
            Тарифы
          </a>
          <a href="/app" className="btn-primary px-4 text-sm">
            Войти
          </a>
        </nav>
      </div>
    </header>
  );
}

function LandingPage() {
  return (
    <main>
      <section className="mx-auto grid max-w-5xl gap-8 px-4 pb-12 pt-14 sm:px-6 sm:pb-16 sm:pt-20 lg:grid-cols-[1.15fr_.85fr] lg:items-center">
        <div>
          <span className="badge-blue">Закрытая бета</span>
          <h1 className="mt-5 max-w-3xl text-4xl font-bold tracking-tight text-gray-900 sm:text-5xl">
            Рабочее пространство фитнес-тренера
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-gray-600 sm:text-lg">
            CoachFlow — сервис для создания и проведения тренировок, ведения истории клиентов и отслеживания прогрессии.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <a href="/app" className="btn-primary gap-2 px-5 py-3">
              Войти
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <a href="/pricing" className="btn-secondary px-5 py-3 text-center">
              Тарифы
            </a>
          </div>
        </div>

        <div className="card p-5 sm:p-6">
          <div className="rounded-2xl bg-primary-50 p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-600 text-white">
                <CalendarCheck2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-900">Тренировка в одном экране</p>
                <p className="text-xs text-gray-500">План · подходы · история</p>
              </div>
            </div>
            <div className="mt-5 space-y-2">
              {['Разминка', 'Основная часть', 'Результаты клиента'].map((item, index) => (
                <div key={item} className="flex items-center gap-3 rounded-xl bg-white p-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-100 text-xs font-bold text-primary-700">
                    {index + 1}
                  </span>
                  <span className="text-sm font-medium text-gray-700">{item}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-16 sm:px-6">
        <div className="mb-6 max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-600">Возможности</p>
          <h2 className="mt-2 text-2xl font-bold text-gray-900">Всё необходимое для ежедневной работы</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {featureCards.map(({ icon: Icon, title, text }) => (
            <article key={title} className="card p-5">
              <Icon className="h-5 w-5 text-primary-600" aria-hidden="true" />
              <h3 className="mt-4 text-base font-semibold text-gray-900">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-gray-500">{text}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function PricingPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-600">Тарифы</p>
        <h1 className="mt-3 text-3xl font-bold text-gray-900 sm:text-4xl">Выберите возможности CoachFlow</h1>
        <p className="mt-3 text-sm leading-relaxed text-gray-500">
          Платёжная функция пока не подключена. До её запуска сайт не принимает оплату.
        </p>
      </div>

      <div className="mt-9 grid gap-4 lg:grid-cols-3">
        <PublicPlanCard name="Free" price="0 ₽" features={freeFeatures} action={<a href="/app" className="btn-secondary mt-5 w-full py-3 text-center">Войти</a>} />
        <PublicPlanCard
          name="Pro"
          price="99 ₽ / месяц · 949 ₽ / год"
          features={proFeatures}
          highlighted
          action={<button type="button" className="btn-primary mt-5 w-full py-3" disabled>Оплата пока недоступна</button>}
        />
        <PublicPlanCard
          name="AI"
          price="В разработке"
          badge="Скоро"
          features={aiFeatures}
          unavailable
          action={<button type="button" className="btn-secondary mt-5 w-full py-3" disabled>В разработке</button>}
        />
      </div>
    </main>
  );
}

function PublicPlanCard({
  name,
  price,
  badge,
  features,
  highlighted = false,
  unavailable = false,
  action,
}: {
  name: string;
  price: string;
  badge?: string;
  features: string[];
  highlighted?: boolean;
  unavailable?: boolean;
  action: ReactNode;
}) {
  return (
    <section className={`card flex flex-col p-5 ${highlighted ? 'ring-2 ring-primary-200' : ''} ${unavailable ? 'border border-dashed border-gray-300 opacity-75' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            {unavailable ? <Sparkles className="h-5 w-5 text-gray-400" aria-hidden="true" /> : <ShieldCheck className="h-5 w-5 text-primary-600" aria-hidden="true" />}
            <h2 className="text-xl font-bold text-gray-900">{name}</h2>
          </div>
          <p className="mt-2 min-h-12 text-lg font-semibold leading-snug text-gray-800">{price}</p>
        </div>
        {badge && <span className="badge-gray shrink-0">{badge}</span>}
      </div>
      <ul className="mt-5 flex-1 space-y-2.5">
        {features.map(feature => (
          <li key={feature} className="flex items-start gap-2 text-sm text-gray-600">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary-500" aria-hidden="true" />
            <span>{feature}</span>
          </li>
        ))}
      </ul>
      {action}
    </section>
  );
}

function LegalDocument({
  eyebrow,
  title,
  subtitle,
  sections,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  sections: Array<{
    title: string;
    paragraphs?: string[];
    items?: string[];
    link?: { href: string; label: string };
  }>;
}) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-600">{eyebrow}</p>
      <h1 className="mt-3 text-3xl font-bold text-gray-900">{title}</h1>
      <p className="mt-2 text-sm text-gray-500">{subtitle}</p>

      <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <div className="flex items-start gap-3">
          <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <p className="text-sm leading-relaxed text-amber-700">
            Проект документа: перед приёмом оплаты требуется ручная юридическая проверка владельцем.
          </p>
        </div>
      </div>

      <div className="mt-6 space-y-3">
        {sections.map(section => (
          <section key={section.title} className="card p-5">
            <h2 className="text-base font-semibold text-gray-900">{section.title}</h2>
            {section.paragraphs?.map(paragraph => (
              <p key={paragraph} className="mt-2 text-sm leading-relaxed text-gray-600">{paragraph}</p>
            ))}
            {section.items && (
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-gray-600">
                {section.items.map(item => <li key={item}>{item}</li>)}
              </ul>
            )}
            {section.link && (
              <a href={section.link.href} className="mt-3 inline-flex text-sm font-semibold text-primary-600 hover:text-primary-700">
                {section.link.label}
              </a>
            )}
          </section>
        ))}
      </div>
    </main>
  );
}

function ContactsPage() {
  const contacts = [
    { label: 'Исполнитель', value: 'Мартиросов Владислав Арамович' },
    { label: 'Статус', value: 'Плательщик налога на профессиональный доход (самозанятый)' },
    { label: 'ИНН', value: '260703626187' },
    { label: 'Email', value: 'coachflow2026@proton.me' },
  ];

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-600">CoachFlow</p>
      <h1 className="mt-3 text-3xl font-bold text-gray-900">Контакты и реквизиты</h1>
      <p className="mt-3 text-sm leading-relaxed text-gray-500">
        Контактная информация исполнителя сервиса CoachFlow.
      </p>

      <section className="card mt-7 overflow-hidden">
        <dl className="divide-y divide-gray-100">
          {contacts.map(item => (
            <div key={item.label} className="grid gap-1 px-5 py-4 sm:grid-cols-[160px_1fr] sm:gap-4">
              <dt className="text-xs font-semibold uppercase tracking-wide text-gray-400">{item.label}</dt>
              <dd className="text-sm font-medium text-gray-800">{item.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="mt-6">
        <a href="mailto:coachflow2026@proton.me" className="card flex items-center gap-3 p-4 hover:text-primary-600">
          <Mail className="h-5 w-5 text-primary-600" aria-hidden="true" />
          <span className="text-sm text-gray-600">coachflow2026@proton.me</span>
        </a>
      </div>
    </main>
  );
}

function PublicFooter() {
  return (
    <footer className="border-t border-gray-100 bg-white/60 pb-[calc(24px+env(safe-area-inset-bottom))] pt-6">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 sm:px-6">
        <nav className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-medium text-gray-500" aria-label="Юридическая информация">
          {footerLinks.map(link => (
            <a key={link.href} href={link.href} className="hover:text-primary-600">{link.label}</a>
          ))}
        </nav>
        <p className="text-xs text-gray-400">© {new Date().getFullYear()} CoachFlow</p>
      </div>
    </footer>
  );
}
