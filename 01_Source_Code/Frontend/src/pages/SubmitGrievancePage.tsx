import { IdentityBadge, IdentityChoice } from '../components/IdentityProtection'
import { ThemedSelect } from '../components/ThemedSelect'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useLanguage } from '../contexts/LanguageContext'
import { useOptionalAuth } from '../contexts/AuthContext'
import { ContinuityGateway, enqueue, loadReport, retry, saveDraft, type Answers, type Draft, type Gateway, type Policy } from '../continuity/recovery'
import { clearReceipt, loadReceipt, saveReceipt, type Receipt } from '../continuity/receipt'
import { PendingStatus } from '../continuity/status'
import { setPending, useContinuity } from '../continuity/store'
import type { IssuePin } from "../services/gisService"
import { lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Button,
  Card,
  Container,
  Footer,
  Navbar,
  VoiceInputButton,
} from '../components'
import { EvidenceUploadInput } from '../components/EvidenceUploadInput'
import { EvidenceIntegrityBadge } from '../components/EvidenceIntegrityBadge'
import { LinkedIncidentCard } from '../components/LinkedIncidentCard'
import { INTAKE_COPY, LANGUAGE_OPTIONS } from '../data/intakeCopy'
import { useReferenceData } from '../hooks/useReferenceData'
import { TRANSLATIONS, type TranslationKey, type UiLanguage } from '../i18n/translations'
import {
  analyzeComplaintWithAI,
  checkNearbyForReview,
  type NearbyIncidentSuggestion,
  type IntakeAnalyzeResponse,
} from '../services/aiIntakeService'
import type { SelectedVideoEvidence } from '../services/evidenceMedia'
import {
  createGrievance,
  createGrievanceWithEvidence,
  type EvidenceCaptureSource,
  type GrievanceAttachment,
  type GrievanceLanguage,
} from '../services/grievanceService'
import {
  createOriginalImageAttachment,
  MAX_LEGACY_IMAGE_BYTES,
} from '../services/imageAttachment'
import { fetchHealthStatus } from '../services/healthService'
import type { CategoryReference } from '../services/referenceService'
import { appendTranscript, type TranscribeResponse } from '../services/transcriptionService'

type IntakeStep = 1 | 2 | 3

interface FormErrors {
  title?: string
  description?: string
  category?: string
  subcategory?: string
  district?: string
  taluka?: string
  locality?: string
  confirmed?: string
}

const UI_LANGUAGE: Record<GrievanceLanguage, UiLanguage> = { English: 'en', Marathi: 'mr', Hindi: 'hi' }
const INTAKE_LANGUAGE: Record<UiLanguage, GrievanceLanguage> = { en: 'English', mr: 'Marathi', hi: 'Hindi' }

const IssueLocationPicker = lazy(() => import('../components/IssueLocationPicker'))

export function SubmitGrievancePage({ embedded = false }: { embedded?: boolean }) {
  const gateway = useContext(ContinuityGateway)
  const auth = useOptionalAuth()
  const owner = auth?.user?.role === 'citizen' ? auth.user.user_id : ''
  const receiptOwner = auth?.status === 'loading' ? '' : auth?.user?.user_id ?? 'guest'
  return (
    <SubmitForm key={receiptOwner} embedded={embedded} owner={owner}
      receiptOwner={receiptOwner} gateway={owner ? gateway : null} />
  )
}

