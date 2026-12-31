export interface VoicePersona {
  id: string;
  geminiVoice: string;
  name: string;
  gender: 'female' | 'male' | 'neutral';
  accent: string;
  primaryLanguage: string;
  languageLabel: string;
  styles: string[];
  description: string;
  sampleLine: string;
  regionTag: 'indian' | 'global';
  recommendedEmotion: string;
}

export interface LanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
  group: 'Indian' | 'Global';
  sampleText: string;
}

export interface StudioPreset {
  id: string;
  name: string;
  subtitle: string;
  mode: 'standard' | 'expressive' | 'dual';
  voiceId: string;
  secondVoiceId?: string;
  language: string;
  style: string;
  emotion: string;
  speed: number;
  pitch: number;
  text: string;
}

export interface InterviewRole {
  id: string;
  title: string;
  focus: string;
  questions: string[];
}

export interface PlanDefinition {
  id: 'free' | 'creator' | 'studio';
  name: string;
  audience: string;
  monthlyInr: number;
  yearlyMonthlyInr: number;
  charLimit: number;
  liveSessionsLimit: number;
  customVoicesLimit: number;
  highlights: string[];
}

export const LANGUAGES: LanguageOption[] = [
  {
    code: 'en-IN',
    label: 'English (India)',
    nativeLabel: 'English IN',
    group: 'Indian',
    sampleText: 'Welcome to VoxForge AI. Transform any script into natural, expressive studio narration in seconds.',
  },
  {
    code: 'hi-IN',
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
    group: 'Indian',
    sampleText: 'नमस्ते! वॉक्सफोर्ज एआई में आपका स्वागत है। अब अपने किसी भी टेक्स्ट को प्राकृतिक और प्रभावशाली आवाज़ में बदलें।',
  },
  {
    code: 'hi-Latn',
    label: 'Hinglish',
    nativeLabel: 'Hinglish',
    group: 'Indian',
    sampleText: 'Hey dosto! Aaj hum baat karenge ki kaise aap apni YouTube Shorts aur podcasts ke liye bilkul natural AI voiceover bana sakte hain.',
  },
  {
    code: 'ta-IN',
    label: 'Tamil',
    nativeLabel: 'தமிழ்',
    group: 'Indian',
    sampleText: 'வணக்கம்! உங்கள் எழுத்துக்களை இயல்பான மற்றும் தெளிவான குரலாக மாற்ற வோக்ஸ்ஃபோர்ஜ் ஏஐ உங்களுக்கு உதவுகிறது.',
  },
  {
    code: 'te-IN',
    label: 'Telugu',
    nativeLabel: 'తెలుగు',
    group: 'Indian',
    sampleText: 'నమస్కారం! మీ కథలు మరియు వీడియోల కోసం సహజమైన ఏఐ వాయిస్ ఓవర్లను సులభంగా రూపొందించండి.',
  },
  {
    code: 'bn-IN',
    label: 'Bengali',
    nativeLabel: 'বাংলা',
    group: 'Indian',
    sampleText: 'নমস্কার! আপনার স্ক্রিপ্টকে মাত্র কয়েক সেকেন্ডে জীবন্ত ও স্বাভাবিক কণ্ঠস্বরে রূপান্তর করুন।',
  },
  {
    code: 'mr-IN',
    label: 'Marathi',
    nativeLabel: 'मराठी',
    group: 'Indian',
    sampleText: 'नमस्कार! तुमच्या कथा आणि व्हिडिओसाठी नैसर्गिक आणि प्रभावी आवाज आता काही सेकंदांत तयार करा.',
  },
  {
    code: 'gu-IN',
    label: 'Gujarati',
    nativeLabel: 'ગુજરાતી',
    group: 'Indian',
    sampleText: 'નમસ્તે! તમારા લખાણને કુદરતી અને આકર્ષક અવાજમાં રૂપાંતરિત કરવા માટે વોક્સફોર્જ એઆઈનો ઉપયોગ કરો.',
  },
  {
    code: 'kn-IN',
    label: 'Kannada',
    nativeLabel: 'ಕನ್ನಡ',
    group: 'Indian',
    sampleText: 'ನಮಸ್ಕಾರ! ನಿಮ್ಮ ವೀಡಿಯೊ ಮತ್ತು ಪಾಡ್‌ಕಾಸ್ಟ್‌ಗಳಿಗಾಗಿ ನೈಸರ್ಗಿಕ ಧ್ವನಿಯನ್ನು ಸುಲಭವಾಗಿ ರಚಿಸಿ.',
  },
  {
    code: 'ml-IN',
    label: 'Malayalam',
    nativeLabel: 'മലയാളം',
    group: 'Indian',
    sampleText: 'നമസ്കാരം! നിങ്ങളുടെ വീഡിയോകൾക്കും കഥകൾക്കും സ്വാഭാവികമായ ശബ്ദം എളുപ്പത്തിൽ സൃഷ്ടിക്കാം.',
  },
  {
    code: 'pa-IN',
    label: 'Punjabi',
    nativeLabel: 'ਪੰਜਾਬੀ',
    group: 'Indian',
    sampleText: 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ! ਆਪਣੀ ਸਕ੍ਰਿਪਟ ਨੂੰ ਕੁਦਰਤੀ ਅਤੇ ਦਮਦਾਰ ਆਵਾਜ਼ ਵਿੱਚ ਤੁਰੰਤ ਬਦਲੋ।',
  },
  {
    code: 'en-US',
    label: 'English (US)',
    nativeLabel: 'English US',
    group: 'Global',
    sampleText: 'Good sound builds instant trust. Write your script, pick a voice persona, and render broadcast-ready audio.',
  },
  {
    code: 'en-GB',
    label: 'English (UK)',
    nativeLabel: 'English UK',
    group: 'Global',
    sampleText: 'Craft compelling documentary narration, audiobooks, and crisp product walkthroughs with natural cadence.',
  },
  {
    code: 'es-ES',
    label: 'Spanish',
    nativeLabel: 'Español',
    group: 'Global',
    sampleText: 'Hola, bienvenido a VoxForge AI. Convierte cualquier guion en una narración natural con matices reales.',
  },
  {
    code: 'fr-FR',
    label: 'French',
    nativeLabel: 'Français',
    group: 'Global',
    sampleText: 'Bonjour et bienvenue. Transformez vos textes en voix naturelles et expressives en quelques secondes.',
  },
  {
    code: 'de-DE',
    label: 'German',
    nativeLabel: 'Deutsch',
    group: 'Global',
    sampleText: 'Willkommen bei VoxForge AI. Verwandeln Sie Ihre Skripte in klare, natürliche Studioaufnahmen.',
  },
  {
    code: 'ja-JP',
    label: 'Japanese',
    nativeLabel: '日本語',
    group: 'Global',
    sampleText: 'VoxForge AIへようこそ。あらゆる台本を自然で表現豊かなスタジオ音声に変換できます。',
  },
];

