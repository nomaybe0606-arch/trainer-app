import { setEntitlementSnapshot } from '../src/lib/entitlementState.ts';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createPasswordChangeController, validatePasswordChange, passwordChangeMessage } from '../src/lib/passwordChange.ts';
import { ACCENT_THEMES, accentThemeStorageKey, normalizeAccentTheme, readAccentTheme } from '../src/lib/themes.ts';
import { CLIENT_COLORS, clientColorValue, normalizeClientColor, orderCatalogForFavorites, toggleFavoriteId } from '../src/lib/personalization.ts';
import { searchExerciseCatalog } from '../src/lib/exerciseSearch.ts';
import { FREE_ACTIVE_CLIENT_LIMIT, getCurrentSubscriptionPlan, hasProAccess, SUBSCRIPTION_PLANS } from '../src/lib/subscriptionConfig.ts';

assert.equal(validatePasswordChange('', ''), 'Заполните оба поля.');
assert.equal(validatePasswordChange('123456', '654321'), 'Пароли не совпадают.');
assert.match(validatePasswordChange('123', '123'), /6/);
assert.equal(validatePasswordChange('long-enough', 'long-enough'), null);
assert.match(passwordChangeMessage({ code: 'reauthentication_needed' }), /войдите/);
assert.match(passwordChangeMessage({ code: 'weak_password' }), /требованиям/);

let finishUpdate;
let updateCalls = 0;
const passwordController = createPasswordChangeController(async () => {
  updateCalls += 1;
  await new Promise(resolve => { finishUpdate = resolve; });
});
const first = passwordController.submit('new-password', 'new-password');
assert.equal(passwordController.pending, true);
const second = await passwordController.submit('new-password', 'new-password');
assert.equal(second.ok, false);
assert.equal(updateCalls, 1);
finishUpdate();
assert.deepEqual(await first, { ok: true, message: 'Пароль изменён' });
assert.equal(passwordController.pending, false);
const failedController = createPasswordChangeController(async () => { throw { code: 'reauthentication_needed' }; });
assert.match((await failedController.submit('new-password', 'new-password')).message, /войдите/);

assert.equal(normalizeAccentTheme(null), 'standard');
assert.equal(normalizeAccentTheme('unrecognized'), 'standard');
assert.equal(normalizeAccentTheme('pink'), 'dusty-rose');
assert.deepEqual(ACCENT_THEMES.map(theme => theme.id), ['standard', 'olive', 'sand', 'dusty-rose']);
assert.notEqual(accentThemeStorageKey('trainer-a'), accentThemeStorageKey('trainer-b'));
for (const theme of ACCENT_THEMES) assert.equal(normalizeAccentTheme(theme.id), theme.id);
const storedThemes = new Map([[accentThemeStorageKey('trainer-a'), 'pink']]);
globalThis.localStorage = {
  getItem: key => storedThemes.get(key) ?? null,
  setItem: (key, value) => storedThemes.set(key, value),
};
assert.equal(readAccentTheme('trainer-a'), 'dusty-rose');
assert.equal(storedThemes.get(accentThemeStorageKey('trainer-a')), 'dusty-rose');
assert.equal(readAccentTheme('trainer-b'), 'standard');
const mainUserId = '2e4e401d-e804-438e-ad89-40d616e3dda4';
const testUserId = 'd897d6cf-daa6-4046-9a69-4058d91e1189';
storedThemes.set('subscriptionPlan', 'pro'); // Legacy global preview flag must grant nobody access.
assert.equal(hasProAccess(mainUserId), false, 'UUID alone never grants Pro');
setEntitlementSnapshot({
 trainer_id: mainUserId, plan:'pro',source:'beta',trial_started_at:null,trial_ends_at:null,
 server_now:new Date().toISOString(),remaining_days:0,preferred_accent_theme:null,effective_accent_theme:'standard',free_access_fixed_at:null,
});
assert.equal(hasProAccess(mainUserId), true);
assert.equal(hasProAccess(testUserId), false);
assert.equal(hasProAccess('00000000-0000-4000-8000-000000000000'), false);
assert.equal(hasProAccess(null), false);
assert.deepEqual([mainUserId, null, testUserId, mainUserId].map(getCurrentSubscriptionPlan),
  ['pro', 'free', 'free', 'pro'], 'logout/login recomputes Pro without carrying A into B');
