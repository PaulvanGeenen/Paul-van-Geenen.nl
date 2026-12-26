import { useRef, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, BookOpen, Music } from 'lucide-react';
import { BOOKS } from '../data/books';
import appConfig from '../data/appConfig.json';
import { BookCard } from '../components/ui/BookCard';
import { motion } from 'motion/react';
import { MRIScanCTA } from '../components/ui/MRIScanCTA';

interface LibraryItem {
  id: number;
  slug: string;
  title: string;
  subtitle?: string;
  teaser?: string;
  cover_image?: string;
  music_track_title?: string;
  item_type?: string;
}

export function Books() {
  const bgVideoRef = useRef<HTMLVideoElement>(null);
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);

  useEffect(() => {
    if (bgVideoRef.current) {
      bgVideoRef.current.playbackRate = 0.5;
      bgVideoRef.current.play().catch(() => {
        // Handle potential autoplay block gracefully
      });
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/fragments_database.php?action=list_public')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.success && Array.isArray(data.fragments)) {
          setLibraryItems(data.fragments);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (libraryItems.length > 0 && window.location.hash === '#kleine-bibliotheek') {
      const el = document.getElementById('kleine-bibliotheek');
      if (el) {
        setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
      }
    }
  }, [libraryItems]);

  return (
    <div className="bg-[#FDFCFB] min-h-screen relative overflow-hidden">
      {/* Background Video Loop - High visibility with readability protection */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden h-full w-full">
        <video 
          ref={bgVideoRef}
          autoPlay 
          muted 
          loop 
          playsInline
          className="w-full h-full object-cover opacity-[0.3] saturate-[0.9]"
        >
          <source src="/videos/home.mp4" type="video/mp4" />
        </video>
        {/* Readability overlay: subtle white tint to separate text from video */}
        <div className="absolute inset-0 bg-white/40 backdrop-blur-[2px] z-10" />
      </div>

      <div className="section-padding relative z-10">
        <div className="max-w-7xl mx-auto">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-3xl mb-16"
        >
          <span className="inline-block text-earth-gold uppercase tracking-[0.3em] text-xs font-bold mb-4">
            De Collectie
          </span>
          <h1 className="text-5xl md:text-7xl font-serif italic text-earth-dark leading-[1.1] mb-8">
            De Reeks: Koester het Leven
          </h1>
          <div className="space-y-4 text-lg text-earth-warm leading-relaxed">
            <p>
              Mijn boeken vormen samen één groot verhaal. 
              Het zijn geen losse herinneringen maar één rauw, kloppend levenswerk. 
              Wil je de pijn, de passie en de uiteindelijke oerkracht tot in je diepste vezels voelen? 
              Dompel je dan onder in de onderstaande leesvolgorde.
            </p>
            <p className="text-xs font-bold text-accent-orange uppercase tracking-[0.2em]">Aanbevolen leesvolgorde</p>
          </div>
        </motion.div>

        {/* 4-Column Grid View - Added per user request */}
        <section className="mb-32">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 md:gap-10">
            {BOOKS.map((book, idx) => {
              const [mainTitle, subTitlePart] = book.title.includes(':') 
                ? book.title.split(':').map(s => s.trim()) 
                : [book.title, ''];

              return (
                <motion.div 
                  key={`grid-${book.id}`}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.5, delay: idx * 0.1 }}
                  className="flex flex-col group h-full"
                >
                  <Link to={`/boeken/${book.slug}`} className="block mb-8 overflow-hidden rounded-xl shadow-lg hover:shadow-2xl transition-all duration-500">
                    <div className="aspect-[2/3] relative bg-earth-dark/5">
                      <img 
                        src={book.coverUrl} 
                        alt={book.title}
                        width={400}
                        height={600}
                        loading={idx < 4 ? "eager" : "lazy"}
                        className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                      />
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors duration-500" />
                    </div>
                  </Link>
                  <div className="flex-grow flex flex-col">
                    <div className="mb-4 min-h-[48px] flex flex-col justify-start">
                      <h3 className="text-xl font-serif font-bold text-earth-dark leading-tight">
                        {mainTitle}
                      </h3>
                      {subTitlePart && (
                        <h4 className="text-xl font-serif font-bold text-earth-dark leading-tight">
                          {subTitlePart}
                        </h4>
                      )}
                    </div>
                    
                    <p className="text-earth-dark font-medium mb-2 min-h-[32px] flex items-center">
                      {book.subtitle}
                    </p>
                    
                    <div className="min-h-[80px] mb-4">
                      <p className="text-earth-warm/80 text-sm font-light leading-relaxed">
                        {book.teaser}
                      </p>
                    </div>
                  </div>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-2">
                    <Link 
                      to={`/boeken/${book.slug}`} 
                      className="inline-flex items-center gap-2 text-earth-clay font-bold text-[10px] uppercase tracking-[0.2em] hover:text-earth-dark transition-colors"
                    >
                      Lees meer <span className="text-lg leading-none">→</span>
                    </Link>
                    {book.slug === 'de-geboorte-van-de-leeuw' && (
                      <Link
                        to="/inkijkexemplaar/de-geboorte-van-de-leeuw"
                        onClick={() => {
                          document.documentElement.requestFullscreen?.().catch(() => {});
                        }}
                        className="group/sample relative inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-gradient-to-r from-amber-500/12 via-yellow-400/15 to-amber-500/12 border border-amber-600/35 hover:border-amber-500/70 text-[11px] font-semibold text-earth-dark hover:text-amber-900 shadow-[0_0_12px_rgba(234,179,8,0.22)] hover:shadow-[0_0_20px_rgba(234,179,8,0.45)] transition-all duration-300"
                      >
                        <span className="relative flex items-center justify-center">
                          <span className="absolute -inset-1.5 rounded-full bg-amber-400/55 blur-[5px] animate-pulse pointer-events-none" />
                          <BookOpen className="relative w-3.5 h-3.5 text-amber-700 drop-shadow-[0_0_6px_rgba(245,158,11,0.75)]" />
                        </span>
                        <span>Inkijkexemplaar</span>
                      </Link>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>

        {appConfig.features.showDetailedBookInfo && (
          <div className="space-y-24 pt-16 border-t border-earth-clay/10">
            <h2 className="text-3xl font-serif text-earth-dark mb-16 text-center italic">Uitgediept in detail</h2>
            {BOOKS.map((book, index) => (
              <motion.div 
                key={book.id}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className={`flex flex-col ${index % 2 === 0 ? 'lg:flex-row' : 'lg:flex-row-reverse'} gap-12 items-start`}
              >
                {/* Image Column */}
                <div className="w-full lg:w-1/3">
                  <BookCard book={book} />
                </div>

                {/* Text Column */}
                <div className="w-full lg:w-2/3 flex flex-col justify-center">
                  <div className="flex flex-col gap-2 mb-6">
                    <div className="flex items-center gap-4">
                      <span className="w-10 h-10 rounded-full border border-earth-clay/30 text-earth-clay flex items-center justify-center font-serif text-xl">
                        {book.order}
                      </span>
                      <h2 className="text-3xl md:text-4xl font-serif text-earth-clay">{book.title}</h2>
                    </div>
                    <p className="text-earth-warm font-serif italic ml-14">{book.subtitle}</p>
                  </div>
                  
                  <div className="ml-0 lg:ml-14">
                    {/* === AANGEPASTE DESCRIPTION MET ALINEA'S === */}
                    <div className="prose prose-earth text-earth-warm/80 max-w-none mb-8 space-y-6">
                      {Array.isArray(book.description) ? (
                        book.description.map((paragraph, idx) => (
                          <div key={idx}>
                            <p className="text-lg leading-relaxed">
                              {paragraph}
                            </p>
                            {paragraph === "Dit boek is de loodzware, maar majestueuze proloog op mijn schrijverschap." && (
                              <MRIScanCTA className="my-16 -ml-0 lg:-ml-14" />
                            )}
                          </div>
                        ))
                      ) : (
                        <>
                          <p className="text-lg leading-relaxed">{book.description}</p>
                          {book.description === "Dit boek is de loodzware, maar majestueuze proloog op mijn schrijverschap." && (
                            <MRIScanCTA className="my-16 -ml-0 lg:-ml-14" />
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}

        {/* Kleine Bibliotheek — Losse boekjes & korte verhalen uit Beheer */}
        {libraryItems.length > 0 && (
          <section id="kleine-bibliotheek" className="mt-28 pt-16 border-t border-earth-clay/20 scroll-mt-24">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="max-w-3xl mb-12"
            >
              <span className="inline-block text-earth-gold uppercase tracking-[0.3em] text-xs font-bold mb-3">
                Kleine Bibliotheek
              </span>
              <h2 className="text-3xl md:text-5xl font-serif italic text-earth-dark leading-tight mb-4">
                Korte Verhalen &amp; Losse Uitgaven
              </h2>
              <p className="text-base md:text-lg text-earth-warm leading-relaxed">
                Losse boekjes en seizoensuitgaven buiten de vierdelige hoofdreeks — direct te lezen in de interactieve eBook-lezer.
              </p>
            </motion.div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 md:gap-10">
              {libraryItems.map((item, idx) => {
                const readPath = `/${item.item_type === 'fragment' ? 'fragment' : 'verhaal'}/${encodeURIComponent(item.slug)}?from=boeken`;
                return (
                  <motion.div
                    key={item.id || item.slug}
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.45, delay: idx * 0.08 }}
                    className="flex flex-col group h-full bg-white/75 backdrop-blur-sm border border-earth-clay/15 rounded-2xl p-4 shadow-md hover:shadow-xl transition-all duration-300"
                  >
                    <Link to={readPath} state={{ fromBooks: true }} className="block mb-5 overflow-hidden rounded-xl shadow-md bg-[#120f0c]">
                      <div className="aspect-[2/3] relative bg-[#120f0c] flex items-center justify-center">
                        {item.cover_image ? (
                          <img
                            src={item.cover_image}
                            alt={item.title}
                            className="w-full h-full object-contain transition-transform duration-700 group-hover:scale-105"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-[#1c1916] text-earth-gold">
                            <BookOpen className="w-12 h-12 opacity-60" />
                          </div>
                        )}
                      </div>
                    </Link>

                    <div className="flex-grow flex flex-col">
                      <div className="flex flex-wrap items-center gap-1.5 mb-2">
                        <span className="px-2 py-0.5 rounded-full bg-earth-gold/15 text-earth-dark border border-earth-gold/30 text-[10px] font-bold uppercase tracking-wider">
                          {item.item_type === 'fragment' ? 'Fragment' : 'eBook'}
                        </span>
                        {item.music_track_title && (
                          <span className="px-2 py-0.5 rounded-full bg-earth-clay/10 text-earth-warm text-[10px] font-medium inline-flex items-center gap-1 truncate max-w-[160px]">
                            <Music className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">{item.music_track_title}</span>
                          </span>
                        )}
                      </div>

                      <h3 className="text-xl font-serif font-bold text-earth-dark leading-tight mb-1">
                        {item.title}
                      </h3>
                      {item.subtitle && (
                        <p className="text-xs font-serif italic text-earth-warm mb-2">{item.subtitle}</p>
                      )}
                      {item.teaser && (
                        <p className="text-sm text-earth-warm/85 line-clamp-3 mb-4 leading-relaxed">
                          {item.teaser}
                        </p>
                      )}

                      <div className="mt-auto pt-2">
                        <Link
                          to={readPath}
                          state={{ fromBooks: true }}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-earth-dark hover:bg-earth-clay text-white text-xs font-bold tracking-wider uppercase transition-colors shadow"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Lees nu</span>
                        </Link>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  </div>
);
}
