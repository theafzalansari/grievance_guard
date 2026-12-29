import {
  AlertCircle,
  CheckCircle2,
  Clock,
  GitBranch,
  Layers,
  Lock,
  RefreshCw,
  User,
} from 'lucide-react'
import type { LinkedTask, TaskBoardPanelProps, TaskStatus } from './types'

const STATUS_META: Record<
  TaskStatus,
  { label: string; bg: string; border: string; color: string }
> = {
  completed: {
    label: 'Completed',
    bg: 'rgba(16, 185, 129, 0.1)',
    border: 'rgba(16, 185, 129, 0.28)',
    color: '#047857',
  },
  in_progress: {
    label: 'In Progress',
    bg: 'var(--color-primary-soft)',
    border: 'var(--color-primary-border)',
    color: 'var(--color-ink)',
  },
  blocked: {
    label: 'Blocked',
    bg: 'rgba(239, 68, 68, 0.08)',
    border: 'rgba(239, 68, 68, 0.26)',
    color: '#b91c1c',
  },
  pending: {
    label: 'Pending',
    bg: 'var(--color-surface)',
    border: 'var(--color-hairline)',
    color: 'var(--color-muted)',
  },
}

function formatDeadline(deadline: string | null): string {
  if (!deadline) return 'No deadline'
  const parsed = new Date(deadline)
  if (Number.isNaN(parsed.getTime())) return deadline
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed)
}

function getUnresolvedDependencies(
  task: LinkedTask,
  taskMap: Map<string, LinkedTask>,
): string[] {
  const seen = new Set<string>()
  const result: string[] = []

  for (const id of task.blocked_by ?? []) {
    if (!seen.has(id)) {
      seen.add(id)
      result.push(id)
    }
  }

  for (const depId of task.depends_on) {
    const depTask = taskMap.get(depId)
    if ((!depTask || depTask.status !== 'completed') && !seen.has(depId)) {
      seen.add(depId)
      result.push(depId)
    }
  }

  return result
}

