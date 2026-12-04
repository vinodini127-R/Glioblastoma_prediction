import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="container flex flex-col items-center gap-4 py-24 text-center">
      <p className="text-6xl font-semibold text-primary">404</p>
      <p className="text-ink-muted">This page does not exist.</p>
      <Button asChild><Link to="/">Back to home</Link></Button>
    </div>
  );
}
