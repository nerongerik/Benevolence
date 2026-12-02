import { useEffect, useRef, useState } from 'react';
import { authorClient, authorCreateErrorText, authorErrorText, AuthorErrorCode, preparedAfterCreateFailure } from '../helpers/authors.mjs';
import { AuthErrorCode } from '../helpers/editorAuth.mjs';
import { createLatestRequestGate } from '../helpers/latestRequest.mjs';
import { useSession } from '../contexts/SessionContext';

const copy = {
  en: { title: 'Authors', add: 'Add author', search: 'Search authors', all: 'All authors', used: 'With wisdoms', unused: 'Without wisdoms', az: 'Alphabetically', za: 'Reverse alphabetically', wisdom: 'wisdom', wisdoms: 'wisdoms', empty: 'No authors found.', loading: 'Loading authors…', footer: 'EDITORIAL DESK', previous: 'Previous', next: 'Next' },
  sr: { title: 'Аутори', add: 'Додај аутора', search: 'Претражи ауторе', all: 'Сви аутори', used: 'Са мудростима', unused: 'Без мудрости', az: 'Азбучно', za: 'Обрнуто азбучно', wisdom: 'мудрост', wisdoms: 'мудрости', empty: 'Нема пронађених аутора.', loading: 'Учитавање аутора…', footer: 'УРЕДНИЧКИ РАДНИ ПРОСТОР', previous: 'Претходна', next: 'Следећа' },
};

export default function AuthorManager({ language = 'en' }) {
  const restoreSession = useSession().restore;
  const gate = useRef(createLatestRequestGate()).current;
  const [search, setSearch] = useState('');
  const [direction, setDirection] = useState('asc');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  const [reload, setReload] = useState(0);
  const text = copy[language];

  useEffect(() => {
    const token = gate.begin();
    const controller = new AbortController();
    setError(null);
    authorClient.list({ search, sort: language === 'sr' ? 'nameSerbian' : 'nameEnglish', direction, page, pageSize: 12, signal: controller.signal }).then(value => {
      if (gate.isCurrent(token)) setResult(value);
    }).catch(async failure => {
      if (!gate.isCurrent(token) || failure?.name === 'AbortError') return;
      if ([AuthorErrorCode.SESSION, AuthErrorCode.REJECTED].includes(failure?.code)) await restoreSession();
      else setError(failure);
    });
    return () => { controller.abort(); gate.invalidate(); };
  }, [direction, gate, language, page, reload, restoreSession, search]);

  const pages = result ? Math.max(1, Math.ceil(result.totalCount / result.pageSize)) : 1;
  const reset = setter => value => { setter(value); setPage(1); };
  return <div className="dashboard-manager">
    <div className="dashboard-manager-header"><div className="dashboard-manager-title"><h1>{text.title}</h1><span className="dashboard-total">({result?.totalCount ?? 0})</span></div><button className="dashboard-primary" type="button" onClick={() => setCreating(true)}>＋ {text.add}</button></div>
    <div className="dashboard-controls"><input type="search" aria-label={text.search} placeholder={text.search} value={search} onChange={event => reset(setSearch)(event.target.value)} /><select aria-label={text.az} value={direction} onChange={event => reset(setDirection)(event.target.value)}><option value="asc">{text.az}</option><option value="desc">{text.za}</option></select></div>
    {!result && !error && <p className="dashboard-status">{text.loading}</p>}{error && <p className="dashboard-status error" role="alert">{authorErrorText(error, language)}</p>}
    <div className="dashboard-list">{result?.items.length ? <div className="dashboard-grid">{result.items.map(author => <button className="dashboard-card author-web-card" type="button" key={author.id} onClick={() => setEditing(author.id)}><img src={author.imageUrls[0] || '/benevolence-logo.png'} alt="" /><span className="dashboard-card-copy"><span className="dashboard-card-name">{author.name[language === 'sr' ? 1 : 0]}</span><span className="dashboard-card-meta">{author.wisdomCount} {author.wisdomCount === 1 ? text.wisdom : text.wisdoms}</span></span></button>)}</div> : result && <div className="dashboard-empty">{text.empty}</div>}</div>
    {result && pages > 1 && <div className="dashboard-pagination"><button disabled={page === 1} onClick={() => setPage(value => value - 1)}>{text.previous}</button><span>{page} / {pages}</span><button disabled={page >= pages} onClick={() => setPage(value => value + 1)}>{text.next}</button></div>}
    {editing && <AuthorDialog authorId={editing} language={language} onChanged={() => setReload(value => value + 1)} onClose={() => setEditing(null)} />}
    {creating && <AuthorDialog language={language} onChanged={() => setReload(value => value + 1)} onClose={() => setCreating(false)} />}
  </div>;
}

