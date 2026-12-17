export type UiLanguage = 'en' | 'hi' | 'mr'

export const UI_LANGUAGES: ReadonlyArray<{ code: UiLanguage; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'mr', label: 'मराठी' },
]

export type TranslationKey = keyof typeof EN_TRANSLATIONS

export const EN_TRANSLATIONS = {
  // Navigation & Common
  'nav.overview': 'Overview',
  'nav.howItWorks': 'How It Works',
  'nav.features': 'Features',
  'nav.responsibleAi': 'Responsible AI',
  'nav.trackGrievance': 'Track Grievance',
  'nav.signIn': 'Sign In',
  'nav.myWorkspace': 'My Workspace',
  'nav.publicSite': 'Public Site',
  'nav.signOut': 'Sign Out',
  'nav.openMenu': 'Open menu',
  'nav.closeMenu': 'Close menu',
  'common.loading': 'Loading…',
  'common.refresh': 'Refresh',
  'common.backToHome': 'Back to Home',
  'common.retry': 'Retry',
  'common.close': 'Close',
  'common.save': 'Save',
  'common.cancel': 'Cancel',
  'common.submit': 'Submit',
  'common.search': 'Search',
  'common.filter': 'Filter',
  'common.all': 'All',
  'common.view': 'View',
  'common.inspect': 'Inspect',
  'common.noData': 'No records found.',
  'common.notAvailable': 'Not Available',
  'common.verifyingSession': 'Verifying session…',

  // Status, Priority, SLA Labels
  'status.submitted': 'Submitted',
  'status.under_review': 'Under Review',
  'status.in_progress': 'In Progress',
  'status.resolved': 'Resolved',
  'status.closed': 'Closed',
  'status.escalated': 'Escalated',
  'status.rejected': 'Rejected',
  'priority.low': 'Low',
  'priority.medium': 'Medium',
  'priority.high': 'High',
  'priority.critical': 'Critical',
  'priority.urgent': 'Urgent',
  'sla.ON_TRACK': 'On Track',
  'sla.AT_RISK': 'At Risk',
  'sla.BREACHED': 'Breached',
  'sla.RESOLVED': 'Resolved',

  // Landing Page - Hero & Trust Strip
  'landing.heroEyebrow': 'Multilingual Civic Grievance Redressal',
  'landing.heroTitle': 'Every Grievance Deserves to Be Heard.',
  'landing.heroSubtitle':
    'Submit civic complaints naturally in Marathi, Hindi, or English. AI structures your case while deterministic policies and human officers ensure fair, accountable redressal.',
  'landing.ctaSubmit': 'Submit a Grievance',
  'landing.ctaHowItWorks': 'How It Works',
  'landing.ctaPortals': 'Sign In / Portals',
  'landing.trust1Label': 'Marathi, Hindi & English',
  'landing.trust1Detail': 'Native text and voice intake',
  'landing.trust2Label': 'Human-in-the-Loop',
  'landing.trust2Detail': 'Officers oversee sensitive cases',
  'landing.trust3Label': 'Explainable Decisions',
  'landing.trust3Detail': 'Transparent reasoning & precedents',
  'landing.trust4Label': 'Policy-Controlled Automation',
  'landing.trust4Detail': 'Deterministic rules govern routing',

  // Landing Page - How It Works
  'landing.howItWorksEyebrow': 'HOW IT WORKS',
  'landing.howItWorksHeading': 'From citizen voice to accountable resolution.',
  'landing.howItWorksSubtitle':
    'Every submission moves through a transparent five-stage pipeline combining multilingual AI assistance with deterministic policy verification.',
  'landing.step1Title': 'Citizen Submission',
  'landing.step1Desc': 'Citizens submit complaints in Marathi, Hindi, or English via text or voice.',
  'landing.step2Title': 'AI Intake',
  'landing.step2Desc':
    'AI structures the complaint, detects urgency, and retrieves similar historical cases.',
  'landing.step3Title': 'Policy Validation',
  'landing.step3Desc':
    'Deterministic policy rules check eligibility, risk thresholds, and escalation gates.',
  'landing.step4Title': 'Department Routing',
  'landing.step4Desc':
    'Permitted actions route cleanly to the responsible municipal or civic department.',
  'landing.step5Title': 'Officer Resolution',
  'landing.step5Desc':
    'Human officers review escalated cases, verify outcomes, and close with an audit trail.',

  // Landing Page - Core Features
  'landing.featuresEyebrow': 'CORE FEATURES',
  'landing.featuresHeading': 'Built for civic scale and institutional trust.',
  'landing.feature1Title': 'Multilingual Complaint Intake',
  'landing.feature1Desc':
    'Accepts citizen grievances in Marathi, Hindi, and English through structured text or voice.',
  'landing.feature2Title': 'Similar-Case Retrieval',
  'landing.feature2Desc':
    'Finds relevant historical precedents using multilingual semantic search to inform classification.',
  'landing.feature3Title': 'Deterministic Policy Engine',
  'landing.feature3Desc':
    'Evaluates explicit, auditable rules before any automated routing action is permitted.',
  'landing.feature4Title': 'Human Officer Escalation',
  'landing.feature4Desc':
    'Routes sensitive, ambiguous, or high-impact grievances directly to authorized officers.',
  'landing.feature5Title': 'SLA Risk Intelligence',
  'landing.feature5Desc':
    'Monitors resolution windows to surface cases approaching escalation deadlines.',
  'landing.feature6Title': 'Incident Clustering',
  'landing.feature6Desc':
    'Groups recurring locality or infrastructure complaints to help departments spot systemic issues.',
  'landing.feature7Title': 'Explainable Decision Cards',
  'landing.feature7Desc':
    'Presents classification rationale, matched precedents, and triggered policy rules clearly.',
  'landing.feature8Title': 'Privacy by Design',
  'landing.feature8Desc':
    'Separates citizen-facing intake from internal officer tooling with strict server-side boundaries.',

  // Landing Page - Responsible AI & Final CTA
  'landing.responsibleEyebrow': 'RESPONSIBLE AI',
  'landing.responsibleHeading': 'AI assists. Policy and officers decide.',
  'landing.responsibleSubtitle':
    'Public grievance redressal demands accountability. GrievanceGuard strictly separates probabilistic AI suggestions from deterministic governance rules.',
  'landing.resp1Title': 'Policy Precedence',
  'landing.resp1Desc':
    'AI classifications never override deterministic policy rules or statutory routing constraints.',
  'landing.resp2Title': 'No Sensitive Auto-Closure',
  'landing.resp2Desc':
    'Sensitive, high-risk, or policy-flagged grievances are never automatically closed without human officer sign-off.',
  'landing.resp3Title': 'Full Auditability',
  'landing.resp3Desc':
    'Every retrieved precedent, policy check, and officer intervention is recorded for transparent review.',
  'landing.finalCtaTitle': 'Ready to inspect the workspace?',
  'landing.finalCtaDesc':
    'Explore the GrievanceGuard operations shell, department routing views, and live service health diagnostics.',
  'landing.finalCtaBtn': 'Open Portal Selection',

  // Footer
  'footer.description':
    'Multilingual AI civic grievance redressal in Marathi, Hindi, and English. Built with deterministic policy rules and human officer oversight.',
  'footer.exploreBtn': 'Explore Platform',
  'footer.productCol': 'Product',
  'footer.platformCol': 'Platform',
  'footer.responsibleCol': 'Responsible AI',
  'footer.submitLink': 'Submit a Grievance',
  'footer.officerLink': 'Officer Dashboard',
  'footer.intakeLink': 'Citizen Intake',
  'footer.slaLink': 'SLA Monitoring',
  'footer.oversightLink': 'Human Oversight',
  'footer.privacyLink': 'Privacy by Design',
  'footer.explainableLink': 'Explainable Decisions',
  'footer.copyright': '© 2026 GrievanceGuard. All rights reserved.',
  'footer.privacyNotice': 'Privacy by Design · Citizen identifiers separated from operational records',
  'footer.compactTagline': '© 2026 GrievanceGuard · Multilingual AI Civic Grievance Redressal',
  'footer.publicOverview': 'Public Overview',

  // Portals & Authentication
  'portal.eyebrow': 'GrievanceGuard Access',
  'portal.title': 'Select Your GrievanceGuard Portal',
  'portal.subtitle':
    'Choose the Citizen Portal to submit and track complaints, the Staff Portal for officers and department teams, or the Administrator Portal for system governance.',
  'portal.citizenTitle': 'Citizen Portal',
  'portal.citizenDesc':
    'Access citizen services, register an account, submit complaints in Marathi, Hindi, or English, and track resolution progress.',
  'portal.citizenBtn': 'Citizen Sign In',
  'portal.citizenRegisterBtn': 'Citizen Registration',
  'portal.staffTitle': 'Staff Portal',
  'portal.staffDesc':
    'Authorized sign-in for Redressal Officers and Department Staff to review, route, and resolve assigned grievances.',
  'portal.staffBtn': 'Staff Sign In',
  'portal.adminTitle': 'Administrator Portal',
  'portal.adminDesc':
    'Restricted sign-in for authorized GrievanceGuard System Administrators to manage users, departments, and governance settings.',
  'portal.adminBtn': 'Administrator Sign In',
  'portal.adminRestrictedNote': 'Restricted to authorized system administrators only.',
  'auth.citizenLoginTitle': 'Citizen Portal Sign In',
  'auth.citizenLoginSubtitle': 'Sign in with your citizen account to view and manage your grievances.',
  'auth.staffLoginTitle': 'Staff Portal Sign In',
  'auth.staffLoginSubtitle':
    'Sign in with your provisioned Redressal Officer or Department Staff account.',
  'auth.adminLoginTitle': 'Administrator Portal Sign In',
  'auth.adminLoginSubtitle':
    'Restricted sign-in for authorized GrievanceGuard System Administrators.',
  'auth.adminRestrictedBadge': 'Restricted System Governance Access',
  'auth.registerTitle': 'Create Citizen Account',
  'auth.registerSubtitle':
    'Register to submit civic grievances, receive status updates, and track resolution.',
  'auth.fullName': 'Full Name',
  'auth.phone': 'Phone Number (Optional)',
  'auth.email': 'Email Address',
  'auth.password': 'Password',
  'auth.confirmPassword': 'Confirm Password',
  'auth.forgotPassword': 'Forgot password?',
  'auth.forgotTitle': 'Reset Your Password',
  'auth.forgotSubtitle':
    'Enter the email address registered with your GrievanceGuard account and we will send a single-use reset link.',
  'auth.sendResetLink': 'Send Reset Link',
  'auth.sendingResetLink': 'Sending…',
  'auth.resetTitle': 'Choose a New Password',
  'auth.resetSubtitle': 'Enter a strong password of at least 8 characters.',
  'auth.resetBtn': 'Update Password',
  'auth.resettingBtn': 'Updating…',
  'auth.signingIn': 'Signing in…',
  'auth.signInBtn': 'Sign In',
  'auth.creatingAccount': 'Creating account…',
  'auth.registerBtn': 'Create Citizen Account',
  'auth.noStaffReg': 'Staff accounts are provisioned exclusively by system administrators.',
  'auth.noAdminReg': 'Administrator accounts cannot be self-registered publicly.',
  'auth.sessionExpired': 'Your session has expired. Please sign in again.',
  'auth.switchToStaff': 'Officer or Department Staff? Use Staff Portal',
  'auth.switchToAdmin': 'System Administrator? Use Administrator Portal',
  'auth.switchToCitizen': 'Are you a citizen? Use Citizen Portal',
  'auth.allPortals': 'View All Portals',
  'auth.alreadyHaveAccount': 'Already have an account? Citizen Sign In',
  'auth.backToSignIn': 'Back to Portal Selection',

  // Role Sidebars & Shell
  'sidebar.overview': 'Overview',
  'sidebar.grievances': 'Grievances',
  'sidebar.myGrievances': 'My Grievances',
  'sidebar.submitGrievance': 'Submit Grievance',
  'sidebar.trackGrievance': 'Track Grievance',
  'sidebar.notifications': 'Notifications',
  'sidebar.profile': 'Profile',
  'sidebar.departments': 'Departments',
  'sidebar.slaMonitoring': 'SLA Monitoring',
  'sidebar.incidentClusters': 'Incident Clusters',
  'sidebar.aiOperations': 'AI Operations',
  'sidebar.auditLogs': 'Audit Logs',
  'sidebar.accountManagement': 'Account Management',
  'sidebar.settings': 'Settings',
  'sidebar.deptGrievances': 'Department Grievances',
  'sidebar.deptActivity': 'Department Activity',
  'sidebar.deptTeam': 'Department Team',
  'sidebar.deptReports': 'Department Reports',
  'sidebar.citizenIntake': 'Citizen Intake',
  'sidebar.roleCitizen': 'Citizen Workspace',
  'sidebar.roleOfficer': 'Officer Workspace',
  'sidebar.roleDepartment': 'Department Workspace',
  'sidebar.roleAdmin': 'Administrator Console',

  // Dashboard & Errors
  'dashboard.totalGrievances': 'Total Grievances',
  'dashboard.pendingReview': 'Pending Review',
  'dashboard.underReview': 'Under Review',
  'dashboard.inProgress': 'In Progress',
  'dashboard.slaAtRisk': 'SLA At Risk',
  'dashboard.resolved': 'Resolved',
  'dashboard.recentActivity': 'Recent Activity',
  'dashboard.recentGrievances': 'Recent Grievances',
  'errors.unauthorizedTitle': 'Access Denied',
  'errors.unauthorizedDesc': 'Your account role does not have permission to view this page.',
  'errors.notFoundTitle': 'Page Not Found',
  'errors.notFoundDesc': 'The requested GrievanceGuard page could not be found.',
  'errors.returnDashboard': 'Return to My Workspace',
} as const

