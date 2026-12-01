import { Link } from 'expo-router';
import { useWebLanguage } from '../contexts/WebLanguageContext';
import './WebPrivacy.web.css';

const supportEmail = 'support@dobrotoljublje.com';

const copy = {
  en: {
    brand: 'Benevolence',
    home: 'Benevolence home',
    language: 'Choose language',
    title: 'Privacy Policy',
    updatedLabel: 'Last Updated',
    updatedDate: 'November 30, 2026',
    introduction: 'Benevolence is open source, free to use, and developed solely by nerongerik. Your data is never sold or used for advertising.',
    sections: [
      {
        title: 'What We Collect',
        body: 'The Android application, if permitted, saves your device token and preferences under a unique ID. No other data is necessary to access the core features. Should you contribute a submission, we ask for your email address and signing name, which we store securely in our database only.',
      },
      {
        title: "How It's Stored",
        body: 'Benevolence uses no cookies or authorization of any kind. The app is free to use, and we only cache the response of our own servers in your device storage. If you choose to save a wisdom image, the app also stores that image in your device gallery, solely at your request.',
      },
      {
        title: 'Permissions',
        body: 'Adhering to your push notification preferences requires your timezone and device token permissions.',
      },
      {
        title: 'Your Rights',
        body: 'Benevolence will remove any records of your submission email, if asked.',
      },
      {
        title: 'Children',
        body: 'Benevolence is not intended for users under the age of 13. We do not knowingly collect data from children.',
      },
      {
        title: 'Changes to This Policy',
        body: 'If this policy changes, the updated version will be posted on this page with a new date.',
      },
      {
        title: 'Contact',
        body: 'For any questions, requests, or concerns regarding this policy:',
        email: supportEmail,
      },
    ],
  },
  sr: {
    brand: 'Добротољубље',
    home: 'Добротољубље — почетна страница',
    language: 'Изаберите језик',
    title: 'Полиса приватности',
    updatedLabel: 'Последља измена',
    updatedDate: '30. новембар 2026.',
    introduction: 'Добротољубље је бесплатна апликација отвореног кода коју је развио сам nerongerik. Ваше податке никада не продајемо нити користимо за рекламирање.',
    sections: [
      {
        title: 'Шта скупљамо',
        body: 'Андроид апликација, ако јој дозволите, сачуваће токен вашег уређаја за вашу уникатну идентификацију. Ништа од других података није неопходно за коришћење сржи апликације. Допринесете ли мудрост, тражићемо вашу мејл адресу и потписно име и сигурно их складиштити само у нашој бази података.',
      },
      {
        title: 'Како складиштимо податке',
        body: 'Добротољубље не користи колачиће или ма какву ауторизацију. Апликација је бесплатна, а на вашем се уређају кеширају само подаци доспели са наших сервера. Уколико одлучите да сачувате слику мудрости, апликација ће ту слику сачувати и у галерији вашег уређаја, искључиво на ваш захтев.',
      },
      {
        title: 'Дозволе',
        body: 'Поштовање ваших преференција захтева дозволе читања временске зоне уређаја и његовог токена.',
      },
      {
        title: 'Права',
        body: 'Добротољубље ће уклонити све записе ваших доприношених мејл адреса, уколико затражите.',
      },
      {
        title: 'Деца',
        body: 'Добротољубље није предвиђено деци млађој од 13 година. Не саучествујемо у прикупљању информација од деце.',
      },
      {
        title: 'Промене полисе',
        body: 'Уколико се полиса приватности промени, новитети ће бити објављени овде са датумом измене.',
      },
      {
        title: 'Контакт',
        body: 'За сва питања, захтеве или проблеме с овом полисом:',
        email: supportEmail,
      },
    ],
  },
};

function Flag({ language }) {
  if (language === 'sr') return <svg className="privacy-flag" viewBox="0 0 24 16" aria-hidden="true"><clipPath id="privacy-sr-clip"><rect width="24" height="16" rx="2" /></clipPath><g clipPath="url(#privacy-sr-clip)"><path fill="#c6363c" d="M0 0h24v5.34H0z" /><path fill="#0c4076" d="M0 5.33h24v5.34H0z" /><path fill="#fff" d="M0 10.66h24V16H0z" /><path fill="#c6363c" d="M3.5 4h4v5.1l-2 1.2-2-1.2z" /><path fill="#fff" d="M3.1 3.2h4.8v1.4H3.1z" /></g></svg>;
  return <svg className="privacy-flag" viewBox="0 0 24 16" aria-hidden="true"><clipPath id="privacy-uk-clip"><rect width="24" height="16" rx="2" /></clipPath><g clipPath="url(#privacy-uk-clip)"><path fill="#012169" d="M0 0h24v16H0z" /><path stroke="#fff" strokeWidth="4" d="m0 0 24 16M24 0 0 16" /><path stroke="#c8102e" strokeWidth="1.7" d="m0 0 24 16M24 0 0 16" /><path fill="#fff" d="M9 0h6v16H9zM0 5h24v6H0z" /><path fill="#c8102e" d="M10.5 0h3v16h-3zM0 6.5h24v3H0z" /></g></svg>;
}

export default function WebPrivacy() {
  const { language, setLanguage } = useWebLanguage();
  const text = copy[language];

  return (
    <main className="privacy-page" lang={language === 'sr' ? 'sr-Cyrl' : 'en'}>
      <div className="privacy-stage">
        <div className="privacy-visual" aria-hidden="true">
          <div className="privacy-backdrop" />
          <div className="privacy-shade" />
        </div>

        <header className="privacy-header">
          <Link className="privacy-wordmark" href="/" aria-label={text.home}>
            <img className="privacy-logo" src="/benevolence-logo.png" alt="" />
            <span>{text.brand}</span>
          </Link>
          <div className="privacy-language" role="group" aria-label={text.language}>
            <button type="button" className={language === 'en' ? 'privacy-language-option selected' : 'privacy-language-option'} onClick={() => setLanguage('en')} aria-label="English" aria-pressed={language === 'en'}><Flag language="en" /><span>EN</span></button>
            <span className="privacy-language-rule" aria-hidden="true" />
            <button type="button" className={language === 'sr' ? 'privacy-language-option selected' : 'privacy-language-option'} onClick={() => setLanguage('sr')} aria-label="Српски" aria-pressed={language === 'sr'}><Flag language="sr" /><span>СР</span></button>
          </div>
        </header>

        <article className="privacy-content" aria-labelledby="privacy-title">
          <div className="privacy-heading">
            <div>
              <p className="privacy-eyebrow">{text.brand}</p>
              <h1 id="privacy-title">{text.title}</h1>
            </div>
            <p className="privacy-updated"><span>{text.updatedLabel}</span><time dateTime="2026-11-30">{text.updatedDate}</time></p>
          </div>

          <p className="privacy-introduction">{text.introduction}</p>

          <div className="privacy-sections">
            {text.sections.map((section, index) => (
              <section className="privacy-section" key={section.title} aria-labelledby={`privacy-section-${index}`}>
                <p className="privacy-section-number">{String(index + 1).padStart(2, '0')}</p>
                <h2 id={`privacy-section-${index}`}>{section.title}</h2>
                <p>{section.body}</p>
                {section.email && <a className="privacy-email" href={`mailto:${section.email}`}>{section.email}</a>}
              </section>
            ))}
          </div>
        </article>

        <p className="privacy-developer-credit">developed by nerongerik</p>
      </div>
    </main>
  );
}