export const EMOTIONS = [
  'Natural',
  'Warm & Friendly',
  'Professional',
  'Cheerful',
  'Storytelling',
  'Dramatic',
  'Calm & Soothing',
  'Energetic Creator',
];

export const SPEAKING_STYLES = [
  'Conversational',
  'News Anchor',
  'YouTube Shorts',
  'Audiobook Narrator',
  'Documentary',
  'Product Commercial',
  'Podcast Host',
  'Explainer Tutor',
];

export const VOICE_CATALOG: VoicePersona[] = [
  {
    id: 'ananya-kore',
    geminiVoice: 'Kore',
    name: 'Ananya',
    gender: 'female',
    accent: 'Neutral Indian / Global',
    primaryLanguage: 'en-IN',
    languageLabel: 'Hindi · English · Hinglish',
    styles: ['Professional', 'Warm', 'Conversational'],
    description: 'Clear, poised alto voice ideal for product explainers, Hindi narration, and news briefs.',
    sampleLine: 'Namaste! Welcome to your daily briefing, delivered with clarity and calm precision.',
    regionTag: 'indian',
    recommendedEmotion: 'Professional',
  },
  {
    id: 'arjun-puck',
    geminiVoice: 'Puck',
    name: 'Arjun',
    gender: 'male',
    accent: 'Urban Indian / Global',
    primaryLanguage: 'hi-Latn',
    languageLabel: 'Hinglish · English · Hindi',
    styles: ['Cheerful', 'YouTube Shorts', 'Energetic'],
    description: 'Bright, dynamic creator tone built for reels, tech explainers, and punchy YouTube Shorts hooks.',
    sampleLine: 'Dosto, agar aapki video ki first three seconds strong hain, toh retention double ho jata hai!',
    regionTag: 'indian',
    recommendedEmotion: 'Energetic Creator',
  },
  {
    id: 'kavya-zephyr',
    geminiVoice: 'Zephyr',
    name: 'Kavya',
    gender: 'female',
    accent: 'Soft Studio',
    primaryLanguage: 'en-IN',
    languageLabel: 'English · Tamil · Telugu',
    styles: ['Storytelling', 'Calm', 'Warm'],
    description: 'Airy, empathetic voice that shines in guided coaching, audiobooks, and thoughtful interviews.',
    sampleLine: 'Take a breath, slow down slightly on key numbers, and let your main idea land clearly.',
    regionTag: 'indian',
    recommendedEmotion: 'Warm & Friendly',
  },
  {
    id: 'vikram-charon',
    geminiVoice: 'Charon',
    name: 'Vikram',
    gender: 'male',
    accent: 'Deep Baritone',
    primaryLanguage: 'hi-IN',
    languageLabel: 'Hindi · Marathi · English',
    styles: ['Dramatic', 'Documentary', 'Storytelling'],
    description: 'Rich, resonant low register crafted for Hindi documentaries, cinema trailers, and long narration.',
    sampleLine: 'रात के सन्नाटे में, एक छोटा सा विचार पूरे इतिहास की दिशा बदल सकता है।',
    regionTag: 'indian',
    recommendedEmotion: 'Dramatic',
  },
  {
    id: 'rohan-fenrir',
    geminiVoice: 'Fenrir',
    name: 'Rohan',
    gender: 'male',
    accent: 'Confident Crisp',
    primaryLanguage: 'en-US',
    languageLabel: 'English · Bengali · Punjabi',
    styles: ['Professional', 'Podcast', 'Explainer'],
    description: 'Grounded, articulate voice with strong consonant clarity for podcasts and technical tutorials.',
    sampleLine: 'Let us break down how distributed queues eliminate latency spikes under heavy traffic.',
    regionTag: 'global',
    recommendedEmotion: 'Professional',
  },
  {
    id: 'meera-aoede',
    geminiVoice: 'Aoede',
    name: 'Meera',
    gender: 'female',
    accent: 'Melodic Warm',
    primaryLanguage: 'hi-IN',
    languageLabel: 'Hindi · Gujarati · English',
    styles: ['Storytelling', 'Emotional', 'Audiobook'],
    description: 'Expressive, lyrical delivery tailored for fiction, heartfelt brand stories, and regional ads.',
    sampleLine: 'Every story carries a rhythm of its own — you just have to listen closely enough to hear it.',
    regionTag: 'indian',
    recommendedEmotion: 'Storytelling',
  },
  {
    id: 'claire-leda',
    geminiVoice: 'Leda',
    name: 'Claire',
    gender: 'female',
    accent: 'Transatlantic Clear',
    primaryLanguage: 'en-US',
    languageLabel: 'English · French · Spanish',
    styles: ['Natural', 'Cheerful', 'Commercial'],
    description: 'Youthful, upbeat tone great for SaaS walkthroughs, launch demos, and modern ads.',
    sampleLine: 'Ship faster with expressive voiceovers tailored directly to your audience in one click.',
    regionTag: 'global',
    recommendedEmotion: 'Cheerful',
  },
  {
    id: 'marcus-orus',
    geminiVoice: 'Orus',
    name: 'Marcus',
    gender: 'male',
    accent: 'Authoritative Warm',
    primaryLanguage: 'en-GB',
    languageLabel: 'English UK · German · Global',
    styles: ['Documentary', 'News Anchor', 'Dramatic'],
    description: 'Measured, documentary-grade cadence suitable for keynote intros and executive briefings.',
    sampleLine: 'Across three decades of computing, the interface has steadily disappeared into natural speech.',
    regionTag: 'global',
    recommendedEmotion: 'Professional',
  },
  {
    id: 'nina-callirrhoe',
    geminiVoice: 'Callirrhoe',
    name: 'Nina',
    gender: 'female',
    accent: 'Bright Conversational',
    primaryLanguage: 'en-US',
    languageLabel: 'English · Japanese · Global',
    styles: ['Conversational', 'Podcast', 'Friendly'],
    description: 'Relaxed, easy-listening cadence ideal for casual co-host podcasts and onboarding tours.',
    sampleLine: 'Wait — did you notice how natural that pause sounded right before the punchline?',
    regionTag: 'global',
    recommendedEmotion: 'Warm & Friendly',
  },
  {
    id: 'dev-alnilam',
    geminiVoice: 'Alnilam',
    name: 'Dev',
    gender: 'male',
    accent: 'Calm Studio',
    primaryLanguage: 'kn-IN',
    languageLabel: 'Kannada · Telugu · English',
    styles: ['Explainer', 'Calm', 'Audiobook'],
    description: 'Steady, patient pace suited for education modules, long-form lectures, and IVR prompts.',
    sampleLine: 'Press one to track your order, or stay on the line to speak with our support specialist.',
    regionTag: 'indian',
    recommendedEmotion: 'Calm & Soothing',
  },
];

