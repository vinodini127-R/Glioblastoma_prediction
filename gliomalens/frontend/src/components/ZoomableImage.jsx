import { useState } from "react";
import { ZoomIn, ZoomOut, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Stack of aligned image layers with zoom controls. layers: [{src, opacity, alt}] */
export default function ZoomableImage({ layers, className, pixelated = true, caption, aspect = "aspect-square", dark = true }) {
  const [zoom, setZoom] = useState(1);
  const valid = layers.filter((l) => l && l.src);
  return (
    <figure className={cn("space-y-2", className)}>
      <div className={cn("relative overflow-auto rounded-md border border-border", dark ? "bg-[#0d1b2a]" : "checker", aspect)}>
        <div className="relative h-full w-full origin-top-left transition-transform duration-200" style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}>
          {valid.map((l, i) => (
            <img key={l.src + i} src={l.src} alt={l.alt || ""} draggable={false}
              className="absolute inset-0 h-full w-full object-contain"
              style={{ opacity: l.opacity ?? 1, imageRendering: pixelated ? "pixelated" : "auto", mixBlendMode: l.blend || "normal" }} />
          ))}
        </div>
        <div className="absolute bottom-2 right-2 flex gap-1 rounded-md bg-white/90 p-1 shadow">
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} aria-label="Zoom out"><ZoomOut /></Button>
          <span className="flex w-10 items-center justify-center text-xs font-medium">{Math.round(zoom * 100)}%</span>
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} aria-label="Zoom in"><ZoomIn /></Button>
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setZoom(1)} aria-label="Reset zoom"><Maximize2 /></Button>
        </div>
      </div>
      {caption && <figcaption className="text-center text-xs font-medium text-ink-muted">{caption}</figcaption>}
    </figure>
  );
}
