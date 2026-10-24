# RU external runtime dependencies

| Dependency | Current purpose | RU preparation |
|---|---|---|
| `*.supabase.co` | Auth, Data API, RPC and feedback Realtime | Replace through RU API before cutover |
| Vercel | Static SPA hosting | Timeweb App Platform frontend |
| `fonts.googleapis.com` / Google font assets | Inter font CSS/font files | Self-host Inter in the RU build before independence qualification |
| SMTP provider | Future password reset delivery | Configure a Russian/approved mail service in backend secrets |
| External safety/reference links | User-opened informational pages | Non-critical; application remains usable if unavailable |

No application runtime calls to Supabase Storage, Edge Functions, analytics,
Sentry, Stripe or YooKassa were found in the current source inventory.

