// Stripe Payment Links for the Ad Studio products (FlatReel Stripe
// account). These are the ONLY places the /studio page gets its buy
// URLs from — paste each live Payment Link here when it is created in
// Stripe and the page's buy buttons pick it up with no other change.
//
// STATUS 2026-12-31: NOT YET CREATED. The Stripe connector read
// not_connected from this sandbox and no Stripe secret key is available
// here or on the worker box (house rule: the live key is never pulled),
// so no real links exist yet. While a link is null, its button falls
// back to a pre-addressed email to support@flatreel.app — the Studio's
// intake door — and the page says so plainly under the buttons.
export const STUDIO_PAYMENT_LINKS = {
  setup: "https://buy.stripe.com/14AfZi95K30e9V0gk38og00", // Ad Studio Setup — $499 one-time
  monthly: "https://buy.stripe.com/3cI5kEeq430e3wC4Bl8og01", // Ad Studio Monthly — $299/month subscription
  realtor: "https://buy.stripe.com/28E6oIfu8eIW1ou5Fp8og02", // Realtor Listing Video — $99 one-time
};

export function studioBuyHref(kind, subject) {
  return (
    STUDIO_PAYMENT_LINKS[kind] ||
    `mailto:support@flatreel.app?subject=${encodeURIComponent(subject)}`
  );
}

export const studioLinksLive = () =>
  Boolean(
    STUDIO_PAYMENT_LINKS.setup &&
      STUDIO_PAYMENT_LINKS.monthly &&
      STUDIO_PAYMENT_LINKS.realtor
  );
