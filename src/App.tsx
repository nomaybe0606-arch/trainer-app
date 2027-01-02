import { getUpdateSafety } from './lib/updateSafety';
import { recordSafeError } from './lib/diagnostics';
import { startupStage } from './lib/startupStage';
import SectionLoadBoundary from './components/SectionLoadBoundary';
import NativeOtaNotice from './components/NativeOtaNotice';
import { useState, useCallback, useEffect, lazy, Suspense } from 'react';
const BetaAssistant=lazy(()=>import('./ai/BetaAssistant'));
import type { NavData, Screen } from './lib/types';
import LoginScreen from './components/LoginScreen';
import RegisterScreen from './components/RegisterScreen';
const ReferralScreen=lazy(()=>import('./components/ReferralScreen'));
import { captureReferralLocation, codeFromReferralUrl } from './lib/referralLinks';
import ForgotPasswordScreen from './components/ForgotPasswordScreen';
import ResetPasswordScreen from './components/ResetPasswordScreen';
import PrivacyOverlay from './components/PrivacyOverlay';
import PrivacyPolicyScreen from './components/PrivacyPolicyScreen';
const Dashboard=lazy(()=>import('./components/Dashboard'));
const ClientsScreen=lazy(()=>import('./components/ClientsScreen'));
const ClientProfile=lazy(()=>import('./components/ClientProfile'));
const WorkoutBuilder=lazy(()=>import('./components/WorkoutBuilder'));
import type { WorkoutBuilderDraft } from './components/WorkoutBuilder';
const ProgressionView=lazy(()=>import('./components/ProgressionView'));
const SettingsScreen=lazy(()=>import('./components/SettingsScreen'));
const TrainerProfile=lazy(()=>import('./components/TrainerProfile'));
const SubscriptionScreen=lazy(()=>import('./components/SubscriptionScreen'));
const SubscriptionCheckoutScreen=lazy(()=>import('./components/SubscriptionCheckoutScreen'));
const PaymentStatusScreen=lazy(()=>import('./components/PaymentStatusScreen'));
const NotificationsScreen=lazy(()=>import('./components/NotificationsScreen'));
const TemplatesScreen=lazy(()=>import('./components/TemplatesScreen'));
const HelpScreen=lazy(()=>import('./components/HelpScreen'));
const AdminDashboard=lazy(()=>import('./components/AdminDashboard'));
import AdminModeSwitch from './components/AdminModeSwitch';
import BottomNav from './components/BottomNav';
import PublicSite from './components/PublicSite';
import { getTrainerId, initializeTrainerSession, onTrainerAuthStateChange, supabase } from './lib/supabase';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { feedbackQueryKey, loadCurrentUserRole, loadNewFeedbackCount } from './lib/feedbackService';
import { resolvePublicRoute, resolveStandalonePublicRoute } from './lib/publicRoutes';
import { clearParallelWorkoutGroups } from './lib/parallelWorkoutGroup';
import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import { useAndroidBack } from './lib/useAndroidBack';
import AppUpdateNotice from './components/AppUpdateNotice';
import TrialNotice from './components/TrialNotice';
import { useEntitlement } from './lib/entitlements';
import { workoutDetailQueryKey, type WorkoutDetail } from './lib/workoutDetail';

type TabScreen = 'dashboard' | 'clients' | 'workout-builder' | 'settings' | 'ai';
type RouteState = { screen: Screen; data: NavData };
type TabMemory = Record<TabScreen, RouteState>;

const tabScreens: TabScreen[] = ['dashboard', 'clients', 'workout-builder', 'settings', 'ai'];
const authScreens: Screen[] = ['landing', 'login', 'register', 'forgot-password', 'reset-password', 'privacy'];

const rootRouteForTab = (tab: TabScreen): RouteState => ({ screen: tab, data: {} });

