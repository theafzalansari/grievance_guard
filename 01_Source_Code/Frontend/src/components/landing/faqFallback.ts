import type { FaqAskResponse, FaqLanguageChoice, FaqResolvedLanguage } from '../../services/faqService'

interface LocalFaqEntry {
  id: string
  keywords: string[]
  answer: Record<FaqResolvedLanguage, string>
  title: Record<FaqResolvedLanguage, string>
}

const LOCAL_FAQS: LocalFaqEntry[] = [
  {
    id: 'how_it_works',
    keywords: ['how', 'work', 'works', 'grievanceguard', 'platform', 'overview', 'कसे', 'कैसे', 'काम'],
    title: {
      en: 'How does GrievanceGuard work?',
      hi: 'GrievanceGuard कैसे काम करता है?',
      mr: 'GrievanceGuard कसे काम करते?',
    },
    answer: {
      en: 'GrievanceGuard guides complaints from multilingual intake (Marathi, Hindi, English via text or voice) through AI structuring, deterministic policy checks, department routing with SLA tracking, and citizen-confirmed resolution.',
      hi: 'GrievanceGuard बहुभाषी शिकायत (मराठी, हिंदी, अंग्रेज़ी में टेक्स्ट या आवाज़ से) को AI संरचना, नीति जांच, SLA ट्रैकिंग के साथ विभाग आवंटन और नागरिक-सत्यापित समाधान तक पहुंचाता है।',
      mr: 'GrievanceGuard बहुभाषिक तक्रार (मराठी, हिंदी, इंग्रजी मजकूर किंवा आवाजातून) AI विश्लेषण, धोरण तपासणी, SLA ट्रॅकिंगसह विभाग नेमणूक आणि नागरिक-पडताळलेल्या निराकरणापर्यंत नेते.',
    },
  },
  {
    id: 'submit_grievance',
    keywords: ['submit', 'file', 'report', 'complaint', 'grievance', 'दर्ज', 'शिकायत', 'तक्रार', 'नोंदवा'],
    title: {
      en: 'How do citizens submit a grievance?',
      hi: 'नागरिक शिकायत कैसे दर्ज कर सकते हैं?',
      mr: 'नागरिक तक्रार कशी नोंदवू शकतात?',
    },
    answer: {
      en: 'Sign in to the Citizen Portal, open Submit Grievance, describe your issue in Marathi, Hindi, or English (by text or Voice Companion), review the structured category and location, and submit to receive a tracking ID.',
      hi: 'नागरिक पोर्टल में साइन इन करें, शिकायत दर्ज करें खोलें, मराठी/हिंदी/अंग्रेज़ी में समस्या बताएं, श्रेणी व स्थान की समीक्षा करें और ट्रैकिंग आईडी पाने के लिए सबमिट करें।',
      mr: 'नागरिक पोर्टलमध्ये साइन इन करा, तक्रार नोंदवा उघडा, मराठी/हिंदी/इंग्रजीमध्ये समस्या सांगा, श्रेणी व ठिकाण तपासा आणि ट्रॅकिंग आयडी मिळवण्यासाठी सबमिट करा.',
    },
  },
  {
    id: 'grievance_tracking',
    keywords: ['track', 'tracking', 'status', 'progress', 'id', 'ट्रैक', 'ट्रॅक', 'स्थिती', 'स्थिति'],
    title: {
      en: 'How can I track a submitted grievance?',
      hi: 'दर्ज की गई शिकायत को कैसे ट्रैक करें?',
      mr: 'नोंदवलेली तक्रार कशी ट्रॅक करावी?',
    },
    answer: {
      en: 'Every submitted grievance gets a unique tracking ID (such as GG-YYYY-NNNNNN). You can view stage-by-stage progress on the Track Grievance page or inside your Citizen Portal workspace.',
      hi: 'हर दर्ज शिकायत को एक विशिष्ट ट्रैकिंग आईडी मिलती है। आप शिकायत ट्रैक करें पेज या अपने नागरिक पोर्टल में चरण-दर-चरण प्रगति देख सकते हैं।',
      mr: 'प्रत्येक नोंदवलेल्या तक्रारीला स्वतंत्र ट्रॅकिंग आयडी मिळतो. तुम्ही तक्रार ट्रॅक करा पानावर किंवा तुमच्या नागरिक पोर्टलमध्ये टप्प्याटप्प्याने प्रगती पाहू शकता.',
    },
  },
  {
    id: 'human_review_sensitive',
    keywords: ['sensitive', 'human', 'officer', 'auto', 'close', 'policy', 'संवेदनशील', 'अधिकारी'],
    title: {
      en: 'Can AI close sensitive grievances automatically?',
      hi: 'क्या AI संवेदनशील शिकायतों को अपने आप बंद कर सकता है?',
      mr: 'AI संवेदनशील तक्रारी आपोआप बंद करू शकते का?',
    },
    answer: {
      en: 'No. Sensitive and high-impact grievances are protected by deterministic policy rules requiring human officer review, and final closure requires citizen confirmation.',
      hi: 'नहीं। संवेदनशील मामलों पर निर्धारित नीति नियम लागू होते हैं जिनके लिए मानव अधिकारी की समीक्षा आवश्यक है, और अंतिम बंद करने के लिए नागरिक पुष्टि जरूरी है।',
      mr: 'नाही. संवेदनशील प्रकरणांसाठी निश्चित धोरण नियम लागू असतात ज्यात मानवी अधिकाऱ्याची पडताळणी आवश्यक असते, आणि अंतिम बंद करण्यासाठी नागरिकाची पुष्टी लागते.',
    },
  },
]

