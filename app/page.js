import { PRODUCT_NAME, STARTER_PRICE_USD, STARTER_ANNUAL_PRICE_USD, CREATOR_PRICE_USD, CREATOR_ANNUAL_PRICE_USD, PRICE_USD, ANNUAL_PRICE_USD, MODELS } from '../lib/config.js';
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
          {PRODUCT_NAME} starts at ${STARTER_PRICE_USD} a month, flat. Every plan is
          unlimited — same videos, same models. You pay more for speed and room, never for
          more videos. No credit meters, no expiring balances, no surprise upsells — and a
          failed render never costs you anything.
        </p>
        <div className="cta-row">
          <a className="btn" href="/signup">
            Start creating — from ${STARTER_PRICE_USD}/mo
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
          Professional examples made on {PRODUCT_NAME}. The prompt behind each one is printed right under it, so you can run it yourself.
        </p>
        <div className="proof-grid">
          <figure className="proof-card">
            <video controls preload="none" playsInline poster="/api/gallery/classy-studio.jpg" aria-label="Classy creator studio made with FlatReel">
              <source src="/api/gallery/classy-studio.mp4" type="video/mp4" />
            </video>
            <figcaption>
              <div className="proof-tags"><span className="proof-tag">Made on {PRODUCT_NAME}</span><span className="proof-tag">Creator studio</span></div>
              <h3>Creator studio, city night</h3>
              <p>A classy creator-studio scene — camera, mic, city lights — made from a prompt, ready to post.</p>
              <p className="prompt-label">Use this prompt</p>
              <blockquote className="prompt-block">Classy cinematic creator studio at night, professional creator at a desk with camera and microphone, city lights behind her, slow push-in.</blockquote>
            </figcaption>
          </figure>
          <figure className="proof-card">
            <video className="portrait" controls preload="none" playsInline poster="/api/gallery/dental.jpg" aria-label="Dental practice ad made with FlatReel">
              <source src="/api/gallery/dental.mp4" type="video/mp4" />
            </video>
            <figcaption>
              <div className="proof-tags"><span className="proof-tag">Made on {PRODUCT_NAME}</span><span className="proof-tag">Local business</span></div>
              <h3>Dental practice welcome</h3>
              <p>A bright, professional dental welcome ad — the kind of local-business video our Ad Studio delivers monthly.</p>
              <p className="prompt-label">Use this prompt</p>
              <blockquote className="prompt-block">Bright modern dental clinic, smiling team member welcoming a patient, slow push-in, professional and warm.</blockquote>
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
            <h3>Up to two renders at a time on Pro</h3>
            <p>
              The Relaxed Lane renders one clip at a time per account on Starter and
              Creator, and two at a time on Pro, at 720p, up to 10 seconds per clip. On
              very heavy days, fair-use pacing adds a short wait between renders — it
              never cuts you off.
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

      <section className="block" id="pricing">
        <h2 style={{ textAlign: 'center' }}>Three flat prices. No credits. That's the product.</h2>
        <p className="lede" style={{ textAlign: 'center' }}>
          Every plan is unlimited. Same videos, same models, same 720p. You never
          count credits and you never run out. The difference is how fast you can
          run and how soon pacing kicks in on heavy days.
        </p>
        <p className="lede" style={{ textAlign: 'center' }}>
          Same unlimited videos on every plan — you pay more for speed and room,
          never for more videos.
        </p>
        <div className="cards">
          <div className="price-card">
            <h3>Starter</h3>
            <div>
              <span className="amount">${STARTER_PRICE_USD}</span>
              <span className="per"> / month, flat</span>
            </div>
            <p>For getting in the door and posting your first videos.</p>
            <ul>
              <li>1 video rendering at a time. On heavy days, pacing spaces your jobs out sooner.</li>
              <li>No free trial — you're in for $18, paid today. ${STARTER_ANNUAL_PRICE_USD}/year.</li>
              <li><strong>Failed renders always free</strong> — nothing is metered</li>
              <li>Cancel in one click — no chatbot gauntlet</li>
            </ul>
            <a className="btn" href="/signup?plan=starter">Start with Starter</a>{' '}
            <a className="btn secondary" href="/signup?plan=starter-annual">
              Go annual — ${STARTER_ANNUAL_PRICE_USD}/year
            </a>
          </div>
          <div className="price-card">
            <h3>Creator</h3>
            <div>
              <span className="amount">${CREATOR_PRICE_USD}</span>
              <span className="per"> / month, flat</span>
            </div>
            <p>For posting every day without the waits kicking in early.</p>
            <ul>
              <li>1 video rendering at a time, with more daily room before pacing starts.</li>
              <li>3-day free trial included. ${CREATOR_ANNUAL_PRICE_USD}/year.</li>
              <li><strong>Failed renders always free</strong> — nothing is metered</li>
              <li>Cancel in one click — no chatbot gauntlet</li>
            </ul>
            <a className="btn" href="/signup?plan=creator">Start with Creator</a>{' '}
            <a className="btn secondary" href="/signup?plan=creator-annual">
              Go annual — ${CREATOR_ANNUAL_PRICE_USD}/year
            </a>
          </div>
          <div className="price-card">
            <h3>Pro</h3>
            <div>
              <span className="amount">${PRICE_USD}</span>
              <span className="per"> / month, flat</span>
            </div>
            <p>For creators who can't wait in line.</p>
            <ul>
              <li>2 videos rendering at a time, priority support, 3-day free trial.</li>
              <li>Founding members stay on Pro at $49, locked for life.</li>
              <li><strong>Failed renders always free</strong> — nothing is metered</li>
              <li>Cancel in one click — no chatbot gauntlet</li>
            </ul>
            <a className="btn" href="/signup">Create your account</a>{' '}
            <a className="btn secondary" href="/signup?plan=annual">
              Go annual — ${ANNUAL_PRICE_USD}/year
            </a>
          </div>
        </div>
        <p className="fineprint" style={{ textAlign: 'center' }}>
          Pacing is not a cap. It never stops you or cuts you off — it just spaces
          out jobs on heavy-use days so the line stays fair for everyone.
        </p>
        <p className="fineprint" style={{ textAlign: 'center' }}>
          Need a team plan with seats? Studio is available on request — talk to us
          at <a href="mailto:support@flatreel.app">support@flatreel.app</a>.
        </p>
      </section>

      <section className="block">
        <h2>Straight answers</h2>
        <dl className="faq">
          <dt>Is it really unlimited?</dt>
          <dd>
            Unlimited generations, yes. The pace is the deal: one render at a time on
            Starter and Creator, two on Pro, in the Relaxed Lane, 720p, up to 10 seconds
            a clip, with fair-use pacing on heavy days.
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
