import type { HoldActionMenuState } from '../lib/useHoldActionMenu';

interface Props {
  menu: HoldActionMenuState | null;
  onClose: () => void;
  onChoose: (actionId: string) => void;
}

export default function HoldActionMenu({ menu, onClose, onChoose }: Props) {
  if (!menu) return null;

  const width = 208;
  const estimatedHeight = menu.actions.length * 44 + 12;
  const viewport = window.visualViewport;
  const viewportTop = viewport?.offsetTop ?? 0;
  const viewportHeight = viewport?.height ?? window.innerHeight;
  const viewportBottom = viewportTop + viewportHeight;
  const left = Math.max(12, Math.min(menu.anchorX - 24, window.innerWidth - width - 12));
  const below = menu.sourceRect.bottom + 8;
  const top = below + estimatedHeight <= viewportBottom - 12
    ? below
    : Math.max(viewportTop + 12, menu.sourceRect.top - estimatedHeight - 8);

  return (
    <div
      data-interactive-gesture
      className={`fixed inset-0 z-[140] ${menu.closing ? 'hold-action-backdrop--closing' : 'hold-action-backdrop'}`}
      onPointerDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="menu"
        aria-label="Действия"
        className={`absolute w-[208px] overflow-hidden rounded-xl border border-gray-100 bg-white p-1.5 shadow-xl ${menu.closing ? 'hold-action-menu--closing' : 'hold-action-menu cf-motion-stagger'}`}
        style={{ left, top }}
      >
        {menu.actions.map(action => {
          const active = action.id === menu.activeActionId;
          return (
            <button
              key={action.id}
              type="button"
              role="menuitem"
              data-hold-action-id={action.id}
              disabled={action.disabled}
              onClick={() => onChoose(action.id)}
              className={`pressable-none flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm transition-colors disabled:opacity-40 ${
                action.danger
                  ? active ? 'bg-red-50 text-red-600' : 'text-red-600'
                  : active ? 'bg-primary-50 text-primary-700' : 'text-gray-700'
              }`}
            >
              {action.icon && <span className="shrink-0 text-current">{action.icon}</span>}
              <span className="truncate">{action.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
