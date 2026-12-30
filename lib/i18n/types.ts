export type Locale = 'en' | 'lt';

export interface Dictionary {
  // Nav
  nav: {
    bookAPro: string;
    logIn: string;
    signUp: string;
    home: string;
    findPros: string;
    dashboard: string;
    myAccount: string;
    messages: string;
    logOut: string;
  };

  // Homepage hero
  hero: {
    eyebrow: string;
    headline: string;
    headlineHighlight: string;
    searchPlaceholder: string;
    search: string;
    popular: string;
    markUrgent: string;
    urgent: string;
    verified: string;
    professionalsInVilnius: string;
    topRated: string;
    customerRating: string;
  };

  // Categories
  categories: {
    plumber: string;
    electrician: string;
    cleaning: string;
    handyman: string;
    movingHelp: string;
    furnitureAssembly: string;
  };

  categoryDescs: {
    plumber: string;
    electrician: string;
    cleaning: string;
    handyman: string;
    movingHelp: string;
    furnitureAssembly: string;
  };

  // Services section
  services: {
    label: string;
    viewAll: string;
    bookNow: string;
    explore: string;
    priceFrom: string;
  };

  // How it works
  howItWorks: {
    title: string;
    step1: { title: string; desc: string };
    step2: { title: string; desc: string };
    step3: { title: string; desc: string };
    exampleDesc: string;
    view: string;
    accept: string;
    aboutOneHour: string;
    aboutTwoHours: string;
    booked: string;
    when: string;
    chatOpen: string;
    chargedToday: string;
    holdOnly: string;
    directBefore: string;
    directLink: string;
    directAfter: string;
    exampleNote: string;
    play: string;
    pause: string;
  };

  // Meet our pros
  meetPros: {
    label: string;
    title: string;
    subtitle: string;
    viewAll: string;
    jobs: string;
    reviews: string;
    noReviewsYet: string;
    viewProfile: string;
  };

  // Testimonials
  testimonials: {
    label: string;
    title: string;
    subtitle: string;
    seeMore: string;
  };

  siteNav: {
    services: string;
    topRated: string;
    findAPro: string;
    howItWorks: string;
  };

  topPros: {
    title: string;
    accent: string;
    subtitle: string;
    viewAllCount: string;
    directory: string;
    hint: string;
    rating: string;
    noRating: string;
    completed: string;
    startingRate: string;
    byQuote: string;
    perHour: string;
    jobsOne: string;
    jobsMany: string;
    requestQuote: string;
    fullProfile: string;
    preview: string;
    close: string;
    label: string;
    columns: string;
    respondsHours: string;
    respondsMinutes: string;
    showing: string;
    exampleNote: string;
    mapNote: string;
  };

  closing: {
    title: string;
    accent: string;
    browse: string;
  };

  // Footer
  footer: {
    forCustomers: string;
    browseServices: string;
    howItWorks: string;
    forProfessionals: string;
    joinAsAPro: string;
    support: string;
    contact: string;
        copyright: string;
    company: string;
    about: string;
    terms: string;
    privacy: string;
    postARequest: string;
  };

  // Recent bookings
  bookings: {
    recentBookings: string;
    pickUpWhereYouLeftOff: string;
    viewAll: string;
    professional: string;
    homeService: string;
  };

  // Common
  common: {
    loading: string;
    error: string;
    noResults: string;
    save: string;
    cancel: string;
    confirm: string;
    back: string;
    next: string;
    submit: string;
    delete: string;
    edit: string;
    verified: string;
    profile: string;
    backToDashboard: string;
    networkError: string;
    photoStorageUnavailable: string;
    date: string;
    time: string;
    address: string;
    optional: string;
  };

  // Auth
  auth: {
    loginTitle: string;
    loginSubtitle: string;
    email: string;
    password: string;
    loginButton: string;
    noAccount: string;
    signUpLink: string;
    registerTitle: string;
    registerSubtitle: string;
    name: string;
    confirmPassword: string;
    registerButton: string;
    haveAccount: string;
    loginLink: string;
    customerRole: string;
    providerRole: string;
    customerDesc: string;
    providerDesc: string;
  };

  // Account verification, resend, and password reset
  authFlow: {
    // Register — channel choice + phone
    verifyByLabel: string;
    channelEmail: string;
    channelSms: string;
    phone: string;
    phonePlaceholder: string;
    passwordHint: string;
    invalidEmail: string;
    invalidPhone: string;
    passwordTooShort: string;

    // Verify page
    verifyEmailTitle: string;
    verifyEmailBody: string;
    verifySmsTitle: string;
    verifySmsBody: string;
    spamNote: string;
    codeLabel: string;
    codePlaceholder: string;
    verifyButton: string;
    codeInvalid: string;
    resendButton: string;
    resendSent: string;
    resendCooldownPrefix: string;
    resendThrottled: string;
    backToLogin: string;

    // Login banners
    verifiedSuccess: string;
    registeredSuccess: string;
    verifiedFailed: string;
    unverifiedError: string;
    resendVerification: string;
    forgotPassword: string;

    // Forgot password
    forgotTitle: string;
    forgotSubtitle: string;
    forgotButton: string;
    forgotSent: string;
    forgotUnavailable: string;

    // Reset password
    resetTitle: string;
    resetSubtitle: string;
    newPassword: string;
    confirmNewPassword: string;
    resetButton: string;
    resetSuccess: string;
    resetMismatch: string;
    resetMissingToken: string;
    goToLogin: string;

    // Password visibility toggle (aria-labels)
    showPassword: string;
    hidePassword: string;

    genericError: string;
  };

