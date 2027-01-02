import type { GrievanceLanguage } from '../services/grievanceService'

export interface LanguageOption {
  value: GrievanceLanguage
  nativeLabel: string
  englishLabel: string
}

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  { value: 'Marathi', nativeLabel: 'मराठी', englishLabel: 'Marathi' },
  { value: 'Hindi', nativeLabel: 'हिन्दी', englishLabel: 'Hindi' },
  { value: 'English', nativeLabel: 'English', englishLabel: 'English' },
] as const

export interface IntakeLocalizedCopy {
  protectedTitle: string
  detailsStep: string
  categoryStep: string
  confirmStep: string
  stepsLabel: string
  naturalHeading: string
  naturalHint: string
  statementLabel: string
  analyzing: string
  analyze: string
  rejectAI: string
  manualHint: string
  aiHeading: string
  questionsHeading: string
  optionalAnswer: string
  continueLabel: string
  backLabel: string
  selectCategory: string
  selectSubcategory: string
  districtExample: string
  localityExample: string
  adjustPin: string
  pinMap: string
  removePin: string
  reviewButton: string
  reviewHeading: string
  editDetails: string
  editCategory: string
  preferredLanguage: string
  responsibleDept: string
  reviewTitle: string
  reviewDescription: string
  evidenceHeading: string
  originalHeading: string
  categoryHeading: string
  locationHeading: string
  confirmText: string
  submitting: string
  submit: string
  submitted: string
  received: string
  keepID: string
  trackingID: string
  copyID: string
  copied: string
  selectedLanguage: string
  pendingRouting: string
  submissionDate: string
  integrityHeading: string
  nextHeading: string
  nextHint: string
  home: string
  another: string
  categoryRequired: string
  subcategoryRequired: string
  districtRequired: string
  talukaRequired: string
  localityRequired: string
  titleRequired: string
  descriptionRequired: string
  confirmRequired: string
  officerReview: string
  standardRouting: string
  routingNote: string
  reviewNote: string
  loadingMap: string
  loadingCategories: string
  categoryError: string
  categoryRetry: string
  noCategories: string
  aiMinimum: string
  aiUnavailable: string
  confidenceLabel: string
  lowConfidence: string
  sensitiveWarning: string
  missingLabel: string
  sensitiveNotice: string
  privacyProtection: string
  reviewFlag: string
  policyChecking: string
  checkSubmission: string
  recording: string
  speak: string
  stopRecording: string
  waitMic: string
  transcribing: string
  transcriptAdded: string
  audioHint: string
  noVoice: string
  alsoType: string
  cancel: string
  stop: string
  pageTitle: string
  pageSubtitle: string
  privacyNotice: string
  languageLabel: string
  naturalComplaintPlaceholder: string
  addPhotoLabel: string
  cameraLabel: string
  photosLabel: string
  processingPhotosLabel: string
  removePhotoLabel: string
  attachedPhotosLabel: string
  invalidPhotoTypeError: string
  tooManyPhotosError: string
  photoTooLargeError: string
  photoAgeGuidance: string
  photoProcessingError: string
  titleLabel: string
  titlePlaceholder: string
  descriptionLabel: string
  descriptionPlaceholder: string
  categoryLabel: string
  subcategoryLabel: string
  departmentLabel: string
  districtLabel: string
  talukaLabel: string
  localityLabel: string
}

