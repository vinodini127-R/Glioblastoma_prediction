import { Link } from "react-router-dom";
import { LogoMark } from "@/components/Logo";

export default function Footer() {
  return (
    <footer className="mt-16 border-t border-border bg-white">
      <div className="container flex flex-col gap-4 py-8 text-sm text-ink-muted md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2"><LogoMark className="h-6 w-6" /><span>GliomaLens · AI-based glioblastoma survival prediction</span></div>
        <p className="max-w-xl text-xs">For research use only. Not a medical device and not clinically validated; do not use for diagnosis or treatment decisions.</p>
        <div className="flex gap-4"><Link to="/about" className="hover:text-primary">Methodology</Link><Link to="/analytics" className="hover:text-primary">Model performance</Link></div>
      </div>
    </footer>
  );
}