  // Right-hand showcase panel on the auth screens (components/AuthShowcase)
  authShowcase: {
    loginTitle: string;
    loginSubtitle: string;
    registerCustomerTitle: string;
    registerCustomerSubtitle: string;
    registerProviderTitle: string;
    registerProviderSubtitle: string;
    verifyTitle: string;
    verifySubtitle: string;
    forgotTitle: string;
    forgotSubtitle: string;
    resetTitle: string;
    resetSubtitle: string;
  };

  // Hero "Your project / Your Way" card
  heroCard: {
    heading: string;
    headingHighlight: string;
    desc: string;
    findAProTitle: string;
    findAProDesc: string;
    postRequestTitle: string;
    postRequestDesc: string;
    urgentTitle: string;
    urgentDesc: string;
    priorityBadge: string;
  };

  // Service cards (per-card copy)
  serviceCards: {
    plumbing:   { title: string; desc: string };
    electrical: { title: string; desc: string };
    cleaning:   { title: string; desc: string };
    repairs:    { title: string; desc: string };
    logistics:  { title: string; desc: string };
    assembly:   { title: string; desc: string };
  };

  // Trust card on phones
  trustShort: {
    charge: { title: string; desc: string };
    pricing: { title: string; desc: string };
    verified: { title: string; desc: string };
    dispute: { title: string; desc: string };
    stripe: string;
  };

  // Payment story panel (md+)
  trustPanel: {
    title1: string;
    title2: string;
    desc: string;
    verified: { title: string; desc: string };
    pricing: { title: string; desc: string };
    dispute: { title: string; desc: string };
    exampleLabel: string;
    exampleTitle: string;
    stepBook: { title: string; desc: string };
    stepJob: { title: string; desc: string };
    stepDone: { title: string; desc: string };
    held: string;
    charged: string;
    price: string;
    fee: string;
    total: string;
    holdReleased: string;
    due: string;
    holdNote: string;
  };

  // Trust banner (carousel + Built for Trust section)
  trustBanner: {
    verifiedTitle: string;
  };

  // Browse page
  browse: {
    title: string;
    subtitle: string;
    all: string;
    topRated: string;
    searchPlaceholder: string;
    noProvidersFound: string;
    categoriesLabel: string;
    sortByLabel: string;
    tryDifferent: string;
    clearFilters: string;
    accent: string;
    mostJobs: string;
  };

  // Category landing page (app/category/[slug])
  categoryPage: {
    notFoundTitle: string;
    notFoundDesc: string;
    proAvailable: string;      // "{n} pro available in Vilnius" — singular
    prosAvailable: string;     // "{n} pros available in Vilnius" — plural
    prosInPrefix: string;      // "Pros in {category}"
    emptyProsDesc: string;
    postJob: string;
  };

  // New-request wizard (app/requests/new)
  wizard: {
    stepService: string;
    stepType: string;
    stepDetails: string;
    stepSchedule: string;
    stepReview: string;
    timeMorning: string;
    timeMorningSub: string;
    timeAfternoon: string;
    timeAfternoonSub: string;
    timeEvening: string;
    timeEveningSub: string;
    timeFlexible: string;
    timeFlexibleSub: string;
    step1Title: string;
    step1Subtitle: string;
    step2Fallback: string;
    step2Subtitle: string;
    somethingElse: string;
    step3Title: string;
    step3Subtitle: string;
    descLabel: string;
    descPlaceholder: string;
    charHint: string;
    photosLabel: string;
    optional: string;
    addPhoto: string;
    photoAttached: string;
    photosAttached: string;
    markUrgent: string;
    urgentOn: string;
    urgentOff: string;
    step4Title: string;
    step4Subtitle: string;
    addressLabel: string;
    addressPlaceholder: string;
    dateLabel: string;
    timeLabel: string;
    budgetLabel: string;
    budgetPlaceholder: string;
    budgetHint: string;
    step5Title: string;
    step5SubtitleDirect: string;
    step5SubtitleOpen: string;
    toPrefix: string;
    toSuffix: string;
    chosenProFallback: string;
    change: string;
    reviewDescription: string;
    reviewBudget: string;
    reviewPhotos: string;
    calloutPrefix: string;
    calloutBold: string;
    stepLabel: string;
    stepOf: string;
    continueBtn: string;
    postRequest: string;
    uploadFailed: string;
    uploadFailedNetwork: string;
    submitFailed: string;
  };

