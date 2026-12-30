import { ShieldCheck } from 'lucide-react'
import { useLanguage } from '../contexts/LanguageContext'
import type { UiLanguage } from '../i18n/translations'

const labels = {
  en: {
    choice: 'Protect My Identity',
    badge: 'Identity Protected',
    detail: 'Your personal identity and contact details will be hidden from the assigned department and public grievance views. Authorized platform administrators may access your identity only when necessary and permitted by policy.',
    tip: 'Your account stays linked for tracking and notifications. Avoid names and contact details in text and evidence. Choose protection before using AI or voice input to skip those services.',
  },
  hi: {
    choice: 'मेरी पहचान सुरक्षित रखें',
    badge: 'पहचान सुरक्षित है',
    detail: 'आपकी पहचान और संपर्क विवरण संबंधित विभाग और सार्वजनिक शिकायत पृष्ठों पर छिपे रहेंगे। अधिकृत प्रशासक केवल आवश्यकता होने पर और नीति की अनुमति से आपकी पहचान देख सकते हैं।',
    tip: 'स्थिति और सूचनाओं के लिए खाता जुड़ा रहेगा। विवरण और सबूत में नाम या संपर्क जानकारी न दें। एआई और आवाज़ सेवाओं से बचने के लिए पहले सुरक्षा चुनें।',
  },
  mr: {
    choice: 'माझी ओळख सुरक्षित ठेवा',
    badge: 'ओळख सुरक्षित आहे',
    detail: 'तुमची ओळख आणि संपर्क तपशील संबंधित विभागापासून आणि सार्वजनिक तक्रार पृष्ठांवर लपवले जातील. अधिकृत प्रशासक केवळ गरज असल्यास आणि धोरणाने परवानगी दिल्यास तुमची ओळख पाहू शकतात.',
    tip: 'स्थिती आणि सूचनांसाठी खाते जोडलेले राहील. मजकूर आणि पुराव्यात नाव किंवा संपर्क तपशील देऊ नका. एआय आणि आवाज सेवा टाळण्यासाठी आधी संरक्षण निवडा.',
  },
}

export function IdentityBadge({ lang }: { lang?: UiLanguage }) {
  const { language } = useLanguage()
  return <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-900">
    <ShieldCheck size={15} aria-hidden />{labels[lang ?? language].badge}
  </span>
}

export function IdentityChoice({ lang, checked, locked, onChange }: {
  lang: UiLanguage
  checked: boolean
  locked: boolean
  onChange: (value: boolean) => void
}) {
  const copy = labels[lang]
  return <div className="rounded-xl border border-[var(--color-hairline)] p-4 text-sm">
    <label className="flex flex-wrap items-center gap-3 font-semibold" title={copy.tip}>
      <input type="checkbox" role="switch" aria-label={copy.choice} className="size-5 accent-emerald-700" checked={checked || locked}
        disabled={locked} aria-describedby="privacy-note" onChange={e => onChange(e.target.checked)} />
      {copy.choice}
      {(checked || locked) && <IdentityBadge lang={lang} />}
    </label>
    <div id="privacy-note" className="mt-2 leading-relaxed text-[var(--color-muted)]">
      {copy.detail} {copy.tip}
    </div>
  </div>
}
