import { siteHostname } from '@/shared/url';

interface ConsentPromptProps {
  origin: string;
  disabled: boolean;
  onAnswer: (answer: string) => void;
}

/**
 * The buttons send the same words a user could type or say, so consent works
 * the same way by keyboard, voice or text.
 */
export function ConsentPrompt({ origin, disabled, onAnswer }: ConsentPromptProps) {
  return (
    <section className="confirmation-card" aria-labelledby="consent-heading">
      <h2 id="consent-heading">Use Google Gemini on {siteHostname(origin)}?</h2>
      <p className="prototype-note">
        Sends your question and this page’s text, and sometimes a picture of
        what’s on screen. Form entries are never sent, and emails and phone
        numbers are removed from the text. No picture is taken while a password
        or card number is filled in. You can turn pictures off in settings.
      </p>
      <div className="button-group">
        <button className="button button--primary" type="button" disabled={disabled} onClick={() => onAnswer('Allow once')}>
          Allow once
        </button>
        <button
          className="button button--secondary"
          type="button"
          disabled={disabled}
          onClick={() => onAnswer('Always allow on this site')}
        >
          Always on this site
        </button>
        <button className="button button--secondary" type="button" disabled={disabled} onClick={() => onAnswer('No')}>
          No
        </button>
      </div>
    </section>
  );
}