  // Quote inbox (app/requests/[id])
  quoteInbox: {
    title: string;
    notFound: string;
    budgetLabel: string;
    priceRangeLabel: string;
    priceRangeHint: string;
    acceptedTitle: string;
    acceptedHint: string;
    viewBooking: string;
    waitingForPrefix: string;
    waitingForSuffix: string;
    directWaitingDesc: string;
    notHearingBack: string;
    postOpenRequest: string;
    toReachAll: string;
    prosSuffix: string;
    waitingTitle: string;
    waitingDesc: string;
    expiredSingular: string;
    expiredPlural: string;
    checkForUpdates: string;
    quoteReceived: string;
    quotesReceived: string;
    bestMatch: string;
    etaLabel: string;
    today: string;
    expired: string;
    expiresIn: string;
    minutesShort: string;
    hoursShort: string;
    daysShort: string;
    lowest: string;
    highest: string;
    midRange: string;
    acceptQuote: string;
    dismissQuote: string;
    confirmTitle: string;
    confirmDeposit: string;
    othersPrefix: string;
    otherDeclinedSingular: string;
    othersDeclinedPlural: string;
    accept: string;
    updateFailed: string;
    // Availability conflicts returned by POST /api/quotes (409 + errorCode).
    errBlackout: string;
    errDayUnavailable: string;
    errOutsideHours: string;
    errTimeConflict: string;
  };

  // My requests list (app/requests)
  requestsList: {
    title: string;
    newRequest: string;
    emptyTitle: string;
    emptyDesc: string;
    postARequest: string;
    active: string;
    past: string;
    serviceFallback: string;
    quoteSingular: string;
    quotesPlural: string;
  };

  // Bookings list (app/bookings)
  bookingsList: {
    title: string;
    emptyTitle: string;
    emptyDesc: string;
    browsePros: string;
    ongoing: string;
    completed: string;
    past: string;
    noActiveTitle: string;
    noActiveDesc: string;
  };

  // Booking detail (app/bookings/[id])
  bookingDetail: {
    stepScheduled: string;
    stepInProgress: string;
    stepCompleted: string;
    enRoute: string;
    arrivingSoon: string;
    inPrefix: string;
    day: string;
    days: string;
    hoursShort: string;
    minutesShort: string;
    minutesLong: string;
    notFound: string;
    noChat: string;
    goBack: string;
    bookingFallback: string;
    jobProgress: string;
    providerEta: string;
    canceledNotice: string;
    depositReceived: string;
    finalizing: string;
    paymentCanceled: string;
    depositRequiredTitle: string;
    payDepositBtn: string;
    yourPro: string;
    call: string;
    message: string;
    noPhoneShared: string;
    bookingDetails: string;
    paymentTitle: string;
    originalQuote: string;
    cancellationPolicyLabel: string;
    cancellationPolicyText: string;
    rateExperience: string;
    reviewSubmittedTitle: string;
    thanksFeedback: string;
    reviewPlaceholder: string;
    submitReview: string;
    reportIssue: string;
    issuePlaceholder: string;
    submitReport: string;
    needHelp: string;
    contactSupport: string;
    contact: string;
    issueReported: string;
    issueFailed: string;
    updateFailed: string;
    checkoutFailed: string;
    cancelTitle: string;
    keepBooking: string;
    yesCancel: string;
    heroScheduled: string;
    heroInProgress: string;
    heroCompleted: string;
  };

  // Booking & payment lifecycle (customer booking page, provider job page)
  lifecycle: {
    breakdownPrice: string;
    breakdownFee: string;
    breakdownTotalDue: string;
    breakdownTotalCharged: string;
    breakdownHold: string;
    breakdownRefunded: string;
    breakdownFeeCharged: string;
    holdCopy: string;
    holdActiveNote: string;
    processorNote: string;
    finalPaidToast: string;
    finalConfirmingToast: string;
    finalCanceledToast: string;
    stillConfirming: string;
    payNeededTitle: string;
    payNeededBody: string;
    payNeededReason: string;
    payNowBtn: string;
    completionTitle: string;
    completionBody: string;
    completionMarkedOn: string;
    completionPhotosTitle: string;
    completionNoPhotos: string;
    confirmBtn: string;
    confirmChargeNote: string;
    reportProblemBtn: string;
    reportTitle: string;
    reportIntro: string;
    reportReasonLabel: string;
    reportChooseReason: string;
    reasonIncomplete: string;
    reasonQuality: string;
    reasonDamage: string;
    reasonPrice: string;
    reasonOther: string;
    reportDescLabel: string;
    reportDescPlaceholder: string;
    reportSubmit: string;
    evidenceLabel: string;
    evidenceAdd: string;
    evidenceHint: string;
    evidenceRemove: string;
    uploadFailed: string;
    uploadWait: string;
    changeTitle: string;
    changeBody: string;
    changeReason: string;
    changeNewTotal: string;
    changeApprove: string;
    changeDecline: string;
    changeDeclineNote: string;
    proNoShowBtn: string;
    proNoShowTitle: string;
    proNoShowDesc: string;
    proNoShowConfirm: string;
    cancelFree: string;
    cancelLate: string;
    cancelNoHold: string;
    disputeTitle: string;
    disputeBody: string;
    disputeMeta: string;
    canceledByCustomer: string;
    canceledByProvider: string;
    canceledByAdmin: string;
    canceledCustomerNoShow: string;
    canceledProviderNoShow: string;
    outcomeReleased: string;
    outcomeFee: string;
    outcomeRefunded: string;
    outcomeActionRequired: string;
    completedPaid: string;
    completedPending: string;
    completedAuto: string;
    reviewFailed: string;
    markDoneBtn: string;
    markDoneTitle: string;
    markDoneDesc: string;
    markDonePhotos: string;
    markDoneNoPhotos: string;
    markDoneConfirm: string;
    awaitingTitle: string;
    awaitingBody: string;
    awaitingPhotos: string;
    proposeBtn: string;
    proposeTitle: string;
    proposeAmountLabel: string;
    proposeReasonLabel: string;
    proposeReasonPlaceholder: string;
    proposeNet: string;
    proposeSend: string;
    proposalTitle: string;
    proposalBody: string;
    proposalWithdraw: string;
    proposalBlocksDone: string;
    customerNoShowBtn: string;
    customerNoShowTitle: string;
    customerNoShowDesc: string;
    customerNoShowConfirm: string;
    providerCancelBtn: string;
    providerCancelTitle: string;
    providerCancelDesc: string;
    keepJob: string;
    confirmCancelJob: string;
    checklistDeviceNote: string;
    paymentLabel: string;
    actionFailed: string;
    breakdownTotalOwed: string;
    breakdownDepositPaid: string;
    breakdownRemaining: string;
    legacyDepositNote: string;
    cancelLegacyFree: string;
    cancelLegacyLate: string;
    proNoShowLegacyDesc: string;
    outcomeDepositRefunded: string;
    outcomeDepositFee: string;
    providerCancelLegacyDesc: string;
    customerNoShowLegacyDesc: string;
    markDoneTooEarly: string;
  };

