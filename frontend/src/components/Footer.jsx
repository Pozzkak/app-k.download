import { Video, Heart, Shield, Zap } from 'lucide-react';
import { useLang } from '../LangContext';

export default function Footer() {
  const { t } = useLang();
  const year = new Date().getFullYear();

  const features = [
    { icon: <Zap style={{ width: 14, height: 14 }} />,    label: t('fastDownloads') },
    { icon: <Shield style={{ width: 14, height: 14 }} />, label: t('localPrivate') },
    { icon: <Heart style={{ width: 14, height: 14 }} />,  label: t('freeToUse') },
  ];

  return (
    <footer className="w-full mt-auto z-10">
      {/* Gradient separator */}
      <div
        className="h-px w-full"
        style={{ background: 'linear-gradient(90deg,transparent,rgba(121,40,202,0.35),transparent)' }}
      />

      <div
        className="w-full border-t border-white/[0.06]"
        style={{ background: 'rgba(9,9,11,0.9)', backdropFilter: 'blur(20px)' }}
      >
        {/* Feature pills row */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-4 sm:pt-5 pb-3 sm:pb-4 flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          {features.map(({ icon, label }, i) => (
            <span
              key={label}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-1.5 rounded-full text-[10px] sm:text-[11px] font-semibold text-white/40 border border-white/[0.07] animate-float"
              style={{ background: 'rgba(255,255,255,0.03)', animationDelay: `${i * 0.7}s`, animationDuration: `${3.5 + i * 0.5}s` }}
            >
              <span className="text-pink-500">{icon}</span>
              {label}
            </span>
          ))}
        </div>

        {/* Divider */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="h-px bg-white/[0.05]" />
        </div>

        {/* Bottom row */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 sm:py-4 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-center sm:text-left">
          {/* Logo small */}
          <div className="flex items-center gap-2 text-white/30">
            <div
              className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0"
              style={{ background: 'linear-gradient(135deg,#ff007a,#7928ca)' }}
            >
              <Video style={{ width: 12, height: 12, color: 'white' }} />
            </div>
            <span className="text-xs font-bold text-white/40">K99 Video Downloader</span>
          </div>

          {/* Copyright */}
          <p className="text-[10px] sm:text-[11px] text-white/25 font-medium">
            © {year} {t('footerCopy')}
          </p>

          {/* Tech badges */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {['yt-dlp', 'FFmpeg', 'Flask'].map(tech => (
              <span
                key={tech}
                className="px-2 py-0.5 rounded text-[9px] sm:text-[10px] font-bold text-white/25 border border-white/[0.06]"
                style={{ background: 'rgba(255,255,255,0.02)' }}
              >
                {tech}
              </span>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
