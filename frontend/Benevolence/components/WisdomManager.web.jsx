import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { authorClient } from '../helpers/authors.mjs';
import { AuthErrorCode } from '../helpers/editorAuth.mjs';
import { createLatestRequestGate } from '../helpers/latestRequest.mjs';
import { createWisdomId, furtherReadingSuggestions, isWisdomEditorStepValid, populateSubmissionContent, submissionAuthorSelection, submissionTranslationPlaceholder, wisdomCategories, wisdomCategoryLabel, wisdomClient, wisdomErrorText, WisdomErrorCode } from '../helpers/wisdoms.mjs';
import { useSession } from '../contexts/SessionContext';

const copy = {
  en: { title: 'Wisdoms', add: 'Add wisdom', search: 'Search quote beginnings', categories: 'All categories', authors: 'All authors', editorial: 'EDITORIAL', submitted: 'SUBMITTED', today: 'TODAY', setToday: 'SET', edit: 'Edit wisdom', remove: 'Delete', empty: 'No wisdoms found.', footer: 'EDITORIAL DESK', loading: 'Loading wisdoms…', confirmDelete: 'Delete this wisdom? Current wisdom must be replaced first.', confirmRecent: 'This wisdom was selected recently. Use it again?', confirm: 'Confirm', cancel: 'Cancel' },
  sr: { title: 'Мудрости', add: 'Додај мудрост', search: 'Претражи почетак цитата', categories: 'Све категорије', authors: 'Сви аутори', editorial: 'УРЕДНИЧКИ', submitted: 'ПРЕДЛОЖЕНО', today: 'ДАНАС', setToday: 'ПОСТАВИ', edit: 'Уреди мудрост', remove: 'Обриши', empty: 'Нема пронађених мудрости.', footer: 'УРЕДНИЧКИ РАДНИ ПРОСТОР', loading: 'Учитавање мудрости…', confirmDelete: 'Обрисати мудрост? Тренутна мудрост се прво мора заменити.', confirmRecent: 'Ова мудрост је недавно изабрана. Поново је поставити?', confirm: 'Потврди', cancel: 'Откажи' },
};

