import { useState, useEffect } from 'react';
import { X, Info, Mail, Globe, Shield, Zap, HardDrive, MessageSquare, Send, Loader2, CheckCircle, FileText, Copy, Check, Download, Search, Clock, AlignLeft, Clipboard, AlertCircle, Languages } from 'lucide-react';
import { useLang } from '../LangContext';
import { translations } from '../i18n';
import { fetchTranscript } from '../api';

/* ── K-Download Brand Logo ───────────────── */
function KLogo({ size = 20, className = '' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      className={className}
    >
      <defs>
        <linearGradient id="klogo-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ff007a" />
          <stop offset="50%" stopColor="#a855f7" />
          <stop offset="100%" stopColor="#6366f1" />
        </linearGradient>
      </defs>
      <rect x="8" y="6" width="7" height="36" rx="3.5" fill="url(#klogo-grad)" />
      <path d="M14 26 L29 8.5 C30.4 6.8 33 6.8 34.4 8.4 C35.8 10 35.6 12.5 34 14.1 L21 28.5 Z" fill="url(#klogo-grad)" />
      <path d="M19 25 L32.5 40.5 C33.9 42.1 33.7 44.6 32.1 45.9 C30.6 47.1 28.2 46.8 27 45.2 L14 30 Z" fill="url(#klogo-grad)" />
      <path d="M35 24 L38.5 28 L42 24" fill="none" stroke="url(#klogo-grad)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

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
            style={{ background: 'linear-gradient(135deg,rgba(18,24,38,0.95),rgba(30,20,55,0.95))', border: '1.5px solid rgba(121,40,202,0.4)', boxShadow: '0 0 18px rgba(121,40,202,0.25)' }}>
            <KLogo size={22} />
          </div>
          <div>
            <h2 className="text-white font-extrabold text-base sm:text-lg tracking-tight">K-Download</h2>
            <p className="text-white/40 text-xs font-medium">{t('aboutProject')}</p>
          </div>
        </div>

        <p className="text-white/60 text-xs sm:text-sm leading-relaxed mb-5">{t('aboutDesc')}</p>

        <div className="grid grid-cols-1 gap-2.5 mb-5">
          {[
            { icon: <Zap className="w-4 h-4" />, ...features[0] },
            { icon: <Shield className="w-4 h-4" />, ...features[1] },
            { icon: <HardDrive className="w-4 h-4" />, ...features[2] },
            { icon: <Globe className="w-4 h-4" />, ...features[3] },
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
          <span className="text-pink-500/60 text-[11px] sm:text-xs font-bold">© {new Date().getFullYear()} K-Download</span>
        </div>
      </div>
    </div>
  );
}

/* ── Contact Modal ────────────────────────────────── */
function ContactModal({ onClose }) {
  const { t } = useLang();
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', message: '' });

  async function handleSubmit(e) {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });

      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Failed to send message');
      }

      setSent(true);
    } catch (err) {
      setError(err.message || 'Failed to send message. Please try again.');
    } finally {
      setLoading(false);
    }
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
              <CheckCircle className="w-6 h-6 sm:w-7 sm:h-7 text-emerald-400" />
            </div>
            <p className="text-white font-bold text-base sm:text-lg mb-1">{t('messageSentTitle')}</p>
            <p className="text-white/40 text-xs sm:text-sm mb-5 max-w-xs mx-auto leading-relaxed">{t('messageSentDesc')}</p>
            <button onClick={onClose}
              className="px-6 py-2.5 rounded-xl font-bold text-xs sm:text-sm text-white cursor-pointer transition-all active:scale-95 shadow-md"
              style={{ background: 'linear-gradient(135deg,#ff007a,#7928ca)' }}>
              {t('close')}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-medium">
                ⚠️ {error}
              </div>
            )}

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
                <span className="text-pink-400 font-semibold select-all">
                  khievsokkakrona@gmail.com
                </span>
              </span>
            </div>

            <button type="submit" disabled={loading}
              className="w-full py-3 sm:py-3.5 rounded-xl font-bold text-white text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] shadow-lg disabled:opacity-60 disabled:cursor-not-allowed"
              style={{ background: 'linear-gradient(135deg,#ff007a,#7928ca)', boxShadow: '0 8px 25px rgba(255,0,122,0.3)' }}>
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> {t('sending')}
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" /> {t('sendBtn')}
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

