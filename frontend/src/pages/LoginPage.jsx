import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, LogIn, ShieldCheck } from 'lucide-react';
import { useApp } from '../hooks/useApp';

export default function LoginPage() {
  const { login, authError, clearAuthError } = useApp();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setFormError('Enter both your staff username and password.');
      return;
    }
    setFormError('');
    clearAuthError();
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setFormError(err.message || 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeError = formError || authError;

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        backgroundColor: 'var(--color-bg)',
      }}
    >
      <div className="card" style={{ maxWidth: '420px', width: '100%', overflow: 'hidden' }}>
        <div
          style={{
            backgroundColor: 'var(--color-primary)',
            color: '#FFFFFF',
            padding: '24px 28px',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
          }}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '10px',
              backgroundColor: 'var(--color-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <ShieldCheck size={24} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>
              Forty Patients, One Hour
            </h1>
            <p style={{ margin: '2px 0 0', fontSize: '0.8125rem', color: '#CBD5E1' }}>
              Hospital Casualty Operations Portal
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="card-body"
          style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '24px 28px' }}
          noValidate
        >
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--color-text-secondary)' }}>
            Sign in with your authorised hospital staff credentials.
          </p>

          {activeError && (
            <div className="alert alert--danger" role="alert">
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>{activeError}</span>
            </div>
          )}

          <div className="form-field">
            <label className="form-label" htmlFor="login-username">
              Staff username <span className="form-required">*</span>
            </label>
            <input
              id="login-username"
              type="text"
              className="form-input"
              autoComplete="username"
              placeholder="Enter staff username"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (formError) setFormError('');
              }}
              disabled={submitting}
              required
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="login-password">
              Password <span className="form-required">*</span>
            </label>
            <input
              id="login-password"
              type="password"
              className="form-input"
              autoComplete="current-password"
              placeholder="Enter password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (formError) setFormError('');
              }}
              disabled={submitting}
              required
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '11px 16px' }}
            disabled={submitting}
          >
            <LogIn size={17} />
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
