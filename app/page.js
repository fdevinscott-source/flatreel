import { PRODUCT_NAME, PRICE_USD, ANNUAL_PRICE_USD, MODELS } from '../lib/config.js';
import RecoveryRedirect from './recovery-redirect.js';

export default function Home() {
  return (
    <>
      <RecoveryRedirect />
      <div className="hero">
        <video
          className="hero-video"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/api/hero/hero-bg.jpg"
          aria-hidden="true"
        >
          <source src="/api/hero/hero-bg.mp4" type="video/mp4" />
        </video>
        <img className="hero-poster" src="/api/hero/hero-bg.jpg" alt="" aria-hidden="true" />
        <div className="hero-shade" aria-hidden="true" />
        <div className="hero-inner">
        <h1>
          Unlimited AI video.
          <br />
          One flat price. <span className="grad">No credits.</span>
        </h1>
        <p className="sub">
          {PRODUCT_NAME} is ${PRICE_USD} a month, flat. Generate as much as you want in the
          Relaxed Lane. No credit meters, no expiring balances, no surprise upsells — and a
          failed render never costs you anything.
        </p>
        <div className="cta-row">
          <a className="btn" href="/signup">
            Start creating — ${PRICE_USD}/mo flat
          </a>
          <a className="btn secondary" href="/#how">
            How the lane works
          </a>
        </div>
        <p className="pain">
          Every other tool sells you credits that burn on every attempt and expire at month's
          end. The category's signature complaint: <strong>"My credits are gone. My money is
          gone. And I have nothing usable to show for it."</strong> We built the opposite.
        </p>
        <p className="hero-credit">This background was made with {PRODUCT_NAME}.</p>
        </div>
      </div>

      <section className="block" id="made">
        <h2>Made with {PRODUCT_NAME}</h2>
        <p className="lede">
          Real clips, made end to end on {PRODUCT_NAME} and posted publicly by its
          founder — no stock footage, no placeholders. The prompt behind each one is
          printed right under it, so you can run it yourself.
        </p>
        <div className="proof-grid">
          <figure className="proof-card">
            <video
              controls
              preload="none"
              playsInline
              poster="/api/gallery/regina-beach.jpg"
              aria-label="Beach walk ad made with FlatReel"
            >
              <source src="/api/gallery/regina-beach.mp4" type="video/mp4" />
            </video>
            <figcaption>
              <div className="proof-tags">
                <span className="proof-tag">Text-to-video</span>
                <span className="proof-tag">Veo 3.1 Lite</span>
              </div>
              <h3>Beach walk ad</h3>
              <p>
                A text prompt became a finished ad: a walk down the shoreline, a look
                back over the shoulder, the line delivered to camera — and the{' '}
                {PRODUCT_NAME} promo card to close.
              </p>
              <p className="prompt-label">Use this prompt</p>
              <blockquote className="prompt-block">
                A woman in a coral-red two-piece swimsuit walks away from the camera
                down a beach shoreline, stops, looks back over her shoulder and says:
                &ldquo;Yeah. You can do this on FlatReel.&rdquo;
              </blockquote>
            </figcaption>
          </figure>
          <figure className="proof-card">
            <video
              className="portrait"
              controls
              preload="none"
              playsInline
              poster="/api/gallery/gym-flex.jpg"
              aria-label="Gym flex ad made with FlatReel from a photo"
            >
              <source src="/api/gallery/gym-flex.mp4" type="video/mp4" />
            </video>
            <figcaption>
              <div className="proof-tags">
                <span className="proof-tag">Image-to-video</span>
                <span className="proof-tag">Wan 2.5</span>
              </div>
              <h3>From one photo: gym flex</h3>
              <p>
                One still photo of {PRODUCT_NAME}&rsquo;s founder went in. The prompt
                put him in a gym: shirt off, double flex, the line spoken on camera —
                and the promo card to close. Vertical, because the photo was.
              </p>
              <p className="prompt-label">Use this prompt</p>
              <blockquote className="prompt-block">
                Put me in a gym. I take my shirt off to reveal a muscular bodybuilder
                physique, flex, and say: &ldquo;Hell yeah... FlatReel is for
                real.&rdquo;
              </blockquote>
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="block" id="how">
        <h2>Honest unlimited: the Relaxed Lane</h2>
        <p className="lede">
          Nobody can sell full-speed premium video for one flat price — the math eats them
          alive, and the biggest names in the business have already shut their "unlimited"
          plans down. So we say plainly how ours works: your generations are unlimited, and
          the throttle is <strong>speed, never count</strong>.
        </p>
        <div className="cards">
          <div className="card">
            <h3>Unlimited generations</h3>
            <p>
              No credits. No counters. No balance that expires. Queue as many clips as you
              want, forever, on one flat subscription.
            </p>
          </div>
          <div className="card">
            <h3>Two renders at a time</h3>
            <p>
              The Relaxed Lane renders two clips at a time per account, at 720p, up to 10
              seconds per clip. On very heavy days, fair-use pacing adds a short wait between
              renders — it never cuts you off.
            </p>
          </div>
          <div className="card">
            <h3>Failed renders are free</h3>
            <p>
              A render that fails costs you nothing, because nothing here is metered. Retry
              until it's right — that's the whole point of flat.
            </p>
          </div>
          <div className="card">
            <h3>Scenes: build a whole film</h3>
            <p>
              String up to 30 clips — up to 5 minutes of scenes — into a project, render
              them in the same lane, and stitch them into one downloadable MP4 at 720p.
              Stitched films are kept for 30 days; your scenes and clips stay.
            </p>
          </div>
        </div>
        <div className="cards">
          {MODELS.map((m) => (
            <div className="card" key={m.id}>
              <h3>{m.label}</h3>
              <p>{m.blurb}</p>
            </div>
          ))}
        </div>
        <p className="lede" style={{ marginTop: 18 }}>
          Three proven models are included in the flat price. Pick per clip, switch anytime.
        </p>
      </section>

      <section className="block">
        <h2>Fast Lane</h2>
        <div className="placeholder-note">
          <strong>Coming soon — placeholder.</strong> The Fast Lane will be a speed upgrade:
          priority queue and premium models, sold as speed — never as a credit meter. It is
          not available yet and nothing about it is charged today.
        </div>
      </section>

      <section className="block" id="pricing">
        <h2 style={{ textAlign: 'center' }}>One price. That's the product.</h2>
        <div className="price-card">
          <div>
            <span className="amount">${PRICE_USD}</span>
            <span className="per"> / month, flat</span>
          </div>
          <ul>
            <li>
              <strong>3-day free trial</strong> — card on file, nothing charged until it ends
            </li>
            <li>
              <strong>Unlimited</strong> Relaxed Lane generations — no credits, ever
            </li>
            <li>720p clips up to 10 seconds, two renders at a time</li>
            <li>All included models, switch freely</li>
            <li>
              <strong>Failed renders always free</strong> — nothing is metered
            </li>
            <li>No automation/API farming on consumer plans</li>
            <li>Cancel in one click — no chatbot gauntlet</li>
          </ul>
          <a className="btn" href="/signup">
            Create your account
          </a>{' '}
          <a className="btn secondary" href="/signup?plan=annual">
            Go annual — ${ANNUAL_PRICE_USD}/year
          </a>
          <p className="fineprint">
            Annual plan: ${ANNUAL_PRICE_USD}/year (${ANNUAL_PRICE_USD / 12}/mo) for people
            who'd rather pay once — same 3-day free trial. No credit packs exist here and
            none are coming.
          </p>
        </div>
      </section>

      <section className="block">
        <h2>Straight answers</h2>
        <dl className="faq">
          <dt>Is it really unlimited?</dt>
          <dd>
            Unlimited generations, yes. The pace is the deal: two renders at a time in the
            Relaxed Lane, 720p, up to 10 seconds a clip, with fair-use pacing on heavy days.
            We publish the limits instead of hiding a meter.
          </dd>
          <dt>What happens when a render fails?</dt>
          <dd>
            Nothing bad. It doesn't count against you — there's no "against you" here. Queue
            it again.
          </dd>
          <dt>Why not premium models at full speed for the same price?</dt>
          <dd>
            Because that product has a 100% failure rate so far — even companies that own
            their own models shut it down. We'd rather sell you a lane that survives than a
            promise that doesn't.
          </dd>
          <dt>Can I generate real people?</dt>
          <dd>
            Typed prompts can't name or describe real, identifiable people — fictional
            characters, all day. Photos are different: you may animate a photo you own or
            have consent to use, including one of yourself. Anything you upload is yours,
            and the rights in it are your responsibility — see the{' '}
            <a href="/terms">Terms of Service</a>.
          </dd>
          <dt>Can I cancel easily?</dt>
          <dd>
            Yes — one click, no retention maze. Easy exit is part of the promise.
          </dd>
        </dl>
      </section>
    </>
  );
}
