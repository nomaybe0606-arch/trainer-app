import type { ReactNode } from 'react';

interface Props {
  title: string;
  subtitle?: string | null;
  children: ReactNode;
}

export default function HoldPreviewShell({ title, subtitle, children }: Props) {
  return (
    <div className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center bg-black/35 p-5 backdrop-blur-[1px]">
      <div className="max-h-[72vh] w-full max-w-sm overflow-hidden rounded-2xl border border-white/30 bg-white shadow-2xl">
        <div className="border-b border-gray-100 px-4 py-3.5">
          <p className="truncate text-base font-bold text-gray-900">{title}</p>
          {subtitle && <p className="mt-0.5 line-clamp-2 text-xs text-gray-400">{subtitle}</p>}
        </div>
        <div className="max-h-[calc(72vh-5rem)] overflow-y-auto p-2">{children}</div>
      </div>
    </div>
  );
}
