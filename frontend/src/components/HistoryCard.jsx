import { Trash2, CheckCircle, XCircle, Download, Clock, Music, Film } from 'lucide-react';
import { clearDbHistory, getFileUrl } from '../api';
import { useLang } from '../LangContext';

export default function HistoryCard({ history, onClear }) {
  const { lang } = useLang();

  async function handleClear() {
    await clearDbHistory();
    onClear?.();
  }

  if (!history.length) return null;

  const labels = {
    en: { recent: 'Recent Downloads', clear: 'Clear History', save: 'Save' },
    kh: { recent: 'ប្រវត្តិទាញយកថ្មីៗ', clear: 'សម្អាតប្រវត្តិ', save: 'រក្សាទុក' },
  }[lang] || { recent: 'Recent Downloads', clear: 'Clear History', save: 'Save' };

  return (
    <div className="w-full bg-[#12121c]/70 backdrop-blur-2xl border border-white/10 rounded-2xl p-4 sm:p-7 shadow-2xl transition-all hover:border-white/15">
      <div className="flex items-center justify-between mb-3.5 sm:mb-4">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-pink-400" />
          <h3 className="text-[11px] sm:text-xs font-bold text-white/70 uppercase tracking-wider">{labels.recent}</h3>
          <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-extrabold text-white/40">
            {history.length}
          </span>
        </div>
        <button
          onClick={handleClear}
          className="flex items-center gap-1 sm:gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg bg-white/[0.03] border border-white/8 text-white/40 text-[11px] sm:text-xs font-bold hover:text-pink-400 hover:border-pink-500/30 hover:bg-pink-500/5 cursor-pointer active:scale-95 transition-all"
        >
          <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> <span className="truncate">{labels.clear}</span>
        </button>
      </div>

      <div className="space-y-2">
        {history.map((item, idx) => {
          const ok = item.status === 'done';
          const name = item.filename || item.url || '—';
          const isMp3 = item.mode === 'mp3';
          return (
            <div
              key={idx}
              className="flex items-center gap-2.5 sm:gap-3 p-2.5 sm:p-3 rounded-xl bg-white/[0.02] border border-white/8 hover:border-white/15 hover:bg-white/[0.04] transition-all group"
            >
              <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${
                isMp3 ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20' : 'bg-purple-500/10 text-purple-400 border border-purple-500/20'
              }`}>
                {isMp3 ? <Music className="w-3.5 h-3.5" /> : <Film className="w-3.5 h-3.5" />}
              </div>

              <span className="flex-1 text-xs sm:text-sm font-semibold text-white/80 truncate" title={name}>
                {name}
              </span>

              <div className="flex items-center gap-2 flex-shrink-0">
                {ok && item.task_id && (
                  <a
                    href={getFileUrl(item.task_id)}
                    download={item.filename || ''}
                    title="Save to device"
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-pink-500/10 border border-pink-500/20 text-pink-400 hover:bg-pink-500/20 hover:text-pink-300 text-[11px] sm:text-xs font-bold active:scale-95 cursor-pointer transition-all shadow-sm"
                  >
                    <Download className="w-3 h-3" />
                    <span className="inline">{labels.save}</span>
                  </a>
                )}
                {ok ? (
                  <CheckCircle className="w-4 h-4 text-emerald-400" />
                ) : item.status === 'queued' || item.status === 'downloading' ? (
                  <span className="px-2 py-0.5 rounded text-[9px] sm:text-[10px] bg-amber-500/10 text-amber-400 border border-amber-500/20 font-extrabold uppercase animate-pulse">
                    {item.status}
                  </span>
                ) : (
                  <XCircle className="w-4 h-4 text-red-400" />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
