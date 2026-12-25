// What the congregation sees on the projector (screenshots of the real display window, sample content).
const SCREENS = [
  { src: '/demo/proj-verse.jpg', alt: 'Proverbs 4:7 on the projector over a blue background', label: 'Scripture, as soon as it is read' },
  { src: '/demo/proj-point.jpg', alt: 'Sermon point 2, Thanksgiving brings understanding, on the projector', label: "The pastor's sermon points" },
  { src: '/demo/proj-list.jpg', alt: 'A list building on the projector: What is in thanksgiving, points 1 and 2', label: 'Lists that build as he preaches' },
  { src: '/demo/proj-truth.jpg', alt: 'Key truth on the projector: The secret to being outstanding in life is understanding', label: 'Strong moments, caught live' },
  { src: '/demo/proj-prayer.jpg', alt: 'Prayer 1 on the projector with the prayer text', label: 'Prayers' },
  { src: '/demo/proj-lyrics.jpg', alt: 'Amazing Grace lyrics on the projector over a glowing background', label: 'Song lyrics' },
]

export default function ProjectorGallery({ heading = true }: { heading?: boolean }) {
  return (
    <section id="projector" className="relative">
      {heading && (
        <div className="text-center mb-8">
          <p className="text-xs font-semibold tracking-widest uppercase mb-3" style={{ color: '#a78bfa' }}>On the big screen</p>
          <h2 className="font-bold" style={{ fontFamily: 'Playfair Display, serif', fontSize: 'clamp(28px, 4.5vw, 44px)', lineHeight: 1.15 }}>
            What your congregation sees
          </h2>
          <p className="mt-3 max-w-2xl mx-auto" style={{ color: '#9ca3af', lineHeight: 1.6 }}>
            Verses, sermon points and the strong lines of the message, in large text that fits the screen. Readable from the back row.
          </p>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
        {SCREENS.map((s) => (
          <figure key={s.src} className="m-0">
            <div className="rounded-xl overflow-hidden" style={{ border: '1px solid rgba(167,139,250,0.25)', background: '#000', boxShadow: '0 12px 40px rgba(167,139,250,0.1)' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.src} alt={s.alt} width={1600} height={900} className="w-full h-auto block" loading="lazy" />
            </div>
            <figcaption className="text-center text-sm mt-3" style={{ color: '#9ca3af' }}>{s.label}</figcaption>
          </figure>
        ))}
      </div>
      <p className="text-center text-xs mt-4" style={{ color: '#4b5563' }}>Sample content shown.</p>
    </section>
  )
}
