import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import {
  buildShow,
  estimateShowSeconds,
  formatDateForPrecision,
  getAvailableYears,
} from '@artwrapped/core';
import {
  builtInThemes,
  canonicalThemeId,
  defaultConfig,
  resolveTheme,
} from '@artwrapped/config';
import { Player, type PlayerSettings } from '@artwrapped/player';
import { imageUrl, loadDemo, type DemoArtwork, type DemoBundle } from './demo';

const REPO_URL = 'https://github.com/tasenjo80/ArtWrapped';
const RELEASES_URL = `${REPO_URL}/releases`;
const LATEST_RELEASE_URL = `${REPO_URL}/releases/latest`;
const PRIVACY_URL = `${REPO_URL}/blob/main/docs/PRIVACY.md`;
const CUSTOMIZATION_URL = `${REPO_URL}/blob/main/docs/CUSTOMIZATION.md`;
const ROADMAP_URL = `${REPO_URL}/blob/main/docs/ROADMAP.md`;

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

type ChapterOption = 'month' | 'quarter' | 'season' | 'none';
type SketchbookOption = 'capture-date' | 'include' | 'exclude';
type YearOption = number | 'latest';

const CHAPTER_OPTIONS: Array<{ value: ChapterOption; label: string }> = [
  { value: 'month', label: 'Month by month' },
  { value: 'quarter', label: 'Quarters' },
  { value: 'season', label: 'Seasons' },
  { value: 'none', label: 'No chapters' },
];

const PIECE_OPTIONS = [
  { value: 8, label: 'Short · 8' },
  { value: 12, label: 'Medium · 12' },
  { value: 0, label: 'Everything' },
];

function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function minutes(totalSeconds: number): string {
  return `${Math.max(1, Math.round(totalSeconds / 60))} min`;
}

function readParams(): {
  theme: string;
  chapters: ChapterOption;
  pieces: number;
  sketchbook: SketchbookOption;
  year: YearOption;
} {
  if (typeof window === 'undefined') {
    return { theme: 'studio-day', chapters: 'month', pieces: 0, sketchbook: 'capture-date', year: 'latest' };
  }
  const params = new URLSearchParams(window.location.search);
  const themeParam = params.get('theme') ?? 'studio-day';
  const canonical = canonicalThemeId(themeParam);
  const theme = builtInThemes[canonical] ? canonical : 'studio-day';
  const chaptersParam = params.get('chapters');
  const chapters: ChapterOption = ['month', 'quarter', 'season', 'none'].includes(chaptersParam ?? '')
    ? (chaptersParam as ChapterOption)
    : 'month';
  const piecesParam = Number(params.get('pieces'));
  const pieces = [8, 12, 0].includes(piecesParam) ? piecesParam : 0;
  const sketchbookParam = params.get('sketchbook');
  const sketchbook: SketchbookOption = ['capture-date', 'include', 'exclude'].includes(sketchbookParam ?? '')
    ? (sketchbookParam as SketchbookOption)
    : 'capture-date';
  const yearParam = params.get('year');
  const year: YearOption =
    yearParam && /^\d{4}$/.test(yearParam) ? Number(yearParam) : 'latest';
  return { theme, chapters, pieces, sketchbook, year };
}

function IconGithub(): ReactNode {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden>
      <path d="M12 .6a11.4 11.4 0 0 0-3.6 22.2c.6.1.8-.3.8-.6v-2.2c-3.2.7-3.9-1.4-3.9-1.4-.5-1.3-1.3-1.7-1.3-1.7-1.1-.8.1-.8.1-.8 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6A11.4 11.4 0 0 0 12 .6Z" />
    </svg>
  );
}

function IconArrow(): ReactNode {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 12h15M13 6l6 6-6 6" />
    </svg>
  );
}

function Stat({ value, label }: { value: string; label: string }): ReactNode {
  return (
    <div className="site-stat">
      <span className="site-stat-value">{value}</span>
      <span className="site-stat-label">{label}</span>
    </div>
  );
}

