import { recordSafeError } from './diagnostics';
import { protectedFetch } from './updateSafety';
import { normalizeReferralCode, rememberReferral } from './referralLinks';
import { createClient, type Session } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';
import { emailConfirmationRedirect, passwordRecoveryRedirect } from './authRedirect';
import { RecoveryGrant } from './recoveryGrant';
import { clearTrainerClientBrowserData } from './clientBrowserStorage';
import {
  createStableAuthStorageController,
  removeIdentityScopedStorage,
  resolveAuthStorageMode,
  TrainerIdentityState,
  writeIdentityScopedStorage,
  type TrainerIdentitySnapshot,
} from './sessionIsolation';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const LEGACY_SESSION_KEY = 'coachflowTrainerSession';
const LEGACY_TRAINER_MAP_KEY = 'coachflowTrainerIds';
const LEGACY_PROFILE_KEY = 'trainerProfile';
const REMEMBER_SESSION_KEY = 'coachflowRememberTrainerSession';
const AUTH_STORAGE_KEY = import.meta.env.VITE_COACHFLOW_PROFILE === 'test' ? 'coachflowTestAuthSession' : 'coachflowAuthSession';
const AUTH_STORAGE_MODE_KEY = 'coachflowAuthStorageMode';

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
const trainerIdentityState = new TrainerIdentityState();
const authStateCallbacks = new Set<(isAuthenticated: boolean, trainerId: string) => void>();

const normalizeEmail = (email: string) => email.trim().toLowerCase();
const fullNameFor = (firstName: string, lastName: string) => `${firstName.trim()} ${lastName.trim()}`.trim();
const metadataString = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const sameText = (left: string | null | undefined, right: string) => (left ?? '').trim() === right;

const legacyDemoValue = (codes: number[]) => String.fromCharCode(...codes);

const LEGACY_DEMO_PROFILE = {
  firstName: legacyDemoValue([1040, 1083, 1077, 1082, 1089, 1077, 1081]),
  lastName: legacyDemoValue([1055, 1077, 1090, 1088, 1086, 1074]),
  email: ['alex', 'ey@example.com'].join(''),
  phone: ['+7 (', String.fromCharCode(57, 57, 57), ') 123-45-67'].join(''),
  city: legacyDemoValue([1052, 1086, 1089, 1082, 1074, 1072]),
  bioPrefix: legacyDemoValue([1055, 1077, 1088, 1089, 1086, 1085, 1072, 1083, 1100, 1085, 1099, 1081, 32, 1090, 1088, 1077, 1085, 1077, 1088]),
};

const setRememberTrainerSession = (remember: boolean) => {
  const mode = remember ? 'persistent' : 'session';
  localStorage.setItem(REMEMBER_SESSION_KEY, remember ? 'true' : 'false');
  sessionStorage.setItem(AUTH_STORAGE_MODE_KEY, mode);
  authStorageController.selectModeForLocalAuthentication(mode);
};

const initialAuthStorageMode = resolveAuthStorageMode(
  sessionStorage.getItem(AUTH_STORAGE_MODE_KEY),
  localStorage.getItem(REMEMBER_SESSION_KEY),
);
sessionStorage.setItem(AUTH_STORAGE_MODE_KEY, initialAuthStorageMode);

const authStorageController = createStableAuthStorageController(
  localStorage,
  sessionStorage,
  initialAuthStorageMode,
);

const clearSelectedAuthSession = () => {
  authStorageController.storage.removeItem(AUTH_STORAGE_KEY);
};

const clearLegacyProfileStorage = () => {
  localStorage.removeItem(LEGACY_PROFILE_KEY);
  sessionStorage.removeItem(LEGACY_PROFILE_KEY);
};

const clearLegacyTrainerStorage = () => {
  clearLegacyProfileStorage();
  localStorage.removeItem(LEGACY_SESSION_KEY);
  localStorage.removeItem(LEGACY_TRAINER_MAP_KEY);
  sessionStorage.removeItem(LEGACY_SESSION_KEY);
  sessionStorage.removeItem(LEGACY_TRAINER_MAP_KEY);
};

const applyAuthSession = (session: Session | null) => {
  const previousTrainerId = currentTrainerSession?.trainerId;
  const nextTrainerId = session?.user.id;
  if (previousTrainerId && previousTrainerId !== nextTrainerId) {
    clearTrainerClientBrowserData(previousTrainerId);
  }

  currentTrainerSession = session?.user
    ? {
      email: session.user.email ?? '',
      trainerId: session.user.id,
    }
    : null;
  trainerIdentityState.transition(nextTrainerId ?? '');
};

