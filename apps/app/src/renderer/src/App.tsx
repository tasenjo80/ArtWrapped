import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  buildShow,
  estimateShowSeconds,
  formatDateForPrecision,
  getAvailableYears,
  summarizeLibrary,
  type Artwork,
  type LibraryIndex,
} from '@artwrapped/core';
import {
  builtInThemes,
  resolveTheme,
  type AppConfig,
} from '@artwrapped/config';
import { Player, type PlayerSettings } from '@artwrapped/player';
import type { Bootstrap, OverrideUpdate, ScanProgress } from '../../shared/ipc';
import { DateReview } from './DateReview';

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

const MAX_PIECE_OPTIONS = [
  { value: 40, label: 'Short (40s)' },
  { value: 60, label: 'Medium (60s)' },
  { value: 80, label: 'Standard (80s)' },
  { value: 120, label: 'Long (120s)' },
  { value: 0, label: 'Everything' },
];

type Filter =
  | 'all'
  | 'included'
  | 'undated'
  | 'captures'
  | 'hidden'
  | 'favorites'
  | 'excluded';

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function plural(value: number, singular: string, pluralForm?: string): string {
  return `${value} ${value === 1 ? singular : (pluralForm ?? `${singular}s`)}`;
}

function dateLabel(artwork: Artwork): string {
  if (!artwork.date) return 'Undated';
  return formatDateForPrecision(artwork.date, artwork.datePrecision);
}

function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

function minutesLabel(totalSeconds: number): string {
  const minutes = Math.max(1, Math.round(totalSeconds / 60));
  return `${minutes} min`;
}

function ScanOverlay({
  progress,
  onCancel,
}: {
  progress: ScanProgress | null;
  onCancel: () => void;
}): ReactNode {
  const percent =
    progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <div className="scan-overlay">
      <div className="scan-card">
        <h2 className="scan-title">{progress?.message ?? 'Reading artwork…'}</h2>
        <div className="scan-bar">
          <div className="scan-bar-fill" style={{ width: `${percent}%` }} />
        </div>
        <div className="scan-meta">
          <span>
            {progress?.done ?? 0} / {progress?.total ?? '—'} files
          </span>
          <span>{percent}%</span>
        </div>
        {progress?.currentFile && <div className="scan-file">{progress.currentFile}</div>}
        <button type="button" className="ghost-button scan-cancel" onClick={onCancel}>
          Cancel scan
        </button>
      </div>
    </div>
  );
}

function SourceBadge({ artwork }: { artwork: Artwork }): ReactNode {
  const label = artwork.date ? sourceLabel(artwork.dateSource) : 'Undated';
  const confidence = artwork.date ? Math.round(artwork.dateConfidence * 100) : 0;
  return (
    <span
      className={`source-badge source-${artwork.dateSource}`}
      title={
        artwork.candidates
          .map((candidate) => `${candidate.detail ?? candidate.source}: ${candidate.date}`)
          .join('\n') || 'No date candidates found'
      }
    >
      {label}
      {artwork.date && <span className="source-confidence">{confidence}%</span>}
    </span>
  );
}

