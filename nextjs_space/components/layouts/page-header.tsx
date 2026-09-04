import { cn } from '@/lib/utils'

export function PageHeader({
  title, description, actions, className, tip, icon,
}: {
  title: string
  description?: string
  actions?: React.ReactNode
  tip?: React.ReactNode
  icon?: React.ReactNode
  className?: string
}) {
  return (
    <header className={cn('flex flex-col gap-4 pb-6 sm:flex-row sm:items-start sm:justify-between', className)}>
      <div className="min-w-0">
        <h1 className="type-display font-display font-bold flex items-center gap-2 flex-wrap">
          {icon}
          <span>{title}</span>
          {tip}
        </h1>
        {description && (
          <p className="text-sm text-muted-foreground mt-1 prose-readable">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </header>
  )
}