const routeKeyFor = (screen: Screen, data: NavData) => [
  screen,
  data.clientId ?? '',
  data.workoutId ?? '',
  data.templateId ?? '',
  data.scheduledDate ?? '',
  data.scheduledTime ?? '',
  data.returnTo ?? '',
  data.clientReturnTo ?? '',
  data.billingPeriod ?? '',
  data.sourceScreen ?? '',
].join(':');

const createInitialTabMemory = (): TabMemory => ({
  dashboard: rootRouteForTab('dashboard'),
  clients: rootRouteForTab('clients'),
  'workout-builder': rootRouteForTab('workout-builder'),
  settings: rootRouteForTab('settings'),
  ai: rootRouteForTab('ai'),
});

const isTabScreen = (screen: Screen): screen is TabScreen =>
  tabScreens.includes(screen as TabScreen);

const isAuthScreen = (screen: Screen) => authScreens.includes(screen);

const tabForReturnTo = (returnTo: string | undefined, data: NavData): TabScreen | undefined => {
  if (returnTo === 'dashboard') return 'dashboard';
  if (returnTo === 'clients') return 'clients';
  if (returnTo === 'settings') return 'settings';
  if (returnTo === 'workout-builder') return 'workout-builder';
  if (returnTo === 'client') return data.clientReturnTo === 'dashboard' ? 'dashboard' : 'clients';
  return undefined;
};

const getTabForScreen = (screen: Screen, data: NavData): TabScreen => {
  if (screen === 'workout-builder') {
    const returnTab = tabForReturnTo(data.returnTo, data);
    if (returnTab) return returnTab;
    if (data.clientId) return 'clients';
    return 'workout-builder';
  }
  if (isTabScreen(screen)) return screen;
  if (
    screen === 'referrals' ||
    screen === 'trainer-profile' ||
    screen === 'subscription' ||
    screen === 'subscription-checkout' ||
    screen === 'payment-placeholder' ||
    screen === 'payment-success' ||
    screen === 'payment-failed' ||
    screen === 'help' ||
    screen === 'notifications'
  ) {
    return tabForReturnTo(data.returnTo, data) ?? 'settings';
  }
  if (screen === 'client') return tabForReturnTo(data.returnTo, data) ?? 'clients';
  if (screen === 'progression') return tabForReturnTo(data.returnTo, data) ?? 'clients';
  if (screen === 'templates') return tabForReturnTo(data.returnTo, data) ?? 'workout-builder';
  return 'dashboard';
};

const defaultReturnTo = (current: Screen, currentData: NavData, next: Screen): Screen | undefined => {
  if (isAuthScreen(next) || (isTabScreen(next) && next !== 'workout-builder')) return undefined;
  if (next === 'client') {
    if (current === 'dashboard' || current === 'clients') return current;
    if (current === 'workout-builder' || current === 'progression') {
      return currentData.clientReturnTo === 'dashboard' ? 'dashboard' : 'clients';
    }
    return 'clients';
  }
  return current;
};

const withNavigationContext = (next: Screen, data: NavData | undefined, current: Screen, currentData: NavData): NavData => {
  if (next === 'privacy') return { ...(data ?? {}), returnTo: data?.returnTo ?? current };
  if (isAuthScreen(next) || (isTabScreen(next) && data === undefined)) return {};

  const nextData = { ...(data ?? {}) };
  if (!nextData.returnTo) {
    const returnTo = defaultReturnTo(current, currentData, next);
    if (returnTo) nextData.returnTo = returnTo;
  }

  if (
    (next === 'workout-builder' || next === 'progression') &&
    nextData.returnTo === 'client' &&
    !nextData.clientReturnTo
  ) {
    nextData.clientReturnTo = currentData.returnTo === 'dashboard' ? 'dashboard' : 'clients';
  }

  return nextData;
};