export const STUDIO_PRESETS: StudioPreset[] = [
  {
    id: 'yt-shorts',
    name: 'YouTube Shorts Hook',
    subtitle: 'Fast, punchy Hinglish creator voice',
    mode: 'expressive',
    voiceId: 'arjun-puck',
    language: 'hi-Latn',
    style: 'YouTube Shorts',
    emotion: 'Energetic Creator',
    speed: 1.08,
    pitch: 2,
    text: '<breath> Ruko! Sirf 30 seconds mein jaano kaise top creators apni normal script ko viral voiceover mein badalte hain. Tip number one: pehli line mein seedha curiosity hook rakho. <laugh> Baaki magic voice rhythm kar degi!',
  },
  {
    id: 'story-hindi',
    name: 'Hindi Storytelling',
    subtitle: 'Cinematic baritone with natural pauses',
    mode: 'expressive',
    voiceId: 'vikram-charon',
    language: 'hi-IN',
    style: 'Documentary',
    emotion: 'Dramatic',
    speed: 0.94,
    pitch: -2,
    text: 'सालों पहले, जब शहर की गलियां शांत हो चुकी थीं... <breath> एक पुराने रेडियो स्टेशन से अचानक एक ऐसी आवाज़ सुनाई दी, जिसने हर सुनने वाले को हैरान कर दिया।',
  },
  {
    id: 'podcast-duo',
    name: 'Dual-Speaker Podcast',
    subtitle: 'Backchannel dialogue via Flash TTS',
    mode: 'dual',
    voiceId: 'arjun-puck',
    secondVoiceId: 'ananya-kore',
    language: 'en-IN',
    style: 'Podcast Host',
    emotion: 'Warm & Friendly',
    speed: 1.0,
    pitch: 0,
    text: 'Arjun: Welcome back to Creator Sound Lab! <breath> Today we are testing live multilingual speech models.\nAnanya: That is right, |yeah| and the pacing shift between English and Hindi finally feels genuinely human.',
  },
  {
    id: 'long-narration',
    name: 'Long Narration',
    subtitle: 'Warm, balanced audiobook pace',
    mode: 'standard',
    voiceId: 'kavya-zephyr',
    language: 'en-US',
    style: 'Audiobook Narrator',
    emotion: 'Calm & Soothing',
    speed: 0.96,
    pitch: 0,
    text: 'Chapter One. Good speaking rarely relies on volume. Instead, clarity comes from knowing when to trim extra words, when to slow down for a crucial number, and when to leave a full beat of silence so the listener can absorb the point.',
  },
  {
    id: 'product-promo',
    name: 'SaaS Launch Promo',
    subtitle: 'Crisp commercial delivery',
    mode: 'standard',
    voiceId: 'claire-leda',
    language: 'en-US',
    style: 'Product Commercial',
    emotion: 'Cheerful',
    speed: 1.04,
    pitch: 1,
    text: 'Meet VoxForge AI — your complete studio for natural narration, expressive regional dubbing, and real-time voice coaching. Write once, hear it clearly, and export studio WAV or MP3 in seconds.',
  },
];