export default function WisdomManager({ language = 'en' }) {
  const restoreSession = useSession().restore;
  const gate = useRef(createLatestRequestGate()).current;
  const [search, setSearch] = useState(''); const [category, setCategory] = useState('all'); const [authorId, setAuthorId] = useState(''); const [page, setPage] = useState(1);
  const [authors, setAuthors] = useState([]); const [result, setResult] = useState(null); const [error, setError] = useState(null); const [notice, setNotice] = useState(''); const [editing, setEditing] = useState(undefined); const [recent, setRecent] = useState(null); const [busy, setBusy] = useState(false); const [reload, setReload] = useState(0);
  const text = copy[language];
  useEffect(() => { const controller = new AbortController(); authorClient.list({ pageSize: 100, sort: language === 'sr' ? 'nameSerbian' : 'nameEnglish', signal: controller.signal }).then(value => setAuthors(value.items)).catch(() => {}); return () => controller.abort(); }, [language, reload]);
  useEffect(() => { const token = gate.begin(); const controller = new AbortController(); setError(null); wisdomClient.list({ search, authorId: authorId || undefined, category, sort: language === 'sr' ? 'quoteSerbian' : 'quoteEnglish', page, pageSize: 12, signal: controller.signal }).then(value => { if (gate.isCurrent(token)) setResult(value); }).catch(async failure => { if (!gate.isCurrent(token) || failure?.name === 'AbortError') return; if ([WisdomErrorCode.SESSION, AuthErrorCode.REJECTED].includes(failure?.code)) await restoreSession(); else setError(failure); }); return () => { controller.abort(); gate.invalidate(); }; }, [authorId, category, gate, language, page, reload, restoreSession, search]);
  const mutate = async operation => { if (busy) return; setBusy(true); setError(null); try { await operation(); setReload(value => value + 1); } catch (failure) { if ([WisdomErrorCode.SESSION, AuthErrorCode.REJECTED].includes(failure?.code)) await restoreSession(); else setError(failure); } finally { setBusy(false); } };
  const force = (id, confirmed = false) => mutate(async () => { try { await wisdomClient.forceToday(id, confirmed); setRecent(null); setNotice(text.today); } catch (failure) { if (failure?.code === WisdomErrorCode.RECENT && !confirmed) { setRecent(id); return; } throw failure; } });
  const pages = result ? Math.max(1, Math.ceil(result.totalCount / result.pageSize)) : 1; const reset = setter => value => { setter(value); setPage(1); };
  return <div className="dashboard-manager"><div className="dashboard-manager-header"><div className="dashboard-manager-title"><h1>{text.title}</h1><span className="dashboard-total">({result?.totalCount ?? 0})</span></div><button className="dashboard-primary" onClick={() => setEditing(null)}>＋ {text.add}</button></div>
    <div className="dashboard-controls"><input type="search" placeholder={text.search} value={search} onChange={event => reset(setSearch)(event.target.value)} /><select value={category} onChange={event => reset(setCategory)(event.target.value)}><option value="all">{text.categories}</option>{wisdomCategories.map(item => <option key={item.value} value={item.value}>{wisdomCategoryLabel(item.value, language)}</option>)}</select><select value={authorId} onChange={event => reset(setAuthorId)(event.target.value)}><option value="">{text.authors}</option>{authors.map(author => <option key={author.id} value={author.id}>{author.name[language === 'sr' ? 1 : 0]}</option>)}</select></div>
    {!result && !error && <p className="dashboard-status">{text.loading}</p>}{error && <p className="dashboard-status error">{wisdomErrorText(error, language)}</p>}{notice && <p className="dashboard-status">{notice}</p>}
    <div className="dashboard-list">{result?.items.length ? <div className="dashboard-grid wisdom-web-grid">{result.items.map(item => <article className={`dashboard-card wisdom-web-card${item.isCurrent ? ' current' : ''}`} key={item.id}><button className="wisdom-main" onClick={() => setEditing(item.id)}><span className="wisdom-quote">“{item.quote[language === 'sr' ? 1 : 0]}”</span><span className="dashboard-card-meta">{item.authorName[language === 'sr' ? 1 : 0]} · {wisdomCategoryLabel(item.category, language)}</span></button><div className="wisdom-meta-row"><span>{item.contributorName ? text.submitted : text.editorial}</span>{item.isCurrent ? item.currentCategories.map(type => <span className="wisdom-action wisdom-current" key={type}>{wisdomCategoryLabel(type, language).toUpperCase()}</span>) : item.category === 'universal' ? <button className="wisdom-action" disabled={busy} onClick={() => force(item.id)}>{text.setToday}</button> : null}</div></article>)}</div> : result && <div className="dashboard-empty">{text.empty}</div>}</div>
    {result && pages > 1 && <div className="dashboard-pagination"><button disabled={page === 1} onClick={() => setPage(value => value - 1)}>←</button><span>{page} / {pages}</span><button disabled={page >= pages} onClick={() => setPage(value => value + 1)}>→</button></div>}
    {editing !== undefined && <WisdomEditorWeb wisdomId={editing} language={language} onChanged={() => setReload(value => value + 1)} onClose={() => setEditing(undefined)} />}
    {recent && <Confirm text={text.confirmRecent} copy={text} onCancel={() => setRecent(null)} onConfirm={() => force(recent, true)} />}
  </div>;
}

function Confirm({ text, copy, onCancel, onConfirm }) { return <div className="dashboard-confirm" role="dialog" aria-modal="true"><div><p>{text}</p><div className="dashboard-confirm-actions"><button onClick={onCancel}>{copy.cancel}</button><button className="dashboard-primary" onClick={onConfirm}>{copy.confirm}</button></div></div></div>; }

const editorCopy = {
  en: { create: 'NEW WISDOM', edit: 'Edit wisdom', steps: ['Author', 'Quote', 'Цитат', 'Elaboration', 'Објашњење', 'Further reading', 'Category'], next: 'Next', back: 'Back', save: 'Save wisdom', delete: 'Delete wisdom', confirmDelete: 'Delete this wisdom?', keep: 'Keep wisdom', remove: 'Delete permanently', close: 'Close editor', required: 'Complete this step to continue.', addReading: 'Add another pair', removeReading: 'Remove further reading pair', loading: 'Loading wisdom…', submittedAuthor: 'Submitted author' },
  sr: { create: 'НОВА МУДРОСТ', edit: 'Измена мудрости', steps: ['Избор аутора', 'Quote', 'Цитат', 'Elaboration', 'Објашњење', 'Додатно штиво', 'Категорија'], next: 'Даље', back: 'Назад', save: 'Сачувај мудрост', delete: 'Обриши мудрост', confirmDelete: 'Обрисати ову мудрост?', keep: 'Задржи мудрост', remove: 'Трајно обриши', close: 'Затвори уређивач', required: 'Попуните овај корак да бисте наставили.', addReading: 'Додај још један пар', removeReading: 'Уклони пар додатног штива', loading: 'Учитавање мудрости…', submittedAuthor: 'Послати аутор' },
};

