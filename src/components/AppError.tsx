import { Component, type ReactNode } from 'react';
import { translateNow } from '../i18n/dictionary';

export class AppError extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state: { crashed: boolean } = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(translateNow('Wave could not draw this screen:'), error);
  }

  render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <div className="app-crash" role="alert">
        <span className="app-crash-mark" aria-hidden="true">
          <svg viewBox="0 0 40 42" fill="none" aria-hidden="true">
            <path
              d="M4 7C7 7 7 23 12 23C17 23 17 7 20 7C23 7 23 23 28 23C33 23 33 7 36 7"
              transform="translate(0 14)"
              stroke="currentColor"
              strokeWidth="3.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M16 3l8 8m0-8-8 8"
              stroke="currentColor"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          </svg>
        </span>
        <h1>{translateNow('We couldn’t open this screen')}</h1>
        <p>
          {translateNow(
            'Try again or return to Home. Reloading does not delete your library, but playback may stop.',
          )}
        </p>
        <div className="app-crash-actions">
          <button className="primary-button" onClick={() => location.reload()}>
            {translateNow('Reload')}
          </button>
          <button
            className="tonal-button"
            onClick={() => {
              this.setState({ crashed: false });
            }}
          >
            {translateNow('Try this screen again')}
          </button>
          <a className="app-crash-home" href={import.meta.env.BASE_URL}>
            {translateNow('Return to Home')}
          </a>
        </div>
      </div>
    );
  }
}
