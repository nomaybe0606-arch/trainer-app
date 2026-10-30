> Обновление M42, 29.10.2026: актуальные результаты — [M42-IMPLEMENTATION.md](M42-IMPLEMENTATION.md). Ниже сохранены исходные результаты глубокого аудита до реализации M42; прежние формулировки «proposal» / «APK не пересобран» относятся к тому этапу. Production не изменён.

# Производительность

Измерено: published copy-only mount JS ~829 KB raw/~242 KB gzip; local final ~891 KB/~245 KB gzip, CSS ~73 KB/~13 KB gzip. Build предупреждает chunk>500 KB. После security toolchain patch raw размер вырос; ускорение не заявляется.

main динамически импортирует mountApp, но App импортирует большинство экранов. Конкретная P2 задача — lazy loading admin/history/builder после профилирования iPhone; массовое дробление сейчас не делалось.

История batch по client и exercise IDs, 20+lookahead на страницу, максимум 50 страниц; не N+1 на каждую карточку. Worst-case до ~1000 исторических тренировок. Полная история пагинируется. Каталог stable order name/id и страницы 100; count exact может быть дорогим на большом каталоге.

Full set save/reorder делают последовательные HTTP запросы по строкам: latency и atomicity CF-AUD-007. Proposed M42 batch адресует конкретный кейс, но ещё не включён. Roster unpaginated плюс refetch 30s: масштабный тест нужен на отдельном стенде. Возможное max_rows усечение — гипотеза, не воспроизведённый production-дефект.

Индексы/FK/RLS catalog сохранён в schema-audit.json. Seq Scan малой таблицы не объявлен проблемой. EXPLAIN ANALYZE VOLATILE entitlement на production не выполнялся, чтобы не выполнять скрытые записи ради read-only профилирования.

Cold start на слабом iPhone, реальные p95 RPC, тысячи клиентов и нагрузка не измерялись. Production load test не запускался; desktop fixture latency нельзя переносить на мобильные сети.
