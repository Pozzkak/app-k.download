import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, Loader2, Download, CheckCircle, AlertCircle, Clipboard, X, Sparkles, Film, Music, ShieldCheck } from 'lucide-react';
import { fetchInfo, startDownload, pollStatus, getDbHistory, getFileUrl } from './api';
import Header from './components/Header';
import Footer from './components/Footer';
import HistoryCard from './components/HistoryCard';
import { useLang } from './LangContext';

const VIDEO_QUALITIES = [
  { label: 'Best Available', val: 'best', badge: 'MAX' },
  { label: '1080p Full HD', val: '1080', badge: 'HD' },
  { label: '720p HD', val: '720', badge: 'HD' },
  { label: '480p SD', val: '480', badge: 'SD' },
  { label: '360p Low', val: '360', badge: '360p' },
];
const MP3_QUALITIES = [
  { label: '320 kbps (Best)', val: '0', badge: 'HQ' },
  { label: '192 kbps (High)', val: '2', badge: 'HQ' },
  { label: '128 kbps (Medium)', val: '5', badge: 'STD' },
  { label: '64 kbps (Low)', val: '9', badge: 'ECO' },
];

export default function App() {
  const { t } = useLang();
  const [url, setUrl] = useState('');
  const [mode, setMode] = useState('video');
  const [quality, setQuality] = useState('best');
  const [preview, setPreview] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [dlStatus, setDlStatus] = useState(null); // {type, msg, progress, filename, fileUrl}
  const [downloading, setDownloading] = useState(false);
  const [history, setHistory] = useState([]);
  const historyPollRef = useRef(null);

  const refreshHistory = useCallback(async () => {
    try {
      const h = await getDbHistory();
      setHistory(h);
    } catch {
      // Node.js backend may not be running yet
    }
  }, []);

  // Poll history while a download is active
  useEffect(() => {
    if (downloading) {
      historyPollRef.current = setInterval(refreshHistory, 2000);
    } else {
      clearInterval(historyPollRef.current);
      refreshHistory();
    }
    return () => clearInterval(historyPollRef.current);
  }, [downloading, refreshHistory]);

  useEffect(() => {
    refreshHistory();
  }, []);

  useEffect(() => {
    setQuality(mode === 'video' ? 'best' : '0');
  }, [mode]);

  async function handlePaste() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setUrl(text);
    } catch {
      // Clipboard access denied
    }
  }

  async function handleVerify() {
    if (!url.trim()) return;
    setVerifying(true);
    setPreview(null);
    setDlStatus(null);
    try {
      const info = await fetchInfo(url.trim());
      if (info.error) {
        setDlStatus({ type: 'error', msg: info.error });
      } else {
        setPreview(info);
      }
    } catch {
      setDlStatus({ type: 'error', msg: 'Failed to connect to backend server.' });
    } finally {
      setVerifying(false);
    }
  }

  async function handleDownload() {
    if (!url.trim()) {
      setDlStatus({ type: 'error', msg: 'Please enter a YouTube video URL.' });
      return;
    }
    setDownloading(true);
    setDlStatus({ type: 'loading', msg: 'Initializing download…', progress: '0%' });

    try {
      const res = await startDownload({ url: url.trim(), mode, quality });
      if (res.error) {
        setDlStatus({ type: 'error', msg: res.error });
        setDownloading(false);
        return;
      }
      const taskId = res.task_id;

      const timer = setInterval(async () => {
        try {
          const st = await pollStatus(taskId);
          const status = st?.status;
          if (status === 'downloading' || status === 'queued') {
            setDlStatus({
              type: 'loading',
              msg: `Downloading ${mode.toUpperCase()}…`,
              progress: st.progress ? (st.progress.endsWith('%') ? st.progress : `${st.progress}%`) : '0%',
            });
          } else if (status === 'done' || status === 'completed') {
            clearInterval(timer);
            setDownloading(false);
            const downloadUrl = st.filename ? getFileUrl(taskId) : null;
            setDlStatus({
              type: 'success',
              msg: `Download complete! Saved as: ${st.filename || 'File'}`,
              filename: st.filename,
              fileUrl: downloadUrl,
            });
            refreshHistory();
          } else if (status === 'error' || st.error) {
            clearInterval(timer);
            setDownloading(false);
            setDlStatus({ type: 'error', msg: st.error || 'Download failed.' });
            refreshHistory();
          }
        } catch {
          // Retry silently on temporary poll error
        }
      }, 800);
    } catch {
      setDlStatus({ type: 'error', msg: 'Failed to start download process.' });
      setDownloading(false);
    }
  }

  const qualities = mode === 'video' ? VIDEO_QUALITIES : MP3_QUALITIES;

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden" style={{ background: '#09090b' }}>
      {/* Animated background ambient blobs */}
      <div className="fixed top-0 left-[10%] sm:left-[15%] w-[350px] sm:w-[600px] h-[350px] sm:h-[600px] rounded-full pointer-events-none animate-breathe" style={{ background: 'radial-gradient(circle,rgba(121,40,202,0.14) 0%,transparent 70%)', filter: 'blur(90px)', zIndex: 0 }} />
      <div className="fixed bottom-[10%] right-[5%] sm:right-[10%] w-[320px] sm:w-[550px] h-[320px] sm:h-[550px] rounded-full pointer-events-none animate-breathe" style={{ background: 'radial-gradient(circle,rgba(255,0,122,0.10) 0%,transparent 70%)', filter: 'blur(90px)', zIndex: 0, animationDelay: '1.5s' }} />

      {/* Floating particles */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none" style={{ zIndex: 0 }}>
        {[...Array(6)].map((_, i) => (
          <div key={i} className="absolute rounded-full"
            style={{
              width: `${3 + (i % 3)}px`,
              height: `${3 + (i % 3)}px`,
              background: i % 2 === 0 ? 'rgba(255,0,122,0.5)' : 'rgba(121,40,202,0.5)',
              left: `${12 + i * 15}%`,
              bottom: `${5 + (i % 3) * 10}%`,
              animation: `particleDrift ${6 + i * 1.5}s ease-in-out infinite`,
              animationDelay: `${i * 1}s`,
            }}
          />
        ))}
      </div>

      {/* Header */}
      <Header />

      {/* Main Container */}
      <main className="flex-1 flex flex-col items-center px-3 sm:px-6 pt-6 sm:pt-10 pb-12 sm:pb-16 z-10 w-full max-w-4xl mx-auto">

        {/* Hero Section */}
        <div className="text-center max-w-3xl mx-auto mb-6 sm:mb-8 px-2">
          {/* Badge */}
          <div
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.04] border border-white/10 text-pink-400 text-[11px] sm:text-xs font-bold mb-3 sm:mb-4 shadow-inner max-w-full truncate"
            style={{ opacity: 0, animation: 'fadeIn 0.5s ease 0.1s forwards, float 4s ease-in-out 0.7s infinite' }}
          >
            <Sparkles className="w-3.5 h-3.5 flex-shrink-0 animate-spin-custom" style={{ animationDuration: '3s' }} />
            <span className="truncate">{t('badge')}</span>
          </div>

          <h1
            className="text-2xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-white mb-2.5 sm:mb-3 leading-tight"
            style={{ opacity: 0, animation: 'fadeIn 0.5s ease 0.2s forwards' }}
          >
            {t('heroTitle')}{' '}
            <span className="shimmer-text whitespace-nowrap">MP4 &amp; MP3</span>
          </h1>

          <p
            className="text-white/40 text-xs sm:text-sm md:text-base font-medium leading-relaxed max-w-lg mx-auto"
            style={{ opacity: 0, animation: 'fadeIn 0.5s ease 0.35s forwards' }}
          >
            {t('heroSub')}
          </p>
        </div>

        {/* Downloader Card */}
        <div
          id="download"
          className="relative w-full max-w-2xl backdrop-blur-2xl rounded-2xl p-4 sm:p-7 md:p-8 shadow-2xl mb-6 sm:mb-8 border"
          style={{
            background: 'rgba(14,14,22,0.72)',
            opacity: 0,
            animation: 'fadeIn 0.6s ease 0.45s forwards, borderGlow 3s ease-in-out 1.1s infinite',
          }}
        >

          {/* Input Row */}
          <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 mb-5 sm:mb-6">
            <div className="relative flex-1 group">
              <Link className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30 group-focus-within:text-pink-400 transition-colors" />
              <input
                id="urlInput"
                type="text"
                value={url}
                onChange={e => setUrl(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleVerify()}
                placeholder={t('urlPlaceholder')}
                className="pl-10 pr-20 py-3 sm:py-3.5 rounded-xl bg-white/[0.03] border border-white/10 text-white text-xs sm:text-sm placeholder-white/25 outline-none focus:border-pink-500/70 focus:bg-white/[0.05] focus:ring-2 focus:ring-pink-500/20 transition-all w-full font-medium"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {url ? (
                  <button
                    onClick={() => setUrl('')}
                    title="Clear input"
                    className="p-1.5 rounded-lg hover:bg-white/10 text-white/40 hover:text-white cursor-pointer transition-all"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    onClick={handlePaste}
                    title="Paste from clipboard"
                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-white/50 text-[11px] sm:text-xs font-semibold hover:bg-white/10 hover:text-white cursor-pointer transition-all active:scale-95"
                  >
                    <Clipboard className="w-3 h-3" /> <span className="hidden xs:inline">{t('paste')}</span>
                  </button>
                )}
              </div>
            </div>
            <button
              onClick={handleVerify}
              disabled={verifying || !url.trim()}
              className="w-full sm:w-auto px-5 py-3 sm:py-3.5 rounded-xl bg-white/[0.05] border border-white/10 text-white text-xs sm:text-sm font-bold hover:bg-white/[0.1] hover:border-white/20 active:scale-95 cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shadow-sm flex items-center justify-center"
            >
              {verifying ? <Loader2 className="w-4 h-4 animate-spin-custom" /> : t('verifyUrl')}
            </button>
          </div>

          {/* Preview Component */}
          {preview && (
            <div className="flex flex-col xs:flex-row items-start xs:items-center gap-3 sm:gap-4 bg-white/[0.03] border border-white/10 rounded-xl p-3.5 sm:p-4 mb-5 sm:mb-6 animate-slide-up shadow-inner">
              {preview.thumbnail && (
                <div className="relative flex-shrink-0 w-full xs:w-28 h-36 xs:h-16">
                  <img src={preview.thumbnail} alt="" className="w-full h-full rounded-lg object-cover border border-white/10 shadow" />
                  {preview.duration && (
                    <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-bold text-white/90">
                      {preview.duration}
                    </span>
                  )}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="font-bold text-white text-xs sm:text-sm line-clamp-2 leading-snug">{preview.title}</p>
                <p className="text-[11px] sm:text-xs text-white/40 mt-1 font-medium truncate">
                  {[preview.uploader, 'YouTube'].filter(Boolean).join(' • ')}
                </p>
              </div>
            </div>
          )}

          {/* Mode Tabs */}
          <div className="flex gap-2.5 sm:gap-3 mb-5 sm:mb-6">
            {[
              ['video', <Film className="w-4 h-4" />, t('videoMp4')],
              ['mp3', <Music className="w-4 h-4" />, t('audioMp3')]
            ].map(([m, icon, label]) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`flex-1 py-3 sm:py-3.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 border cursor-pointer transition-all active:scale-[0.98] ${
                  mode === m
                    ? 'border-pink-500/70 text-white shadow-lg shadow-pink-500/10'
                    : 'border-white/10 text-white/40 hover:text-white/70 hover:border-white/20 bg-white/[0.02]'
                }`}
                style={mode === m ? { background: 'linear-gradient(135deg, rgba(255,0,122,0.12), rgba(121,40,202,0.08))' } : {}}
              >
                <span className={mode === m ? 'text-pink-400' : 'text-white/40'}>{icon}</span>
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>

          {/* Quality Options */}
          <div className="mb-5 sm:mb-6">
            <div className="flex items-center justify-between mb-2.5 sm:mb-3">
              <p className="text-[11px] sm:text-xs font-bold text-white/40 uppercase tracking-wider">
                {mode === 'video' ? t('selectVideoQuality') : t('selectAudioQuality')}
              </p>
              <span className="text-[9px] sm:text-[10px] text-pink-400/80 font-bold uppercase tracking-wider flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" /> <span className="hidden xs:inline">{t('highPerf')}</span>
              </span>
            </div>
            <div className="grid grid-cols-2 xs:grid-cols-3 sm:flex sm:flex-wrap gap-2">
              {qualities.map(q => (
                <button
                  key={q.val}
                  onClick={() => setQuality(q.val)}
                  className={`px-3 py-2 sm:px-4 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold border cursor-pointer transition-all active:scale-95 flex items-center justify-center gap-1.5 ${
                    quality === q.val
                      ? 'border-transparent text-white shadow-lg'
                      : 'border-white/10 text-white/40 hover:text-white/70 hover:border-white/20 bg-white/[0.02]'
                  }`}
                  style={quality === q.val ? { background: 'linear-gradient(135deg,#ff007a,#7928ca)', boxShadow: '0 4px 18px rgba(255,0,122,0.3)' } : {}}
                >
                  <span className="truncate">{q.label}</span>
                  {q.badge && (
                    <span className={`px-1 py-0.2 rounded text-[9px] font-extrabold uppercase flex-shrink-0 ${
                      quality === q.val ? 'bg-white/20 text-white' : 'bg-white/5 text-white/30'
                    }`}>
                      {q.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Start Download Button */}
          <button
            onClick={handleDownload}
            disabled={downloading}
            className="w-full py-3.5 sm:py-4 rounded-xl font-bold text-white text-sm sm:text-base flex items-center justify-center gap-2 sm:gap-2.5 cursor-pointer transition-all disabled:opacity-50 disabled:cursor-not-allowed hover:opacity-95 active:scale-[0.98] shadow-xl"
            style={{ background: 'linear-gradient(135deg,#ff007a,#7928ca)', boxShadow: '0 8px 32px rgba(255,0,122,0.35)' }}
          >
            {downloading ? <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin-custom" /> : <Download className="w-4 h-4 sm:w-5 sm:h-5" />}
            <span>{downloading ? t('processing') : t('startDownload')}</span>
          </button>

          {/* Status Box */}
          {dlStatus && (
            <div className={`mt-4 sm:mt-5 rounded-xl p-3.5 sm:p-4 text-xs sm:text-sm font-medium animate-slide-up ${
              dlStatus.type === 'success' ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400' :
              dlStatus.type === 'error'   ? 'bg-red-500/10 border border-red-500/20 text-red-400' :
                                            'bg-white/[0.03] border border-white/10 text-white/70'
            }`}>
              {dlStatus.type === 'loading' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <Loader2 className="w-4 h-4 animate-spin-custom text-pink-400 flex-shrink-0" />
                      <span className="truncate">{dlStatus.msg}</span>
                    </div>
                    {dlStatus.progress && <span className="text-pink-400 font-extrabold flex-shrink-0 ml-2">{dlStatus.progress}</span>}
                  </div>
                  {dlStatus.progress && dlStatus.progress !== '0%' && (
                    <div className="w-full h-2 bg-white/5 rounded-full overflow-hidden p-0.5 border border-white/5">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: dlStatus.progress, background: 'linear-gradient(90deg,#ff007a,#7928ca)' }}
                      />
                    </div>
                  )}
                </div>
              )}
              {dlStatus.type === 'success' && (
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                    <span className="break-all">{dlStatus.msg}</span>
                  </div>
                  {dlStatus.fileUrl && (
                    <a
                      href={dlStatus.fileUrl}
                      download={dlStatus.filename || ''}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 text-black text-xs font-extrabold hover:bg-emerald-400 active:scale-95 cursor-pointer transition-all whitespace-nowrap shadow-lg"
                    >
                      <Download className="w-3.5 h-3.5" /> {t('saveToDevice')}
                    </a>
                  )}
                </div>
              )}
              {dlStatus.type === 'error' && (
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-400" />
                  <span className="break-all">{dlStatus.msg}</span>
                </div>
              )}
            </div>
          )}

        </div>

        {/* History Component */}
        {history.length > 0 && (
          <div id="history" className="relative w-full max-w-2xl"
            style={{ opacity: 0, animation: 'fadeIn 0.6s ease 0.6s forwards' }}>
            <HistoryCard
              history={history}
              onClear={refreshHistory}
            />
          </div>
        )}

      </main>

      {/* Footer */}
      <Footer />
    </div>
  );
}
