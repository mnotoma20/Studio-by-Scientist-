import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase'
import { authChurch } from '@/lib/churchAuth'

export const runtime = 'nodejs'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)

// New Year 2027 deal: Pro monthly is $10 for the first 3 months (Stripe coupon NEWYEAR27, $8 off,
// 3 months). Open to anyone, Jan 1 - Jan 31 2027 (Houston time). In that window a Pro monthly checkout
// gets the code applied on its own; before Jan 1 nobody can use it.
const PROMO_CODE = 'NEWYEAR27'
const PROMO_START = Date.parse('2027-01-01T06:00:00Z')
const PROMO_END = Date.parse('2027-02-01T06:00:00Z')
const promoOpen = (now = Date.now()) => now >= PROMO_START && now < PROMO_END

const PRICE_IDS: Record<string, string | undefined> = {
  'pro:monthly': process.env.STRIPE_PRICE_PRO_MONTHLY,
  'pro:annual': process.env.STRIPE_PRICE_PRO_ANNUAL,
  'studio:monthly': process.env.STRIPE_PRICE_STUDIO_MONTHLY,
  'studio:annual': process.env.STRIPE_PRICE_STUDIO_ANNUAL,
}

// Called by the desktop app (POST, Supabase token in the Authorization header). Creates a
// Stripe Checkout session for the caller's own church and returns its URL, which the app
// opens in the system browser. No shared secret, no church id from the client — it comes
// from the verified token.
export async function POST(request: NextRequest) {
  const auth = await authChurch(request)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  let body: { plan?: string; interval?: string; promo?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  const { plan, interval } = body
  if (!plan || !interval) {
    return NextResponse.json({ error: 'Missing plan or interval' }, { status: 400 })
  }
  const priceId = PRICE_IDS[`${plan}:${interval}`]
  if (!priceId) {
    return NextResponse.json({ error: `Unknown plan/interval: ${plan}/${interval}` }, { status: 400 })
  }

  const supabase = createAdminClient()
  const { data: church, error: churchError } = await supabase
    .from('churches')
    .select('id, name, stripe_customer_id')
    .eq('id', auth.church.id)
    .single()

  if (churchError || !church) {
    return NextResponse.json({ error: churchError?.message || 'Church not found' }, { status: 404 })
  }

  let customerId = church.stripe_customer_id as string | null
  if (!customerId) {
    const customer = await stripe.customers.create({
      name: church.name || undefined,
      metadata: { church_id: church.id },
    })
    customerId = customer.id
    await supabase.from('churches').update({ stripe_customer_id: customerId }).eq('id', church.id)
  }

  const appBaseUrl = process.env.NEXT_PUBLIC_APP_BASE_URL || 'https://admin-neon-three-38.vercel.app'
  // The New Year code: applied for them on Pro monthly during January; any other time the code box
  // is simply not offered (Stripe allows either a set discount or the code box, not both).
  let discount: { discounts?: { promotion_code: string }[]; allow_promotion_codes?: boolean } = {}
  if (plan === 'pro' && interval === 'monthly' && promoOpen()) {
    try {
      const codes = await stripe.promotionCodes.list({ code: PROMO_CODE, active: true, limit: 1 })
      if (codes.data[0]) discount = { discounts: [{ promotion_code: codes.data[0].id }] }
    } catch { /* no deal, normal price */ }
  }

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer: customerId,
    client_reference_id: church.id,
    line_items: [{ price: priceId, quantity: 1 }],
    ...discount,
    success_url: `${appBaseUrl}/billing/success`,
    cancel_url: `${appBaseUrl}/billing/canceled`,
    metadata: { church_id: church.id, plan, interval },
  })

  if (!session.url) {
    return NextResponse.json({ error: 'Stripe did not return a checkout URL' }, { status: 500 })
  }
  return NextResponse.json({ url: session.url })
}
