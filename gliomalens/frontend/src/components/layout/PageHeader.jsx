export default function PageHeader({ icon: Icon, title, subtitle, actions, eyebrow }) {
  return (
    <div className="flex flex-col gap-4 pb-6 pt-8 md:flex-row md:items-end md:justify-between animate-fade-up">
      <div className="flex items-start gap-4">
        {Icon && <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-primary-light text-primary sm:flex"><Icon className="h-6 w-6" /></div>}
        <div>
          {eyebrow && <p className="text-xs font-semibold uppercase tracking-wider text-teal">{eyebrow}</p>}
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>
          {subtitle && <p className="mt-1 max-w-2xl text-ink-muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