export const INTERVIEW_ROLES: InterviewRole[] = [
  {
    id: 'software-engineer',
    title: 'Software Engineer',
    focus: 'System trade-offs, debugging stories, and technical clarity',
    questions: [
      'Tell me about a tricky production bug you tracked down and how you resolved it.',
      'How would you design a rate limiter for an API serving ten thousand requests per second?',
      'Walk me through a technical decision where you had to balance speed against maintainability.',
    ],
  },
  {
    id: 'product-manager',
    title: 'Product Manager',
    focus: 'Prioritization, metrics, and crisp stakeholder framing',
    questions: [
      'Tell me about a time you said no to a popular feature request and how you explained the trade-off.',
      'If user sign-ups jumped 40% but week-one retention dropped, how would you diagnose it?',
      'How do you decide what makes it into the first version of a new product?',
    ],
  },
  {
    id: 'data-scientist',
    title: 'Data Scientist',
    focus: 'Experimental rigor, storytelling with data, and business impact',
    questions: [
      'Explain a complex model or analysis you built as if speaking to a non-technical VP.',
      'How do you check whether an A/B test result is trustworthy before recommending a launch?',
      'Describe a dataset problem that completely changed the direction of your project.',
    ],
  },
  {
    id: 'frontend-developer',
    title: 'Frontend Developer',
    focus: 'Performance, accessibility, and component architecture',
    questions: [
      'How do you diagnose and fix a page that feels sluggish on mid-range mobile phones?',
      'Tell me about an accessibility improvement you championed and how you tested it.',
      'When do you keep state local to a component versus lifting it into a shared store?',
    ],
  },
  {
    id: 'ux-designer',
    title: 'UX Designer',
    focus: 'User research synthesis, iteration, and rationale',
    questions: [
      'Walk me through a design that failed in usability testing and how you pivoted.',
      'How do you handle a stakeholder who disagrees with your research findings?',
      'What details separate a merely clean interface from one that feels effortless?',
    ],
  },
  {
    id: 'sales-executive',
    title: 'Sales & Partnerships',
    focus: 'Discovery, objection handling, and concise value pitching',
    questions: [
      'Pitch a product you genuinely admire in under sixty seconds.',
      'How do you respond when a prospect says your pricing is higher than a competitor?',
      'Tell me about a deal that stalled and what you did to re-engage the buyer.',
    ],
  },
  {
    id: 'custom',
    title: 'Custom Role',
    focus: 'Practice for any specific job title or upcoming pitch',
    questions: [
      'Give me a confident sixty-second introduction highlighting your most relevant impact.',
      'What is the single biggest challenge you expect in this role and how would you tackle it?',
      'Tell me about a project outcome you are genuinely proud of.',
    ],
  },
];

