import { MotionConfig } from 'motion/react';
import { useEffect, useState } from 'react';
import { StageProvider } from './context/StageContext';
import { Splash } from './components/Splash';
import { HoloboxPage } from './pages/HoloboxPage';
import { HoloboxSignIn } from './pages/HoloboxSignIn';
import { AdminPage } from './pages/AdminPage';
import { AdminSignIn } from './pages/AdminSignIn';
import { RemotePage } from './pages/RemotePage';
import { RemoteSignIn } from './pages/RemoteSignIn';
import { getSession } from './services/api';
import type { Brand, Role } from './services/types';

/** /remote is always the phone. Opening the main address on a phone leads there too. */
function detectScreen(): Role {
  if (location.pathname === '/remote') return 'remote';
  if (location.pathname === '/admin') return 'admin';
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
  if (phone && !new URLSearchParams(location.search).has('holobox')) {
    history.replaceState(null, '', `/remote${location.hash}`);
    return 'remote';
  }
  return 'display';
}
const screenRole = detectScreen();
document.documentElement.dataset.screen = screenRole === 'display' ? 'holobox' : screenRole === 'admin' ? 'admin' : 'phone';

export function App() {
  const [brand, setBrand] = useState<Brand | null>(null);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = () =>
      getSession().then(
        (session) => {
          if (stopped) return;
          setBrand(session.brand);
          if (screenRole === 'display') {
            const params = new URLSearchParams(location.search);
            const orientation = params.has('landscape') ? 'landscape' : params.has('portrait') ? 'portrait' : session.brand.orientation || 'auto';
            if (orientation === 'portrait' || orientation === 'landscape') document.documentElement.dataset.orientation = orientation;
            else delete document.documentElement.dataset.orientation;
          }
          document.title = `${session.brand.companyName} ${{ display: 'demo stage', remote: 'remote', admin: 'admin' }[screenRole]}`;
          setSignedIn(screenRole === 'admin' ? session.full : screenRole === 'display' ? session.role === 'display' : session.role !== null);
        },
        () => {
          if (!stopped) timer = setTimeout(load, 1500);
        },
      );
    load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (screenRole !== 'display') return;
    const toggleFullscreen = (event: MouseEvent) => {
      if ((event.target as Element | null)?.closest('button, a, input, select')) return;
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      else document.documentElement.requestFullscreen?.().catch(() => {});
    };
    document.addEventListener('dblclick', toggleFullscreen);
    return () => document.removeEventListener('dblclick', toggleFullscreen);
  }, []);

  const SignIn = { display: HoloboxSignIn, remote: RemoteSignIn, admin: AdminSignIn }[screenRole];
  const Page = screenRole === 'display' ? HoloboxPage : RemotePage;
  return (
    <MotionConfig reducedMotion="user">
      {!brand ? (
        <Splash />
      ) : signedIn && screenRole === 'admin' ? (
        <AdminPage brand={brand} onSignedOut={() => setSignedIn(false)} />
      ) : signedIn ? (
        <StageProvider role={screenRole} onSignedOut={() => setSignedIn(false)} waiting={<Splash />}>
          <Page brand={brand} onSignedOut={() => setSignedIn(false)} />
        </StageProvider>
      ) : (
        <SignIn brand={brand} onSignedIn={() => setSignedIn(true)} />
      )}
    </MotionConfig>
  );
}
