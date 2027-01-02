import { NextResponse } from 'next/server';
import {
  PRODUCT_NAME,
  PRICE_USD,
  TRIAL_DAYS,
  ANNUAL_PRICE_USD,
  STARTER_PRICE_USD,
  STARTER_ANNUAL_PRICE_USD,
  CREATOR_PRICE_USD,
  CREATOR_ANNUAL_PRICE_USD,
  LANE,
  MODELS,
  isDemoMode,
  stripeConfigured,
  stripeIsTestMode,
  supabaseConfigured,
  r2Configured,
  IMAGE_UPLOAD,
} from '../../../lib/config.js';

export async function GET() {
  return NextResponse.json({
    productName: PRODUCT_NAME,
    priceUsd: PRICE_USD,
    trialDays: TRIAL_DAYS,
    annualPriceUsd: ANNUAL_PRICE_USD,
    starterPriceUsd: STARTER_PRICE_USD,
    starterAnnualPriceUsd: STARTER_ANNUAL_PRICE_USD,
    creatorPriceUsd: CREATOR_PRICE_USD,
    creatorAnnualPriceUsd: CREATOR_ANNUAL_PRICE_USD,
    lane: LANE,
    models: MODELS.map(({ id, label, blurb, supportsImage }) => ({ id, label, blurb, supportsImage: !!supportsImage })),
    imageUpload: { maxBytes: IMAGE_UPLOAD.maxBytes, accept: IMAGE_UPLOAD.accept },
    demoMode: isDemoMode(),
    stripeConfigured: stripeConfigured(),
    stripeTestMode: stripeIsTestMode(),
    supabaseConfigured: supabaseConfigured(),
    r2Configured: r2Configured(),
  });
}