  // Messages inbox (app/messages)
  messagesPage: {
    title: string;
    subtitle: string;
    lockedNotice: string;
    messagingLocked: string;
    loadErrorTitle: string;
    loadErrorDesc: string;
    emptyTitle: string;
    emptyDescCustomer: string;
    emptyDescProvider: string;
    noMessagesShort: string;
    youPrefix: string;
    newBadge: string;
    typeMessage: string;
    sendFailed: string;
    sendFailedNetwork: string;
    selectConversation: string;
    selectConversationDesc: string;
    justNow: string;
    agoPrefix: string;
    minutesSuffix: string;
    hoursSuffix: string;
    daysSuffix: string;
  };

  // Shared chat surface (components/shared/chat-view + app/messages)
  chatView: {
    today: string;
    yesterday: string;
    roleProvider: string;
    roleCustomer: string;
    emptyTitle: string;
    emptyDesc: string;
    sharedPhoto: string;
    attachPhoto: string;
    callAction: string;
    eventTimeline: string;
    closeTimeline: string;
    eventQuoteSent: string;
    eventQuoteAccepted: string;
    eventBookingConfirmed: string;
    eventJobStarted: string;
    eventJobCompleted: string;
    eventReviewLeft: string;
    uploadFailed: string;
  };

  // In-inbox negotiation — offer cards, counter modal, system chips
  // (components/OfferCard.tsx, components/shared/chat-view.tsx, app/messages)
  negotiation: {
    chipOffer: string;
    chipCounter: string;
    chipAccepted: string;
    chipDeclined: string;
    byYou: string;
    byPrefix: string;
    waitingPrefix: string;
    waitingSuffix: string;
    estHoursPrefix: string;
    minutesShort: string;
    hoursShort: string;
    daysShort: string;
    expiresInPrefix: string;
    expired: string;
    accept: string;
    counter: string;
    decline: string;
    actionFailed: string;
    acceptedToast: string;
    declinedToast: string;
    counterSentToast: string;
    counterTitle: string;
    counterDesc: string;
    counterPriceLabel: string;
    counterPriceHint: string;
    counterPriceInvalid: string;
    counterNoteLabel: string;
    counterNoteHint: string;
    counterSubmit: string;
    requestLabel: string;
    requestUrgent: string;
    requestBudget: string;
    requestPreferredDate: string;
    sendYourQuote: string;
    awaitQuotePrefix: string;
    awaitQuoteSuffix: string;
    previewNewRequest: string;
    systemBookingCreated: string;
    systemDepositPaid: string;
    systemQuoteAutoDeclined: string;
    payDeposit: string;
    yourTurn: string;
    waiting: string;
    previewOffer: string;
    previewSystem: string;
    openConversation: string;
    viewConversation: string;
    inboxHint: string;
  };

  // Public provider profile (app/providers/[id])
  providerProfile: {
    notFound: string;
    backToBrowse: string;
    title: string;
    instantBook: string;
    statResponse: string;
    statLanguages: string;
    statJobsDone: string;
    statJobs: string;
    responseTime: string;
    rating: string;
    idVerified: string;
    services: string;
    priceFixed: string;
    priceFrom: string;
    priceHourly: string;
    priceOnRequest: string;
    noOfferings: string;
    typicalAvailability: string;
    off: string;
    noHours: string;
    upcomingDaysOff: string;
    timesApproximate: string;
    daySun: string;
    dayMon: string;
    dayTue: string;
    dayWed: string;
    dayThu: string;
    dayFri: string;
    daySat: string;
    reviewsTitle: string;
    noReviews: string;
    moreReviews: string;
    customerFallback: string;
    needHelp: string;
    sendRequestTo: string;
    ctaDescSuffix: string;
    chargedAfterCompletion: string;
    freeCancellation24h: string;
    problemsReviewed: string;
    sendServiceRequest: string;
    thisWeek: string;
    professionalFallback: string;
    inArea: string;
  };