export function TaskBoardPanel({
  grievance_id,
  tasks,
  loading = false,
  error = null,
  onRetry,
  onSelectTask,
}: TaskBoardPanelProps) {
  const taskMap = new Map(tasks.map((t) => [t.task_id, t]))
  const requiredTasks = tasks.filter((t) => t.required)
  const incompleteRequiredCount = requiredTasks.filter(
    (t) => t.status !== 'completed',
  ).length
  const isParentBlocked = incompleteRequiredCount > 0

  return (
    <section
      aria-label={`Linked tasks for ${grievance_id}`}
      className="rounded-xl p-4 sm:p-5"
      style={{
        backgroundColor: 'var(--color-canvas)',
        border: '1px solid var(--color-hairline)',
      }}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--color-hairline)]">
        <div className="flex items-center gap-2">
          <Layers
            size={16}
            strokeWidth={1.8}
            aria-hidden="true"
            style={{ color: 'var(--color-ink)' }}
          />
          <h3
            className="m-0 text-[15px] font-semibold tracking-[-0.01em]"
            style={{ color: 'var(--color-ink)' }}
          >
            Linked Tasks
          </h3>
          <span
            className="rounded-md px-2 py-0.5 text-[11px] font-mono"
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-hairline)',
              color: 'var(--color-muted)',
            }}
          >
            {grievance_id}
          </span>
        </div>

        <span
          className="text-[12px] font-medium"
          style={{ color: 'var(--color-muted)' }}
        >
          {tasks.filter((t) => t.status === 'completed').length}/{tasks.length} completed
        </span>
      </div>

      {/* Loading State */}
      {loading && (
        <div
          role="status"
          aria-busy="true"
          className="mt-4 rounded-lg p-4 text-[13px]"
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-hairline)',
            color: 'var(--color-muted)',
          }}
        >
          Loading linked tasks…
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg p-3.5 text-[13px]"
          style={{
            backgroundColor: 'rgba(239, 68, 68, 0.08)',
            border: '1px solid rgba(239, 68, 68, 0.25)',
            color: '#b91c1c',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={16} strokeWidth={1.9} aria-hidden="true" className="shrink-0" />
            <span>{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium cursor-pointer btn-mainline-secondary"
            >
              <RefreshCw size={13} strokeWidth={2} aria-hidden="true" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && tasks.length === 0 && (
        <div
          className="mt-4 rounded-lg p-5 text-center text-[13px]"
          style={{
            backgroundColor: 'var(--color-surface-soft)',
            border: '1px dashed var(--color-hairline-strong)',
            color: 'var(--color-muted)',
          }}
        >
          No linked tasks for {grievance_id}.
        </div>
      )}

      {/* Loaded Task List + Parent Resolution Banner */}
      {!loading && !error && tasks.length > 0 && (
        <>
          <div
            role="status"
            className="mt-4 flex items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-[13px] font-medium"
            style={
              isParentBlocked
                ? {
                    backgroundColor: 'rgba(245, 158, 11, 0.1)',
                    border: '1px solid rgba(245, 158, 11, 0.28)',
                    color: '#92400e',
                  }
                : {
                    backgroundColor: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid rgba(16, 185, 129, 0.28)',
                    color: '#047857',
                  }
            }
          >
            {isParentBlocked ? (
              <>
                <Lock size={15} strokeWidth={2} aria-hidden="true" className="shrink-0" />
                <span>
                  Parent resolution blocked — {incompleteRequiredCount} required{' '}
                  {incompleteRequiredCount === 1 ? 'task is' : 'tasks are'} still incomplete.
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 size={15} strokeWidth={2} aria-hidden="true" className="shrink-0" />
                <span>
                  Ready for review — all required tasks are completed.
                </span>
              </>
            )}
          </div>

          <ul className="m-0 mt-3 list-none p-0 flex flex-col gap-2.5">
            {tasks.map((task) => {
              const statusStyle = STATUS_META[task.status]
              const unresolvedDeps = getUnresolvedDependencies(task, taskMap)
              const showBlockedDeps =
                task.status === 'blocked' || unresolvedDeps.length > 0

              return (
                <li
                  key={task.task_id}
                  className="rounded-lg p-3.5 transition-colors"
                  style={{
                    backgroundColor: 'var(--color-surface-soft)',
                    border: '1px solid var(--color-hairline)',
                  }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="font-mono text-[11px] font-medium"
                          style={{ color: 'var(--color-muted)' }}
                        >
                          {task.task_id}
                        </span>
                        <span
                          className="rounded px-1.5 py-0.5 text-[11px] font-medium"
                          style={
                            task.required
                              ? {
                                  backgroundColor: 'var(--color-champagne)',
                                  border: '1px solid var(--color-champagne-border)',
                                  color: 'var(--color-champagne-ink)',
                                }
                              : {
                                  backgroundColor: 'var(--color-surface)',
                                  border: '1px solid var(--color-hairline)',
                                  color: 'var(--color-muted)',
                                }
                          }
                        >
                          {task.required ? 'Required' : 'Optional'}
                        </span>
                        {task.can_run_in_parallel && (
                          <span
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium"
                            style={{
                              backgroundColor: 'var(--color-canvas)',
                              border: '1px solid var(--color-hairline)',
                              color: 'var(--color-ink)',
                            }}
                          >
                            <GitBranch size={11} strokeWidth={2} aria-hidden="true" />
                            Parallel
                          </span>
                        )}
                      </div>

                      {onSelectTask ? (
                        <button
                          type="button"
                          onClick={() => onSelectTask(task)}
                          className="mt-1.5 text-left text-[14px] font-semibold bg-transparent border-0 p-0 cursor-pointer hover:underline"
                          style={{ color: 'var(--color-ink)' }}
                        >
                          {task.title}
                        </button>
                      ) : (
                        <p
                          className="m-0 mt-1.5 text-[14px] font-semibold"
                          style={{ color: 'var(--color-ink)' }}
                        >
                          {task.title}
                        </p>
                      )}
                    </div>

                    <span
                      className="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold shrink-0"
                      style={{
                        backgroundColor: statusStyle.bg,
                        border: `1px solid ${statusStyle.border}`,
                        color: statusStyle.color,
                      }}
                    >
                      {statusStyle.label}
                    </span>
                  </div>

                  {/* Metadata row: Owner, Deadline, Dependencies */}
                  <div
                    className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px]"
                    style={{ color: 'var(--color-muted)' }}
                  >
                    <span className="inline-flex items-center gap-1">
                      <User size={12} strokeWidth={1.8} aria-hidden="true" />
                      <span>{task.owner}</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock size={12} strokeWidth={1.8} aria-hidden="true" />
                      <span>{formatDeadline(task.deadline)}</span>
                    </span>
                    <span>
                      Depends on:{' '}
                      <span className="font-mono" style={{ color: 'var(--color-body)' }}>
                        {task.depends_on.length > 0 ? task.depends_on.join(', ') : 'None'}
                      </span>
                    </span>
                  </div>

                  {showBlockedDeps && unresolvedDeps.length > 0 && (
                    <p
                      className="m-0 mt-2 text-[12px] font-medium"
                      style={{ color: '#b91c1c' }}
                    >
                      Blocked by: <span className="font-mono">{unresolvedDeps.join(', ')}</span>
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
