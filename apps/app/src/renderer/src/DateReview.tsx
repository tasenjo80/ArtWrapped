import {
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  formatDateForPrecision,
  isValidDayString,
  type Artwork,
  type ArtworkOverride,
  type DateKind,
  type DatePrecision,
  type LibraryIndex,
} from '@artwrapped/core';
import type { OverrideUpdate } from '../../shared/ipc';

const SOURCE_LABELS: Record<string, string> = {
  exif: 'EXIF',
  xmp: 'XMP',
  filename: 'Filename',
  folder: 'Folder',
  birthtime: 'Created',
  mtime: 'Modified',
  manual: 'Manual',
  unknown: 'Undated',
};

type ReviewFilter = 'attention' | 'undated' | 'captured' | 'hidden' | 'favorites' | 'all';

const FILTERS: Array<{ value: ReviewFilter; label: string }> = [
  { value: 'attention', label: 'Needs attention' },
  { value: 'undated', label: 'Undated' },
  { value: 'captured', label: 'Captured' },
  { value: 'hidden', label: 'Hidden' },
  { value: 'favorites', label: 'Favourites' },
  { value: 'all', label: 'All' },
];

function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

function pieceDate(artwork: Artwork): string {
  if (!artwork.date) return 'Undated';
  return formatDateForPrecision(artwork.date, artwork.datePrecision);
}

function attentionScore(artwork: Artwork): number {
  if (!artwork.date) return 0;
  if (artwork.dateSource === 'manual') return 5;
  if (artwork.dateSource === 'birthtime' || artwork.dateSource === 'mtime') return 1;
  return 2 + artwork.dateConfidence;
}

function needsAttention(artwork: Artwork): boolean {
  if (!artwork.date) return true;
  if (artwork.dateConfidence < 0.7) return true;
  return artwork.dateSource === 'birthtime' || artwork.dateSource === 'mtime';
}

interface DateReviewProps {
  library: LibraryIndex;
  imageUrl: (artworkId: string, variant: 'thumb' | 'full') => string;
  onClose: () => void;
  onSave: (update: OverrideUpdate) => Promise<void>;
  onSaveMany: (updates: OverrideUpdate[]) => Promise<void>;
}