  // Status label vocabularies (ServiceRequest / Booking / Payment)
  statuses: {
    request: {
      NEW: string;
      CHATTING: string;
      QUOTED: string;
      ACCEPTED: string;
      DECLINED: string;
      EXPIRED: string;
    };
    booking: {
      SCHEDULED: string;
      IN_PROGRESS: string;
      COMPLETED: string;
      CANCELED: string;
    };
    payment: {
      PENDING: string;
      DEPOSIT_HELD: string;
      PROCESSING: string;
      PAID: string;
      REFUNDED: string;
      PARTIAL_REFUND: string;
      PAYMENT_FAILED: string;
      RELEASED: string;
      CANCELLATION_FEE: string;
      ACTION_REQUIRED: string;
    };
    quote: {
      PENDING: string;
      ACCEPTED: string;
      DECLINED: string;
      EXPIRED: string;
    };
  };

  // Provider sidebar / top bar (app/provider/layout.tsx)
  providerNav: {
    overview: string;
    work: string;
    business: string;
    account: string;
    dashboard: string;
    leads: string;
    myQuotes: string;
    jobs: string;
    messages: string;
    earnings: string;
    performance: string;
    settings: string;
    support: string;
    verification: string;
    logOut: string;
    notifications: string;
    markAllRead: string;
    markAllAsRead: string;
    moreNotifications: string;
    allCaughtUp: string;
  };

  // Mobile bottom nav (components/MobileNav.tsx) — labels not already in nav.*
  mobileNav: {
    account: string;
    jobs: string;
    stats: string;
  };

  // Provider dashboard (app/provider/dashboard/DashboardClient.tsx)
  providerDashboard: {
    loadErrorBold: string;
    loadErrorRest: string;
    hello: string;
    ctaViewPrefix: string;
    newLeadSingular: string;
    newLeadsPlural: string;
    viewLeads: string;
    browseLeads: string;
    statNewLeads: string;
    statActiveJobs: string;
    statCompleted: string;
    statEarnings: string;
    newTodaySuffix: string;
    noneYet: string;
    inProgressSuffix: string;
    noneScheduled: string;
    allTime: string;
    netEarned: string;
    stepAddPhoto: string;
    stepWriteBio: string;
    stepSetArea: string;
    stepChooseCategories: string;
    stepAddOfferings: string;
    freshLeadSingular: string;
    freshLeadsPlural: string;
    freshLeadMobileRest: string;
    go: string;
    completeVerificationBold: string;
    completeVerificationRest: string;
    profilePrefix: string;
    completeSuffix: string;
    nextPrefix: string;
    freshWaitingSingular: string;
    freshWaitingPlural: string;
    respondHint: string;
    respondNow: string;
    verifyBannerTitle: string;
    verifyBannerDesc: string;
    getVerified: string;
    profileBannerPrefix: string;
    nextStepPrefix: string;
    almostThere: string;
    completeProfilesAttract: string;
    completeProfileBtn: string;
    urgentLeadSingular: string;
    urgentLeadsPlural: string;
    recentLeads: string;
    viewAll: string;
    activeJobs: string;
    emptyLeadsTitle: string;
    emptyLeadsDesc: string;
    noLeadsTitle: string;
    noLeadsDesc: string;
    completeYourProfile: string;
    emptyJobsTitle: string;
    emptyJobsDesc: string;
    browseAvailableLeads: string;
    jobFallback: string;
    quickActions: string;
    manageSettings: string;
    viewEarnings: string;
    completeVerification: string;
    manageVerification: string;
    yourRating: string;
    completedJobsSuffix: string;
    fullPerformance: string;
    jobsDoneSuffix: string;
    viewFullPerformance: string;
    urgent: string;
    respond: string;
  };

  // Lead inbox (app/provider/leads)
  leadsPage: {
    title: string;
    openRequestSingular: string;
    openRequestsPlural: string;
    urgentCountSuffix: string;
    setCategoriesTitle: string;
    setCategoriesDesc: string;
    searchPlaceholder: string;
    filterAll: string;
    filterUrgent: string;
    filterNew: string;
    emptyNoLeadsTitle: string;
    emptyNoMatchesTitle: string;
    emptyNoLeadsDesc: string;
    emptyNoMatchesDesc: string;
    checkProfile: string;
    badgeDirect: string;
    badgeUrgent: string;
    badgeNew: string;
    respondFast: string;
    notSpecified: string;
    sendQuote: string;
    pass: string;
    hoursShortSuffix: string;
  };

  // My Quotes (app/provider/quotes)
  myQuotes: {
    title: string;
    pendingSuffix: string;
    totalSuffix: string;
    emptyTitle: string;
    emptyDesc: string;
    sectionPending: string;
    sectionHistory: string;
    sentPrefix: string;
    viewJob: string;
  };

  // Jobs list (app/provider/jobs)
  jobsPage: {
    title: string;
    filterActive: string;
    filterCompleted: string;
    filterAll: string;
    emptyActiveTitle: string;
    emptyActiveDesc: string;
    emptyCompletedTitle: string;
    emptyCompletedDesc: string;
    emptyAllTitle: string;
    emptyAllDesc: string;
    yourShare: string;
  };

