> Обновление M42, 29.10.2026: актуальные результаты — [M42-IMPLEMENTATION.md](M42-IMPLEMENTATION.md). Ниже сохранены исходные результаты глубокого аудита до реализации M42; прежние формулировки «proposal» / «APK не пересобран» относятся к тому этапу. Production не изменён.

# Работа тренера

Оценка actual UI handlers и headless browser; не субъективная проверка одной рукой на телефоне. Дизайн и навигация не переработаны.

| Задача | Конкретная проблема / результат |
|---|---|
| Начать занятие | Клиенты → карточка → план/начало, обычно 3 нажатия при готовом плане |
| Повторить прошлую | один тап по карточке; прежний пустой экран скрывал правильную БД. Initial fix опубликован |
| Заменить занятый тренажёр | выбор замены и нового exercise; при completed sets ещё выбор режима. Atomic replacement/own history проверены |
| Быстрые 12.5/100 | partial input не пишет 0; refetch не снимает фокус. Chromium+SQL PASS |
| Несколько клиентов/групп | late save должен быть scoped workout ID; завершение участника не ломает оставшийся. 25 React PASS |
| Ошибка сохранения | старое сообщение путает maintenance/quota/конфликт с сетью. Local error mapping и explicit recovery адресуют причину |
| Referral onboarding | лишний login→register из-за INITIAL_SESSION. Local fix сохраняет форму |
| Возврат в builder | раньше RAM-only draft и потерянная version. Local recovery сохраняет оба |
| Открыть приватность | password не нужен в persistent storage; overlay сохраняет RAM форму. 19 checks |

Не добавлялись навязчивые Pro/payment окна. SMTP не обходится отключением email confirmation. Touch targets/клавиатура iOS/одноручное переключение требуют ручной приёмки по MOBILE-PWA.md.
