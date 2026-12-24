import { PRODUCT_NAME } from '../../lib/config.js';

export const metadata = {
  title: `Privacy Policy — ${PRODUCT_NAME}`,
  description: `How ${PRODUCT_NAME} collects, uses, and protects your information.`,
};

export default function PrivacyPage() {
  return (
    <div className="legal">
      <h1>Privacy Policy</h1>
      <p className="effective">
        Effective December 24, 2026. {PRODUCT_NAME} is operated by F. Devin Scott, Oklahoma
        City, Oklahoma (“we,” “us”). Questions about this policy or your information:{' '}
        <a href="mailto:fdevin@kizzyinvestments.com">fdevin@kizzyinvestments.com</a>, or 6608 N
        Western Ave, Unit 136, Oklahoma City, OK 73116.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Account information:</strong> your email address and password. Passwords are
          held by our authentication provider (Supabase Auth) — we never see or store your
          password in plain text.
        </li>
        <li>
          <strong>Your content:</strong> the prompts you type, the images you upload, and the
          videos generated for you.
        </li>
        <li>
          <strong>Billing information:</strong> subscriptions are processed by Stripe. Your
          card details go directly to Stripe and never touch our servers. We keep your Stripe
          customer ID and subscription status so we know your account is paid up.
        </li>
        <li>
          <strong>Basic device and usage logs:</strong> standard server logs (such as IP
          address, browser type, and timestamps) that our hosting providers record to run and
          secure the service.
        </li>
      </ul>

      <h2>How we use it</h2>
      <p>
        We use your information to run the service: creating and securing your account,
        generating your videos, billing your subscription, answering support requests, and
        sending service emails — receipts, account notices, and product updates about{' '}
        {PRODUCT_NAME} itself.
      </p>

      <h2>Email and our house of brands</h2>
      <p>
        {PRODUCT_NAME} and Enodare Wear are operated by the same owner. Even so,{' '}
        <strong>
          we do not hand your email address to Enodare Wear or any other brand for marketing.
        </strong>{' '}
        Marketing emails about Enodare Wear go only to people who opt in — for example, by
        ticking the “Also send me offers from Enodare Wear” box when signing up, or by opting
        in later. If you opted in and change your mind, you can opt out at any time using the
        unsubscribe link in any marketing email or by writing to us at the address above, and
        we will stop.
      </p>

      <h2>We do not sell your personal information</h2>
      <p>
        We do not sell personal information, and we do not share it for cross-context
        behavioral advertising. We share information only with the service providers who run{' '}
        {PRODUCT_NAME} (hosting, authentication, video generation, and payment processing),
        and only so they can do that work.
      </p>
      <p>
        <strong>California residents:</strong> you have the right to know what personal
        information we hold about you, to request its deletion, and to opt out of the sale or
        sharing of your personal information. As stated above, we do not sell or share
        personal information for cross-context advertising. To make a request, contact us at{' '}
        <a href="mailto:fdevin@kizzyinvestments.com">fdevin@kizzyinvestments.com</a>. We will
        not discriminate against you for exercising these rights.
      </p>

      <h2>Where your content is stored</h2>
      <p>
        Uploaded images and generated clips are stored with our hosting providers — Supabase
        (account data and file storage) and fal.ai (video generation) — only to operate the
        service: generating your clips and keeping them available in your dashboard. Billing
        data is handled by Stripe under its own privacy policy.
      </p>

      <h2>How long we keep it</h2>
      <p>
        We keep account information and your content while your account is active. If you
        close your account, we delete your content and personal information within a
        reasonable period, except records we must keep for billing, security, or legal
        reasons.
      </p>

      <h2>Security</h2>
      <p>
        We use industry-standard measures — encrypted connections, hashed passwords through
        our auth provider, and restricted access to our systems. No system is perfectly
        secure, but we work to protect your information and will notify affected users of a
        breach as required by law.
      </p>

      <h2>Children</h2>
      <p>
        {PRODUCT_NAME} is for adults only. You must be 18 or older to use the service, and we
        do not knowingly collect information from anyone under 18. If you believe a minor has
        given us information, contact us and we will delete it.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        If we change this policy, we will post the updated version here and update the
        effective date. Significant changes will also be announced by email to account
        holders before they take effect.
      </p>

      <h2>Contact</h2>
      <p>
        Privacy requests, questions, or complaints:{' '}
        <a href="mailto:fdevin@kizzyinvestments.com">fdevin@kizzyinvestments.com</a>, or F.
        Devin Scott, 6608 N Western Ave, Unit 136, Oklahoma City, OK 73116.
      </p>
    </div>
  );
}