  // Job detail (app/provider/jobs/[bookingId])
  jobDetail: {
    backToJobs: string;
    idLabel: string;
    notFound: string;
    earnings: string;
    scheduled: string;
    duration: string;
    stripeTitle: string;
    customer: string;
    navigate: string;
    jobDetails: string;
    yourEarnings: string;
    estimatedHours: string;
    jobNotes: string;
    checklistTitle: string;
    checkConfirmAddress: string;
    checkInspectScope: string;
    checkBeforePhotos: string;
    checkCompleteJob: string;
    checkCleanUp: string;
    checkAfterPhotos: string;
    checkConfirmCompletion: string;
    documentation: string;
    photoSingular: string;
    photosPlural: string;
    addPhotosDesc: string;
    reportIssueDesc: string;
    startJob: string;
    awaitingDeposit: string;
    updateFailed: string;
    contactAfterSecured: string;
    noPhone: string;
  };

  // Earnings & payouts (app/provider/earnings)
  earningsPage: {
    title: string;
    taxExport: string;
    netEarned: string;
    jobsSuffix: string;
    grossSuffix: string;
    platformFeeShort: string;
    stillProcessing: string;
    pendingLabel: string;
    noPendingEarnings: string;
    totalEarned: string;
    activeJobsSuffix: string;
    settled: string;
    processingSuffix: string;
    feeLabel: string;
    totalSuffix: string;
    monthlyEarnings: string;
    lastPrefix: string;
    monthsSuffix: string;
    firstMonth: string;
    tabOverview: string;
    tabHistory: string;
    tabPayouts: string;
    earningsBreakdown: string;
    grossRevenue: string;
    platformFee: string;
    netEarnings: string;
    payoutNote: string;
    customerFeeNote: string;
    noCompletedTitle: string;
    noCompletedDesc: string;
    paidOut: string;
    processing: string;
    payoutsActive: string;
    connectedViaStripe: string;
    rowMethod: string;
    rowMethodValue: string;
    rowWhen: string;
    rowWhenValue: string;
    rowProcessing: string;
    rowProcessingValue: string;
    rowPlatformFee: string;
    managePayouts: string;
    openingStripe: string;
    setupTitle: string;
    payoutSetupDesc: string;
    setUpPayouts: string;
    setupFailed: string;
    invoicesTitle: string;
    invoicesEmptyTitle: string;
    invoicesEmptyDesc: string;
    invoiceDownload: string;
    stripeReady: string;
    stripePending: string;
    stripeError: string;
    cancellationFee: string;
    cancellationFeesRow: string;
  };

  // Provider settings hub (app/provider/settings — hub only)
  providerSettingsHub: {
    headerAccount: string;
    notVerified: string;
    loadErrorTitle: string;
    loadErrorDesc: string;
    retry: string;
    uploadFailedPrefix: string;
    uploadFailedSuffix: string;
    sectionSetup: string;
    sectionActivity: string;
    sectionSupport: string;
    sectionAccount: string;
    rowProfileSub: string;
    rowServices: string;
    rowServicesSub: string;
    rowAvailability: string;
    rowAvailabilitySub: string;
    invoices: string;
    invoiceSingular: string;
    invoicesPlural: string;
    rowReportIssueSub: string;
    helpCentre: string;
    helpCentreSub: string;
    emailUs: string;
    rowVerificationSub: string;
    rowEarningsSub: string;
    backToSettings: string;
  };

  // Provider profile settings (app/provider/settings/profile)
  providerProfileSettings: {
    title: string;
    description: string;
    save: string;
    savedToast: string;
    saveFailed: string;
    loadFailed: string;
    sectionPublic: string;
    bioLabel: string;
    bioPlaceholder: string;
    bioMinError: string;
    areaLabel: string;
    areaPlaceholder: string;
    areaHint: string;
    languagesLabel: string;
    languagesPlaceholder: string;
    languagesAdd: string;
    languagesHint: string;
    languageRemove: string;
    responseLabel: string;
    response30m: string;
    response1h: string;
    response2h: string;
    responseSameDay: string;
    response24h: string;
    sectionWork: string;
    categoriesTitle: string;
    categoriesHint: string;
    categoriesEmptyTitle: string;
    categoriesEmptyDesc: string;
  };

  // Provider services settings (app/provider/settings/services)
  providerServices: {
    title: string;
    description: string;
    save: string;
    savedToast: string;
    saveFailed: string;
    sectionServices: string;
    offeringsTitle: string;
    countOne: string;
    countMany: string;
    add: string;
    emptyTitle: string;
    emptyDesc: string;
    emptyAction: string;
    nameLabel: string;
    namePlaceholder: string;
    descriptionLabel: string;
    descriptionPlaceholder: string;
    priceLabel: string;
    priceTypeLabel: string;
    priceHourly: string;
    priceFixed: string;
    priceFrom: string;
    remove: string;
    errNameShort: string;
    errDescShort: string;
    errPrice: string;
    fixErrors: string;
    instantBookTitle: string;
    instantBookDesc: string;
  };

