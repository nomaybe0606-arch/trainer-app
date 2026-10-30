# Готовность после M42

Актуализация 30.10.2026: M42 и соответствующий frontend внедрены, пользовательский доступ открыт. Итог: [M42-PRODUCTION-20261030.md](./M42-PRODUCTION-20261030.md). Ниже — исторический отчёт до переключения.

Локальная и тестовая квалификация PASS; production release NO-GO до отдельного согласования и контрольных точек.

| Направление | Состояние |
|---|---|
| Production | Не изменён, M41; новые аудиторские fixes не опубликованы |
| Test Supabase | M42, реальные Auth/PostgREST/RLS tests PASS; свои fixtures удалены |
| Атомарность/CAS/nonce | PASS SQL/HTTP/React; M41 write bypass закрыт только в Test |
| APK | 1.0.1 v11, release cert прежний, OTAoff; физический Android NOT RUN |
| Email signup production | SMTP ещё нужен; Test anonymous signup PASS не подтверждает доставку production email |
| Внешняя публикация | Не выполнялась; нужны отдельные разрешения |

Полный план GO/NO-GO, rollback и точные реквизиты APK — [M42-IMPLEMENTATION.md](M42-IMPLEMENTATION.md). Не откатывать на M41 frontend после M42 и не возвращать raw write-grants для совместимости старых PWA. Нужны сохранённые/экспортированные старые draft, новое окно и свежий полный backup с проверкой восстановления.
