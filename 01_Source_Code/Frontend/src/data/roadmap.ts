export type PhaseStatus = 'COMPLETED' | 'PLANNED'

export interface RoadmapPhase {
  phase: number
  title: string
  description: string
  status: PhaseStatus
}

export const CURRENT_COMPLETED_PHASE = 9

export const PROJECT_ROADMAP: readonly RoadmapPhase[] = [
  {
    phase: 1,
    title: 'Dataset Validation and Automatic MongoDB Ingestion',
    description: 'Validated 30 categories, 20 departments, and 800 historical cases with idempotent startup sync.',
    status: 'COMPLETED',
  },
  {
    phase: 2,
    title: 'Database and Grievance CRUD',
    description: 'Atomic GG-YYYY-XXXXXX IDs, pagination, filtering, and controlled status transitions.',
    status: 'COMPLETED',
  },
  {
    phase: 3,
    title: 'Citizen Intake Workspace',
    description: 'Multilingual Marathi, Hindi, and English intake with dynamic category and department resolution.',
    status: 'COMPLETED',
  },
  {
    phase: 4,
    title: 'Multilingual AI Intake',
    description: 'Gemini structured extraction and in-memory voice dictation without storing raw audio.',
    status: 'COMPLETED',
  },
  {
    phase: 5,
    title: 'Deterministic Policy Engine',
    description: 'LLM-independent sensitive case, identity-hiding, and human-review enforcement.',
    status: 'COMPLETED',
  },
  {
    phase: 6,
    title: 'RAG and Precedent Retrieval',
    description: 'Multilingual embeddings and MongoDB Vector Search over historical grievance precedents.',
    status: 'COMPLETED',
  },
  {
    phase: 7,
    title: 'LangGraph Multi-Agent Orchestration',
    description: '5-node stateful workflow with Langfuse observability and signed analysis tokens.',
    status: 'COMPLETED',
  },
  {
    phase: 8,
    title: 'SLA Intelligence, Duplicate Clusters and Audit Trail',
    description: 'Deadline tracking, idempotent escalations, duplicate/cluster detection, and append-only audit logs.',
    status: 'COMPLETED',
  },
  {
    phase: 9,
    title: 'Final Integration, Adversarial Testing and Judging Demo',
    description: 'Public citizen tracking, officer status controls, debounced UI, and adversarial E2E verification.',
    status: 'COMPLETED',
  },
] as const

export function getPhaseLabel(phaseNumber: number): string {
  const item = PROJECT_ROADMAP.find((p) => p.phase === phaseNumber)
  if (!item) return `Phase ${phaseNumber}`
  return `Phase ${item.phase} — ${item.title} [${item.status}]`
}