function AuthenticatedApp() {
  const queryClient = useQueryClient();
  const [screen, setScreen] = useState<Screen>(() => captureReferralLocation() ? 'register' : 'login');
  const [navData, setNavData] = useState<NavData>({});
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [tabMemory, setTabMemory] = useState<TabMemory>(() => createInitialTabMemory());
  const [workoutDrafts, setWorkoutDrafts] = useState<Record<string, WorkoutBuilderDraft>>({});
  const [authReady, setAuthReady] = useState(false);
  const [startupProblem, setStartupProblem] = useState(false);
  const [startupAttempt, setStartupAttempt] = useState(0);
  const [activeTrainerId, setActiveTrainerId] = useState('');
  const [aiAvailable,setAiAvailable]=useState(false);
  useEntitlement(activeTrainerId);
  const [appMode, setAppMode] = useState<'user' | 'admin'>('user');
  const [userRouteBeforeAdmin, setUserRouteBeforeAdmin] = useState<RouteState | null>(null);

  const { data: userRole = 'user' } = useQuery({
    queryKey: ['user-role', activeTrainerId],
    queryFn: loadCurrentUserRole,
    enabled: authReady && Boolean(activeTrainerId),
    staleTime: 5 * 60_000,
  });
  const isAdmin = userRole === 'admin';
  const { data: newFeedbackCount = 0 } = useQuery({
    queryKey: feedbackQueryKey(activeTrainerId, 'new-count'),
    queryFn: loadNewFeedbackCount,
    enabled: authReady && Boolean(activeTrainerId) && isAdmin,
    staleTime: 2 * 60_000,
    refetchInterval: 10_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    let mounted = true;
    startupStage('восстанавливается сессия');
    setStartupProblem(false);
    const timer = window.setTimeout(() => { if (mounted) { startupStage('сессия не восстановлена за 12 секунд'); setStartupProblem(true); } }, 12_000);
    initializeTrainerSession().then(isAuthenticated => {
      if (!mounted) return;
      window.clearTimeout(timer);
      setStartupProblem(false);
      startupStage(isAuthenticated ? 'сессия восстановлена' : 'вход не выполнен');
      setActiveTrainerId(isAuthenticated ? getTrainerId() : '');
      const isRecovery = new URLSearchParams(window.location.search).get('password-recovery') === '1';
      const isPrivacy = new URLSearchParams(window.location.search).get('privacy') === '1';
      const isRootLanding = !Capacitor.isNativePlatform() && resolvePublicRoute(window.location.pathname) === '/';
      setScreen(isRecovery ? 'reset-password' : isPrivacy ? 'privacy' : isAuthenticated ? 'dashboard' : codeFromReferralUrl(window.location.href) ? 'register' : isRootLanding ? 'landing' : 'login');
      setAuthReady(true);
    }).catch(error => {
      if (!mounted) return;
      window.clearTimeout(timer);
      recordSafeError('Startup', error);
      startupStage('ошибка восстановления сессии');
      setStartupProblem(true);
    });

    return () => {
      mounted = false;
      window.clearTimeout(timer);
    };
  }, [startupAttempt]);

  useEffect(() => {
    if (!authReady) return;
    const unsubscribe = onTrainerAuthStateChange((isAuthenticated, trainerId) => {

      const nextTrainerId = isAuthenticated ? trainerId : '';
      const trainerChanged = nextTrainerId !== activeTrainerId;
      if (trainerChanged) {
        queryClient.clear();
        if (activeTrainerId) clearParallelWorkoutGroups(activeTrainerId);
      }

      setActiveTrainerId(nextTrainerId);
      if(trainerChanged)setAiAvailable(false);
      // INITIAL_SESSION may repeat while an anonymous registration form is open.
      if (!trainerChanged) return;

      setShowPrivacy(false);
      setNavData({});
      setTabMemory(createInitialTabMemory());
      setWorkoutDrafts({});
      setAppMode('user');
      setUserRouteBeforeAdmin(null);
      const isRootLanding = !Capacitor.isNativePlatform() && resolvePublicRoute(window.location.pathname) === '/';
      setScreen(new URLSearchParams(window.location.search).get('password-recovery')==='1'?'reset-password':isAuthenticated ? 'dashboard' : isRootLanding ? 'landing' : 'login');
    });

    return unsubscribe;
  }, [activeTrainerId, authReady, queryClient]);

  useEffect(() => {
    if (appMode === 'admin' && !isAdmin) {
      setAppMode('user');
      setScreen('dashboard');
      setNavData({});
    }
  }, [appMode, isAdmin]);

  useEffect(() => {
    if (!isAdmin || !activeTrainerId) return;
    const channel = supabase
      .channel(`admin-feedback-badge:${activeTrainerId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'feedback' }, () => {
        queryClient.invalidateQueries({
          queryKey: feedbackQueryKey(activeTrainerId, 'new-count'),
          exact: true,
        });
        queryClient.invalidateQueries({
          queryKey: feedbackQueryKey(activeTrainerId, 'all'),
          exact: true,
        });
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeTrainerId, isAdmin, queryClient]);

  const navigate = useCallback((next: Screen, data?: Record<string, string>) => {
    if (getUpdateSafety().locked) return;
    if (next === 'privacy') { setShowPrivacy(true); return; }
    setShowPrivacy(false);
    const nextData = withNavigationContext(next, data as NavData | undefined, screen, navData);
    setNavData(nextData);
    setScreen(next);


    if (isAuthScreen(next)) {
      setTabMemory(createInitialTabMemory());
      setWorkoutDrafts({});
      return;
    }

    const nextTab = getTabForScreen(next, nextData);
    setTabMemory(prev => ({
      ...prev,
      [nextTab]: { screen: next, data: nextData },
    }));
  }, [navData, screen]);

  const handleBottomNavigate = useCallback((tab: Screen) => {
    if (!isTabScreen(tab)) return;

    const activeTab = getTabForScreen(screen, navData);
    const route = activeTab === tab
      ? rootRouteForTab(tab)
      : tabMemory[tab] ?? rootRouteForTab(tab);

    setScreen(route.screen);
    setNavData(route.data);

    if (activeTab === tab) {
      const currentKey = routeKeyFor(screen, navData);
      const resetKey = routeKeyFor(route.screen, route.data);
      setWorkoutDrafts(prev => {
        if (!prev[currentKey] && !prev[resetKey]) return prev;
        const next = { ...prev };
        delete next[currentKey];
        delete next[resetKey];
        return next;
      });
      setTabMemory(prev => ({
        ...prev,
        [tab]: route,
      }));
    }
  }, [navData, screen, tabMemory]);

  const updateWorkoutDraft = useCallback((key: string, draft: WorkoutBuilderDraft) => {
    setWorkoutDrafts(prev => ({ ...prev, [key]: draft }));
  }, []);

  const clearWorkoutDraft = useCallback((key: string) => {
    setWorkoutDrafts(prev => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const currentRouteKey = routeKeyFor(screen, navData);
  useAndroidBack(() => {
    if (screen === 'dashboard' || screen === 'login') return NativeApp.minimizeApp();
    const target = navData.returnTo ?? (isAuthScreen(screen) ? 'login' : 'dashboard');
    navigate(target === screen ? 'dashboard' : target, target === 'client' ? { clientId: navData.clientId ?? '' } : undefined);
  }, !showPrivacy && screen !== 'progression' && screen !== 'workout-builder');
  const handleWorkoutDraftChange = useCallback((draft: WorkoutBuilderDraft) => {
    updateWorkoutDraft(currentRouteKey, draft);
  }, [currentRouteKey, updateWorkoutDraft]);

  const handleWorkoutDraftClear = useCallback(() => {
    clearWorkoutDraft(currentRouteKey);
  }, [clearWorkoutDraft, currentRouteKey]);

  const renderScreen = () => {
    const routeKey = currentRouteKey;
    const adminModeControl = isAdmin ? (
      <AdminModeSwitch mode={appMode} newFeedbackCount={newFeedbackCount} onChange={switchAppMode} />
    ) : undefined;

    switch (screen) {
      case 'landing': return <PublicSite route="/" />;
      case 'login': return <LoginScreen onNavigate={navigate} />;
      case 'register': return <RegisterScreen onNavigate={navigate} />;
      case 'forgot-password': return <ForgotPasswordScreen onNavigate={navigate} />;
      case 'reset-password': return <ResetPasswordScreen onNavigate={navigate} />;
      case 'privacy': return <PrivacyPolicyScreen returnTo={navData.returnTo} onNavigate={navigate} />;
      case 'clients': return <ClientsScreen onNavigate={navigate} />;
      case 'client': return <ClientProfile key={routeKey} clientId={navData.clientId ?? ''} returnTo={navData.returnTo} onNavigate={navigate} />;
      case 'workout-builder': return (
        <WorkoutBuilder
          key={routeKey}
          clientId={navData.clientId}
          workoutId={navData.workoutId}
          templateId={navData.templateId}
          scheduledDate={navData.scheduledDate}
          scheduledTime={navData.scheduledTime}
          returnTo={navData.returnTo}
          initialDraft={workoutDrafts[routeKey]}
          onDraftChange={handleWorkoutDraftChange}
          onDraftClear={handleWorkoutDraftClear}
          onNavigate={navigate}
        />
      );
      case 'progression': return <ProgressionView key={routeKey} workoutId={navData.workoutId ?? ''} clientId={navData.clientId ?? ''} returnTo={navData.returnTo} onNavigate={navigate} />;
      case 'settings': return <SettingsScreen onNavigate={navigate} aiAvailable={aiAvailable} />;
      case 'ai': return <div className="p-6 pb-24"><button onClick={()=>navigate('dashboard')}>Вернуться к тренировкам</button></div>;
      case 'referrals': return <ReferralScreen returnTo={navData.returnTo as Screen | undefined} onNavigate={navigate} />;
      case 'trainer-profile': return <TrainerProfile returnTo={navData.returnTo as Screen | undefined} onNavigate={navigate} />;
      case 'subscription': return <SubscriptionScreen returnTo={navData.returnTo as Screen | undefined} onNavigate={navigate} />;
      case 'subscription-checkout': return <SubscriptionCheckoutScreen billingPeriod={navData.billingPeriod} onNavigate={navigate} />;
      case 'payment-placeholder': return <PaymentStatusScreen state="placeholder" onNavigate={navigate} />;
      case 'payment-success': return <PaymentStatusScreen state="success" onNavigate={navigate} />;
      case 'payment-failed': return <PaymentStatusScreen state="failed" onNavigate={navigate} />;
      case 'notifications': return <NotificationsScreen returnTo={navData.returnTo as Screen | undefined} onNavigate={navigate} />;
      case 'templates': return <TemplatesScreen returnTo={navData.returnTo as Screen | undefined} onNavigate={navigate} />;
      case 'help': return <HelpScreen returnTo={navData.returnTo as Screen | undefined} sourceScreen={navData.sourceScreen} onNavigate={navigate} />;
      case 'admin': return isAdmin ? <AdminDashboard adminModeControl={adminModeControl} /> : <Dashboard onNavigate={navigate} />;
      default: return <Dashboard onNavigate={navigate} adminModeControl={adminModeControl} />;
    }
  };

  const showBottomNav = appMode === 'user' && !isAuthScreen(screen) && ![
    'subscription-checkout',
    'payment-placeholder',
    'payment-success',
    'payment-failed',
  ].includes(screen);
  const activeTab = getTabForScreen(screen, navData);

  const switchAppMode = (nextMode: 'user' | 'admin') => {
    if (nextMode === appMode || (nextMode === 'admin' && !isAdmin)) return;
    if (nextMode === 'admin') {
      setUserRouteBeforeAdmin({ screen, data: navData });
      setAppMode('admin');
      setScreen('admin');
      setNavData({});
      return;
    }

    const route = userRouteBeforeAdmin ?? rootRouteForTab('dashboard');
    setAppMode('user');
    setScreen(route.screen === 'admin' ? 'dashboard' : route.screen);
    setNavData(route.screen === 'admin' ? {} : route.data);
  };

  if (!authReady) {
    return (
      <div className="max-w-lg mx-auto min-h-screen bg-gray-50 flex flex-col gap-4 items-center justify-center p-6 text-center">
        {startupProblem ? <><p className="text-gray-900">Не удалось восстановить сессию. Проверьте соединение и попробуйте ещё раз.</p>
          <button type="button" className="btn-primary" onClick={() => setStartupAttempt(value => value + 1)}>Повторить</button></>
          : <><div className="w-6 h-6 border-2 border-primary-200 border-t-primary-600 rounded-full animate-spin" />
            <p className="text-sm text-gray-600">Открываем CoachMode…</p></>}
      </div>
    );
  }

  const hasDraft = Object.values(workoutDrafts).some(draft => draft.dirty || draft.entries.length > 0)
    || Object.values(tabMemory).some(route => route.screen === 'progression');
  const trialBlocked = Object.values(workoutDrafts).some(draft => draft.dirty || draft.entries.length > 0)
    || Object.values(tabMemory).some(route => route.screen === 'progression'
      && queryClient.getQueryData<WorkoutDetail>(workoutDetailQueryKey(activeTrainerId,route.data.workoutId ?? ''))?.status !== 'completed');
  if (screen === 'landing') return <><SectionLoadBoundary key={screen} screen={screen} getMutationCount={() => queryClient.isMutating()} hasDraft={hasDraft || showPrivacy} trainerId={activeTrainerId}><Suspense fallback={<div className="p-6 text-sm text-gray-600">Загружаем раздел…</div>}>{renderScreen()}</Suspense></SectionLoadBoundary><AppUpdateNotice trainerId={activeTrainerId} onOpenWorkout={workoutId => navigate('progression', { workoutId, clientId: '' })} screen={showPrivacy ? 'privacy' : screen} hasDraft={hasDraft || showPrivacy} /><NativeOtaNotice screen={screen} hasDraft={trialBlocked || showPrivacy} /></>;

  return (
    <div key={activeTrainerId || 'anonymous'} className="cf-app">
      <SectionLoadBoundary key={screen} screen={screen} getMutationCount={() => queryClient.isMutating()} hasDraft={hasDraft || showPrivacy} trainerId={activeTrainerId}><Suspense fallback={<div className="p-6 text-sm text-gray-600">Загружаем раздел…</div>}>{renderScreen()}</Suspense></SectionLoadBoundary>
      {showPrivacy && <PrivacyOverlay origin={screen} onClose={() => setShowPrivacy(false)} />}
      <AppUpdateNotice trainerId={activeTrainerId} onOpenWorkout={workoutId => navigate('progression', { workoutId, clientId: '' })} screen={showPrivacy ? 'privacy' : screen} hasDraft={hasDraft || showPrivacy} /><NativeOtaNotice screen={screen} hasDraft={trialBlocked || showPrivacy} />
      <TrialNotice trainerId={activeTrainerId} blocked={showPrivacy || trialBlocked || appMode === 'admin' || !['dashboard','clients','settings','subscription'].includes(screen)} />
      {showBottomNav && <BottomNav active={activeTab} onNavigate={handleBottomNavigate} aiAvailable={aiAvailable} />}
      {activeTrainerId&&appMode==='user'&&!isAuthScreen(screen)&&!Capacitor.isNativePlatform()&&!showPrivacy&&<Suspense fallback={null}><BetaAssistant key={activeTrainerId} trainerId={activeTrainerId} screen={screen} data={navData} onAvailable={setAiAvailable} onNavigate={navigate}/></Suspense>}
    </div>
  );
}

export default function App() {
  const publicRoute = resolveStandalonePublicRoute(window.location.pathname);
  return <>
    {publicRoute ? <PublicSite route={publicRoute} /> : <AuthenticatedApp />}
    {publicRoute && <AppUpdateNotice screen="public" />}
  </>;
}