/* ── Transcript Modal ─────────────────────────────── */
function formatSrtTime(sec) {
  const totalMs = Math.max(0, Math.round((Number(sec) || 0) * 1000));
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const h = Math.floor(totalSec / 3600);
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms, 3)}`;
}

function TranscriptModal({ onClose, initialUrl = '' }) {
  const { t } = useLang();
  const [inputUrl, setInputUrl] = useState(initialUrl || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);
  const [selectedLang, setSelectedLang] = useState('');
  const [viewMode, setViewMode] = useState('timestamps'); // 'timestamps' | 'plain'
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);

  async function handleExtract(targetUrl, langCode = '') {
    const clean = (targetUrl ?? inputUrl).trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchTranscript(clean, langCode);
      if (res.error) {
        setError(res.error);
      } else {
        setData(res);
        setSelectedLang(res.language || '');
      }
    } catch {
      setError('Failed to connect to server to extract transcript.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialUrl && initialUrl.trim()) {
      setInputUrl(initialUrl.trim());
      handleExtract(initialUrl.trim(), '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUrl]);

  async function handlePasteInput() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setInputUrl(text);
    } catch {
      // Clipboard denied
    }
  }

  const segments = data?.segments || [];
  const filteredSegments = searchQuery.trim()
    ? segments.filter(s => s.text.toLowerCase().includes(searchQuery.trim().toLowerCase()) || (s.timestamp && s.timestamp.includes(searchQuery.trim())))
    : segments;

  function getExportText() {
    if (!data) return '';
    if (viewMode === 'timestamps') {
      return filteredSegments.map(s => `[${s.timestamp || '00:00'}] ${s.text}`).join('\n');
    }
    return filteredSegments.map(s => s.text).join('\n');
  }

  async function handleCopy() {
    const txt = getExportText();
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(txt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  }

  function handleDownloadFile(ext) {
    if (!data) return;
    const safeTitle = (data.title || 'transcript').replace(/[\\/*?:"<>|]/g, '_').slice(0, 80);
    let content = '';
    if (ext === 'srt') {
      content = segments.map((s, idx) => {
        const start = Number(s.start) || 0;
        const dur = Number(s.duration) || 3;
        return `${idx + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(start + dur)}\n${s.text}\n`;
      }).join('\n');
    } else {
      content = getExportText();
    }
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = `${safeTitle}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(dlUrl);
  }

  return (
    <div className="fixed inset-0 z-[999] flex items-center justify-center p-2.5 sm:p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/80 backdrop-blur-md" />
      <div
        className="relative w-full max-w-2xl rounded-2xl border border-white/15 p-4 sm:p-6 shadow-2xl animate-modal flex flex-col max-h-[90vh]"
        style={{ background: 'rgba(14,14,22,0.98)' }}
        onClick={e => e.stopPropagation()}
      >
        <button onClick={onClose} className="absolute top-3.5 right-3.5 p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/10 cursor-pointer transition-all">
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 mb-4 pr-8">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 shadow-lg"
            style={{ background: 'linear-gradient(135deg,#ff007a,#7928ca)' }}
          >
            <FileText className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-white font-extrabold text-base sm:text-lg tracking-tight">{t('transcriptTitle')}</h2>
            <p className="text-white/40 text-xs font-medium">{t('transcriptSub')}</p>
          </div>
        </div>

        {/* URL Input Bar */}
        <div className="flex flex-col sm:flex-row gap-2 mb-3.5">
          <div className="relative flex-1">
            <input
              type="text"
              value={inputUrl}
              onChange={e => setInputUrl(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleExtract(inputUrl, '')}
              placeholder={t('transcriptPlaceholder')}
              className="w-full pl-3.5 pr-16 py-2.5 sm:py-3 rounded-xl bg-white/[0.04] border border-white/10 text-white text-xs sm:text-sm placeholder-white/25 outline-none focus:border-pink-500/70 transition-all font-medium"
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {inputUrl ? (
                <button
                  type="button"
                  onClick={() => { setInputUrl(''); setData(null); setError(null); }}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-white/40 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handlePasteInput}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-white/50 text-[11px] font-semibold hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <Clipboard className="w-3 h-3" /> {t('paste')}
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleExtract(inputUrl, '')}
            disabled={loading || !inputUrl.trim()}
            className="px-4 py-2.5 sm:py-3 rounded-xl font-bold text-xs sm:text-sm text-white flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shadow-lg"
            style={{ background: 'linear-gradient(135deg,#ff007a,#7928ca)' }}
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> {t('extractingTranscript')}
              </>
            ) : (
              <>
                <FileText className="w-4 h-4" /> {t('getTranscript')}
              </>
            )}
          </button>
        </div>

        {/* Error Box */}
        {error && (
          <div className="mb-3 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-medium flex items-start gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span className="break-words">{error}</span>
          </div>
        )}

        {/* Transcript Result */}
        {data ? (
          <div className="flex-1 flex flex-col min-h-0 space-y-3">
            {/* Video Info & Controls Bar */}
            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col gap-2.5">
              <div className="flex items-center gap-3">
                {data.thumbnail && (
                  <img
                    src={data.thumbnail}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-14 h-10 rounded-lg object-cover border border-white/10 flex-shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-white font-bold text-xs sm:text-sm truncate">{data.title}</p>
                  <p className="text-white/40 text-[11px] truncate">
                    {[data.uploader, data.platform, data.duration !== '?' ? data.duration : null, `${segments.length} ${t('linesCount')}`].filter(Boolean).join(' • ')}
                  </p>
                </div>
              </div>

              {data.note && (
                <div className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1.5">
                  💡 {data.note}
                </div>
              )}

              {/* Language + View Mode + Search Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/5">
                {/* View Mode Toggle */}
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-white/[0.04] border border-white/10">
                  <button
                    type="button"
                    onClick={() => setViewMode('timestamps')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-all ${
                      viewMode === 'timestamps' ? 'bg-pink-500 text-white' : 'text-white/50 hover:text-white'
                    }`}
                  >
                    <Clock className="w-3 h-3" /> {t('withTimestamps')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('plain')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-all ${
                      viewMode === 'plain' ? 'bg-pink-500 text-white' : 'text-white/50 hover:text-white'
                    }`}
                  >
                    <AlignLeft className="w-3 h-3" /> {t('plainText')}
                  </button>
                </div>

                {/* Language Selector */}
                {data.available_languages && data.available_languages.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    <Languages className="w-3.5 h-3.5 text-pink-400" />
                    <select
                      value={selectedLang}
                      onChange={e => {
                        setSelectedLang(e.target.value);
                        handleExtract(inputUrl, e.target.value);
                      }}
                      className="px-2 py-1 rounded-lg bg-[#161622] border border-white/15 text-white text-[11px] font-semibold outline-none focus:border-pink-500 cursor-pointer"
                    >
                      {data.available_languages.map(l => (
                        <option key={l.code} value={l.code} className="bg-[#161622] text-white">
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Search Box */}
                <div className="relative flex-1 min-w-[140px]">
                  <Search className="w-3.5 h-3.5 text-white/30 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder={t('searchTranscript')}
                    className="w-full pl-8 pr-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 text-white text-[11px] placeholder-white/30 outline-none focus:border-pink-500/60"
                  />
                </div>
              </div>
            </div>

            {/* Scrollable Transcript Content */}
            <div className="flex-1 overflow-y-auto rounded-xl bg-black/40 border border-white/10 p-3 sm:p-4 space-y-2 min-h-[200px] max-h-[340px]">
              {viewMode === 'timestamps' ? (
                filteredSegments.map((seg, i) => (
                  <div key={i} className="flex items-start gap-2.5 p-1.5 rounded-lg hover:bg-white/[0.04] transition-colors">
                    <span className="px-1.5 py-0.5 rounded bg-pink-500/15 border border-pink-500/25 text-pink-400 font-mono text-[10px] sm:text-[11px] font-bold flex-shrink-0 mt-0.5">
                      {seg.timestamp || '00:00'}
                    </span>
                    <p className="text-white/85 text-xs sm:text-sm leading-relaxed select-text break-words">
                      {seg.text}
                    </p>
                  </div>
                ))
              ) : (
                <p className="text-white/85 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap select-text">
                  {filteredSegments.map(s => s.text).join(' ')}
                </p>
              )}
            </div>

            {/* Export Action Buttons */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-white text-xs font-bold cursor-pointer transition-all active:scale-95"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-pink-400" />}
                {copied ? t('copied') : t('copyTranscript')}
              </button>
              <button
                type="button"
                onClick={() => handleDownloadFile('txt')}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-white text-xs font-bold cursor-pointer transition-all active:scale-95"
              >
                <Download className="w-3.5 h-3.5 text-pink-400" /> {t('downloadTxt')}
              </button>
              <button
                type="button"
                onClick={() => handleDownloadFile('srt')}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs font-bold cursor-pointer transition-all active:scale-95 shadow-md"
                style={{ background: 'linear-gradient(135deg,#ff007a,#7928ca)' }}
              >
                <Download className="w-3.5 h-3.5" /> {t('downloadSrt')}
              </button>
            </div>
          </div>
        ) : (
          !loading && (
            <div className="py-10 text-center text-white/35 text-xs sm:text-sm space-y-2 border border-dashed border-white/10 rounded-xl">
              <FileText className="w-8 h-8 text-pink-500/50 mx-auto mb-2" />
              <p className="max-w-sm mx-auto leading-relaxed px-4">{t('noTranscriptYet')}</p>
            </div>
          )
        )}
      </div>
    </div>
  );
}

/* ── Header ───────────────────────────────────────── */
export default function Header({ currentUrl = '', openTranscriptSignal = 0 }) {
  const { lang, setLang, t } = useLang();
  const [showAbout, setShowAbout] = useState(false);
  const [showContact, setShowContact] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);

  useEffect(() => {
    if (openTranscriptSignal > 0) {
      setShowTranscript(true);
    }
  }, [openTranscriptSignal]);

  return (
    <>
      <header className="w-full z-50 sticky top-0">
        <div className="w-full border-b border-white/8 backdrop-blur-xl" style={{ background: 'rgba(9,9,11,0.85)' }}>
          <div className="max-w-5xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between">

            {/* Logo */}
            <div className="flex items-center gap-2 sm:gap-3">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center flex-shrink-0 animate-pulse-glow"
                style={{ background: 'linear-gradient(135deg,rgba(18,24,38,0.95),rgba(30,20,55,0.95))', border: '1.5px solid rgba(121,40,202,0.4)', boxShadow: '0 0 14px rgba(121,40,202,0.3)' }}>
                <KLogo size={18} />
              </div>
              <div className="flex flex-col leading-none">
                <span className="text-white font-extrabold text-sm sm:text-base tracking-tight">K-Download</span>
                <span className="hidden xs:inline-block text-white/35 text-[9px] sm:text-[10px] font-medium tracking-wide">Any Link · Fast · Private</span>
              </div>
            </div>

            {/* Nav */}
            <div className="flex items-center gap-1 sm:gap-2">
              {/* Transcript Button */}
              <button
                onClick={() => setShowTranscript(true)}
                className="flex items-center gap-1 sm:gap-1.5 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-xs sm:text-sm font-bold text-pink-300 hover:text-white border border-pink-500/30 hover:border-pink-500/60 bg-pink-500/10 hover:bg-pink-500/20 cursor-pointer transition-all active:scale-95 shadow-sm"
              >
                <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-pink-400" />
                <span>{t('transcript')}</span>
              </button>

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
                  className={`px-2 py-1 sm:px-2.5 sm:py-1 rounded-lg text-[10px] sm:text-[11px] font-extrabold transition-all cursor-pointer ${lang === 'en'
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
                  className={`px-2 py-1 sm:px-2.5 sm:py-1 rounded-lg text-[10px] sm:text-[11px] font-extrabold transition-all cursor-pointer ${lang === 'kh'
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

      {showTranscript && <TranscriptModal onClose={() => setShowTranscript(false)} initialUrl={currentUrl} />}
      {showAbout && <AboutModal onClose={() => setShowAbout(false)} />}
      {showContact && <ContactModal onClose={() => setShowContact(false)} />}
    </>
  );
}