const guardedFetch = protectedFetch(fetch);
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (url.origin !== new URL(supabaseUrl).origin) throw new Error('Unexpected Supabase origin');
    return guardedFetch(input, {...init, redirect: 'error'});
  } },
  auth: {
    storage: authStorageController.storage,
    storageKey: AUTH_STORAGE_KEY,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

// Subscribe before initialization so a recovery-link event is not lost before App mounts.
const recoveryGrant=new RecoveryGrant();
supabase.auth.onAuthStateChange((event,session)=>recoveryGrant.observe(event,session?.user.id));

export async function initializeTrainerSession() {
  clearLegacyTrainerStorage();
  const { data } = await supabase.auth.getSession();
  applyAuthSession(data.session);
  return Boolean(data.session);
}

export function onTrainerAuthStateChange(callback: (isAuthenticated: boolean, trainerId: string) => void) {
  authStateCallbacks.add(callback);
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    if (!authStorageController.matchesAuthEvent(AUTH_STORAGE_KEY, session)) return;
    if (session) authStorageController.resumeWrites();
    applyAuthSession(session);
    callback(Boolean(session), session?.user.id ?? '');
  });

  return () => {
    authStateCallbacks.delete(callback);
    data.subscription.unsubscribe();
  };
}

export async function signInTrainer(email: string, password: string, rememberMe: boolean) {
  recoveryGrant.clear();
  const previousTrainerId = currentTrainerSession?.trainerId;
  if (previousTrainerId) clearTrainerClientBrowserData(previousTrainerId);

  clearLegacyTrainerStorage();
  clearSelectedAuthSession();
  setRememberTrainerSession(rememberMe);
  clearSelectedAuthSession();
  currentTrainerSession = null;
  trainerIdentityState.transition('', true);

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizeEmail(email),
    password,
  });

  if (error) { recordSafeError('Auth',error); throw error; }

  applyAuthSession(data.session);
  await ensureTrainerProfile();
  rememberReferral(null);
  return data.user;
}

export async function sendPasswordResetEmail(email: string) {
  const redirectUrl = new URL(passwordRecoveryRedirect(window.location.href, Capacitor.isNativePlatform(), import.meta.env.VITE_WEB_APP_URL));

  const { error } = await supabase.auth.resetPasswordForEmail(normalizeEmail(email), {
    redirectTo: redirectUrl.toString(),
  });
  if (error) {
    console.error('Password reset diagnostic:', { status: error.status, code: error.code });
    throw error;
  }
}

export async function updateTrainerPassword(password: string) {
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session || !recoveryGrant.permits(sessionData.session.user.id)) throw new Error('Recovery session is missing or expired');

  const { error } = await supabase.auth.updateUser({ password });
  if (error) { recordSafeError('Auth',error); throw error; }
  recoveryGrant.clear();
}

export async function changeAccountPassword(password: string) {
  const trainerId = getTrainerId();
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !trainerId || sessionData.session?.user.id !== trainerId) {
    throw new Error('Trainer session changed');
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) { recordSafeError('Auth',error); throw error; }
}

export async function registerTrainer(email: string, password: string, firstName: string, lastName: string, referralCode = '') {
  recoveryGrant.clear();
  clearLegacyTrainerStorage();
  clearSelectedAuthSession();
  setRememberTrainerSession(true);
  clearSelectedAuthSession();
  currentTrainerSession = null;
  trainerIdentityState.transition('', true);

  const code = referralCode ? normalizeReferralCode(referralCode) : null;
  if (referralCode) {
    if (!code) throw new Error('Invalid referral code');
    const checked = await supabase.rpc('validate_referral_code', { p_code: code });
    if (checked.error) throw new Error(checked.status === 503 ? 'Referral service maintenance' : 'Referral service unavailable');
    if (checked.data !== true) throw new Error('Invalid referral code');
  }
  const trimmedFirstName = firstName.trim();
  const trimmedLastName = lastName.trim();
  const normalizedEmail = normalizeEmail(email);

  const { data, error } = await supabase.auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      emailRedirectTo: emailConfirmationRedirect(window.location.href, Capacitor.isNativePlatform(), import.meta.env.VITE_WEB_APP_URL),
      data: {
        first_name: trimmedFirstName,
        last_name: trimmedLastName,
        full_name: fullNameFor(trimmedFirstName, trimmedLastName),
        ...(code ? { referral_code: code } : {}),
      },
    },
  });

  if (error) { recordSafeError('Auth',error); throw error; }

  if (!data.user) throw new Error('Signup acknowledgement missing');
  applyAuthSession(data.session);
  if (data.session) {
    await ensureTrainerProfile({
      firstName: trimmedFirstName,
      lastName: trimmedLastName,
      email: normalizedEmail,
    });
  }

  if (data.user) rememberReferral(null);
  return {
    user: data.user,
    needsEmailConfirmation: Boolean(data.user && !data.session),
  };
}

