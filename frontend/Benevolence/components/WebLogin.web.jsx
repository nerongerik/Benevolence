import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { useSession } from '../contexts/SessionContext';
import { useWebLanguage } from '../contexts/WebLanguageContext';
import { AuthErrorCode } from '../helpers/editorAuth.mjs';
import './WebLogin.web.css';

const copy = {
  en: {
    brand: 'Benevolence',
    title: 'Sign In',
    username: 'Username or Email',
    usernamePlaceholder: 'Username or Email',
    password: 'Password',
    passwordPlaceholder: 'Password',
    showPassword: 'Show',
    hidePassword: 'Hide',
    submit: 'Sign In',
    submitting: 'Signing In…',
    home: 'Back to Homepage',
    language: 'Choose Language',
    storageUnavailable: 'Browser storage is unavailable.',
    errors: {
      [AuthErrorCode.CONFIGURATION]: 'The API address is not configured.',
      [AuthErrorCode.INVALID_CREDENTIALS]: 'The username/email or password is incorrect.',
      [AuthErrorCode.NETWORK]: 'The server could not be reached.',
      [AuthErrorCode.RATE_LIMITED]: 'Too many attempts. Wait a few minutes and try again.',
      [AuthErrorCode.SERVER]: 'Sign-in is temporarily unavailable.',
      [AuthErrorCode.STALE]: 'A newer session change won. Try again.',
      fallback: 'Sign-in failed.',
    },
  },
  sr: {
    brand: 'Добротољубље',
    title: 'Пријава',
    username: 'Корисничко име или имејл',
    usernamePlaceholder: 'Корисничко име или имејл',
    password: 'Лозинка',
    passwordPlaceholder: 'Лозинка',
    showPassword: 'Прикажи',
    hidePassword: 'Сакриј',
    submit: 'Пријава',
    submitting: 'Пријава…',
    home: 'Назад на почетну страницу',
    language: 'Изаберите језик',
    storageUnavailable: 'Складиште прегледача није доступно.',
    errors: {
      [AuthErrorCode.CONFIGURATION]: 'API адреса није подешена.',
      [AuthErrorCode.INVALID_CREDENTIALS]: 'Корисничко име, имејл или лозинка нису исправни.',
      [AuthErrorCode.NETWORK]: 'Сервер није доступан.',
      [AuthErrorCode.RATE_LIMITED]: 'Превише покушаја. Сачекајте неколико минута.',
      [AuthErrorCode.SERVER]: 'Пријава тренутно није доступна.',
      [AuthErrorCode.STALE]: 'Новија промена сесије има предност. Покушајте поново.',
      fallback: 'Пријава није успела.',
    },
  },
};

function Flag({ language }) {
  if (language === 'sr') return <svg className="login-flag" viewBox="0 0 24 16" aria-hidden="true"><clipPath id="login-sr-clip"><rect width="24" height="16" rx="2" /></clipPath><g clipPath="url(#login-sr-clip)"><path fill="#c6363c" d="M0 0h24v5.34H0z" /><path fill="#0c4076" d="M0 5.33h24v5.34H0z" /><path fill="#fff" d="M0 10.66h24V16H0z" /><path fill="#c6363c" d="M3.5 4h4v5.1l-2 1.2-2-1.2z" /><path fill="#fff" d="M3.1 3.2h4.8v1.4H3.1z" /></g></svg>;
  return <svg className="login-flag" viewBox="0 0 24 16" aria-hidden="true"><clipPath id="login-uk-clip"><rect width="24" height="16" rx="2" /></clipPath><g clipPath="url(#login-uk-clip)"><path fill="#012169" d="M0 0h24v16H0z" /><path stroke="#fff" strokeWidth="4" d="m0 0 24 16M24 0 0 16" /><path stroke="#c8102e" strokeWidth="1.7" d="m0 0 24 16M24 0 0 16" /><path fill="#fff" d="M9 0h6v16H9zM0 5h24v6H0z" /><path fill="#c8102e" d="M10.5 0h3v16h-3zM0 6.5h24v3H0z" /></g></svg>;
}