  // Provider availability settings (app/provider/settings/availability)
  providerAvailability: {
    title: string;
    description: string;
    save: string;
    savedToast: string;
    saveFailed: string;
    sectionHours: string;
    hoursHint: string;
    dayMonday: string;
    dayTuesday: string;
    dayWednesday: string;
    dayThursday: string;
    dayFriday: string;
    daySaturday: string;
    daySunday: string;
    startLabel: string;
    endLabel: string;
    sectionBuffer: string;
    bufferHint: string;
    bufferNone: string;
    sectionDaysOff: string;
    blackoutHint: string;
    blackoutDateLabel: string;
    blackoutAdd: string;
    blackoutEmpty: string;
    blackoutRemove: string;
    blackoutNeedsDate: string;
    blackoutDuplicate: string;
  };

  // Provider onboarding wizard (app/provider/onboarding)
  onboarding: {
    stepIdentity: string;
    stepBusiness: string;
    stepCredentials: string;
    stepSelfie: string;
    identityTitle: string;
    identitySubtitle: string;
    fullLegalName: string;
    phoneNumber: string;
    nationalIdLabel: string;
    optionalEncrypted: string;
    idPlaceholder: string;
    privacyBold: string;
    privacyNote: string;
    businessTitle: string;
    businessSubtitle: string;
    btSoleTrader: string;
    btSoleTraderDesc: string;
    btCompany: string;
    btCompanyDesc: string;
    btFreelancer: string;
    btFreelancerDesc: string;
    companyName: string;
    companyPlaceholder: string;
    vatNumber: string;
    docsTitle: string;
    docsSubtitle: string;
    docIdCard: string;
    docPassport: string;
    docCertificate: string;
    docInsurance: string;
    optionalTrust: string;
    uploadedCheck: string;
    uploading: string;
    uploadFile: string;
    selfieTitle: string;
    selfieSubtitle: string;
    lookingGood: string;
    reviewIn24h: string;
    takeSelfie: string;
    orTapUpload: string;
    tipsTitle: string;
    tip1: string;
    tip2: string;
    tip3: string;
    doneTitle: string;
    doneDescPrefix: string;
    done24h: string;
    doneDescSuffix: string;
    reviewDocsUploaded: string;
    goToDashboard: string;
    submitForReview: string;
    errNoDocs: string;
    errSubmitFailed: string;
  };

  // Verification status page (app/provider/verification)
  verificationPage: {
    title: string;
    subtitle: string;
    tierBasic: string;
    tierBasicDesc: string;
    tierIdVerified: string;
    tierIdVerifiedDesc: string;
    tierTradeVerified: string;
    tierTradeVerifiedDesc: string;
    tierEnhanced: string;
    tierEnhancedDesc: string;
    statPending: string;
    statApproved: string;
    statRejected: string;
    submittedDocuments: string;
    docId: string;
    docCertificate: string;
    docInsurance: string;
    docSelfie: string;
    stUnderReview: string;
    stApproved: string;
    stRejected: string;
    submittedPrefix: string;
    emptyTitle: string;
    emptyDesc: string;
    startVerification: string;
    rejectedTitle: string;
    rejectedDesc: string;
    resubmit: string;
    pendingTitle: string;
    pendingDesc: string;
  };

  // Quote builder (app/provider/quote/[requestId])
  quoteBuilder: {
    title: string;
    requestSummary: string;
    photoAlt: string;
    lineItemDescription: string;
    lineItemAmount: string;
    removeLineItem: string;
    pricing: string;
    basePrice: string;
    basePriceRequired: string;
    hoursPlaceholder: string;
    optionalLineItems: string;
    itemPlaceholder: string;
    addLineItem: string;
    totalQuote: string;
    notesTerms: string;
    messageToCustomer: string;
    messagePlaceholder: string;
    materialsNoteLabel: string;
    materialsPlaceholder: string;
    exclusionsLabel: string;
    exclusionsPlaceholder: string;
    quoteExpiry: string;
    daysShortBtn: string;
    expiresPrefix: string;
    sendFailed: string;
    sentTitle: string;
    sentDescPrefix: string;
    sentDescSuffix: string;
    backToLeads: string;
    notVerifiedTitle: string;
    notVerifiedBody: string;
    goToVerification: string;
    payoutsTitle: string;
    payoutsBody: string;
    goToPayouts: string;
  };

  // Support & disputes (app/provider/disputes)
  disputesPage: {
    title: string;
    description: string;
    typeQuestion: string;
    types: {
      disputeReviewLabel: string;
      disputeReviewDesc: string;
      refundRequestLabel: string;
      refundRequestDesc: string;
      noShowLabel: string;
      noShowDesc: string;
      paymentLabel: string;
      paymentDesc: string;
      generalLabel: string;
      generalDesc: string;
    };
    sectionDetails: string;
    subjectLabel: string;
    subjectPlaceholder: string;
    descriptionLabel: string;
    descPlaceholderDisputeReview: string;
    descPlaceholderRefund: string;
    descPlaceholderNoShow: string;
    descPlaceholderDefault: string;
    charactersSuffix: string;
    evidenceTitle: string;
    evidenceHint: string;
    submit: string;
    submitFailed: string;
    successTitle: string;
    successTicketId: string;
    successDescPrefix: string;
    successDescHours: string;
    successDescSuffix: string;
    bookingLabel: string;
    bookingNone: string;
    bookingHint: string;
    submitDispute: string;
    disputeSuccessTitle: string;
    disputeSuccessDesc: string;
  };

