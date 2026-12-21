import { useState, useEffect, useCallback } from 'react';
import styles from './DashboardGateModals.module.css';

export function normalizeTelegramUsername(raw) {
  let v = String(raw || '').trim();
  if (!v) return '';
  if (v.startsWith('@')) v = v.slice(1);
  v = v.replace(/\s+/g, '');
  if (!/^[a-zA-Z0-9_]{3,32}$/.test(v)) return '';
  return v;
}

export default function DashboardGateModals({
  needsTelegram,
  telegramUsername,
  onSaveTelegram,
  showMonetizationPaused,
  onDismissMonetizationPaused,
}) {
  const [input, setInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const showPausedModal = !needsTelegram && !!showMonetizationPaused;
  const anyModalOpen = !!needsTelegram || showPausedModal;

  useEffect(() => {
    if (!anyModalOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [anyModalOpen]);

  const handleSubmit = useCallback(async (e) => {
    e.preventDefault();
    const normalized = normalizeTelegramUsername(input);
    if (!normalized) {
      setError('Enter a valid Telegram username (3-32 characters; @ is optional).');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSaveTelegram(normalized);
    } catch (err) {
      setError(err?.message || 'Unable to save. Please try again.');
    } finally {
      setSaving(false);
    }
  }, [input, onSaveTelegram]);

  if (!anyModalOpen) return null;

  return (
    <div className={styles.backdrop} role="presentation">
      <div className={styles.stack}>
        {needsTelegram ? (
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="tg-username-title"
          >
            <div className={styles.modalHeader}>
              <span className={styles.icon} aria-hidden>
                ✈️
              </span>
              <h2 id="tg-username-title">Telegram Username Required</h2>
            </div>
            <p className={styles.lead}>
              To continue, please provide your <strong>Telegram username</strong>. This is a
              one-time setup and will be linked to your account for support and updates.
            </p>
            {telegramUsername ? (
              <p className={styles.savedHint}>
                Saved: <strong>@{telegramUsername}</strong>
              </p>
            ) : null}
            <form onSubmit={handleSubmit} className={styles.form}>
              <label htmlFor="tgUsernameInput">Telegram username</label>
              <div className={styles.inputRow}>
                <span className={styles.at}>@</span>
                <input
                  id="tgUsernameInput"
                  type="text"
                  autoComplete="off"
                  placeholder="your_username"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={saving}
                  required
                />
              </div>
              {error ? <p className={styles.err}>{error}</p> : null}
              <button type="submit" className={styles.primaryBtn} disabled={saving}>
                {saving ? 'Saving…' : 'Save & Continue'}
              </button>
              <p className={styles.note}>
                This step is required. Dashboard access will be enabled after you save.
              </p>
            </form>
          </div>
        ) : showPausedModal ? (
          <div
            className={`${styles.modal} ${styles.noticeModal} ${styles.pausedModal}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="monetization-paused-title"
          >
            <div className={styles.noticeHeader}>
              <span className={styles.noticeIcon} aria-hidden>
                ⚠️
              </span>
              <h3 id="monetization-paused-title">Monetization Paused</h3>
            </div>
            <div className={styles.noticeBlock}>
              <p className={styles.noticeText}>
                तुम्हारा monetization pause हुआ है। अभी आपका traffic direct original link पर भेजा जा रहा है।
              </p>
              <p className={styles.noticeText}>
                अधिक जानकारी के लिए Telegram पर{' '}
                <a
                  href="https://t.me/tshortner_team"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  @tshortner_team
                </a>{' '}
                से connect करें।
              </p>
            </div>
            <div className={styles.pausedActions}>
              <a
                href="https://t.me/tshortner_team"
                target="_blank"
                rel="noopener noreferrer"
                className={styles.tgConnectBtn}
              >
                ✈️ @tshortner_team से Telegram पर Connect करें
              </a>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={onDismissMonetizationPaused}
              >
                ठीक है / Close
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
