import BottomSheet from './BottomSheet';

export default function ProFeatureNotice({ onClose }: { onClose: () => void }) {
  return <BottomSheet title="Доступно в CoachFlow Pro" onClose={onClose}>
    <p className="pb-5 text-sm leading-relaxed text-gray-500">
      Безлимит клиентов и дополнительные возможности персонализации.
    </p>
  </BottomSheet>;
}
