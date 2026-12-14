import { useEffect, useState, type ReactNode } from 'react';
import {
  STAT_IDS,
  type LibrarySnapshot,
  type StatId,
} from '@artwrapped/core';
import {
  builtInThemes,
  defaultConfig,
  type AppConfig,
} from '@artwrapped/config';
import type {
  ConfigImpact,
  NetworkActivityEntry,
  NetworkStatus,
  ProfileExportMode,
  ProfileImportResult,
} from '../../shared/ipc';

const PRIVACY_URL =
  'https://github.com/tasenjo80/ArtWrapped/blob/main/docs/PRIVACY.md';

type Section =
  | 'library'
  | 'photos'
  | 'dating'
  | 'show'
  | 'scenes'
  | 'copy'
  | 'playback'
  | 'look'
  | 'privacy'
  | 'advanced';

const SECTIONS: Array<{ id: Section; label: string }> = [
  { id: 'library', label: 'Library' },
  { id: 'photos', label: 'Photos' },
  { id: 'dating', label: 'Dating' },
  { id: 'show', label: 'Show' },
  { id: 'scenes', label: 'Scenes' },
  { id: 'copy', label: 'Copy' },
  { id: 'playback', label: 'Playback' },
  { id: 'look', label: 'Look' },
  { id: 'privacy', label: 'Privacy' },
  { id: 'advanced', label: 'Advanced' },
];

const STAT_LABELS: Record<StatId, string> = {
  totalPieces: 'Piece count',
  drawingDays: 'Drawing days',
  busiestMonth: 'Busiest month',
  busiestDay: 'Busiest day',
  medianGap: 'Median gap',
  longestBreak: 'Longest break',
  canvasShape: 'Canvas shape',
  formatMix: 'Format mix',
  captured: 'Captured count',
};

const DATE_SOURCE_LABELS: Record<string, string> = {
  exif: 'EXIF',
  xmp: 'XMP',
  filename: 'Filename',
  folder: 'Folder',
  birthtime: 'Created',
  mtime: 'Modified',
  manual: 'Manual',
};

function patchAt<T extends object>(value: T, path: string[], next: unknown): T {
  if (path.length === 0) return next as T;
  const key = path[0] as keyof T;
  const child = value[key];
  const updated = patchAt(
    (child && typeof child === 'object' ? child : {}) as object,
    path.slice(1),
    next,
  );
  return { ...value, [key]: updated } as T;
}

function fromLines(value: string): string[] {
  return value
    .split('\n')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function timeLabel(value: string | null): string {
  if (!value) return 'Never';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString();
}

function activityLabel(entry: NetworkActivityEntry): string {
  if (entry.error) return entry.error;
  if (entry.summary) return entry.summary;
  return entry.status ? `HTTP ${entry.status}` : 'Request completed';
}

function Setting({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: ReactNode;
}): ReactNode {
  return (
    <label className="setting">
      <span className="setting-label">{label}</span>
      {children}
      {help && <span className="setting-help">{help}</span>}
    </label>
  );
}

function Toggle({
  label,
  help,
  checked,
  onChange,
}: {
  label: string;
  help?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}): ReactNode {
  return (
    <label className="setting-toggle">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        <strong>{label}</strong>
        {help && <small>{help}</small>}
      </span>
    </label>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}): ReactNode {
  return (
    <Setting label={label}>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </Setting>
  );
}

function TextField({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}): ReactNode {
  return (
    <Setting label={label}>
      <input
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </Setting>
  );
}

function ListField({
  label,
  help,
  value,
  onChange,
}: {
  label: string;
  help?: string;
  value: string[];
  onChange: (value: string[]) => void;
}): ReactNode {
  const serialized = value.join('\n');
  const [text, setText] = useState(serialized);

  useEffect(() => {
    setText((current) => {
      const currentList = fromLines(current);
      const same =
        currentList.length === value.length &&
        currentList.every((entry, index) => entry === value[index]);
      return same ? current : serialized;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized]);

  return (
    <Setting label={label} help={help}>
      <textarea
        rows={4}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          onChange(fromLines(event.target.value));
        }}
        onBlur={() => setText(serialized)}
      />
    </Setting>
  );
}

function TextAreaField({
  label,
  help,
  value,
  onChange,
}: {
  label: string;
  help?: string;
  value: string;
  onChange: (value: string) => void;
}): ReactNode {
  return (
    <Setting label={label} help={help}>
      <textarea
        rows={3}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </Setting>
  );
}

function SelectField<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}): ReactNode {
  return (
    <Setting label={label}>
      <select
        value={String(value)}
        onChange={(event) => {
          const option = options.find(
            (entry) => String(entry.value) === event.target.value,
          );
          if (option) onChange(option.value);
        }}
      >
        {options.map((option) => (
          <option key={String(option.value)} value={String(option.value)}>
            {option.label}
          </option>
        ))}
      </select>
    </Setting>
  );
}

