import { Component, type ReactNode } from 'react';
import { recordSafeError } from '../lib/diagnostics';
import { startupStage } from '../lib/startupStage';
import { acquireUpdateLock, releaseUpdateLock, inspectRetainedWorkoutRecovery, downloadRetainedWorkoutRecovery } from '../lib/updateSafety';
import { pwaSaveSafety } from '../lib/pwaSaveSafety';
import { restartWebApp, canRestartWebApp, formIsOpen } from '../lib/webAppUpdate';
import { Capacitor } from '@capacitor/core';
import { getTrialBusy } from '../lib/trialActivity';

export default class SectionLoadBoundary extends Component<{ children: ReactNode; screen: string; getMutationCount: () => number; hasDraft?: boolean; trainerId?: string }, { failed: boolean; blocked: boolean }> {
  state = { failed: false, blocked: false };
  static getDerivedStateFromError() { return { failed: true, blocked: false }; }
  componentDidCatch(error: Error) { recordSafeError('Startup', error); startupStage('ошибка открытия раздела'); }
  private recovery = () => { try { return inspectRetainedWorkoutRecovery(window.localStorage); } catch { return 'unreadable' as const; } };
  private restart = (preserveRecovery: boolean) => {
    const safe = () => {
      const saves = pwaSaveSafety.getSnapshot(), retained = this.recovery();
      return !getTrialBusy() && canRestartWebApp(this.props.screen, Boolean(this.props.hasDraft), this.props.getMutationCount(), formIsOpen(), saves) && navigator.onLine
        && (retained === 'none' || (preserveRecovery && !Capacitor.isNativePlatform() && retained === 'retained'));
    };
    if (!acquireUpdateLock(safe)) { this.setState({ blocked: true }); return; }
    try { if (Capacitor.isNativePlatform()) window.location.reload(); else restartWebApp(); }
    catch { releaseUpdateLock(); this.setState({ blocked: true }); }
  };
  render() {
    if (!this.state.failed) return this.props.children;
    const retained = this.recovery();
    const saves = pwaSaveSafety.getSnapshot();
    const liveDraft = this.props.hasDraft || saves.pending || saves.failed || saves.dirty || this.props.getMutationCount() > 0 || getTrialBusy() || formIsOpen();
    const webRecovery = !Capacitor.isNativePlatform() && retained === 'retained' && !liveDraft;
    return <div role="alert" className="mx-auto max-w-lg space-y-3 p-6 text-gray-900">
      <p>Раздел не загрузился. Возможно, вышла новая версия. Данные аккаунта не удалены.</p>
      {webRecovery && <p>Черновики сохранены на устройстве. Откройте свежую версию, не удаляя их.</p>}
      {this.state.blocked && <p className="text-sm text-gray-600">Есть незавершённое сохранение или черновик. Вернитесь к тренировке или скачайте сохранённые черновики. Данные не удалены.</p>}
      <button type="button" className="btn-primary" onClick={() => this.restart(webRecovery)}>{webRecovery ? 'Открыть снова, сохранив черновики' : 'Открыть снова'}</button>
      {this.props.trainerId && retained !== 'none' && <button type="button" className="btn-secondary" onClick={() => {
        try { if (!downloadRetainedWorkoutRecovery(window.localStorage, this.props.trainerId!)) this.setState({blocked:true}); } catch {this.setState({blocked:true});}
      }}>Скачать черновики</button>}
    </div>;
  }
}