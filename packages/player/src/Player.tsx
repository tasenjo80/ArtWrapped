import {
  AnimatePresence,
  motion,
  type Transition,
  type Variants,
} from 'framer-motion';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { ArtScene, CompareScene, Scene, Show } from '@artwrapped/core';

export interface PlayerTheme {
  colors: {
    bg: string;
    surface: string;
    fg: string;
    muted: string;
    accent: string;
  };
  fonts: {
    display: string;
    body: string;
    mono?: string;
  };
  backdrop: {
    mode: 'blur' | 'solid' | 'gradient' | 'none';
    blur: number;
    dim: number;
  };
  artwork: {
    fit: 'contain' | 'cover';
    radius: number;
    shadow: number;
  };
  effects: {
    grain: number;
    vignette: number;
  };
  progress: 'dots' | 'bar' | 'none';
}

export interface PlayerSettings {
  artSeconds: number;
  statSeconds: number;
  chapterSeconds: number;
  introSeconds: number;
  outroSeconds: number;
  transition: 'fade' | 'cut' | 'slide' | 'zoom';
  kenBurns: number;
  speedOptions: number[];
  loop: boolean;
  autoplay: boolean;
  showControls: boolean;
  progress: 'dots' | 'bar' | 'none';
  reducedMotion: 'auto' | 'on' | 'off';
  preloadCount: number;
}

export interface PlayerProps {
  show: Show;
  theme: PlayerTheme;
  settings: PlayerSettings;
  resolveImage: (artworkId: string, variant: 'full' | 'thumb') => string;
  onExit?: () => void;
  initialSceneIndex?: number;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function minutesLabel(totalSeconds: number): string {
  const minutes = Math.max(1, Math.round(totalSeconds / 60));
  return `${minutes} min`;
}

function sceneDuration(scene: Scene, settings: PlayerSettings): number {
  switch (scene.kind) {
    case 'art':
      return settings.artSeconds;
    case 'stat':
      return settings.statSeconds;
    case 'chapter':
      return settings.chapterSeconds;
    case 'intro':
      return settings.introSeconds;
    case 'compare':
      return settings.artSeconds + 1;
    case 'outro':
      return settings.outroSeconds;
    default:
      return 4;
  }
}

const fadeTransition: Transition = { duration: 0.55, ease: [0.22, 1, 0.36, 1] };
const cutTransition: Transition = { duration: 0.01 };

function variantsFor(transition: PlayerSettings['transition']): Variants {
  switch (transition) {
    case 'cut':
      return {
        initial: { opacity: 1 },
        animate: { opacity: 1 },
        exit: { opacity: 1 },
      };
    case 'slide':
      return {
        initial: { opacity: 0, x: 48 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: -32 },
      };
    case 'zoom':
      return {
        initial: { opacity: 0, scale: 0.97 },
        animate: { opacity: 1, scale: 1 },
        exit: { opacity: 0, scale: 1.015 },
      };
    case 'fade':
    default:
      return {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
      };
  }
}

function Icon({
  name,
  size = 18,
}: {
  name: 'play' | 'pause' | 'next' | 'prev' | 'full' | 'exit' | 'replay';
  size?: number;
}): ReactNode {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (name) {
    case 'play':
      return (
        <svg {...common} fill="currentColor" stroke="none">
          <path d="M8 5.5v13l11-6.5-11-6.5Z" />
        </svg>
      );
    case 'pause':
      return (
        <svg {...common} fill="currentColor" stroke="none">
          <rect x="6.5" y="5" width="4" height="14" rx="1" />
          <rect x="13.5" y="5" width="4" height="14" rx="1" />
        </svg>
      );
    case 'next':
      return (
        <svg {...common}>
          <path d="M6 5.5 15 12 6 18.5v-13Z" fill="currentColor" stroke="none" />
          <path d="M18 5v14" />
        </svg>
      );
    case 'prev':
      return (
        <svg {...common}>
          <path d="M18 5.5 9 12l9 6.5v-13Z" fill="currentColor" stroke="none" />
          <path d="M6 5v14" />
        </svg>
      );
    case 'full':
      return (
        <svg {...common}>
          <path d="M8 4H4v4M16 4h4v4M20 16v4h-4M4 16v4h4" />
        </svg>
      );
    case 'exit':
      return (
        <svg {...common}>
          <path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6" />
        </svg>
      );
    case 'replay':
      return (
        <svg {...common}>
          <path d="M4 12a8 8 0 1 0 2.6-5.9" />
          <path d="M4 4v4h4" />
        </svg>
      );
    default:
      return null;
  }
}

function Artwork({
  src,
  alt,
  variant = 'full',
  kenBurns,
  duration,
  seed,
  playing,
  playbackRate,
}: {
  src: string;
  alt: string;
  variant?: 'full' | 'thumb';
  kenBurns: number;
  duration: number;
  seed: string;
  playing: boolean;
  playbackRate: number;
}): ReactNode {
  const ref = useRef<HTMLImageElement>(null);
  const animationRef = useRef<Animation | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    if (kenBurns <= 0) {
      animationRef.current?.cancel();
      animationRef.current = null;
      element.style.transform = '';
      return;
    }

    const hash = hashString(seed);
    const direction = hash % 2 === 0 ? 1 : -1;
    const x = ((hash >> 3) % 7 - 3) * 3;
    const y = ((hash >> 7) % 7 - 3) * 3;
    const scale = 1 + 0.06 + kenBurns * 0.08;

    const animation = element.animate(
      [
        { transform: 'scale(1.015) translate3d(0, 0, 0)' },
        {
          transform: `scale(${scale}) translate3d(${x * direction}px, ${y * direction}px, 0)`,
        },
      ],
      {
        duration: Math.max(1000, duration * 1000),
        easing: 'linear',
        fill: 'both',
      },
    );
    animation.playbackRate = playbackRate;
    if (!playing) animation.pause();
    animationRef.current = animation;

    return () => {
      animation.cancel();
      animationRef.current = null;
    };
    // Intentionally not depending on playing/playbackRate: those must adjust the
    // existing animation instead of restarting the zoom.
  }, [kenBurns, duration, seed]);

  useEffect(() => {
    const animation = animationRef.current;
    if (!animation) return;
    animation.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    const animation = animationRef.current;
    if (!animation) return;
    if (playing) animation.play();
    else animation.pause();
  }, [playing]);

  return (
    <img
      ref={ref}
      className={`aw-artwork aw-artwork--${variant}`}
      src={src}
      alt={alt}
      draggable={false}
      onError={(event) => {
        event.currentTarget.style.visibility = 'hidden';
      }}
    />
  );
}

