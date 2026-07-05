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

export interface TrainerProfileData {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  avatar_url: string | null;
  phone: string;
  city: string;
  bio: string;
}

export interface TrainerProfileInput {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  city: string;
  bio: string;
}

let currentTrainerSession: TrainerSession | null = null;

const normalizeEmail = (email: string) => email.trim().toLowerCase();
const fullNameFor = (firstName: string, lastName: string) => `${firstName.trim()} ${lastName.trim()}`.trim();
const metadataString = (value: unknown) => typeof value === 'string' ? value.trim() : '';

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

  const trimmedFirstName = firstName.trim();
  const trimmedLastName = lastName.trim();
  const normalizedEmail = normalizeEmail(email);

  const { data, error } = await supabase.auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      data: {
        first_name: trimmedFirstName,
        last_name: trimmedLastName,
        full_name: fullNameFor(trimmedFirstName, trimmedLastName),
      },
    },
  });

  if (error) throw error;

  applyAuthSession(data.session);
  if (data.session) {
    await ensureTrainerProfile({
      firstName: trimmedFirstName,
      lastName: trimmedLastName,
      email: normalizedEmail,
    });
  }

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

type EnsureTrainerProfileInput = Partial<Pick<TrainerProfileInput, 'firstName' | 'lastName' | 'email'>>;

const normalizeTrainerProfile = (profile: {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  avatar_url: string | null;
  phone: string | null;
  city: string | null;
  bio: string | null;
}): TrainerProfileData => ({
  id: profile.id,
  email: profile.email ?? '',
  first_name: profile.first_name ?? '',
  last_name: profile.last_name ?? '',
  full_name: profile.full_name ?? fullNameFor(profile.first_name ?? '', profile.last_name ?? ''),
  avatar_url: profile.avatar_url,
  phone: profile.phone ?? '',
  city: profile.city ?? '',
  bio: profile.bio ?? '',
});

export async function ensureTrainerProfile(input: EnsureTrainerProfileInput = {}) {
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) return null;

  applyAuthSession(sessionData.session);

  const { data: existingProfile, error: selectError } = await supabase
    .from('trainer_profiles')
    .select('id, email, first_name, last_name, full_name, avatar_url, phone, city, bio')
    .eq('id', user.id)
    .maybeSingle();

  if (selectError) throw selectError;

  const metadata = user.user_metadata ?? {};
  const firstName = input.firstName?.trim() || existingProfile?.first_name || metadataString(metadata.first_name);
  const lastName = input.lastName?.trim() || existingProfile?.last_name || metadataString(metadata.last_name);
  const email = input.email?.trim() || existingProfile?.email || user.email || '';
  const fullName = fullNameFor(firstName, lastName);

  if (existingProfile) {
    const { data, error } = await supabase
      .from('trainer_profiles')
      .update({
        email,
        first_name: firstName,
        last_name: lastName,
        full_name: fullName,
      })
      .eq('id', user.id)
      .select('id, email, first_name, last_name, full_name, avatar_url, phone, city, bio')
      .single();

    if (error) throw error;
    return normalizeTrainerProfile(data);
  }

  const { data, error } = await supabase
    .from('trainer_profiles')
    .insert({
      id: user.id,
      email,
      first_name: firstName,
      last_name: lastName,
      full_name: fullName,
      phone: '',
      city: '',
      bio: '',
    })
    .select('id, email, first_name, last_name, full_name, avatar_url, phone, city, bio')
    .single();

  if (error) throw error;
  return normalizeTrainerProfile(data);
}

export async function getTrainerProfile() {
  return ensureTrainerProfile();
}

export async function updateTrainerProfile(profile: TrainerProfileInput) {
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) throw new Error('Trainer is not authenticated');

  applyAuthSession(sessionData.session);

  const firstName = profile.firstName.trim();
  const lastName = profile.lastName.trim();
  const email = profile.email.trim();
  const fullName = fullNameFor(firstName, lastName);

  const { data, error } = await supabase
    .from('trainer_profiles')
    .upsert({
      id: user.id,
      email,
      first_name: firstName,
      last_name: lastName,
      full_name: fullName,
      phone: profile.phone.trim(),
      city: profile.city.trim(),
      bio: profile.bio.trim(),
    })
    .select('id, email, first_name, last_name, full_name, avatar_url, phone, city, bio')
    .single();

  if (error) throw error;

  const { error: authUpdateError } = await supabase.auth.updateUser({
    data: {
      first_name: firstName,
      last_name: lastName,
      full_name: fullName,
    },
  });

  if (authUpdateError) throw authUpdateError;

  return normalizeTrainerProfile(data);
}

export async function clearTrainerSession() {
  await supabase.auth.signOut();
  currentTrainerSession = null;
  localStorage.removeItem(LEGACY_SESSION_KEY);
  localStorage.removeItem(LEGACY_TRAINER_MAP_KEY);
  sessionStorage.removeItem(LEGACY_SESSION_KEY);
  clearStoredAuthSession();
}
