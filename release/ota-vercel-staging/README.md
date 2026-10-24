# Локальный макет статического OTA-хостинга

**Предложение отдельного проекта coachflow-ota отменено владельцем 20 октября. Новые проекты не создавать.** Этот локальный макет не опубликован и не связан с Vercel. Для дальнейшей работы исследуется существующий trainer-app; его Production и Preview нельзя считать изолированными по Supabase без отдельной проверки. Существующий Supabase Test — DELETE-ME-CoachFlow / njoazsdgeehxvaieyodw. Не затрагивать schneider-redesign.

Публикуемая папка — только public/, сейчас содержит один health.json без ключей, backend credentials, APK и OTA-пакетов. Пустые/отсутствующие channels и bundles должны отвечать 404, без SPA rewrite и фиктивного release. До любой отдельно разрешённой публикации проверить существующий project ID/owner/назначение/HTTPS/headers; публикация production release остаётся отдельным действием.

Конфигурация разделяет no-store metadata и immutable bundles, разрешает только заданный Capacitor origin https://localhost. Хостинг не заменяет проверку RSA/SHA256, runtime/API/native bounds, readiness/rollback и safe Apply. Test и production releases используют разные ключи и контракты окружения. Существующие каналы не изменены.

Текущий план Vercel Hobby: только personal/non-commercial. До коммерческого production использования согласовать подходящий тариф/хостинг; платные функции автоматически не включать. Этот макет не доказывает готовность production OTA.
