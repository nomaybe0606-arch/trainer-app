import { ArrowLeft, Zap, Users, TrendingUp, BarChart3, Shield, Sparkles } from 'lucide-react';
import type { Screen } from '../lib/types';

interface Props { onNavigate: (screen: Screen, data?: Record<string, string>) => void; }

export default function UpgradeScreen({ onNavigate }: Props) {
  const features = [
    { icon: Users, label: 'Unlimited clients', desc: 'No 3-client limit' },
    { icon: Sparkles, label: 'AI progression suggestions', desc: 'Smart load recommendations' },
    { icon: TrendingUp, label: 'Advanced insights', desc: 'Deeper analytics & trends' },
    { icon: BarChart3, label: 'Trainer branding', desc: 'Custom profile & sharing' },
    { icon: Shield, label: 'Priority support', desc: 'Direct help channel' },
  ];

  return (
    <div className="pb-20 min-h-screen bg-gray-50">
      <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 py-4 flex items-center gap-3">
          <button onClick={() => onNavigate('dashboard')} className="btn-ghost px-2 py-1.5"><ArrowLeft className="w-5 h-5" /></button>
          <h1 className="text-lg font-bold text-gray-900">Upgrade</h1>
        </div>
      </div>
      <div className="px-4 pt-6">
        <div className="card overflow-hidden">
          <div className="bg-gradient-to-br from-primary-600 to-primary-800 p-6 text-white">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center"><Zap className="w-6 h-6" /></div>
              <div><h2 className="text-xl font-bold">Pro Plan</h2><p className="text-primary-200 text-sm">For serious coaches</p></div>
            </div>
            <div className="flex items-baseline gap-1"><span className="text-4xl font-bold">$12</span><span className="text-primary-200 text-sm">/month</span></div>
            <p className="text-primary-200 text-xs mt-1">Billed monthly. Cancel anytime.</p>
          </div>
          <div className="p-6">
            <div className="space-y-4">
              {features.map((f, i) => (
                <div key={i} className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-primary-50 flex items-center justify-center shrink-0"><f.icon className="w-4 h-4 text-primary-600" /></div>
                  <div><p className="text-sm font-medium text-gray-900">{f.label}</p><p className="text-xs text-gray-400">{f.desc}</p></div>
                </div>
              ))}
            </div>
            <div className="mt-6 p-4 bg-gray-50 rounded-xl">
              <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-3">Plan comparison</p>
              <div className="space-y-2.5">
                {[
                  { label: 'Clients', free: '3', pro: 'Unlimited' },
                  { label: 'Progression AI', free: 'Basic', pro: 'Advanced' },
                  { label: 'Analytics', free: 'Simple', pro: 'Deep insights' },
                  { label: 'Branding', free: 'No', pro: 'Full custom' },
                ].map(r => (
                  <div key={r.label} className="flex items-center justify-between text-xs">
                    <span className="text-gray-500">{r.label}</span><span className="text-gray-400">{r.free}</span><span className="text-primary-600 font-medium">{r.pro}</span>
                  </div>
                ))}
              </div>
            </div>
            <button className="pressable-none btn-primary w-full mt-6 gap-2 py-3.5"><Zap className="w-4 h-4" />Upgrade to Pro</button>
            <p className="text-[10px] text-gray-400 text-center mt-2">14-day free trial. No credit card required.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
