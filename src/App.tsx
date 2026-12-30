import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { useEffect, useState, lazy, Suspense, Component, ErrorInfo, ReactNode } from 'react';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { AnalyticsTracker } from './components/AnalyticsTracker';

// Error Boundary Component
class ErrorBoundary extends Component<{children: ReactNode}, {hasError: boolean}> {
  constructor(props: {children: ReactNode}) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center min-h-screen p-6 text-center">
          <h2 className="text-2xl font-serif text-earth-dark mb-4">Oeps! Er ging iets mis.</h2>
          <p className="text-earth-warm mb-8">De pagina kon niet worden geladen. Probeer de browser te verversen.</p>
          <button onClick={() => window.location.reload()} className="btn-primary">Verversen</button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Lazy load page components
const Home = lazy(() => import('./pages/Home').then(module => ({ default: module.Home })));
const Books = lazy(() => import('./pages/Books').then(module => ({ default: module.Books })));
const BookDetail = lazy(() => import('./pages/BookDetail').then(module => ({ default: module.BookDetail })));
const About = lazy(() => import('./pages/About').then(module => ({ default: module.About })));
const Contact = lazy(() => import('./pages/Contact').then(module => ({ default: module.Contact })));
const Echo = lazy(() => import('./pages/Echo').then(module => ({ default: module.Echo })));
const AiBloopersGallery = lazy(() => import('./pages/AiBloopersGallery').then(module => ({ default: module.AiBloopersGallery })));
const Fragments = lazy(() => import('./pages/Fragments').then(module => ({ default: module.Fragments })));
const MRIScan = lazy(() => import('./pages/MRIScan').then(module => ({ default: module.MRIScan })));
const Admin = lazy(() => import('./pages/Admin').then(module => ({ default: module.Admin })));
const QRStudio = lazy(() => import('./pages/QRStudio').then(module => ({ default: module.QRStudio })));
const Music = lazy(() => import('./pages/Music').then(module => ({ default: module.Music })));
const QRRedirect = lazy(() => import('./pages/QRRedirect').then(module => ({ default: module.QRRedirect })));
const Privacy = lazy(() => import('./pages/Privacy').then(module => ({ default: module.Privacy })));
const Cookies = lazy(() => import('./pages/Cookies').then(module => ({ default: module.Cookies })));
const Terms = lazy(() => import('./pages/Terms').then(module => ({ default: module.Terms })));
const BookSampleReader = lazy(() => import('./pages/BookSampleReader').then(module => ({ default: module.BookSampleReader })));
const QrVideoPlayer = lazy(() => import('./pages/QrVideoPlayer').then(module => ({ default: module.QrVideoPlayer })));
const Tolk = lazy(() => import('./pages/Tolk'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

import { AudioProvider, useAudio } from './context/AudioContext';
import { LionBooksIntro, requestAutoFullscreenOnce } from './components/ui/LionBooksIntro';
import { LogboekOverlay } from './components/LogboekOverlay';
import { ChristmasAtmosphere } from './components/ChristmasAtmosphere';
import { SeoHead } from './components/SeoHead';
import { CookieNotice } from './components/CookieNotice';
import { decodeLogboekShareCode, openLogboekOverlay } from './lib/logboek';

function LogboekDirectRoute() {
  const { entryId } = useParams<{ entryId?: string }>();
  const { search } = useLocation();

  useEffect(() => {
    const params = new URLSearchParams(search);
    const vParam = params.get('v');
    const queryId = params.get('id');

    let parsedId: number | undefined;
    if (vParam) {
      const decoded = decodeLogboekShareCode(vParam);
      if (decoded !== null) parsedId = decoded;
    }
    if (parsedId === undefined && entryId) {
      if (/^\d+$/.test(entryId)) {
        parsedId = Number(entryId);
      } else {
        const decoded = decodeLogboekShareCode(entryId);
        if (decoded !== null) parsedId = decoded;
      }
    }
    if (parsedId === undefined && queryId && /^\d+$/.test(queryId)) {
      parsedId = Number(queryId);
    }

    openLogboekOverlay(0, parsedId);
  }, [entryId, search]);

  return <Home />;
}

function GlobalLogboekOverlay() {
  const [isOpen, setIsOpen] = useState(false);
  const [initialIndex, setInitialIndex] = useState(0);
  const [initialEntryId, setInitialEntryId] = useState<number | null>(null);

  useEffect(() => {
    const handleOpen = (e: Event) => {
      const custom = e as CustomEvent<{ entryIndex?: number; entryId?: number }>;
      setInitialIndex(custom.detail?.entryIndex ?? 0);
      setInitialEntryId(custom.detail?.entryId ?? null);
      setIsOpen(true);
    };
    window.addEventListener('pvg-open-logboek', handleOpen);
    return () => window.removeEventListener('pvg-open-logboek', handleOpen);
  }, []);

  return (
    <LogboekOverlay
      isOpen={isOpen}
      initialIndex={initialIndex}
      initialEntryId={initialEntryId}
      onClose={() => setIsOpen(false)}
    />
  );
}

function AdminAmbientSuppressor() {
  const { pathname } = useLocation();
  const { setIsAdminRoute } = useAudio();
  useEffect(() => {
    const p = pathname.toLowerCase();
    setIsAdminRoute(p.startsWith('/beheer') || p.startsWith('/inkijkexemplaar') || p.startsWith('/fragment/') || p.startsWith('/verhaal/') || p.startsWith('/video-play'));
  }, [pathname, setIsAdminRoute]);
  return null;
}

function AutoFullscreenOnFirstClick() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname.toLowerCase().startsWith('/beheer')) return;
    try {
      if (sessionStorage.getItem('pvg_auto_fullscreen_done') === '1') return;
    } catch {
      return;
    }
    const onFirstClick = () => {
      requestAutoFullscreenOnce();
      window.removeEventListener('click', onFirstClick, true);
    };
    window.addEventListener('click', onFirstClick, true);
    return () => {
      window.removeEventListener('click', onFirstClick, true);
    };
  }, [pathname]);
  return null;
}

