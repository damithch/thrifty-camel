export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-[9px] bg-ink"
      style={{ width: size, height: size }}
    >
      <svg width={size * 0.69} height={size * 0.69} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path
          d="M3 21 C7 21 8 9 12 9 C15.5 9 15 15 17 15 C19 15 19 6 23 6 C27 6 27 21 29 21"
          stroke="#F59E0B"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path d="M3 27 H29" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="3 4" />
      </svg>
    </span>
  );
}

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className="text-base font-extrabold">thrifty-camel</span>
    </span>
  );
}
