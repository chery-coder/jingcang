import React, { useEffect, useState, Component, type ReactNode, type ErrorInfo } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { LoginPage } from './pages/LoginPage';
import { BrowserCatalogPage } from './pages/BrowserCatalogPage';
import { ViewerPage } from './pages/ViewerPage';
import { SessionListPage } from './pages/SessionListPage';
import { MobileDevicesPage } from './pages/MobileDevicesPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { api } from './api/client';
import { ThemeProvider } from './context/ThemeContext';

class ErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ maxWidth: 560, margin: '80px auto', padding: '32px 24px', textAlign: 'center', background: 'var(--bg-card, #1e293b)', borderRadius: 12, border: '1px solid var(--border-color, #334155)', color: 'var(--text-main, #f8fafc)' }}>
          <h2 style={{ fontSize: 20, marginBottom: 12, color: '#f87171' }}>组件渲染发生异常</h2>
          <p style={{ color: 'var(--text-muted, #94a3b8)', fontSize: 14, marginBottom: 24, wordBreak: 'break-all' }}>
            {this.state.error?.message || '未知渲染错误'}
          </p>
          <button
            onClick={() => { this.setState({ hasError: false, error: null }); window.location.reload(); }}
            style={{ padding: '8px 20px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 14, fontWeight: 500 }}
          >
            重新加载页面
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export const App: React.FC = () => {
  const [user, setUser] = useState<{ username: string; role: string } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getMe()
      .then((u) => setUser(u))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div style={{ textAlign: 'center', padding: '100px 0', color: 'var(--text-muted, #94a3b8)' }}>正在加载镜舱 (JingCang)...</div>;
  }

  return (
    <ThemeProvider>
      <BrowserRouter>
      {user && <Navbar user={user} onLogout={() => setUser(null)} />}
      <ErrorBoundary>
        <Routes>
          <Route
            path="/login"
            element={user ? <Navigate to="/browsers" replace /> : <LoginPage onLoginSuccess={setUser} />}
          />
          <Route
            path="/browsers"
            element={user ? <BrowserCatalogPage isAdmin={user.role === 'admin'} /> : <Navigate to="/login" replace />}
          />
          <Route
            path="/viewer/:sessionId"
            element={user ? <ViewerPage /> : <Navigate to="/login" replace />}
          />
          <Route path="/mobile" element={user ? <MobileDevicesPage /> : <Navigate to="/login" replace />} />
          <Route
            path="/sessions"
            element={user ? <SessionListPage /> : <Navigate to="/login" replace />}
          />
          <Route
            path="/admin"
            element={user && user.role === 'admin' ? <AdminDashboardPage /> : <Navigate to="/browsers" replace />}
          />
          <Route path="*" element={<Navigate to={user ? "/browsers" : "/login"} replace />} />
        </Routes>
      </ErrorBoundary>
    </BrowserRouter>
  </ThemeProvider>
  );
};
