import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { authorClient } from '../helpers/authors.mjs';
import { wisdomClient } from '../helpers/wisdoms.mjs';
import { summarizeWisdom } from '../helpers/dashboardData.mjs';
import { AuthErrorCode } from '../helpers/editorAuth.mjs';
import { useSession } from './SessionContext';

const DashboardDataContext = createContext(null);
export function DashboardDataProvider({ children }) {
  const restoreSession = useSession().restore;
  const [authors, setAuthors] = useState(null);
  const [wisdoms, setWisdoms] = useState(null);
  const [errors, setErrors] = useState({});
  const readings = useMemo(() => wisdoms?.flatMap(wisdom => wisdom.furtherReading) ?? null, [wisdoms]);

  useEffect(() => {
    const controller = new AbortController();
    const load = (name, request, setter) => {
      request().then(value => { if (!controller.signal.aborted) setter(value); }).catch(async error => {
        if (controller.signal.aborted || error?.name === 'AbortError') return;
        if (error?.code === 'session' || error?.code === AuthErrorCode.REJECTED) await restoreSession();
        else setErrors(current => ({ ...current, [name]: error }));
      });
    };
    load('authors', () => authorClient.listAll(controller.signal), setAuthors);
    load('wisdoms', () => wisdomClient.listAll(controller.signal), setWisdoms);
    return () => controller.abort();
  }, [restoreSession]);

  const value = useMemo(() => ({
    authors, wisdoms, readings, errors, ready: authors !== null && wisdoms !== null,
    saveAuthor: detail => {
      setAuthors(current => current?.some(author => author.id === detail.id)
        ? current.map(author => author.id === detail.id
          ? { ...author, name: detail.name, imageUrls: detail.images.map(image => image.url) } : author)
        : [...(current ?? []), { id: detail.id, name: detail.name, imageUrls: detail.images.map(image => image.url), wisdomCount: 0 }]);
      setWisdoms(current => current?.map(wisdom => wisdom.authorId === detail.id
        ? { ...wisdom, authorName: detail.name } : wisdom));
    },
    deleteAuthor: id => setAuthors(current => current?.filter(author => author.id !== id)),
    saveWisdom: detail => {
      setWisdoms(current => {
        const previous = current?.find(wisdom => wisdom.id === detail.id);
        const summary = summarizeWisdom(detail, previous);
        return previous ? current.map(wisdom => wisdom.id === detail.id ? summary : wisdom) : [...(current ?? []), summary];
      });
      setAuthors(current => current?.map(author => {
        const previousAuthorId = wisdoms?.find(wisdom => wisdom.id === detail.id)?.authorId;
        const delta = (previousAuthorId === author.id ? -1 : 0) + (detail.authorId === author.id ? 1 : 0);
        return delta ? { ...author, wisdomCount: author.wisdomCount + delta } : author;
      }));
    },
    deleteWisdom: id => {
      const removed = wisdoms?.find(wisdom => wisdom.id === id);
      setWisdoms(current => current?.filter(wisdom => wisdom.id !== id));
      if (removed) setAuthors(current => current?.map(author => author.id === removed.authorId
        ? { ...author, wisdomCount: Math.max(0, author.wisdomCount - 1) } : author));
    },
    forceWisdom: id => setWisdoms(current => current?.map(wisdom => ({
      ...wisdom, isCurrent: wisdom.id === id,
      currentCategories: wisdom.id === id ? ['religious', 'universal', 'everyday'] : [],
    }))),
  }), [authors, wisdoms, readings, errors]);

  return <DashboardDataContext.Provider value={value}>{children}</DashboardDataContext.Provider>;
}

export const useDashboardData = () => {
  const value = useContext(DashboardDataContext);
  if (!value) throw new Error('useDashboardData must be used inside DashboardDataProvider.');
  return value;
};
