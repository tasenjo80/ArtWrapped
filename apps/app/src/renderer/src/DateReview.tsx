import { useEffect, useState, type ReactNode } from 'react';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  formatDateForPrecision,
  isValidDayString,
  type Artwork,
  type ArtworkListItem,
  type BulkCopyGroup,
  type DateKind,
  type DatePrecision,
  type LibrarySnapshot,
  type ReviewFilter,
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

function pieceDate(artwork: Pick<Artwork, 'date' | 'datePrecision'>): string {
  if (!artwork.date) return 'Undated';
  return formatDateForPrecision(artwork.date, artwork.datePrecision);
}

interface DateReviewProps {
  snapshot: LibrarySnapshot;
  imageUrl: (artworkId: string, variant: 'thumb' | 'full') => string;
  onClose: () => void;
  onSave: (update: OverrideUpdate) => Promise<LibrarySnapshot>;
  onSaveMany: (updates: OverrideUpdate[]) => Promise<LibrarySnapshot>;
}

export function DateReview({
  snapshot,
  imageUrl,
  onClose,
  onSave,
  onSaveMany,
}: DateReviewProps): ReactNode {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<ReviewFilter>('attention');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [date, setDate] = useState('');
  const [precision, setPrecision] = useState<DatePrecision>('day');
  const [dateKind, setDateKind] = useState<DateKind>('made');
  const [hidden, setHidden] = useState(false);
  const [favorite, setFavorite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const reviewQuery = useInfiniteQuery({
    queryKey: ['review', filter, snapshot.revision],
    queryFn: ({ pageParam }) =>
      window.artwrapped.queryReview({
        filter,
        offset: pageParam,
        limit: 100,
      }),
    initialPageParam: 0,
    getNextPageParam: (last) =>
      last.hasMore ? last.offset + last.limit : undefined,
  });

  const items = reviewQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const total = reviewQuery.data?.pages[0]?.total ?? snapshot.reviewCounts[filter];

  const detailQuery = useQuery({
    queryKey: ['artwork', selectedId, snapshot.revision],
    queryFn: () =>
      selectedId ? window.artwrapped.getArtwork(selectedId) : Promise.resolve(null),
    enabled: Boolean(selectedId),
  });
  const selected = detailQuery.data ?? null;

  const bulkQuery = useQuery({
    queryKey: ['bulk-groups', snapshot.revision],
    queryFn: () => window.artwrapped.getBulkCopyGroups(),
  });
  const bulkGroups: BulkCopyGroup[] = bulkQuery.data ?? [];

  useEffect(() => {
    if (items.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!items.some((artwork) => artwork.id === selectedId)) {
      setSelectedId(items[0]?.id ?? null);
    }
  }, [items, selectedId]);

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

  async function afterSave(next: LibrarySnapshot, message: string): Promise<void> {
    setNotice(message);
    void next;
    await queryClient.invalidateQueries();
  }

  async function saveCurrent(): Promise<void> {
    if (!selected) return;
    if (date && !isValidDayString(date)) return;
    setBusy(true);
    setNotice(null);
    try {
      const next = await onSave({
        artworkId: selected.id,
        override: {
          date: date || null,
          precision: date ? precision : 'unknown',
          dateKind,
          hidden,
          favorite,
        },
      });
      await afterSave(next, 'Date saved. The show and stats update immediately.');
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
      const next = await onSave({
        artworkId: selected.id,
        override: null,
      });
      await afterSave(next, 'Override cleared; the scanner date is back.');
    } catch {
      setNotice('Could not clear that override.');
    } finally {
      setBusy(false);
    }
  }

  async function spreadGroup(group: BulkCopyGroup): Promise<void> {
    const updates: OverrideUpdate[] = group.fixable.map((artwork) => ({
      artworkId: artwork.id,
      override: {
        date: artwork.mtime,
        precision: 'day',
        dateKind: artwork.isCapture ? 'captured' : 'made',
        hidden: artwork.hidden,
        favorite: artwork.favorite,
      },
    }));
    if (updates.length < 2) return;
    const accepted = window.confirm(
      `Spread ${updates.length} pieces from ${group.creation} onto their modified dates?`,
    );
    if (!accepted) return;
    setBusy(true);
    setNotice(null);
    try {
      const next = await onSaveMany(updates);
      await afterSave(next, `Spread ${updates.length} pieces by modified date.`);
    } catch {
      setNotice('Could not apply the bulk fix. Check the error banner.');
    } finally {
      setBusy(false);
    }
  }

  function selectFilter(next: ReviewFilter): void {
    setFilter(next);
    setSelectedId(null);
  }

  return (
    <div className="review-overlay" role="dialog" aria-modal="true" aria-label="Review dates">
      <div className="review-shell">
        <header className="review-head">
          <div>
            <h2>Review dates</h2>
          </div>
          <div className="review-head-meta">
            <span>{total} pieces</span>
            <button type="button" className="ghost-button" onClick={onClose}>
              Close
            </button>
          </div>
        </header>

        {bulkGroups.length > 0 && (
          <div className="review-bulk">
            {bulkGroups.map((group) => (
              <div className="review-bulk-card" key={group.creation}>
                <div>
                  <strong>
                    {group.count} pieces share creation date {group.creation}
                  </strong>
                  <span>
                    This often means a bulk copy. {group.fixable.length} have a different
                    modified date.
                  </span>
                </div>
                <button
                  type="button"
                  className="ghost-button"
                  disabled={busy}
                  onClick={() => void spreadGroup(group)}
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
                  onClick={() => selectFilter(option.value)}
                >
                  {option.label}
                  <span className="filter-count">
                    {snapshot.reviewCounts[option.value]}
                  </span>
                </button>
              ))}
            </div>

            <div className="review-list-scroll">
              {reviewQuery.isLoading && <div className="review-empty">Loading…</div>}
              {!reviewQuery.isLoading && items.length === 0 && (
                <div className="review-empty">Nothing in this filter.</div>
              )}
              {items.map((artwork: ArtworkListItem) => (
                <button
                  key={artwork.id}
                  type="button"
                  className={`review-row${selectedId === artwork.id ? ' is-selected' : ''}`}
                  onClick={() => setSelectedId(artwork.id)}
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
              {reviewQuery.hasNextPage && (
                <button
                  type="button"
                  className="ghost-button review-load-more"
                  disabled={reviewQuery.isFetchingNextPage}
                  onClick={() => void reviewQuery.fetchNextPage()}
                >
                  {reviewQuery.isFetchingNextPage ? 'Loading…' : 'Load more'}
                </button>
              )}
            </div>
          </aside>

          <section className="review-editor">
            {!selected ? (
              <div className="review-empty review-empty--large">
                {detailQuery.isLoading
                  ? 'Loading piece…'
                  : 'Select a piece to review its dates.'}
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
                    <span className="review-section-label">Date trail</span>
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