export function DateReview({
  library,
  imageUrl,
  onClose,
  onSave,
  onSaveMany,
}: DateReviewProps): ReactNode {
  const [filter, setFilter] = useState<ReviewFilter>('attention');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [date, setDate] = useState('');
  const [precision, setPrecision] = useState<DatePrecision>('day');
  const [dateKind, setDateKind] = useState<DateKind>('made');
  const [hidden, setHidden] = useState(false);
  const [favorite, setFavorite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const visible = useMemo(
    () => library.artworks.filter((artwork) => !artwork.excluded),
    [library],
  );

  const filtered = useMemo(() => {
    const matches = visible.filter((artwork) => {
      switch (filter) {
        case 'attention':
          return needsAttention(artwork);
        case 'undated':
          return !artwork.date;
        case 'captured':
          return artwork.isCapture;
        case 'hidden':
          return artwork.hidden;
        case 'favorites':
          return artwork.favorite;
        case 'all':
        default:
          return true;
      }
    });
    return matches.sort((a, b) => {
      const score = attentionScore(a) - attentionScore(b);
      if (score !== 0) return score;
      return (a.date ?? '').localeCompare(b.date ?? '') || a.relativePath.localeCompare(b.relativePath);
    });
  }, [visible, filter]);

  const selected = useMemo(
    () => filtered.find((artwork) => artwork.relativePath === selectedPath) ?? null,
    [filtered, selectedPath],
  );

  useEffect(() => {
    if (filtered.length === 0) {
      setSelectedPath(null);
      return;
    }
    if (!filtered.some((artwork) => artwork.relativePath === selectedPath)) {
      setSelectedPath(filtered[0]?.relativePath ?? null);
    }
  }, [filtered, selectedPath]);

  useEffect(() => {
    if (!selected) return;
    setDate(selected.date ?? '');
    setPrecision(
      selected.datePrecision === 'unknown' ? 'day' : selected.datePrecision,
    );
    setDateKind(
      selected.dateKind === 'unknown'
        ? selected.isCapture
          ? 'captured'
          : 'made'
        : selected.dateKind,
    );
    setHidden(selected.hidden);
    setFavorite(selected.favorite);
  }, [selected]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const bulkGroups = useMemo(() => {
    const byCreation = new Map<string, Artwork[]>();
    for (const artwork of visible) {
      if (!artwork.birthtime) continue;
      const group = byCreation.get(artwork.birthtime);
      if (group) group.push(artwork);
      else byCreation.set(artwork.birthtime, [artwork]);
    }
    const threshold = Math.max(5, Math.ceil(visible.length * 0.1));
    return Array.from(byCreation.entries())
      .filter(([, group]) => group.length >= threshold)
      .sort((a, b) => b[1].length - a[1].length)
      .map(([creation, group]) => ({
        creation,
        group,
        fixable: group.filter(
          (artwork) =>
            artwork.mtime &&
            isValidDayString(artwork.mtime) &&
            artwork.mtime !== artwork.birthtime &&
            artwork.dateSource !== 'manual',
        ),
      }))
      .filter((entry) => entry.fixable.length >= 2);
  }, [visible]);

  async function saveCurrent(): Promise<void> {
    if (!selected) return;
    if (date && !isValidDayString(date)) return;
    const override: ArtworkOverride = {
      date: date || null,
      precision: date ? precision : 'unknown',
      dateKind,
      hidden,
      favorite,
    };
    setBusy(true);
    setNotice(null);
    try {
      await onSave({ relativePath: selected.relativePath, override });
      setNotice('Date saved. The show and stats update immediately.');
    } catch {
      setNotice('Could not save that date. Check the error banner.');
    } finally {
      setBusy(false);
    }
  }

  async function clearCurrent(): Promise<void> {
    if (!selected) return;
    setBusy(true);
    setNotice(null);
    try {
      await onSave({ relativePath: selected.relativePath, override: null });
      setNotice('Override cleared; the scanner date is back.');
    } catch {
      setNotice('Could not clear that override.');
    } finally {
      setBusy(false);
    }
  }

  async function spreadGroup(group: Artwork[], creation: string): Promise<void> {
    const updates: OverrideUpdate[] = group
      .filter(
        (artwork) =>
          artwork.mtime &&
          isValidDayString(artwork.mtime) &&
          artwork.mtime !== artwork.birthtime &&
          artwork.dateSource !== 'manual',
      )
      .map((artwork) => ({
        relativePath: artwork.relativePath,
        override: {
          date: artwork.mtime,
          precision: 'day',
          dateKind: artwork.isCapture ? 'captured' : 'made',
          hidden: artwork.hidden,
          favorite: artwork.favorite,
        } satisfies ArtworkOverride,
      }));
    if (updates.length < 2) return;
    const accepted = window.confirm(
      `Spread ${updates.length} pieces from ${creation} onto their modified dates?`,
    );
    if (!accepted) return;
    setBusy(true);
    setNotice(null);
    try {
      await onSaveMany(updates);
      setNotice(`Spread ${updates.length} pieces by modified date.`);
    } catch {
      setNotice('Could not apply the bulk fix. Check the error banner.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="review-overlay" role="dialog" aria-modal="true" aria-label="Review dates">
      <div className="review-shell">
        <header className="review-head">
          <div>
            <div className="eyebrow">Dating, editable</div>
            <h2>Review dates</h2>
          </div>
          <div className="review-head-meta">
            <span>{visible.length} pieces</span>
            <button type="button" className="ghost-button" onClick={onClose}>
              Close
            </button>
          </div>
        </header>

        {bulkGroups.length > 0 && (
          <div className="review-bulk">
            {bulkGroups.map(({ creation, group, fixable }) => (
              <div className="review-bulk-card" key={creation}>
                <div>
                  <strong>{group.length} pieces share creation date {creation}</strong>
                  <span>
                    This often means a bulk copy. {fixable.length} have a different modified
                    date.
                  </span>
                </div>
                <button
                  type="button"
                  className="ghost-button"
                  disabled={busy}
                  onClick={() => void spreadGroup(group, creation)}
                >
                  Spread by modified time
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="review-body">
          <aside className="review-list">
            <div className="review-filters" role="tablist" aria-label="Date review filters">
              {FILTERS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="tab"
                  aria-selected={filter === option.value}
                  className={`filter-button${filter === option.value ? ' is-active' : ''}`}
                  onClick={() => setFilter(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="review-list-scroll">
              {filtered.length === 0 && (
                <div className="review-empty">Nothing in this filter.</div>
              )}
              {filtered.map((artwork) => (
                <button
                  key={artwork.relativePath}
                  type="button"
                  className={`review-row${selected?.relativePath === artwork.relativePath ? ' is-selected' : ''}`}
                  onClick={() => setSelectedPath(artwork.relativePath)}
                >
                  <img
                    src={imageUrl(artwork.id, 'thumb')}
                    alt=""
                    loading="lazy"
                    draggable={false}
                  />
                  <span className="review-row-copy">
                    <span className="review-row-date">{pieceDate(artwork)}</span>
                    <span className="review-row-name">{artwork.fileName}</span>
                    <span className="review-row-meta">
                      <span className={`source-badge source-${artwork.dateSource}`}>
                        {sourceLabel(artwork.dateSource)}
                        {artwork.date && (
                          <span className="source-confidence">
                            {Math.round(artwork.dateConfidence * 100)}%
                          </span>
                        )}
                      </span>
                      {artwork.hidden && <span className="capture-badge">hidden</span>}
                      {artwork.favorite && <span className="capture-badge">favourite</span>}
                      {artwork.dateSource === 'manual' && (
                        <span className="capture-badge">manual</span>
                      )}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </aside>

          <section className="review-editor">
            {!selected ? (
              <div className="review-empty review-empty--large">
                Select a piece to review its dates.
              </div>
            ) : (
              <>
                <div className="review-editor-head">
                  <div className="review-thumb">
                    <img src={imageUrl(selected.id, 'thumb')} alt="" draggable={false} />
                  </div>
                  <div>
                    <div className="review-editor-date">{pieceDate(selected)}</div>
                    <h3>{selected.fileName}</h3>
                    <div className="review-editor-path">{selected.relativePath}</div>
                  </div>
                </div>

                <div className="review-form">
                  <label className="field">
                    <span>Made on</span>
                    <input
                      type="date"
                      value={date}
                      onChange={(event) => setDate(event.target.value)}
                      disabled={busy}
                    />
                  </label>
                  <label className="field">
                    <span>Precision</span>
                    <select
                      value={precision}
                      onChange={(event) => setPrecision(event.target.value as DatePrecision)}
                      disabled={busy}
                    >
                      <option value="day">Exact day</option>
                      <option value="month">Month only</option>
                      <option value="year">Year only</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Kind</span>
                    <select
                      value={dateKind}
                      onChange={(event) => setDateKind(event.target.value as DateKind)}
                      disabled={busy}
                    >
                      <option value="made">Made</option>
                      <option value="captured">Captured</option>
                      <option value="scanned">Scanned</option>
                    </select>
                  </label>
                </div>

                <div className="review-toggles">
                  <label className="review-check">
                    <input
                      type="checkbox"
                      checked={hidden}
                      onChange={(event) => setHidden(event.target.checked)}
                      disabled={busy}
                    />
                    <span>
                      <strong>Hide from show</strong>
                      <small>Keep it in the library but not in the wrapped.</small>
                    </span>
                  </label>
                  <label className="review-check">
                    <input
                      type="checkbox"
                      checked={favorite}
                      onChange={(event) => setFavorite(event.target.checked)}
                      disabled={busy}
                    />
                    <span>
                      <strong>Favourite</strong>
                      <small>Prefer this piece when the show samples the year.</small>
                    </span>
                  </label>
                </div>

                <div className="review-actions">
                  <button
                    type="button"
                    className="primary-button review-save"
                    onClick={() => void saveCurrent()}
                    disabled={busy || (Boolean(date) && !isValidDayString(date))}
                  >
                    {busy ? 'Saving…' : 'Save override'}
                  </button>
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() => void clearCurrent()}
                    disabled={busy}
                  >
                    Clear override
                  </button>
                  {notice && <span className="review-notice">{notice}</span>}
                </div>

                <div className="review-candidates">
                  <div className="review-candidates-head">
                    <span className="eyebrow">Date trail</span>
                    <span>{selected.candidates.length} candidates</span>
                  </div>
                  {selected.candidates.map((candidate) => {
                    const chosen =
                      selected.date === candidate.date &&
                      selected.dateSource === candidate.source;
                    return (
                      <div
                        className={`review-candidate${chosen ? ' is-chosen' : ''}`}
                        key={`${candidate.source}-${candidate.date}-${candidate.detail ?? ''}`}
                      >
                        <span className={`source-badge source-${candidate.source}`}>
                          {sourceLabel(candidate.source)}
                        </span>
                        <span className="review-candidate-date">
                          {formatDateForPrecision(candidate.date, candidate.precision)}
                        </span>
                        <span className="review-candidate-detail">
                          {candidate.detail ?? 'Date candidate'}
                        </span>
                        <span className="review-candidate-confidence">
                          {Math.round(candidate.confidence * 100)}%
                        </span>
                        {chosen && <span className="trail-chosen">chosen</span>}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
