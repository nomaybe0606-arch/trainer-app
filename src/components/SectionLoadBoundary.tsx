import { Component, type ReactNode } from 'react';
import { recordSafeError } from '../lib/diagnostics';
import { startupStage } from '../lib/startupStage';
import { getUpdateSafety, hasRetainedWorkoutRecovery } from '../lib/updateSafety';
import { pwaSaveSafety } from '../lib/pwaSaveSafety';

export default class SectionLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean; blocked: boolean }> {
  state = { failed: false, blocked: false };

  static getDerivedStateFromError() { return { failed: true, blocked: false }; }

  componentDidCatch(error: Error) {
    recordSafeError('Startup', error);
    startupStage('ошибка открытия раздела');
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <div role="alert" className="mx-auto max-w-lg space-y-3 p-6 text-gray-900">
      <p>Раздел не загрузился. Проверьте соединение и откройте приложение снова. Данные аккаунта не удалены.</p>
      {this.state.blocked && <p className="text-sm text-gray-600">Есть незавершённое сохранение или черновик. Завершите его перед обновлением страницы.</p>}
      <button type="button" className="btn-primary" onClick={() => {
        const state = getUpdateSafety(), saves = pwaSaveSafety.getSnapshot();
        let retained = true;
        try { retained = hasRetainedWorkoutRecovery(window.localStorage); } catch { /* Storage may be unavailable on iOS. */ }
        if (state.operations || state.locked || state.blocked || saves.pending || saves.failed || saves.dirty || retained) {
          this.setState({ blocked: true }); return;
        }
        window.location.reload();
      }}>Открыть снова</button>
    </div>;
  }
}