export const PLANS: PlanDefinition[] = [
  {
    id: 'free',
    name: 'Starter Free',
    audience: 'For exploring AI voices and practice runs',
    monthlyInr: 0,
    yearlyMonthlyInr: 0,
    charLimit: 10000,
    liveSessionsLimit: 5,
    customVoicesLimit: 1,
    highlights: [
      '10,000 characters per month',
      'Standard Hindi, English & Hinglish voices',
      'WAV and MP3 downloads',
      '5 Live Interview Coach sessions / month',
      '1 saved custom voice profile',
    ],
  },
  {
    id: 'creator',
    name: 'Creator Pro',
    audience: 'For YouTubers, educators, and job seekers',
    monthlyInr: 499,
    yearlyMonthlyInr: 399,
    charLimit: 150000,
    liveSessionsLimit: 40,
    customVoicesLimit: 5,
    highlights: [
      '150,000 characters per month',
      'All 17 Indian & global languages',
      'Expressive tags & YouTube Shorts presets',
      '40 Live Interview Coach sessions / month',
      '5 custom voice design profiles',
      'Full audio library & download history',
    ],
  },
  {
    id: 'studio',
    name: 'Studio Ultra',
    audience: 'For agencies, podcasters, and production teams',
    monthlyInr: 1499,
    yearlyMonthlyInr: 1199,
    charLimit: 750000,
    liveSessionsLimit: 200,
    customVoicesLimit: 25,
    highlights: [
      '750,000 characters per month',
      'Dual-speaker podcasting (Flash TTS)',
      'Long-form narration & priority queue',
      '200 Live Interview Coach sessions / month',
      '25 consent-gated voice cloning profiles',
      'Team-ready admin limits & usage logs',
    ],
  },
];

export const EXPRESSIVE_CUES = [
  { label: 'Breath', token: '<breath>' },
  { label: 'Laugh', token: '<laugh>' },
  { label: 'Gasp', token: '<gasp>' },
  { label: 'Short pause', token: '... ' },
  { label: 'Backchannel: yeah', token: '|yeah|' },
  { label: 'Backchannel: mhm', token: '|mhm|' },
];

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
