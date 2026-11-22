import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

// Public: the Joyciee website calls this once per page open. It records the time plus coarse device
// info (type, system, browser, screen size, language, time zone) and an anonymous per-device id.
// It never stores the IP address or any location.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}
const SITES = new Set(['joyciee'])
const clip = (v: unknown, n: number) => (typeof v === 'string' && v ? v.slice(0, n) : null)

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS })
}

export async function POST(request: NextRequest) {
  const b = await request.json().catch(() => ({}))
  const site = String(b.site || 'joyciee')
  if (!SITES.has(site)) return NextResponse.json({ error: 'Unknown site' }, { status: 404, headers: CORS })
  const { error } = await createAdminClient().from('site_views').insert({
    site,
    device_type: clip(b.device_type, 20),
    os: clip(b.os, 40),
    browser: clip(b.browser, 40),
    screen: clip(b.screen, 20),
    language: clip(b.language, 20),
    timezone: clip(b.timezone, 60),
    visitor_id: clip(b.visitor_id, 64),
    returning_visitor: !!b.returning_visitor,
    referrer: clip(b.referrer, 200),
  })
  return new NextResponse(null, { status: error ? 500 : 204, headers: CORS })
}