const HI_TRANSLATIONS: Record<TranslationKey, string> = {
  // Navigation & Common
  'nav.overview': 'अवलोकन',
  'nav.howItWorks': 'यह कैसे काम करता है',
  'nav.features': 'मुख्य विशेषताएँ',
  'nav.responsibleAi': 'जिम्मेदार एआई',
  'nav.trackGrievance': 'शिकायत ट्रैक करें',
  'nav.signIn': 'साइन इन करें',
  'nav.myWorkspace': 'मेरा कार्यक्षेत्र',
  'nav.publicSite': 'सार्वजनिक साइट',
  'nav.signOut': 'साइन आउट',
  'nav.openMenu': 'मेनू खोलें',
  'nav.closeMenu': 'मेनू बंद करें',
  'common.loading': 'लोड हो रहा है…',
  'common.refresh': 'रीफ्रेश करें',
  'common.backToHome': 'होम पर वापस जाएँ',
  'common.retry': 'पुनः प्रयास करें',
  'common.close': 'बंद करें',
  'common.save': 'सहेजें',
  'common.cancel': 'रद्द करें',
  'common.submit': 'जमा करें',
  'common.search': 'खोजें',
  'common.filter': 'फ़िल्टर',
  'common.all': 'सभी',
  'common.view': 'देखें',
  'common.inspect': 'जाँचें',
  'common.noData': 'कोई रिकॉर्ड नहीं मिला।',
  'common.notAvailable': 'उपलब्ध नहीं',
  'common.verifyingSession': 'सत्र सत्यापित हो रहा है…',

  // Status, Priority, SLA Labels
  'status.submitted': 'प्रस्तुत',
  'status.under_review': 'समीक्षाधीन',
  'status.in_progress': 'प्रगति पर',
  'status.resolved': 'समाधान हो गया',
  'status.closed': 'बंद',
  'status.escalated': 'उच्चाधिकारी को भेजा गया',
  'status.rejected': 'अस्वीकृत',
  'priority.low': 'कम',
  'priority.medium': 'मध्यम',
  'priority.high': 'उच्च',
  'priority.critical': 'गंभीर',
  'priority.urgent': 'अत्यावश्यक',
  'sla.ON_TRACK': 'समय पर',
  'sla.AT_RISK': 'जोखिम में',
  'sla.BREACHED': 'समय-सीमा उल्लंघन',
  'sla.RESOLVED': 'समाधान हो गया',

  // Landing Page - Hero & Trust Strip
  'landing.heroEyebrow': 'बहुभाषी नागरिक शिकायत निवारण प्रणाली',
  'landing.heroTitle': 'हर शिकायत सुने जाने योग्य है।',
  'landing.heroSubtitle':
    'मराठी, हिन्दी या अंग्रेज़ी में अपनी नागरिक शिकायत दर्ज करें। एआई आपकी शिकायत को व्यवस्थित करता है और नीति नियम व अधिकारी निष्पक्ष समाधान सुनिश्चित करते हैं।',
  'landing.ctaSubmit': 'शिकायत दर्ज करें',
  'landing.ctaHowItWorks': 'यह कैसे काम करता है',
  'landing.ctaPortals': 'साइन इन / पोर्टल',
  'landing.trust1Label': 'मराठी, हिन्दी और अंग्रेज़ी',
  'landing.trust1Detail': 'टेक्स्ट और आवाज़ द्वारा शिकायत दर्ज करें',
  'landing.trust2Label': 'मानव-निगरानी प्रणाली',
  'landing.trust2Detail': 'संवेदनशील मामलों की अधिकारी समीक्षा करते हैं',
  'landing.trust3Label': 'स्पष्ट और पारदर्शी निर्णय',
  'landing.trust3Detail': 'तर्कसंगत कारण और पूर्व उदाहरण उपलब्ध',
  'landing.trust4Label': 'नीति-नियंत्रित स्वचालन',
  'landing.trust4Detail': 'रूटिंग निश्चित नियमों से संचालित होती है',

  // Landing Page - How It Works
  'landing.howItWorksEyebrow': 'यह कैसे काम करता है',
  'landing.howItWorksHeading': 'नागरिक की आवाज़ से जवाबदेह समाधान तक।',
  'landing.howItWorksSubtitle':
    'प्रत्येक शिकायत एक पारदर्शी पाँच-चरणीय प्रक्रिया से गुजरती है, जो बहुभाषी एआई सहायता को निश्चित नीति सत्यापन के साथ जोड़ती है।',
  'landing.step1Title': 'नागरिक प्रस्तुति',
  'landing.step1Desc': 'नागरिक मराठी, हिन्दी या अंग्रेज़ी में टेक्स्ट या आवाज़ के माध्यम से शिकायत दर्ज करते हैं।',
  'landing.step2Title': 'एआई इनटेक',
  'landing.step2Desc':
    'एआई शिकायत को संरचित करता है, तात्कालिकता पहचानता है और समान पुराने मामले खोजता है।',
  'landing.step3Title': 'नीति सत्यापन',
  'landing.step3Desc':
    'निश्चित नीति नियम पात्रता, जोखिम स्तर और एस्केलेशन मानकों की जाँच करते हैं।',
  'landing.step4Title': 'विभाग रूटिंग',
  'landing.step4Desc': 'स्वीकृत कार्रवाइयाँ संबंधित नगर या नागरिक विभाग को स्पष्ट रूप से भेजी जाती हैं।',
  'landing.step5Title': 'अधिकारी समाधान',
  'landing.step5Desc':
    'अधिकारी उच्च स्तर के मामलों की समीक्षा करते हैं, परिणाम सत्यापित करते हैं और ऑडिट रिकॉर्ड के साथ बंद करते हैं।',

  // Landing Page - Core Features
  'landing.featuresEyebrow': 'मुख्य विशेषताएँ',
  'landing.featuresHeading': 'नागरिक पैमाने और संस्थागत विश्वास के लिए निर्मित।',
  'landing.feature1Title': 'बहुभाषी शिकायत इनटेक',
  'landing.feature1Desc':
    'मराठी, हिन्दी और अंग्रेज़ी में टेक्स्ट या आवाज़ के माध्यम से नागरिक शिकायतें स्वीकार करता है।',
  'landing.feature2Title': 'समान-मामला खोज',
  'landing.feature2Desc':
    'सही वर्गीकरण के लिए बहुभाषी सिमैंटिक खोज का उपयोग करके प्रासंगिक ऐतिहासिक मामले खोजता है।',
  'landing.feature3Title': 'निश्चित नीति इंजन',
  'landing.feature3Desc':
    'किसी भी स्वचालित रूटिंग से पहले स्पष्ट और ऑडिट योग्य नियमों का मूल्यांकन करता है।',
  'landing.feature4Title': 'अधिकारी एस्केलेशन',
  'landing.feature4Desc':
    'संवेदनशील, अस्पष्ट या उच्च-प्रभाव वाली शिकायतों को सीधे अधिकृत अधिकारियों को भेजता है।',
  'landing.feature5Title': 'SLA जोखिम बुद्धिमत्ता',
  'landing.feature5Desc':
    'समय-सीमा के करीब पहुँच रहे मामलों को चिह्नित करने के लिए समाधान अवधि की निगरानी करता है।',
  'landing.feature6Title': 'घटना समूहीकरण',
  'landing.feature6Desc':
    'प्रणालीगत समस्याओं की पहचान के लिए एक ही क्षेत्र या बुनियादी ढाँचे की शिकायतों को समूहित करता है।',
  'landing.feature7Title': 'व्याख्यात्मक निर्णय कार्ड',
  'landing.feature7Desc':
    'वर्गीकरण के कारण, मेल खाने वाले पूर्व उदाहरण और लागू नीति नियमों को स्पष्ट रूप से दिखाता है।',
  'landing.feature8Title': 'डिज़ाइन द्वारा गोपनीयता',
  'landing.feature8Desc':
    'कठोर सर्वर-साइड सीमाओं के साथ नागरिक इनटेक को आंतरिक अधिकारी टूलिंग से अलग रखता है।',

  // Landing Page - Responsible AI & Final CTA
  'landing.responsibleEyebrow': 'जिम्मेदार एआई',
  'landing.responsibleHeading': 'एआई सहायता करता है। नीति और अधिकारी निर्णय लेते हैं।',
  'landing.responsibleSubtitle':
    'जन शिकायत निवारण में जवाबदेही आवश्यक है। GrievanceGuard संभाव्य एआई सुझावों को निश्चित शासन नियमों से सख्ती से अलग रखता है।',
  'landing.resp1Title': 'नीति की सर्वोच्चता',
  'landing.resp1Desc':
    'एआई वर्गीकरण कभी भी निश्चित नीति नियमों या वैधानिक रूटिंग बाधाओं को दरकिनार नहीं करते।',
  'landing.resp2Title': 'संवेदनशील मामलों का स्वतः बंद न होना',
  'landing.resp2Desc':
    'संवेदनशील, उच्च-जोखिम या नीति-चिह्नित शिकायतें अधिकारी की स्वीकृति के बिना कभी स्वतः बंद नहीं होतीं।',
  'landing.resp3Title': 'पूर्ण ऑडिट योग्यता',
  'landing.resp3Desc':
    'पारदर्शी समीक्षा के लिए प्रत्येक पूर्व उदाहरण, नीति जाँच और अधिकारी हस्तक्षेप को रिकॉर्ड किया जाता है।',
  'landing.finalCtaTitle': 'कार्यक्षेत्र देखने के लिए तैयार हैं?',
  'landing.finalCtaDesc':
    'GrievanceGuard संचालन शेल, विभाग रूटिंग दृश्य और लाइव सेवा स्वास्थ्य निदान देखें।',
  'landing.finalCtaBtn': 'पोर्टल चयन खोलें',

  // Footer
  'footer.description':
    'मराठी, हिन्दी और अंग्रेज़ी में बहुभाषी एआई नागरिक शिकायत निवारण। निश्चित नीति नियमों और मानव अधिकारी निगरानी के साथ निर्मित।',
  'footer.exploreBtn': 'प्लेटफ़ॉर्म देखें',
  'footer.productCol': 'उत्पाद',
  'footer.platformCol': 'प्लेटफ़ॉर्म',
  'footer.responsibleCol': 'जिम्मेदार एआई',
  'footer.submitLink': 'शिकायत दर्ज करें',
  'footer.officerLink': 'अधिकारी डैशबोर्ड',
  'footer.intakeLink': 'नागरिक इनटेक',
  'footer.slaLink': 'SLA निगरानी',
  'footer.oversightLink': 'मानव निगरानी',
  'footer.privacyLink': 'डिज़ाइन द्वारा गोपनीयता',
  'footer.explainableLink': 'स्पष्ट निर्णय',
  'footer.copyright': '© 2026 GrievanceGuard. सर्वाधिकार सुरक्षित।',
  'footer.privacyNotice': 'डिज़ाइन द्वारा गोपनीयता · नागरिक पहचान संचालन रिकॉर्ड से अलग रखी जाती है',
  'footer.compactTagline': '© 2026 GrievanceGuard · बहुभाषी एआई नागरिक शिकायत निवारण',
  'footer.publicOverview': 'सार्वजनिक अवलोकन',

  // Portals & Authentication
  'portal.eyebrow': 'GrievanceGuard प्रवेश',
  'portal.title': 'अपना GrievanceGuard पोर्टल चुनें',
  'portal.subtitle':
    'शिकायत दर्ज और ट्रैक करने के लिए नागरिक पोर्टल, अधिकारियों व विभागीय कर्मचारियों के लिए स्टाफ पोर्टल, या सिस्टम शासन के लिए प्रशासक पोर्टल चुनें।',
  'portal.citizenTitle': 'नागरिक पोर्टल',
  'portal.citizenDesc':
    'नागरिक सेवाओं का उपयोग करें, खाता बनाएँ, मराठी, हिन्दी या अंग्रेज़ी में शिकायत दर्ज करें और प्रगति ट्रैक करें।',
  'portal.citizenBtn': 'नागरिक साइन इन',
  'portal.citizenRegisterBtn': 'नागरिक पंजीकरण',
  'portal.staffTitle': 'स्टाफ पोर्टल',
  'portal.staffDesc':
    'निवारण अधिकारियों और विभागीय कर्मचारियों के लिए आवंटित शिकायतों की समीक्षा और समाधान हेतु अधिकृत साइन इन।',
  'portal.staffBtn': 'स्टाफ साइन इन',
  'portal.adminTitle': 'प्रशासक पोर्टल',
  'portal.adminDesc':
    'उपयोगकर्ताओं, विभागों और शासन सेटिंग्स के प्रबंधन हेतु अधिकृत GrievanceGuard सिस्टम प्रशासकों के लिए प्रतिबंधित साइन इन।',
  'portal.adminBtn': 'प्रशासक साइन इन',
  'portal.adminRestrictedNote': 'केवल अधिकृत सिस्टम प्रशासकों के लिए प्रतिबंधित।',
  'auth.citizenLoginTitle': 'नागरिक पोर्टल साइन इन',
  'auth.citizenLoginSubtitle': 'अपनी शिकायतें देखने और प्रबंधित करने के लिए अपने नागरिक खाते से साइन इन करें।',
  'auth.staffLoginTitle': 'स्टाफ पोर्टल साइन इन',
  'auth.staffLoginSubtitle': 'अपने निवारण अधिकारी या विभागीय कर्मचारी खाते से साइन इन करें।',
  'auth.adminLoginTitle': 'प्रशासक पोर्टल साइन इन',
  'auth.adminLoginSubtitle': 'अधिकृत GrievanceGuard सिस्टम प्रशासकों के लिए प्रतिबंधित साइन इन।',
  'auth.adminRestrictedBadge': 'प्रतिबंधित सिस्टम शासन प्रवेश',
  'auth.registerTitle': 'नागरिक खाता बनाएँ',
  'auth.registerSubtitle':
    'नागरिक शिकायतें दर्ज करने, स्थिति अपडेट प्राप्त करने और समाधान ट्रैक करने के लिए पंजीकरण करें।',
  'auth.fullName': 'पूरा नाम',
  'auth.phone': 'फ़ोन नंबर (वैकल्पिक)',
  'auth.email': 'ईमेल पता',
  'auth.password': 'पासवर्ड',
  'auth.confirmPassword': 'पासवर्ड की पुष्टि करें',
  'auth.forgotPassword': 'पासवर्ड भूल गए?',
  'auth.forgotTitle': 'अपना पासवर्ड रीसेट करें',
  'auth.forgotSubtitle':
    'अपने GrievanceGuard खाते से जुड़ा ईमेल पता दर्ज करें और हम एकल-उपयोग रीसेट लिंक भेजेंगे।',
  'auth.sendResetLink': 'रीसेट लिंक भेजें',
  'auth.sendingResetLink': 'भेजा जा रहा है…',
  'auth.resetTitle': 'नया पासवर्ड चुनें',
  'auth.resetSubtitle': 'कम से कम 8 अक्षरों का एक मजबूत पासवर्ड दर्ज करें।',
  'auth.resetBtn': 'पासवर्ड अपडेट करें',
  'auth.resettingBtn': 'अपडेट हो रहा है…',
  'auth.signingIn': 'साइन इन हो रहा है…',
  'auth.signInBtn': 'साइन इन करें',
  'auth.creatingAccount': 'खाता बनाया जा रहा है…',
  'auth.registerBtn': 'नागरिक खाता बनाएँ',
  'auth.noStaffReg': 'स्टाफ खाते केवल सिस्टम प्रशासकों द्वारा बनाए जाते हैं।',
  'auth.noAdminReg': 'प्रशासक खाते सार्वजनिक रूप से पंजीकृत नहीं किए जा सकते।',
  'auth.sessionExpired': 'आपका सत्र समाप्त हो गया है। कृपया पुनः साइन इन करें।',
  'auth.switchToStaff': 'अधिकारी या विभागीय कर्मचारी हैं? स्टाफ पोर्टल उपयोग करें',
  'auth.switchToAdmin': 'सिस्टम प्रशासक हैं? प्रशासक पोर्टल उपयोग करें',
  'auth.switchToCitizen': 'क्या आप नागरिक हैं? नागरिक पोर्टल उपयोग करें',
  'auth.allPortals': 'सभी पोर्टल देखें',
  'auth.alreadyHaveAccount': 'पहले से खाता है? नागरिक साइन इन',
  'auth.backToSignIn': 'पोर्टल चयन पर वापस जाएँ',

  // Role Sidebars & Shell
  'sidebar.overview': 'अवलोकन',
  'sidebar.grievances': 'शिकायतें',
  'sidebar.myGrievances': 'मेरी शिकायतें',
  'sidebar.submitGrievance': 'शिकायत दर्ज करें',
  'sidebar.trackGrievance': 'शिकायत ट्रैक करें',
  'sidebar.notifications': 'सूचनाएँ',
  'sidebar.profile': 'प्रोफ़ाइल',
  'sidebar.departments': 'विभाग',
  'sidebar.slaMonitoring': 'SLA निगरानी',
  'sidebar.incidentClusters': 'घटना समूह',
  'sidebar.aiOperations': 'एआई संचालन',
  'sidebar.auditLogs': 'ऑडिट लॉग',
  'sidebar.accountManagement': 'खाता प्रबंधन',
  'sidebar.settings': 'सेटिंग्स',
  'sidebar.deptGrievances': 'विभागीय शिकायतें',
  'sidebar.deptActivity': 'विभागीय गतिविधि',
  'sidebar.deptTeam': 'विभागीय टीम',
  'sidebar.deptReports': 'विभागीय रिपोर्ट',
  'sidebar.citizenIntake': 'नागरिक इनटेक',
  'sidebar.roleCitizen': 'नागरिक कार्यक्षेत्र',
  'sidebar.roleOfficer': 'अधिकारी कार्यक्षेत्र',
  'sidebar.roleDepartment': 'विभागीय कार्यक्षेत्र',
  'sidebar.roleAdmin': 'प्रशासक कंसोल',

  // Dashboard & Errors
  'dashboard.totalGrievances': 'कुल शिकायतें',
  'dashboard.pendingReview': 'समीक्षा लंबित',
  'dashboard.underReview': 'समीक्षाधीन',
  'dashboard.inProgress': 'प्रगति पर',
  'dashboard.slaAtRisk': 'SLA जोखिम में',
  'dashboard.resolved': 'समाधान हो गया',
  'dashboard.recentActivity': 'हाल की गतिविधि',
  'dashboard.recentGrievances': 'हाल की शिकायतें',
  'errors.unauthorizedTitle': 'प्रवेश अस्वीकृत',
  'errors.unauthorizedDesc': 'आपके खाते की भूमिका को यह पृष्ठ देखने की अनुमति नहीं है।',
  'errors.notFoundTitle': 'पृष्ठ नहीं मिला',
  'errors.notFoundDesc': 'अनुरोधित GrievanceGuard पृष्ठ नहीं मिल सका।',
  'errors.returnDashboard': 'मेरे कार्यक्षेत्र पर लौटें',
}