const emptyWisdom = () => ({ id: createWisdomId(), authorId: '', quote: ['', ''], elaboration: ['', ''], furtherReading: [], category: '' });
const normalizeQuotes = value => value.replace(/[“”„‟]/g, '"');

function ReadingInput({ language, value, readings, onChange }) {
  const listId = useId();
  const fieldRef = useRef(null);
  const pendingSelection = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [showAll, setShowAll] = useState(false);
  const suggestions = furtherReadingSuggestions(readings, language, showAll ? '' : value);
  useLayoutEffect(() => {
    const selection = pendingSelection.current;
    if (selection && document.activeElement === selection.field) selection.field.setSelectionRange(selection.start, selection.end);
    pendingSelection.current = null;
  }, [value]);
  const update = event => {
    const field = event.currentTarget;
    const output = normalizeQuotes(field.value);
    if (output !== field.value) pendingSelection.current = { field, start: field.selectionStart, end: field.selectionEnd };
    onChange(output);
    setOpen(true);
    setShowAll(false);
    setActive(-1);
  };
  const select = suggestion => {
    onChange(suggestion);
    setOpen(false);
    setActive(-1);
    fieldRef.current?.focus();
  };
  const handleKeyDown = event => {
    if (event.key === 'Escape') { setOpen(false); setActive(-1); return; }
    if (event.key === 'Enter' && open && active >= 0 && suggestions[active]) {
      event.preventDefault();
      select(suggestions[active]);
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && suggestions.length) {
      event.preventDefault();
      setOpen(true);
      setActive(index => event.key === 'ArrowDown' ? (index + 1) % suggestions.length : (index - 1 + suggestions.length) % suggestions.length);
    }
  };
  return <div className="editor-reading-field" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <input ref={fieldRef} role="combobox" aria-label={language === 'english' ? 'English further reading' : 'Српски, додатно штиво'} aria-autocomplete="list" aria-expanded={open && suggestions.length > 0} aria-controls={listId} aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined} placeholder={language === 'english' ? 'English' : 'Српски'} value={value} onChange={update} onFocus={() => { setOpen(true); setShowAll(true); }} onClick={() => { setOpen(true); setShowAll(true); }} onKeyDown={handleKeyDown} />
    {open && suggestions.length > 0 && <div id={listId} className="editor-reading-suggestions" role="listbox">{suggestions.map((suggestion, index) => <button id={`${listId}-${index}`} key={suggestion} type="button" role="option" aria-selected={index === active} onMouseDown={event => event.preventDefault()} onClick={() => select(suggestion)}>{suggestion}</button>)}</div>}
  </div>;
}