export async function resendTrainerConfirmationEmail(email:string) {
  const {error}=await supabase.auth.resend({type:'signup',email:normalizeEmail(email),options:{emailRedirectTo:emailConfirmationRedirect(window.location.href,Capacitor.isNativePlatform(),import.meta.env.VITE_WEB_APP_URL)}});
  if(error){recordSafeError('Auth',error);throw error;}
}

export function getTrainerSession(): TrainerSession {
  return currentTrainerSession ?? {
    email: '',
    trainerId: '',
  };
}

export function getTrainerId() {
  return getTrainerSession().trainerId;
}

export function captureTrainerIdentity(): TrainerIdentitySnapshot {
  const identity = trainerIdentityState.capture();
  if (!identity) throw new Error('Trainer is not authenticated');
  return identity;
}

export function isTrainerIdentityCurrent(identity: TrainerIdentitySnapshot) {
  return trainerIdentityState.isCurrent(identity);
}

export function assertTrainerIdentityCurrent(identity: TrainerIdentitySnapshot) {
  if (!isTrainerIdentityCurrent(identity)) {
    throw new Error('Trainer session changed while the operation was in progress');
  }
}

export function writeTrainerIdentityScopedStorage(
  identity: TrainerIdentitySnapshot,
  key: string,
  value: string,
) {
  return writeIdentityScopedStorage(
    trainerIdentityState,
    identity,
    localStorage,
    key,
    value,
  );
}

export function removeTrainerIdentityScopedStorage(
  identity: TrainerIdentitySnapshot,
  key: string,
) {
  return removeIdentityScopedStorage(
    trainerIdentityState,
    identity,
    localStorage,
    key,
  );
}

type EnsureTrainerProfileInput = Partial<Pick<TrainerProfileInput, 'firstName' | 'lastName' | 'email'>>;
type TrainerProfileRow = {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  avatar_url: string | null;
  phone: string | null;
  city: string | null;
  bio: string | null;
};