  // Customer account hub (app/account/AccountClient.tsx)
  accountPage: {
    navProfile: string;
    navActivity: string;
    navServices: string;
    navSupport: string;
    navAccount: string;
    sectionsNav: string;
    roleCustomer: string;
    roleProvider: string;
    roleAdmin: string;
    changePhoto: string;
    uploadFailed: string;
    statBookings: string;
    statSpent: string;
    statReviews: string;
    invoices: string;
    invoiceSingular: string;
    invoicesPlural: string;
    invoicesEmpty: string;
    invoiceServiceFallback: string;
    invoiceDownload: string;
    newRequest: string;
    newRequestSub: string;
    findPros: string;
    findProsSub: string;
    helpCentre: string;
    helpCentreSub: string;
    disputeBooking: string;
    disputeBookingSub: string;
    emailUs: string;
  };
  // Server lifecycle messages (messageCode / warningCode / error code from
  // lib/booking-lifecycle.ts and the upload route), rendered via
  // lib/i18n/server-message.ts. Keys are the server codes verbatim.
  serverMessages: {
    success: {
      ALREADY_PAID: string;
      ALREADY_CHARGED: string;
      AWAITING_CUSTOMER_PAYMENT: string;
      JOB_CONFIRMED: string;
      JOB_CONFIRMED_CHARGED: string;
      JOB_CONFIRMED_NOTHING_DUE: string;
      JOB_CONFIRMED_EXCESS_REFUNDED: string;
      JOB_ALREADY_CONFIRMED: string;
      JOB_STARTED: string;
      JOB_ALREADY_STARTED: string;
      COMPLETION_REQUESTED: string;
      COMPLETION_ALREADY_REQUESTED: string;
      BOOKING_CANCELED: string;
      HOLD_RELEASED: string;
      CANCELLATION_FEE_CAPTURED: string;
      LEGACY_DEPOSIT_REFUNDED: string;
      NO_SHOW_FEE_CAPTURED: string;
      NO_SHOW_HOLD_RELEASED: string;
      NO_SHOW_RECORDED: string;
      CHANGE_PROPOSED: string;
      CHANGE_APPROVED: string;
      CHANGE_DECLINED: string;
      CHANGE_WITHDRAWN: string;
      NO_CHANGE_PENDING: string;
      DISPUTE_OPENED: string;
      DISPUTE_RESOLVED_CHARGE_FULL: string;
      DISPUTE_RESOLVED_PARTIAL_REFUND: string;
      DISPUTE_RESOLVED_FULL_REFUND: string;
      DISPUTE_CLOSED_NO_ACTION: string;
      ALREADY_SETTLED: string;
      DISPUTE_ALREADY_RESOLVED: string;
      NO_PAYMENT_CHANGE: string;
      AMOUNT_DUE_REDUCED: string;
      PARTIAL_REFUND_ISSUED: string;
      FULL_REFUND_ISSUED: string;
      REFUND_ALREADY_ISSUED: string;
    };
    warnings: {
      ACTION_REQUIRED_TICKET: string;
      PAYMENT_FAILED_PAY_LINK: string;
      CARD_DECLINED_PAY_LINK: string;
      PAYMENT_IN_PROGRESS: string;
      PAYMENT_STATE_CONFLICT: string;
      WARNING: string;
    };
    errors: {
      NOTE_REQUIRED: string;
      BAD_REQUEST: string;
      FORBIDDEN: string;
      NOT_FOUND: string;
      MIGRATION_PENDING: string;
      INTERNAL: string;
      CONFLICT: string;
      IN_PROGRESS: string;
      BAD_STATE: string;
      NOT_SECURED: string;
      COMPLETION_TOO_EARLY: string;
      COMPLETION_PENDING: string;
      CHANGE_PENDING: string;
      NOT_REQUESTED: string;
      NOT_DUE: string;
      DISPUTE_OPEN: string;
      NOT_COMPLETED: string;
      NO_PAYMENT: string;
      NOT_CHARGEABLE: string;
      STRIPE_ERROR: string;
      STRIPE_UNAVAILABLE: string;
      REFUND_FAILED: string;
      PAYMENT_PROCESSING: string;
      ALREADY_SECURED: string;
      NOTHING_DUE: string;
      PROVIDER_PAYOUTS_NOT_READY: string;
      PROVIDER_NOT_VERIFIED: string;
      PROVIDER_NOT_FOUND: string;
      BAD_PHOTOS: string;
      BAD_EVIDENCE: string;
      NOT_DISPUTABLE: string;
      TOO_LATE: string;
      OUTSIDE_WINDOW: string;
      TOO_EARLY: string;
      BAD_RESOLUTION: string;
      BAD_AMOUNT: string;
      AMOUNT_MISMATCH: string;
      ALREADY_RESOLVED: string;
      NOTHING_CAPTURED: string;
      NOTHING_LEFT: string;
      SAME_PRICE: string;
      NO_CHANGE: string;
      CHANGED: string;
      STORAGE_NOT_CONFIGURED: string;
      UPLOAD_FAILED: string;
      REQUEST_ID_REQUIRED: string;
      DISPUTE_ALREADY_OPEN: string;
    };
    context: {
      cancelAfterStart: string;
      proUnavailable: string;
      uploadFileFailed: string;
      fileTooLarge: string;
      fileTypeUnsupported: string;
      changeBlockedByDispute: string;
    };
  };
}
