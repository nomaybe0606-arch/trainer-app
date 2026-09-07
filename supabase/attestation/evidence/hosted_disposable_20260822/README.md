# Hosted disposable rehearsal evidence — 2026-08-22

Этот каталог содержит committed, обезличенную копию всех evidence artifacts
из временной CLI lab и вручную экспортированных результатов.

Исходные скачанные snapshot CSV не были найдены в доступных локальных
каталогах. Два committed snapshot-файла являются точной транскрипцией полных
CSV results, переданных оператором в review-сессии. Их hashes поэтому относятся
к committed транскрипциям, а не к исходным browser downloads.
sql-editor-checkpoints.csv — нормализованная сводка финальных result rows,
подтверждённых оператором, а не сырой Dashboard export.

## Состав

- cli/: все 72 файла из lab с исходными именами;
- snapshots/ledger-before-recovery-empty.csv: 26-section BEFORE;
- snapshots/ledger-after-recovery-applied.csv: 26-section AFTER;
- sql-editor-checkpoints.csv: зафиксированные финальные rows ручных hosted
  checkpoints;
- evidence-manifest.json: размер и SHA-256 каждого evidence artifact.

## Redaction

Перед добавлением были удалены:

- clear disposable project ref;
- Session pooler host;
- credential-bearing connection URL;
- ANSI terminal escape sequences.

Дополнительно проверено отсутствие disposable password, synthetic email и
synthetic Auth UUID. Version numbers, migration filenames, exit messages,
counts и database error classes сохранены.

Committed hashes относятся к обезличенным копиям CLI logs и транскрибированным
snapshot/checkpoint files. Не использовать их как доказательство byte-identity
секретных raw logs или исходных browser downloads.

## Интерпретация

Файлы 00–02g фиксируют первоначальные connectivity/orchestration diagnostics.
Неуспешный db push не дошёл до Applying migration; последующие probes
подтвердили отсутствие application schema и ledger.

Файлы 08 фиксируют unauthenticated canary failure, read-only target probe и
успешный authenticated reverted canary.

Файлы 09 содержат 28 успешных single-version metadata repairs. Файлы 10
содержат migration-list проверки возрастающего remote prefix. Файл
11-list-final.txt подтверждает exact 28 Remote и migration 29 Local-only.
Файл 12-final-dry-run.txt предлагает только migration 29 и не применяет её.

Некоторые CLI glyphs были декодированы PowerShell как mojibake. Это
presentation artifact; machine gates используют 14-digit versions.

## Не включено

Clear target identity и credentials намеренно не включены. Production evidence
phase 1/phase 2 остаётся private external evidence, как записано в
remote_baseline_20260812120000.json, и не является частью этого synthetic
rehearsal-каталога.
