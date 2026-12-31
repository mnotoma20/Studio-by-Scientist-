import type { Metadata } from 'next'

// New Year 2027 deal page: studiobyscientist.com/newyear (share on WhatsApp, Instagram, flyers).
// Pro is $10/month for the first 3 months, Jan 1 - Jan 31 2027. The app applies code NEWYEAR27 at
// checkout on its own during January (admin/app/api/stripe/checkout).
export const metadata: Metadata = {
  title: 'New Year Deal: Studio Pro $10/month — Studio by Scientist',
  description: 'Start 2027 with Studio Pro for $10/month for your first 3 months. AI Live Mode puts verses, sermon points and strong moments on screen as your pastor preaches. Ends January 31.',
  openGraph: {
    title: '🎉 Studio Pro for $10/month: New Year deal',
    description: 'First 3 months. AI Live Mode, unlimited schedules, songs and themes. Ends January 31.',
    type: 'website',
    images: ['/demo/proj-list.jpg'],
  },
}

const RELEASES_BASE = 'https://github.com/mnotoma20/Studio-by-Scientist-/releases/latest/download'

const features = [
  ['AI Live Mode', 'Verses, sermon points and strong moments go up on screen as your pastor preaches. Nobody types.'],
  ['Build the service in one click', 'Upload the order of service (Word, PDF or a photo of the bulletin) and the whole schedule is built for you.'],
  ['Pastor screen', 'His notes, where he is, the time left and messages from the media desk on the pulpit monitor.'],
  ['Unlimited everything', 'Schedules, songs, themes and backgrounds, plus the phone remote.'],
]

export default function NewYearPage() {
  return (
    <main className="min-h-screen relative overflow-hidden px-6 py-16 sm:py-24">
      <div className="absolute inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(circle at 80% 0%, rgba(250,204,21,0.16), transparent 45%), radial-gradient(circle at 10% 90%, rgba(236,72,153,0.14), transparent 50%), radial-gradient(ellipse at 50% 40%, rgba(167,139,250,0.12), transparent 60%)' }} />

      <div className="relative max-w-3xl mx-auto text-center">
        <a href="/" className="inline-flex items-center gap-2 text-sm font-semibold mb-12" style={{ color: '#a78bfa' }}>
          <img src="/logo.png" alt="" width={22} height={22} /> Studio by Scientist
        </a>

        <p className="text-xs font-bold tracking-[0.3em] uppercase mb-5" style={{ color: '#facc15' }}>🎉 New Year 2027 deal</p>
        <h1 className="font-bold text-white mb-5" style={{ fontFamily: 'Playfair Display, serif', fontSize: 'clamp(40px, 7vw, 76px)', lineHeight: 1.05, textWrap: 'balance' }}>
          Studio Pro for <span style={{ color: '#facc15' }}>$10</span><span className="text-white/60" style={{ fontSize: '0.5em' }}>/month</span>
        </h1>
        <p className="text-lg mb-2" style={{ color: '#c4b5fd' }}>
          for your first 3 months <span className="line-through ml-1" style={{ color: '#6b7280' }}>$18</span>
        </p>
        <p className="text-sm mb-10" style={{ color: '#6b7280' }}>Sign up by January 31 · $10 for 3 months (e.g. Jan → Mar), then $18 · Cancel anytime</p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mb-5">
          <a href={`${RELEASES_BASE}/StudioByScientist-Windows-Setup.exe`} className="btn-gradient inline-flex items-center justify-center px-7 py-4 rounded-xl font-semibold text-white w-full sm:w-auto">Download for Windows</a>
          <a href={`${RELEASES_BASE}/StudioByScientist-Mac-AppleSilicon.dmg`} className="inline-flex items-center justify-center px-7 py-4 rounded-xl font-medium text-white w-full sm:w-auto hover:bg-white/5" style={{ border: '1px solid rgba(255,255,255,0.15)' }}>Download for Mac</a>
        </div>
        <p className="text-xs mb-16" style={{ color: '#6b7280' }}>
          Older Intel Mac? <a className="underline" href={`${RELEASES_BASE}/StudioByScientist-Mac-Intel.dmg`}>Download here</a>
        </p>

        <div className="rounded-2xl p-6 sm:p-8 mb-14 text-left" style={{ background: 'rgba(250,204,21,0.06)', border: '1px solid rgba(250,204,21,0.25)' }}>
          <p className="text-xs font-bold tracking-widest uppercase mb-4" style={{ color: '#facc15' }}>How to claim it</p>
          <ol className="space-y-3 text-[15px]" style={{ color: '#d1d5db' }}>
            <li><b className="text-white">1.</b> Download Studio and create your church&apos;s free account.</li>
            <li><b className="text-white">2.</b> In January, Studio shows the New Year deal when it opens. Tap <b className="text-white">Claim the deal</b>, or go to <b className="text-white">Settings → Upgrade Plan → Pro</b>.</li>
            <li><b className="text-white">3.</b> The $10 price is applied for you at checkout. Code <b className="text-white">NEWYEAR27</b> if anyone asks.</li>
          </ol>
        </div>

        <img src="/demo/proj-list.jpg" alt="A sermon list built live on the projector by Studio's Live Mode" className="rounded-2xl mb-14 w-full" style={{ border: '1px solid rgba(255,255,255,0.08)' }} />

        <div className="grid sm:grid-cols-2 gap-4 text-left mb-16">
          {features.map(([t, d]) => (
            <div key={t} className="rounded-xl p-5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
              <p className="font-semibold text-white mb-1">{t}</p>
              <p className="text-sm" style={{ color: '#9ca3af', lineHeight: 1.6 }}>{d}</p>
            </div>
          ))}
        </div>

        <a href="/" className="text-sm underline" style={{ color: '#a78bfa' }}>See everything Studio does →</a>
      </div>
    </main>
  )
}
