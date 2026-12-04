import { cn } from "@/lib/utils";
export const Skeleton = ({ className, ...p }) => <div className={cn("animate-pulse rounded-md bg-primary-light/80", className)} {...p} />;