function Caption({ scene }: { scene: ArtScene }): ReactNode {
  return (
    <div className="aw-caption">
      <span className="aw-caption-date">{scene.dateLabel}</span>
      {scene.dateKind === 'captured' && <span className="aw-chip">captured</span>}
      {scene.dateKind === 'scanned' && <span className="aw-chip">scanned</span>}
      <span className="aw-caption-count">
        {scene.index} / {scene.total}
      </span>
    </div>
  );
}

function ArtSlide({
  scene,
  image,
  kenBurns,
  duration,
  playing,
  playbackRate,
}: {
  scene: ArtScene;
  image: string;
  kenBurns: number;
  duration: number;
  playing: boolean;
  playbackRate: number;
}): ReactNode {
  return (
    <div className="aw-art-slide">
      <div className="aw-art-frame">
        <Artwork
          src={image}
          alt=""
          kenBurns={kenBurns}
          duration={duration}
          seed={scene.artworkId}
          playing={playing}
          playbackRate={playbackRate}
        />
      </div>
      <Caption scene={scene} />
    </div>
  );
}

function CompareSlide({
  scene,
  left,
  right,
  kenBurns,
  duration,
  leftAlt,
  rightAlt,
  playing,
  playbackRate,
}: {
  scene: CompareScene;
  left: string;
  right: string;
  kenBurns: number;
  duration: number;
  leftAlt: string;
  rightAlt: string;
  playing: boolean;
  playbackRate: number;
}): ReactNode {
  return (
    <div className="aw-compare">
      <div className="aw-compare-heading">{scene.title}</div>
      <div className="aw-compare-grid">
        <div className="aw-compare-side">
          <div className="aw-compare-frame">
            <Artwork
              src={left}
              alt={leftAlt}
              kenBurns={kenBurns * 0.5}
              duration={duration}
              seed={scene.leftId}
              playing={playing}
              playbackRate={playbackRate}
            />
          </div>
          <div className="aw-compare-label">{scene.leftLabel}</div>
        </div>
        <div className="aw-compare-arrow" aria-hidden>
          →
        </div>
        <div className="aw-compare-side">
          <div className="aw-compare-frame">
            <Artwork
              src={right}
              alt={rightAlt}
              kenBurns={kenBurns * 0.5}
              duration={duration}
              seed={scene.rightId}
              playing={playing}
              playbackRate={playbackRate}
            />
          </div>
          <div className="aw-compare-label">{scene.rightLabel}</div>
        </div>
      </div>
    </div>
  );
}

