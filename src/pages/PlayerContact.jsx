import { useState } from 'react';
import { Link } from 'react-router-dom';
import styles from './PlayerLegal.module.css';

export default function PlayerContact() {
  const [submitted, setSubmitted] = useState(false);
  const [formData, setFormData] = useState({ name: '', email: '', subject: 'Bug Report', message: '' });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.email || !formData.message) return;
    setSubmitted(true);
  };

  return (
    <div className={styles.container}>
      <div className={styles.content}>
        <div className={styles.badge}>
          <span>📱</span> T-Player Support & Contact
        </div>

        <h1>Contact Us — T-Player Support</h1>
        <p className={styles.lastUpdated}>
          Official Support Channel for <strong>T-Player</strong> &bull; Package: <code>in.tshortner.t_player</code>
        </p>

        {/* Tab Navigation for Player Legal */}
        <div className={styles.tabNav}>
          <Link to="/player/privacy" className={styles.tabLink}>
            🔒 Privacy Policy
          </Link>
          <Link to="/player/terms" className={styles.tabLink}>
            📜 Terms of Service
          </Link>
          <Link to="/player/contact" className={`${styles.tabLink} ${styles.activeTab}`}>
            ✉️ Contact Us
          </Link>
        </div>

        <section>
          <h2>Direct Contact Channels</h2>
          <p>
            Have a question, feedback, or need help troubleshooting T-Player? Our developer support team is here to assist you:
          </p>

          <div className={styles.contactGrid}>
            <div className={styles.contactCard}>
              <h3>📧 App Support Email</h3>
              <p>For technical help, bug reports, and features:</p>
              <a href="mailto:support@tshortner.in">support@tshortner.in</a>
            </div>

            <div className={styles.contactCard}>
              <h3>🔒 Privacy Officer</h3>
              <p>For data privacy and permissions questions:</p>
              <a href="mailto:privacy@tshortner.in">privacy@tshortner.in</a>
            </div>

            <div className={styles.contactCard}>
              <h3>💬 Telegram Community</h3>
              <p>For instant updates and community help:</p>
              <a href="https://t.me/tshortner_bot" target="_blank" rel="noopener noreferrer">
                @tshortner_bot
              </a>
            </div>

            <div className={styles.contactCard}>
              <h3>⏱️ Response Time</h3>
              <p>Support operating hours:</p>
              <span className={styles.responseTime}>
                Within 24 - 48 Hours
              </span>
            </div>
          </div>
        </section>

        {/* Interactive Feedback / Bug Report Box */}
        <section>
          <h2>Send Developer a Message</h2>
          {submitted ? (
            <div className={`${styles.highlightBox} ${styles.feedbackSuccessBox}`}>
              <p>
                ✅ Thank you for contacting T-Player support! Your message has been received. Our team will review your report shortly.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className={styles.feedbackForm}>
              <div className={styles.feedbackRow}>
                <div className={styles.feedbackField}>
                  <label>
                    Your Name (Optional)
                  </label>
                  <input
                    className={styles.feedbackInput}
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="E.g. Dev"
                  />
                </div>
                <div className={styles.feedbackField}>
                  <label>
                    Email Address *
                  </label>
                  <input
                    className={styles.feedbackInput}
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="yourname@gmail.com"
                  />
                </div>
              </div>

              <div className={styles.feedbackField}>
                <label>
                  Subject
                </label>
                <select
                  className={styles.feedbackSelect}
                  value={formData.subject}
                  onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                >
                  <option value="Bug Report">🐛 Bug Report / Crash</option>
                  <option value="Feature Request">💡 Feature Request / Improvement</option>
                  <option value="Format Support">🎬 New File Format Support</option>
                  <option value="Privacy Question">🔒 Privacy / Permissions Question</option>
                  <option value="Other">💬 General Inquiry</option>
                </select>
              </div>

              <div className={styles.feedbackField}>
                <label>
                  Message Description *
                </label>
                <textarea
                  className={styles.feedbackTextarea}
                  required
                  rows={4}
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  placeholder="Describe your issue or feedback in detail (e.g. phone model, video format)..."
                />
              </div>

              <button type="submit" className={styles.feedbackSubmit}>
                Send Message &rarr;
              </button>
            </form>
          )}
        </section>

        {/* Frequently Asked Questions */}
        <section>
          <h2>Frequently Asked Questions</h2>
          <div className={styles.faqBlock}>
            <h3 className={styles.faqQuestion}>
              Q: Why does T-Player need Storage & Media permissions?
            </h3>
            <p>
              T-Player is an on-device player. It needs media permissions solely to scan and list videos, photos, and music saved on your phone storage so you can watch them without uploading anything.
            </p>

            <h3 className={styles.faqQuestion}>
              Q: Does T-Player upload my private photos or videos?
            </h3>
            <p>
              <strong>Never.</strong> T-Player operates completely offline for local media. Your personal files never leave your device.
            </p>

            <h3 className={styles.faqQuestion}>
              Q: How do I stream a Terabox or web video URL?
            </h3>
            <p>
              Simply open the &ldquo;Stream URL&rdquo; tab at the bottom, enter your direct video or stream URL, and tap &ldquo;Open / Load&rdquo;.
            </p>
          </div>
        </section>

        <Link to="/" className={styles.backHome}>
          &larr; Back to TShortner Home
        </Link>
      </div>
    </div>
  );
}
