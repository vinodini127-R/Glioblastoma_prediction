import { useState } from "react";
import { NavLink, Link } from "react-router-dom";
import { Menu, X, Plus } from "lucide-react";
import Logo from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const LINKS = [
  { to: "/", label: "Home", end: true },
  { to: "/predict", label: "New Prediction" },
  { to: "/history", label: "Patient History" },
  { to: "/analytics", label: "Research Analytics" },
  { to: "/about", label: "About" },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const link = ({ isActive }) =>
    cn("rounded-md px-3 py-2 text-sm font-medium transition-colors",
      isActive ? "bg-primary-light text-primary" : "text-ink-muted hover:text-ink hover:bg-primary-light/60");
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-white/85 backdrop-blur-md">
      <div className="container flex h-16 items-center justify-between gap-4">
        <Logo />
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {LINKS.map((l) => <NavLink key={l.to} to={l.to} end={l.end} className={link}>{l.label}</NavLink>)}
        </nav>
        <div className="hidden lg:block">
          <Button asChild><Link to="/predict"><Plus />New Prediction</Link></Button>
        </div>
        <button className="rounded-md p-2 text-ink lg:hidden" onClick={() => setOpen(!open)} aria-label="Toggle menu">
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open && (
        <nav className="border-t border-border bg-white lg:hidden animate-fade-up" aria-label="Mobile">
          <div className="container flex flex-col gap-1 py-3">
            {LINKS.map((l) => <NavLink key={l.to} to={l.to} end={l.end} className={link} onClick={() => setOpen(false)}>{l.label}</NavLink>)}
          </div>
        </nav>
      )}
    </header>
  );
}
