import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GlassBoxCaseCard } from '../components/GlassBoxCaseCard'
import { LanguageProvider } from '../contexts/LanguageContext'
import * as explainabilityService from '../services/explainabilityService'

vi.mock('../services/explainabilityService')

describe('Phase 16: Glass-Box Case Card UI', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('renders 6-stage Glass-Box Case Card with AI vs Policy distinction, RAG, Webhooks, and Langfuse link in Marathi', async () => {
    localStorage.setItem('gg_ui_language_v1', 'mr')
    vi.mocked(explainabilityService.fetchGrievanceExplainability).mockResolvedValue({
      grievance_id: 'GG-2026-000777',
      status: 'in_review',
      is_sensitive: false,
      identity_hiding_required: false,
      intake: {
        executed: true,
        original_language: 'Marathi',
        detected_language: 'Marathi',
        ai_summary: 'पाणी पुरवठा खंडित झाला आहे.',
        predicted_category: 'Water Supply',
        confidence: 'high',
        model_provider: 'google-genai',
        model_name: 'gemini-2.5-flash',
      },
      historical_rag: {
        executed: true,
        retrieval_service: 'mongo-vector-v1',
        similar_cases_count: 2,
        precedents: [{ grievance_id: 'GRV-00012', similarity_score: 0.91 }],
      },
      policy: {
        executed: true,
        applied_rule_ids: ['RULE_10_STANDARD_ROUTING'],
        rule_explanations: [],
        is_sensitive: false,
        requires_human_review: false,
        priority_score: 64,
        priority_band: 'high',
      },
      decision: {
        selected_department: 'Water Supply Department',
        routing_reason: 'standard_department_routing',
        sla_risk: 'AT_RISK',
      },
      action: {
        assignment_result: 'Assigned to Water Supply Department',
        escalations: [],
        actions: [
          {
            action_id: 'ACT-2026-001',
            event_type: 'DEPARTMENT_ASSIGNED',
            grievance_id: 'GG-2026-000777',
            actor_type: 'AI_SYSTEM',
            execution_status: 'SUCCEEDED',
            retry_count: 0,
            payload_summary: {},
            timestamp: '2026-12-18T12:00:00Z',
          },
        ],
        webhook_deliveries: [
          {
            delivery_id: 'WHK-2026-001',
            event_type: 'DEPARTMENT_ASSIGNED',
            grievance_id: 'GG-2026-000777',
            endpoint_label: 'mock-receiver.example.org',
            delivery_status: 'DELIVERED',
            http_status: 200,
            retry_count: 0,
            idempotency_key: 'GG-2026-000777:DEPARTMENT_ASSIGNED',
            timestamp: '2026-12-18T12:00:01Z',
          },
        ],
      },
      observability: {
        internal_trace_id: 'CORR-777',
        langfuse_trace_id: 'lf-trace-777',
        langfuse_trace_url: 'https://cloud.langfuse.com/trace/lf-trace-777',
        trace_status: 'Available',
        action_ids: ['ACT-2026-001'],
        audit_timeline: [],
      },
    })

    render(
      <MemoryRouter>
        <LanguageProvider>
          <GlassBoxCaseCard grievanceId="GG-2026-000777" scope="officer" />
        </LanguageProvider>
      </MemoryRouter>,
    )

    await waitFor(() =>
      expect(screen.getByText('ग्लास-बॉक्स AI आणि धोरण स्पष्टीकरण')).toBeTruthy(),
    )
    expect(screen.getByText(/GRV-00012/)).toBeTruthy()
    expect(screen.getByText(/RULE_10_STANDARD_ROUTING/)).toBeTruthy()
    expect(screen.getByText(/DELIVERED/)).toBeTruthy()
    expect(screen.getByRole('link', { name: /Langfuse ट्रेस उघडा/i })).toHaveAttribute(
      'href',
      'https://cloud.langfuse.com/trace/lf-trace-777',
    )
  })
})
