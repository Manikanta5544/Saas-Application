import { AuthProvider } from './contexts/AuthContext';
import { useAuth } from './contexts/useAuth';
import { LoginForm } from './components/LoginForm';
import { Dashboard } from './components/Dashboard';
import { Brand } from './ui/Brand';

function NoWorkspace({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  return (
    <main className="center-screen auth-root">
      <div className="center-card">
        <Brand />
        <h1 style={{ fontSize: '1.75rem' }}>No workspace yet</h1>
        <p>
          {email} is signed in, but it is not part of a workspace. Ask a workspace admin to add you, then sign in
          again.
        </p>
        <button className="btn btn-primary" onClick={onSignOut}>Sign out</button>
      </div>
    </main>
  );
}

function AppContent() {
  const { user, loading, signOut } = useAuth();

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }} role="status" aria-label="Loading">
        <span className="spinner" style={{ width: 28, height: 28, color: 'var(--muted)' }} />
      </div>
    );
  }

  if (!user) return <LoginForm />;
  if (!user.profile) return <NoWorkspace email={user.email} onSignOut={() => void signOut()} />;
  return <Dashboard />;
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
