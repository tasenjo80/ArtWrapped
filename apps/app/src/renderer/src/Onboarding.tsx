import { useEffect, useState, type ReactNode } from 'react';
import {
  builtInThemes,
  type AppConfig,
  type DeepPartial,
} from '@artwrapped/config';
import type { LibrarySnapshot } from '@artwrapped/core';
import type { NetworkOnboardingChoice } from '../../shared/network';

const PRIVACY_URL =
  'https://github.com/tasenjo80/ArtWrapped/blob/main/docs/PRIVACY.md';

const STEPS = ['Welcome', 'Library', 'Your show', 'Updates'];

interface OnboardingProps {
  mode: 'wizard' | 'consent';
  config: AppConfig;
  snapshot: LibrarySnapshot | null;
  busy: boolean;
  externalError?: string | null;
  onChooseFolder: () => Promise<void>;
  onAddFolder: () => Promise<void>;
  onFinish: (
    patch: DeepPartial<AppConfig>,
    choice: NetworkOnboardingChoice,
  ) => Promise<void>;
}

export function Onboarding({
  mode,
  config,
  snapshot,
  busy,
  externalError,
  onChooseFolder,
  onAddFolder,
  onFinish,
}: OnboardingProps): ReactNode {
  const [step, setStep] = useState(mode === 'consent' ? 3 : 0);
  const [checkForUpdates, setCheckForUpdates] = useState(
    config.network.checkForUpdates,
  );
  const [sketchbook, setSketchbook] = useState(config.photos.sketchbook);
  const [theme, setTheme] = useState(
    typeof config.theme === 'string' ? config.theme : config.theme.id,
  );
  const [artistName, setArtistName] = useState(config.copy.artistName);
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  async function finish(): Promise<void> {
    setFinishing(true);
    setError(null);
    try {
      const themeValue =
        typeof config.theme !== 'string' && theme === config.theme.id
          ? config.theme
          : theme;
      await onFinish(
        {
          photos: { sketchbook },
          theme: themeValue,
          copy: { artistName },
        },
        { checkForUpdates },
      );
    } catch (finishError) {
      setError(
        finishError instanceof Error ? finishError.message : String(finishError),
      );
    } finally {
      setFinishing(false);
    }
  }

  const disabled = busy || finishing;

  if (mode === 'consent') {
    return (
      <div className="onboarding-overlay" role="dialog" aria-modal="true" aria-label="Network choice">
        <div className="onboarding-shell onboarding-shell--consent">
          <header className="onboarding-head">
            <div>
              <div className="onboarding-kicker">One choice</div>
              <h2>Before ArtWrapped checks online</h2>
            </div>
          </header>
          <div className="onboarding-body">
            <p className="onboarding-lede">
              ArtWrapped is local-first. It only needs the internet for one optional
              thing: checking whether a newer version exists.
            </p>
            <UpdateChoice
              checked={checkForUpdates}
              disabled={disabled}
              onChange={setCheckForUpdates}
            />
            <div className="onboarding-note">
              Nothing is sent until you choose. ArtWrapped does not send usage data
              in this release. Updates are never downloaded or installed silently.
            </div>
            <button
              type="button"
              className="onboarding-link"
              onClick={() => void window.artwrapped.openExternal(PRIVACY_URL)}
            >
              Read the privacy policy
            </button>
            {error && <div className="onboarding-error">{error}</div>}
            {!error && externalError && (
              <div className="onboarding-error">{externalError}</div>
            )}
          </div>
          <footer className="onboarding-actions">
            <button
              type="button"
              className="primary-button"
              disabled={disabled}
              onClick={() => void finish()}
            >
              {finishing ? 'Saving…' : 'Done'}
            </button>
          </footer>
        </div>
      </div>
    );
  }

  return (
    <div className="onboarding-overlay" role="dialog" aria-modal="true" aria-label="Set up ArtWrapped">
      <div className="onboarding-shell">
        <header className="onboarding-head">
          <div>
            <div className="onboarding-kicker">Setup</div>
            <h2>{STEPS[step]}</h2>
          </div>
          {step < 3 && (
            <button
              type="button"
              className="ghost-button"
              disabled={disabled}
              onClick={() => setStep(3)}
            >
              Skip setup
            </button>
          )}
        </header>

        <div className="onboarding-progress" aria-label="Setup progress">
          {STEPS.map((label, index) => (
            <span
              key={label}
              className={`onboarding-dot${index === step ? ' is-active' : ''}${index < step ? ' is-done' : ''}`}
              title={label}
            />
          ))}
        </div>

        <div className="onboarding-body">
          {step === 0 && (
            <>
              <p className="onboarding-lede">
                Your year in art, without the tagging. Point ArtWrapped at the folder
                where your drawings live; it reads the dates already in your files
                and turns the year into a show.
              </p>
              <div className="onboarding-points">
                <div>
                  <strong>Local-first</strong>
                  <span>Your files are read, never changed. Nothing is uploaded.</span>
                </div>
                <div>
                  <strong>Dating with evidence</strong>
                  <span>EXIF, filenames, folders and file times, with confidence shown.</span>
                </div>
                <div>
                  <strong>Yours to tune</strong>
                  <span>Chapters, pacing, stats, themes and a full settings surface.</span>
                </div>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <p className="onboarding-lede">
                Choose the folder where your art lives. You can add another folder
                later. If your sketchbook photos are elsewhere, that is fine too.
              </p>
              <div className="onboarding-roots">
                {config.library.roots.length === 0 ? (
                  <div className="onboarding-empty">No folder chosen yet.</div>
                ) : (
                  config.library.roots.map((root) => (
                    <div className="onboarding-root" key={root.path}>
                      <span title={root.path}>{root.path}</span>
                    </div>
                  ))
                )}
                <button
                  type="button"
                  className="ghost-button"
                  disabled={disabled}
                  onClick={() =>
                    void (config.library.roots.length === 0
                      ? onChooseFolder()
                      : onAddFolder())
                  }
                >
                  {config.library.roots.length === 0
                    ? 'Choose folder'
                    : 'Add another folder'}
                </button>
              </div>
              {snapshot && (
                <div className="onboarding-note">
                  {snapshot.summary.included} included pieces across{' '}
                  {snapshot.rootPaths.length} folder
                  {snapshot.rootPaths.length === 1 ? '' : 's'}.
                </div>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <p className="onboarding-lede">
                A few choices that shape the first show. Everything can change later
                in Settings.
              </p>
              <div className="onboarding-form">
                <label className="field">
                  <span>Sketchbook photos</span>
                  <select
                    value={sketchbook}
                    disabled={disabled}
                    onChange={(event) =>
                      setSketchbook(
                        event.target.value as AppConfig['photos']['sketchbook'],
                      )
                    }
                  >
                    <option value="capture-date">Use capture date</option>
                    <option value="include">Include, use file dates</option>
                    <option value="exclude">Exclude</option>
                  </select>
                </label>
                <label className="field">
                  <span>Theme</span>
                  <select
                    value={theme}
                    disabled={disabled}
                    onChange={(event) => setTheme(event.target.value)}
                  >
                    {Object.values(builtInThemes).map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                      </option>
                    ))}
                    {typeof config.theme !== 'string' &&
                      !Object.values(builtInThemes).some(
                        (entry) => entry.id === theme,
                      ) && (
                        <option value={config.theme.id}>
                          {config.theme.name}
                        </option>
                      )}
                  </select>
                </label>
                <label className="field">
                  <span>Artist name (optional)</span>
                  <input
                    value={artistName}
                    placeholder="Your name"
                    disabled={disabled}
                    onChange={(event) => setArtistName(event.target.value)}
                  />
                </label>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <p className="onboarding-lede">
                ArtWrapped is local-first. It only needs the internet for one optional
                thing: checking whether a newer version exists.
              </p>
              <UpdateChoice
                checked={checkForUpdates}
                disabled={disabled}
                onChange={setCheckForUpdates}
              />
              <div className="onboarding-note">
                Nothing is sent until you finish. ArtWrapped does not send usage data
                in this release. Updates are never downloaded or installed silently.
              </div>
              <button
                type="button"
                className="onboarding-link"
                onClick={() => void window.artwrapped.openExternal(PRIVACY_URL)}
              >
                Read the privacy policy
              </button>
            </>
          )}

          {error && <div className="onboarding-error">{error}</div>}
          {!error && externalError && (
            <div className="onboarding-error">{externalError}</div>
          )}
        </div>

        <footer className="onboarding-actions">
          <span className="onboarding-actions-start">
            {step > 0 && (
              <button
                type="button"
                className="ghost-button"
                disabled={disabled}
                onClick={() => setStep((value) => Math.max(0, value - 1))}
              >
                Back
              </button>
            )}
          </span>
          <span className="onboarding-actions-end">
            {step < 3 ? (
              <button
                type="button"
                className="primary-button"
                disabled={disabled}
                onClick={() => setStep((value) => Math.min(3, value + 1))}
              >
                Continue
              </button>
            ) : (
              <button
                type="button"
                className="primary-button"
                disabled={disabled}
                onClick={() => void finish()}
              >
                {finishing ? 'Finishing…' : 'Finish setup'}
              </button>
            )}
          </span>
        </footer>
      </div>
    </div>
  );
}

function UpdateChoice({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}): ReactNode {
  return (
    <label className="onboarding-choice">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        <strong>Check for updates</strong>
        <small>
          Ask GitHub once a day whether a newer ArtWrapped release exists. No
          install ID, artwork data or usage data is sent.
        </small>
      </span>
    </label>
  );
}
