import { useState } from 'react'
import { apiGet } from '../services/apiClient'
import type { Grievance } from '../services/grievanceService'
import { EvidenceReview } from './extensions/EvidenceReview'
import type { EffectivePolicy, VerificationResult } from './extensions/types'

export function FieldReview({record}:{record:Grievance}) {
  const [review,setReview] = useState<{policy:EffectivePolicy;result?:VerificationResult}>()
  const [message,setMessage] = useState('')
  return <section>
    <button type="button" disabled={message.startsWith('Checking')} onClick={async () => {
      setReview(undefined)
      setMessage('Checking evidence…')
      try {
        setReview(await apiGet('/api/v1/grievances/'+encodeURIComponent(record.grievance_id)+'/field-review'))
        setMessage('')
      } catch { setMessage('Review unavailable. Ask an authorized officer to check the evidence.') }
    }}>{message.startsWith('Review unavailable') ? 'Retry' : 'Review first evidence pair'}</button>
    <p role="status">{message}</p>
    {review && <EvidenceReview record={record} {...review}/>}
  </section>
}
