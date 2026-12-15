import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

/**
 * ErrorBoundary قابل استفاده مجدد با رابط فارسی RTL
 * برای جلوگیری از کرش کامل برنامه در نمای ۳D، پلان ۲D، نستینگ و بازرسی
 */
export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
    this.handleReset = this.handleReset.bind(this);
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    if (typeof this.props.onError === 'function') {
      this.props.onError(error, errorInfo);
    } else if (typeof console !== 'undefined' && console.error) {
      console.error('[ErrorBoundary]', error, errorInfo);
    }
  }

  handleReset() {
    this.setState({ hasError: false, error: null });
    if (typeof this.props.onReset === 'function') {
      this.props.onReset();
    }
  }

  render() {
    if (this.state.hasError) {
      if (typeof this.props.fallback === 'function') {
        return this.props.fallback({ error: this.state.error, reset: this.handleReset });
      }
      if (this.props.fallback) {
        return this.props.fallback;
      }

      const title = this.props.title || 'خطا در نمایش این بخش';
      const subtitle =
        this.props.subtitle ||
        'یک خطای غیرمنتظره در رندر این نما رخ داد. می‌توانید بدون از دست رفتن اطلاعات، نما را بازنشانی کنید.';
      const message = this.state.error?.message || '';

      return (
        <div style={wrapperStyle} dir="rtl" role="alert">
          <div style={cardStyle}>
            <div style={iconBoxStyle}>
              <AlertTriangle size={24} color="var(--t-danger-light, #f87171)" />
            </div>
            <h3 style={titleStyle}>{title}</h3>
            <p style={subtitleStyle}>{subtitle}</p>
            {message && (
              <pre style={errorPreStyle} dir="ltr">
                {message}
              </pre>
            )}
            <button type="button" onClick={this.handleReset} style={resetBtnStyle}>
              <RotateCcw size={15} />
              <span>تلاش مجدد / بازنشانی نما</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

const wrapperStyle = {
  width: '100%',
  height: '100%',
  minHeight: 220,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 20,
  background: 'var(--t-bg-deep, #0a0e1a)',
  color: 'var(--t-text, #f8fafc)',
};

const cardStyle = {
  width: 'min(480px, 100%)',
  background: 'var(--t-bg-panel, #0f172a)',
  border: '1px solid var(--t-border-strong, #334155)',
  borderRadius: 16,
  padding: '22px 20px',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  textAlign: 'center',
  gap: 12,
  boxShadow: '0 16px 40px rgba(0, 0, 0, 0.35)',
};

const iconBoxStyle = {
  width: 48,
  height: 48,
  borderRadius: 12,
  background: 'rgba(239, 68, 68, 0.14)',
  border: '1px solid rgba(239, 68, 68, 0.35)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const titleStyle = {
  margin: 0,
  fontSize: 15.5,
  fontWeight: 800,
  color: 'var(--t-text, #f8fafc)',
};

const subtitleStyle = {
  margin: 0,
  fontSize: 12,
  lineHeight: 1.7,
  color: 'var(--t-text-mute, #94a3b8)',
};

const errorPreStyle = {
  width: '100%',
  margin: 0,
  padding: '8px 10px',
  borderRadius: 8,
  background: 'var(--t-bg-app, #070a12)',
  border: '1px solid var(--t-border, #1e293b)',
  color: 'var(--t-danger-light, #f87171)',
  fontSize: 11,
  fontFamily: 'monospace',
  overflowX: 'auto',
  textAlign: 'left',
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
};

const resetBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 7,
  padding: '9px 18px',
  borderRadius: 10,
  border: 'none',
  background: 'var(--t-accent, #0284c7)',
  color: '#ffffff',
  fontSize: 12.5,
  fontWeight: 700,
  cursor: 'pointer',
};

export default ErrorBoundary;
