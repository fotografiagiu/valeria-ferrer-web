import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import PremiumProfileCard, { type PremiumProfile } from './PremiumProfileCard';

type Props = { models: PremiumProfile[] };

/** Galería cinematográfica responsive; conserva el catálogo y los enlaces existentes. */
const HomeNovedadesStrip: React.FC<Props> = ({ models }) => {
  const swipe = useRef<{x:number;y:number} | null>(null);
  const reducedMotion = useReducedMotion();
  const [page, setPage] = useState(0);
  const novedades = useMemo(() => {
    const active = models.filter(m => m.active !== false);
    const recent = active.filter(m => m.isNew === true || Boolean(m.galleryUpdated));
    return recent.slice(0, 3);
  }, [models]);

  const latest = novedades[0]?.slug;
  useEffect(() => { setPage(0); }, [latest, novedades.length]);
  const count = novedades.length;
  const current = count ? page % count : 0;
  const stepTo = useCallback((direction: -1 | 1) => {
    if (count > 1) setPage(p => (p - direction + count) % count);
  }, [count]);

  return (
    <section className="vf-lux-news vf-cinema-news" aria-labelledby="vf-lux-news-heading">
      <style>{`
        .vf-noir-home-page > .vf-lux-news.vf-cinema-news {margin:0 auto; position:relative; isolation:isolate; padding:clamp(36px,6vw,84px) 0; background:radial-gradient(ellipse at 50% 40%,#371421 0%,#1b0c14 50%,#12090e 100%); overflow:hidden;}
        .vf-cinema-news .vf-cinema-heading {text-align:center; margin:0 auto 30px; color:#f8eadd;}
        .vf-cinema-heading p {font-size:10px; letter-spacing:.34em; color:#c8aa86; margin:0 0 12px;}
        .vf-cinema-heading h2 {font-family:Georgia,serif; font-weight:400; font-size:clamp(42px,6vw,82px); line-height:1; margin:0;}
        .vf-cinema-heading span {display:block; font-size:10px; letter-spacing:.24em; color:#c8aa86; margin-top:15px;}
        .vf-cinema-news .vf-lux-news__gallery {position:relative; width:100%; max-width:1440px; margin:auto; padding:0;}
        .vf-cinema-news .vf-lux-news__track {display:flex; align-items:center; justify-content:center; gap:0; padding:22px 6%; overflow:hidden; width:100%; box-sizing:border-box; touch-action:pan-y;}
        .vf-cinema-news .vf-lux-news__track::-webkit-scrollbar {display:none;}
        .vf-cinema-slide {flex:0 0 29%; min-width:0; max-width:410px; position:relative;}
        .vf-cinema-slide.is-current {flex-basis:37%;max-width:480px;z-index:2;}
        .vf-cinema-news .vf-cinema-slide .vf-luxury-card {animation:none;scroll-snap-align:none;width:100%; min-width:0; max-width:none; margin:0; transform:scale(.92); opacity:.86; transition:transform .55s cubic-bezier(.2,.7,.2,1),opacity .55s; border:0; border-radius:0; box-shadow:none;}
        .vf-cinema-news .vf-cinema-slide.is-current .vf-luxury-card {transform:scale(1); opacity:1;}
        .vf-cinema-news .vf-cinema-slide .vf-luxury-card__link,.vf-cinema-news .vf-cinema-slide .vf-luxury-card__media {border:0; border-radius:0; box-shadow:none;}
        .vf-cinema-news .vf-lux-news__arrow {z-index:5; background:#1b0c14dd; border:1px solid #a68a6b; color:#f3dec7; border-radius:50%; top:50%; transform:translateY(-50%);}
        .vf-cinema-news .vf-lux-news__arrow--prev {left:4%;}
        .vf-cinema-news .vf-lux-news__arrow--next {right:4%;}
        .vf-cinema-news .vf-lux-news__arrow:disabled {opacity:.25;}
        .vf-cinema-progress {display:flex; align-items:center; justify-content:center; gap:16px; color:#d5b894; font-size:11px; letter-spacing:.12em; margin:14px auto 24px;}
        .vf-cinema-progress__line {width:100px;height:1px;background:#725348;position:relative;}
        .vf-cinema-progress__line i {display:block;height:1px;background:#e6c6a2;transition:width .3s;}
        @media(max-width:640px) {.vf-cinema-news .vf-lux-news__track {padding:16px 0; gap:0;} .vf-cinema-news .vf-lux-news__arrow--prev {left:2%;} .vf-cinema-news .vf-lux-news__arrow--next {right:2%;} .vf-cinema-heading span {letter-spacing:.13em;} .vf-cinema-news .vf-cinema-slide {flex-basis:24%;} .vf-cinema-news .vf-cinema-slide.is-current {flex-basis:52%;} .vf-cinema-news .vf-cinema-slide:not(.is-current) .vf-luxury-card__information {padding:5px;} .vf-cinema-news .vf-cinema-slide:not(.is-current) .vf-luxury-card__information h3 {font-size:clamp(12px,3vw,20px);} .vf-cinema-news .vf-cinema-slide:not(.is-current) .vf-luxury-card__cta {display:none;} }
        @media(prefers-reduced-motion:reduce) {.vf-cinema-slide .vf-luxury-card,.vf-cinema-progress__line i {transition:none;}}
      `}</style>
      <header className="vf-cinema-heading">
        <p>VALERIA FERRER</p>
        <h2 id="vf-lux-news-heading">Novedades</h2>
        <span>ÚLTIMAS INCORPORACIONES</span>
      </header>

      <div className="vf-lux-news__gallery">
        <button type="button" onClick={() => stepTo(-1)}
          className="vf-lux-news__arrow vf-lux-news__arrow--prev" aria-label="Ver perfiles anteriores"
          disabled={count < 2}><ChevronLeft size={24} aria-hidden="true" /></button>
        <div className="vf-lux-news__track" tabIndex={0} onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); stepTo(e.key === 'ArrowLeft' ? -1 : 1); } }}
          onTouchStart={e => { swipe.current = {x:e.touches[0].clientX,y:e.touches[0].clientY}; }} onTouchEnd={e => { const start = swipe.current; swipe.current = null; if (!start) return; const dx = e.changedTouches[0].clientX - start.x; const dy = e.changedTouches[0].clientY - start.y; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) stepTo(dx < 0 ? 1 : -1); }}
          role="region" aria-roledescription="carrusel" aria-label="Últimos perfiles disponibles">
          {novedades.map((model, i) => {
            const offset = (i - current + count) % count;
            const order = offset === 0 ? 1 : offset === 1 ? 0 : 2;
            return <motion.div layout={!reducedMotion} transition={{duration: reducedMotion ? 0 : .55, ease: [0.2,0.7,0.2,1]}} key={model.slug} style={{order}} className={`vf-cinema-slide${i === current ? " is-current" : ""}`}><PremiumProfileCard model={model} index={i} showNew /></motion.div>;
          })}
        </div>
        <button type="button" onClick={() => stepTo(1)}
          className="vf-lux-news__arrow vf-lux-news__arrow--next" aria-label="Ver más perfiles" disabled={count < 2}>
          <ChevronRight size={24} aria-hidden="true" /></button>
      </div>

      <div className="vf-cinema-progress" aria-label="Posición del carrusel">
        <span>{String(novedades.length ? current + 1 : 0).padStart(2, '0')}</span>
        <span className="vf-cinema-progress__line" aria-hidden="true"><i style={{width: `${novedades.length ? (current + 1) / novedades.length * 100 : 0}%`}} /></span>
        <span>{String(novedades.length).padStart(2, '0')}</span>
      </div>
      <Link to="/models" className="vf-lux-news__all">Ver todas las chicas <ArrowRight size={17} aria-hidden="true" /></Link>
    </section>
  );
};

export default HomeNovedadesStrip;