function IntroSlide({
  scene,
}: {
  scene: Extract<Scene, { kind: 'intro' }>;
}): ReactNode {
  return (
    <div className="aw-center-card aw-intro">
      <div className="aw-eyebrow">{scene.artistName || 'Your year in art'}</div>
      <div className="aw-year">{scene.year}</div>
      <h1 className="aw-display">{scene.title}</h1>
      <p className="aw-intro-text">{scene.introText}</p>
      <div className="aw-meta-row">
        <span>{scene.count} pieces</span>
        <span className="aw-dot" />
        <span>{scene.drawingDays} drawing days</span>
        <span className="aw-dot" />
        <span>{scene.dateRange}</span>
      </div>
    </div>
  );
}

function ChapterSlide({
  scene,
  index,
  total,
}: {
  scene: Extract<Scene, { kind: 'chapter' }>;
  index: number;
  total: number;
}): ReactNode {
  return (
    <div className="aw-center-card aw-chapter">
      <div className="aw-eyebrow">
        Chapter {index} / {total}
      </div>
      <h2 className="aw-chapter-title">{scene.label}</h2>
      <div className="aw-meta-row">
        <span>{scene.count} pieces</span>
      </div>
    </div>
  );
}

function StatSlide({
  scene,
}: {
  scene: Extract<Scene, { kind: 'stat' }>;
}): ReactNode {
  return (
    <div className="aw-center-card aw-stat">
      <div className="aw-eyebrow">{scene.card.eyebrow}</div>
      <div className="aw-stat-value">{scene.card.value}</div>
      {scene.card.detail && <div className="aw-stat-detail">{scene.card.detail}</div>}
    </div>
  );
}

function OutroSlide({
  scene,
  seconds,
  artistName,
  onReplay,
  onExit,
}: {
  scene: Extract<Scene, { kind: 'outro' }>;
  seconds: number;
  artistName: string;
  onReplay: () => void;
  onExit?: () => void;
}): ReactNode {
  return (
    <div className="aw-center-card aw-outro">
      <div className="aw-eyebrow">{artistName || 'Your year in art'}</div>
      <h2 className="aw-outro-title">{scene.year} wrapped</h2>
      <p className="aw-outro-text">{scene.outroText}</p>
      <div className="aw-meta-row">
        <span>{scene.count} pieces</span>
        <span className="aw-dot" />
        <span>{scene.drawingDays} drawing days</span>
        <span className="aw-dot" />
        <span>{minutesLabel(seconds)} of art</span>
      </div>
      <div className="aw-end-actions">
        <button type="button" className="aw-button aw-button--primary" onClick={onReplay}>
          <Icon name="replay" /> Watch again
        </button>
        {onExit && (
          <button type="button" className="aw-button" onClick={onExit}>
            Back to library
          </button>
        )}
      </div>
    </div>
  );
}