const dialogCopy = {
  en: { create: 'NEW AUTHOR', edit: 'Edit author', steps: ['Name', 'Име', 'Images'], english: 'Name', serbian: 'Име', images: 'Images', choose: 'Choose PNG images', next: 'Next', back: 'Back', review: 'Review details', ready: 'Everything is ready to save.', save: 'Save changes', createAction: 'Create author', delete: 'Delete author', confirmDelete: 'Delete this author?', keep: 'Keep author', remove: 'Delete permanently', close: 'Close editor', required: 'Complete this field to continue.', imageRequired: 'Keep at least one image to continue.', uploading: 'Uploading images', uploadingHelp: 'Preparing a secure upload for your images…' },
  sr: { create: 'НОВИ АУТОР', edit: 'Измена аутора', steps: ['Name', 'Име', 'Слике'], english: 'Назив на енглеском', serbian: 'Име', images: 'Слике', choose: 'Изабери PNG слике', next: 'Даље', back: 'Назад', review: 'Провери податке', ready: 'Све је спремно за чување.', save: 'Сачувај измене', createAction: 'Направи аутора', delete: 'Обриши аутора', confirmDelete: 'Обриши овог аутора?', keep: 'Задржи аутора', remove: 'Трајно обриши', close: 'Затвори уређивач', required: 'Попуните поље да бисте наставили.', imageRequired: 'Задржите бар једну слику.', uploading: 'Отпремање слика', uploadingHelp: 'Припрема се безбедно отпремање слика…' },
};

