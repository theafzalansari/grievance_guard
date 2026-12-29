import { apiGet, apiPost } from '../services/apiClient'
import { createGrievance, createGrievanceWithEvidence, type Grievance } from '../services/grievanceService'
import { PolicyFields } from '../components/extensions/PolicyFields'
import type { FieldDefinition } from '../components/extensions/types'
import type { Gateway, Policy } from './recovery'

type Question = { field_id:string; prompt:string; type:'integer'|'text'|'enum'|'boolean'; constraint:string }
type Decision = Pick<Policy, 'identity_hiding' | 'sensitive' | 'department_id' | 'missing_fields' | 'invalid_fields'> & {policy_version:string; department_name:string; require_review:boolean; questions:Question[]}
export const gateway: Gateway = {
  async policy(draft) {
    const body = { category_id:draft.selectedCategoryId, taluka:draft.taluka.trim(),
      submitted_on:new Date().toISOString().slice(0,10), answers:draft.answers_json }
    const d = await apiPost<Decision, typeof body>('/api/v1/live-policy/evaluate',body)
    return {...d, version:d.policy_version, assigned_department:d.department_name,
      requires_human_review:d.require_review, fields:d.questions.map(q => ({
        key:q.field_id, label:q.prompt, required:true, options:q.constraint.split('|'),
        type:q.type==='integer'?'number':q.type==='enum'?'select':q.type
      }))}
  },
  Questions: ({policy,answers,onChange}) => policy.fields.length ?
    <PolicyFields policy={{...policy,field_definitions:policy.fields as FieldDefinition[]}}
      answers_json={answers} onChange={onChange}/> : null,
  reconcile: (_,key) => apiGet<Grievance|'absent'>('/api/v1/citizen/submissions/'+key),
  submit(user,request,draft,token) {
    const payload = {...request.payload, policy_version:request.version, expected_owner:user, analysis_token:token}
    return request.multipart ? createGrievanceWithEvidence(payload,
      {images:draft.evidenceImageFiles,video:draft.selectedVideo?.file},{idempotencyKey:request.key})
      : createGrievance(payload,request.key)
  }
}