export default function App(): ReactNode {
  const initial = useMemo(readParams, []);
  const [bundle, setBundle] = useState<DemoBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [themeId, setThemeId] = useState(initial.theme);
  const [chapters, setChapters] = useState<ChapterOption>(initial.chapters);
  const [pieces, setPieces] = useState(initial.pieces);
  const [sketchbook, setSketchbook] = useState<SketchbookOption>(initial.sketchbook);
  const [selectedYear, setSelectedYear] = useState<YearOption>(initial.year);
  const [demoOpen, setDemoOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    loadDemo()
      .then((next) => {
        if (active) setBundle(next);
      })
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : String(loadError));
      });
    return () => {
      active = false;
    };
  }, []);

  const availableYears = useMemo(
    () => (bundle ? getAvailableYears(bundle.artworks) : []),
    [bundle],
  );

  useEffect(() => {
    if (selectedYear !== 'latest' && !availableYears.includes(selectedYear)) {
      setSelectedYear('latest');
    }
  }, [availableYears, selectedYear]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (themeId !== 'studio-day') params.set('theme', themeId);
    if (chapters !== 'month') params.set('chapters', chapters);
    if (pieces !== 0) params.set('pieces', String(pieces));
    if (sketchbook !== 'capture-date') params.set('sketchbook', sketchbook);
    if (selectedYear !== 'latest') params.set('year', String(selectedYear));
    const query = params.toString();
    const url = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    window.history.replaceState(null, '', url);
  }, [themeId, chapters, pieces, sketchbook, selectedYear]);

  useEffect(() => {
    document.body.style.overflow = demoOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [demoOpen]);

  const eligibleArtworks = useMemo(() => {
    if (!bundle) return [];
    return bundle.artworks
      .filter((artwork) => sketchbook !== 'exclude' || !artwork.isCapture)
      .map((artwork) => {
        if (sketchbook !== 'include' || !artwork.isCapture) return artwork;
        const best = artwork.candidates
          .filter((candidate) => candidate.source !== 'exif' && candidate.source !== 'xmp')
          .slice()
          .sort((a, b) => b.confidence - a.confidence)[0];
        if (!best || best.confidence < 0.5) return artwork;
        return {
          ...artwork,
          date: best.date,
          dateSource: best.source,
          dateConfidence: best.confidence,
          datePrecision: best.precision,
        };
      });
  }, [bundle, sketchbook]);

  const show = useMemo(() => {
    if (!bundle) return null;
    return buildShow(eligibleArtworks, {
      year: selectedYear,
      chapters,
      maxPieces: pieces,
      sampling: 'proportional',
      seed: 'site-demo',
      includeUndated: false,
      stats: defaultConfig.scenes.stats,
      compare: true,
      copy: {
        artistName: '',
        showTitle: 'My {{year}} in art',
        intro: '{{count}} pieces. {{drawingDays}} drawing days. Here is the year.',
        outro: 'That was {{year}}. See you next year.',
      },
    });
  }, [bundle, eligibleArtworks, selectedYear, chapters, pieces]);

  const theme = useMemo(() => resolveTheme(themeId), [themeId]);
  const playerSettings = useMemo<PlayerSettings>(() => {
    const playback = defaultConfig.playback;
    return {
      artSeconds: playback.artSeconds,
      statSeconds: playback.statSeconds,
      chapterSeconds: playback.chapterSeconds,
      introSeconds: playback.introSeconds,
      outroSeconds: playback.outroSeconds,
      transition: playback.transition,
      kenBurns: playback.kenBurns,
      speedOptions: playback.speedOptions,
      loop: playback.loop,
      autoplay: true,
      showControls: playback.showControls,
      progress: playback.progress,
      reducedMotion: playback.reducedMotion,
      preloadCount: playback.preload,
    };
  }, []);

  const imageById = useMemo(() => {
    const map = new Map<string, string>();
    for (const artwork of bundle?.artworks ?? []) {
      map.set(artwork.id, imageUrl(artwork));
    }
    return map;
  }, [bundle]);

  const resolveImage = (id: string): string => imageById.get(id) ?? '';

  const sampleTrail = useMemo(() => {
    const candidates = bundle?.artworks
      .filter((artwork) => !artwork.excluded && artwork.candidates.length >= 3)
      .sort((a, b) => b.candidates.length - a.candidates.length);
    return candidates?.[0] ?? bundle?.artworks.find((artwork) => !artwork.excluded) ?? null;
  }, [bundle]);

  const featured =
    show?.artworks.find((artwork) => artwork.id === show.stats.first?.id) ??
    show?.artworks[0] ??
    bundle?.artworks[0] ??
    null;

  const featuredUrl = featured ? imageById.get(featured.id) : undefined;
  const years = availableYears.length > 0 ? availableYears : [2026];
  const displayYear = show?.year ?? years[years.length - 1] ?? 2026;

  function chooseTheme(id: string): void {
    setThemeId(id);
    document.getElementById('demo')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function copyShareLink(): void {
    const copy = async (): Promise<void> => {
      try {
        await navigator.clipboard.writeText(window.location.href);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } catch {
        setCopied(false);
      }
    };
    void copy();
  }

  return (
    <div className="site">
      <header className="site-header">
        <a className="site-brand" href="#top" aria-label="ArtWrapped home">
          <span className="site-brand-mark">AW</span>
          <span>
            <span className="site-brand-name">ArtWrapped</span>
            <span className="site-brand-sub">A yearly art annual</span>
          </span>
        </a>
        <nav className="site-nav" aria-label="Main">
          <a href="#demo">Demo</a>
          <a href="#dating">Dating</a>
          <a href="#themes">Themes</a>
          <a href="#privacy">Privacy</a>
        </nav>
        <div className="site-header-actions">
          <a className="site-icon-link" href={REPO_URL} target="_blank" rel="noreferrer" aria-label="GitHub repository">
            <IconGithub />
          </a>
          <a className="site-small-cta" href={LATEST_RELEASE_URL} target="_blank" rel="noreferrer">
            Download
          </a>
        </div>
      </header>

      <main>
        <section className="hero" id="top">
          {featuredUrl && (
            <div className="hero-backdrop" aria-hidden>
              <img src={featuredUrl} alt="" />
              <div className="hero-backdrop-shade" />
            </div>
          )}
          <div className="hero-inner">
            <div className="hero-copy">
              <div className="hero-issue">
                <span className="sticker">No account</span>
                <span className="site-eyebrow">Studio annual · vol. 01</span>
              </div>
              <h1>
                Your year in art,
                <br />
                <em>without the tagging.</em>
              </h1>
              <p className="hero-lead">
                ArtWrapped reads the dates already inside your drawings — EXIF, filenames,
                folders, file times — then turns the year into a cinematic auto-slideshow.
                Folder in, wrapped out.
              </p>
              <div className="hero-actions">
                <button
                  type="button"
                  className="site-button site-button--primary"
                  onClick={() => setDemoOpen(true)}
                  disabled={!show}
                >
                  Play the demo <IconArrow />
                </button>
                <a className="site-button" href={LATEST_RELEASE_URL} target="_blank" rel="noreferrer">
                  Download for Windows
                </a>
              </div>
              <div className="hero-note">
                Demo runs on generated placeholder art. Your files never leave your computer.
              </div>
            </div>

            <div className="hero-preview" aria-hidden={!show}>
              <div className="hero-preview-glow" />
              <div className="hero-preview-card paper-tape">
                <div className="site-eyebrow">Demo · {displayYear}</div>
                <div className="hero-year">{displayYear}</div>
                <div className="hero-preview-title">{show?.title ?? 'My year in art'}</div>
                <div className="hero-preview-meta">
                  {show?.stats.totalPieces ?? '—'} pieces ·{' '}
                  {show ? minutes(estimateShowSeconds(show.scenes)) : '—'} ·{' '}
                  {show?.stats.drawingDays ?? '—'} drawing days
                </div>
              </div>
              {featuredUrl && (
                <div className="hero-preview-art">
                  <img src={featuredUrl} alt="" />
                </div>
              )}
            </div>
          </div>
          <div className="hero-stats">
            <Stat value={bundle ? String(bundle.summary.included) : '—'} label="Demo pieces" />
            <Stat value={bundle ? String(bundle.summary.captures) : '—'} label="Captured works" />
            <Stat value={bundle ? String(bundle.summary.undated) : '—'} label="Undated" />
            <Stat value={years.length ? String(years.length) : '—'} label="Years replayed" />
          </div>
        </section>

        <section className="site-section demo-section" id="demo">
          <div className="section-heading">
            <div className="site-eyebrow">Try it</div>
            <h2>A wrapped made from the files you already have.</h2>
            <p>
              This is the real player, running on a generated library. Change the chapter
              rhythm, the length, the theme, or how sketchbook photos are treated — the URL
              keeps your choices.
            </p>
          </div>

          <div className="demo-layout">
            <div className="demo-stage">
              {featuredUrl && (
                <img className="demo-stage-art" src={featuredUrl} alt="" aria-hidden />
              )}
              <div className="demo-stage-shade" aria-hidden />
              <div className="demo-stage-card">
                <div className="site-eyebrow">
                  {displayYear} · {show ? `${show.stats.totalPieces} pieces` : 'loading demo'}
                </div>
                <h3>{show?.title ?? 'Loading the demo…'}</h3>
                <div className="demo-stage-meta">
                  {show ? `${minutes(estimateShowSeconds(show.scenes))} · ${chapters === 'none' ? 'no chapters' : `${chapters} chapters`}` : 'One moment'}
                </div>
                <button
                  type="button"
                  className="site-button site-button--primary"
                  onClick={() => setDemoOpen(true)}
                  disabled={!show}
                >
                  Play the demo <IconArrow />
                </button>
                {error && <div className="demo-error">{error}</div>}
              </div>
            </div>

            <aside className="playground" aria-label="Demo settings">
              <div className="playground-head">
                <div className="site-eyebrow">Playground</div>
                <h3>Make it yours</h3>
                <p>These are a few of the settings the app will expose.</p>
              </div>

              <label className="site-field">
                <span>Year</span>
                <select
                  value={selectedYear}
                  onChange={(event) =>
                    setSelectedYear(
                      event.target.value === 'latest' ? 'latest' : Number(event.target.value),
                    )
                  }
                >
                  <option value="latest">Latest</option>
                  {years
                    .slice()
                    .reverse()
                    .map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                </select>
              </label>

              <label className="site-field">
                <span>Chapters</span>
                <select
                  value={chapters}
                  onChange={(event) => setChapters(event.target.value as ChapterOption)}
                >
                  {CHAPTER_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="site-field">
                <span>Length</span>
                <select
                  value={pieces}
                  onChange={(event) => setPieces(Number(event.target.value))}
                >
                  {PIECE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="site-field">
                <span>Sketchbook photos</span>
                <select
                  value={sketchbook}
                  onChange={(event) => setSketchbook(event.target.value as SketchbookOption)}
                >
                  <option value="capture-date">Use capture date</option>
                  <option value="include">Include, use file dates</option>
                  <option value="exclude">Exclude</option>
                </select>
              </label>

              <div className="site-field">
                <span>Theme</span>
                <div className="theme-buttons">
                  {Object.values(builtInThemes).map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      className={`theme-swatch${themeId === entry.id ? ' is-active' : ''}`}
                      style={{
                        '--swatch-bg': entry.colors.bg,
                        '--swatch-fg': entry.colors.fg,
                        '--swatch-accent': entry.colors.accent,
                      } as CSSProperties}
                      onClick={() => setThemeId(entry.id)}
                    >
                      <span className="swatch-dot" />
                      {entry.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="playground-actions">
                <button
                  type="button"
                  className="site-button site-button--primary"
                  onClick={() => setDemoOpen(true)}
                  disabled={!show}
                >
                  Play this version
                </button>
                <button type="button" className="site-text-button" onClick={copyShareLink}>
                  {copied ? 'Link copied' : 'Copy share link'}
                </button>
              </div>
            </aside>
          </div>
        </section>

        <section className="site-section dating-section" id="dating">
          <div className="section-heading section-heading--split">
            <div>
              <div className="site-eyebrow">The hard part</div>
              <h2>The file is the timeline.</h2>
            </div>
            <p>
              Artists rarely tag their work. ArtWrapped builds a date trail from what is
              already there, scores every source, and shows its work. Uncertainty is
              visible — never hidden behind a fake precise date.
            </p>
          </div>

          <div className="dating-grid">
            <div className="source-cards">
              {Object.entries(bundle?.summary.bySource ?? {}).map(([source, count]) => (
                <div className="source-card" key={source}>
                  <div className="source-card-top">
                    <span className={`source-pill source-${source}`}>{sourceLabel(source)}</span>
                    <span className="source-count">{count}</span>
                  </div>
                  <p>{sourceDescription(source)}</p>
                </div>
              ))}
            </div>

            <div className="trail-card">
              <div className="trail-head">
                <div>
                  <div className="site-eyebrow">Date trail</div>
                  <h3>{sampleTrail?.fileName ?? 'A piece from the demo'}</h3>
                </div>
                {sampleTrail && (
                  <div className="trail-result">
                    {sampleTrail.date
                      ? formatDateForPrecision(sampleTrail.date, sampleTrail.datePrecision)
                      : 'Undated'}
                  </div>
                )}
              </div>
              <div className="trail-list">
                {(sampleTrail?.candidates ?? []).map((candidate) => {
                  const chosen =
                    sampleTrail?.date === candidate.date &&
                    sampleTrail.dateSource === candidate.source;
                  return (
                    <div
                      className={`trail-row${chosen ? ' is-chosen' : ''}`}
                      key={`${candidate.source}-${candidate.date}-${candidate.detail ?? ''}`}
                    >
                      <span className={`source-pill source-${candidate.source}`}>
                        {sourceLabel(candidate.source)}
                      </span>
                      <span className="trail-date">
                        {formatDateForPrecision(candidate.date, candidate.precision)}
                      </span>
                      <span className="trail-confidence">{percent(candidate.confidence)}</span>
                      {chosen && <span className="trail-chosen">chosen</span>}
                    </div>
                  );
                })}
              </div>
              <p className="trail-note">
                Confidence, source and precision are all visible. Manual correction and hiding
                pieces are the next milestone; the demo shows the read-only trail.
              </p>
            </div>
          </div>
        </section>

        <section className="site-section themes-section" id="themes">
          <div className="section-heading">
            <div className="site-eyebrow">Make it feel like yours</div>
            <h2>Two starting points. More to come.</h2>
            <p>
              Themes are data, not code — colors, fonts, backdrop, grain, progress style.
              Recipes will bundle a theme with settings and be shareable as a single file.
            </p>
          </div>
          <div className="theme-grid">
            {Object.values(builtInThemes).map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`theme-card${themeId === entry.id ? ' is-active' : ''}`}
                onClick={() => chooseTheme(entry.id)}
              >
                <div
                  className="theme-card-preview"
                  style={{
                    background: entry.colors.bg,
                    color: entry.colors.fg,
                    borderColor: entry.colors.muted,
                  }}
                >
                  <span style={{ color: entry.colors.accent }}>2026 wrapped</span>
                  <strong>My year in art</strong>
                  <span className="theme-card-line" style={{ background: entry.colors.fg }} />
                </div>
                <div className="theme-card-info">
                  <span className="theme-card-name">{entry.name}</span>
                  <span className="theme-card-swatches">
                    {[entry.colors.bg, entry.colors.surface, entry.colors.accent, entry.colors.fg].map(
                      (color) => (
                        <span key={color} style={{ background: color }} />
                      ),
                    )}
                  </span>
                  <span className="theme-card-action">
                    {themeId === entry.id ? 'Selected · playing next time' : 'Preview this theme'}
                  </span>
                </div>
              </button>
            ))}
          </div>
          <div className="site-inline-link">
            Theme/recipe import is planned. Read the{' '}
            <a href={CUSTOMIZATION_URL} target="_blank" rel="noreferrer">
              customisation reference
            </a>
            .
          </div>
        </section>

        <section className="site-section customise-section" id="customise">
          <div className="customise-copy">
            <div className="site-eyebrow">Built to be tuned</div>
            <h2>Simple by default. JSON when you want it.</h2>
            <p>
              The app is driven by a versioned config with a published schema. Chapter rhythm,
              pacing, stats, dating priority, sketchbook policy, themes, audio and more are all
              settings. Start with the wizard; go as deep as you like.
            </p>
            <ul className="site-list">
              <li>Editable source priority and confidence floor</li>
              <li>Per-folder sketchbook policies</li>
              <li>Deterministic shows with seeds</li>
              <li>Theme and recipe files, no executable plugins</li>
            </ul>
            <a className="site-text-link" href={CUSTOMIZATION_URL} target="_blank" rel="noreferrer">
              Read the config reference <IconArrow />
            </a>
          </div>
          <pre className="config-code" aria-label="Example ArtWrapped config">
            <code>{`{
  "show": {
    "chapters": "quarter",
    "maxPieces": 60,
    "seed": "night-owl"
  },
  "photos": {
    "sketchbook": "capture-date"
  },
  "playback": {
    "artSeconds": 4.5,
    "kenBurns": 0.35
  },
  "theme": "paper"
}`}</code>
          </pre>
        </section>

        <section className="site-section privacy-section" id="privacy">
          <div className="section-heading">
            <div className="site-eyebrow">Privacy, honestly</div>
            <h2>Your artwork stays on your machine.</h2>
          </div>
          <div className="privacy-grid">
            <div className="privacy-card">
              <span className="privacy-number">01</span>
              <h3>Read-only, always</h3>
              <p>
                ArtWrapped never edits, moves or uploads your files. The index and thumbnails
                live in the app's own data folder.
              </p>
            </div>
            <div className="privacy-card">
              <span className="privacy-number">02</span>
              <h3>Only two future network calls</h3>
              <p>
                Update checks and anonymous telemetry — both opt-out at setup. The beta ships
                fully offline, before either client exists.
              </p>
            </div>
            <div className="privacy-card">
              <span className="privacy-number">03</span>
              <h3>This demo collects nothing</h3>
              <p>
                No analytics, no trackers, no uploads. The demo is static files and the same
                open-source player as the app.
              </p>
            </div>
          </div>
          <div className="site-inline-link">
            <a href={PRIVACY_URL} target="_blank" rel="noreferrer">
              Read the privacy policy
            </a>{' '}
            ·{' '}
            <a href={ROADMAP_URL} target="_blank" rel="noreferrer">
              See what is next
            </a>
          </div>
        </section>

        <section className="download-section" id="download">
          <div className="download-card">
            <div>
              <div className="site-eyebrow">Windows · v0.1.0</div>
              <h2>ArtWrapped 0.1 is here.</h2>
              <p>
                An unsigned Windows installer and portable ZIP. Expect a SmartScreen warning.
                Pick the demo folder from the repo to try it instantly, or point it at your own
                artwork. Read-only, local, and fully offline.
              </p>
            </div>
            <div className="download-actions">
              <a className="site-button site-button--primary" href={LATEST_RELEASE_URL} target="_blank" rel="noreferrer">
                Download for Windows <IconArrow />
              </a>
              <a className="site-button" href={RELEASES_URL} target="_blank" rel="noreferrer">
                All releases
              </a>
              <button type="button" className="site-button" onClick={() => setDemoOpen(true)} disabled={!show}>
                Play the demo
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="site-brand">
          <span className="site-brand-mark">AW</span>
          <span>
            <span className="site-brand-name">ArtWrapped</span>
            <span className="site-brand-sub">A yearly art annual</span>
          </span>
        </div>
        <div className="footer-copy">
          MIT licensed · local-first ·{' '}
          <a href={REPO_URL} target="_blank" rel="noreferrer">
            GitHub
          </a>{' '}
          · demo art is generated placeholder work
        </div>
      </footer>

      {demoOpen && show && (
        <div className="demo-overlay">
          <Player
            show={show}
            theme={theme}
            settings={playerSettings}
            resolveImage={(id) => resolveImage(id)}
            onExit={() => setDemoOpen(false)}
          />
        </div>
      )}
    </div>
  );
}

function sourceDescription(source: string): string {
  switch (source) {
    case 'exif':
      return 'DateTimeOriginal or CreateDate inside the file.';
    case 'xmp':
      return 'XMP date fields from the editor or camera.';
    case 'filename':
      return 'An explicit date in the filename.';
    case 'folder':
      return 'A year/month folder such as 2026/05.';
    case 'birthtime':
      return 'Filesystem creation time, downgraded when it looks like a copy.';
    case 'mtime':
      return 'Filesystem modified time, treated as weak evidence.';
    case 'manual':
      return 'A date you corrected yourself.';
    default:
      return 'No usable date; kept in an undated bucket.';
  }
}