function EmptyState({ onChoose, busy }: { onChoose: () => void; busy: boolean }): ReactNode {
  return (
    <section className="empty-wrap">
      <div className="empty-card">
        <h1 className="empty-title">
          Your year in art,
          <br />
          without the tagging.
        </h1>
        <p className="empty-text">
          Point ArtWrapped at the folder where your drawings live. It reads the dates already
          inside your files, then turns the year into a cinematic little show — your own
          wrapped, for art.
        </p>
        <button type="button" className="primary-button" onClick={onChoose} disabled={busy}>
          {busy ? 'Opening…' : 'Choose an art folder'}
        </button>
        <div className="empty-footnote">
          Nothing is uploaded. Your files are read, never changed.
        </div>
        <div className="empty-features">
          <div>
            <strong>Dates from metadata</strong>
            <span>EXIF, filenames, folders, file times — with confidence shown.</span>
          </div>
          <div>
            <strong>Sketchbook aware</strong>
            <span>Photos and scans can use their capture date, per folder.</span>
          </div>
          <div>
            <strong>Yours to tune</strong>
            <span>Chapters, pacing, stats, themes, and JSON config.</span>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function App(): ReactNode {
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [library, setLibrary] = useState<LibraryIndex | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | 'latest'>('latest');
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [view, setView] = useState<'library' | 'player'>('library');
  const [filter, setFilter] = useState<Filter>('included');
  const [artistName, setArtistName] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);

  useEffect(() => {
    let mounted = true;
    window.artwrapped
      .bootstrap()
      .then((data) => {
        if (!mounted) return;
        setBootstrap(data);
        setConfig(data.config);
        setLibrary(data.library);
        setSelectedYear(data.config.show.year);
        setArtistName(data.config.copy.artistName);
      })
      .catch((scanError) => {
        if (mounted) setError(errorText(scanError));
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => window.artwrapped.onScanProgress(setProgress), []);

  const availableYears = useMemo(
    () => getAvailableYears(library?.artworks ?? []),
    [library],
  );
  const summary = useMemo(
    () => (library ? summarizeLibrary(library.artworks) : null),
    [library],
  );

  useEffect(() => {
    if (availableYears.length === 0) return;
    if (selectedYear !== 'latest' && !availableYears.includes(selectedYear)) {
      setSelectedYear('latest');
    }
  }, [availableYears, selectedYear]);

  const resolvedYear =
    selectedYear === 'latest'
      ? (availableYears[availableYears.length - 1] ?? null)
      : selectedYear;

  const show = useMemo(() => {
    if (!config || !library) return null;
    const eligible = config.show.includeCaptured
      ? library.artworks
      : library.artworks.filter((artwork) => !artwork.isCapture);
    return buildShow(eligible, {
      year: selectedYear,
      chapters: config.show.chapters,
      maxPieces: config.show.maxPieces,
      sampling: config.show.sampling,
      seed:
        config.show.seed === 'auto'
          ? `${selectedYear}-${library.scannedAt}`
          : config.show.seed,
      includeUndated: config.show.includeUndated,
      stats: config.scenes.stats,
      compare: config.scenes.compare,
      scenes: {
        intro: config.scenes.intro,
        chapter: config.scenes.chapter,
        outro: config.scenes.outro,
      },
      copy: {
        artistName: config.copy.artistName,
        showTitle: config.copy.showTitle,
        intro: config.copy.intro,
        outro: config.copy.outro,
      },
    });
  }, [config, library, selectedYear]);

  const theme = useMemo(
    () => resolveTheme(config?.theme ?? 'studio-day'),
    [config],
  );

  const playerSettings = useMemo<PlayerSettings | null>(() => {
    if (!config) return null;
    return {
      artSeconds: config.playback.artSeconds,
      statSeconds: config.playback.statSeconds,
      chapterSeconds: config.playback.chapterSeconds,
      introSeconds: config.playback.introSeconds,
      outroSeconds: config.playback.outroSeconds,
      transition: config.playback.transition,
      kenBurns: config.playback.kenBurns,
      speedOptions: config.playback.speedOptions,
      loop: config.playback.loop,
      autoplay: config.playback.autoplay,
      showControls: config.playback.showControls,
      progress: config.playback.progress,
      reducedMotion: config.playback.reducedMotion,
      preloadCount: config.playback.preload,
    };
  }, [config]);

  const visibleArtworks = useMemo(() => {
    const items = library?.artworks ?? [];
    const filtered = items.filter((artwork) => {
      switch (filter) {
        case 'included':
          return !artwork.excluded && !artwork.hidden;
        case 'undated':
          return !artwork.excluded && !artwork.hidden && !artwork.date;
        case 'captures':
          return !artwork.excluded && !artwork.hidden && artwork.isCapture;
        case 'hidden':
          return !artwork.excluded && artwork.hidden;
        case 'favorites':
          return !artwork.excluded && artwork.favorite;
        case 'excluded':
          return artwork.excluded;
        case 'all':
        default:
          return true;
      }
    });
    return filtered
      .slice()
      .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.relativePath.localeCompare(b.relativePath));
  }, [library, filter]);

  async function updateConfig(patch: unknown): Promise<void> {
    try {
      const next = await window.artwrapped.saveConfig(patch);
      setConfig(next);
    } catch (saveError) {
      setError(errorText(saveError));
    }
  }

  async function saveOverride(update: OverrideUpdate): Promise<void> {
    try {
      const next = await window.artwrapped.saveOverride(update);
      setLibrary(next);
    } catch (saveError) {
      setError(errorText(saveError));
      throw saveError;
    }
  }

  async function saveOverrides(updates: OverrideUpdate[]): Promise<void> {
    try {
      const next = await window.artwrapped.saveOverrides(updates);
      setLibrary(next);
    } catch (saveError) {
      setError(errorText(saveError));
      throw saveError;
    }
  }

  async function runScan(rootPath?: string): Promise<void> {
    setScanning(true);
    setError(null);
    setNotice(null);
    setProgress({ phase: 'discovering', done: 0, total: 0, message: 'Starting…' });
    try {
      const index = await window.artwrapped.scan(rootPath ? { rootPath } : {});
      const fresh = await window.artwrapped.bootstrap();
      setLibrary(index);
      setConfig(fresh.config);
      setBootstrap(fresh);
      setProgress(null);
    } catch (scanError) {
      if (scanError instanceof Error && /cancel/i.test(scanError.message)) {
        setNotice('Scan cancelled. The library was left unchanged.');
      } else {
        setError(errorText(scanError));
      }
    } finally {
      setScanning(false);
      setProgress(null);
    }
  }

  async function addFolder(): Promise<void> {
    setError(null);
    try {
      const next = await window.artwrapped.addRoot();
      if (next) {
        setConfig(next);
        await runScan();
      }
    } catch (addError) {
      setError(errorText(addError));
    }
  }

  async function chooseFolder(): Promise<void> {
    setError(null);
    try {
      const folder = await window.artwrapped.chooseFolder();
      if (folder) await runScan(folder);
    } catch (chooseError) {
      setError(errorText(chooseError));
    }
  }

  function changeYear(value: string): void {
    const next = value === 'latest' ? 'latest' : Number(value);
    setSelectedYear(next);
    void updateConfig({ show: { year: next } });
  }

  function changeMaxPieces(value: string): void {
    void updateConfig({ show: { maxPieces: Number(value) } });
  }

  function changeSketchbook(value: string): void {
    void updateConfig({ photos: { sketchbook: value } });
    setNotice('Sketchbook policy saved. Re-scan to apply it to the library.');
  }

  function changeTheme(value: string): void {
    void updateConfig({ theme: value });
  }

  function commitArtistName(): void {
    void updateConfig({ copy: { artistName } });
  }

  if (view === 'player' && show && config && playerSettings) {
    return (
      <Player
        show={show}
        theme={theme}
        settings={playerSettings}
        resolveImage={(id, variant) => window.artwrapped.imageUrl(id, variant)}
        onExit={() => setView('library')}
      />
    );
  }

  const themeId = resolveTheme(config?.theme ?? 'studio-day').id;
  const showSeconds = show ? estimateShowSeconds(show.scenes) : 0;

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">AW</div>
          <div>
            <div className="brand-name">ArtWrapped</div>
            <div className="brand-sub">A yearly art annual</div>
          </div>
        </div>
        <div className="header-meta">
          <span>Local-first, files stay on your machine</span>
          {bootstrap && <span className="version-pill">v{bootstrap.appVersion}</span>}
        </div>
      </header>

      <main className="app-main">
        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
              ×
            </button>
          </div>
        )}

        {!bootstrap && !error && (
          <div className="loading-state">
            <h2>Loading your library…</h2>
          </div>
        )}

        {bootstrap && !library && (
          <EmptyState onChoose={() => void chooseFolder()} busy={scanning} />
        )}

        {bootstrap && library && config && summary && (
          <>
            <section className="library-head">
              <div>
                <h1 className="library-title">
                  {plural(summary.included, 'piece')} across{' '}
                  {plural(summary.years.length, 'year')}
                </h1>
                <div
                  className="library-path"
                  title={(library.rootPaths ?? [library.rootPath]).join('\n')}
                >
                  {(library.rootPaths?.length ?? 0) > 1
                    ? `${library.rootPaths?.length} folders`
                    : library.rootPath}
                </div>
              </div>
              <div className="library-actions">
                <button type="button" className="ghost-button" onClick={() => void chooseFolder()}>
                  Change folder
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => void addFolder()}
                  disabled={scanning}
                >
                  Add folder
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => void runScan()}
                  disabled={scanning}
                >
                  Re-scan
                </button>
              </div>
            </section>

            <section className="summary-panel">
              <div className="summary-stats">
                <div>
                  <span className="summary-value">{summary.dated}</span>
                  <span className="summary-label">dated</span>
                </div>
                <div>
                  <span className="summary-value">{summary.undated}</span>
                  <span className="summary-label">undated</span>
                </div>
                <div>
                  <span className="summary-value">{summary.captures}</span>
                  <span className="summary-label">captured</span>
                </div>
                <div>
                  <span className="summary-value">{summary.excluded}</span>
                  <span className="summary-label">excluded</span>
                </div>
                <div>
                  <span className="summary-value">{summary.hidden}</span>
                  <span className="summary-label">hidden</span>
                </div>
              </div>

              <div className="show-controls">
                <label className="field">
                  <span>Year</span>
                  <select value={selectedYear} onChange={(event) => changeYear(event.target.value)}>
                    <option value="latest">Latest</option>
                    {availableYears
                      .slice()
                      .reverse()
                      .map((year) => (
                        <option key={year} value={year}>
                          {year}
                        </option>
                      ))}
                  </select>
                </label>

                <label className="field">
                  <span>Sketchbook photos</span>
                  <select
                    value={config.photos.sketchbook}
                    onChange={(event) => changeSketchbook(event.target.value)}
                  >
                    <option value="capture-date">Use capture date</option>
                    <option value="include">Include, use file dates</option>
                    <option value="exclude">Exclude</option>
                  </select>
                </label>

                <label className="field">
                  <span>Show length</span>
                  <select
                    value={config.show.maxPieces}
                    onChange={(event) => changeMaxPieces(event.target.value)}
                  >
                    {MAX_PIECE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Theme</span>
                  <select value={themeId} onChange={(event) => changeTheme(event.target.value)}>
                    {Object.values(builtInThemes).map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field field--artist">
                  <span>Artist name (optional)</span>
                  <input
                    value={artistName}
                    placeholder="Your name"
                    onChange={(event) => setArtistName(event.target.value)}
                    onBlur={commitArtistName}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur();
                    }}
                  />
                </label>
              </div>

              <div className="play-row">
                <div>
                  <div className="play-title">
                    {resolvedYear ? `${resolvedYear} wrapped` : 'No dated pieces yet'}
                  </div>
                  <div className="play-sub">
                    {show
                      ? `${plural(show.stats.totalPieces, 'piece')}, ${minutesLabel(showSeconds)}, ${config.show.chapters} chapters`
                      : 'Add artwork or adjust the sketchbook policy, then re-scan.'}
                  </div>
                </div>
                <button
                  type="button"
                  className="primary-button play-button"
                  disabled={!show || show.scenes.length === 0}
                  onClick={() => setView('player')}
                >
                  Play the show <span aria-hidden>→</span>
                </button>
              </div>

              {notice && (
                <div className="notice">
                  {notice}{' '}
                  <button type="button" onClick={() => void runScan()} disabled={scanning}>
                    Re-scan now
                  </button>
                </div>
              )}

              {library.warnings?.map((warning) => (
                <div className="notice notice--warning" key={warning}>
                  {warning}
                </div>
              ))}
            </section>

            <section className="artwork-section">
              <div className="artwork-head">
                <div>
                  <h2 className="section-title">The pieces</h2>
                </div>
                <div className="artwork-head-actions">
                  <button
                    type="button"
                    className="ghost-button review-open-button"
                    onClick={() => setReviewOpen(true)}
                  >
                    Review dates
                  </button>
                  <div className="filter-row">
                    {(
                      [
                        ['included', 'Included'],
                        ['undated', 'Undated'],
                        ['captures', 'Captured'],
                        ['hidden', 'Hidden'],
                        ['favorites', 'Favourites'],
                        ['excluded', 'Excluded'],
                        ['all', 'All'],
                      ] as Array<[Filter, string]>
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        className={`filter-button${filter === key ? ' is-active' : ''}`}
                        onClick={() => setFilter(key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="artwork-grid">
                {visibleArtworks.slice(0, 300).map((artwork) => (
                  <article
                    key={artwork.id}
                    className={`artwork-card${artwork.excluded ? ' is-excluded' : ''}`}
                    title={artwork.exclusionReason ?? artwork.path}
                  >
                    <div className="thumb-wrap">
                      <img
                        src={window.artwrapped.imageUrl(artwork.id, 'thumb')}
                        alt={artwork.fileName}
                        loading="lazy"
                        draggable={false}
                      />
                      {artwork.excluded && (
                        <span className="excluded-label">
                          {artwork.exclusionReason ?? 'Excluded'}
                        </span>
                      )}
                    </div>
                    <div className="artwork-info">
                      <div className="artwork-date">{dateLabel(artwork)}</div>
                      <div className="badge-row">
                        <SourceBadge artwork={artwork} />
                        {artwork.isCapture && <span className="capture-badge">captured</span>}
                        {artwork.hidden && <span className="capture-badge">hidden</span>}
                        {artwork.favorite && <span className="capture-badge">favourite</span>}
                      </div>
                      <div className="artwork-name">{artwork.fileName}</div>
                    </div>
                  </article>
                ))}
              </div>

              {visibleArtworks.length === 0 && (
                <div className="grid-empty">No pieces match this filter.</div>
              )}
              {visibleArtworks.length > 300 && (
                <div className="grid-note">
                  Showing the first 300 of {visibleArtworks.length} pieces.
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {reviewOpen && library && (
        <DateReview
          library={library}
          imageUrl={(id, variant) => window.artwrapped.imageUrl(id, variant)}
          onClose={() => setReviewOpen(false)}
          onSave={saveOverride}
          onSaveMany={saveOverrides}
        />
      )}

      {scanning && (
        <ScanOverlay
          progress={progress}
          onCancel={() => void window.artwrapped.cancelScan()}
        />
      )}
    </div>
  );
}
