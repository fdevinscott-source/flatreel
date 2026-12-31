import { PRODUCT_NAME } from '../../lib/config.js';
import { studioBuyHref, studioLinksLive } from '../../lib/studio-links.js';

export const metadata = {
  title: `${PRODUCT_NAME} Ad Studio — Your ads, made for you. Every month.`,
  description:
    'Short vertical video ads for your business — made from your photos, written around your offers, delivered ready to post. $499 setup, then Starter $299/month for 12 ads, Growth $499/month for 24, Scale $599/month for 30. First ad free.',
};

const SAMPLE_MAILTO =
  'mailto:support@flatreel.app?subject=' +
  encodeURIComponent('Ad Studio — free sample');

export default function Studio() {
  const linksLive = studioLinksLive();
  return (
    <>
      <div className="hero">
        <div className="hero-shade" aria-hidden="true" />
        <div className="hero-inner">
          <h1>Your ads, made for you. Every month.</h1>
          <p className="sub">
            Short vertical video ads for your business — made from your photos, written
            around your offers, delivered ready to post. No filming. No editing software.
            No hours lost.
          </p>
          <div className="cta-row">
            <a className="btn" href={SAMPLE_MAILTO}>
              Get your first ad free
            </a>
          </div>
          <p className="pain">
            $499 setup, then pick your pace: Starter $299/month · 12 ads — Growth $499/month · 24 ads — Scale $599/month · 30 ads · Cancel anytime
          </p>
        </div>
      </div>

      <section className="block" id="proof">
        <h2>Proof</h2>
        <p className="lede">
          Every ad below was produced on {PRODUCT_NAME}, start to finish. Yours will be
          too.
        </p>
        <div className="proof-grid">
          <figure className="proof-card">
            <video
              controls
              preload="none"
              playsInline
              poster="/api/gallery/regina-beach.jpg"
              aria-label="Regina beach-walk ad made with FlatReel"
            >
              <source src="/api/gallery/regina-beach.mp4" type="video/mp4" />
            </video>
            <figcaption>
              <div className="proof-tags">
                <span className="proof-tag">Made on {PRODUCT_NAME}</span>
                <span className="proof-tag">Veo 3.1 Lite</span>
              </div>
              <h3>Regina beach-walk ad</h3>
            </figcaption>
          </figure>
          <figure className="proof-card">
            <video
              className="portrait"
              controls
              preload="none"
              playsInline
              poster="/api/gallery/gym-flex.jpg"
              aria-label="Gym ad with spoken line made with FlatReel"
            >
              <source src="/api/gallery/gym-flex.mp4" type="video/mp4" />
            </video>
            <figcaption>
              <div className="proof-tags">
                <span className="proof-tag">Made on {PRODUCT_NAME}</span>
                <span className="proof-tag">Wan 2.5</span>
              </div>
              <h3>Gym ad with spoken line</h3>
            </figcaption>
          </figure>
          <figure className="proof-card">
            <video
              className="portrait"
              controls
              preload="none"
              playsInline
              poster="/api/studio-media/enodare-puzzle-tee.jpg"
              aria-label="Enodare Wear puzzle-tee ad made with FlatReel from one product photo"
            >
              <source src="/api/studio-media/enodare-puzzle-tee.mp4" type="video/mp4" />
            </video>
            <figcaption>
              <div className="proof-tags">
                <span className="proof-tag">Made on {PRODUCT_NAME}</span>
                <span className="proof-tag">Wan 2.5</span>
              </div>
              <h3>Enodare Wear puzzle-tee ad — from one product photo</h3>
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="block" id="how">
        <h2>How it works</h2>
        <div className="cards">
          <div className="card">
            <h3>1. Send photos.</h3>
            <p>
              Your products, your work, your place — phone photos are fine.
            </p>
          </div>
          <div className="card">
            <h3>2. Approve the words.</h3>
            <p>
              Every claim and script gets your written OK before we make anything.
            </p>
          </div>
          <div className="card">
            <h3>3. Get your ads.</h3>
            <p>
              Your tier&rsquo;s vertical videos every month with captions, ready to post
              — or we post them for you when you connect your pages.
            </p>
          </div>
        </div>
      </section>

      <section className="block" id="what">
        <h2>What you get</h2>
        <div className="price-card">
          <ul>
            <li>
              Vertical video ads every month (9:16, up to 10 seconds — built for
              Facebook, Instagram, TikTok, Shorts) — 12 on Starter, 24 on Growth, 30
              on Scale
            </li>
            <li>Captions written for every ad</li>
            <li>Delivered clean — no AI stamp burned in. Disclosure is your call; we show you exactly where each platform&rsquo;s AI label switch is</li>
            <li>Full ownership — yours for organic and paid use, forever</li>
            <li>
              Setup covers your brand kit, offer library, and approved claims file;
              first batch inside 3 business days
            </li>
            <li>
              Revisions: 3 rounds per ad in month one, 1 round after; a round is one
              consolidated list; extra rounds $50
            </li>
            <li>
              Batches run 3–5 business days; unused ads don&rsquo;t roll over — we plan
              the month together
            </li>
          </ul>
          <a
            className="btn"
            href={studioBuyHref('setup', 'Ad Studio — setup ($499)')}
          >
            Start — $499 setup
          </a>{' '}
          <a
            className="btn secondary"
            href={studioBuyHref('monthly', 'Ad Studio — monthly ($299/month)')}
          >
            Subscribe — $299/month
          </a>
          {!linksLive && (
            <p className="fineprint">
              Online checkout is being connected — these buttons email us at
              support@flatreel.app and we&rsquo;ll set you up personally.
            </p>
          )}
        </div>
      </section>

      <section className="block" id="pricing">
        <h2>Pick your pace</h2>
        <p className="lede">
          Every tier starts with the same $499 setup — brand kit, offer library, and
          your approved claims file — and the same terms: prepaid monthly, no
          contract, cancel anytime.
        </p>
        <div className="cards">
          <div className="card">
            <h3>Starter — $299/month</h3>
            <p>
              12 vertical video ads a month. For a business posting a few times a
              week.
            </p>
            <a
              className="btn"
              href={studioBuyHref('setup', 'Ad Studio — setup ($499)')}
            >
              Start — $499 setup
            </a>{' '}
            <a
              className="btn secondary"
              href={studioBuyHref('monthly', 'Ad Studio — monthly ($299/month)')}
            >
              Subscribe — $299/month
            </a>
          </div>
          <div className="card">
            <h3>Growth — $499/month</h3>
            <p>
              24 vertical video ads a month. For a business with more than one offer,
              location, or service to rotate.
            </p>
            <a
              className="btn"
              href={studioBuyHref('setup', 'Ad Studio — setup ($499)')}
            >
              Start — $499 setup
            </a>{' '}
            <a
              className="btn secondary"
              href={studioBuyHref('growth', 'Ad Studio — Growth ($499/month)')}
            >
              Subscribe — $499/month
            </a>
          </div>
          <div className="card">
            <h3>Scale — $599/month</h3>
            <p>
              30 vertical video ads a month. For a business posting near-daily across
              services or locations.
            </p>
            <a
              className="btn"
              href={studioBuyHref('setup', 'Ad Studio — setup ($499)')}
            >
              Start — $499 setup
            </a>{' '}
            <a
              className="btn secondary"
              href={studioBuyHref('scale', 'Ad Studio — Scale ($599/month)')}
            >
              Subscribe — $599/month
            </a>
          </div>
        </div>
        <p className="lede">
          Need more this month? Existing clients can add an Extra Pack — 6 more ads
          for $149.
        </p>
        <div className="cta-row" style={{ justifyContent: 'flex-start' }}>
          <a
            className="btn"
            href={studioBuyHref('extraPack', 'Ad Studio — Extra Pack ($149)')}
          >
            Add Extra Pack — $149
          </a>
        </div>
        <p className="fineprint">Extra Pack is for existing Ad Studio clients.</p>
        <p className="lede">
          Not sure? Start free: we&rsquo;ll make your first ad from your own photo,
          watermarked, no card — judge the work before a dollar moves.
        </p>
      </section>

      <section className="block" id="honest">
        <h2>The honest part</h2>
        <p className="lede">
          No performance guarantee. Anybody who guarantees sales from an ad is selling
          you a story. We guarantee the work: on time, on brand, exactly what you
          approved. Prepaid monthly, no contract — cancel anytime and service runs to
          the end of the month you&rsquo;ve paid for.
        </p>
      </section>

      <section className="block" id="realtors">
        <h2>Realtors</h2>
        <p className="lede">
          Listing videos, per listing: <strong>$99</strong> — your listing photos as a
          branded vertical video with caption, same-day when photos arrive by noon. We
          describe the property, never the buyer — fair-housing rules, followed.
        </p>
        <div className="cta-row" style={{ justifyContent: 'flex-start' }}>
          <a
            className="btn"
            href={studioBuyHref('realtor', 'Realtor listing video ($99)')}
          >
            Buy a listing video — $99
          </a>
        </div>
        {!linksLive && (
          <p className="fineprint">
            Online checkout is being connected — this button emails us at
            support@flatreel.app and we&rsquo;ll set you up personally.
          </p>
        )}
      </section>

      <section className="block" id="faq">
        <h2>FAQ</h2>
        <dl className="faq">
          <dt>Is this AI?</dt>
          <dd>
            Yes — made with AI from your real photos, and human-checked before you
            see it. We don&rsquo;t burn an AI stamp into your videos. Meta, TikTok, and
            the FTC may require you to turn on the platform&rsquo;s AI label when you post
            or advertise — that&rsquo;s your responsibility, and we walk you through the
            switch at onboarding. That&rsquo;s how it costs $299 instead of camera-crew
            prices.
          </dd>
          <dt>Do I have to film anything?</dt>
          <dd>No. Your existing photos are the raw material.</dd>
          <dt>Who approves the ads?</dt>
          <dd>You do — every claim, in writing, before production.</dd>
          <dt>Which tier should I pick?</dt>
          <dd>
            Count the posts you actually want to make. A few a week is Starter (12).
            Something most days, or several offers to rotate, is Growth (24).
            Near-daily across services or locations is Scale (30). You can move up or
            down at a month boundary — unused ads don&rsquo;t roll over on any tier,
            so pick the count you&rsquo;ll use.
          </dd>
          <dt>Can I get extra ads?</dt>
          <dd>
            Yes — existing clients can add 6 ads for $149 anytime; same terms,
            delivered in 3–5 business days.
          </dd>
          <dt>What if I don&rsquo;t like the first one?</dt>
          <dd>
            Your first ad is a free watermarked sample. Judge the work before a dollar
            moves.
          </dd>
        </dl>
      </section>

      <section className="block" id="claim">
        <div className="price-card">
          <p>
            Your first ad is free. Made from your own photo, watermarked, no card, no
            obligation.
          </p>
          <a className="btn" href={SAMPLE_MAILTO}>
            Claim your free sample
          </a>
        </div>
      </section>
    </>
  );
}