assert.equal(FREE_ACTIVE_CLIENT_LIMIT, 3);
assert.deepEqual(SUBSCRIPTION_PLANS.free.features, ['До 3 клиентов', 'Стандартные функции', 'История тренировок', 'Проведение тренировок']);
assert.deepEqual(SUBSCRIPTION_PLANS.pro.features, ['∞ клиентов', 'Эксклюзивные темы', 'Цветовые метки клиентов', 'Любимые упражнения ⭐']);
const preferences = readFileSync('src/lib/preferences.tsx', 'utf8');
assert.match(preferences, /readAccentTheme\(trainerId\)/);
assert.match(preferences, /localStorage\.setItem\(accentThemeStorageKey\(trainerId\), normalized\)/);
assert.match(preferences, /onTrainerAuthStateChange/);
assert.match(preferences, /setActiveTrainerId\(trainerId\)/);
assert.match(preferences, /const pro = hasProAccess\(activeTrainerId\)/);
assert.match(preferences, /pro \? accentTheme : 'standard'/);
assert.match(preferences, /normalized !== 'standard' && !hasProAccess\(trainerId\)/);
const clientScreen = readFileSync('src/components/ClientsScreen.tsx', 'utf8');
assert.match(clientScreen, /getCurrentSubscriptionPlan\(getTrainerId\(\)\) === 'free' && availableCount >= FREE_ACTIVE_CLIENT_LIMIT/);
const dashboard = readFileSync('src/components/Dashboard.tsx', 'utf8');
assert.match(dashboard, /const isPro = hasProAccess\(trainerId\)/);
assert.doesNotMatch(dashboard, /localStorage\.getItem\('subscriptionPlan'\)/);
const css = readFileSync('src/design-system.css', 'utf8');
assert.doesNotMatch(css, /data-cf-theme='pink'/);
for (const [theme, base, secondary] of [
  ['olive', '#706d35', '#c5c2aa'],
  ['sand', '#a88968', '#e4d6c3'],
  ['dusty-rose', '#a86578', '#dfc1c9'],
]) {
  const block = css.match(new RegExp(`:root\\[data-cf-theme='${theme}'\\] \\{([^}]+)\\}`))?.[1];
  assert.ok(block?.includes(`--cf-accent: ${base}`) && block.includes(`--cf-border-accent: ${secondary}`), `${theme} retains its base palette`);
}
for (const theme of ACCENT_THEMES) {
  if (theme.id !== 'standard') assert.match(css, new RegExp(`:root\\[data-cf-theme='${theme.id}'\\]`));
}
const luminance = rgb => rgb.map(channel => {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
for (const theme of ACCENT_THEMES.filter(item => item.pro)) {
  const block = css.match(new RegExp(`:root\\[data-cf-theme='${theme.id}'\\] \\{([^}]+)\\}`))?.[1];
  assert.ok(block, `${theme.id} has palette`);
  for (const shade of [500, 600]) {
    const rgb = block.match(new RegExp(`--cf-primary-${shade}: (\\d+) (\\d+) (\\d+);`))?.slice(1).map(Number);
    assert.ok(rgb, `${theme.id} ${shade} exists`);
    assert.ok(1.05 / (luminance(rgb) + 0.05) >= 4.5, `${theme.id} ${shade} works with white control text`);
  }
}
for (const token of ['accent', 'accent-soft', 'accent-strong', 'surface-tint', 'border-accent', 'selected']) {
  assert.ok((css.match(new RegExp(`--cf-${token}:`, 'g')) ?? []).length >= ACCENT_THEMES.length, `${token} is complete`);
}
assert.match(css, /:root:not\(\.dark\) \.cf-app > \.bg-gray-50 \{ background: var\(--cf-surface-tint\); \}/);
assert.doesNotMatch(css, /\.dark \.cf-app > \.bg-gray-50 \{ background: var\(--cf-surface-tint\); \}/);
for (const shade of [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]) {
  assert.ok((css.match(new RegExp(`--cf-primary-${shade}:`, 'g')) ?? []).length >= ACCENT_THEMES.length, `primary ${shade} is complete`);
}
assert.match(css, /--cf-primary-600: 37 99 235;/); // existing standard blue
assert.match(readFileSync('supabase/config.toml', 'utf8'), /minimum_password_length = 6/);
assert.match(css, /\.cf-swipe-delete-pill.*background: #fee2e2/);
assert.match(css, /\.cf-swipe-shell\[data-full-ready=true\].*background: #ef4444/);
assert.match(css, /button:disabled \{ opacity: \.45; cursor: default; \}/);
const semanticCss = readFileSync('src/index.css', 'utf8');
assert.match(semanticCss, /\.badge-green \{ @apply badge bg-emerald-50 text-emerald-700; \}/);
assert.match(semanticCss, /\.badge-red \{ @apply badge bg-red-50 text-red-700; \}/);
assert.match(readFileSync('src/components/ChangePasswordSheet.tsx', 'utf8'), /role="alert" className="text-sm text-red-600"/);

assert.equal(normalizeClientColor(null), null);
assert.equal(normalizeClientColor('invalid'), null);
assert.equal(clientColorValue('invalid'), null);
assert.equal(CLIENT_COLORS.length, 9);
const clientA = { color: normalizeClientColor('olive') };
const clientB = { color: normalizeClientColor(null) };
assert.equal(clientA.color, 'olive');
assert.equal(clientB.color, null);

const exercise = (id, name) => ({
  id, name, trainer_id: '', muscle_group: 'Грудь', category: 'Грудь', equipment: 'Штанга',
  variation_type: 'none', pattern: 'жим', goal: '', notes: '', is_custom: false, is_archived: false, created_at: '',
});
const exact = exercise('exact', 'Жим лёжа');
const other = exercise('other', 'Жим ногами');
const favorites = new Set(['other']);
const ranked = orderCatalogForFavorites(searchExerciseCatalog([other, exact], 'Жим лёжа'), favorites, 'Жим лёжа');
assert.equal(ranked[0].id, 'exact', 'text relevance beats favorite status');
const tied = orderCatalogForFavorites([{ exercise: exact, relevanceScore: 10 }, { exercise: other, relevanceScore: 10 }], favorites, 'жим');
assert.equal(tied[0].id, 'other', 'favorite breaks a relevance tie');
assert.equal(orderCatalogForFavorites([{ exercise: exact, relevanceScore: 0 }, { exercise: other, relevanceScore: 0 }], favorites, '')[0].id, 'other');
assert.deepEqual([...toggleFavoriteId(new Set(), 'exact')], ['exact']);
assert.equal(toggleFavoriteId(new Set(['exact']), 'exact').size, 0);

const migration = readFileSync('supabase/migrations/20260914120000_add_pro_personalization.sql', 'utf8');
const dbTest = readFileSync('supabase/tests/database/pro_personalization.test.sql', 'utf8');
const migrationFiles = readdirSync('supabase/migrations').filter(file => file.endsWith('.sql')).sort();
assert.ok(migrationFiles.includes('20260914120000_add_pro_personalization.sql'));
assert.equal(migrationFiles[36], '20261010130000_enforce_pro_trial_access.sql');
assert.equal(migrationFiles[41], '20261029200000_versioned_atomic_workout_writes.sql');
assert.equal(migrationFiles[42], '20261030090000_restrict_finished_workout_grace.sql');
assert.equal(migrationFiles[43], '20261119120000_exercise_measurements.sql');
assert.equal(migrationFiles.at(-1), '20261203010000_ai_relational_store.sql');
assert.equal(migrationFiles.length, 46);
assert.equal(migrationFiles.filter(file => file.startsWith('20260914120000_')).length, 1);
assert.match(migration, /ADD COLUMN IF NOT EXISTS color_label text;/);
assert.doesNotMatch(migration, /UPDATE public\.clients|ALTER COLUMN color_label SET NOT NULL|DEFAULT ['"](?:violet|blue|cyan)/);
assert.match(migration, /color_label IS NULL/);
const allowedColors = migration.match(/color_label IN \(([^)]+)\)/)?.[1].match(/'[^']+'/g)?.map(value => value.slice(1, -1));
assert.deepEqual(allowedColors, CLIENT_COLORS.map(color => color.id));
assert.match(migration, /PRIMARY KEY \(trainer_id, exercise_id\)/);
assert.match(migration, /trainer_id uuid NOT NULL REFERENCES auth\.users\(id\) ON DELETE CASCADE/);
assert.match(migration, /exercise_id uuid NOT NULL REFERENCES public\.exercise_library\(id\) ON DELETE CASCADE/);
assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
assert.equal((migration.match(/CREATE POLICY /g) ?? []).length, 3);
assert.match(migration, /FOR SELECT TO authenticated\s+USING \(trainer_id = \(SELECT auth\.uid\(\)\)\)/);
assert.match(migration, /FOR INSERT TO authenticated\s+WITH CHECK \(\s*trainer_id = \(SELECT auth\.uid\(\)\)/);
assert.match(migration, /FOR DELETE TO authenticated\s+USING \(trainer_id = \(SELECT auth\.uid\(\)\)\)/);
assert.match(migration, /exercise\.is_archived = false/);
assert.match(migration, /exercise\.trainer_id = \(SELECT auth\.uid\(\)\) AND exercise\.is_custom = true/);
assert.match(migration, /exercise\.trainer_id IS NULL AND exercise\.is_custom = false/);
assert.doesNotMatch(migration, /FOR UPDATE|FOR ALL|\bDROP TABLE\b|\bTRUNCATE\b/);
assert.match(migration, /REVOKE ALL ON public\.trainer_favorite_exercises FROM PUBLIC, anon, authenticated;/);
assert.match(migration, /GRANT SELECT, INSERT, DELETE ON public\.trainer_favorite_exercises TO authenticated;/);
const clientRls = readFileSync('supabase/migrations/20260704120000_enable_supabase_auth_rls.sql', 'utf8');
assert.match(clientRls, /CREATE POLICY "Clients are owned by trainer"[\s\S]*?USING \(trainer_id = auth\.uid\(\)\)[\s\S]*?WITH CHECK \(trainer_id = auth\.uid\(\)\)/);
assert.match(dbTest, /favorite is isolated from other trainer/);
assert.match(dbTest, /other trainer did not delete favorite/);
assert.match(dbTest, /other trainer could not recolor client B/);
const profile = readFileSync('src/components/ClientProfile.tsx', 'utf8');
assert.match(profile, /color_label: editColor/);
assert.match(profile, /activeClientsQueryKey\(trainerId\)/);
const accountAuth = readFileSync('src/lib/supabase.ts', 'utf8');
assert.match(accountAuth, /changeAccountPassword\(password: string\)/);
assert.match(accountAuth, /sessionData\.session\?\.user\.id !== trainerId/);
assert.match(accountAuth, /supabase\.auth\.updateUser\(\{ password \}\)/);
const builder = readFileSync('src/components/WorkoutBuilder.tsx', 'utf8');
assert.match(builder, /event\.stopPropagation\(\); handleFavoriteClick\(ex\.id\)/);
assert.match(builder, /data-no-hold aria-label=/);
assert.match(builder, /<button type="button" aria-label=\{`Добавить упражнение:/);
const subscriptionScreen = readFileSync('src/components/SubscriptionScreen.tsx', 'utf8');
assert.doesNotMatch(subscriptionScreen, /SUBSCRIPTION_PLANS\.ai|Будущий тариф/);
assert.match(subscriptionScreen, /name=\{SUBSCRIPTION_PLANS\.free\.name\}/);
assert.match(subscriptionScreen, /name=\{SUBSCRIPTION_PLANS\.pro\.name\}/);
assert.match(subscriptionScreen, /Оплата пока не подключена/);

console.log('Pro personalization checks passed: password, themes, client colors, favorites, RLS fixtures, row-click isolation.');