const MR_TRANSLATIONS: Record<TranslationKey, string> = {
  // Navigation & Common
  'nav.overview': 'आढावा',
  'nav.howItWorks': 'कार्यपद्धती',
  'nav.features': 'वैशिष्ट्ये',
  'nav.responsibleAi': 'जबाबदार एआय',
  'nav.trackGrievance': 'तक्रार ट्रॅक करा',
  'nav.signIn': 'साइन इन करा',
  'nav.myWorkspace': 'माझे कार्यक्षेत्र',
  'nav.publicSite': 'सार्वजनिक साइट',
  'nav.signOut': 'साइन आउट',
  'nav.openMenu': 'मेनू उघडा',
  'nav.closeMenu': 'मेनू बंद करा',
  'common.loading': 'लोड होत आहे…',
  'common.refresh': 'रीफ्रेश करा',
  'common.backToHome': 'मुख्यपृष्ठावर परत जा',
  'common.retry': 'पुन्हा प्रयत्न करा',
  'common.close': 'बंद करा',
  'common.save': 'जतन करा',
  'common.cancel': 'रद्द करा',
  'common.submit': 'सबमिट करा',
  'common.search': 'शोधा',
  'common.filter': 'फिल्टर',
  'common.all': 'सर्व',
  'common.view': 'पहा',
  'common.inspect': 'तपासा',
  'common.noData': 'कोणत्याही नोंदी आढळल्या नाहीत.',
  'common.notAvailable': 'उपलब्ध नाही',
  'common.verifyingSession': 'सत्र तपासत आहे…',

  // Status, Priority, SLA Labels
  'status.submitted': 'सादर केले',
  'status.under_review': 'पुनरावलोकनाधीन',
  'status.in_progress': 'प्रगतीपथावर',
  'status.resolved': 'निराकरण झाले',
  'status.closed': 'बंद',
  'status.escalated': 'वरिष्ठांकडे पाठवले',
  'status.rejected': 'नाकारले',
  'priority.low': 'कमी',
  'priority.medium': 'मध्यम',
  'priority.high': 'उच्च',
  'priority.critical': 'अतिगंभीर',
  'priority.urgent': 'तातडीचे',
  'sla.ON_TRACK': 'वेळेवर',
  'sla.AT_RISK': 'धोक्यात',
  'sla.BREACHED': 'वेळ मर्यादा भंग',
  'sla.RESOLVED': 'निराकरण झाले',

  // Landing Page - Hero & Trust Strip
  'landing.heroEyebrow': 'बहुभाषिक नागरी तक्रार निवारण प्रणाली',
  'landing.heroTitle': 'प्रत्येक तक्रारीची दखल घेतली गेली पाहिजे.',
  'landing.heroSubtitle':
    'मराठी, हिन्दी किंवा इंग्रजीमध्ये तुमची नागरी तक्रार नोंदवा. एआय तक्रारीची मांडणी करतो आणि धोरण नियम व अधिकारी न्याय्य निवारण सुनिश्चित करतात.',
  'landing.ctaSubmit': 'तक्रार नोंदवा',
  'landing.ctaHowItWorks': 'कार्यपद्धती',
  'landing.ctaPortals': 'साइन इन / पोर्टल',
  'landing.trust1Label': 'मराठी, हिन्दी आणि इंग्रजी',
  'landing.trust1Detail': 'मजकूर आणि आवाजाद्वारे तक्रार नोंदणी',
  'landing.trust2Label': 'मानवी देखरेख प्रणाली',
  'landing.trust2Detail': 'संवेदनशील प्रकरणांचे अधिकारी पुनरावलोकन करतात',
  'landing.trust3Label': 'स्पष्ट आणि पारदर्शक निर्णय',
  'landing.trust3Detail': 'स्पष्ट कारणे आणि मागील उदाहरणे उपलब्ध',
  'landing.trust4Label': 'धोरण-नियंत्रित स्वयंचलन',
  'landing.trust4Detail': 'रूटिंग निश्चित नियमांद्वारे नियंत्रित केले जाते',

  // Landing Page - How It Works
  'landing.howItWorksEyebrow': 'कार्यपद्धती',
  'landing.howItWorksHeading': 'नागरिकांच्या आवाजापासून उत्तरदायी निराकरणापर्यंत.',
  'landing.howItWorksSubtitle':
    'प्रत्येक तक्रार पारदर्शक पाच-टप्प्यांच्या प्रक्रियेतून जाते, जी बहुभाषिक एआय सहाय्याला निश्चित धोरण पडताळणीशी जोडते.',
  'landing.step1Title': 'नागरिक सादरीकरण',
  'landing.step1Desc': 'नागरिक मराठी, हिन्दी किंवा इंग्रजीमध्ये मजकूर किंवा आवाजाद्वारे तक्रार नोंदवतात.',
  'landing.step2Title': 'एआय इनटेक',
  'landing.step2Desc':
    'एआय तक्रारीची रचना करतो, तातडीची गरज ओळखतो आणि मागील समान प्रकरणे शोधतो.',
  'landing.step3Title': 'धोरण पडताळणी',
  'landing.step3Desc':
    'निश्चित धोरण नियम पात्रता, जोखीम पातळी आणि एस्केलेशन अटी तपासतात.',
  'landing.step4Title': 'विभाग रूटिंग',
  'landing.step4Desc': 'मान्यताप्राप्त कृती संबंधित महापालिका किंवा नागरी विभागाकडे पाठवल्या जातात.',
  'landing.step5Title': 'अधिकारी निराकरण',
  'landing.step5Desc':
    'अधिकारी वरिष्ठ प्रकरणांचे पुनरावलोकन करतात, निष्कर्ष पडताळतात आणि ऑडिट नोंदीसह बंद करतात.',

  // Landing Page - Core Features
  'landing.featuresEyebrow': 'मुख्य वैशिष्ट्ये',
  'landing.featuresHeading': 'नागरी व्याप्ती आणि संस्थात्मक विश्वासासाठी निर्मित.',
  'landing.feature1Title': 'बहुभाषिक तक्रार नोंदणी',
  'landing.feature1Desc':
    'मराठी, हिन्दी आणि इंग्रजीमध्ये मजकूर किंवा आवाजाद्वारे नागरी तक्रारी स्वीकारते.',
  'landing.feature2Title': 'समान प्रकरण शोध',
  'landing.feature2Desc':
    'अचूक वर्गीकरणासाठी बहुभाषिक सिमँटिक शोधाद्वारे संबंधित ऐतिहासिक उदाहरणे शोधते.',
  'landing.feature3Title': 'निश्चित धोरण इंजिन',
  'landing.feature3Desc':
    'कोणत्याही स्वयंचलित रूटिंगपूर्वी स्पष्ट आणि ऑडिट करण्यायोग्य नियमांचे मूल्यमापन करते.',
  'landing.feature4Title': 'अधिकारी एस्केलेशन',
  'landing.feature4Desc':
    'संवेदनशील, अस्पष्ट किंवा उच्च-प्रभावी तक्रारी थेट अधिकृत अधिकाऱ्यांकडे पाठवते.',
  'landing.feature5Title': 'SLA जोखीम विश्लेषण',
  'landing.feature5Desc':
    'वेळ मर्यादेजवळ आलेली प्रकरणे समोर आणण्यासाठी निराकरण कालावधीचे निरीक्षण करते.',
  'landing.feature6Title': 'घटना गटीकरण',
  'landing.feature6Desc':
    'यंत्रणात्मक समस्या ओळखण्यासाठी एकाच परिसरातील किंवा पायाभूत सुविधांच्या तक्रारी एकत्र करते.',
  'landing.feature7Title': 'स्पष्टीकरणक्षम निर्णय कार्डे',
  'landing.feature7Desc':
    'वर्गीकरणाचे कारण, जुळणारी मागील उदाहरणे आणि लागू धोरण नियम स्पष्टपणे दाखवते.',
  'landing.feature8Title': 'रचनेपासून गोपनीयता',
  'landing.feature8Desc':
    'कठोर सर्व्हर-साइड सीमांसह नागरिक इनटेक अंतर्गत अधिकारी साधनांपासून वेगळे ठेवते.',

  // Landing Page - Responsible AI & Final CTA
  'landing.responsibleEyebrow': 'जबाबदार एआय',
  'landing.responsibleHeading': 'एआय मदत करतो. धोरण आणि अधिकारी निर्णय घेतात.',
  'landing.responsibleSubtitle':
    'सार्वजनिक तक्रार निवारणासाठी उत्तरदायित्व आवश्यक आहे. GrievanceGuard संभाव्य एआय सूचनांना निश्चित शासन नियमांपासून कटाक्षाने वेगळे ठेवते.',
  'landing.resp1Title': 'धोरण प्राधान्य',
  'landing.resp1Desc':
    'एआय वर्गीकरण कधीही निश्चित धोरण नियम किंवा वैधानिक रूटिंग मर्यादांना ओलांडत नाही.',
  'landing.resp2Title': 'संवेदनशील प्रकरणांचे स्वयंचलित बंद नाही',
  'landing.resp2Desc':
    'संवेदनशील, उच्च-जोखीम किंवा धोरण-चिन्हांकित तक्रारी अधिकाऱ्यांच्या मंजुरीशिवाय कधीही आपोआप बंद केल्या जात नाहीत.',
  'landing.resp3Title': 'पूर्ण ऑडिट क्षमता',
  'landing.resp3Desc':
    'पारदर्शक पुनरावलोकनासाठी प्रत्येक ऐतिहासिक उदाहरण, धोरण तपासणी आणि अधिकारी हस्तक्षेप नोंदवला जातो.',
  'landing.finalCtaTitle': 'कार्यक्षेत्र पाहण्यासाठी तयार आहात?',
  'landing.finalCtaDesc':
    'GrievanceGuard संचालन शेल, विभाग रूटिंग दृश्ये आणि थेट सेवा आरोग्य निदान पहा.',
  'landing.finalCtaBtn': 'पोर्टल निवड उघडा',

  // Footer
  'footer.description':
    'मराठी, हिन्दी आणि इंग्रजीमध्ये बहुभाषिक एआय नागरी तक्रार निवारण. निश्चित धोरण नियम आणि मानवी अधिकारी देखरेखीसह निर्मित.',
  'footer.exploreBtn': 'प्लॅटफॉर्म पहा',
  'footer.productCol': 'उत्पादन',
  'footer.platformCol': 'प्लॅटफॉर्म',
  'footer.responsibleCol': 'जबाबदार एआय',
  'footer.submitLink': 'तक्रार नोंदवा',
  'footer.officerLink': 'अधिकारी डॅशबोर्ड',
  'footer.intakeLink': 'नागरिक इनटेक',
  'footer.slaLink': 'SLA देखरेख',
  'footer.oversightLink': 'मानवी देखरेख',
  'footer.privacyLink': 'रचनेपासून गोपनीयता',
  'footer.explainableLink': 'स्पष्ट निर्णय',
  'footer.copyright': '© 2026 GrievanceGuard. सर्व हक्क राखीव.',
  'footer.privacyNotice': 'रचनेपासून गोपनीयता · नागरिकांची ओळख संचालन नोंदींपासून वेगळी ठेवली जाते',
  'footer.compactTagline': '© 2026 GrievanceGuard · बहुभाषिक एआय नागरी तक्रार निवारण',
  'footer.publicOverview': 'सार्वजनिक आढावा',

  // Portals & Authentication
  'portal.eyebrow': 'GrievanceGuard प्रवेश',
  'portal.title': 'तुमचे GrievanceGuard पोर्टल निवडा',
  'portal.subtitle':
    'तक्रार नोंदवण्यासाठी व ट्रॅक करण्यासाठी नागरिक पोर्टल, अधिकारी व विभागीय कर्मचाऱ्यांसाठी स्टाफ पोर्टल, किंवा प्रणाली व्यवस्थापनासाठी प्रशासक पोर्टल निवडा.',
  'portal.citizenTitle': 'नागरिक पोर्टल',
  'portal.citizenDesc':
    'नागरिक सेवांचा वापर करा, खाते नोंदणी करा, मराठी, हिन्दी किंवा इंग्रजीमध्ये तक्रार नोंदवा आणि प्रगती ट्रॅक करा.',
  'portal.citizenBtn': 'नागरिक साइन इन',
  'portal.citizenRegisterBtn': 'नागरिक नोंदणी',
  'portal.staffTitle': 'स्टाफ पोर्टल',
  'portal.staffDesc':
    'निवारण अधिकारी आणि विभागीय कर्मचाऱ्यांसाठी नेमून दिलेल्या तक्रारींचे पुनरावलोकन आणि निराकरण करण्यासाठी अधिकृत साइन इन.',
  'portal.staffBtn': 'स्टाफ साइन इन',
  'portal.adminTitle': 'प्रशासक पोर्टल',
  'portal.adminDesc':
    'वापरकर्ते, विभाग आणि शासन सेटिंग्ज व्यवस्थापित करण्यासाठी अधिकृत GrievanceGuard प्रणाली प्रशासकांसाठी प्रतिबंधित साइन इन.',
  'portal.adminBtn': 'प्रशासक साइन इन',
  'portal.adminRestrictedNote': 'केवळ अधिकृत प्रणाली प्रशासकांसाठी प्रतिबंधित.',
  'auth.citizenLoginTitle': 'नागरिक पोर्टल साइन इन',
  'auth.citizenLoginSubtitle': 'तुमच्या तक्रारी पाहण्यासाठी आणि व्यवस्थापित करण्यासाठी नागरिक खात्याने साइन इन करा.',
  'auth.staffLoginTitle': 'स्टाफ पोर्टल साइन इन',
  'auth.staffLoginSubtitle': 'तुमच्या निवारण अधिकारी किंवा विभागीय कर्मचारी खात्याने साइन इन करा.',
  'auth.adminLoginTitle': 'प्रशासक पोर्टल साइन इन',
  'auth.adminLoginSubtitle': 'अधिकृत GrievanceGuard प्रणाली प्रशासकांसाठी प्रतिबंधित साइन इन.',
  'auth.adminRestrictedBadge': 'प्रतिबंधित प्रणाली शासन प्रवेश',
  'auth.registerTitle': 'नागरिक खाते तयार करा',
  'auth.registerSubtitle':
    'नागरी तक्रारी नोंदवण्यासाठी, स्थिती अद्यतने मिळवण्यासाठी आणि निराकरण ट्रॅक करण्यासाठी नोंदणी करा.',
  'auth.fullName': 'पूर्ण नाव',
  'auth.phone': 'फोन नंबर (ऐच्छिक)',
  'auth.email': 'ईमेल पत्ता',
  'auth.password': 'पासवर्ड',
  'auth.confirmPassword': 'पासवर्डची पुष्टी करा',
  'auth.forgotPassword': 'पासवर्ड विसरलात?',
  'auth.forgotTitle': 'तुमचा पासवर्ड रीसेट करा',
  'auth.forgotSubtitle':
    'तुमच्या GrievanceGuard खात्याशी जोडलेला ईमेल पत्ता प्रविष्ट करा आणि आम्ही एकल-वापर रीसेट लिंक पाठवू.',
  'auth.sendResetLink': 'रीसेट लिंक पाठवा',
  'auth.sendingResetLink': 'पाठवत आहे…',
  'auth.resetTitle': 'नवीन पासवर्ड निवडा',
  'auth.resetSubtitle': 'किमान 8 वर्णांचा मजबूत पासवर्ड प्रविष्ट करा.',
  'auth.resetBtn': 'पासवर्ड अद्यतनित करा',
  'auth.resettingBtn': 'अद्यतनित करत आहे…',
  'auth.signingIn': 'साइन इन होत आहे…',
  'auth.signInBtn': 'साइन इन करा',
  'auth.creatingAccount': 'खाते तयार करत आहे…',
  'auth.registerBtn': 'नागरिक खाते तयार करा',
  'auth.noStaffReg': 'स्टाफ खाती केवळ प्रणाली प्रशासकांद्वारे तयार केली जातात.',
  'auth.noAdminReg': 'प्रशासक खात्यांची सार्वजनिक नोंदणी करता येत नाही.',
  'auth.sessionExpired': 'तुमचे सत्र कालबाह्य झाले आहे. कृपया पुन्हा साइन इन करा.',
  'auth.switchToStaff': 'अधिकारी किंवा विभागीय कर्मचारी आहात? स्टाफ पोर्टल वापरा',
  'auth.switchToAdmin': 'प्रणाली प्रशासक आहात? प्रशासक पोर्टल वापरा',
  'auth.switchToCitizen': 'तुम्ही नागरिक आहात का? नागरिक पोर्टल वापरा',
  'auth.allPortals': 'सर्व पोर्टल पहा',
  'auth.alreadyHaveAccount': 'आधीपासून खाते आहे? नागरिक साइन इन',
  'auth.backToSignIn': 'पोर्टल निवडीवर परत जा',

  // Role Sidebars & Shell
  'sidebar.overview': 'आढावा',
  'sidebar.grievances': 'तक्रारी',
  'sidebar.myGrievances': 'माझ्या तक्रारी',
  'sidebar.submitGrievance': 'तक्रार नोंदवा',
  'sidebar.trackGrievance': 'तक्रार ट्रॅक करा',
  'sidebar.notifications': 'सूचना',
  'sidebar.profile': 'प्रोफाइल',
  'sidebar.departments': 'विभाग',
  'sidebar.slaMonitoring': 'SLA देखरेख',
  'sidebar.incidentClusters': 'घटना गट',
  'sidebar.aiOperations': 'एआय कार्यप्रणाली',
  'sidebar.auditLogs': 'ऑडिट नोंदी',
  'sidebar.accountManagement': 'खाते व्यवस्थापन',
  'sidebar.settings': 'सेटिंग्ज',
  'sidebar.deptGrievances': 'विभागीय तक्रारी',
  'sidebar.deptActivity': 'विभागीय हालचाली',
  'sidebar.deptTeam': 'विभागीय पथक',
  'sidebar.deptReports': 'विभागीय अहवाल',
  'sidebar.citizenIntake': 'नागरिक तक्रार नोंदणी',
  'sidebar.roleCitizen': 'नागरिक कार्यक्षेत्र',
  'sidebar.roleOfficer': 'अधिकारी कार्यक्षेत्र',
  'sidebar.roleDepartment': 'विभागीय कार्यक्षेत्र',
  'sidebar.roleAdmin': 'प्रशासक कन्सोल',

  // Dashboard & Errors
  'dashboard.totalGrievances': 'एकूण तक्रारी',
  'dashboard.pendingReview': 'पुनरावलोकन प्रलंबित',
  'dashboard.underReview': 'पुनरावलोकनाधीन',
  'dashboard.inProgress': 'प्रगतीपथावर',
  'dashboard.slaAtRisk': 'SLA धोक्यात',
  'dashboard.resolved': 'निराकरण झाले',
  'dashboard.recentActivity': 'अलीकडील हालचाली',
  'dashboard.recentGrievances': 'अलीकडील तक्रारी',
  'errors.unauthorizedTitle': 'प्रवेश नाकारला',
  'errors.unauthorizedDesc': 'तुमच्या खात्याच्या भूमिकेला हे पृष्ठ पाहण्याची परवानगी नाही.',
  'errors.notFoundTitle': 'पृष्ठ सापडले नाही',
  'errors.notFoundDesc': 'विनंती केलेले GrievanceGuard पृष्ठ सापडू शकले नाही.',
  'errors.returnDashboard': 'माझ्या कार्यक्षेत्रावर परत जा',
}

export const TRANSLATIONS: Record<UiLanguage, Record<TranslationKey, string>> = {
  en: EN_TRANSLATIONS,
  hi: HI_TRANSLATIONS,
  mr: MR_TRANSLATIONS,
}
