interface Props { className?: string }

export default function BrandLogo({ className = '' }: Props) {
  return <span className={`relative inline-block shrink-0 overflow-hidden rounded-[20%] ${className}`}>
    {/* Crop the source image's outer white margin without changing the logo. */}
    <img src="/brand/coachmode-logo.png" alt="CoachMode" className="absolute max-w-none"
      style={{ width: '121.28%', left: '-10.44%', top: '-11.03%' }} />
  </span>;
}