export function WisdomEditorWeb({ wisdomId, submission, submissionLanguage, language = 'en', onClose, onChanged }) {
  const restoreSession = useSession().restore;
  const text = editorCopy[language];
  const [form, setForm] = useState(() => {
    if (!submission) return emptyWisdom();
    const value = emptyWisdom(); const selection = submissionAuthorSelection(submission); value.authorId = selection.authorId ?? ''; return populateSubmissionContent(value, submission, submissionLanguage);
  });
  const [authors, setAuthors] = useState([]); const [step, setStep] = useState(0); const [phase, setPhase] = useState(wisdomId ? 'loading' : 'steps'); const [error, setError] = useState(null); const [persistError, setPersistError] = useState(null); const [busy, setBusy] = useState(false);
  const [readings, setReadings] = useState([]);
  const pendingSelection = useRef(null);
  useLayoutEffect(() => {
    const selection = pendingSelection.current;
    if (selection && document.activeElement === selection.field) selection.field.setSelectionRange(selection.start, selection.end);
    pendingSelection.current = null;
  }, [form]);
  useEffect(() => { let active = true; wisdomClient.furtherReading().then(value => { if (active) setReadings(value); }).catch(async failure => { if (active && [WisdomErrorCode.SESSION, AuthErrorCode.REJECTED].includes(failure?.code)) await restoreSession(); }); return () => { active = false; }; }, [restoreSession]);
  useEffect(() => { const controller = new AbortController(); authorClient.list({ pageSize: 100, sort: language === 'sr' ? 'nameSerbian' : 'nameEnglish', signal: controller.signal }).then(value => setAuthors(value.items)).catch(() => {}); return () => controller.abort(); }, [language]);
  useEffect(() => { if (!wisdomId) return undefined; const controller = new AbortController(); wisdomClient.get(wisdomId, controller.signal).then(value => { setForm({ id: value.id, authorId: value.authorId, quote: value.quote, elaboration: value.elaboration ?? ['', ''], furtherReading: value.furtherReading.map(item => ({ english: item.english ?? '', serbian: item.serbian ?? '' })), category: value.category }); setPhase('steps'); }).catch(async failure => { if (failure?.name !== 'AbortError') { if ([WisdomErrorCode.SESSION, AuthErrorCode.REJECTED].includes(failure?.code)) await restoreSession(); setError(failure); setPhase('steps'); } }); return () => controller.abort(); }, [restoreSession, wisdomId]);
  const valid = index => index === 0 && submission ? Boolean(submissionLanguage) && isWisdomEditorStepValid(form, index) : isWisdomEditorStepValid(form, index);
  const move = next => { setPersistError(null); for (let index = 0; index < next; index += 1) if (!valid(index)) { setStep(index); setError({ code: WisdomErrorCode.INVALID }); return; } setError(null); setStep(next); };
  const save = async () => { setPersistError(null); if (![0,1,2,3,4,5,6].every(valid) || busy) { setError({ code: WisdomErrorCode.INVALID }); return; } setBusy(true); setError(null); const content = { authorId: form.authorId, quote: form.quote.map(value => value.trim()), elaboration: form.elaboration.some(value => value.trim()) ? form.elaboration.map(value => value.trim()) : null, furtherReading: form.furtherReading.map(item => ({ english: item.english.trim() || null, serbian: item.serbian.trim() || null })), category: form.category }; try { if (wisdomId) await wisdomClient.update(wisdomId, content); else if (submission) await wisdomClient.accept(submission.submissionId, { wisdomId: form.id, ...content }); else await wisdomClient.create({ id: form.id, ...content }); onChanged(); onClose(); } catch (failure) { if ([WisdomErrorCode.SESSION, AuthErrorCode.REJECTED].includes(failure?.code)) await restoreSession(); setError(failure); if (!wisdomId) setPersistError(failure?.code ?? 'unknown'); } finally { setBusy(false); } };
  const remove = async () => { setBusy(true); try { await wisdomClient.delete(wisdomId); onChanged(); onClose(); } catch (failure) { if ([WisdomErrorCode.SESSION, AuthErrorCode.REJECTED].includes(failure?.code)) await restoreSession(); setError(failure); setPhase('steps'); } finally { setBusy(false); } };
  const pairKey = step < 3 ? 'quote' : 'elaboration'; const pairIndex = step === 1 || step === 3 ? 0 : 1;
  const updatePair = event => {
    const field = event.currentTarget;
    const input = field.value;
    const normalize = value => normalizeQuotes(value).replace(/--/g, '—');
    const output = normalize(input);
    if (output !== input) pendingSelection.current = { field, start: normalize(input.slice(0, field.selectionStart)).length, end: normalize(input.slice(0, field.selectionEnd)).length };
    setForm(value => ({ ...value, [pairKey]: value[pairKey].map((item, index) => index === pairIndex ? output : item) }));
  };
  const placeholders = {
    quote: ['I and the Father are one', 'Ја и Отац једно смо.'],
    elaboration: ["Coming from John 10:30, these words affirm Christ's divinity and confess he is just as fully God as he is fully human, being one person of the Holy Trinity.", 'Извирући из Светога Јеванђеља по Јовану (10:30), ове речи потврђују Христа Исуса као потпуно Бога и потпуно човека, исповедајући га једним лицем једносуштне Свете Тројице.'],
  };
  const errorMessage = persistError ? `[${persistError}] - Wisdom could not be persisted! Try again.` : wisdomErrorText(error, language);
  return <dialog open className="editor-dialog wisdom-editor-dialog" aria-modal="true"><div className="editor-shell"><header className="editor-header"><div>{wisdomId && <p>{text.edit}</p>}<h2>{phase === 'delete' ? text.confirmDelete : phase === 'loading' ? text.loading : wisdomId ? text.steps[step] : text.create}</h2></div><button className="editor-close" onClick={onClose} aria-label={text.close}><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M3.5 3.5l9 9m0-9l-9 9" /></svg></button></header>
    {phase === 'steps' && <nav className="editor-stepper wisdom-stepper">{text.steps.map((label,index) => <button key={`${label}-${index}`} className={`${step === index ? 'current ' : ''}${step > index ? 'complete' : ''}`} onClick={() => move(index)}><span>{step > index ? '✓' : `0${index+1}`}</span>{label}</button>)}</nav>}
    <div className={`editor-content wisdom-editor-content${persistError ? ' persist-error' : ''}`}>{phase === 'loading' ? <div className="editor-state"><span className="editor-spinner" /></div> : phase === 'delete' ? <div className="editor-state"><span className="editor-danger">×</span><h3>{text.confirmDelete}</h3></div> : step === 0 ? <div className="editor-pane"><h3>{text.steps[0]}</h3>{submission?.proposedAuthorName && <label className="submission-author">{text.submittedAuthor}<input value={submission.proposedAuthorName} readOnly /></label>}<select className="editor-select wisdom-editor-field" aria-label={text.steps[0]} value={form.authorId} onChange={event => setForm(value => ({...value,authorId:event.target.value}))}><option value="" disabled>{language === 'sr' ? 'Аутор' : 'Author'}</option>{authors.map(author => <option key={author.id} value={author.id}>{author.name[language === 'sr' ? 1 : 0]}</option>)}</select></div> : step >= 1 && step <= 4 ? <div className="editor-pane"><h3>{text.steps[step]}</h3><textarea className="editor-textarea wisdom-editor-field" aria-label={text.steps[step]} autoFocus value={form[pairKey][pairIndex]} placeholder={submission ? submissionTranslationPlaceholder(submission, submissionLanguage, pairKey, pairIndex) : placeholders[pairKey][pairIndex]} onChange={updatePair} /></div> : step === 5 ? <div className="editor-pane"><h3>{text.steps[5]}</h3><div className="editor-reading">{form.furtherReading.map((item,index) => <div key={index}><ReadingInput language="english" value={item.english} readings={readings} onChange={english => setForm(value => ({...value,furtherReading:value.furtherReading.map((row,rowIndex) => rowIndex === index ? {...row,english} : row)}))} /><ReadingInput language="serbian" value={item.serbian} readings={readings} onChange={serbian => setForm(value => ({...value,furtherReading:value.furtherReading.map((row,rowIndex) => rowIndex === index ? {...row,serbian} : row)}))} /><button type="button" className="editor-reading-remove" aria-label={`${text.removeReading} ${index + 1}`} onClick={() => setForm(value => ({...value,furtherReading:value.furtherReading.filter((_,rowIndex) => rowIndex !== index)}))}>×</button></div>)}</div><button className="editor-add" onClick={() => setForm(value => ({...value,furtherReading:[...value.furtherReading,{english:'',serbian:''}]}))}>＋ {text.addReading}</button></div> : <div className="editor-pane"><h3>{text.steps[6]}</h3><select className="editor-select wisdom-editor-field" aria-label={text.steps[6]} value={form.category} onChange={event => setForm(value => ({ ...value, category: event.target.value }))}><option value="" disabled>{text.steps[6]}</option>{['religious', 'universal', 'everyday'].map(value => <option key={value} value={value}>{wisdomCategoryLabel(value, language)}</option>)}</select></div>}{error && <p className="editor-error">{errorMessage}</p>}</div>
    <footer className="editor-footer">{phase === 'delete' ? <><button className="editor-secondary" onClick={() => setPhase('steps')}>{text.keep}</button><button className="editor-destructive" disabled={busy} onClick={remove}>{text.remove}</button></> : <><div>{wisdomId && <button className="editor-delete" onClick={() => setPhase('delete')}>{text.delete}</button>}</div><div>{step > 0 && <button className="editor-secondary" onClick={() => move(step-1)}>{text.back}</button>}{step < 6 ? <button className="dashboard-primary" onClick={() => move(step+1)}>{text.next} →</button> : <button className="dashboard-primary" disabled={busy} onClick={save}>✓ {text.save}</button>}</div></>}</footer>
  </div></dialog>;
}