interface SettingsProps {
  config: AppConfig;
  snapshot: LibrarySnapshot | null;
  network: NetworkStatus;
  onClose: () => void;
  onRescan: () => void;
  onRunSetup: () => void;
  onNetworkChanged: (status: NetworkStatus) => void;
  onSaved: (
    config: AppConfig,
    snapshot: LibrarySnapshot | null,
    impact: ConfigImpact,
  ) => void;
  onImported: (result: ProfileImportResult) => void;
}

export function Settings({
  config,
  snapshot,
  network,
  onClose,
  onRescan,
  onRunSetup,
  onNetworkChanged,
  onSaved,
  onImported,
}: SettingsProps): ReactNode {
  const [section, setSection] = useState<Section>('library');
  const [draft, setDraft] = useState<AppConfig>(config);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [networkBusy, setNetworkBusy] = useState(false);
  const [needsScan, setNeedsScan] = useState(false);
  const [advanced, setAdvanced] = useState('');
  const [activity, setActivity] = useState<NetworkActivityEntry[]>([]);

  useEffect(() => {
    setDraft(config);
    setAdvanced(`${JSON.stringify(config, null, 2)}\n`);
  }, [config]);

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

  useEffect(() => {
    if (section !== 'privacy') return;
    let active = true;
    void window.artwrapped
      .getNetworkActivity()
      .then((entries) => {
        if (active) setActivity(entries);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : String(loadError));
        }
      });
    void window.artwrapped
      .getNetworkStatus()
      .then((status) => {
        if (active) onNetworkChanged(status);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [section, onNetworkChanged]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(config);

  function update(path: string[], value: unknown): void {
    setDraft((current) => patchAt(current, path, value));
  }

  async function save(): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await window.artwrapped.saveConfig(draft);
      const nextSnapshot = await window.artwrapped.getSnapshot();
      const nextNetwork = await window.artwrapped.getNetworkStatus();
      setDraft(result.config);
      setAdvanced(`${JSON.stringify(result.config, null, 2)}\n`);
      onSaved(result.config, nextSnapshot, result.impact);
      onNetworkChanged(nextNetwork);
      setNeedsScan(result.impact === 'scan');
      setNotice(
        result.impact === 'scan'
          ? 'Settings saved. Re-scan to apply library, photo or date changes.'
          : 'Settings saved.',
      );
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setBusy(false);
    }
  }

  async function checkNow(): Promise<void> {
    setNetworkBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await window.artwrapped.checkForUpdates();
      if (result.status === 'update' && result.update) {
        setNotice(`ArtWrapped ${result.update.version} is available.`);
      } else if (result.status === 'current') {
        setNotice('ArtWrapped is up to date.');
      } else if (result.status === 'error') {
        setNotice(result.error ?? 'Could not check for updates.');
      } else {
        setNotice('Update check skipped.');
      }
      const nextNetwork = await window.artwrapped.getNetworkStatus();
      onNetworkChanged(nextNetwork);
      setActivity(await window.artwrapped.getNetworkActivity());
    } catch (checkError) {
      setError(
        checkError instanceof Error ? checkError.message : String(checkError),
      );
    } finally {
      setNetworkBusy(false);
    }
  }
  async function addRoot(): Promise<void> {
    setError(null);
    try {
      const next = await window.artwrapped.addRoot();
      if (!next) return;
      setDraft(next);
      const nextSnapshot = await window.artwrapped.getSnapshot();
      onSaved(next, nextSnapshot, 'scan');
      setNeedsScan(true);
      setNotice('Folder added. Save or re-scan to apply it.');
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : String(addError));
    }
  }

  async function exportProfile(mode: ProfileExportMode): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const path = await window.artwrapped.exportProfile(mode);
      if (path) {
        const label =
          mode === 'config' ? 'Config' : mode === 'overrides' ? 'Overrides' : 'Profile';
        setNotice(`${label} exported to ${path}`);
      }
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : String(exportError));
    } finally {
      setBusy(false);
    }
  }

  async function importProfile(): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await window.artwrapped.importProfile();
      if (!result) return;
      setDraft(result.config);
      setAdvanced(`${JSON.stringify(result.config, null, 2)}\n`);
      onImported(result);
      setNeedsScan(true);
      setNotice(
        result.missingRoots.length > 0
          ? `Profile imported. Missing folders: ${result.missingRoots.join(', ')}`
          : 'Profile imported. Re-scan to apply imported library and dating settings.',
      );
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : String(importError));
    } finally {
      setBusy(false);
    }
  }

  function applyAdvanced(): void {
    try {
      const parsed = JSON.parse(advanced) as AppConfig;
      setDraft(parsed);
      setError(null);
      setNotice('JSON applied to the draft. Save to persist it.');
    } catch (jsonError) {
      setError(jsonError instanceof Error ? jsonError.message : String(jsonError));
    }
  }

  function resetDraft(): void {
    const accepted = window.confirm(
      'Reset settings to defaults? Library folders, network choices and date overrides are kept.',
    );
    if (!accepted) return;
    const next: AppConfig = {
      ...defaultConfig,
      library: {
        ...defaultConfig.library,
        roots: draft.library.roots,
      },
      network: draft.network,
    };
    setDraft(next);
    setAdvanced(`${JSON.stringify(next, null, 2)}\n`);
    setError(null);
    setNotice('Defaults loaded into the draft. Save to persist them.');
  }

  return (
    <div className="settings-overlay" role="dialog" aria-modal="true" aria-label="Settings">
      <div className="settings-shell">
        <header className="settings-head">
          <div>
            <h2>Settings</h2>
            <p>Everything the app reads from its config file, without the JSON.</p>
          </div>
          <button type="button" className="ghost-button" onClick={onClose}>
            Close
          </button>
        </header>

        <div className="settings-body">
          <nav className="settings-nav" aria-label="Settings sections">
            {SECTIONS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={section === entry.id ? 'is-active' : ''}
                onClick={() => {
                  setSection(entry.id);
                  if (entry.id === 'advanced') {
                    setAdvanced(`${JSON.stringify(draft, null, 2)}\n`);
                  }
                }}
              >
                {entry.label}
              </button>
            ))}
          </nav>

          <div className="settings-content">
            {section === 'library' && (
              <section className="settings-section">
                <h3>Library</h3>
                <p className="settings-note">
                  {snapshot
                    ? `${snapshot.summary.included} included pieces across ${snapshot.rootPaths.length} folder${snapshot.rootPaths.length === 1 ? '' : 's'}.`
                    : 'No library scanned yet.'}
                </p>

                <div className="settings-roots">
                  {draft.library.roots.map((root) => (
                    <div className="settings-root" key={root.path}>
                      <span title={root.path}>{root.path}</span>
                      <span className="settings-root-actions">
                        <select
                          aria-label={`Sketchbook policy for ${root.path}`}
                          value={root.photos?.sketchbook ?? ''}
                          onChange={(event) => {
                            const value = event.target.value;
                            update(
                              ['library', 'roots'],
                              draft.library.roots.map((entry) =>
                                entry.path === root.path
                                  ? {
                                      ...entry,
                                      photos: value
                                        ? {
                                            ...entry.photos,
                                            sketchbook: value as AppConfig['photos']['sketchbook'],
                                          }
                                        : undefined,
                                    }
                                  : entry,
                              ),
                            );
                          }}
                        >
                          <option value="">Global sketchbook policy</option>
                          <option value="capture-date">Use capture date</option>
                          <option value="include">Include, use file dates</option>
                          <option value="exclude">Exclude</option>
                        </select>
                        <button
                          type="button"
                          className="ghost-button"
                          onClick={() =>
                            update(
                              ['library', 'roots'],
                              draft.library.roots.filter((entry) => entry.path !== root.path),
                            )
                          }
                        >
                          Remove
                        </button>
                      </span>
                    </div>
                  ))}
                  <button type="button" className="ghost-button" onClick={() => void addRoot()}>
                    Add folder
                  </button>
                </div>

                <div className="settings-grid">
                  <ListField
                    label="Include globs"
                    help="One pattern per line. Empty means every supported image."
                    value={draft.library.include}
                    onChange={(value) => update(['library', 'include'], value)}
                  />
                  <ListField
                    label="Exclude globs"
                    help="One pattern per line."
                    value={draft.library.exclude}
                    onChange={(value) => update(['library', 'exclude'], value)}
                  />
                  <NumberField
                    label="Minimum long edge (px)"
                    value={draft.library.minLongEdge}
                    min={1}
                    onChange={(value) => update(['library', 'minLongEdge'], value)}
                  />
                  <NumberField
                    label="Maximum file size (MB)"
                    value={draft.library.maxFileMB}
                    min={1}
                    onChange={(value) => update(['library', 'maxFileMB'], value)}
                  />
                  <SelectField
                    label="Duplicates"
                    value={draft.library.duplicates}
                    options={[
                      { value: 'best', label: 'Keep the best copy' },
                      { value: 'first', label: 'Keep the first path' },
                      { value: 'all', label: 'Keep all duplicates' },
                    ]}
                    onChange={(value) => update(['library', 'duplicates'], value)}
                  />
                  <SelectField
                    label="Screenshots"
                    value={draft.library.screenshots}
                    options={[
                      { value: 'auto', label: 'Exclude screen-like only' },
                      { value: 'exclude', label: 'Exclude all screenshots' },
                      { value: 'include', label: 'Include screenshots' },
                    ]}
                    onChange={(value) => update(['library', 'screenshots'], value)}
                  />
                </div>

                <div className="settings-toggles">
                  <Toggle
                    label="Scan subfolders"
                    checked={draft.library.recursive}
                    onChange={(value) => update(['library', 'recursive'], value)}
                  />
                  <Toggle
                    label="Follow symlinks"
                    checked={draft.library.followSymlinks}
                    onChange={(value) => update(['library', 'followSymlinks'], value)}
                  />
                  <Toggle
                    label="Include hidden files"
                    checked={draft.library.includeHidden}
                    onChange={(value) => update(['library', 'includeHidden'], value)}
                  />
                </div>
              </section>
            )}

            {section === 'photos' && (
              <section className="settings-section">
                <h3>Photos of artwork</h3>
                <p className="settings-note">
                  Decide how camera photos and sketchbook pages enter the timeline.
                </p>
                <div className="settings-grid">
                  <SelectField
                    label="Sketchbook photo policy"
                    value={draft.photos.sketchbook}
                    options={[
                      { value: 'capture-date', label: 'Use capture date' },
                      { value: 'include', label: 'Include, use file dates' },
                      { value: 'exclude', label: 'Exclude' },
                    ]}
                    onChange={(value) => update(['photos', 'sketchbook'], value)}
                  />
                  <ListField
                    label="Folder hints"
                    help="Folder names that suggest photos, one per line."
                    value={draft.photos.folderHints}
                    onChange={(value) => update(['photos', 'folderHints'], value)}
                  />
                </div>
                <div className="settings-toggles">
                  <Toggle
                    label="Detect camera photos"
                    checked={draft.photos.detectCamera}
                    onChange={(value) => update(['photos', 'detectCamera'], value)}
                  />
                  <Toggle
                    label="Include photos in stats"
                    checked={draft.photos.includeInStats}
                    onChange={(value) => update(['photos', 'includeInStats'], value)}
                  />
                </div>
              </section>
            )}

            {section === 'dating' && (
              <section className="settings-section">
                <h3>Dating</h3>
                <p className="settings-note">
                  Date priority is ordered from strongest to weakest. Library date changes need a re-scan.
                </p>
                <div className="settings-priority">
                  {draft.dating.priority.map((source, index) => (
                    <div className="settings-priority-row" key={source}>
                      <span>
                        {index + 1}. {DATE_SOURCE_LABELS[source] ?? source}
                      </span>
                      <span>
                        <button
                          type="button"
                          className="ghost-button"
                          disabled={index === 0}
                          onClick={() => {
                            const next = [...draft.dating.priority];
                            const previous = next[index - 1];
                            const current = next[index];
                            if (previous && current) {
                              next[index - 1] = current;
                              next[index] = previous;
                            }
                            update(['dating', 'priority'], next);
                          }}
                        >
                          Up
                        </button>
                        <button
                          type="button"
                          className="ghost-button"
                          disabled={index === draft.dating.priority.length - 1}
                          onClick={() => {
                            const next = [...draft.dating.priority];
                            const nextSource = next[index + 1];
                            const current = next[index];
                            if (nextSource && current) {
                              next[index + 1] = current;
                              next[index] = nextSource;
                            }
                            update(['dating', 'priority'], next);
                          }}
                        >
                          Down
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
                <div className="settings-grid">
                  <NumberField
                    label="Minimum confidence"
                    value={draft.dating.minConfidence}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(value) => update(['dating', 'minConfidence'], value)}
                  />
                  <SelectField
                    label="Undated pieces"
                    value={draft.dating.unknown}
                    options={[
                      { value: 'show', label: 'Show in the year' },
                      { value: 'hide', label: 'Hide' },
                      { value: 'separate-chapter', label: 'Separate chapter' },
                    ]}
                    onChange={(value) => update(['dating', 'unknown'], value)}
                  />
                  <SelectField
                    label="Time zone"
                    value={draft.dating.timezone}
                    options={[
                      { value: 'local', label: 'Local' },
                      { value: 'exif-offset', label: 'EXIF offset' },
                      { value: 'fixed', label: 'Fixed' },
                    ]}
                    onChange={(value) => update(['dating', 'timezone'], value)}
                  />
                  <TextField
                    label="Fixed time zone"
                    value={draft.dating.fixedTimezone ?? ''}
                    placeholder="Europe/London"
                    onChange={(value) =>
                      update(['dating', 'fixedTimezone'], value || null)
                    }
                  />
                  <NumberField
                    label="Creative year starts in month"
                    value={draft.dating.creativeYearStartMonth}
                    min={1}
                    max={12}
                    onChange={(value) =>
                      update(['dating', 'creativeYearStartMonth'], value)
                    }
                  />
                  <ListField
                    label="Filename date patterns"
                    value={draft.dating.filenamePatterns}
                    onChange={(value) => update(['dating', 'filenamePatterns'], value)}
                  />
                  <ListField
                    label="Folder date patterns"
                    value={draft.dating.folderPatterns}
                    onChange={(value) => update(['dating', 'folderPatterns'], value)}
                  />
                </div>
                <div className="settings-toggles">
                  <Toggle
                    label="Allow future dates"
                    checked={draft.dating.allowFutureDates}
                    onChange={(value) => update(['dating', 'allowFutureDates'], value)}
                  />
                </div>
              </section>
            )}

            {section === 'show' && (
              <section className="settings-section">
                <h3>Show</h3>
                <div className="settings-grid">
                  <SelectField
                    label="Year"
                    value={draft.show.year}
                    options={[
                      { value: 'latest' as const, label: 'Latest year' },
                      ...(snapshot?.years ?? []).map((year) => ({
                        value: year,
                        label: String(year),
                      })),
                    ]}
                    onChange={(value) => update(['show', 'year'], value)}
                  />
                  <SelectField
                    label="Chapters"
                    value={draft.show.chapters}
                    options={[
                      { value: 'month', label: 'Month by month' },
                      { value: 'quarter', label: 'Quarters' },
                      { value: 'season', label: 'Seasons' },
                      { value: 'none', label: 'No chapters' },
                      { value: 'custom', label: 'Custom' },
                    ]}
                    onChange={(value) => update(['show', 'chapters'], value)}
                  />
                  <NumberField
                    label="Maximum pieces"
                    value={draft.show.maxPieces}
                    min={0}
                    onChange={(value) => update(['show', 'maxPieces'], value)}
                  />
                  <SelectField
                    label="Sampling"
                    value={draft.show.sampling}
                    options={[
                      { value: 'proportional', label: 'Proportional' },
                      { value: 'even', label: 'Evenly spaced' },
                      { value: 'random', label: 'Random' },
                      { value: 'first', label: 'First pieces' },
                    ]}
                    onChange={(value) => update(['show', 'sampling'], value)}
                  />
                  <TextField
                    label="Seed"
                    value={String(draft.show.seed)}
                    onChange={(value) =>
                      update(
                        ['show', 'seed'],
                        value === 'auto' || Number.isNaN(Number(value))
                          ? value
                          : Number(value),
                      )
                    }
                  />
                  <SelectField
                    label="Order"
                    value={draft.show.order}
                    options={[
                      { value: 'chronological', label: 'Chronological' },
                      { value: 'shuffle', label: 'Shuffle' },
                    ]}
                    onChange={(value) => update(['show', 'order'], value)}
                  />
                </div>
                <div className="settings-toggles">
                  <Toggle
                    label="Include undated pieces"
                    checked={draft.show.includeUndated}
                    onChange={(value) => update(['show', 'includeUndated'], value)}
                  />
                  <Toggle
                    label="Include captured pieces"
                    checked={draft.show.includeCaptured}
                    onChange={(value) => update(['show', 'includeCaptured'], value)}
                  />
                </div>
              </section>
            )}

            {section === 'scenes' && (
              <section className="settings-section">
                <h3>Scenes</h3>
                <div className="settings-toggles">
                  <Toggle
                    label="Intro"
                    checked={draft.scenes.intro}
                    onChange={(value) => update(['scenes', 'intro'], value)}
                  />
                  <Toggle
                    label="Chapter openers"
                    checked={draft.scenes.chapter}
                    onChange={(value) => update(['scenes', 'chapter'], value)}
                  />
                  <Toggle
                    label="First-to-last compare"
                    checked={draft.scenes.compare}
                    onChange={(value) => update(['scenes', 'compare'], value)}
                  />
                  <Toggle
                    label="Outro"
                    checked={draft.scenes.outro}
                    onChange={(value) => update(['scenes', 'outro'], value)}
                  />
                </div>
                <h4>Stats</h4>
                <div className="settings-stats">
                  {STAT_IDS.map((id) => (
                    <label key={id} className="settings-check">
                      <input
                        type="checkbox"
                        checked={draft.scenes.stats.includes(id)}
                        onChange={(event) => {
                          const next = event.target.checked
                            ? [...draft.scenes.stats, id]
                            : draft.scenes.stats.filter((entry) => entry !== id);
                          update(
                            ['scenes', 'stats'],
                            next.filter(
                              (entry, index) => next.indexOf(entry) === index,
                            ),
                          );
                        }}
                      />
                      {STAT_LABELS[id]}
                    </label>
                  ))}
                </div>
              </section>
            )}

            {section === 'copy' && (
              <section className="settings-section">
                <h3>Copy</h3>
                <div className="settings-grid">
                  <TextField
                    label="Artist name"
                    value={draft.copy.artistName}
                    onChange={(value) => update(['copy', 'artistName'], value)}
                  />
                  <TextField
                    label="Show title"
                    value={draft.copy.showTitle}
                    onChange={(value) => update(['copy', 'showTitle'], value)}
                  />
                  <TextField
                    label="Locale"
                    value={draft.copy.locale}
                    onChange={(value) => update(['copy', 'locale'], value)}
                  />
                  <TextField
                    label="Date format"
                    value={draft.copy.dateFormat}
                    onChange={(value) => update(['copy', 'dateFormat'], value)}
                  />
                  <TextAreaField
                    label="Intro copy"
                    value={draft.copy.intro}
                    onChange={(value) => update(['copy', 'intro'], value)}
                  />
                  <TextAreaField
                    label="Outro copy"
                    value={draft.copy.outro}
                    onChange={(value) => update(['copy', 'outro'], value)}
                  />
                </div>
              </section>
            )}

            {section === 'playback' && (
              <section className="settings-section">
                <h3>Playback</h3>
                <div className="settings-grid">
                  <NumberField label="Art seconds" value={draft.playback.artSeconds} min={1} max={30} step={0.5} onChange={(value) => update(['playback', 'artSeconds'], value)} />
                  <NumberField label="Stat seconds" value={draft.playback.statSeconds} min={1} max={30} step={0.5} onChange={(value) => update(['playback', 'statSeconds'], value)} />
                  <NumberField label="Chapter seconds" value={draft.playback.chapterSeconds} min={1} max={30} step={0.5} onChange={(value) => update(['playback', 'chapterSeconds'], value)} />
                  <NumberField label="Intro seconds" value={draft.playback.introSeconds} min={1} max={30} step={0.5} onChange={(value) => update(['playback', 'introSeconds'], value)} />
                  <NumberField label="Outro seconds" value={draft.playback.outroSeconds} min={1} max={30} step={0.5} onChange={(value) => update(['playback', 'outroSeconds'], value)} />
                  <SelectField
                    label="Transition"
                    value={draft.playback.transition}
                    options={[
                      { value: 'fade', label: 'Fade' },
                      { value: 'cut', label: 'Cut' },
                      { value: 'slide', label: 'Slide' },
                      { value: 'zoom', label: 'Zoom' },
                    ]}
                    onChange={(value) => update(['playback', 'transition'], value)}
                  />
                  <NumberField label="Ken Burns" value={draft.playback.kenBurns} min={0} max={1} step={0.05} onChange={(value) => update(['playback', 'kenBurns'], value)} />
                  <NumberField label="Preload scenes" value={draft.playback.preload} min={1} max={5} onChange={(value) => update(['playback', 'preload'], value)} />
                  <ListField
                    label="Speed options"
                    value={draft.playback.speedOptions.map(String)}
                    onChange={(value) =>
                      update(
                        ['playback', 'speedOptions'],
                        value.map(Number).filter((entry) => entry > 0),
                      )
                    }
                  />
                  <SelectField
                    label="Progress"
                    value={draft.playback.progress}
                    options={[
                      { value: 'dots', label: 'Dots' },
                      { value: 'bar', label: 'Bar' },
                      { value: 'none', label: 'None' },
                    ]}
                    onChange={(value) => update(['playback', 'progress'], value)}
                  />
                  <SelectField
                    label="Reduced motion"
                    value={draft.playback.reducedMotion}
                    options={[
                      { value: 'auto', label: 'Follow system' },
                      { value: 'on', label: 'On' },
                      { value: 'off', label: 'Off' },
                    ]}
                    onChange={(value) => update(['playback', 'reducedMotion'], value)}
                  />
                </div>
                <div className="settings-toggles">
                  <Toggle label="Loop" checked={draft.playback.loop} onChange={(value) => update(['playback', 'loop'], value)} />
                  <Toggle label="Autoplay" checked={draft.playback.autoplay} onChange={(value) => update(['playback', 'autoplay'], value)} />
                  <Toggle label="Show controls" checked={draft.playback.showControls} onChange={(value) => update(['playback', 'showControls'], value)} />
                </div>
              </section>
            )}

            {section === 'look' && (
              <section className="settings-section">
                <h3>Look</h3>
                <div className="settings-grid">
                  <SelectField
                    label="Theme"
                    value={typeof draft.theme === 'string' ? draft.theme : draft.theme.id}
                    options={Object.values(builtInThemes).map((theme) => ({
                      value: theme.id,
                      label: theme.name,
                    }))}
                    onChange={(value) => update(['theme'], value)}
                  />
                </div>
                <p className="settings-note">
                  Themes are data. Export a profile to carry this theme with the rest of the
                  settings; a visual theme editor follows later.
                </p>
                <p className="settings-note">
                  Audio is not active in this build. Update controls live in Privacy.
                </p>
              </section>
            )}

            {section === 'privacy' && (
              <section className="settings-section">
                <h3>Privacy</h3>
                <p className="settings-note">
                  Update checks are the only network feature in this release. They ask
                  GitHub whether a newer version exists. No artwork, file paths, usage
                  data or install ID is sent.
                </p>

                <div className="settings-toggles">
                  <Toggle
                    label="Check for updates"
                    help="At most once a day. Nothing is downloaded or installed automatically."
                    checked={draft.network.checkForUpdates}
                    onChange={(value) =>
                      update(['network', 'checkForUpdates'], value)
                    }
                  />
                  <Toggle
                    label="Offline mode"
                    help="Hard-disables every network request. The app stays fully usable."
                    checked={draft.network.offlineMode}
                    onChange={(value) => update(['network', 'offlineMode'], value)}
                  />
                </div>

                <div className="settings-grid">
                  <SelectField
                    label="Update channel"
                    value={draft.network.updateChannel}
                    options={[
                      { value: 'stable', label: 'Stable releases' },
                      { value: 'beta', label: 'Include prereleases' },
                    ]}
                    onChange={(value) => update(['network', 'updateChannel'], value)}
                  />
                  <Setting label="Last check">
                    <span className="settings-readonly">
                      {timeLabel(network.lastUpdateCheckAt)}
                    </span>
                  </Setting>
                </div>

                <div className="settings-actions">
                  <button
                    type="button"
                    className="ghost-button"
                    disabled={
                      networkBusy ||
                      busy ||
                      dirty ||
                      config.network.offlineMode ||
                      !config.network.checkForUpdates
                    }
                    onClick={() => void checkNow()}
                  >
                    {networkBusy ? 'Checking…' : 'Check now'}
                  </button>
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() => void window.artwrapped.openExternal(PRIVACY_URL)}
                  >
                    Privacy policy
                  </button>
                  <button type="button" className="ghost-button" onClick={onRunSetup}>
                    Run setup again
                  </button>
                </div>
                {dirty && (
                  <p className="settings-note">Save changes before checking.</p>
                )}

                <h4>Network activity</h4>
                <p className="settings-note">
                  The last 50 requests, stored locally. Only outbound update checks
                  appear in this release.
                </p>
                {activity.length === 0 ? (
                  <div className="network-empty">No network requests yet.</div>
                ) : (
                  <div className="network-activity">
                    {activity.map((entry, index) => (
                      <div
                        className="network-entry"
                        key={`${entry.at}-${entry.url}-${index}`}
                      >
                        <div className="network-entry-head">
                          <span>{timeLabel(entry.at)}</span>
                          <span>{entry.method}</span>
                          <span>{entry.status ?? '—'}</span>
                          <span>{entry.durationMs} ms</span>
                        </div>
                        <div className="network-entry-url" title={entry.url}>
                          {entry.url}
                        </div>
                        <div
                          className={`network-entry-summary${entry.error ? ' is-error' : ''}`}
                        >
                          {activityLabel(entry)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <p className="settings-note">
                  Anonymous telemetry is deferred to v1.0 and is not built into this
                  release.
                </p>
              </section>
            )}

            {section === 'advanced' && (
              <section className="settings-section">
                <h3>Advanced</h3>
                <p className="settings-note">
                  Edit the full config JSON directly. Invalid JSON is rejected before it reaches
                  disk.
                </p>
                <textarea
                  className="settings-json"
                  rows={22}
                  value={advanced}
                  onChange={(event) => setAdvanced(event.target.value)}
                  spellCheck={false}
                />
                <div className="settings-actions">
                  <button type="button" className="ghost-button" onClick={applyAdvanced}>
                    Apply JSON to draft
                  </button>
                  <button
                    type="button"
                    className="ghost-button"
                    disabled={busy || dirty}
                    onClick={() => void exportProfile('profile')}
                  >
                    Export profile
                  </button>
                  <button
                    type="button"
                    className="ghost-button"
                    disabled={busy || dirty}
                    onClick={() => void exportProfile('config')}
                  >
                    Config only
                  </button>
                  <button
                    type="button"
                    className="ghost-button"
                    disabled={busy || dirty}
                    onClick={() => void exportProfile('overrides')}
                  >
                    Overrides only
                  </button>
                  <button
                    type="button"
                    className="ghost-button"
                    disabled={busy}
                    onClick={() => void importProfile()}
                  >
                    Import profile
                  </button>
                </div>
                {dirty && <p className="settings-note">Save changes before exporting.</p>}
              </section>
            )}
          </div>
        </div>

        <footer className="settings-footer">
          <span className="settings-status">
            {error ? error : notice ?? (dirty ? 'Unsaved changes' : 'All changes saved')}
          </span>
          <span className="settings-footer-actions">
            {needsScan && !dirty && (
              <button
                type="button"
                className="ghost-button"
                onClick={() => {
                  onClose();
                  onRescan();
                }}
              >
                Re-scan now
              </button>
            )}
            <button type="button" className="ghost-button" onClick={resetDraft}>
              Reset
            </button>
            <button type="button" className="ghost-button" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="primary-button"
              onClick={() => void save()}
              disabled={busy || !dirty}
            >
              {busy ? 'Saving…' : 'Save settings'}
            </button>
          </span>
        </footer>
      </div>
    </div>
  );
}