function AuthorDialog({ authorId, language, onClose, onChanged }) {
  const restoreSession = useSession().restore;
  const text = dialogCopy[language];
  const [author, setAuthor] = useState(null);
  const [names, setNames] = useState(['', '']);
  const [existing, setExisting] = useState([]);
  const [files, setFiles] = useState([]);
  const [removed, setRemoved] = useState([]);
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState(authorId ? 'loading' : 'steps');
  const [error, setError] = useState(null);
  const [persistError, setPersistError] = useState(null);
  const [busy, setBusy] = useState(false);
  const prepared = useRef(null);
  const previews = useRef([]);

  useEffect(() => {
    if (!authorId) return undefined;
    const controller = new AbortController();
    authorClient.get(authorId, controller.signal).then(value => { setAuthor(value); setNames(value.name); setExisting(value.images); setPhase('steps'); }).catch(async failure => { if (failure?.name !== 'AbortError') { if ([AuthorErrorCode.SESSION, AuthErrorCode.REJECTED].includes(failure?.code)) await restoreSession(); setError(failure); setPhase('steps'); } });
    return () => controller.abort();
  }, [authorId, restoreSession]);
  useEffect(() => () => previews.current.forEach(URL.revokeObjectURL), []);

  const close = async () => { if (busy) return; if (prepared.current) await authorClient.cancelCreate(prepared.current); onClose(); };
  const choose = event => {
    const selected = [...event.target.files].slice(0, Math.max(0, 5 - files.length)).map(file => { const preview = URL.createObjectURL(file); previews.current.push(preview); return { file, preview }; });
    setFiles(value => [...value, ...selected]); event.target.value = ''; setError(null); setPersistError(null);
  };
  const removeFile = preview => { URL.revokeObjectURL(preview); previews.current = previews.current.filter(value => value !== preview); setFiles(value => value.filter(item => item.preview !== preview)); };
  const advance = async next => {
    setPersistError(null);
    if (next > 0 && !names[0].trim()) return setError({ message: text.required });
    if (next > 1 && !names[1].trim()) return setError({ message: text.required });
    if (next > 2 && existing.length + files.length === 0) return setError({ message: text.imageRequired });
    setError(null);
    if (next <= 2) return setStep(next);
    if (!authorId && !prepared.current) {
      setBusy(true); setPhase('uploading');
      try { prepared.current = await authorClient.prepareCreate(names.map(value => value.trim()), files.map(item => item.file)); setPhase('review'); }
      catch (failure) { if ([AuthorErrorCode.SESSION, AuthErrorCode.REJECTED].includes(failure?.code)) await restoreSession(); setError(failure); setPersistError(failure?.code ?? 'unknown'); setPhase('steps'); }
      finally { setBusy(false); }
    } else setPhase('review');
  };
  const save = async () => {
    setBusy(true); setError(null); setPersistError(null);
    try {
      if (authorId) {
        await authorClient.update(authorId, names.map(value => value.trim()));
        for (const number of removed) await authorClient.removeImage(authorId, number);
        if (files.length) await authorClient.addImages(authorId, files.map(item => item.file));
      } else {
        await authorClient.savePrepared(prepared.current); prepared.current = null;
      }
      onChanged(); onClose();
    } catch (failure) {
      if ([AuthorErrorCode.SESSION, AuthErrorCode.REJECTED].includes(failure?.code)) await restoreSession();
      if (!authorId && prepared.current && preparedAfterCreateFailure(prepared.current, failure) === null) { await authorClient.cancelCreate(prepared.current); prepared.current = null; setPhase('steps'); }
      setError(failure);
      if (!authorId) setPersistError(failure?.code ?? 'unknown');
    } finally { setBusy(false); }
  };
  const deleteAuthor = async () => { setBusy(true); try { await authorClient.delete(authorId); onChanged(); onClose(); } catch (failure) { if ([AuthorErrorCode.SESSION, AuthErrorCode.REJECTED].includes(failure?.code)) await restoreSession(); setError(failure); setPhase('steps'); } finally { setBusy(false); } };
  const errorMessage = persistError ? `[${persistError}] - Author could not be persisted! Try again.` : error?.message === text.required || error?.message === text.imageRequired ? error.message : authorId ? authorErrorText(error, language) : authorCreateErrorText(error, language);

  return <dialog open className="editor-dialog" aria-modal="true" aria-labelledby="author-dialog-title">
    <div className="editor-shell"><header className="editor-header"><div>{authorId && <p>{text.edit}</p>}<h2 id="author-dialog-title">{phase === 'review' ? text.review : phase === 'delete' ? text.confirmDelete : phase === 'uploading' ? text.uploading : authorId ? names[language === 'sr' ? 1 : 0] || text.edit : text.create}</h2></div><button type="button" className="editor-close" onClick={close} aria-label={text.close}><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M3.5 3.5l9 9m0-9l-9 9" /></svg></button></header>
      {phase === 'steps' && <nav className="editor-stepper">{text.steps.map((label, index) => <button key={label} className={`${step === index ? 'current ' : ''}${step > index ? 'complete' : ''}`} onClick={() => advance(index)}><span>{step > index ? '✓' : `0${index + 1}`}</span>{label}</button>)}</nav>}
      <div className={`editor-content${persistError ? ' persist-error' : ''}`}>{phase === 'loading' ? <div className="editor-state"><span className="editor-spinner" /></div> : phase === 'uploading' ? <div className="editor-state"><span className="editor-spinner" /><h3>{text.uploading}</h3><p>{text.uploadingHelp}</p></div> : phase === 'review' ? <div className="editor-state"><span className="editor-review">✓</span><h3>{text.review}</h3><p>{text.ready}</p><div className="editor-summary"><span>{text.english}</span><strong>{names[0]}</strong><span>{text.serbian}</span><strong>{names[1]}</strong><span>{text.images}</span><strong>{existing.length + files.length}</strong></div></div> : phase === 'delete' ? <div className="editor-state"><span className="editor-danger">×</span><h3>{text.confirmDelete}</h3><strong>{names[language === 'sr' ? 1 : 0]}</strong></div> : step < 2 ? <div className="editor-pane"><h3>{step === 0 ? text.english : text.serbian}</h3><input className="author-name-input" aria-label={step === 0 ? text.english : text.serbian} autoFocus maxLength={200} placeholder={step === 0 ? 'John Wisdom' : 'Јован Мудри'} value={names[step]} onChange={event => setNames(value => value.map((item, index) => index === step ? event.target.value : item))} /></div> : <div className="editor-pane"><h3>{text.images}</h3><div className="editor-images">{existing.map(image => <figure key={image.number}><img src={image.url} alt="" /><button type="button" onClick={() => { setExisting(value => value.filter(item => item.number !== image.number)); setRemoved(value => [...value, image.number]); }}>×</button></figure>)}{files.map(item => <figure key={item.preview}><img src={item.preview} alt="" /><button type="button" onClick={() => removeFile(item.preview)}>×</button></figure>)}</div><label className="editor-drop">＋<strong>{text.choose}</strong><input type="file" accept="image/png" multiple onChange={choose} /></label></div>}{error && <p className="editor-error" role="alert">{errorMessage}</p>}</div>
      <footer className="editor-footer">{phase === 'delete' ? <><button className="editor-secondary" onClick={() => setPhase('steps')}>{text.keep}</button><button className="editor-destructive" disabled={busy} onClick={deleteAuthor}>{text.remove}</button></> : phase === 'review' ? <><div>{authorId && <button className="editor-delete" onClick={() => setPhase('delete')}>{text.delete}</button>}</div><div><button className="editor-secondary" onClick={() => { setPhase('steps'); setStep(2); }}>{text.back}</button><button className="dashboard-primary" disabled={busy} onClick={save}>{authorId ? text.save : text.createAction}</button></div></> : phase === 'steps' ? <><div>{authorId && <button className="editor-delete" onClick={() => setPhase('delete')}>{text.delete}</button>}</div><div>{step > 0 && <button className="editor-secondary" onClick={() => setStep(value => value - 1)}>{text.back}</button>}<button className="dashboard-primary" onClick={() => advance(step + 1)}>{text.next} →</button></div></> : <span />}</footer>
    </div>
  </dialog>;
}
