/** Decorative illustration (not patient data): stylised brain MRI, microscopy tiles and a fusion network. */
export default function HeroVisual() {
  return (
    <div className="relative mx-auto aspect-[5/4] w-full max-w-xl">
      <div className="absolute inset-0 rounded-[28px] bg-gradient-to-br from-primary-light via-white to-lavender-light" />
      <svg viewBox="0 0 500 400" className="relative h-full w-full" role="img" aria-label="Illustration of MRI and histopathology combined by AI">
        <defs>
          <radialGradient id="brain" cx="50%" cy="45%" r="55%"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#cfdff0" /></radialGradient>
          <radialGradient id="tumour" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#F2C14E" /><stop offset=".55" stopColor="#E5A33B" stopOpacity=".8" /><stop offset="1" stopColor="#E5A33B" stopOpacity="0" /></radialGradient>
          <clipPath id="tile"><rect width="78" height="78" rx="12" /></clipPath>
        </defs>
        {/* MRI card */}
        <g transform="translate(36 52)">
          <rect width="210" height="210" rx="20" fill="#233B53" />
          <ellipse cx="105" cy="108" rx="78" ry="90" fill="url(#brain)" opacity=".92" />
          <path d="M105 22 C 95 70, 115 140, 105 196" stroke="#9fb7cf" strokeWidth="2" fill="none" />
          {[0, 1, 2, 3].map((i) => (
            <path key={i} d={`M ${50 + i * 8} ${60 + i * 25} q 25 -12 45 4`} stroke="#b7c9db" strokeWidth="2" fill="none" />
          ))}
          {[0, 1, 2, 3].map((i) => (
            <path key={`r${i}`} d={`M ${118 + i * 4} ${70 + i * 25} q 22 -10 40 6`} stroke="#b7c9db" strokeWidth="2" fill="none" />
          ))}
          <circle cx="140" cy="92" r="34" fill="url(#tumour)" />
          <circle cx="140" cy="92" r="13" fill="#8C7BD1" opacity=".85" />
          <text x="14" y="26" fill="#cfe1f3" fontSize="12" fontFamily="Inter" fontWeight="600">MRI · FLAIR</text>
        </g>
        {/* Histology tiles */}
        {[[300, 40, "#f3d4e6"], [388, 40, "#ead0f0"], [300, 128, "#f6dbe9"], [388, 128, "#e9cde9"]].map(([x, y, bg], k) => (
          <g key={k} transform={`translate(${x} ${y})`}>
            <g clipPath="url(#tile)">
              <rect width="78" height="78" fill={bg} />
              {Array.from({ length: 16 }).map((_, i) => (
                <circle key={i} cx={(i * 37 + k * 13) % 78} cy={(i * 23 + k * 29) % 78} r={4 + ((i + k) % 4)} fill="#7b4fa6" opacity={0.35 + ((i * 7) % 5) / 10} />
              ))}
            </g>
            <rect width="78" height="78" rx="12" fill="none" stroke="#fff" strokeWidth="3" />
          </g>
        ))}
        <text x="300" y="230" fill="#718096" fontSize="12" fontFamily="Inter" fontWeight="600">Histopathology patches</text>
        {/* fusion network */}
        <g stroke="#2876B8" strokeOpacity=".35" strokeWidth="1.5">
          {[90, 150, 210].map((y1) => [300, 330, 360].map((y2) => <line key={`${y1}-${y2}`} x1="250" y1={y1 + 40} x2="300" y2={y2} />))}
          {[300, 330, 360].map((y1) => <line key={y1} x1="300" y1={y1} x2="380" y2="330" />)}
          {[150, 200].map((x) => <line key={x} x1={x} y1="262" x2="300" y2="330" />)}
          {[339, 427].map((x) => <line key={x} x1={x} y1="206" x2="300" y2="300" />)}
        </g>
        {[300, 330, 360].map((y) => <circle key={y} cx="300" cy={y} r="8" fill="#20A69B" />)}
        <g transform="translate(380 330)">
          <circle r="26" fill="#2876B8" />
          <circle r="26" fill="none" stroke="#2876B8" strokeOpacity=".3" strokeWidth="10" />
          <path d="M -11 6 L -3 -3 L 4 3 L 12 -8" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <text x="345" y="378" fill="#233B53" fontSize="12" fontFamily="Inter" fontWeight="600">Survival risk</text>
      </svg>
    </div>
  );
}
