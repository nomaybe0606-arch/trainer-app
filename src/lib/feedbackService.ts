import { getSafeDiagnostics, getDiagnosticStats } from './diagnostics';
import { supabase, getTrainerId } from './supabase';

export type UserRole = 'user' | 'admin';
export type FeedbackType = 'bug' | 'idea';
export type FeedbackStatus = 'new' | 'in_progress' | 'resolved';

export const feedbackQueryKey = (trainerId: string, statusScope: string) =>
  ['feedback', trainerId, statusScope] as const;

export interface FeedbackItem {
  id: string;
  user_id: string;
  type: FeedbackType;
  message: string;
  additional_context: string | null;
  status: FeedbackStatus;
  source_screen: string | null;
  technical_info: Record<string, unknown>;
  attachment_url: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  user?: {
    first_name: string;
    last_name: string;
    email: string;
  } | null;
}

export async function loadCurrentUserRole(): Promise<UserRole> {
  const userId = getTrainerId();
  if (!userId) return 'user';

  const { data, error } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    console.error('Load user role error:', error);
    return 'user';
  }
  return data?.role === 'admin' ? 'admin' : 'user';
}

export async function submitFeedback(input: {
  type: FeedbackType;
  message: string;
  additionalContext?: string;
  sourceScreen?: string;
}) {
  const technicalInfo = {
    href: window.location.origin + window.location.pathname,
    userAgent: navigator.userAgent,
    language: navigator.language,
    platform: navigator.platform,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    colorScheme: window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    capturedAt: new Date().toISOString(),
    diagnostics: getSafeDiagnostics(),
    diagnosticStats: getDiagnosticStats(),
  };

  const { error } = await supabase.from('feedback').insert({
    user_id: getTrainerId(),
    type: input.type,
    message: input.message.trim(),
    additional_context: input.additionalContext?.trim() || null,
    status: 'new',
    source_screen: input.sourceScreen || null,
    technical_info: technicalInfo,
  });

  if (error) throw error;
}

export async function loadFeedback(): Promise<FeedbackItem[]> {
  const { data, error } = await supabase
    .from('feedback')
    .select('*, user:trainer_profiles!feedback_user_id_fkey(first_name, last_name, email)')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data as unknown as FeedbackItem[] | null) ?? [];
}

export async function loadNewFeedbackCount(): Promise<number> {
  const { count, error } = await supabase
    .from('feedback')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'new')
    .is('archived_at', null);

  if (error) throw error;
  return count ?? 0;
}

export async function updateFeedbackStatus(id: string, status: FeedbackStatus) {
  const { error } = await supabase
    .from('feedback')
    .update({ status })
    .eq('id', id);

  if (error) throw error;
}

export async function archiveFeedback(id: string) {
  const { error } = await supabase
    .from('feedback')
    .update({ archived_at: new Date().toISOString() })
    .eq('id', id);

  if (error) throw error;
}

export async function archiveResolvedFeedback() {
  const { error } = await supabase
    .from('feedback')
    .update({ archived_at: new Date().toISOString() })
    .eq('status', 'resolved')
    .is('archived_at', null);

  if (error) throw error;
}