function LoadingScreen() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="w-12 h-12 border-4 border-earth-clay/20 border-t-earth-clay rounded-full animate-spin" />
    </div>
  );
}

interface LayoutWrapperProps {
  children: ReactNode;
}

function LayoutWrapper({ children }: LayoutWrapperProps) {
  const { pathname } = useLocation();
  
  // Clean QR redirects have no navbar or footer.
  // Identified if path starts with redirect patterns (/qr/, /qrcode/, /scan/)
  // or is a dynamic second-slash identifier that is not an existing site page.
  const isRedirectPage = 
    pathname.toLowerCase().startsWith('/music') ||
    pathname.toLowerCase().startsWith('/album') ||
    pathname.toLowerCase().startsWith('/inkijkexemplaar') ||
    pathname.toLowerCase().startsWith('/fragment/') ||
    pathname.toLowerCase().startsWith('/verhaal/') ||
    pathname.toLowerCase().startsWith('/video-play') ||
    pathname.startsWith('/qr/') || 
    pathname.startsWith('/qrcode/') || 
    pathname.startsWith('/scan/') ||
    (pathname !== '/' && 
     !['/boeken', '/de-echo', '/ai-art', '/fragmenten', '/over-mij', '/contact', '/mri-scan', '/beheer', '/privacy', '/cookies', '/voorwaarden', '/tolk', '/logboek'].some(p => pathname.toLowerCase().startsWith(p)));

  if (isRedirectPage) {
    return (
      <main className="flex-grow">
        {children}
      </main>
    );
  }

  return (
    <div className="flex flex-col min-h-screen">
      <Navbar />
      <main className="flex-grow pt-16 md:pt-20">
        {children}
      </main>
      <Footer />
      <CookieNotice />
    </div>
  );
}

export default function App() {
  return (
    <AudioProvider>
      <Router>
        <SeoHead />
        <ChristmasAtmosphere />
        <LionBooksIntro />
        <GlobalLogboekOverlay />
        <ScrollToTop />
        <AutoFullscreenOnFirstClick />
        <AdminAmbientSuppressor />
        <AnalyticsTracker />
        <LayoutWrapper>
          <ErrorBoundary>
            <Suspense fallback={<LoadingScreen />}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/boeken" element={<Books />} />
                <Route path="/boeken/:slug" element={<BookDetail />} />
                <Route path="/inkijkexemplaar/:slug" element={<BookSampleReader />} />
                <Route path="/fragment/:slug" element={<BookSampleReader mode="fragment" />} />
                <Route path="/verhaal/:slug" element={<BookSampleReader mode="fragment" />} />
                <Route path="/video-play" element={<QrVideoPlayer />} />
                <Route path="/de-echo" element={<Echo />} />
                <Route path="/de-echo/ai-gruwelen" element={<AiBloopersGallery />} />
                <Route path="/ai-art" element={<AiBloopersGallery skipWarning />} />
                <Route path="/fragmenten" element={<Fragments />} />
                <Route path="/over-mij" element={<About />} />
                <Route path="/contact" element={<Contact />} />
                <Route path="/mri-scan" element={<MRIScan />} />
                <Route path="/logboek" element={<LogboekDirectRoute />} />
                <Route path="/logboek/:entryId" element={<LogboekDirectRoute />} />
                <Route path="/privacy" element={<Privacy />} />
                <Route path="/cookies" element={<Cookies />} />
                <Route path="/voorwaarden" element={<Terms />} />
                <Route path="/beheer" element={<Admin />} />
                <Route path="/beheer/qr-studio" element={<QRStudio />} />
                <Route path="/tolk" element={<Tolk />} />
                <Route path="/music" element={<Music />} />
                <Route path="/music/*" element={<Music />} />
                <Route path="/album/*" element={<Music />} />
                <Route path="/neon" element={<Navigate to="/album/under-black-neon/audio/sub-off" replace />} />
                <Route path="/@music" element={<Music />} />
                <Route path="/@music/*" element={<Music />} />
                <Route path="/:qrCode" element={<QRRedirect />} />
                <Route path="/qr/:qrCode" element={<QRRedirect />} />
                <Route path="/qrcode/:qrCode" element={<QRRedirect />} />
                <Route path="/scan/:qrCode" element={<QRRedirect />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </LayoutWrapper>
      </Router>
    </AudioProvider>
  );
}

