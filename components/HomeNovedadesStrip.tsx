import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import PremiumProfileCard, { type PremiumProfile } from './PremiumProfileCard';

type Props = { models: PremiumProfile[] };

/** Galería cinematográfica responsive; conserva el catálogo y los enlaces existentes. */
const HomeNovedadesStrip: React.FC<Props> = ({ models }) => {
  const track = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const novedades = useMemo(() => {
    const active = models.filter(m => m.active !== false);
    const recent = active.filter(m => m.isNew === true || Boolean(m.galleryUpdated));
    const used = new Set(recent.map(m => m.slug));
    return [...recent, ...active.filter(m => !used.has(m.slug))].slice(0, 12);
  }, [models]);

  useEffect(() => { setPage(p => Math.min(p, Math.max(0, novedades.length - 1))); }, [novedades.length]);

  const stepTo = useCallback((direction: -1 | 1) => {
    const el = track.current;
    if (!el) return;
    const items = Array.from(el.querySelectorAll<HTMLElement>('.vf-cinema-slide'));
    const target = items[Math.max(0, Math.min(items.length - 1, page + direction))];
    if (!target) return;
    el.scrollTo({ left: el.scrollLeft + target.getBoundingClientRect().left - el.getBoundingClientRect().left + (target.offsetWidth - el.clientWidth) / 2, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [page]);

  const syncPage = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const center = el.getBoundingClientRect().left + el.clientWidth / 2;
    const items = Array.from(el.querySelectorAll<HTMLElement>('.vf-cinema-slide'));
    let nearest = 0, distance = Infinity;
    items.forEach((item, index) => {
      const rect = item.getBoundingClientRect();
      const delta = Math.abs(rect.left + rect.width / 2 - center);
      if (delta < distance) { nearest = index; distance = delta; }
    });
    setPage(nearest);
  }, []);

  return (
    <section className="vf-lux-news vf-cinema-news" aria-labelledby="vf-lux-news-heading">
      <style>{`
        .vf-noir-home-page > .vf-lux-news.vf-cinema-news {margin:0 auto; position:relative; isolation:isolate; padding:clamp(36px,6vw,84px) 0; background:radial-gradient(ellipse at 50% 40%,#371421 0%,#1b0c14 50%,#12090e 100%); overflow:hidden;}
        .vf-cinema-news .vf-cinema-heading {text-align:center; margin:0 auto 30px; color:#f8eadd;}
        .vf-cinema-heading p {font-size:10px; letter-spacing:.34em; color:#c8aa86; margin:0 0 12px;}
        .vf-cinema-heading h2 {font-family:Georgia,serif; font-weight:400; font-size:clamp(42px,6vw,82px); line-height:1; margin:0;}
        .vf-cinema-heading span {display:block; font-size:10px; letter-spacing:.24em; color:#c8aa86; margin-top:15px;}
        .vf-cinema-news .vf-lux-news__gallery {position:relative; width:100%; max-width:1440px; margin:auto; padding:0;}
        .vf-cinema-news .vf-lux-news__track {--slide: min(39vw,460px); display:flex; align-items:center; justify-content:flex-start; gap:clamp(12px,2vw,28px); padding:22px calc((100% - var(--slide))/2); overflow-x:auto; scroll-snap-type:x mandatory; scrollbar-width:none; scroll-padding:0; width:100%; box-sizing:border-box;}
        .vf-cinema-news .vf-lux-news__track::-webkit-scrollbar {display:none;}
        .vf-cinema-slide {flex:0 0 var(--slide); min-width:0; scroll-snap-align:center;}
        .vf-cinema-news .vf-cinema-slide .vf-luxury-card {animation:none;scroll-snap-align:none;width:100%; min-width:0; max-width:none; margin:0; transform:scale(.88); opacity:.72; transition:transform .55s cubic-bezier(.2,.7,.2,1),opacity .55s; border:0; border-radius:0; box-shadow:none;}
        .vf-cinema-news .vf-cinema-slide.is-current .vf-luxury-card {transform:scale(1); opacity:1;}
        .vf-cinema-news .vf-cinema-slide .vf-luxury-card__link,.vf-cinema-news .vf-cinema-slide .vf-luxury-card__media {border:0; border-radius:0; box-shadow:none;}
        .vf-cinema-news .vf-lux-news__arrow {z-index:5; background:#1b0c14dd; border:1px solid #a68a6b; color:#f3dec7; border-radius:50%; top:50%; transform:translateY(-50%);}
        .vf-cinema-news .vf-lux-news__arrow--prev {left:4%;}
        .vf-cinema-news .vf-lux-news__arrow--next {right:4%;}
        .vf-cinema-news .vf-lux-news__arrow:disabled {opacity:.25;}
        .vf-cinema-progress {display:flex; align-items:center; justify-content:center; gap:16px; color:#d5b894; font-size:11px; letter-spacing:.12em; margin:14px auto 24px;}
        .vf-cinema-progress__line {width:100px;height:1px;background:#725348;position:relative;}
        .vf-cinema-progress__line i {display:block;height:1px;background:#e6c6a2;transition:width .3s;}
        @media(max-width:640px) {.vf-cinema-news .vf-lux-news__track {--slide:76vw; gap:10px;} .vf-cinema-news .vf-lux-news__arrow--prev {left:2%;} .vf-cinema-news .vf-lux-news__arrow--next {right:2%;} .vf-cinema-heading span {letter-spacing:.13em;}}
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
          disabled={page === 0}><ChevronLeft size={24} aria-hidden="true" /></button>
        <div ref={track} onScroll={syncPage} className="vf-lux-news__track" tabIndex={0} onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); stepTo(e.key === 'ArrowLeft' ? -1 : 1); } }}
          role="region" aria-roledescription="carrusel" aria-label="Últimos perfiles disponibles">
          {novedades.map((model, i) => (
            <div key={model.slug} className={`vf-cinema-slide${i === page ? " is-current" : ""}`}><PremiumProfileCard model={model} index={i} showNew /></div>
          ))}
        </div>
        <button type="button" onClick={() => stepTo(1)}
          className="vf-lux-news__arrow vf-lux-news__arrow--next" aria-label="Ver más perfiles" disabled={page >= novedades.length - 1}>
          <ChevronRight size={24} aria-hidden="true" /></button>
      </div>

      <div className="vf-cinema-progress" aria-label="Posición del carrusel">
        <span>{String(novedades.length ? page + 1 : 0).padStart(2, '0')}</span>
        <span className="vf-cinema-progress__line" aria-hidden="true"><i style={{width: `${novedades.length ? (page + 1) / novedades.length * 100 : 0}%`}} /></span>
        <span>{String(novedades.length).padStart(2, '0')}</span>
      </div>
      <Link to="/models" className="vf-lux-news__all">Ver todas las chicas <ArrowRight size={17} aria-hidden="true" /></Link>
    </section>
  );
};

export default HomeNovedadesStrip;
