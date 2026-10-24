import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { supabase, captureTrainerIdentity, isTrainerIdentityCurrent } from '../lib/supabase';
import { useTrialBusy } from '../lib/trialActivity';
import { getEntitlementSnapshot } from '../lib/entitlementState';
const texts: Record<string,string> = {
  three_days: 'Pro Trial скоро завершится. Ваши данные сохранятся.',
  one_day: 'Скоро завершится Pro Trial. В Free останутся первые 3 клиента; метки, избранное и Pro-темы будут отключены.',
  ended: 'Pro Trial завершён. Теперь действует Free: первые 3 клиента доступны, остальные отмечены замочком. Все данные сохранены. Подключение Pro появится позже.',
};
export default function TrialNotice({ trainerId, blocked }: { trainerId: string; blocked: boolean }) {
  const busy = useTrialBusy();
  const [notice, setNotice] = useState<string | null>(null);
  const entitlement = getEntitlementSnapshot();
  useEffect(() => { setNotice(null); }, [trainerId]);
  useEffect(() => {
    if (!trainerId || blocked || busy || entitlement?.trainer_id !== trainerId || !entitlement.trial_ends_at) return;
    let disposed = false;
    const timer = window.setTimeout(() => {
      if (disposed || document.visibilityState !== 'visible') return;
      const identity = captureTrainerIdentity();
      void supabase.rpc('claim_trial_notice').then(({data,error}) => {
        if (!error && !disposed && isTrainerIdentityCurrent(identity) && typeof data === 'string') setNotice(data);
      });
    }, 800);
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [trainerId, blocked, busy, entitlement?.server_now, entitlement?.trial_ends_at, entitlement?.trainer_id]);
  if (!notice || blocked || busy) return null;
  return <aside role="status" className="fixed bottom-24 left-4 right-4 z-40 mx-auto max-w-lg rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
    <div className="flex items-start gap-2"><p className="flex-1 text-xs leading-relaxed text-gray-600">{texts[notice]}</p>
      <button type="button" className="btn-ghost p-1" onClick={() => setNotice(null)} aria-label="Закрыть уведомление"><X className="h-4 w-4" /></button>
    </div>
  </aside>;
}