export function Player({
  show,
  theme,
  settings,
  resolveImage,
  onExit,
  initialSceneIndex = 0,
}: PlayerProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(
    Math.min(Math.max(0, initialSceneIndex), Math.max(0, show.scenes.length - 1)),
  );
  const [playing, setPlaying] = useState(settings.autoplay);
  const [speedIndex, setSpeedIndex] = useState(() => {
    const one = settings.speedOptions.findIndex((value) => value === 1);
    return one === -1 ? 0 : one;
  });
  const [controlsVisible, setControlsVisible] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scene = show.scenes[index];
  const artworkById = useMemo(
    () => new Map(show.artworks.map((artwork) => [artwork.id, artwork])),
    [show.artworks],
  );
  const speed = settings.speedOptions[speedIndex] ?? 1;
  const baseSceneSeconds = scene ? sceneDuration(scene, settings) : 0;
  const sceneSeconds = baseSceneSeconds / speed;

  const reducedMotion = useMemo(() => {
    if (settings.reducedMotion === 'on') return true;
    if (settings.reducedMotion === 'off') return false;
    return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, [settings.reducedMotion]);

  const transition = settings.transition === 'cut' ? cutTransition : fadeTransition;
  const sceneVariants = variantsFor(settings.transition);

  const totalSeconds = useMemo(
    () =>
      show.scenes.reduce((sum, entry) => sum + sceneDuration(entry, settings) / speed, 0),
    [show.scenes, settings, speed],
  );

  const goNext = useCallback(() => {
    setIndex((current) => {
      if (current >= show.scenes.length - 1) {
        if (settings.loop) return 0;
        setPlaying(false);
        return current;
      }
      return current + 1;
    });
  }, [show.scenes.length, settings.loop]);

  const goPrev = useCallback(() => {
    setIndex((current) => Math.max(0, current - 1));
  }, []);

  const restart = useCallback(() => {
    setIndex(0);
    setPlaying(true);
  }, []);

  const wakeControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (playing) {
      hideTimer.current = setTimeout(() => setControlsVisible(false), 2600);
    }
  }, [playing]);

  useEffect(() => {
    wakeControls();
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [wakeControls, index]);

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!playing || !scene) return;
    const timer = setTimeout(goNext, sceneSeconds * 1000);
    return () => clearTimeout(timer);
  }, [playing, scene, sceneSeconds, goNext, index]);

  useEffect(() => {
    if (!playing) return;
    const upcoming = show.scenes
      .slice(index + 1, index + settings.preloadCount + 1)
      .filter((entry): entry is ArtScene | CompareScene => entry.kind === 'art' || entry.kind === 'compare')
      .flatMap((entry) =>
        entry.kind === 'art'
          ? [entry.artworkId]
          : [entry.leftId, entry.rightId],
      );
    for (const id of upcoming) {
      const image = new Image();
      image.src = resolveImage(id, 'full');
    }
  }, [index, playing, settings.preloadCount, show.scenes, resolveImage]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        event.preventDefault();
        setPlaying((value) => !value);
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        goNext();
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        goPrev();
      } else if (event.code === 'KeyR') {
        event.preventDefault();
        restart();
      } else if (event.code === 'KeyF') {
        event.preventDefault();
        void toggleFullscreen();
      } else if (event.code === 'Escape' && !document.fullscreenElement) {
        onExit?.();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  async function toggleFullscreen(): Promise<void> {
    if (!document.fullscreenElement) {
      await rootRef.current?.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  }

  const themeStyle = {
    '--aw-bg': theme.colors.bg,
    '--aw-surface': theme.colors.surface,
    '--aw-fg': theme.colors.fg,
    '--aw-muted': theme.colors.muted,
    '--aw-accent': theme.colors.accent,
    '--aw-font-display': theme.fonts.display,
    '--aw-font-body': theme.fonts.body,
    '--aw-font-mono': theme.fonts.mono ?? '"DM Mono", monospace',
    '--aw-art-radius': `${theme.artwork.radius}px`,
    '--aw-art-fit': theme.artwork.fit,
    '--aw-art-shadow': `0 32px 90px rgba(0, 0, 0, ${theme.artwork.shadow})`,
    '--aw-vignette': theme.effects.vignette,
    '--aw-grain': theme.effects.grain,
    '--aw-backdrop-blur': `${theme.backdrop.blur}px`,
    '--aw-backdrop-dim': theme.backdrop.dim,
  } as CSSProperties;

  if (!scene) {
    return (
      <div className="aw-player" style={themeStyle}>
        <div className="aw-center-card">
          <div className="aw-eyebrow">Nothing to show</div>
          <h2 className="aw-display">No scenes yet</h2>
        </div>
      </div>
    );
  }

  const backdropId =
    scene.kind === 'art'
      ? scene.artworkId
      : scene.kind === 'compare'
        ? scene.leftId
        : show.artworks[0]?.id;
  const backdrop = backdropId ? resolveImage(backdropId, 'thumb') : null;

  let content: ReactNode;
  switch (scene.kind) {
    case 'intro':
      content = <IntroSlide scene={scene} />;
      break;
    case 'chapter': {
      const chapters = show.scenes.filter((entry) => entry.kind === 'chapter');
      const chapterIndex = chapters.findIndex(
        (entry) => entry.kind === 'chapter' && entry.id === scene.id,
      );
      content = (
        <ChapterSlide scene={scene} index={chapterIndex + 1} total={chapters.length} />
      );
      break;
    }
    case 'art':
      content = (
        <ArtSlide
          scene={scene}
          image={resolveImage(scene.artworkId, 'full')}
          kenBurns={reducedMotion ? 0 : settings.kenBurns}
          duration={baseSceneSeconds}
          playing={playing}
          playbackRate={speed}
        />
      );
      break;
    case 'stat':
      content = <StatSlide scene={scene} />;
      break;
    case 'compare': {
      const left = artworkById.get(scene.leftId);
      const right = artworkById.get(scene.rightId);
      content = (
        <CompareSlide
          scene={scene}
          left={resolveImage(scene.leftId, 'full')}
          right={resolveImage(scene.rightId, 'full')}
          leftAlt={left?.fileName ?? ''}
          rightAlt={right?.fileName ?? ''}
          kenBurns={reducedMotion ? 0 : settings.kenBurns}
          duration={baseSceneSeconds}
          playing={playing}
          playbackRate={speed}
        />
      );
      break;
    }
    case 'outro':
      content = (
        <OutroSlide
          scene={scene}
          seconds={totalSeconds}
          artistName={show.artistName}
          onReplay={restart}
          onExit={onExit}
        />
      );
      break;
    default:
      content = null;
  }

  const showDots =
    settings.progress === 'dots' && show.scenes.length <= 30 && show.scenes.length > 0;

  return (
    <div
      ref={rootRef}
      className={`aw-player${!controlsVisible && playing ? ' is-idle' : ''}`}
      style={themeStyle}
      onMouseMove={wakeControls}
      onMouseDown={() => {
        setPlaying((value) => !value);
        wakeControls();
      }}
    >
      {theme.backdrop.mode !== 'none' && backdrop && (
        <div className={`aw-backdrop aw-backdrop--${theme.backdrop.mode}`} aria-hidden>
          <img src={backdrop} alt="" className="aw-backdrop-image" draggable={false} />
          <div className="aw-backdrop-dim" />
        </div>
      )}
      <div className="aw-vignette" aria-hidden />
      <div className="aw-grain" aria-hidden />

      <main className="aw-stage">
        <AnimatePresence mode="wait" initial={false}>
          <motion.section
            key={index}
            className="aw-scene"
            variants={sceneVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={transition}
            aria-live="polite"
          >
            {content}
          </motion.section>
        </AnimatePresence>
      </main>

      {settings.showControls && (
        <div
          className={`aw-controls${!controlsVisible && playing ? ' is-hidden' : ''}`}
          onMouseDown={(event) => event.stopPropagation()}
          onMouseMove={(event) => event.stopPropagation()}
        >
          {settings.progress !== 'none' && (
            <div className="aw-progress">
              {showDots ? (
                <div className="aw-dots" role="tablist" aria-label="Scenes">
                  {show.scenes.map((entry, dotIndex) => (
                    <button
                      key={`${entry.kind}-${dotIndex}`}
                      type="button"
                      role="tab"
                      aria-selected={dotIndex === index}
                      aria-label={`Scene ${dotIndex + 1}`}
                      className={`aw-dot-button${dotIndex === index ? ' is-active' : ''}${dotIndex < index ? ' is-past' : ''}`}
                      onClick={() => setIndex(dotIndex)}
                    />
                  ))}
                </div>
              ) : (
                <div className="aw-progress-track">
                  <div
                    className="aw-progress-fill"
                    style={{ width: `${((index + 1) / show.scenes.length) * 100}%` }}
                  />
                </div>
              )}
            </div>
          )}

          <div className="aw-control-row">
            <div className="aw-control-group">
              {onExit && (
                <button type="button" className="aw-icon-button" onClick={onExit} aria-label="Back to library">
                  <Icon name="exit" />
                </button>
              )}
              <span className="aw-control-title">{show.title}</span>
            </div>

            <div className="aw-transport">
              <button type="button" className="aw-icon-button" onClick={goPrev} aria-label="Previous scene">
                <Icon name="prev" />
              </button>
              <button
                type="button"
                className="aw-icon-button aw-play-button"
                onClick={() => setPlaying((value) => !value)}
                aria-label={playing ? 'Pause' : 'Play'}
              >
                <Icon name={playing ? 'pause' : 'play'} size={20} />
              </button>
              <button type="button" className="aw-icon-button" onClick={goNext} aria-label="Next scene">
                <Icon name="next" />
              </button>
            </div>

            <div className="aw-control-group aw-control-group--right">
              <span className="aw-scene-count">
                {index + 1} / {show.scenes.length}
              </span>
              <button
                type="button"
                className="aw-text-button"
                onClick={() =>
                  setSpeedIndex((value) => (value + 1) % settings.speedOptions.length)
                }
                aria-label="Playback speed"
              >
                {speed}×
              </button>
              <button
                type="button"
                className="aw-icon-button"
                onClick={() => void toggleFullscreen()}
                aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              >
                <Icon name="full" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
