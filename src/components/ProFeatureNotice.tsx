import BottomSheet from './BottomSheet';

export default function ProFeatureNotice({ onClose, onReferral }: { onClose: () => void; onReferral?: () => void }) {
  return <BottomSheet title="Доступно в CoachMode Pro" onClose={onClose}>
    <p className="pb-5 text-sm leading-relaxed text-gray-500">
      Безлимит клиентов и дополнительные возможности персонализации.
    </p>
    {onReferral && <button className="btn-secondary mb-4 w-full text-sm" onClick={onReferral}>Пригласи тренера и получи 10 дней Pro бесплатно</button>}
  </BottomSheet>;
}
