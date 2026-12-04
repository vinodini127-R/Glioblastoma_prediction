import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function formatBytes(n) {
  if (!n && n !== 0) return "";
  const u = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`;
}

export function formatDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function ordinal(n) {
  const k = Math.round(n);
  const s = k % 100 >= 11 && k % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[k % 10] || "th";
  return `${k}${s}`;
}

export function prettyFeature(name) {
  return name
    .replace(/^tissue_cluster_(\d+)/, "Histology tissue cluster $1")
    .replace(/^vol_(\w+)_log$/, "Volume $1 (log)")
    .replace(/^ratio_/, "Ratio ")
    .replace(/^loc_/, "Location ")
    .replace("sex_male", "Sex (male)")
    .replace(/^age$/, "Age")
    .replace(/_/g, " ");
}

export const MODALITY_COLORS = {
  "MRI radiomics": "#2876B8",
  "MRI location/volume": "#5AA2DA",
  "Histology (Phikon clusters)": "#8C7BD1",
  Clinical: "#20A69B",
};
