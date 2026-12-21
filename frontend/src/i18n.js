// i18n.js — English & Khmer translations
// i18n.js — English & Khmer translations for Universal Video Downloader
const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '2.0.0';

export const translations = {
  en: {
    // Hero
    badge:       'Universal Video & Audio Downloader · 1000+ Sites Supported',
    heroTitle:   'Download Any Video to',
    heroSub:     'Verify & download videos instantly from YouTube, TikTok, Facebook, Instagram, X/Twitter, Reddit, and any website or direct link in HD quality.',

    // Platforms
    supportedPlatforms: 'Supported Sites & Platforms:',
    anyWebsite:  'Any Website / Direct Link',

    // Input / controls
    urlPlaceholder: 'Paste link from YouTube, TikTok, Facebook, Instagram, or any website...',
    paste:       'Paste',
    verifyUrl:   'Verify Link',
    verifying:   'Verifying…',
    verified:    'Link Verified',

    // Mode tabs
    videoMp4:    'Video (MP4)',
    audioMp3:    'Audio (MP3)',

    // Quality
    selectVideoQuality: 'Select Video Quality',
    selectAudioQuality: 'Select Audio Quality',
    highPerf:    'High Performance',

    // Download
    startDownload:  'Start Download',
    processing:     'Processing Stream…',
    saveToDevice:   'Save File to Device',
    enterUrlError:  'Please enter a valid video link from any website.',
    verifyFirstError: 'Please verify the link first before downloading.',

    // Short Drama Guide
    shortDramaTitle: 'How to Download TikTok Short Dramas:',
    shortDramaStep1: 'On the TikTok video player, find the icons on the right (below Like/Comment).',
    shortDramaStep2: 'Click the Share button (arrow icon ↗).',
    shortDramaStep3: "Select 'Copy link' to copy the episode's direct video link.",
    shortDramaStep4: 'Paste that copied link here and click Verify Link!',

    // Nav
    transcript:  'Transcript',
    about:       'About',
    contact:     'Contact',

    // Transcript modal
    transcriptTitle:      'Video Transcript & Subtitles',
    transcriptSub:        'Extract timestamps, subtitles (CC), and captions from any video link',
    transcriptPlaceholder:'Paste YouTube, TikTok, Facebook, or video link to get transcript...',
    getTranscript:        'Get Transcript',
    extractingTranscript: 'Extracting…',
    withTimestamps:       'Timestamps',
    plainText:            'Plain Text',
    searchTranscript:     'Search in transcript…',
    copyTranscript:       'Copy Text',
    copied:               'Copied!',
    downloadTxt:          'Download .TXT',
    downloadSrt:          'Download .SRT',
    noTranscriptYet:      'Paste any video link above and click "Get Transcript" to extract subtitles, timestamps, and text.',
    linesCount:           'segments',

    // Footer
    fastDownloads: 'Ultra Fast Downloads',
    localPrivate:  '100% Private & Secure',
    freeToUse:     'Free & Unlimited',
    footerCopy:    'Universal Video Downloader · Built with yt-dlp & FFmpeg · For personal use only',

    // About modal
    aboutProject:   'About Universal Downloader',
    aboutDesc:      'A powerful, ultra-fast, and private tool to verify and download videos or extract audio from YouTube, TikTok, Facebook, Instagram, Twitter/X, Reddit, Vimeo, and thousands of other websites or direct video links directly to your device. No registration or logs required.',
    techStack:      'Tech Stack',
    version:        `Version ${APP_VERSION} · Universal Web Downloader`,
    features: [
      { title: 'Universal Support',   desc: 'Download from YouTube, TikTok, Facebook, Instagram, Reddit, X, and 1000+ websites.' },
      { title: 'Instant Verification',desc: 'Live video metadata analysis, preview, and resolution extraction before download.' },
      { title: 'Private & Secure',    desc: 'Files are processed on the fly and auto-purged from server storage.' },
      { title: 'Ultra High Quality',  desc: 'Extract up to 4K/1080p Full HD MP4 or 320 kbps Studio Quality MP3.' },
    ],

    // Contact modal
    contactUs:       'Contact Us',
    sendMessage:     'Send us a message',
    nameLabel:       'Name',
    emailLabel:      'Email',
    messageLabel:    'Message',
    namePlaceholder: 'Your name',
    msgPlaceholder:  'Write your message here…',
    orEmail:         'Or email directly:',
    sendBtn:         'Send Message',
    sending:         'Sending…',
    messageSentTitle:'Message Sent Successfully!',
    messageSentDesc: 'Thank you for reaching out! Your message has been sent to khievsokkakrona@gmail.com.',
    close:           'Close',
  },

  kh: {
    // Hero
    badge:       'កម្មវិធីទាញយកវីដេអូ និងសំឡេងទូទៅ · គាំទ្រជាង 1000+ វេបសាយ',
    heroTitle:   'ទាញយកវីដេអូគ្រប់ប្រភេទទៅ',
    heroSub:     'ផ្ទៀងផ្ទាត់ និងទាញយកវីដេអូភ្លាមៗពី YouTube, TikTok, Facebook, Instagram, X/Twitter, Reddit ឬវេបសាយណាក៏បានក្នុងកម្រិត HD ទៅកាន់ឧបករណ៍របស់អ្នក។',

    // Platforms
    supportedPlatforms: 'វេបសាយ និងបណ្ដាញសង្គមដែលគាំទ្រ៖',
    anyWebsite:  'គ្រប់វេបសាយ / តំណផ្ទាល់',

    // Input / controls
    urlPlaceholder: 'បិទភ្ជាប់តំណពី YouTube, TikTok, Facebook, Instagram ឬវេបសាយណាក៏បាន...',
    paste:       'បិទភ្ជាប់',
    verifyUrl:   'ផ្ទៀងផ្ទាត់តំណ',
    verifying:   'កំពុងផ្ទៀងផ្ទាត់…',
    verified:    'តំណផ្ទៀងផ្ទាត់ជោគជ័យ',

    // Mode tabs
    videoMp4:    'វីដេអូ (MP4)',
    audioMp3:    'សំឡេង (MP3)',

    // Quality
    selectVideoQuality: 'ជ្រើសរើសគុណភាពវីដេអូ',
    selectAudioQuality: 'ជ្រើសរើសគុណភាពសំឡេង',
    highPerf:    'ល្បឿនខ្ពស់',

    // Download
    startDownload:  'ចាប់ផ្ដើមទាញយក',
    processing:     'កំពុងដំណើរការ…',
    saveToDevice:   'រក្សាទុកឯកសារ',
    enterUrlError:  'សូមបញ្ចូលតំណវីដេអូត្រឹមត្រូវពីវេបសាយណាមួយ។',
    verifyFirstError: 'សូមផ្ទៀងផ្ទាត់តំណជាមុនសិន មុននឹងទាញយក។',

    // Short Drama Guide
    shortDramaTitle: 'របៀបទាញយកវីដេអូរឿងភាគ TikTok Short Drama៖',
    shortDramaStep1: 'នៅលើផ្ទាំងចាក់វីដេអូ TikTok សូមមើលប៊ូតុងនៅខាងស្ដាំ (ក្រោម Like/Comment)។',
    shortDramaStep2: 'ចុចប៊ូតុង Share (រូបសញ្ញាព្រួញ ↗)។',
    shortDramaStep3: 'ចុចជ្រើសរើស "Copy link" ដើម្បីចម្លងតំណវីដេអូភាគនោះផ្ទាល់។',
    shortDramaStep4: 'យកតំណនោះមកបិទភ្ជាប់ (Paste) ទីនេះ រួចចុចផ្ទៀងផ្ទាត់តំណ!',

    // Nav
    transcript:  'អត្ថបទវីដេអូ',
    about:       'អំពី',
    contact:     'ទំនាក់ទំនង',

    // Transcript modal
    transcriptTitle:      'ទាញយកអត្ថបទ និងចំណងជើងរងវីដេអូ (Transcript)',
    transcriptSub:        'ទាញយកអត្ថបទ ម៉ោងវិនាទី និង Subtitle (CC) ចេញពីតំណវីដេអូគ្រប់ប្រភេទ',
    transcriptPlaceholder:'បិទភ្ជាប់តំណ YouTube, TikTok, Facebook ឬវីដេអូដើម្បីទាញយកអត្ថបទ...',
    getTranscript:        'ទាញយកអត្ថបទ',
    extractingTranscript: 'កំពុងទាញយក…',
    withTimestamps:       'បង្ហាញម៉ោង',
    plainText:            'អត្ថបទសុទ្ធ',
    searchTranscript:     'ស្វែងរកពាក្យក្នុងអត្ថបទ…',
    copyTranscript:       'ចម្លងអត្ថបទ',
    copied:               'បានចម្លង!',
    downloadTxt:          'ទាញយក .TXT',
    downloadSrt:          'ទាញយក .SRT',
    noTranscriptYet:      'សូមបិទភ្ជាប់តំណវីដេអូខាងលើ រួចចុច "ទាញយកអត្ថបទ" ដើម្បីស្រង់អត្ថបទ និង Subtitle។',
    linesCount:           'ឃ្លា',

    // Footer
    fastDownloads: 'ទាញយករហ័សបំផុត',
    localPrivate:  'ឯកជន និងសុវត្ថិភាព 100%',
    freeToUse:     'ឥតគិតថ្លៃ និងមិនកំណត់',
    footerCopy:    'Universal Video Downloader · បង្កើតជាមួយ yt-dlp & FFmpeg · សម្រាប់ការប្រើប្រាស់ផ្ទាល់ខ្លួន',

    // About modal
    aboutProject:   'អំពីគម្រោង',
    aboutDesc:      'ឧបករណ៍ដ៏មានអានុភាព រហ័ស និងឯកជន សម្រាប់ផ្ទៀងផ្ទាត់ និងទាញយកវីដេអូ ឬបំប្លែងសំឡេងពី YouTube, TikTok, Facebook, Instagram, X, Reddit, Vimeo និងវេបសាយរាប់ពាន់ផ្សេងទៀត ឬតំណវីដេអូផ្ទាល់។',
    techStack:      'បច្ចេកវិទ្យា',
    version:        `កំណែ ${APP_VERSION} · ឧបករណ៍ទាញយកទូទៅ`,
    features: [
      { title: 'គាំទ្រទូទៅ',           desc: 'ទាញយកពី YouTube, TikTok, Facebook, Instagram, Reddit, X និង 1000+ វេបសាយ។' },
      { title: 'ផ្ទៀងផ្ទាត់រហ័ស',       desc: 'វិភាគទិន្នន័យវីដេអូ មើលគំរូ និងគុណភាពរូបភាពមុនពេលទាញយក។' },
      { title: 'ឯកជន និងសុវត្ថិភាព',   desc: 'ដំណើរការភ្លាមៗ និងលុបចេញពីម៉ាស៊ីនបម្រើដោយស្វ័យប្រវត្តិ។' },
      { title: 'គុណភាពខ្ពស់បំផុត',     desc: 'ទាញយកដល់កម្រិត 4K/1080p MP4 ឬសំឡេង 320 kbps MP3។' },
    ],

    // Contact modal
    contactUs:       'ទំនាក់ទំនងយើង',
    sendMessage:     'ផ្ញើសារមកយើង',
    nameLabel:       'ឈ្មោះ',
    emailLabel:      'អ៊ីមែល',
    messageLabel:    'សារ',
    namePlaceholder: 'ឈ្មោះរបស់អ្នក',
    msgPlaceholder:  'សរសេរសាររបស់អ្នកទីនេះ…',
    orEmail:         'ឬផ្ញើអ៊ីមែលដោយផ្ទាល់:',
    sendBtn:         'ផ្ញើសារ',
    sending:         'កំពុងផ្ញើ…',
    messageSentTitle:'បានផ្ញើសារដោយជោគជ័យ!',
    messageSentDesc: 'សូមអរគុណសម្រាប់ការទាក់ទងមកយើង! សាររបស់អ្នកត្រូវបានផ្ញើទៅកាន់ khievsokkakrona@gmail.com។',
    close:           'បិទ',
  },
};
