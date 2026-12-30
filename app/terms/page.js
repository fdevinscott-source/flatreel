import { PRODUCT_NAME, PRICE_USD, ANNUAL_PRICE_USD } from '../../lib/config.js';

export const metadata = {
  title: `Terms of Service — ${PRODUCT_NAME}`,
  description: `The terms that govern your use of ${PRODUCT_NAME}.`,
};

export default function TermsPage() {
  return (
    <div className="legal">
      <h1>Terms of Service</h1>
      <p className="effective">
        Effective December 30, 2026. {PRODUCT_NAME} is operated by F. Devin Scott, Oklahoma
        City, Oklahoma (“we,” “us”). By creating an account or using the service, you agree to
        these terms. Contact:{' '}
        <a href="mailto:fdevin@kizzyinvestments.com">fdevin@kizzyinvestments.com</a>, or 6608 N
        Western Ave, Unit 136, Oklahoma City, OK 73116.
      </p>

      <h2>The service</h2>
      <p>
        {PRODUCT_NAME} generates AI video for one flat price. Generations are
        unlimited in the <strong>Relaxed Lane</strong>: clips render at 720p, up to 10 seconds
        per clip, up to two renders at a time per account (further renders wait in queue),
        with fair-use pacing on heavy days as published on the site. The throttle is speed, never count. A render that fails costs
        you nothing — nothing here is metered.
      </p>
      <p>You must be 18 or older to use {PRODUCT_NAME}.</p>

      <h2>Billing</h2>
      <ul>
        <li>
          New subscriptions start with a <strong>3-day free trial</strong> with a card on
          file. Nothing is charged during the trial.
        </li>
        <li>
          After the trial, your card is charged <strong>${PRICE_USD} per month</strong> on
          the monthly plan, or <strong>${ANNUAL_PRICE_USD} per year</strong> on the annual
          plan, until you cancel.
        </li>
        <li>
          <strong>Cancel at any time</strong> from your dashboard: <em>Manage billing /
          Cancel</em> takes you to our secure billing portal, where you can also update your
          payment method and see your invoices. Cancelling stops future charges; you keep
          access through the end of the period you paid for.
        </li>
        <li>
          Founding members keep their founding price for as long as their subscription stays
          active.
        </li>
        <li>Payments are processed by Stripe. Taxes may apply where required by law.</li>
      </ul>

      <h2>Your uploads and your responsibility</h2>
      <p>
        You keep all of your rights in the images you upload and the clips you generate. We
        claim no ownership of your content; we only host and process it to run the service for
        you.
      </p>
      <p>
        <strong>Commercial use is included with every plan.</strong> You may use the videos
        you generate with {PRODUCT_NAME} for commercial purposes, including monetized social
        media, advertising, and client work, subject to applicable law and to these terms
        (including the content rules below).
      </p>
      <p>
        By uploading an image, you attest that{' '}
        <strong>
          you own the image or have the consent and rights to use it — including the consent
          of any person shown in it.
        </strong>{' '}
        You are responsible for what you upload and what you generate.
      </p>

      <h2>Prohibited content</h2>
      <p>
        <strong>
          {PRODUCT_NAME} does not allow nudity or pornography. Everything else is
          permitted
        </strong>
        , subject to the hard lines below: nothing illegal, no sexual content involving
        minors, no non-consensual content, and no deepfakes or faked likenesses of real
        people. Swimsuits and bikinis are allowed.
      </p>
      <p>
        Our generation providers also run their own content checkers, and a provider may
        refuse a render these terms allow. When that happens we tell you in plain English
        what was refused — and where another model can run it, we say so.
      </p>
      <p>You may not use {PRODUCT_NAME} to create:</p>
      <ul>
        <li>Nudity or pornography.</li>
        <li>
          Prompts that name or describe real, identifiable people, or deepfakes of real
          people.
        </li>
        <li>
          Any sexual content involving minors — <strong>zero tolerance</strong>. Accounts are
          terminated and the material is reported to the appropriate authorities.
        </li>
        <li>Non-consensual intimate imagery of any person.</li>
        <li>Content that infringes anyone else’s rights, including copyright and publicity rights.</li>
      </ul>

      <h2>Takedown requests</h2>
      <p>
        Rights holders, and people depicted in content on {PRODUCT_NAME}, can request removal
        by writing to{' '}
        <a href="mailto:fdevin@kizzyinvestments.com">fdevin@kizzyinvestments.com</a> with
        enough detail to identify the content. We act on verified requests promptly.
      </p>

      <h2>Enforcement</h2>
      <p>
        We may remove content, suspend generation, or close accounts that break these terms,
        with or without notice depending on the severity of the violation.
      </p>

      <h2>Service “as is” and liability</h2>
      <p>
        The service is provided “as is” and “as available,” without warranties of any kind.
        To the fullest extent allowed by law, our total liability for any claim arising out
        of the service is limited to the amounts you paid us in the 12 months before the
        claim. Nothing in these terms limits liability that cannot be limited by law.
      </p>

      <h2>Governing law</h2>
      <p>
        These terms are governed by the laws of the State of Oklahoma, without regard to its
        conflict-of-law rules.
      </p>

      <h2>Changes and contact</h2>
      <p>
        If we change these terms, we will post the updated version here and update the
        effective date. Continuing to use the service after a change takes effect means you
        accept the new terms. Questions:{' '}
        <a href="mailto:fdevin@kizzyinvestments.com">fdevin@kizzyinvestments.com</a>.
      </p>
    </div>
  );
}
