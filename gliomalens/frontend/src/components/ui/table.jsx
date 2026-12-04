import { cn } from "@/lib/utils";

export const Table = ({ className, ...p }) => (
  <div className="w-full overflow-x-auto"><table className={cn("w-full caption-bottom text-sm", className)} {...p} /></div>
);
export const THead = ({ className, ...p }) => <thead className={cn("bg-primary-light/60 text-ink-muted", className)} {...p} />;
export const TBody = ({ className, ...p }) => <tbody className={cn("divide-y divide-border", className)} {...p} />;
export const TR = ({ className, ...p }) => <tr className={cn("transition-colors hover:bg-page", className)} {...p} />;
export const TH = ({ className, ...p }) => <th className={cn("h-11 px-4 text-left align-middle text-xs font-semibold uppercase tracking-wide", className)} {...p} />;
export const TD = ({ className, ...p }) => <td className={cn("px-4 py-3 align-middle", className)} {...p} />;
