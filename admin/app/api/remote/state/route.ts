import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase'
import { ONLINE_MS, loadSession } from '@/lib/remote'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store' // Next 14 otherwise caches Supabase's fetches and serves stale state

// The phone page loads this once to get going (it carries the public Realtime address the page then
// uses to talk to Studio live), and polls it only as a fallback when the live channel is not working.
// The session id in the QR link is the credential (96 random bits).
// `hello=1`: the phone is on the fallback, so it queues a 'ping' that tells Studio to poll fast again.
export async function GET(request: NextRequest) {
  const session = await loadSession(request.nextUrl.searchParams.get('s') || '')
  if (!session) return NextResponse.json({ error: 'This link is no longer valid. Scan the QR code in Studio again.' }, { status: 404 })
  const online = Date.now() - new Date(session.updated_at).getTime() < ONLINE_MS
  if (online && request.nextUrl.searchParams.get('hello') === '1') {
    await createAdminClient().from('remote_commands').insert({ session: session.id, cmd: 'ping', ref: '' })
  }
  const rt = process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ? { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY }
    : null
  return NextResponse.json({ ...(session.state || {}), online, rt })
}
