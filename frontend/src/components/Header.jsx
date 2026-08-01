import { useState } from 'react';
import { Video, X, Info, Mail, Globe, Shield, Zap, HardDrive, MessageSquare, Send } from 'lucide-react';
import { useLang } from '../LangContext';
import { translations } from '../i18n';

/* ── About Modal ──────────────────────────────────── */
function AboutModal({ onClose }) {
  const { t, lang } = useLang();
  const features = translations[lang]?.features ?? translations.en.features;

  return (
    <div className="fixed inset-0 z-[999] flex items-center justify-center p-3 sm:p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/75 backdrop-blur-md" />
      <div
        className="relative w-full max-w-lg rounded-2xl border border-white/15 p-5 sm:p-7 shadow-2xl animate-modal overflow-y-auto max-h-[85vh] sm:max-h-[90vh]"
        style={{ background: 'rgba(14,14,20,0.97)' }}
        onClick={e => e.stopPropagation()}
      >
        <button onClick={onClose} className="absolute top-3.5 right-3.5 p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/10 cursor-pointer transition-all">
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 animate-pulse-glow"
            style={{ background: 'linear-gradient(135deg,#ff007a,#7928ca)' }}>
            <Video style={{ width: 20, height: 20, color: 'white' }} />
          </div>
          <div>
            <h2 className="text-white font-extrabold text-base sm:text-lg tracking-tight">K99-YT Downloader</h2>
            <p className="text-white/40 text-xs font-medium">{t('aboutProject')}</p>
          </div>
        </div>

        <p className="text-white/60 text-xs sm:text-sm leading-relaxed mb-5">{t('aboutDesc')}</p>

        <div className="grid grid-cols-1 gap-2.5 mb-5">
          {[
            { icon: <Zap className="w-4 h-4" />,       ...features[0] },
            { icon: <Shield className="w-4 h-4" />,    ...features[1] },
            { icon: <HardDrive className="w-4 h-4" />, ...features[2] },
            { icon: <Globe className="w-4 h-4" />,     ...features[3] },
          ].map(({ icon, title, desc }) => (
            <div key={title} className="flex items-start gap-3 p-3 sm:p-3.5 rounded-xl bg-white/[0.03] border border-white/8 hover:border-white/15 transition-all">
              <span className="mt-0.5 text-pink-400 flex-shrink-0">{icon}</span>
              <div>
                <p className="text-white text-xs sm:text-sm font-bold leading-none mb-1">{title}</p>
                <p className="text-white/40 text-[11px] sm:text-xs leading-relaxed">{desc}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-white/8 pt-4">
          <p className="text-xs font-bold text-white/30 uppercase tracking-wider mb-2.5">{t('techStack')}</p>
          <div className="flex flex-wrap gap-1.5 sm:gap-2">
            {['yt-dlp', 'Python / Flask', 'Node.js / Express', 'React / Vite', 'FFmpeg', 'SQLite', 'Tailwind CSS', 'Nginx'].map(tech => (
              <span key={tech} className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-white/[0.03] border border-white/10 text-white/50 text-[11px] sm:text-xs font-semibold">{tech}</span>
            ))}
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-white/8 flex items-center justify-between">
          <span className="text-white/25 text-[11px] sm:text-xs">{t('version')}</span>
          <span className="text-pink-500/60 text-[11px] sm:text-xs font-bold">© {new Date().getFullYear()} K99</span>
        </div>
      </div>
    </div>
  );
}

/* ── Contact Modal ────────────────────────────────── */
function ContactModal({ onClose }) {
  const { t } = useLang();
  const [sent, setSent] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', message: '' });

  function handleSubmit(e) {
    e.preventDefault();
    const subject = encodeURIComponent(`K99-YT Downloader — ${form.name}`);
    const body    = encodeURIComponent(`Name: ${form.name}\nEmail: ${form.email}\n\n${form.message}`);
    window.location.href = `mailto:contact@k99.dev?subject=${subject}&body=${body}`;
    setSent(true);
  }

  return (
    <div className="fixed inset-0 z-[999] flex items-center justify-center p-3 sm:p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/75 backdrop-blur-md" />
      <div
        className="relative w-full max-w-lg rounded-2xl border border-white/15 p-5 sm:p-7 shadow-2xl animate-modal overflow-y-auto max-h-[85vh] sm:max-h-[90vh]"
        style={{ background: 'rgba(14,14,20,0.97)' }}
        onClick={e => e.stopPropagation()}
      >
        <button onClick={onClose} className="absolute top-3.5 right-3.5 p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/10 cursor-pointer transition-all">
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ background: 'linear-gradient(135deg,#ff007a,#7928ca)' }}>
            <MessageSquare style={{ width: 20, height: 20, color: 'white' }} />
          </div>
          <div>
            <h2 className="text-white font-extrabold text-base sm:text-lg tracking-tight">{t('contactUs')}</h2>
            <p className="text-white/40 text-xs font-medium">{t('sendMessage')}</p>
          </div>
        </div>

        {sent ? (
          <div className="text-center py-6 sm:py-8">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto mb-4">
              <Send className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400" />
            </div>
            <p className="text-white font-bold text-sm sm:text-base mb-1">{t('openingEmail')}</p>
            <p className="text-white/40 text-xs sm:text-sm">{t('emailPrefilled')}</p>
            <button onClick={onClose}
              className="mt-5 sm:mt-6 px-6 py-2.5 rounded-xl font-bold text-xs sm:text-sm text-white cursor-pointer transition-all active:scale-95"
              style={{ background: 'linear-gradient(135deg,#ff007a,#7928ca)' }}>
              {t('close')}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-white/40 uppercase tracking-wider mb-1 block">{t('nameLabel')}</label>
                <input type="text" required value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder={t('namePlaceholder')}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-white text-xs sm:text-sm placeholder-white/25 outline-none focus:border-pink-500/60 transition-colors font-medium" />
              </div>
              <div>
                <label className="text-xs font-bold text-white/40 uppercase tracking-wider mb-1 block">{t('emailLabel')}</label>
                <input type="email" required value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="your@email.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-white text-xs sm:text-sm placeholder-white/25 outline-none focus:border-pink-500/60 transition-colors font-medium" />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-white/40 uppercase tracking-wider mb-1 block">{t('messageLabel')}</label>
              <textarea required rows={3} value={form.message} onChange={e => setForm(f => ({ ...f, message: e.target.value }))}
                placeholder={t('msgPlaceholder')}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-white text-xs sm:text-sm placeholder-white/25 outline-none focus:border-pink-500/60 transition-colors font-medium resize-none" />
            </div>

            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-white/[0.02] border border-white/8">
              <Mail className="w-4 h-4 text-pink-400 flex-shrink-0" />
              <span className="text-white/40 text-[11px] sm:text-xs">
                {t('orEmail')}{' '}
                <a href="mailto:contact@k99.dev" className="text-pink-400 hover:text-pink-300 font-semibold transition-colors">contact@k99.dev</a>
              </span>
            </div>

            <button type="submit"
              className="w-full py-3 sm:py-3.5 rounded-xl font-bold text-white text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] shadow-lg"
              style={{ background: 'linear-gradient(135deg,#ff007a,#7928ca)', boxShadow: '0 8px 25px rgba(255,0,122,0.3)' }}>
              <Send className="w-4 h-4" /> {t('sendBtn')}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

/* ── Header ───────────────────────────────────────── */
export default function Header() {
  const { lang, setLang, t } = useLang();
  const [showAbout,   setShowAbout]   = useState(false);
  const [showContact, setShowContact] = useState(false);

  return (
    <>
      <header className="w-full z-50 sticky top-0">
        <div className="w-full border-b border-white/8 backdrop-blur-xl" style={{ background: 'rgba(9,9,11,0.85)' }}>
          <div className="max-w-5xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between">

            {/* Logo */}
            <div className="flex items-center gap-2 sm:gap-3">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center flex-shrink-0 animate-pulse-glow"
                style={{ background: 'linear-gradient(135deg,#ff007a,#7928ca)' }}>
                <Video style={{ width: 16, height: 16, color: 'white' }} />
              </div>
              <div className="flex flex-col leading-none">
                <span className="text-white font-extrabold text-sm sm:text-base tracking-tight">K99-YT Downloader</span>
                <span className="hidden xs:inline-block text-white/35 text-[9px] sm:text-[10px] font-medium tracking-wide">Free · Fast · Private</span>
              </div>
            </div>

            {/* Nav */}
            <div className="flex items-center gap-1 sm:gap-2">
              {/* About */}
              <button onClick={() => setShowAbout(true)}
                className="flex items-center gap-1 sm:gap-1.5 px-2 py-1.5 sm:px-3 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold text-white/60 hover:text-white hover:bg-white/[0.06] cursor-pointer transition-all">
                <Info className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span className="hidden xs:inline">{t('about')}</span>
              </button>

              {/* Contact */}
              <button onClick={() => setShowContact(true)}
                className="flex items-center gap-1 sm:gap-1.5 px-2 py-1.5 sm:px-3 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold text-white/60 hover:text-white hover:bg-white/[0.06] cursor-pointer transition-all">
                <Mail className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span className="hidden xs:inline">{t('contact')}</span>
              </button>

              {/* Language switcher */}
              <div className="flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1 rounded-xl bg-white/[0.04] border border-white/10">
                <button
                  onClick={() => setLang('en')}
                  className={`px-2 py-1 sm:px-2.5 sm:py-1 rounded-lg text-[10px] sm:text-[11px] font-extrabold transition-all cursor-pointer ${
                    lang === 'en'
                      ? 'text-white shadow-sm'
                      : 'text-white/35 hover:text-white/60'
                  }`}
                  style={lang === 'en' ? { background: 'linear-gradient(135deg,#ff007a,#7928ca)' } : {}}
                  title="English"
                >
                  EN
                </button>
                <button
                  onClick={() => setLang('kh')}
                  className={`px-2 py-1 sm:px-2.5 sm:py-1 rounded-lg text-[10px] sm:text-[11px] font-extrabold transition-all cursor-pointer ${
                    lang === 'kh'
                      ? 'text-white shadow-sm'
                      : 'text-white/35 hover:text-white/60'
                  }`}
                  style={lang === 'kh' ? { background: 'linear-gradient(135deg,#ff007a,#7928ca)' } : {}}
                  title="ខ្មែរ"
                >
                  ខ្មែរ
                </button>
              </div>

              {/* Badge */}
              <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold border ml-1"
                style={{ background: 'rgba(255,0,122,0.08)', borderColor: 'rgba(255,0,122,0.25)', color: '#ff3b9a' }}>
                <span className="w-1.5 h-1.5 rounded-full bg-pink-500 animate-pulse inline-block" />
                MP4 &amp; MP3
              </span>
            </div>

          </div>
        </div>
        <div className="h-px w-full" style={{ background: 'linear-gradient(90deg,transparent,rgba(255,0,122,0.4),transparent)' }} />
      </header>

      {showAbout   && <AboutModal   onClose={() => setShowAbout(false)} />}
      {showContact && <ContactModal onClose={() => setShowContact(false)} />}
    </>
  );
}