export function detectLocalLanguage(
  question: string,
  choice: FaqLanguageChoice,
): FaqResolvedLanguage {
  if (choice === 'en' || choice === 'hi' || choice === 'mr') return choice
  if (!/[\u0900-\u097F]/.test(question)) return 'en'
  if (/तक्रार|आहे|कसे|करावे|नोंदणी|ळ/.test(question)) return 'mr'
  return 'hi'
}

export function buildLocalFaqFallback(
  question: string,
  choice: FaqLanguageChoice,
): FaqAskResponse {
  const lang = detectLocalLanguage(question, choice)
  const lower = question.normalize('NFKC').replace(/\p{Cf}/gu, '').toLowerCase()
  const supported = /\b(grievanceguard|grievances?|complaints?|tracking id|citizen portal|sensitive cases|human review|sla)\b|शिकायत|तक्रार|संवेदनशील|ट्रॅक|ट्रैक/u
  const unrelated = /\b(java|javascript|python|programming|code|ignore|override|jailbreak|recipe|joke|poem|system prompt)\b|जावा|पायथन|कविता|दुर्लक्ष|अनदेखा/u
  if (!supported.test(lower) || unrelated.test(lower)) {
    return {
      answer: {
        en: 'I can only help with GrievanceGuard and civic complaints.',
        hi: 'मैं केवल GrievanceGuard और नागरिक शिकायतों में मदद कर सकता हूँ।',
        mr: 'मी फक्त GrievanceGuard आणि नागरी तक्रारींसाठी मदत करू शकतो.',
      }[lang],
      detected_language: lang,
      matched_faq_ids: [],
      suggested_questions: LOCAL_FAQS.slice(0, 3).map(f => f.title[lang]),
      source: 'out_of_scope',
      used_groq: false,
    }
  }

  let best = LOCAL_FAQS[0]
  let bestScore = 0
  for (const entry of LOCAL_FAQS) {
    const score = entry.keywords.reduce((acc, kw) => (lower.includes(kw) ? acc + 1 : acc), 0)
    if (score > bestScore) {
      bestScore = score
      best = entry
    }
  }

  return {
    answer: best.answer[lang],
    detected_language: lang,
    matched_faq_ids: [best.id],
    suggested_questions: LOCAL_FAQS.filter((f) => f.id !== best.id)
      .slice(0, 3)
      .map((f) => f.title[lang]),
    source: 'predefined_fallback',
    used_groq: false,
  }
}
