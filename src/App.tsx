import { AuthProvider } from './contexts/AuthContext';
import { useAuth } from './contexts/useAuth';
import { useRoute } from './lib/route';
import { LoginForm } from './components/LoginForm';
import { SignUp } from './components/SignUp';
import { ForgotPassword } from './components/ForgotPassword';
import { PasswordRecovery } from './components/PasswordRecovery';
import { Onboarding } from './components/Onboarding';
import { Dashboard } from './components/Dashboard';
import { Privacy, Terms } from './components/Legal';

function AppContent() {
  const { user, loading, recovery } = useAuth();
  const [route] = useRoute();

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }} role="status" aria-label="Loading">
        <span className="spinner" style={{ width: 28, height: 28, color: 'var(--muted)' }} />
      </div>
    );
  }

  if (user && recovery) return <PasswordRecovery />;
  if (!user) {
    if (route === '/signup') return <SignUp />;
    if (route === '/forgot') return <ForgotPassword />;
    if (route === '/privacy') return <Privacy />;
    if (route === '/terms') return <Terms />;
    return <LoginForm />;
  }
  if (!user.profile) return <Onboarding />;
  return <Dashboard />;
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