function SubmitForm({ embedded, owner, receiptOwner, gateway }: {
  embedded: boolean
  owner: string
  receiptOwner: string
  gateway: Gateway | null
}) {
  const navigate = useNavigate()
  const referenceData = useReferenceData()

  const [step, setStep] = useState<IntakeStep>(1)
  const { language: uiLang, setLanguage: setUiLanguage } = useLanguage()
  const language = INTAKE_LANGUAGE[uiLang]
  const copy = INTAKE_COPY[language]
  const steps = [
    { step: 1, label: copy.detailsStep },
    { step: 2, label: copy.categoryStep },
    { step: 3, label: copy.confirmStep },
  ]
  const [naturalComplaint, setNaturalComplaint] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [attachments, setAttachments] = useState<GrievanceAttachment[]>([])
  const [evidenceImageFiles, setEvidenceImageFiles] = useState<File[]>([])
  const [evidenceCaptureSources, setEvidenceCaptureSources] = useState<EvidenceCaptureSource[]>([])
  const [evidencePrecheckBlocked, setEvidencePrecheckBlocked] = useState(false)
  const [selectedVideo, setSelectedVideo] = useState<SelectedVideoEvidence | null>(null)
  const [evidenceStorageEnabled, setEvidenceStorageEnabled] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [originalText, setOriginalText] = useState<string | null>(null)
  const [selectedCategoryName, setSelectedCategoryName] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [district, setDistrict] = useState('')
  const [taluka, setTaluka] = useState('')
  const [issuePin, setIssuePin] = useState<IssuePin>()
  const [picking, setPicking] = useState(false)
  const clearPin = () => { setIssuePin(undefined); setPicking(false) }
  const [locality, setLocality] = useState('')
  const [identityProtected, setIdentityProtected] = useState(false)
  const [confirmed, setConfirmed] = useState(false)

  // AI-assisted intake state (in-memory only)
  const [analyzing, setAnalyzing] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [aiAnalysis, setAiAnalysis] = useState<IntakeAnalyzeResponse | null>(null)
  const [analysisToken, setAnalysisToken] = useState<string | null>(null)
  const [clarificationAnswers, setClarificationAnswers] = useState<Record<number, string>>({})
  const [followChoice, setFollowChoice] = useState<'none' | 'follow' | 'file_anyway'>('none')
  const [followedClusterId, setFollowedClusterId] = useState<string | null>(null)

  const [errors, setErrors] = useState<FormErrors>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)
  const pendingSubmission = useRef<{ key: string; body: string; files: File[] } | null>(null)

  const [submittedGrievance, setSubmittedGrievance] = useState<Receipt | null>(() => loadReceipt(receiptOwner))
  const [copyFailed, setCopyFailed] = useState(false)
  const [copiedId, setCopiedId] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    fetchHealthStatus(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setEvidenceStorageEnabled(Boolean(res?.evidence_storage_enabled))
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  const [answers, setAnswers] = useState<Answers>({})
  const [policy, setPolicy] = useState<Policy | null>(null)
  const [policyAttempt, setPolicyAttempt] = useState(0)
  const [checking, setChecking] = useState(false)
  const [ready, setReady] = useState(!gateway)
  const [notice, setNotice] = useState('')
  const { pending } = useContinuity()
  const draft = useMemo<Draft>(() => {
    const video = selectedVideo && { ...selectedVideo, previewUrl: undefined }
    return {
      identityProtected, step, language, naturalComplaint, originalText, title, description, selectedCategoryName,
      selectedCategoryId, district, taluka, locality, issuePin, attachments, evidenceImageFiles, evidenceCaptureSources,
      selectedVideo: video, answers_json: answers, followChoice, followedClusterId,
    }
  }, [identityProtected, step, language, naturalComplaint, originalText, title, description, selectedCategoryName,
      selectedCategoryId, district, taluka, locality, issuePin, attachments, evidenceImageFiles, evidenceCaptureSources,
      selectedVideo, answers, followChoice, followedClusterId])

  useEffect(() => {
    if (!gateway) return
    let live = true
    let url: string | undefined
    loadReport(owner).then(saved => {
      if (!live) return
      setPending(Boolean(saved?.pending))
      if (saved && (saved.pending || !loadReceipt(receiptOwner))) {
        setSubmittedGrievance(null)
        const d = saved.draft
        setStep(d.step)
        setIdentityProtected(Boolean(d.identityProtected))
        setUiLanguage(UI_LANGUAGE[d.language])
        setNaturalComplaint(d.naturalComplaint)
        setOriginalText(d.originalText)
        setTitle(d.title)
        setDescription(d.description)
        setSelectedCategoryName(d.selectedCategoryName)
        setSelectedCategoryId(d.selectedCategoryId)
        setDistrict(d.district)
        setTaluka(d.taluka)
        setLocality(d.locality)
        setIssuePin(d.issuePin)
        setAttachments(d.attachments)
        setEvidenceImageFiles(d.evidenceImageFiles)
        setEvidenceCaptureSources(
          d.evidenceCaptureSources ?? d.evidenceImageFiles.map(() => 'gallery_upload'),
        )
        setFollowChoice(d.followChoice)
        setFollowedClusterId(d.followedClusterId)
        setAnswers(d.answers_json)
        if (d.selectedVideo) {
          url = URL.createObjectURL(d.selectedVideo.file)
          setSelectedVideo({ ...d.selectedVideo, previewUrl: url })
        }
        setNotice('Restored your report on this device.')
      }
      setReady(true)
    }).catch(() => {
      if (!live) return
      if (loadReceipt(receiptOwner)) setReady(true)
      setNotice('Cannot access saved reports. Enable browser storage and reload.')
    })
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [gateway, owner, receiptOwner, setUiLanguage])

  useEffect(() => {
    if (!gateway || !ready || submittedGrievance || pending || submitting) return
    void saveDraft(owner, draft).catch(() => setNotice('Draft could not be saved on this device.'))
  }, [draft, gateway, owner, ready, submittedGrievance, pending, submitting])

  useEffect(() => {
    if (!gateway || !ready || step !== 3 || pending || submittedGrievance) return
    let live = true
    let request = 0
    const refresh = () => {
      const sequence = ++request
      setChecking(true)
      setConfirmed(false)
      gateway.policy(draft).then(result => {
        if (live && sequence === request) {
          setChecking(false)
          setPolicy(result)
          setNotice('')
        }
      }).catch(() => {
        if (live && sequence === request) {
          setChecking(false)
          setPolicy(null)
          setNotice('Reconnect to check the current policy before confirming.')
        }
      })
    }
    refresh()
    window.addEventListener('online', refresh)
    return () => { live = false; window.removeEventListener('online', refresh) }
  }, [gateway, draft, ready, step, pending, submittedGrievance, policyAttempt])

  const resume = useCallback(async (token?: string) => {
    if (!gateway) return
    try {
      const receipt = await retry(owner, gateway, token)
      if (!receipt) {
        setNotice(navigator.onLine ? 'Submission is still pending. Retry to check the same reference.' : 'Saved offline. Reconnect to resume this submission.')
      } else {
        saveReceipt(owner, receipt)
        setSubmittedGrievance(receipt)
        setPending(false)
        setNotice('')
      }
    } catch {
      const saved = await loadReport(owner).catch(() => null)
      if (saved === null) {
        setNotice('Cannot access saved reports. Check browser storage and retry.')
      } else if (!saved?.pending) {
        setPending(false)
        setConfirmed(false)
        setNotice('Review the latest policy and confirm again.')
      } else setNotice('Could not confirm submission. Retry with the same reference.')
    }
  }, [gateway, owner])

  useEffect(() => {
    if (!gateway || !ready || !pending || submitting) return
    const reconnect = () => { void resume() }
    reconnect()
    window.addEventListener('online', reconnect)
    return () => window.removeEventListener('online', reconnect)
  }, [gateway, resume, ready, pending, submitting])

  const translate = (key: TranslationKey): string => TRANSLATIONS[uiLang][key]

  const [reviewMatch, setReviewMatch] = useState<NearbyIncidentSuggestion | null>(null)
  const [checkingNearby, setCheckingNearby] = useState(false)
  const reviewRequest = useRef<AbortController | null>(null)
  const reviewAfterChoice = useRef(false)
  const dismissedMatch = useRef(false)
  const nearby = step === 1 ? aiAnalysis?.nearby_incident : reviewMatch
  const cancelReviewCheck = () => {
    reviewRequest.current?.abort()
    reviewRequest.current = null
    setCheckingNearby(false)
  }
  useEffect(() => () => reviewRequest.current?.abort(), [])
  const analysisRequest = useRef<AbortController | null>(null)
  useEffect(() => () => analysisRequest.current?.abort(), [])
  const invalidateStaleNearbySuggestion = () => {
    dismissedMatch.current = false
    cancelReviewCheck()
    setReviewMatch(null)
    analysisRequest.current?.abort()
    setAnalyzing(false)
    setFollowChoice('none')
    setFollowedClusterId(null)
    setAiAnalysis((prev) =>
      prev && prev.nearby_incident ? { ...prev, nearby_incident: null } : prev,
    )
  }

  const categoryNames = useMemo(() => {
    const unique = new Set<string>()
    for (const item of referenceData.categories) {
      unique.add(item.category)
    }
    return Array.from(unique)
  }, [referenceData.categories])

  const subcategoriesForSelected = useMemo(() => {
    if (!selectedCategoryName) return []
    return referenceData.categories.filter((item) => item.category === selectedCategoryName)
  }, [referenceData.categories, selectedCategoryName])

  const selectedCategoryRecord: CategoryReference | undefined = useMemo(() => {
    return referenceData.categories.find((item) => item.category_id === selectedCategoryId)
  }, [referenceData.categories, selectedCategoryId])

  const resolvedDepartment = useMemo(() => {
    if (!selectedCategoryRecord) return null
    const matched = referenceData.departments.find(
      (dept) => dept.department_id === selectedCategoryRecord.responsible_department_id,
    )
    return {
      department_id: selectedCategoryRecord.responsible_department_id,
      department_name: matched?.department_name ?? selectedCategoryRecord.responsible_department,
      service_scope: matched?.service_scope ?? null,
    }
  }, [referenceData.departments, selectedCategoryRecord])

  const invalidateStalePolicyForCategory = (nextCategoryId: string) => {
    clearPin()
    invalidateStaleNearbySuggestion()
    if (!aiAnalysis) return
    const analyzedCategoryId = aiAnalysis.extracted_fields.category_id ?? ''
    if (nextCategoryId !== analyzedCategoryId) {
      setAnalysisToken(null)
      setAiAnalysis((prev) =>
        prev
          ? {
              ...prev,
              policy_evaluation: undefined,
              routing_decision: null,
              recommended_status: null,
              analysis_token: null,
              nearby_incident: null,
            }
          : null,
      )
    }
  }

  const allowPin = !identityProtected && !policy?.sensitive && !policy?.identity_hiding &&
    !aiAnalysis?.identity_hiding_required && !aiAnalysis?.is_sensitive_category &&
    selectedCategoryRecord?.sensitive === false && selectedCategoryRecord.identity_hiding === false

  const handleCategoryChange = (newCategoryName: string) => {
    setSelectedCategoryName(newCategoryName)
    const matching = referenceData.categories.filter((c) => c.category === newCategoryName)
    const nextCategoryId = matching.length === 1 ? matching[0].category_id : ''
    setSelectedCategoryId(nextCategoryId)
    invalidateStalePolicyForCategory(nextCategoryId)
    setErrors((prev) => ({ ...prev, category: undefined, subcategory: undefined }))
  }

  const handleAnalyzeWithAI = async () => {
    const sourceText = (naturalComplaint.trim() || description.trim()).trim()
    if (sourceText.length < 10) {
      setAiError(copy.aiMinimum)
      return
    }

    analysisRequest.current?.abort()
    const controller = new AbortController()
    analysisRequest.current = controller
    setAnalyzing(true)
    setAiError(null)

    try {
      const result = await analyzeComplaintWithAI({
        text: sourceText,
        language,
      }, controller.signal)
      if (controller.signal.aborted) return
      clearPin()
      setAiAnalysis(result)
      setAnalysisToken(result.analysis_token ?? null)
      setOriginalText(result.original_text)
      setClarificationAnswers({})
      setFollowChoice('none')
      setFollowedClusterId(null)

      // Populate editable draft fields from AI suggestions
      setTitle(result.extracted_fields.title || '')
      setDescription(result.extracted_fields.description || result.original_text)

      if (result.extracted_fields.category && result.extracted_fields.category_id) {
        setSelectedCategoryName(result.extracted_fields.category)
        setSelectedCategoryId(result.extracted_fields.category_id)
      }
      if (result.extracted_fields.location.district) {
        setDistrict(result.extracted_fields.location.district)
      }
      if (result.extracted_fields.location.taluka) {
        setTaluka(result.extracted_fields.location.taluka)
      }
      if (result.extracted_fields.location.village_or_city) {
        setLocality(result.extracted_fields.location.village_or_city)
      }
      setErrors({})
    } catch (err: unknown) {
      if (controller.signal.aborted) return
      setAiError(err instanceof Error && /^(AI service is temporarily unavailable|Your input does not describe a civic grievance)[^.]*\./.test(err.message)
        ? err.message.split('.')[0] + '.' : copy.aiUnavailable)
      setAiAnalysis(null)
      setOriginalText(sourceText)
      if (!description.trim()) {
        setDescription(sourceText)
      }
    } finally {
      if (!controller.signal.aborted) setAnalyzing(false)
    }
  }

  const handleVoiceTranscript = (result: TranscribeResponse) => {
    // Dictation only fills the editable draft; nothing is analyzed or submitted automatically.
    invalidateStaleNearbySuggestion()
    setNaturalComplaint((prev) => appendTranscript(prev, result.transcript))
    if (result.detected_language) {
      setUiLanguage(UI_LANGUAGE[result.detected_language])
    }
    setAiError(null)
  }

  const handleRejectAISuggestions = () => {
    const preserved = originalText ?? (naturalComplaint.trim() || description.trim())
    setAiAnalysis(null)
    setAnalysisToken(null)
    setClarificationAnswers({})
    setFollowChoice('none')
    setFollowedClusterId(null)
    setTitle('')
    setDescription(preserved)
    setSelectedCategoryName('')
    setSelectedCategoryId('')
    setDistrict('')
    setTaluka('')
    setLocality('')
    clearPin()
  }

  const handleApplyClarificationsToDescription = () => {
    const entries = Object.entries(clarificationAnswers)
      .filter(([, ans]) => ans.trim().length > 0)
      .map(([idx, ans]) => {
        const question = aiAnalysis?.clarification_questions[Number(idx)] ?? 'Clarification'
        return `${question} ${ans.trim()}`
      })
    if (entries.length === 0) return

    const baseDesc = description.trim()
    const addition = entries.join('\n')
    if (!baseDesc.includes(addition)) {
      setDescription(`${baseDesc}\n\nAdditional context:\n${addition}`.trim())
    }
  }

  const validateStep1 = (): boolean => {
    const nextErrors: FormErrors = {}
    const trimmedTitle = title.trim()
    const trimmedDesc = description.trim()

    if (trimmedTitle.length < 3) {
      nextErrors.title = copy.titleRequired
    } else if (trimmedTitle.length > 240) {
      nextErrors.title = 'Complaint title must not exceed 240 characters.'
    }

    if (trimmedDesc.length < 10) {
      nextErrors.description = copy.descriptionRequired
    } else if (trimmedDesc.length > 5000) {
      nextErrors.description = 'Description must not exceed 5000 characters.'
    }

    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const validateStep2 = (): boolean => {
    const nextErrors: FormErrors = {}
    if (!selectedCategoryName) {
      nextErrors.category = copy.categoryRequired
    }
    if (!selectedCategoryId || !selectedCategoryRecord) {
      nextErrors.subcategory = copy.subcategoryRequired
    }
    if (!district.trim()) {
      nextErrors.district = copy.districtRequired
    }
    if (!taluka.trim()) {
      nextErrors.taluka = copy.talukaRequired
    }
    if (!locality.trim()) {
      nextErrors.locality = copy.localityRequired
    }

    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const handleNextToStep2 = () => {
    if (evidencePrecheckBlocked) return
    if (validateStep1()) {
      handleApplyClarificationsToDescription()
      analysisRequest.current?.abort()
      setAnalyzing(false)
      setStep(2)
    }
  }

  const dismissNearby = () => {
    invalidateStaleNearbySuggestion()
    dismissedMatch.current = step === 2
  }

  const checkLocation = async (review: boolean) => {
    if (reviewRequest.current) return
    if (!owner || dismissedMatch.current || !allowPin || followChoice !== 'none' || !navigator.onLine ||
        !district.trim() || !taluka.trim() || !locality.trim()) {
      if (review) setStep(3)
      return
    }
    const controller = new AbortController()
    reviewRequest.current = controller
    setCheckingNearby(true)
    try {
      const suggestion = await checkNearbyForReview({
        title: title.trim(), description: description.trim(), category_id: selectedCategoryId,
        location: { district: district.trim(), taluka: taluka.trim(), village_or_city: locality.trim() },
      }, controller.signal)
      if (controller.signal.aborted) return
      if (suggestion) {
        reviewAfterChoice.current = review
        setReviewMatch(suggestion)
        return
      }
    } catch {
      // Advisory matching must never prevent an independent submission.
    } finally {
      if (reviewRequest.current === controller) {
        reviewRequest.current = null
        setCheckingNearby(false)
      }
    }
    if (!controller.signal.aborted && review) setStep(3)
  }

  const handleNextToStep3 = () => {
    if (validateStep2()) void checkLocation(true)
  }

  const chooseNearby = (choice: 'follow' | 'file_anyway') => {
    setFollowChoice(choice)
    setFollowedClusterId(choice === 'follow' ? nearby?.cluster_id ?? null : null)
    if (step === 2 && reviewAfterChoice.current) setStep(3)
  }

  const handleFinalSubmit = async () => {
    if (submittingRef.current) return
    if (!validateStep1() || !validateStep2()) return

    if (!confirmed) {
      setErrors({ confirmed: copy.confirmRequired })
      return
    }
    if (!selectedCategoryRecord || !resolvedDepartment) {
      setSubmitError('Please select a valid category before submitting.')
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    setSubmitError(null)
    setUploadProgress(null)
    setErrors({})

    try {
      const validAnalysisToken =
        analysisToken &&
        aiAnalysis?.extracted_fields.category_id === selectedCategoryRecord.category_id
          ? analysisToken
          : undefined
      const basePayload = {
        ...(allowPin && issuePin ? { issue_pin: issuePin } : {}),
        ...(identityProtected ? { identity_protected: true } : {}),
        title: title.trim(),
        description: description.trim(),
        complaint_text: originalText ?? description.trim(),
        language,
        category_id: selectedCategoryRecord.category_id,
        category: selectedCategoryRecord.category,
        subcategory: selectedCategoryRecord.subcategory,
        department_id: resolvedDepartment.department_id,
        assigned_department: resolvedDepartment.department_name,
        ...(validAnalysisToken ? { analysis_token: validAnalysisToken } : {}),
        ...(followChoice === 'file_anyway' ? { file_independently: true } : {}),
        ...(followChoice === 'follow' && followedClusterId
          ? { follow_cluster_id: followedClusterId }
          : {}),
        location: {
          district: district.trim(),
          taluka: taluka.trim(),
          village_or_city: locality.trim(),
        },
      }
      const useMultipart =
        selectedVideo !== null ||
        (evidenceStorageEnabled && evidenceImageFiles.length > 0) ||
        evidenceImageFiles.some((file) => file.size > MAX_LEGACY_IMAGE_BYTES)
      const submissionAttachments = !useMultipart && attachments.length
        ? await Promise.all(
            attachments.map((attachment, index) => {
              const file = evidenceImageFiles[index]
              return file ? createOriginalImageAttachment(file, attachment) : attachment
            }),
          )
        : attachments
      if (gateway) {
        if (checking || !policy || policy.missing_fields.length || policy.invalid_fields.length) {
          setSubmitError('Complete the current policy questions first.')
          return
        }
        const multipart = useMultipart
        const token = await enqueue(owner, draft, {
          ...basePayload, department_id: policy.department_id, assigned_department: policy.assigned_department,
          ...(!multipart && submissionAttachments.length ? { attachments: submissionAttachments } : {}),
        }, policy.version, multipart)
        setPending(true)
        await resume(token)
        return
      }
      const payload = !useMultipart && submissionAttachments.length
        ? { ...basePayload, attachments: submissionAttachments }
        : basePayload
      const body = JSON.stringify(payload)
      const files = useMultipart ? [...evidenceImageFiles, ...(selectedVideo ? [selectedVideo.file] : [])] : []
      // Only retry an unchanged confirmed draft. File instances are immutable.
      const previous = pendingSubmission.current
      const sameDraft = previous && previous.body === body &&
        previous.files.length === files.length && files.every((file, i) => file === previous.files[i])
      const idempotencyKey = sameDraft ? previous.key : crypto.randomUUID()
      pendingSubmission.current = { key: idempotencyKey, body, files }
      const created = useMultipart
        ? await createGrievanceWithEvidence(
            payload,
            {
              images: evidenceImageFiles,
              video: selectedVideo?.file ?? null,
              captureSources: evidenceCaptureSources,
            },
            { idempotencyKey, onProgress: (pct) => setUploadProgress(pct) },
          )
        : await createGrievance(payload, idempotencyKey)
      pendingSubmission.current = null
      saveReceipt(receiptOwner, created, identityProtected)
      setSubmittedGrievance(created)
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to submit your grievance right now. Please try again.'
      setSubmitError(message)
    } finally {
      submittingRef.current = false
      setSubmitting(false)
      setUploadProgress(null)
    }
  }

  const handleCopyGrievanceId = async () => {
    if (!submittedGrievance) return
    try {
      await navigator.clipboard.writeText(submittedGrievance.grievance_id)
      setCopyFailed(false)
      setCopiedId(true)
      setTimeout(() => setCopiedId(false), 2500)
    } catch {
      setCopyFailed(true)
    }
  }

  const handleResetForNew = () => {
    clearReceipt()
    setCopyFailed(false)
    setIdentityProtected(false)
    pendingSubmission.current = null
    dismissedMatch.current = false
    setReviewMatch(null)
    setStep(1)
    setNaturalComplaint('')
    setTitle('')
    setDescription('')
    setAttachments([])
    setEvidenceImageFiles([])
    setEvidenceCaptureSources([])
    if (selectedVideo?.previewUrl) {
      try {
        URL.revokeObjectURL(selectedVideo.previewUrl)
      } catch {
        // Ignore
      }
    }
    setSelectedVideo(null)
    setUploadProgress(null)
    setOriginalText(null)
    setAiAnalysis(null)
    setAnalysisToken(null)
    setAiError(null)
    setClarificationAnswers({})
    setFollowChoice('none')
    setFollowedClusterId(null)
    setSelectedCategoryName('')
    setSelectedCategoryId('')
    setDistrict('')
    setTaluka('')
    setLocality('')
    clearPin()
    setConfirmed(false)
    setErrors({})
    setSubmitError(null)
    setAnswers({})
    setPolicy(null)
    setSubmittedGrievance(null)
    setCopiedId(false)
  }

  const innerContent = (
    <div className="mx-auto" style={{ maxWidth: embedded ? '920px' : '860px' }}>
      {gateway && notice && <p role="status">{notice}
        {ready && step === 3 && !pending && !checking && !policy && !submittedGrievance &&
          <button type="button" className="ml-2 underline" onClick={() => setPolicyAttempt(n => n + 1)}>Retry</button>}
        {!ready && <button type="button" className="ml-2 underline" onClick={() => window.location.reload()}>Retry</button>}
      </p>}
      {gateway && !ready ? <p>Waiting for local storage...</p> : gateway && pending ? (
        <Card surface="canvas">
          <PendingStatus />
          <Button variant="secondary" disabled={submitting} onClick={() => void resume()}>{notice.includes('Retry') ? 'Retry' : copy.checkSubmission}</Button>
        </Card>
      ) : submittedGrievance ? (
              /* Submission Confirmation View */
              <Card surface="canvas" style={{ borderRadius: 'var(--radius-md)', padding: 'var(--space-xxl)' }}>
                <div className="flex flex-col gap-6">
                  <div className="flex items-start gap-3">
                    <CheckCircle2
                      size={28}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      style={{ color: 'var(--color-primary)', flexShrink: 0, marginTop: '2px' }}
                    />
                    <div>
                      <h1 className="type-heading-xl">{copy.submitted}</h1>
                      <p className="type-body-md m-0 mt-2" style={{ color: 'var(--color-muted)' }}>
                        {copy.received}{' '}
                        <strong style={{ color: 'var(--color-ink)' }}>
                          {translate(`status.${submittedGrievance.status}`)} {submittedGrievance.identity_protected && <IdentityBadge lang={uiLang} />}
                        </strong>
                        . {copy.keepID}
                      </p>
                    </div>
                  </div>

                  {/* Tracking ID Highlight Box */}
                  <div
                    className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between p-5"
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      border: '1px solid var(--color-hairline)',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    <div>
                      <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                        {copy.trackingID}
                      </p>
                      <p
                        className="type-heading-lg m-0 mt-1"
                        style={{ color: 'var(--color-ink)', fontWeight: 600 }}
                      >
                        {submittedGrievance.grievance_id}
                      </p>
                    </div>

                    <Button variant="secondary" onClick={handleCopyGrievanceId}>
                      {copiedId ? (
                        <>
                          <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                          {copy.copied}
                        </>
                      ) : (
                        <>
                          <Copy size={16} strokeWidth={1.75} aria-hidden="true" />
                          {copy.copyID}
                        </>
                      )}
                    </Button>
                  </div>

                  {copyFailed && <p role="status">Clipboard unavailable. Select and copy the tracking ID above.</p>}
                  {/* Summary Details */}
                  <dl
                    className="m-0 grid grid-cols-1 gap-4 pt-4 sm:grid-cols-2"
                    style={{ borderTop: '1px solid var(--color-hairline)' }}
                  >
                    <div className="sm:col-span-2">
                      <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                        {copy.reviewTitle}
                      </dt>
                      <dd className="type-body-md m-0 mt-1" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                        {submittedGrievance.title || copy.protectedTitle}
                      </dd>
                    </div>
                    <div>
                      <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                        {copy.selectedLanguage}
                      </dt>
                      <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                        {LANGUAGE_OPTIONS.find(opt => opt.value === submittedGrievance.language)?.nativeLabel}
                      </dd>
                    </div>
                    <div>
                      <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                        {copy.responsibleDept}
                      </dt>
                      <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                        <span>{submittedGrievance.assigned_department || copy.pendingRouting}</span> <code className="ml-1 tabular-nums">{submittedGrievance.department_id}</code>
                        <p className="mt-2">If you miss a resolution request, reminders follow. Silence never closes your complaint as resolved. Dispute a proposed fix to reopen it under the same ID.</p>
                      </dd>
                    </div>
                    <div>
                      <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                        {copy.submissionDate}
                      </dt>
                      <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                        {new Date(
                          submittedGrievance.submission_date ?? submittedGrievance.created_at,
                        ).toLocaleString()}
                      </dd>
                    </div>
                    <div>
                      <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                        {copy.categoryLabel}
                      </dt>
                      <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                        {submittedGrievance.category || copy.protectedTitle}
                        {submittedGrievance.subcategory
                          ? ` — ${submittedGrievance.subcategory}`
                          : ''}
                      </dd>
                    </div>
                  </dl>

                  {(submittedGrievance.complaint_evidence?.some((item) => item.integrity_report) ||
                    submittedGrievance.attachments?.some((item) => item.integrity_report)) && (
                    <section aria-label="Uploaded evidence integrity" className="flex flex-col gap-2">
                      <h2 className="type-heading-sm m-0">{copy.integrityHeading}</h2>
                      {submittedGrievance.attachments?.map((item) =>
                        item.integrity_report ? (
                          <EvidenceIntegrityBadge
                            key={item.id}
                            report={item.integrity_report}
                          />
                        ) : null,
                      )}
                      {submittedGrievance.complaint_evidence?.map((item) =>
                        item.integrity_report ? (
                          <EvidenceIntegrityBadge
                            key={item.evidence_id}
                            report={item.integrity_report}
                          />
                        ) : null,
                      )}
                    </section>
                  )}

                  {/* Next Steps */}
                  {submittedGrievance.follow_cluster_status === 'linked' &&
                    submittedGrievance.linked_incident && (
                      <div className="flex flex-col gap-3">
                        <p
                          role="status"
                          className="type-body-sm m-0"
                          style={{ color: 'var(--color-primary)', fontWeight: 600 }}
                        >
                          {translate('nearby.linkedSuccess')}
                        </p>
                        <LinkedIncidentCard incident={submittedGrievance.linked_incident} />
                      </div>
                    )}

                  {submittedGrievance.follow_cluster_status === 'failed' &&
                    submittedGrievance.follow_cluster_message && (
                      <div
                        role="status"
                        className="flex items-start gap-2.5 p-4"
                        style={{
                          backgroundColor: 'var(--color-surface)',
                          border: '1px solid var(--color-primary)',
                          borderRadius: 'var(--radius-xs)',
                        }}
                      >
                        <AlertCircle
                          size={18}
                          strokeWidth={1.75}
                          aria-hidden="true"
                          style={{ color: 'var(--color-primary)', marginTop: '2px', flexShrink: 0 }}
                        />
                        <p className="type-body-xs m-0" style={{ color: 'var(--color-ink)' }}>
                          {submittedGrievance.follow_cluster_message}
                        </p>
                      </div>
                    )}

                  <div
                    className="p-4"
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      borderRadius: 'var(--radius-xs)',
                    }}
                  >
                    <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                      {copy.nextHeading}
                    </p>
                    <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                      {copy.nextHint}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <Button variant="primary" onClick={() => navigate('/')}>
                      {copy.home}
                    </Button>
                    <Button variant="secondary" onClick={handleResetForNew}>
                      {copy.another}
                    </Button>
                  </div>
                </div>
              </Card>
            ) : (
              /* Multi-Step Citizen Intake Form */
              <div className="flex flex-col gap-6">
                {/* Page Heading */}
                <div>
                  <h1 className="type-heading-xl">{copy.pageTitle}</h1>
                  <p className="type-body-md m-0 mt-2" style={{ color: 'var(--color-muted)' }}>
                    {copy.pageSubtitle}
                  </p>
                </div>

                {/* Privacy Notice */}
                <div
                  className="flex items-start gap-3 px-4 py-3"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    border: '1px solid var(--color-hairline)',
                    borderRadius: 'var(--radius-xs)',
                  }}
                >
                  <Lock
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    style={{ color: 'var(--color-primary)', marginTop: '3px', flexShrink: 0 }}
                  />
                  <p className="type-body-xs m-0" style={{ color: 'var(--color-body)' }}>
                    {copy.privacyNotice}
                  </p>
                </div>

                {/* Step Progress Indicator */}
                <nav aria-label={copy.stepsLabel}>
                  <ol className="m-0 grid grid-cols-1 gap-2 p-0 list-none sm:grid-cols-3">
                    {steps.map((item) => {
                      const isCurrent = step === item.step
                      const isCompleted = step > item.step
                      return (
                        <li
                          key={item.step}
                          aria-current={isCurrent ? 'step' : undefined}
                          className="flex items-center gap-2.5 px-4 py-3"
                          style={{
                            borderRadius: 'var(--radius-xs)',
                            backgroundColor: isCurrent
                              ? 'var(--color-canvas)'
                              : 'var(--color-surface)',
                            border: isCurrent
                              ? '1px solid var(--color-primary)'
                              : '1px solid var(--color-hairline)',
                          }}
                        >
                          <span
                            className="flex items-center justify-center type-body-xs shrink-0"
                            style={{
                              width: '24px',
                              height: '24px',
                              borderRadius: 'var(--radius-full)',
                              backgroundColor:
                                isCurrent || isCompleted
                                  ? 'var(--color-primary)'
                                  : 'var(--color-canvas)',
                              color:
                                isCurrent || isCompleted
                                  ? 'var(--color-on-primary)'
                                  : 'var(--color-muted)',
                              border:
                                isCurrent || isCompleted
                                  ? '1px solid var(--color-primary)'
                                  : '1px solid var(--color-hairline)',
                              fontWeight: 600,
                            }}
                          >
                            {isCompleted ? <Check size={13} strokeWidth={2.25} /> : item.step}
                          </span>
                          <span
                            className="type-body-xs"
                            style={{
                              color: isCurrent ? 'var(--color-ink)' : 'var(--color-muted)',
                              fontWeight: isCurrent ? 600 : 500,
                            }}
                          >
                            {item.label}
                          </span>
                        </li>
                      )
                    })}
                  </ol>
                </nav>

                {/* Form Card */}
                <Card surface="canvas" style={{ borderRadius: 'var(--radius-md)', padding: 'var(--space-xl)' }}>
                  {nearby && step !== 3 && !identityProtected && (
                    followChoice !== 'none' ? (
                      <div className="flex flex-wrap items-center gap-3" role="status">
                        {translate(followChoice === 'follow' ? 'nearby.followingBadge' : 'nearby.filingAnywayBadge')}
                        <Button type="button" variant="secondary" onClick={() => {
                          setFollowChoice('none')
                          setFollowedClusterId(null)
                        }}>{translate('nearby.clearBtn')}</Button>
                      </div>
                    ) : (
                      <dialog
                        ref={node => {
                          if (node && !node.open) {
                            if (node.showModal) node.showModal()
                            else node.setAttribute('open', '')
                          }
                        }}
                        aria-labelledby="nearby-title" aria-describedby="nearby-description"
                        onCancel={dismissNearby}
                        className="m-auto w-[min(92vw,32rem)] max-h-[88dvh] overflow-auto rounded-xl p-5 shadow-xl backdrop:bg-black/50"
                        style={{ background: 'var(--color-surface)', color: 'var(--color-ink)' }}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <h2 id="nearby-title" className="text-xl font-bold">{translate('nearby.promptTitle')}</h2>
                          <button type="button" aria-label={translate('common.close')} className="min-w-11 min-h-11 text-2xl"
                            onClick={dismissNearby}>×</button>
                        </div>
                        <p id="nearby-description" className="my-3">{translate('nearby.promptBody')}</p>
                        <strong>{nearby.summary}</strong>
                        <dl className="my-4 grid grid-cols-2 gap-2 text-sm break-words">
                          <dt>{translate('nearby.categoryLabel')}</dt><dd>{nearby.category}</dd>
                          <dt>{translate('nearby.locationLabel')}</dt>
                          <dd>{step === 2 && locality.trim() + ', '}{nearby.taluka}, {nearby.district}</dd>
                          <dt>{translate('assignment.departmentLabel')}</dt><dd>{nearby.department}</dd>
                          <dt>{translate('nearby.statusLabel')}</dt><dd>{translate(nearby.status === 'active' ? 'nearby.active' : 'nearby.monitoring')}</dd>
                          <dt>{translate('nearby.reported')}</dt><dd>{nearby.reported_at &&
                            new Date(nearby.reported_at).toLocaleDateString(uiLang)}</dd>
                          <dt>{translate('nearby.affectedReports')}</dt><dd>{nearby.related_count}</dd>
                        </dl>
                        <div className="flex flex-col gap-3">
                          <Button type="button" variant="primary" onClick={() => chooseNearby('follow')}>
                            {translate(step === 2 ? 'nearby.joinBtn' : 'nearby.followBtn')}
                          </Button>
                          <Button type="button" variant="secondary" onClick={() => chooseNearby('file_anyway')}>
                            {translate('nearby.fileAnywayBtn')}
                          </Button>
                        </div>
                      </dialog>
                    )
                  )}
                  {(step === 1 || step === 3) && (
                    <IdentityChoice lang={uiLang} checked={identityProtected} onChange={value => { invalidateStaleNearbySuggestion(); clearPin(); setIdentityProtected(value) }}
                      locked={step === 3 && Boolean(policy?.sensitive || policy?.identity_hiding ||
                        selectedCategoryRecord?.sensitive || selectedCategoryRecord?.identity_hiding)} />
                  )}
                  {step === 1 && (
                    <div className="flex flex-col gap-6">
                      {/* Language Selection */}
                      <div>
                        <p
                          id="language-group-label"
                          className="type-body-sm m-0 mb-2"
                          style={{ color: 'var(--color-ink)', fontWeight: 600 }}
                        >
                          {copy.languageLabel}
                        </p>
                        <div
                          role="radiogroup"
                          aria-labelledby="language-group-label"
                          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
                        >
                          {LANGUAGE_OPTIONS.map((opt) => {
                            const selected = language === opt.value
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                onClick={() => { invalidateStaleNearbySuggestion(); setUiLanguage(UI_LANGUAGE[opt.value]) }}
                                className="flex flex-col items-start px-4 py-3 text-left cursor-pointer"
                                style={{
                                  minHeight: 'var(--target-min-height)',
                                  borderRadius: 'var(--radius-xs)',
                                  backgroundColor: selected
                                    ? 'var(--color-primary-soft)'
                                    : 'var(--color-surface)',
                                  border: selected
                                    ? '1px solid var(--color-primary)'
                                    : '1px solid var(--color-hairline)',
                                }}
                              >
                                <span
                                  className="type-body-md"
                                  style={{ color: 'var(--color-ink)', fontWeight: 600 }}
                                >
                                  {opt.nativeLabel}
                                </span>
                                <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                                  {opt.englishLabel}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      {/* AI-Assisted Natural Complaint Panel */}
                      <div
                        className="p-5 flex flex-col gap-4"
                        style={{
                          backgroundColor: 'var(--color-surface)',
                          border: '1px solid var(--color-hairline)',
                          borderRadius: 'var(--radius-sm)',
                        }}
                      >
                        <div className="flex items-start gap-2.5">
                          <Sparkles
                            size={18}
                            strokeWidth={1.75}
                            aria-hidden="true"
                            style={{ color: 'var(--color-primary)', marginTop: '2px', flexShrink: 0 }}
                          />
                          <div>
                            <h2 className="type-heading-sm">{copy.naturalHeading}</h2>
                            <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                              {copy.naturalHint}
                            </p>
                          </div>
                        </div>

                        <label className="flex flex-col gap-1.5">
                          <span className="type-body-xs" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                            {copy.statementLabel}
                          </span>
                          <textarea
                            rows={3}
                            value={naturalComplaint}
                            maxLength={5000}
                            onChange={(e) => {
                              setNaturalComplaint(e.target.value)
                              invalidateStaleNearbySuggestion()
                              if (aiError) setAiError(null)
                            }}
                            placeholder={copy.naturalComplaintPlaceholder}
                            className="px-3.5 py-2.5 type-body-sm"
                            style={{
                              borderRadius: 'var(--radius-xs)',
                              border: '1px solid var(--color-hairline)',
                              backgroundColor: 'var(--color-canvas)',
                              color: 'var(--color-ink)',
                              resize: 'vertical',
                            }}
                          />
                        </label>

                        <VoiceInputButton
                          language={language}
                          disabled={analyzing || identityProtected}
                          onTranscript={handleVoiceTranscript}
                        />

                        <div className="flex flex-wrap items-center gap-3">
                          <Button
                            variant="primary"
                            disabled={analyzing || identityProtected}
                            onClick={handleAnalyzeWithAI}
                          >
                            <Sparkles size={15} strokeWidth={1.75} aria-hidden="true" />
                            <span>
                              {analyzing ? copy.analyzing : copy.analyze}
                            </span>
                          </Button>
                          {aiAnalysis && (
                            <Button variant="secondary" onClick={handleRejectAISuggestions}>
                              <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />
                              {copy.rejectAI}
                            </Button>
                          )}
                        </div>

                        {/* Graceful AI Fallback Notice */}
                        {aiError && (
                          <div
                            role="alert"
                            className="flex items-start gap-2.5 p-3.5"
                            style={{
                              backgroundColor: 'var(--color-canvas)',
                              border: '1px solid var(--color-hairline)',
                              borderRadius: 'var(--radius-xs)',
                            }}
                          >
                            <AlertCircle
                              size={16}
                              strokeWidth={1.75}
                              aria-hidden="true"
                              style={{ color: 'var(--color-primary)', marginTop: '2px', flexShrink: 0 }}
                            />
                            <p className="type-body-xs m-0" style={{ color: 'var(--color-body)' }}>
                              {aiError} {copy.manualHint}
                              <button type="button" className="ml-2 underline" disabled={analyzing || identityProtected}
                                onClick={handleAnalyzeWithAI}>Retry</button>
                            </p>
                          </div>
                        )}

                        {/* AI Understanding Preview Card */}
                        {aiAnalysis && (
                          <div
                            className="p-4 flex flex-col gap-3"
                            style={{
                              backgroundColor: 'var(--color-canvas)',
                              border: '1px solid var(--color-primary)',
                              borderRadius: 'var(--radius-xs)',
                            }}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span
                                className="type-body-xs px-2.5 py-0.5"
                                style={{
                                  backgroundColor: 'var(--color-surface)',
                                  border: '1px solid var(--color-hairline)',
                                  borderRadius: 'var(--radius-full)',
                                  color: 'var(--color-primary)',
                                  fontWeight: 600,
                                }}
                              >
                                {copy.aiHeading}
                              </span>
                              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                                {copy.confidenceLabel} {translate(`priority.${aiAnalysis.confidence}`)}
                                {aiAnalysis.requires_human_review ? copy.reviewFlag : ''}
                              </span>
                            </div>

                            <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                              {aiAnalysis.summary}
                            </p>
                            <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                              {aiAnalysis.explanation}
                            </p>

                            {aiAnalysis.confidence === 'low' && (
                              <p className="type-body-xs m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                                {copy.lowConfidence}
                              </p>
                            )}

                            {aiAnalysis.is_sensitive_category && (
                              <p className="type-body-xs m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                                {copy.sensitiveWarning}
                              </p>
                            )}

                            {aiAnalysis.missing_information.length > 0 && (
                              <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                                {copy.missingLabel} {aiAnalysis.missing_information.join(', ')}
                              </p>
                            )}

                            {aiAnalysis.clarification_questions.length > 0 && (
                              <div
                                className="pt-3 flex flex-col gap-2.5"
                                style={{ borderTop: '1px solid var(--color-hairline)' }}
                              >
                                <p className="type-body-xs m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                                  {copy.questionsHeading}
                                </p>
                                {aiAnalysis.clarification_questions.map((question, idx) => (
                                  <label key={question} className="flex flex-col gap-1">
                                    <span className="type-body-xs" style={{ color: 'var(--color-body)' }}>
                                      {question}
                                    </span>
                                    <input
                                      type="text"
                                      value={clarificationAnswers[idx] ?? ''}
                                      onChange={(e) =>
                                        setClarificationAnswers((prev) => ({
                                          ...prev,
                                          [idx]: e.target.value,
                                        }))
                                      }
                                      placeholder={copy.optionalAnswer}
                                      className="px-3 py-1.5 type-body-xs"
                                      style={{
                                        minHeight: '36px',
                                        borderRadius: 'var(--radius-xs)',
                                        border: '1px solid var(--color-hairline)',
                                        backgroundColor: 'var(--color-surface)',
                                        color: 'var(--color-ink)',
                                      }}
                                    />
                                  </label>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                      </div>

                      {/* Editable Complaint Title */}
                      <label className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="type-body-sm" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                            {copy.titleLabel} *
                          </span>
                          <span className="type-body-xs" style={{ color: 'var(--color-faint)' }}>
                            {title.trim().length} / 240
                          </span>
                        </div>
                        <input
                          type="text"
                          value={title}
                          maxLength={240}
                          onChange={(e) => {
                            setTitle(e.target.value)
                            invalidateStaleNearbySuggestion()
                            if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }))
                          }}
                          placeholder={copy.titlePlaceholder}
                          aria-invalid={Boolean(errors.title)}
                          className="px-3.5 py-2.5 type-body-md"
                          style={{
                            minHeight: 'var(--target-min-height)',
                            borderRadius: 'var(--radius-xs)',
                            border: errors.title
                              ? '1px solid var(--color-primary)'
                              : '1px solid var(--color-hairline)',
                            backgroundColor: 'var(--color-canvas)',
                            color: 'var(--color-ink)',
                          }}
                        />
                        {errors.title && (
                          <span role="alert" className="type-body-xs" style={{ color: 'var(--color-primary)' }}>
                            {errors.title}
                          </span>
                        )}
                      </label>

                      {/* Editable Complaint Description */}
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="complaint-description"
                            className="type-body-sm"
                            style={{ color: 'var(--color-ink)', fontWeight: 600 }}
                          >
                            {copy.descriptionLabel} *
                          </label>
                          <span className="type-body-xs" style={{ color: 'var(--color-faint)' }}>
                            {description.trim().length} / 5000
                          </span>
                        </div>
                        <div
                          className={`rounded-[var(--radius-xs)] border focus-within:ring-2 focus-within:ring-[var(--color-primary)] ${
                            errors.description
                              ? 'border-[var(--color-primary)]'
                              : 'border-[var(--color-hairline)]'
                          }`}
                          style={{
                            backgroundColor: 'var(--color-canvas)',
                          }}
                        >
                          <textarea
                            id="complaint-description"
                            rows={5}
                            value={description}
                            maxLength={5000}
                            onChange={(e) => {
                              setDescription(e.target.value)
                              invalidateStaleNearbySuggestion()
                              if (errors.description) {
                                setErrors((prev) => ({ ...prev, description: undefined }))
                              }
                            }}
                            placeholder={copy.descriptionPlaceholder}
                            aria-invalid={Boolean(errors.description)}
                            aria-describedby={errors.description ? 'description-error' : undefined}
                            className="w-full border-0 bg-transparent px-3.5 py-3 type-body-md outline-none focus:outline-none focus:ring-0"
                            style={{
                              color: 'var(--color-ink)',
                              resize: 'vertical',
                            }}
                          />
                          <div
                            className="border-t"
                            style={{ borderColor: 'var(--color-hairline)' }}
                          >
                            <EvidenceUploadInput
                              attachments={attachments}
                              imageFiles={evidenceImageFiles}
                              captureSources={evidenceCaptureSources}
                              video={selectedVideo}
                              language={language}
                              uploadProgress={uploadProgress}
                              uploadError={submitError}
                              disabled={submitting}
                              precheckEnabled
                              onIntegrityBlockingChange={setEvidencePrecheckBlocked}
                              onChange={({ attachments: nextAtts, imageFiles: nextFiles, captureSources: nextCaptureSources, video: nextVid }) => {
                                setAttachments(nextAtts)
                                setEvidenceImageFiles(nextFiles)
                                setEvidenceCaptureSources(nextCaptureSources)
                                setSelectedVideo(nextVid)
                              }}
                            />
                          </div>
                        </div>
                        {errors.description && (
                          <span
                            id="description-error"
                            role="alert"
                            className="type-body-xs"
                            style={{ color: 'var(--color-primary)' }}
                          >
                            {errors.description}
                          </span>
                        )}
                      </div>

                      <div className="flex justify-end pt-2">
                        <Button
                          variant="primary"
                          onClick={handleNextToStep2}
                          disabled={submitting || evidencePrecheckBlocked}
                        >
                          <span>{copy.continueLabel}</span>
                          <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  )}

                  {step === 2 && (
                    <div className="flex flex-col gap-6">
                      {referenceData.state === 'loading' && (
                        <p className="gg-state" data-state="loading" role="status">{copy.loadingCategories}</p>
                      )}

                      {referenceData.state === 'error' && (
                        <div
                          className="p-4 flex flex-col gap-3"
                          style={{
                            backgroundColor: 'var(--color-surface)',
                            border: '1px solid var(--color-hairline)',
                            borderRadius: 'var(--radius-xs)',
                          }}
                        >
                          <div className="flex items-start gap-2.5">
                            <AlertCircle
                              size={18}
                              strokeWidth={1.75}
                              aria-hidden="true"
                              style={{ color: 'var(--color-primary)', marginTop: '2px' }}
                            />
                            <div>
                              <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                                {copy.categoryError}
                              </p>
                              <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                                {referenceData.error}
                              </p>
                            </div>
                          </div>
                          <div>
                            <Button variant="secondary" onClick={referenceData.refresh}>
                              {copy.categoryRetry}
                            </Button>
                          </div>
                        </div>
                      )}

                      {referenceData.state === 'ready' && referenceData.categories.length === 0 && (
                        <p className="gg-state" data-state="empty">{copy.noCategories}</p>
                      )}

                      {referenceData.state === 'ready' && referenceData.categories.length > 0 && (
                        <>
                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <label className="flex flex-col gap-1.5">
                              <span className="type-body-sm" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                                {copy.categoryLabel} *
                              </span>
                              <ThemedSelect
                                value={selectedCategoryName}
                                onChange={(e) => handleCategoryChange(e.target.value)}
                                aria-invalid={Boolean(errors.category)}
                                className="px-3.5 type-body-sm"
                                style={{
                                  minHeight: 'var(--target-min-height)',
                                  borderRadius: 'var(--radius-xs)',
                                  border: errors.category
                                    ? '1px solid var(--color-primary)'
                                    : '1px solid var(--color-hairline)',
                                  backgroundColor: 'var(--color-canvas)',
                                  color: 'var(--color-ink)',
                                }}
                              >
                                <option value="">{copy.selectCategory}</option>
                                {categoryNames.map((cat) => (
                                  <option key={cat} value={cat}>
                                    {cat}
                                  </option>
                                ))}
                              </ThemedSelect>
                              {errors.category && (
                                <span role="alert" className="type-body-xs" style={{ color: 'var(--color-primary)' }}>
                                  {errors.category}
                                </span>
                              )}
                            </label>

                            <label className="flex flex-col gap-1.5">
                              <span className="type-body-sm" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                                {copy.subcategoryLabel} *
                              </span>
                              <ThemedSelect
                                value={selectedCategoryId}
                                disabled={!selectedCategoryName}
                                onChange={(e) => {
                                  const nextCatId = e.target.value
                                  setSelectedCategoryId(nextCatId)
                                  invalidateStalePolicyForCategory(nextCatId)
                                  setErrors((prev) => ({ ...prev, subcategory: undefined }))
                                }}
                                aria-invalid={Boolean(errors.subcategory)}
                                className="px-3.5 type-body-sm disabled:opacity-50"
                                style={{
                                  minHeight: 'var(--target-min-height)',
                                  borderRadius: 'var(--radius-xs)',
                                  border: errors.subcategory
                                    ? '1px solid var(--color-primary)'
                                    : '1px solid var(--color-hairline)',
                                  backgroundColor: 'var(--color-canvas)',
                                  color: 'var(--color-ink)',
                                }}
                              >
                                <option value="">{copy.selectSubcategory}</option>
                                {subcategoriesForSelected.map((sub) => (
                                  <option key={sub.category_id} value={sub.category_id}>
                                    {sub.subcategory}
                                  </option>
                                ))}
                              </ThemedSelect>
                              {errors.subcategory && (
                                <span role="alert" className="type-body-xs" style={{ color: 'var(--color-primary)' }}>
                                  {errors.subcategory}
                                </span>
                              )}
                            </label>
                          </div>

                          {resolvedDepartment && (
                            <div
                              className="flex items-start gap-3 p-4"
                              style={{
                                backgroundColor: 'var(--color-surface)',
                                border: '1px solid var(--color-hairline)',
                                borderRadius: 'var(--radius-xs)',
                              }}
                            >
                              <Building2
                                size={18}
                                strokeWidth={1.75}
                                aria-hidden="true"
                                style={{ color: 'var(--color-primary)', marginTop: '2px', flexShrink: 0 }}
                              />
                              <div>
                                <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                                  {copy.departmentLabel}
                                </p>
                                <p className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                                  <span>{resolvedDepartment.department_name}</span> <code className="ml-1 tabular-nums">{resolvedDepartment.department_id}</code>
                                </p>
                                {resolvedDepartment.service_scope && (
                                  <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                                    {resolvedDepartment.service_scope}
                                  </p>
                                )}
                              </div>
                            </div>
                          )}
                        </>
                      )}

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <label className="flex flex-col gap-1.5">
                          <span className="type-body-sm" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                            {copy.districtLabel} *
                          </span>
                          <input
                            type="text"
                            value={district}
                            maxLength={120}
                            onChange={(e) => {
                              setDistrict(e.target.value)
                              clearPin()
                              invalidateStaleNearbySuggestion()
                              if (errors.district) setErrors((prev) => ({ ...prev, district: undefined }))
                            }}
                            placeholder={copy.districtExample}
                            aria-invalid={Boolean(errors.district)}
                            className="px-3.5 type-body-sm"
                            style={{
                              minHeight: 'var(--target-min-height)',
                              borderRadius: 'var(--radius-xs)',
                              border: errors.district
                                ? '1px solid var(--color-primary)'
                                : '1px solid var(--color-hairline)',
                              backgroundColor: 'var(--color-canvas)',
                              color: 'var(--color-ink)',
                            }}
                          />
                          {errors.district && (
                            <span role="alert" className="type-body-xs" style={{ color: 'var(--color-primary)' }}>
                              {errors.district}
                            </span>
                          )}
                        </label>

                        <label className="flex flex-col gap-1.5">
                          <span className="type-body-sm" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                            {copy.talukaLabel} *
                          </span>
                          <input
                            type="text"
                            value={taluka}
                            maxLength={120}
                            onChange={(e) => {
                              setTaluka(e.target.value)
                              clearPin()
                              invalidateStaleNearbySuggestion()
                              if (errors.taluka) setErrors((prev) => ({ ...prev, taluka: undefined }))
                            }}
                            placeholder={copy.districtExample}
                            aria-invalid={Boolean(errors.taluka)}
                            className="px-3.5 type-body-sm"
                            style={{
                              minHeight: 'var(--target-min-height)',
                              borderRadius: 'var(--radius-xs)',
                              border: errors.taluka
                                ? '1px solid var(--color-primary)'
                                : '1px solid var(--color-hairline)',
                              backgroundColor: 'var(--color-canvas)',
                              color: 'var(--color-ink)',
                            }}
                          />
                          {errors.taluka && (
                            <span role="alert" className="type-body-xs" style={{ color: 'var(--color-primary)' }}>
                              {errors.taluka}
                            </span>
                          )}
                        </label>

                        <label className="flex flex-col gap-1.5">
                          <span className="type-body-sm" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                            {copy.localityLabel} *
                          </span>
                          <input
                            type="text"
                            value={locality}
                            maxLength={120}
                            onChange={(e) => {
                              setLocality(e.target.value)
                              clearPin()
                              invalidateStaleNearbySuggestion()
                              if (errors.locality) setErrors((prev) => ({ ...prev, locality: undefined }))
                            }}
                            placeholder={copy.localityExample}
                            aria-invalid={Boolean(errors.locality)}
                            className="px-3.5 type-body-sm"
                            style={{
                              minHeight: 'var(--target-min-height)',
                              borderRadius: 'var(--radius-xs)',
                              border: errors.locality
                                ? '1px solid var(--color-primary)'
                                : '1px solid var(--color-hairline)',
                              backgroundColor: 'var(--color-canvas)',
                              color: 'var(--color-ink)',
                            }}
                          />
                          {errors.locality && (
                            <span role="alert" className="type-body-xs" style={{ color: 'var(--color-primary)' }}>
                              {errors.locality}
                            </span>
                          )}
                        </label>
                      </div>

                      {allowPin && (picking ? (
                        <Suspense fallback={<p role="status">{copy.loadingMap}</p>}>
                          <IssueLocationPicker district={district} taluka={taluka} pin={issuePin}
                            onChange={pin => { setIssuePin(pin); if (pin) void checkLocation(false) }} onClose={() => setPicking(false)} />
                        </Suspense>
                      ) : (
                        <div className="gg-site-row">
                          <Button type="button" variant="secondary" onClick={() => { cancelReviewCheck(); setPicking(true) }}>
                            {issuePin ? copy.adjustPin : copy.pinMap}
                          </Button>
                          {issuePin && <>
                            <span className="type-body-xs">{issuePin.latitude}, {issuePin.longitude}</span>
                            <Button type="button" variant="secondary" onClick={clearPin}>{copy.removePin}</Button>
                          </>}
                        </div>
                      ))}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                        <Button variant="secondary" onClick={() => { cancelReviewCheck(); setStep(1) }}>
                          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
                          {copy.backLabel}
                        </Button>
                        <Button
                          variant="primary"
                          disabled={checkingNearby || (allowPin && picking) || referenceData.state !== 'ready' || referenceData.categories.length === 0}
                          onClick={handleNextToStep3}
                        >
                          <span>{checkingNearby ? translate('nearby.checking') : copy.reviewButton}</span>
                          <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  )}

                  {step === 3 && (
                    <div className="flex flex-col gap-6">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="type-heading-md">{copy.reviewHeading}</h2>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button variant="secondary" onClick={() => { cancelReviewCheck(); setStep(1) }}>
                            <Edit3 size={14} strokeWidth={1.75} aria-hidden="true" />
                            {copy.editDetails}
                          </Button>
                          <Button variant="secondary" onClick={() => setStep(2)}>
                            <Edit3 size={14} strokeWidth={1.75} aria-hidden="true" />
                            {copy.editCategory}
                          </Button>
                        </div>
                      </div>

                      <dl
                        className="m-0 grid grid-cols-1 gap-4 p-5 sm:grid-cols-2"
                        style={{
                          backgroundColor: 'var(--color-surface)',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--color-hairline)',
                        }}
                      >
                        <div>
                          <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                            {copy.preferredLanguage}
                          </dt>
                          <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                            {LANGUAGE_OPTIONS.find(opt => opt.value === language)?.nativeLabel}
                          </dd>
                        </div>
                        <div>
                          <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                            {copy.responsibleDept}
                          </dt>
                          <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                            <span>{gateway ? policy?.assigned_department ?? copy.policyChecking : resolvedDepartment?.department_name}</span> <code className="ml-1 tabular-nums">{gateway ? policy?.department_id : resolvedDepartment?.department_id}</code>
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                            {copy.reviewTitle}
                          </dt>
                          <dd className="type-body-md m-0 mt-1" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                            {title.trim()}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                            {copy.reviewDescription}
                          </dt>
                          <dd className="type-body-sm m-0 mt-1 whitespace-pre-wrap" style={{ color: 'var(--color-body)' }}>
                            {description.trim()}
                          </dd>
                        </div>
                        {(attachments.length > 0 || selectedVideo !== null) && (
                          <div className="sm:col-span-2">
                            <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                              {copy.evidenceHeading}
                            </dt>
                            <dd className="m-0 mt-2 flex flex-col gap-2">
                              {attachments.length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                  {attachments.map((attachment) => (
                                    <img
                                      key={attachment.id}
                                      src={`data:${attachment.mime_type};base64,${attachment.data_base64}`}
                                      alt={attachment.filename}
                                      className="h-20 w-20 rounded border border-[var(--color-hairline)] object-cover"
                                    />
                                  ))}
                                </div>
                              )}
                              {selectedVideo && (
                                <div className="flex flex-col gap-1">
                                  <span className="type-body-xs" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                                    {selectedVideo.filename}
                                    {selectedVideo.duration_seconds !== null ? ` (${selectedVideo.duration_seconds}s)` : ''}
                                  </span>
                                  {selectedVideo.previewUrl && (
                                    <video
                                      controls
                                      preload="metadata"
                                      src={selectedVideo.previewUrl}
                                      className="max-h-48 w-full rounded bg-black"
                                    />
                                  )}
                                </div>
                              )}
                            </dd>
                          </div>
                        )}
                        {originalText && originalText !== description.trim() && (
                          <div className="sm:col-span-2">
                            <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                              {copy.originalHeading}
                            </dt>
                            <dd className="type-body-xs m-0 mt-1 whitespace-pre-wrap" style={{ color: 'var(--color-muted)' }}>
                              {originalText}
                            </dd>
                          </div>
                        )}
                        <div>
                          <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                            {copy.categoryHeading}
                          </dt>
                          <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                            {selectedCategoryRecord?.category} — {selectedCategoryRecord?.subcategory}
                          </dd>
                        </div>
                        <div>
                          <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                            {copy.locationHeading}
                          </dt>
                          <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                            {locality.trim()}, {taluka.trim()}, {district.trim()}
                            {allowPin && issuePin && <span className="block">Issue pin · {issuePin.latitude}, {issuePin.longitude}</span>}
                          </dd>
                        </div>
                      </dl>

                      {followChoice !== 'none' && <p role="status" className="type-body-sm">
                        {translate(followChoice === 'follow' ? 'nearby.followingBadge' : 'nearby.filingAnywayBadge')}
                      </p>}

                      {/* Policy & Review Guidance (display-only; enforced on backend) */}
                      {(() => {
                        if (gateway && !policy) return null
                        const evalResult = gateway ? undefined : aiAnalysis?.policy_evaluation
                        const categoryMatchesEval =
                          evalResult &&
                          evalResult.category_id === selectedCategoryRecord?.category_id

                        const isSensitive = policy ? policy.sensitive : categoryMatchesEval
                          ? evalResult.is_sensitive
                          : Boolean(selectedCategoryRecord?.sensitive)
                        const identityHiding = identityProtected || isSensitive || (policy ? policy.identity_hiding : categoryMatchesEval
                          ? evalResult.identity_hiding_required
                          : Boolean(selectedCategoryRecord?.identity_hiding))
                        const requiresReview = identityHiding || (policy ? policy.requires_human_review : categoryMatchesEval
                          ? evalResult.requires_human_review
                          : isSensitive ||
                            identityHiding ||
                            selectedCategoryRecord?.auto_resolution_allowed === false)

                        const reasons =
                          identityProtected
                            ? [{ en: 'An authorized officer will review this protected grievance.', hi: 'अधिकृत अधिकारी इस सुरक्षित शिकायत की समीक्षा करेंगे।', mr: 'अधिकृत अधिकारी या संरक्षित तक्रारीचे पुनरावलोकन करतील.' }[uiLang]]
                            : categoryMatchesEval && evalResult.policy_reasons.length > 0
                            ? evalResult.policy_reasons
                            : [
                                requiresReview
                                  ? copy.reviewNote
                                  : copy.routingNote,
                              ]

                        return (
                          <div
                            aria-label="Policy and review guidance"
                            className="p-4 flex flex-col gap-2.5"
                            style={{
                              backgroundColor: 'var(--color-surface)',
                              border: isSensitive
                                ? '1px solid var(--color-primary)'
                                : '1px solid var(--color-hairline)',
                              borderRadius: 'var(--radius-xs)',
                            }}
                          >
                            <div className="flex items-center gap-2">
                              <ShieldCheck
                                size={17}
                                strokeWidth={1.75}
                                aria-hidden="true"
                                style={{ color: 'var(--color-primary)', flexShrink: 0 }}
                              />
                              <p
                                className="type-body-sm m-0"
                                style={{ color: 'var(--color-ink)', fontWeight: 600 }}
                              >
                                {requiresReview
                                  ? copy.officerReview
                                  : copy.standardRouting}
                              </p>
                            </div>

                            {isSensitive && (
                              <p
                                className="type-body-xs m-0"
                                style={{ color: 'var(--color-primary)', fontWeight: 600 }}
                              >
                                {copy.sensitiveNotice}
                              </p>
                            )}

                            {identityHiding && !identityProtected && (
                              <p className="type-body-xs m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                                {copy.privacyProtection}
                              </p>
                            )}

                            <ul className="m-0 pl-4 flex flex-col gap-1">
                              {reasons.map((reason) => (
                                <li
                                  key={reason}
                                  className="type-body-xs"
                                  style={{ color: 'var(--color-muted)' }}
                                >
                                  {reason}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )
                      })()}

                      {gateway && policy && (
                        <gateway.Questions policy={policy} answers={answers} onChange={setAnswers} />
                      )}
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={Boolean(gateway && (checking || !policy || policy.missing_fields.length || policy.invalid_fields.length))}
                          checked={confirmed}
                          onChange={(e) => {
                            setConfirmed(e.target.checked)
                            if (errors.confirmed) {
                              setErrors((prev) => ({ ...prev, confirmed: undefined }))
                            }
                          }}
                          className="mt-1 h-4 w-4 shrink-0"
                        />
                        <span className="type-body-sm" style={{ color: 'var(--color-body)' }}>
                          {copy.confirmText}
                        </span>
                      </label>
                      {errors.confirmed && (
                        <span role="alert" className="type-body-xs" style={{ color: 'var(--color-primary)' }}>
                          {errors.confirmed}
                        </span>
                      )}

                      {submitError && (
                        <div
                          role="alert"
                          className="flex flex-wrap items-center justify-between gap-2.5 p-4"
                          style={{
                            backgroundColor: 'var(--color-surface)',
                            border: '1px solid var(--color-primary)',
                            borderRadius: 'var(--radius-xs)',
                          }}
                        >
                          <div className="flex items-start gap-2.5">
                            <AlertCircle
                              size={18}
                              strokeWidth={1.75}
                              aria-hidden="true"
                              style={{ color: 'var(--color-primary)', marginTop: '2px', flexShrink: 0 }}
                            />
                            <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)' }}>
                              {submitError}
                            </p>
                          </div>
                          <Button variant="secondary" disabled={submitting} onClick={handleFinalSubmit}>
                            {translate('evidence.retryBtn')}
                          </Button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                        <Button
                          variant="secondary"
                          disabled={submitting}
                          onClick={() => setStep(2)}
                        >
                          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
                          {copy.backLabel}
                        </Button>
                        <Button
                          variant="primary"
                          disabled={submitting}
                          onClick={handleFinalSubmit}
                        >
                          <span>{submitError && !submitting && 'Retry / '}{submitting ? copy.submitting : copy.submit}</span>
                          <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>
              </div>
            )}
          </div>
  )

  if (embedded) {
    return innerContent
  }

  return (
    <div
      className="flex min-h-screen flex-col"
      style={{ backgroundColor: 'var(--color-canvas)' }}
    >
      <Navbar />

      <main
        className="flex-1"
        style={{
          paddingTop: 'var(--space-section)',
          paddingBottom: 'var(--space-band)',
        }}
      >
        <Container>{innerContent}</Container>
      </main>

      <Footer />
    </div>
  )
}
