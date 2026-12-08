import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PUBLIC_ROUTES,
  resolvePublicRoute,
  resolveStandalonePublicRoute,
} from '../src/lib/publicRoutes.ts';

assert.deepEqual(PUBLIC_ROUTES, ['/', '/pricing', '/offer', '/privacy', '/contacts']);
for (const route of PUBLIC_ROUTES) assert.equal(resolvePublicRoute(route), route);
assert.equal(resolvePublicRoute('/pricing/'), '/pricing');
assert.equal(resolvePublicRoute('/app'), null);
assert.equal(resolvePublicRoute('/clients'), null);
assert.equal(resolveStandalonePublicRoute('/'), null);
assert.equal(resolveStandalonePublicRoute('/offer'), '/offer');

const app = readFileSync('src/App.tsx', 'utf8');
assert.match(app, /resolveStandalonePublicRoute\(window\.location\.pathname\)/);
assert.match(app, /publicRoute \? <PublicSite route=\{publicRoute\} \/> : <AuthenticatedApp \/>/);
assert.match(app, /isAuthenticated \? 'dashboard' : isRootLanding \? 'landing' : 'login'/);
assert.match(app, /const authScreens: Screen\[\] = \['landing', 'login'/);
assert.match(app, /enabled: authReady && Boolean\(activeTrainerId\)/);

const publicSite = readFileSync('src/components/PublicSite.tsx', 'utf8');
for (const route of PUBLIC_ROUTES.slice(1)) {
  assert.match(publicSite, new RegExp(`href(?::|=)[ ]?["']${route}["']`));
}
for (const phrase of [
  'CoachMode — сервис для создания и проведения тренировок, ведения истории клиентов и отслеживания прогрессии.',
  '0 ₽',
  'следующие покупки — 199 ₽ за месяц',
  'Публичная оферта',
  'Политика конфиденциальности',
  'Контакты и реквизиты',
]) assert.ok(publicSite.includes(phrase), `public site includes: ${phrase}`);

for (const value of [
  'Мартиросов Владислав Арамович',
  '260703626187',
  'coachflow2026@proton.me',
  '16 сентября 2026 года',
  'Первая платная подписка при выборе месяца — 139 ₽',
]) assert.ok(publicSite.includes(value), `public site includes supplied merchant data: ${value}`);
assert.doesNotMatch(publicSite, /\[(?:ФИО САМОЗАНЯТОГО|ИНН|EMAIL|ТЕЛЕФОН|ДАТА ВСТУПЛЕНИЯ В СИЛУ|ЦЕНА PRO|УКАЗАТЬ ЦЕНУ)\]/);
assert.doesNotMatch(publicSite, /Телефон|Phone/);

assert.equal((publicSite.match(/title: '\d+\./g) ?? []).length, 22, 'offer and privacy sections remain complete');
assert.doesNotMatch(publicSite, /name="AI"|aiFeatures|будущий AI-тариф|AI-возможности/);
assert.doesNotMatch(readFileSync('src/components/SubscriptionScreen.tsx','utf8'), /SUBSCRIPTION_PLANS\.ai|Sparkles|Будущий тариф/);
assert.match(publicSite, /Платёжная функция пока не подключена/);
assert.doesNotMatch(publicSite, /from ['"]\.\.\/lib\/supabase|service_role|VITE_SUPABASE|fetch\(|Smart Fill|Умное заполнение/i);
assert.doesNotMatch(publicSite, /onClick=/);

const login = readFileSync('src/components/LoginScreen.tsx', 'utf8');
const register = readFileSync('src/components/RegisterScreen.tsx', 'utf8');
assert.match(login, /href="\/privacy"/);
assert.match(register, /href="\/privacy"/);
assert.match(register, /privacyAccepted/);

const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
assert.deepEqual(vercel.rewrites.at(-1), { source: '/(.*)', destination: '/index.html' });
assert.ok(vercel.rewrites.some(r=>r.source==='/api/coachflow-ai'&&r.destination==='/api/coachflow-ai'));
const html = readFileSync('index.html', 'utf8');
assert.match(html, /<html lang="ru">/);
assert.match(html, /<meta name="description" content="Создание и проведение тренировок, история клиентов и отслеживание прогрессии\." \/>/);
assert.match(html, /<title>CoachMode — сервис для фитнес-тренеров<\/title>/);

console.log('Public-site checks passed: routes, auth boundary, legal placeholders, plans, metadata, and Vercel SPA fallback.');
