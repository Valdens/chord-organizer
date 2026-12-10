import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import { ThemeProvider, createTheme, CssBaseline, Box, CircularProgress } from '@mui/material';
import { AuthProvider, useAuth } from './context/AuthContext';
import Navbar from './components/Navbar';
import Dashboard from './components/Dashboard';

const Login = lazy(() => import('./components/Login'));
const SongViewer = lazy(() => import('./components/SongViewer'));
const AddSong = lazy(() => import('./components/AddSong'));
const Stats = lazy(() => import('./components/Stats'));
const Migration = lazy(() => import('./components/Migration'));
const Playlists = lazy(() => import('./components/Playlists'));
const PlaylistView = lazy(() => import('./components/PlaylistView'));
const PendingApproval = lazy(() => import('./components/PendingApproval'));
const AdminPanel = lazy(() => import('./components/AdminPanel'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname !== '/') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [pathname]);
  return null;
}

function RouteLoader() {
  return (
    <Box sx={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <CircularProgress sx={{ color: '#4ade80' }} size={40} thickness={4} />
    </Box>
  );
}

// Obsidian Stage dark theme — crisp typography, hairline borders, luminous emerald accent
const darkTheme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: '#34d399', light: '#6ee7b7', dark: '#059669', contrastText: '#042f1e' },
    secondary: { main: '#818cf8' },
    background: { default: '#090b0f', paper: '#121620' },
    text: { primary: '#f8fafc', secondary: '#94a3b8' },
    divider: 'rgba(255, 255, 255, 0.07)',
  },
  typography: {
    fontFamily: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    h3: { fontWeight: 800, letterSpacing: '-0.03em' },
    h4: { fontWeight: 800, letterSpacing: '-0.025em' },
    h5: { fontWeight: 700, letterSpacing: '-0.02em' },
    h6: { fontWeight: 700, letterSpacing: '-0.015em' },
    button: {
      textTransform: 'none',
      fontWeight: 600,
      letterSpacing: '-0.01em',
    },
  },
  shape: {
    borderRadius: 14,
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        'html, body': {
          backgroundColor: '#090b0f',
          backgroundImage:
            'radial-gradient(ellipse 80% 45% at 50% -10%, rgba(52, 211, 153, 0.11), transparent 65%), radial-gradient(ellipse 50% 35% at 85% 0%, rgba(99, 102, 241, 0.06), transparent 60%)',
          backgroundAttachment: 'fixed',
          minHeight: '100%',
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: '12px',
          padding: '8px 18px',
          transition: 'all 0.18s ease',
        },
        containedPrimary: {
          boxShadow: '0 4px 14px rgba(52, 211, 153, 0.25)',
          '&:hover': {
            transform: 'translateY(-1px)',
            boxShadow: '0 6px 20px rgba(52, 211, 153, 0.35)',
          },
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'linear-gradient(180deg, rgba(255, 255, 255, 0.025) 0%, rgba(255, 255, 255, 0) 100%)',
          boxShadow: '0 10px 30px rgba(0, 0, 0, 0.28)',
          border: '1px solid rgba(255, 255, 255, 0.07)',
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: '12px',
          backgroundColor: 'rgba(18, 22, 32, 0.85)',
          transition: 'border-color 0.18s ease, box-shadow 0.18s ease',
          '& fieldset': {
            borderColor: 'rgba(255, 255, 255, 0.09)',
          },
          '&:hover fieldset': {
            borderColor: 'rgba(255, 255, 255, 0.18)',
          },
          '&.Mui-focused': {
            boxShadow: '0 0 0 3px rgba(52, 211, 153, 0.14)',
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 600,
          borderRadius: '8px',
        },
      },
    },
  },
});

function AppContent() {
  const { user, loading, appLoading, userStatus, userRole } = useAuth();

  if (loading || appLoading) {
    return (
      <Box
        sx={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#0f1115',
        }}
      >
        <CircularProgress sx={{ color: '#4ade80' }} size={50} thickness={4} />
      </Box>
    );
  }

  if (!user) {
    return (
      <Suspense fallback={<RouteLoader />}>
        <Login />
      </Suspense>
    );
  }

  // Gate on user status
  if (userStatus === 'pending') {
    return (
      <Suspense fallback={<RouteLoader />}>
        <PendingApproval />
      </Suspense>
    );
  }

  const isAdmin = userRole === 'admin';

  return (
    <Router>
      <ScrollToTop />
      <Navbar />
      <Suspense fallback={<RouteLoader />}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/song/:id" element={<SongViewer />} />
          <Route path="/add" element={<AddSong />} />
          <Route path="/stats" element={<Stats />} />
          <Route path="/playlists" element={<Playlists />} />
          <Route path="/playlist/:id" element={<PlaylistView />} />
          <Route path="/migrate" element={<Migration />} />
          {isAdmin && <Route path="/admin" element={<AdminPanel />} />}
        </Routes>
      </Suspense>
    </Router>
  );
}

function App() {
  return (
    <ThemeProvider theme={darkTheme}>
      <CssBaseline />
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
