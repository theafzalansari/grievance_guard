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
