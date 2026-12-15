import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Public Realtime address (the anon key is public by design) for the congregation page, which
// follows the service over a Supabase broadcast channel.
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return NextResponse.json({ error: 'Not configured' }, { status: 503 })
  return NextResponse.json({ url, key }, { headers: { 'Cache-Control': 'public, max-age=3600' } })
}
