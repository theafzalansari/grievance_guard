export type PhaseStatus = 'COMPLETED' | 'PLANNED'

export interface RoadmapPhase {
  phase: number
  title: string
  status: PhaseStatus
}

export const CURRENT_COMPLETED_PHASE = 8

export const PROJECT_ROADMAP: readonly RoadmapPhase[] = [
  {
    phase: 1,
    title: 'Dataset Validation and Automatic MongoDB Ingestion',
    status: 'COMPLETED',
  },
  {
    phase: 2,
    title: 'Database and Grievance CRUD',
    status: 'COMPLETED',
  },
  {
    phase: 3,
    title: 'Citizen Intake Workspace',
    status: 'COMPLETED',
  },
  {
    phase: 4,
    title: 'Multilingual AI Intake',
    status: 'COMPLETED',
  },
  {
    phase: 5,
    title: 'Deterministic Policy Engine',
    status: 'COMPLETED',
  },
  {
    phase: 6,
    title: 'RAG and Precedent Retrieval',
    status: 'COMPLETED',
  },
  {
    phase: 7,
    title: 'LangGraph Multi-Agent Orchestration',
    status: 'COMPLETED',
  },
  {
    phase: 8,
    title: 'SLA Intelligence, Duplicate Clusters and Audit Trail',
    status: 'COMPLETED',
  },
  {
    phase: 9,
    title: 'Final Integration, Adversarial Testing and Judging Demo',
    status: 'PLANNED',
  },
] as const

export function getPhaseLabel(phaseNumber: number): string {
  const item = PROJECT_ROADMAP.find((p) => p.phase === phaseNumber)
  if (!item) return `Phase ${phaseNumber}`
  return `Phase ${item.phase} — ${item.title} [${item.status}]`
}
