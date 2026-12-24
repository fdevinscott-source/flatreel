import './globals.css';
import { PRODUCT_NAME, isDemoMode } from '../lib/config.js';

export const metadata = {
  title: `${PRODUCT_NAME} — Unlimited AI video. One flat price. No credits.`,
  description:
    'Generate AI video for one flat monthly price. No credits, no expiry, no per-render meters. Failed generations never cost you anything.',
};

export default function RootLayout({ children }) {
  const demo = isDemoMode();
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <a className="brand" href="/">
            {PRODUCT_NAME}
          </a>
          <nav>
            <a href="/#how">How it works</a>
            <a href="/#pricing">Pricing</a>
            <a href="/dashboard">Dashboard</a>
            <a href="/login">Log in</a>
            <a className="nav-cta" href="/signup">
              Start creating
            </a>
          </nav>
        </header>
        {demo && (
          <div className="demo-banner">
            DEMO MODE — renders are simulated end-to-end so you can click through the whole
            product. No real generation, no charges.
          </div>
        )}
        <main>{children}</main>
        <footer className="site-footer">
          <p>
            {PRODUCT_NAME} — one flat price, no credits, ever. Unlimited generations run in the
            Relaxed Lane (720p, up to 10s, one render at a time, fair-use pacing). Failed renders
            are always free.
          </p>
          <p className="legal-links">
            <a href="/privacy">Privacy Policy</a>
            <a href="/terms">Terms of Service</a>
          </p>
        </footer>
      </body>
    </html>
  );
}
