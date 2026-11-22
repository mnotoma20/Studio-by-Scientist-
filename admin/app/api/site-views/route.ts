import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

// Admin only (the middleware requires the staff session for everything outside its allow-list).
//   GET ?site=joyciee  -> { views: [...] }  newest first, full history (up to 20,000 rows)
export async function GET(request: NextRequest) {
  const site = request.nextUrl.searchParams.get('site') || 'joyciee'
  const db = createAdminClient()
  const views: Record<string, unknown>[] = []
  // Supabase returns at most 1000 rows per request, so page through the whole history.
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await db.from('site_views').select('*').eq('site', site)
      .order('viewed_at', { ascending: false }).range(from, from + 999)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    views.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return NextResponse.json({ views })
}
