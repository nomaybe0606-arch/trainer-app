import { createClient, type Session } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const LEGACY_SESSION_KEY = 'coachflowTrainerSession';
const LEGACY_TRAINER_MAP_KEY = 'coachflowTrainerIds';
const REMEMBER_SESSION_KEY = 'coachflowRememberTrainerSession';
const AUTH_STORAGE_KEY = 'coachflowAuthSession';
const FALLBACK_TRAINER_ID = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';

export const DEMO_TRAINER_ID = FALLBACK_TRAINER_ID;

interface TrainerSession {
  email: string;
  trainerId: string;
}

let currentTrainerSession: TrainerSession | null = null;

const normalizeEmail = (email: string) => email.trim().toLowerCase();

const rememberTrainerSession = () =>
  localStorage.getItem(REMEMBER_SESSION_KEY) !== 'false';

const setRememberTrainerSession = (remember: boolean) => {
  localStorage.setItem(REMEMBER_SESSION_KEY, remember ? 'true' : 'false');
};

const authStorage = {
  getItem: (key: string) => {
    const storage = rememberTrainerSession() ? localStorage : sessionStorage;
    return storage.getItem(key);
  },
  setItem: (key: string, value: string) => {
    const storage = rememberTrainerSession() ? localStorage : sessionStorage;
    storage.setItem(key, value);
  },
  removeItem: (key: string) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  },
};

const clearStoredAuthSession = () => {
  localStorage.removeItem(AUTH_STORAGE_KEY);
  sessionStorage.removeItem(AUTH_STORAGE_KEY);
};

const applyAuthSession = (session: Session | null) => {
  currentTrainerSession = session?.user
    ? {
      email: session.user.email ?? '',
      trainerId: session.user.id,
    }
    : null;
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: authStorage,
    storageKey: AUTH_STORAGE_KEY,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export async function initializeTrainerSession() {
  const { data } = await supabase.auth.getSession();
  applyAuthSession(data.session);
  return Boolean(data.session);
}

export function onTrainerAuthStateChange(callback: (isAuthenticated: boolean) => void) {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    applyAuthSession(session);
    callback(Boolean(session));
  });

  return () => data.subscription.unsubscribe();
}

export async function signInTrainer(email: string, password: string, rememberMe: boolean) {
  setRememberTrainerSession(rememberMe);
  clearStoredAuthSession();

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizeEmail(email),
    password,
  });

  if (error) throw error;

  applyAuthSession(data.session);
  await ensureTrainerProfile();
  return data.user;
}

export async function registerTrainer(email: string, password: string, firstName: string, lastName: string) {
  setRememberTrainerSession(true);
  clearStoredAuthSession();

  const { data, error } = await supabase.auth.signUp({
    email: normalizeEmail(email),
    password,
    options: {
      data: {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        full_name: `${firstName.trim()} ${lastName.trim()}`.trim(),
      },
    },
  });

  if (error) throw error;

  applyAuthSession(data.session);
  if (data.session) await ensureTrainerProfile();

  return {
    user: data.user,
    needsEmailConfirmation: Boolean(data.user && !data.session),
  };
}

export function getTrainerSession(): TrainerSession {
  return currentTrainerSession ?? {
    email: 'demo@coachflow.local',
    trainerId: FALLBACK_TRAINER_ID,
  };
}

export function getTrainerId() {
  return getTrainerSession().trainerId;
}

export async function ensureTrainerProfile() {
  // Domain rows are isolated by trainer_id/auth.uid(). Trainer profile columns
  // have varied between database snapshots, so profile upsert belongs in a
  // dedicated migration once that schema is finalized.
  return Promise.resolve();
}

export async function clearTrainerSession() {
  await supabase.auth.signOut();
  currentTrainerSession = null;
  localStorage.removeItem(LEGACY_SESSION_KEY);
  localStorage.removeItem(LEGACY_TRAINER_MAP_KEY);
  sessionStorage.removeItem(LEGACY_SESSION_KEY);
  clearStoredAuthSession();
}