const HouseIcon = () => <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m3 11 9-8 9 8" /><path d="M5 10v10h14V10M9 20v-6h6v6" /></svg>;

const EyeIcon = ({ hidden }) => <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" />{hidden && <path d="m3 3 18 18" />}</svg>;

export default function WebLogin() {
  const router = useRouter();
  const session = useSession();
  const { language, setLanguage } = useWebLanguage();
  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const text = copy[language];

  const submit = async event => {
    event?.preventDefault();
    if (submitting || !usernameOrEmail.trim() || !password) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await session.login(usernameOrEmail.trim(), password);
      if (result.status === 'authenticated') router.replace('/dashboard');
      else setError(result.error ?? AuthErrorCode.NETWORK);
    } catch (failure) {
      setError(failure?.code ?? AuthErrorCode.NETWORK);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page" lang={language === 'sr' ? 'sr-Cyrl' : 'en'}>
      <div className="login-stage">
        <div className="login-visual" aria-hidden="true">
          <div className="login-backdrop" />
          <div className="login-shade" />
        </div>

        <header className="login-header">
          <Link className="login-wordmark" href="/" aria-label={text.home}>
            <img className="login-logo" src="/benevolence-logo.png" alt="" />
            <span>{text.brand}</span>
          </Link>
          <div className="login-language" role="group" aria-label={text.language}>
            <button type="button" className={language === 'en' ? 'login-language-option selected' : 'login-language-option'} onClick={() => setLanguage('en')} aria-label="English" aria-pressed={language === 'en'}><Flag language="en" /><span>EN</span></button>
            <span className="login-language-rule" aria-hidden="true" />
            <button type="button" className={language === 'sr' ? 'login-language-option selected' : 'login-language-option'} onClick={() => setLanguage('sr')} aria-label="Српски" aria-pressed={language === 'sr'}><Flag language="sr" /><span>СР</span></button>
          </div>
        </header>

        <section className="login-card" aria-labelledby="login-title">
          <Link className="login-home" href="/" aria-label={text.home} title={text.home}><HouseIcon /></Link>
          <div className="login-card-heading">
            <span className="login-overline">{text.brand}</span>
            <h1 id="login-title">{text.title}</h1>
            <span className="login-heading-rule" aria-hidden="true" />
          </div>

          {!session.persistent && <p className="login-message warning" role="status">{text.storageUnavailable}</p>}

          <form className="login-form" onSubmit={submit}>
            <div className="login-field">
              <label htmlFor="username">{text.username}</label>
              <input id="username" name="username" type="text" autoCapitalize="none" autoComplete="username" disabled={submitting} onChange={event => setUsernameOrEmail(event.target.value)} placeholder={text.usernamePlaceholder} required spellCheck="false" value={usernameOrEmail} />
            </div>
            <div className="login-field">
              <label htmlFor="password">{text.password}</label>
              <div className="login-password-wrap">
                <input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" disabled={submitting} onChange={event => setPassword(event.target.value)} placeholder={text.passwordPlaceholder} required value={password} />
                <button className="login-reveal" type="button" disabled={submitting} onClick={() => setShowPassword(current => !current)} aria-label={showPassword ? text.hidePassword : text.showPassword} aria-pressed={showPassword}><EyeIcon hidden={showPassword} /></button>
              </div>
            </div>
            {error && <p className="login-message error" role="alert">{text.errors[error] ?? text.errors.fallback}</p>}
            <button className="login-submit" type="submit" disabled={submitting || !usernameOrEmail.trim() || !password}>{submitting ? text.submitting : text.submit}<span aria-hidden="true">→</span></button>
          </form>
        </section>
        <p className="login-developer-credit">developed by nerongerik</p>
      </div>
    </main>
  );
}
