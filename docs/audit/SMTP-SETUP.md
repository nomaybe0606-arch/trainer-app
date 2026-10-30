# Настройка почты для владельца

Production signup включён, но SMTP отсутствует. Встроенная почта Supabase — тестовая: 2 письма/час, адреса команды; observed 429 over_email_send_rate_limit. Ожидание quota не сделает её пригодной для всех пользователей.

Проверено по официальной документации Supabase 29.10.2026. В этой задаче SMTP и настройки production НЕ менялись. Anonymous signup на Test прошёл HTTP 200 с автоматическим Trial; доставка email не проверялась и не заменяет production SMTP-приёмку.

## Параметры, которые понадобятся

| Поле Supabase | Что вводить |
|---|---|
| Sender email | Подтверждённый адрес отправителя у выбранного провайдера |
| Sender name | CoachFlow |
| Host | SMTP hostname из кабинета провайдера |
| Port | Выданный провайдером порт, обычно 587/STARTTLS или 465/TLS |
| Username | SMTP login; он может отличаться от вашего email |
| Password | Отдельный SMTP password/key, не пароль входа в Supabase |

Не передавать эти значения в frontend, VITE-переменные, чат или Git. SPF/DKIM/DMARC нужны только в DNS вашего домена, настройки от разных провайдеров не смешивать.

## Подготовка

Нужен SMTP transactional-email сервис и подтверждённый отправитель. Новые платные сервисы/домен не создавались. Если выбранный провайдер требует DNS SPF/DKIM, нужен управляемый вами домен: зона vercel.app принадлежит Vercel, настройки почтового DNS для trainer-app-umber.vercel.app сами по себе недоступны. Адрес приложения менять не обязательно. Условия тарифа проверяются у провайдера до регистрации.

1. Выберите провайдера, подтвердите sender/domain; добавьте выданные SPF/DKIM и при необходимости DMARC. Не создавайте второй конфликтующий SPF. Дождитесь Verified.
2. Получите Host, Port, Username, SMTP Password/key и From email. Сохраните в менеджере паролей. В чат/Git/.env не отправляйте.
3. Supabase Dashboard → Trainer Up → именно CoachFlow production, ref hcmkxgdavtxeeekvucis. Не DELETE-ME.
4. Authentication → Emails → SMTP Settings → Enable custom SMTP. Host/Port/Username/Password согласно провайдеру, Sender email, Sender name CoachFlow → Save. Site URL/redirect allowlist ради SMTP не менять.
5. Authentication → Rate Limits: email quota в пределах плана провайдера, небольшой стартовый объём. Authentication → Sign In / Providers → Email: Confirm email оставить включённым. Не отключать остальные защиты.
6. Откройте свою referral link в Safari. В published версии может понадобиться Создать аккаунт; убедитесь, что код заполнен. Новый контролируемый email, не уже существующий аккаунт.
7. Подтвердите пришедшее письмо. Если оно открывает Safari, вернитесь в PWA и войдите теми же email/паролем — переносить токен или переустанавливать PWA не нужно.
8. Проверьте 14 дней Trial и обезличенное приглашение у inviter. После перезапуска/повторного входа даты и связь сохраняются. Реальная награда требует 2 клиентов, 5 saved completed workouts за 3 серверных календарных дня; production dates не подменять.
9. Сообщите только результат, время и безопасный код ошибки. Не присылайте пароль, SMTP key или confirmation URL — он содержит секреты.

Письмо не пришло: Spam, delivery logs провайдера, Verified sender, DNS и Auth logs. Не повторяйте signup много раз — это расходует quota. Не заменяйте SMTP отключением Confirm email.

Официальные источники: [SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [rate limits](https://supabase.com/docs/guides/auth/rate-limits), [Auth testing](https://supabase.com/docs/guides/auth/testing-auth-flows).