export const INTAKE_COPY: Record<GrievanceLanguage, IntakeLocalizedCopy> = {
  Marathi: {
    recording: 'रेकॉर्डिंग सुरू आहे… मराठी, हिंदी किंवा इंग्रजीत बोला (कमाल {seconds} सेकंद).',
    speak: 'तुमची तक्रार बोला',
    stopRecording: 'रेकॉर्डिंग थांबवून मजकूर तयार करा',
    waitMic: 'मायक्रोफोनची प्रतीक्षा आहे…',
    transcribing: 'बोलणे मजकुरात रूपांतरित करत आहोत…',
    transcriptAdded: 'वरचा मजकूर तपासा आणि पुढे जाण्यापूर्वी आवश्यक बदल करा.',
    audioHint: 'आवाजाचे मजकुरात रूपांतर होते. रेकॉर्डिंग जतन केले जात नाही.',
    noVoice: 'या ब्राउझरमध्ये आवाजाची सुविधा उपलब्ध नाही. वर तक्रार लिहा.',
    alsoType: 'तुम्ही वर तक्रार लिहूही शकता.',
    cancel: 'रद्द करा',
    stop: 'थांबा ·',
    aiMinimum: 'एआयच्या मदतीसाठी किमान १० अक्षरांत समस्या लिहा.',
    aiUnavailable: 'सध्या एआय उपलब्ध नाही. तुम्ही लिहिलेला मजकूर जतन केला आहे.',
    confidenceLabel: 'खात्रीचे प्रमाण:',
    lowConfidence: 'श्रेणीबद्दल खात्री नाही. कृपया श्रेणी आणि तपशील काळजीपूर्वक तपासा.',
    sensitiveWarning: 'ही संवेदनशील तक्रार आहे. अधिकारी तिची तपासणी करतील.',
    missingLabel: 'अपूर्ण तपशील:',
    sensitiveNotice: 'ही संवेदनशील तक्रार आहे. अधिकृत अधिकारी तिची तपासणी करतील.',
    privacyProtection: 'या श्रेणीत तुमची ओळख सुरक्षित ठेवली जाते. वैयक्तिक तपशील सार्वजनिक नोंदीत दाखवले जात नाहीत.',
    reviewFlag: ' · अधिकाऱ्याची तपासणी आवश्यक',
    policyChecking: 'नियम तपासत आहोत…',
    checkSubmission: 'तक्रारीची स्थिती तपासा',
    categoryRequired: 'कृपया तक्रारीची श्रेणी निवडा.',
    subcategoryRequired: 'कृपया उपश्रेणी निवडा.',
    districtRequired: 'कृपया तुमचा जिल्हा भरा.',
    talukaRequired: 'कृपया तुमचा तालुका भरा.',
    localityRequired: 'कृपया तुमचे गाव, शहर किंवा परिसर भरा.',
    titleRequired: 'किमान ३ अक्षरांचे शीर्षक लिहा.',
    descriptionRequired: 'किमान १० अक्षरांत तपशील लिहा.',
    confirmRequired: 'नोंदवण्यापूर्वी तपशीलाची पुष्टी करा.',
    officerReview: 'अधिकाऱ्याची तपासणी आवश्यक आहे',
    standardRouting: 'नियमित प्रक्रियेसाठी पात्रता',
    routingNote: 'पुष्टीनंतर तक्रार संबंधित विभागाकडे पाठवली जाईल.',
    reviewNote: 'या श्रेणीत निराकरणापूर्वी अधिकृत अधिकाऱ्याची तपासणी आवश्यक आहे.',
    loadingMap: 'नकाशा लोड होत आहे…',
    loadingCategories: 'श्रेणी आणि विभाग लोड होत आहेत…',
    categoryError: 'श्रेणी लोड झाल्या नाहीत',
    categoryRetry: 'पुन्हा प्रयत्न करा',
    noCategories: 'सध्या श्रेणी उपलब्ध नाहीत. नंतर पुन्हा प्रयत्न करा.',
    protectedTitle: 'संरक्षित तक्रार',
    detailsStep: 'तक्रारीचा तपशील',
    categoryStep: 'श्रेणी आणि ठिकाण',
    confirmStep: 'तपासणी आणि पुष्टी',
    stepsLabel: 'तक्रार नोंदवण्याचे टप्पे',
    naturalHeading: 'तुमची समस्या तुमच्या शब्दांत सांगा',
    naturalHint: 'मराठी, हिंदी किंवा इंग्रजीत लिहा. एआय तुम्हाला तपासण्यासाठी शीर्षक, श्रेणी आणि विभाग सुचवेल.',
    statementLabel: 'तुमची तक्रार तुमच्या शब्दांत',
    analyzing: 'तक्रार समजून घेत आहोत…',
    analyze: 'माझी तक्रार समजून घ्या',
    rejectAI: 'एआयच्या सूचना नाकारा',
    manualHint: 'तुम्ही खालील अर्ज स्वतः भरू शकता.',
    aiHeading: 'एआयची सूचना · कृपया तपासा',
    questionsHeading: 'अधिक माहितीसाठी प्रश्न (ऐच्छिक)',
    optionalAnswer: 'ऐच्छिक उत्तर',
    continueLabel: 'पुढे जा',
    backLabel: 'मागे जा',
    selectCategory: 'श्रेणी निवडा',
    selectSubcategory: 'उपश्रेणी निवडा',
    districtExample: 'उदा. नांदेड',
    localityExample: 'उदा. वजिराबाद',
    adjustPin: 'ठिकाण बदला',
    pinMap: 'नकाशावर ठिकाण निवडा (ऐच्छिक)',
    removePin: 'पिन काढा',
    reviewButton: 'तक्रार तपासा',
    reviewHeading: 'तुमची तक्रार तपासा',
    editDetails: 'तपशील बदला',
    editCategory: 'श्रेणी आणि ठिकाण बदला',
    preferredLanguage: 'पसंतीची भाषा',
    responsibleDept: 'जबाबदार विभाग',
    reviewTitle: 'तक्रारीचे शीर्षक',
    reviewDescription: 'वर्णन',
    evidenceHeading: 'पुराव्याचे फोटो आणि व्हिडिओ',
    originalHeading: 'मूळ तक्रार (जतन केलेली)',
    categoryHeading: 'श्रेणी आणि उपश्रेणी',
    locationHeading: 'परिसर',
    confirmText: 'वरील तपशील अचूक आहेत आणि त्यात अनावश्यक संवेदनशील वैयक्तिक माहिती नाही याची मी पुष्टी करतो.',
    submitting: 'नोंदवत आहोत…',
    submit: 'तक्रार नोंदवा',
    submitted: 'तक्रार नोंदवली',
    received: 'तुमची तक्रार नोंदवली आहे. स्थिती',
    keepID: 'पुढील संदर्भासाठी खालील तक्रार क्रमांक जतन करा.',
    trackingID: 'तक्रार क्रमांक',
    copyID: 'क्रमांक कॉपी करा',
    copied: 'कॉपी केले',
    selectedLanguage: 'निवडलेली भाषा',
    pendingRouting: 'विभाग ठरवणे बाकी आहे',
    submissionDate: 'नोंदणीची तारीख',
    integrityHeading: 'पुराव्याची पडताळणी',
    nextHeading: 'पुढे काय होईल',
    nextHint: 'विभाग तुमची तक्रार तपासेल. संवेदनशील किंवा गुंतागुंतीच्या प्रकरणांचे अधिकारी पुनरावलोकन करतील.',
    home: 'मुख्यपृष्ठावर जा',
    another: 'आणखी एक तक्रार नोंदवा',
    pageTitle: 'तक्रार नोंदवा',
    pageSubtitle:
      'तुमची नागरी तक्रार स्पष्टपणे नोंदवा. विभाग व श्रेणीनुसार ती योग्य प्राधिकरणाकडे पाठवली जाईल.',
    privacyNotice:
      'गोपनीयता सूचना: कृपया अनावश्यक वैयक्तिक माहिती (फोन नंबर, आधार क्रमांक किंवा अचूक घरचा पत्ता) लिहिणे टाळा.',
    languageLabel: 'तक्रारीची भाषा निवडा',
    naturalComplaintPlaceholder: 'उदा. आमच्या भागात गेल्या चार दिवसांपासून पाणी येत नाही...',
    addPhotoLabel: 'फोटो जोडा',
    cameraLabel: 'कॅमेरा',
    photosLabel: 'फोटो',
    processingPhotosLabel: 'फोटो प्रक्रिया होत आहेत...',
    removePhotoLabel: 'फोटो काढा',
    attachedPhotosLabel: 'जोडलेले फोटो',
    invalidPhotoTypeError: 'फक्त JPEG, PNG किंवा WebP फोटो जोडता येतात.',
    tooManyPhotosError: 'जास्तीत जास्त ३ फोटो जोडता येतात.',
    photoTooLargeError: 'फोटोचा आकार ५ MB किंवा त्यापेक्षा कमी असावा.',
    photoAgeGuidance: 'पडताळणीसाठी गेल्या ५ दिवसांत कॅमेऱ्याने घेतलेला मूळ फोटो वापरा. फोटो काढल्याची तारीख आणि वेळ आवश्यक आहे.',
    photoProcessingError: 'फोटो प्रक्रिया करता आली नाही. पुन्हा प्रयत्न करा.',
    titleLabel: 'तक्रारीचा विषय (शीर्षक)',
    titlePlaceholder: 'उदा. प्रभाग ४ मधील पाणीपुरवठा पाईपलाईन गळती',
    descriptionLabel: 'तक्रारीचा सविस्तर तपशील',
    descriptionPlaceholder: 'समस्येचे स्वरूप, कालावधी आणि परिसराची माहिती येथे लिहा...',
    categoryLabel: 'तक्रार श्रेणी',
    subcategoryLabel: 'उपश्रेणी',
    departmentLabel: 'जबाबदार विभाग',
    districtLabel: 'जिल्हा',
    talukaLabel: 'तालुका',
    localityLabel: 'गाव / शहर / परिसर',
  },
  Hindi: {
    recording: 'रिकॉर्डिंग जारी है… मराठी, हिंदी या अंग्रेज़ी में बोलें (अधिकतम {seconds} सेकंड)।',
    speak: 'अपनी शिकायत बोलें',
    stopRecording: 'रिकॉर्डिंग रोककर लिखित रूप में बदलें',
    waitMic: 'माइक्रोफ़ोन की प्रतीक्षा है…',
    transcribing: 'आवाज़ को लिख रहे हैं…',
    transcriptAdded: 'ऊपर लिखे गए शब्द जांचें। आगे बढ़ने से पहले ज़रूरी बदलाव करें।',
    audioHint: 'आवाज़ को लिखित रूप में बदला जाता है। रिकॉर्डिंग सहेजी नहीं जाती।',
    noVoice: 'इस ब्राउज़र में आवाज़ की सुविधा उपलब्ध नहीं है। ऊपर शिकायत लिखें।',
    alsoType: 'आप ऊपर शिकायत लिख भी सकते हैं।',
    cancel: 'रद्द करें',
    stop: 'रोकें ·',
    aiMinimum: 'एआई की मदद के लिए कम से कम 10 अक्षरों में समस्या लिखें।',
    aiUnavailable: 'अभी एआई उपलब्ध नहीं है। आपका लिखा हुआ विवरण सुरक्षित है।',
    confidenceLabel: 'विश्वास का स्तर:',
    lowConfidence: 'श्रेणी तय करने में अनिश्चितता है। कृपया श्रेणी और विवरण ध्यान से जांचें।',
    sensitiveWarning: 'यह संवेदनशील शिकायत है। इसकी समीक्षा अधिकारी करेंगे।',
    missingLabel: 'बाकी जानकारी:',
    sensitiveNotice: 'यह संवेदनशील शिकायत है। अधिकृत अधिकारी इसकी जांच करेंगे।',
    privacyProtection: 'इस श्रेणी में आपकी पहचान सुरक्षित रखी जाती है। निजी जानकारी सार्वजनिक रिकॉर्ड में नहीं दिखाई जाती।',
    reviewFlag: ' · अधिकारी की समीक्षा आवश्यक',
    policyChecking: 'नियमों की जांच हो रही है…',
    checkSubmission: 'शिकायत की स्थिति जांचें',
    categoryRequired: 'कृपया शिकायत की श्रेणी चुनें।',
    subcategoryRequired: 'कृपया उपश्रेणी चुनें।',
    districtRequired: 'कृपया अपना जिला दर्ज करें।',
    talukaRequired: 'कृपया अपनी तहसील दर्ज करें।',
    localityRequired: 'कृपया अपना गांव, शहर या इलाका दर्ज करें।',
    titleRequired: 'कम से कम 3 अक्षरों का शीर्षक लिखें।',
    descriptionRequired: 'कम से कम 10 अक्षरों में विवरण लिखें।',
    confirmRequired: 'दर्ज करने से पहले विवरण की पुष्टि करें।',
    officerReview: 'अधिकारी की समीक्षा आवश्यक है',
    standardRouting: 'सामान्य प्रक्रिया की पात्रता',
    routingNote: 'पुष्टि के बाद शिकायत संबंधित विभाग को भेजी जाएगी।',
    reviewNote: 'इस श्रेणी में समाधान से पहले अधिकृत अधिकारी की समीक्षा आवश्यक है।',
    loadingMap: 'नक्शा लोड हो रहा है…',
    loadingCategories: 'श्रेणियां और विभाग लोड हो रहे हैं…',
    categoryError: 'श्रेणियां लोड नहीं हुईं',
    categoryRetry: 'दोबारा कोशिश करें',
    noCategories: 'अभी कोई श्रेणी उपलब्ध नहीं है। बाद में कोशिश करें।',
    protectedTitle: 'सुरक्षित शिकायत',
    detailsStep: 'शिकायत का विवरण',
    categoryStep: 'श्रेणी और स्थान',
    confirmStep: 'समीक्षा और पुष्टि',
    stepsLabel: 'शिकायत दर्ज करने के चरण',
    naturalHeading: 'अपनी समस्या अपने शब्दों में बताएं',
    naturalHint: 'मराठी, हिंदी या अंग्रेज़ी में लिखें। एआई आपकी समीक्षा के लिए शीर्षक, श्रेणी और विभाग सुझाएगा।',
    statementLabel: 'आपकी शिकायत आपके शब्दों में',
    analyzing: 'शिकायत समझ रहे हैं…',
    analyze: 'मेरी शिकायत समझें',
    rejectAI: 'एआई के सुझाव हटाएं',
    manualHint: 'आप नीचे फ़ॉर्म स्वयं भर सकते हैं।',
    aiHeading: 'एआई का सुझाव · कृपया जांचें',
    questionsHeading: 'अतिरिक्त प्रश्न (वैकल्पिक)',
    optionalAnswer: 'वैकल्पिक जवाब',
    continueLabel: 'आगे बढ़ें',
    backLabel: 'पीछे जाएं',
    selectCategory: 'श्रेणी चुनें',
    selectSubcategory: 'उपश्रेणी चुनें',
    districtExample: 'उदा. नांदेड़',
    localityExample: 'उदा. वज़ीराबाद',
    adjustPin: 'स्थान बदलें',
    pinMap: 'नक्शे पर स्थान चुनें (वैकल्पिक)',
    removePin: 'पिन हटाएं',
    reviewButton: 'शिकायत जांचें',
    reviewHeading: 'अपनी शिकायत की समीक्षा करें',
    editDetails: 'विवरण बदलें',
    editCategory: 'श्रेणी और स्थान बदलें',
    preferredLanguage: 'पसंदीदा भाषा',
    responsibleDept: 'ज़िम्मेदार विभाग',
    reviewTitle: 'शिकायत का शीर्षक',
    reviewDescription: 'विवरण',
    evidenceHeading: 'सबूत के फ़ोटो और वीडियो',
    originalHeading: 'मूल शिकायत (सुरक्षित)',
    categoryHeading: 'श्रेणी और उपश्रेणी',
    locationHeading: 'क्षेत्र',
    confirmText: 'मैं पुष्टि करता हूँ कि ऊपर दिया गया विवरण सही है और उसमें अनावश्यक संवेदनशील निजी जानकारी नहीं है।',
    submitting: 'दर्ज हो रही है…',
    submit: 'शिकायत दर्ज करें',
    submitted: 'शिकायत दर्ज हो गई',
    received: 'आपकी शिकायत दर्ज हो गई है। स्थिति',
    keepID: 'आगे के लिए नीचे दी गई शिकायत आईडी संभालकर रखें।',
    trackingID: 'शिकायत आईडी',
    copyID: 'आईडी कॉपी करें',
    copied: 'कॉपी हो गया',
    selectedLanguage: 'चुनी हुई भाषा',
    pendingRouting: 'विभाग तय होना बाकी है',
    submissionDate: 'दर्ज करने की तारीख',
    integrityHeading: 'सबूत का सत्यापन',
    nextHeading: 'आगे क्या होगा',
    nextHint: 'विभाग आपकी शिकायत की जांच करेगा। संवेदनशील या जटिल मामलों की समीक्षा अधिकारी करेंगे।',
    home: 'मुख्य पृष्ठ पर लौटें',
    another: 'दूसरी शिकायत दर्ज करें',
    pageTitle: 'शिकायत दर्ज करें',
    pageSubtitle:
      'अपनी नागरिक शिकायत स्पष्ट रूप से दर्ज करें। श्रेणी और विभाग के आधार पर इसे संबंधित विभाग तक पहुँचाया जाएगा।',
    privacyNotice:
      'गोपनीयता सूचना: कृपया अनावश्यक व्यक्तिगत जानकारी (फोन नंबर, आधार नंबर या सटीक घर का पता) लिखने से बचें।',
    languageLabel: 'शिकायत की भाषा चुनें',
    naturalComplaintPlaceholder: 'उदा. हमारे इलाके में पिछले चार दिनों से पानी नहीं आ रहा है...',
    addPhotoLabel: 'फ़ोटो जोड़ें',
    cameraLabel: 'कैमरा',
    photosLabel: 'फ़ोटो',
    processingPhotosLabel: 'फ़ोटो प्रोसेस हो रही हैं...',
    removePhotoLabel: 'फ़ोटो हटाएँ',
    attachedPhotosLabel: 'संलग्न फ़ोटो',
    invalidPhotoTypeError: 'केवल JPEG, PNG या WebP फ़ोटो जोड़े जा सकते हैं।',
    tooManyPhotosError: 'अधिकतम ३ फ़ोटो जोड़े जा सकते हैं।',
    photoTooLargeError: 'फ़ोटो का आकार 5 MB या उससे कम होना चाहिए।',
    photoAgeGuidance: 'सत्यापन के लिए पिछले ५ दिनों में कैमरे से ली गई मूल फ़ोटो का उपयोग करें। फ़ोटो लेने की तारीख और समय ज़रूरी हैं।',
    photoProcessingError: 'फ़ोटो प्रोसेस नहीं हो सकी। फिर से कोशिश करें।',
    titleLabel: 'शिकायत का विषय (शीर्षक)',
    titlePlaceholder: 'उदा. वार्ड 4 में पानी की पाइपलाइन में रिसाव',
    descriptionLabel: 'शिकायत का विस्तृत विवरण',
    descriptionPlaceholder: 'समस्या का विवरण, अवधि और स्थान की जानकारी यहाँ लिखें...',
    categoryLabel: 'शिकायत श्रेणी',
    subcategoryLabel: 'उप-श्रेणी',
    departmentLabel: 'जिम्मेदार विभाग',
    districtLabel: 'जिला',
    talukaLabel: 'तालुका / ब्लॉक',
    localityLabel: 'गाँव / शहर / क्षेत्र',
  },
  English: {
    recording: 'Recording… speak in Marathi, Hindi, or English (up to {seconds} seconds).',
    speak: 'Speak your complaint',
    stopRecording: 'Stop recording and transcribe',
    waitMic: 'Waiting for microphone…',
    transcribing: 'Transcribing…',
    transcriptAdded: 'Transcript added above. Please review and edit it before continuing.',
    audioHint: 'Audio is converted to text and is not saved.',
    noVoice: 'Voice input is not available in this browser. Please type your complaint above.',
    alsoType: 'You can also type your complaint above.',
    cancel: 'Cancel',
    stop: 'Stop ·',
    aiMinimum: 'Please describe your issue in at least 10 characters so AI can understand it.',
    aiUnavailable: 'AI assistance is unavailable right now. Your text has been preserved for manual entry.',
    confidenceLabel: 'Confidence:',
    lowConfidence: 'Low-confidence classification: please verify the category and details carefully.',
    sensitiveWarning: 'Sensitive category detected: this grievance will require human officer review.',
    missingLabel: 'Missing details:',
    sensitiveNotice: 'Sensitive grievance notice: This complaint involves a sensitive category and will be handled by an authorized human officer.',
    privacyProtection: 'Privacy protection: Identity protection applies to this category, and personal details are restricted from public records.',
    reviewFlag: ' · Human review flagged',
    policyChecking: 'Checking current policy...',
    checkSubmission: 'Check submission',
    categoryRequired: 'Please select a complaint category.',
    subcategoryRequired: 'Please select a specific subcategory.',
    districtRequired: 'Please enter your district.',
    talukaRequired: 'Please enter your taluka.',
    localityRequired: 'Please enter your village, city, or locality.',
    titleRequired: 'Please enter a complaint title (at least 3 characters).',
    descriptionRequired: 'Please provide a detailed description (at least 10 characters).',
    confirmRequired: 'Please confirm your complaint details before submitting.',
    officerReview: 'Officer Review Required',
    standardRouting: 'Standard Routing Eligibility',
    routingNote: 'Standard department routing criteria apply after your confirmation.',
    reviewNote: 'This category requires review by an authorized officer before resolution.',
    loadingMap: 'Loading map…',
    loadingCategories: 'Loading grievance categories and departments…',
    categoryError: 'Unable to load category directory',
    categoryRetry: 'Retry Loading Categories',
    noCategories: 'No grievance categories are currently available. Please try again later.',
    protectedTitle: 'Protected grievance',
    detailsStep: 'Complaint Details',
    categoryStep: 'Category & Location',
    confirmStep: 'Review & Confirm',
    stepsLabel: 'Submission steps',
    naturalHeading: 'Describe Your Issue Naturally',
    naturalHint: 'Write in Marathi, Hindi, or English. AI will suggest a structured title, category, and department for your review.',
    statementLabel: 'Your complaint in your own words',
    analyzing: 'Understanding complaint…',
    analyze: 'Understand my complaint',
    rejectAI: 'Reject AI Suggestions',
    manualHint: 'You can continue filling out the form manually below.',
    aiHeading: 'AI Suggestion · Please Review',
    questionsHeading: 'Optional clarification questions',
    optionalAnswer: 'Optional answer',
    continueLabel: 'Continue',
    backLabel: 'Back',
    selectCategory: 'Select category',
    selectSubcategory: 'Select subcategory',
    districtExample: 'e.g. Nanded',
    localityExample: 'e.g. Vazirabad',
    adjustPin: 'Adjust issue pin',
    pinMap: 'Pin issue on map (optional)',
    removePin: 'Remove pin',
    reviewButton: 'Review Complaint',
    reviewHeading: 'Review Your Submission',
    editDetails: 'Edit Details',
    editCategory: 'Edit Category & Location',
    preferredLanguage: 'Preferred Language',
    responsibleDept: 'Responsible Department',
    reviewTitle: 'Complaint Title',
    reviewDescription: 'Description',
    evidenceHeading: 'Evidence Photos &amp; Video',
    originalHeading: 'Original Citizen Statement (Preserved)',
    categoryHeading: 'Category & Subcategory',
    locationHeading: 'Broad Location',
    confirmText: 'I confirm that the complaint details above are accurate and do not include unnecessary sensitive personal identifiers.',
    submitting: 'Submitting…',
    submit: 'Submit Grievance',
    submitted: 'Grievance Submitted',
    received: 'Your grievance has been received and recorded with status',
    keepID: 'Keep your grievance ID below for future reference.',
    trackingID: 'GRIEVANCE TRACKING ID',
    copyID: 'Copy ID',
    copied: 'Copied',
    selectedLanguage: 'Selected Language',
    pendingRouting: 'Pending routing',
    submissionDate: 'Submission Date',
    integrityHeading: 'Evidence integrity review',
    nextHeading: 'What happens next',
    nextHint: 'Your submission is queued for department review and policy verification. Sensitive or complex cases are escalated for human officer review rather than automated closure.',
    home: 'Return to Home',
    another: 'Submit Another Grievance',
    pageTitle: 'Submit a Citizen Grievance',
    pageSubtitle:
      'Provide structured details about your civic concern so it can be routed to the responsible department.',
    privacyNotice:
      'Privacy notice: Please avoid including unnecessary personal identifiers such as phone numbers, ID numbers, or exact home addresses.',
    languageLabel: 'Preferred complaint language',
    naturalComplaintPlaceholder:
      'e.g. There has been no water supply in our area for the last four days...',
    addPhotoLabel: 'Add Photo',
    cameraLabel: 'Camera',
    photosLabel: 'Photos',
    processingPhotosLabel: 'Processing photos…',
    removePhotoLabel: 'Remove photo',
    attachedPhotosLabel: 'Attached photos',
    invalidPhotoTypeError: 'Choose a JPEG, PNG, or WebP image.',
    tooManyPhotosError: 'You can attach up to 3 photos.',
    photoTooLargeError: 'The photo must be 5 MB or smaller.',
    photoAgeGuidance: 'For verification, use an original camera photo taken in the last 5 days. Keep the capture date and time intact.',
    photoProcessingError: 'The photo could not be processed. Please try again.',
    titleLabel: 'Complaint title',
    titlePlaceholder: 'e.g. Water pipeline leakage near Ward 4 main road',
    descriptionLabel: 'Complaint description',
    descriptionPlaceholder:
      'Describe the issue, how long it has persisted, and the broad public area affected...',
    categoryLabel: 'Category',
    subcategoryLabel: 'Subcategory',
    departmentLabel: 'Responsible department',
    districtLabel: 'District',
    talukaLabel: 'Taluka',
    localityLabel: 'Village, city, or locality',
  },
}
