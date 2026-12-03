interface Props { className?: string }

export default function BrandLogo({ className = '' }: Props) {
  return <span className={`inline-block shrink-0 overflow-hidden rounded-[20%] bg-primary-600 ${className}`}>
    <img src="/brand/coachmode-symbol.svg" alt="CoachMode" className="h-full w-full" />
  </span>;
}
