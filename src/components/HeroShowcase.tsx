// إطار الهيرو: بيعرض صور من أقسام المنصة بالتبادل بدل صورة واحدة ثابتة.
// - الإطار ومساحته ثابتين مهما اتغيرت الصورة (نفس مقاس صورة الحاسبة) عشان الصفحة ما تنطّش.
// - أول صورة هي نفسها اللي كانت موجودة، فالصفحة بتبان زي ما هي قبل ما أي حاجة تتحمّل.
// - الصور بتظهر بـ object-contain على خلفية غامقة، فمفيش صورة بتتقص.
// - اللي مفعّل "تقليل الحركة" في جهازه بيشوف صورة واحدة ثابتة، من غير أي تبديل.
import React from 'react';

export interface HeroShot {
  src: string;
  alt: string;
}

const ROTATION_MS = 5200;
const FADE_MS = 900;

export const HeroShowcase: React.FC<{ shots: HeroShot[] }> = ({ shots }) => {
  const [index, setIndex] = React.useState(0);
  const [paused, setPaused] = React.useState(false);
  const [reduceMotion, setReduceMotion] = React.useState(false);

  React.useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduceMotion(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  React.useEffect(() => {
    if (reduceMotion || paused || shots.length < 2) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % shots.length);
    }, ROTATION_MS);
    return () => window.clearInterval(timer);
  }, [reduceMotion, paused, shots.length]);

  // بنحمّل الصورة الجاية قبل ما تظهر، عشان التبديل ما يبانش فيه وميض
  React.useEffect(() => {
    if (reduceMotion || shots.length < 2) return;
    const next = shots[(index + 1) % shots.length];
    const preload = new Image();
    preload.src = next.src;
  }, [index, reduceMotion, shots]);

  return (
    <div
      className="relative w-full aspect-[1400/624] overflow-hidden bg-slate-950"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {shots.map((shot, position) => (
        <img
          key={shot.src}
          src={shot.src}
          alt={shot.alt}
          aria-hidden={position !== index}
          loading={position === 0 ? 'eager' : 'lazy'}
          decoding="async"
          className={`absolute inset-0 h-full w-full object-contain transition-opacity ease-in-out ${
            position === index ? 'opacity-100' : 'opacity-0'
          }`}
          style={{ transitionDuration: `${FADE_MS}ms` }}
        />
      ))}

      {!reduceMotion && shots.length > 1 && (
        <div className="absolute inset-x-0 bottom-2.5 flex items-center justify-center gap-1.5" aria-hidden="true">
          {shots.map((shot, position) => (
            <span
              key={shot.src}
              className={`h-1.5 w-1.5 rounded-full transition-colors duration-500 ${
                position === index ? 'bg-cyan-300' : 'bg-white/25'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
};
