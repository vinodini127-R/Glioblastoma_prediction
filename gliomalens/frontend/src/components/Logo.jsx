import { Link } from "react-router-dom";

export function LogoMark({ className = "h-8 w-8" }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <circle cx="16" cy="16" r="15" fill="#2876B8" />
      <circle cx="16" cy="16" r="8.5" fill="#fff" />
      <circle cx="16" cy="16" r="4.2" fill="#20A69B" />
      <circle cx="23.5" cy="8.5" r="2.4" fill="#8C7BD1" stroke="#fff" strokeWidth="1.2" />
    </svg>
  );
}

export default function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5" aria-label="GliomaLens home">
      <LogoMark />
      <span className="font-display text-lg font-semibold tracking-tight text-ink">
        Glioma<span className="text-primary">Lens</span>
      </span>
    </Link>
  );
}