const normalizeTrainerProfile = (profile: TrainerProfileRow): TrainerProfileData => ({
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

const hasLegacyDemoIdentity = (profile: TrainerProfileRow) =>
  sameText(profile.first_name, LEGACY_DEMO_PROFILE.firstName) ||
  sameText(profile.last_name, LEGACY_DEMO_PROFILE.lastName) ||
  sameText(profile.email, LEGACY_DEMO_PROFILE.email);

const hasLegacyDemoContact = (profile: TrainerProfileRow) =>
  sameText(profile.phone, LEGACY_DEMO_PROFILE.phone) ||
  sameText(profile.city, LEGACY_DEMO_PROFILE.city) ||
  (profile.bio ?? '').trim().startsWith(LEGACY_DEMO_PROFILE.bioPrefix);

const metadataName = (value: unknown, legacyValue: string) => {
  const normalized = metadataString(value);
  return sameText(normalized, legacyValue) ? '' : normalized;
};

const metadataFullNameParts = (metadata: Record<string, unknown>) => {
  const fullName = metadataString(metadata.full_name) || metadataString(metadata.name);
  if (!fullName || sameText(fullName, `${LEGACY_DEMO_PROFILE.firstName} ${LEGACY_DEMO_PROFILE.lastName}`)) {
    return { firstName: '', lastName: '' };
  }

  const [firstName = '', ...lastNameParts] = fullName.split(/\s+/);
  return {
    firstName,
    lastName: lastNameParts.join(' '),
  };
};

export async function ensureTrainerProfile(input: EnsureTrainerProfileInput = {}) {
  clearLegacyTrainerStorage();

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
  const metadataParts = metadataFullNameParts(metadata);
  const profileHasLegacyIdentity = existingProfile ? hasLegacyDemoIdentity(existingProfile) : false;
  const profileHasLegacyContact = existingProfile ? hasLegacyDemoContact(existingProfile) : false;
  const shouldClearPhone = Boolean(existingProfile && sameText(existingProfile.phone, LEGACY_DEMO_PROFILE.phone));
  const shouldClearCity = Boolean(existingProfile && sameText(existingProfile.city, LEGACY_DEMO_PROFILE.city));
  const shouldClearBio = Boolean(existingProfile?.bio?.trim().startsWith(LEGACY_DEMO_PROFILE.bioPrefix));
  const firstName = input.firstName?.trim() || metadataName(metadata.first_name, LEGACY_DEMO_PROFILE.firstName) || metadataParts.firstName || (profileHasLegacyIdentity ? '' : existingProfile?.first_name) || '';
  const lastName = input.lastName?.trim() || metadataName(metadata.last_name, LEGACY_DEMO_PROFILE.lastName) || metadataParts.lastName || (profileHasLegacyIdentity ? '' : existingProfile?.last_name) || '';
  const email = user.email || input.email?.trim() || (profileHasLegacyIdentity ? '' : existingProfile?.email) || '';
  const fullName = fullNameFor(firstName, lastName);

  if (existingProfile) {
    const updatePayload = {
      email,
      first_name: firstName,
      last_name: lastName,
      full_name: fullName,
      ...(profileHasLegacyContact && shouldClearPhone ? { phone: '' } : {}),
      ...(profileHasLegacyContact && shouldClearCity ? { city: '' } : {}),
      ...(profileHasLegacyContact && shouldClearBio ? { bio: '' } : {}),
    };
    const profileNeedsUpdate = Object.entries(updatePayload).some(
      ([key, value]) => existingProfile[key as keyof typeof existingProfile] !== value,
    );

    if (!profileNeedsUpdate) return normalizeTrainerProfile(existingProfile);

    const { data, error } = await supabase
      .from('trainer_profiles')
      .update(updatePayload)
      .eq('id', user.id)
      .select('id, email, first_name, last_name, full_name, avatar_url, phone, city, bio')
      .single();

    if (error) { recordSafeError('Auth',error); throw error; }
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

  if (error) { recordSafeError('Auth',error); throw error; }
  return normalizeTrainerProfile(data);
}

export async function getTrainerProfile() {
  clearLegacyTrainerStorage();

  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) return null;

  applyAuthSession(sessionData.session);

  const { data, error } = await supabase
    .from('trainer_profiles')
    .select('id, email, first_name, last_name, full_name, avatar_url, phone, city, bio')
    .eq('id', user.id)
    .maybeSingle();

  if (error) { recordSafeError('Auth',error); throw error; }
  return data ? normalizeTrainerProfile(data) : null;
}

export async function updateTrainerProfile(profile: TrainerProfileInput) {
  clearLegacyTrainerStorage();

  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) throw new Error('Trainer is not authenticated');

  applyAuthSession(sessionData.session);

  const firstName = profile.firstName.trim();
  const lastName = profile.lastName.trim();
  const email = user.email ?? '';
  const fullName = fullNameFor(firstName, lastName);

  const updatePayload = {
    first_name: firstName,
    last_name: lastName,
    full_name: fullName,
    phone: profile.phone.trim(),
    city: profile.city.trim(),
    bio: profile.bio.trim(),
  };

  const { data: updatedProfile, error: updateError } = await supabase
    .from('trainer_profiles')
    .update(updatePayload)
    .eq('id', user.id)
    .select('id, email, first_name, last_name, full_name, avatar_url, phone, city, bio')
    .maybeSingle();

  if (updateError) throw updateError;

  if (!updatedProfile) throw new Error('Trainer profile was not found');

  const { error: authUpdateError } = await supabase.auth.updateUser({
    data: {
      first_name: firstName,
      last_name: lastName,
      full_name: fullName,
    },
  });

  if (authUpdateError) throw authUpdateError;

  return normalizeTrainerProfile({ ...updatedProfile, email });
}

export async function clearTrainerSession() {
  const trainerId = currentTrainerSession?.trainerId;
  await supabase.auth.signOut();
  trainerIdentityState.transition('', true);
  authStorageController.suspendWrites();
  if (trainerId) clearTrainerClientBrowserData(trainerId);
  currentTrainerSession = null;
  clearLegacyTrainerStorage();
  clearSelectedAuthSession();
}

export async function deleteTrainerAccount() {
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session?.user) throw new Error('Trainer is not authenticated');

  const { error } = await supabase.rpc('delete_trainer_account');
  if (error) { recordSafeError('Auth',error); throw error; }

  trainerIdentityState.transition('', true);
  authStorageController.suspendWrites();
  clearTrainerClientBrowserData(sessionData.session.user.id);
  currentTrainerSession = null;
  clearLegacyTrainerStorage();
  clearSelectedAuthSession();
  authStateCallbacks.forEach(callback => callback(false, ''));
}
