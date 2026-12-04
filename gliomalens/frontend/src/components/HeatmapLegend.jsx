/** Legend for the jet colour map used by every Grad-CAM image (matplotlib "jet"). */
export default function HeatmapLegend({ compact }) {
  return (
    <div className="space-y-2">
      <div className="h-3 w-full rounded-full" style={{ background: "linear-gradient(90deg,#00007F,#0000FF,#007FFF,#00FFFF,#7FFF7F,#FFFF00,#FF7F00,#FF0000,#7F0000)" }} />
      <div className="flex justify-between text-xs text-ink-muted"><span>Lower</span><span>Intermediate</span><span>Higher activation</span></div>
      {!compact && (
        <ul className="space-y-1 text-sm">
          <li className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-[#FF2A00]" />Red / warm: higher relative activation</li>
          <li className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-[#F5E400]" />Yellow / green: intermediate activation</li>
          <li className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-[#1747FF]" />Blue: lower relative activation</li>
        </ul>
      )}
    </div>
  );
}
