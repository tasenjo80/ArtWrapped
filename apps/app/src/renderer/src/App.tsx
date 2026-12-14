import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  estimateShowSeconds,
  type LibraryFilter,
  type LibrarySnapshot,
} from '@artwrapped/core';
import {
  builtInThemes,
  resolveTheme,
  type AppConfig,
  type DeepPartial,
} from '@artwrapped/config';
import { Player, type PlayerSettings } from '@artwrapped/player';
import type {
  Bootstrap,
  ConfigImpact,
  NetworkOnboardingChoice,
  NetworkStatus,
  OverrideUpdate,
  ProfileImportResult,
  ScanProgress,
  UpdateInfo,
} from '../../shared/ipc';
import { DateReview } from './DateReview';
import { LibraryGrid } from './LibraryGrid';
import { Onboarding } from './Onboarding';
import { Settings } from './Settings';

const MAX_PIECE_OPTIONS = [
  { value: 40, label: 'Short (40s)' },
  { value: 60, label: 'Medium (60s)' },
  { value: 80, label: 'Standard (80s)' },
  { value: 120, label: 'Long (120s)' },
  { value: 0, label: 'Everything' },
];

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function plural(value: number, singular: string, pluralForm?: string): string {
  return `${value} ${value === 1 ? singular : (pluralForm ?? `${singular}s`)}`;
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
  const queryClient = useQueryClient();
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [snapshot, setSnapshot] = useState<LibrarySnapshot | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | 'latest'>('latest');
  const [configRevision, setConfigRevision] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [view, setView] = useState<'library' | 'player'>('library');
  const [filter, setFilter] = useState<LibraryFilter>('included');
  const [artistName, setArtistName] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [network, setNetwork] = useState<NetworkStatus | null>(null);
  const [onboardingMode, setOnboardingMode] = useState<
    'wizard' | 'consent' | null
  >(null);
  const [onboardingBusy, setOnboardingBusy] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);

  useEffect(() => {
    let mounted = true;
    window.artwrapped
      .bootstrap()
      .then((data) => {
        if (!mounted) return;
        setBootstrap(data);
        setConfig(data.config);
        setSnapshot(data.snapshot);
        setNetwork(data.network);
        setOnboardingMode(
          data.network.onboardingComplete
            ? null
            : data.snapshot
              ? 'consent'
              : 'wizard',
        );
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
  useEffect(
    () =>
      window.artwrapped.onUpdateAvailable((update) => {
        setUpdateInfo(update);
        void window.artwrapped.getNetworkStatus().then(setNetwork);
      }),
    [],
  );

  const availableYears = snapshot?.years ?? [];
  const summary = snapshot?.summary ?? null;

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

  const libraryQuery = useInfiniteQuery({
    queryKey: ['library', filter, snapshot?.revision ?? 0],
    queryFn: ({ pageParam }) =>
      window.artwrapped.queryLibrary({
        filter,
        offset: pageParam,
        limit: 200,
      }),
    initialPageParam: 0,
    getNextPageParam: (last) =>
      last.hasMore ? last.offset + last.limit : undefined,
    enabled: Boolean(snapshot),
  });

  const libraryItems = useMemo(
    () => libraryQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [libraryQuery.data],
  );
  const libraryTotal = libraryQuery.data?.pages[0]?.total ?? 0;

  const showQuery = useQuery({
    queryKey: ['show', selectedYear, snapshot?.revision ?? 0, configRevision],
    queryFn: () => window.artwrapped.buildShow(selectedYear),
    enabled: Boolean(snapshot && config),
  });
  const show = showQuery.data ?? null;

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

  async function updateConfig(patch: unknown): Promise<void> {
    try {
      const result = await window.artwrapped.saveConfig(patch);
      setConfig(result.config);
      const freshSnapshot = await window.artwrapped.getSnapshot();
      if (freshSnapshot) setSnapshot(freshSnapshot);
      const status = await window.artwrapped.getNetworkStatus();
      setNetwork(status);
      setConfigRevision((value) => value + 1);
      await queryClient.invalidateQueries({ queryKey: ['show'] });
      if (result.impact === 'scan') {
        setNotice('Settings saved. Re-scan to apply library or date changes.');
      }
    } catch (saveError) {
      setError(errorText(saveError));
    }
  }

  async function refreshNetwork(): Promise<NetworkStatus> {
    const status = await window.artwrapped.getNetworkStatus();
    setNetwork(status);
    return status;
  }

  async function handleOnboardingFinish(
    patch: DeepPartial<AppConfig>,
    choice: NetworkOnboardingChoice,
  ): Promise<void> {
    setOnboardingBusy(true);
    setError(null);
    try {
      const result = await window.artwrapped.saveConfig({
        ...patch,
        network: { checkForUpdates: choice.checkForUpdates },
      });
      setConfig(result.config);
      setArtistName(result.config.copy.artistName);
      setSelectedYear(result.config.show.year);
      const status = await window.artwrapped.completeNetworkOnboarding(choice);
      setNetwork(status);
      setOnboardingMode(null);
      const freshSnapshot = await window.artwrapped.getSnapshot();
      setSnapshot(freshSnapshot);
      setConfigRevision((value) => value + 1);
      await queryClient.invalidateQueries();
      setNotice(
        choice.checkForUpdates
          ? 'Setup complete. Update checks are on and can be changed in Settings → Privacy.'
          : 'Setup complete. ArtWrapped will stay fully offline.',
      );
    } catch (finishError) {
      setError(errorText(finishError));
      throw finishError;
    } finally {
      setOnboardingBusy(false);
    }
  }

  function runSetupAgain(): void {
    setSettingsOpen(false);
    setOnboardingMode('wizard');
  }

  async function handleSettingsSaved(
    nextConfig: AppConfig,
    nextSnapshot: LibrarySnapshot | null,
    impact: ConfigImpact,
  ): Promise<void> {
    setConfig(nextConfig);
    if (nextSnapshot) setSnapshot(nextSnapshot);
    setArtistName(nextConfig.copy.artistName);
    setSelectedYear(nextConfig.show.year);
    setConfigRevision((value) => value + 1);
    await refreshNetwork();
    await queryClient.invalidateQueries();
    if (impact === 'scan') {
      setNotice('Settings saved. Re-scan to apply library, photo or date changes.');
    }
  }

  async function handleProfileImported(result: ProfileImportResult): Promise<void> {
    setConfig(result.config);
    setSnapshot(result.snapshot);
    setArtistName(result.config.copy.artistName);
    setSelectedYear(result.config.show.year);
    setConfigRevision((value) => value + 1);
    await refreshNetwork();
    await queryClient.invalidateQueries();
    setNotice(
      result.missingRoots.length > 0
        ? `Profile imported. ${result.missingRoots.length} folder${result.missingRoots.length === 1 ? ' is' : 's are'} missing; open Settings to relocate.`
        : 'Profile imported: settings and date overrides are in place.',
    );
  }

  async function saveOverride(update: OverrideUpdate): Promise<LibrarySnapshot> {
    try {
      const next = await window.artwrapped.saveOverride(update);
      setSnapshot(next);
      await queryClient.invalidateQueries();
      return next;
    } catch (saveError) {
      setError(errorText(saveError));
      throw saveError;
    }
  }

  async function saveOverrides(updates: OverrideUpdate[]): Promise<LibrarySnapshot> {
    try {
      const next = await window.artwrapped.saveOverrides(updates);
      setSnapshot(next);
      await queryClient.invalidateQueries();
      return next;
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
      const nextSnapshot = await window.artwrapped.scan(
        rootPath ? { rootPath } : {},
      );
      const fresh = await window.artwrapped.bootstrap();
      setSnapshot(nextSnapshot);
      setConfig(fresh.config);
      setNetwork(fresh.network);
      setBootstrap(fresh);
      await queryClient.invalidateQueries();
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
          {bootstrap && (
            <button
              type="button"
              className="ghost-button header-settings"
              onClick={() => setSettingsOpen(true)}
            >
              Settings
            </button>
          )}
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

        {updateInfo && (
          <div className="update-banner" role="status">
            <span>
              ArtWrapped <strong>{updateInfo.version}</strong> is available.
            </span>
            <span className="update-banner-actions">
              <button
                type="button"
                className="ghost-button"
                onClick={() => void window.artwrapped.openExternal(updateInfo.url)}
              >
                View release
              </button>
              <button
                type="button"
                className="ghost-button"
                onClick={() => setUpdateInfo(null)}
                aria-label="Dismiss update notice"
              >
                Later
              </button>
            </span>
          </div>
        )}

        {!bootstrap && !error && (
          <div className="loading-state">
            <h2>Loading your library…</h2>
          </div>
        )}

        {bootstrap && !snapshot && (
          <EmptyState onChoose={() => void chooseFolder()} busy={scanning} />
        )}

        {bootstrap && snapshot && config && summary && (
          <>
            <section className="library-head">
              <div>
                <h1 className="library-title">
                  {plural(summary.included, 'piece')} across{' '}
                  {plural(summary.years.length, 'year')}
                </h1>
                <div
                  className="library-path"
                  title={(snapshot.rootPaths ?? []).join('\n')}
                >
                  {snapshot.rootPaths.length > 1
                    ? `${snapshot.rootPaths.length} folders`
                    : snapshot.rootPaths[0]}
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

              {snapshot.warnings?.map((warning) => (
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
                      ] as Array<[LibraryFilter, string]>
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        className={`filter-button${filter === key ? ' is-active' : ''}`}
                        onClick={() => setFilter(key)}
                      >
                        {label}
                        <span className="filter-count">{snapshot.counts[key]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {libraryQuery.isError && (
                <div className="grid-empty">
                  {errorText(libraryQuery.error)}
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() => void libraryQuery.refetch()}
                  >
                    Try again
                  </button>
                </div>
              )}

              {!libraryQuery.isError && libraryTotal === 0 && !libraryQuery.isLoading && (
                <div className="grid-empty">No pieces match this filter.</div>
              )}

              {!libraryQuery.isError && (libraryQuery.isLoading || libraryTotal > 0) && (
                <LibraryGrid
                  items={libraryItems}
                  total={libraryTotal}
                  resetKey={`${filter}-${snapshot.revision}`}
                  hasNextPage={Boolean(libraryQuery.hasNextPage)}
                  isFetchingNextPage={libraryQuery.isFetchingNextPage}
                  fetchNextPage={() => void libraryQuery.fetchNextPage()}
                  imageUrl={(id, variant) => window.artwrapped.imageUrl(id, variant)}
                />
              )}
            </section>
          </>
        )}
      </main>

      {reviewOpen && snapshot && (
        <DateReview
          snapshot={snapshot}
          imageUrl={(id, variant) => window.artwrapped.imageUrl(id, variant)}
          onClose={() => setReviewOpen(false)}
          onSave={saveOverride}
          onSaveMany={saveOverrides}
        />
      )}

      {onboardingMode && config && network && (
        <Onboarding
          mode={onboardingMode}
          config={config}
          snapshot={snapshot}
          busy={onboardingBusy || scanning}
          externalError={error}
          onChooseFolder={chooseFolder}
          onAddFolder={addFolder}
          onFinish={handleOnboardingFinish}
        />
      )}

      {settingsOpen && config && network && (
        <Settings
          config={config}
          snapshot={snapshot}
          network={network}
          onClose={() => setSettingsOpen(false)}
          onRescan={() => void runScan()}
          onRunSetup={runSetupAgain}
          onNetworkChanged={setNetwork}
          onSaved={(nextConfig, nextSnapshot, impact) =>
            void handleSettingsSaved(nextConfig, nextSnapshot, impact)
          }
          onImported={(result) => void handleProfileImported(result)}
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
