import type { ProposedAction } from '../types';

interface ActionConfirmationProps {
  action: ProposedAction;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ActionConfirmation({
  action,
  onCancel,
  onConfirm,
}: ActionConfirmationProps) {
  return (
    <section
      className="confirmation-card"
      aria-labelledby="confirmation-heading"
    >
      <h2 id="confirmation-heading">Confirm proposed action</h2>
      <dl>
        <div>
          <dt>Action</dt>
          <dd>{action.summary}</dd>
        </div>
        <div>
          <dt>Target</dt>
          <dd>{action.targetDescription}</dd>
        </div>
      </dl>
      <p className="prototype-note">
        Browser actions arrive in the next update. Confirming checks that the
        target is still on the page but does not change the page.
      </p>
      <div className="button-group">
        <button className="button button--primary" type="button" onClick={onConfirm}>
          Confirm
        </button>
        <button className="button button--secondary" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}
