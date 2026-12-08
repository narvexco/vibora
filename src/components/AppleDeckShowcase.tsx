import { useState } from 'react';
import { motion, AnimatePresence, PanInfo } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Layers,
  LayoutGrid,
  Sparkles,
  Radar,
  GitBranch,
  ShieldAlert,
  Smartphone,
  FileCheck2,
  ArrowUpRight,
} from 'lucide-react';

interface DeckCardData {
  id: string;
  index: string;
  title: string;
  subtitle: string;
  description: string;
  accent: string;
  glow: string;
  icon: typeof Sparkles;
  metric: string;
  metricLabel: string;
  previewType: 'dna' | 'radar' | 'deps' | 'scope' | 'client' | 'blueprint';
}

const DECK_CARDS: DeckCardData[] = [
  {
    id: 'dna',
    index: '01',
    title: 'Requirement DNA',
    subtitle: 'Source-linked extraction',
    description:
      'Every requirement is anchored to the exact line in your WhatsApp or Slack thread. Assumptions and missing specs are never disguised as facts.',
    accent: '#76f0e6',
    glow: 'rgba(118, 240, 230, 0.22)',
    icon: Sparkles,
    metric: '100%',
    metricLabel: 'Quoted evidence',
    previewType: 'dna',
  },
  {
    id: 'radar',
    index: '02',
    title: 'Ambiguity Radar',
    subtitle: 'Catch fuzzy language early',
    description:
      'Detects subjective phrases like “like Apple”, “ASAP”, or “budget kam hai” and turns them into crisp, tappable options before a single pixel is drawn.',
    accent: '#f5c47a',
    glow: 'rgba(245, 196, 122, 0.22)',
    icon: Radar,
    metric: '3×',
    metricLabel: 'Faster alignment',
    previewType: 'radar',
  },
  {
    id: 'deps',
    index: '03',
    title: 'Dependency Intelligence',
    subtitle: 'Know what blocks launch',
    description:
      'Maps hidden chains — copywriting, clinic hours, and payment gateways — so clients see why an unconfirmed asset shifts the delivery date.',
    accent: '#7da9ff',
    glow: 'rgba(125, 169, 255, 0.24)',
    icon: GitBranch,
    metric: '0',
    metricLabel: 'Surprise blockers',
    previewType: 'deps',
  },
  {
    id: 'scope',
    index: '04',
    title: 'Scope Risk Analyzer',
    subtitle: 'Fair boundaries, zero drama',
    description:
      'Compares new client asks against your signed v1 clauses in seconds, drafting a polite, transparent effort & timeline update automatically.',
    accent: '#fb7185',
    glow: 'rgba(251, 113, 133, 0.22)',
    icon: ShieldAlert,
    metric: '+5–8d',
    metricLabel: 'Instant delta',
    previewType: 'scope',
  },
  {
    id: 'client',
    index: '05',
    title: 'Client Decision Engine',
    subtitle: 'One link. Tap to answer.',
    description:
      'Replaces 18-message follow-up emails with an iPhone-smooth tap card. Each client answer raises the Clarity Score live in front of both teams.',
    accent: '#b29cff',
    glow: 'rgba(178, 156, 255, 0.24)',
    icon: Smartphone,
    metric: '+13',
    metricLabel: 'Clarity per tap',
    previewType: 'client',
  },
  {
    id: 'blueprint',
    index: '06',
    title: 'Living Blueprint',
    subtitle: 'Cryptographically sealed',
    description:
      'Lock any agreed snapshot with a verifiable SHA-256 version stamp. Keep one living source of truth from kickoff to launch day.',
    accent: '#34d399',
    glow: 'rgba(52, 211, 153, 0.22)',
    icon: FileCheck2,
    metric: 'v1.0',
    metricLabel: 'Immutable seal',
    previewType: 'blueprint',
  },
];

function CardMiniPreview({ type, accent }: { type: DeckCardData['previewType']; accent: string }) {
  const [selectedChip, setSelectedChip] = useState(0);

  if (type === 'dna') {
    return (
      <div className="deck-mini-stage">
        <div className="deck-mini-row">
          <span className="badge evidenced">EVIDENCED</span>
          <p>“Home, about us, doctors, and patients book appointments”</p>
        </div>
        <div className="deck-mini-row">
          <span className="badge assumed">ASSUMED</span>
          <p>“maybe before our opening next month” → exact date open</p>
        </div>
        <div className="deck-mini-row">
          <span className="badge missing">MISSING</span>
          <p>Budget range not specified in transcript</p>
        </div>
      </div>
    );
  }

  if (type === 'radar') {
    const opts = ['Minimal editorial', 'Apple product story', 'Bright clinic UI'];
    return (
      <div className="deck-mini-stage">
        <div className="deck-mini-alert">
          <span>!</span> “Something modern like that Apple site”
        </div>
        <div className="deck-mini-chips">
          {opts.map((opt, idx) => (
            <button
              key={opt}
              type="button"
              className={selectedChip === idx ? 'active' : ''}
              style={selectedChip === idx ? { borderColor: accent, color: accent } : undefined}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedChip(idx);
              }}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (type === 'deps') {
    return (
      <div className="deck-mini-stage deck-mini-flow">
        <div>
          <strong>Logo Ready</strong>
          <small>Client asset ✓</small>
        </div>
        <span>→</span>
        <div>
          <strong>Copy Pending</strong>
          <small>Blocks layout</small>
        </div>
        <span>→</span>
        <div>
          <strong>Launch Date</strong>
          <small>Locked after copy</small>
        </div>
      </div>
    );
  }

  if (type === 'scope') {
    return (
      <div className="deck-mini-stage">
        <div className="deck-mini-row">
          <span className="badge missing">SCOPE CHANGE</span>
          <p>Ask: “Also add login &amp; online payment”</p>
        </div>
        <div className="deck-mini-quote">
          “Happy to add this. Adds ~5–8 working days — sending updated estimate for sign-off.”
        </div>
      </div>
    );
  }

  if (type === 'client') {
    return (
      <div className="deck-mini-stage">
        <div className="deck-mini-score">
          <div>
            <small>CLARITY BOOST</small>
            <strong>31 → 83 / 100</strong>
          </div>
          <span style={{ background: accent }} />
        </div>
        <div className="deck-mini-bar">
          <motion.i
            initial={{ width: '31%' }}
            animate={{ width: '83%' }}
            transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
            style={{ background: accent }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="deck-mini-stage">
      <div className="deck-mini-seal">
        <span>● SEALED SNAPSHOT</span>
        <code>sha256: 9f4c28e1...a71b</code>
      </div>
      <div className="deck-mini-row">
        <span className="badge evidenced">LOCKED v1.0</span>
        <p>Signed by Priya &amp; Dev Studio · Immutable audit trail</p>
      </div>
    </div>
  );
}

export function AppleDeckShowcase({ onJumpToWorkspace }: { onJumpToWorkspace: () => void }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'deck' | 'bento'>('deck');
  const isCompact = typeof window !== 'undefined' && window.innerWidth <= 768;

  const next = () => setActiveIndex((i) => (i + 1) % DECK_CARDS.length);
  const prev = () => setActiveIndex((i) => (i - 1 + DECK_CARDS.length) % DECK_CARDS.length);

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.x < -55 || info.velocity.x < -300) {
      next();
    } else if (info.offset.x > 55 || info.velocity.x > 300) {
      prev();
    }
  };

  return (
    <section className="section appledeck-section" id="deck">
      <div className="kicker">02　/　THE APPLEDECK ENGINE SUITE</div>

      <div className="appledeck-head">
        <div>
          <h2>
            Six intelligence cards.
            <br />
            <em>One effortless deck.</em>
          </h2>
          <p>
            Swipe, click, or switch to Bento mode to inspect how BriefReady turns ambiguity into an
            agreed blueprint.
          </p>
        </div>

        <div className="deck-mode-switch" role="tablist" aria-label="AppleDeck view mode">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'deck'}
            className={viewMode === 'deck' ? 'active' : ''}
            onClick={() => setViewMode('deck')}
          >
            <Layers size={14} /> AppleDeck
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'bento'}
            className={viewMode === 'bento' ? 'active' : ''}
            onClick={() => setViewMode('bento')}
          >
            <LayoutGrid size={14} /> Bento Grid
          </button>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {viewMode === 'deck' ? (
          <motion.div
            key="deck-view"
            className="appledeck-stage-wrap"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.3 }}
          >
            <div className="appledeck-pills">
              {DECK_CARDS.map((c, idx) => (
                <button
                  key={c.id}
                  type="button"
                  className={`deck-pill ${idx === activeIndex ? 'active' : ''}`}
                  onClick={() => setActiveIndex(idx)}
                >
                  <span>{c.index}</span>
                  {c.title}
                </button>
              ))}
            </div>

            <div className="appledeck-stack">
              {DECK_CARDS.map((card, idx) => {
                const offset = (idx - activeIndex + DECK_CARDS.length) % DECK_CARDS.length;
                const isFront = offset === 0;
                const isVisible = offset <= (isCompact ? 2 : 3);

                if (!isVisible) return null;

                const Icon = card.icon;

                return (
                  <motion.article
                    key={card.id}
                    className={`appledeck-card ${isFront ? 'is-front' : ''}`}
                    style={{
                      zIndex: DECK_CARDS.length - offset,
                      boxShadow: isFront
                        ? `0 28px 70px rgba(0,0,0,0.42), 0 0 48px ${card.glow}`
                        : undefined,
                    }}
                    animate={{
                      scale: 1 - offset * 0.04,
                      y: offset * (isCompact ? 14 : 18),
                      x: isCompact ? 0 : offset * 12,
                      opacity: 1 - offset * (isCompact ? 0.3 : 0.22),
                      rotateZ: isCompact || offset === 0 ? 0 : offset * 0.9,
                    }}
                    transition={{ type: 'spring', stiffness: 250, damping: 24 }}
                    drag={isFront ? 'x' : false}
                    dragConstraints={{ left: 0, right: 0 }}
                    dragElastic={0.28}
                    onDragEnd={isFront ? handleDragEnd : undefined}
                    onClick={() => {
                      if (!isFront) setActiveIndex(idx);
                    }}
                    whileHover={isFront ? { y: -4 } : undefined}
                  >
                    <div className="deck-card-top">
                      <div className="deck-card-badge" style={{ color: card.accent, borderColor: card.glow }}>
                        <Icon size={16} />
                        <span>ENGINE {card.index}</span>
                      </div>
                      <div className="deck-card-metric">
                        <strong style={{ color: card.accent }}>{card.metric}</strong>
                        <small>{card.metricLabel}</small>
                      </div>
                    </div>

                    <div className="deck-card-body">
                      <div>
                        <small className="deck-subtitle">{card.subtitle}</small>
                        <h3>{card.title}</h3>
                        <p>{card.description}</p>
                        <button
                          type="button"
                          className="deck-try-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpToWorkspace();
                          }}
                        >
                          Test in Live Studio <ArrowUpRight size={14} />
                        </button>
                      </div>

                      <CardMiniPreview type={card.previewType} accent={card.accent} />
                    </div>
                  </motion.article>
                );
              })}
            </div>

            <div className="appledeck-controls">
              <button type="button" onClick={prev} aria-label="Previous card">
                <ChevronLeft size={18} />
              </button>
              <div className="deck-dots">
                {DECK_CARDS.map((c, idx) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={`Jump to ${c.title}`}
                    className={idx === activeIndex ? 'active' : ''}
                    onClick={() => setActiveIndex(idx)}
                  />
                ))}
              </div>
              <button type="button" onClick={next} aria-label="Next card">
                <ChevronRight size={18} />
              </button>
              <span className="deck-swipe-hint">DRAG CARD OR USE ARROWS</span>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="bento-view"
            className="appledeck-bento"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.3 }}
          >
            {DECK_CARDS.map((card, i) => {
              const Icon = card.icon;
              return (
                <motion.div
                  key={card.id}
                  className={`bento-card ${i === 0 || i === 3 ? 'bento-wide' : ''}`}
                  whileHover={{ y: -5, scale: 1.01 }}
                  transition={{ type: 'spring', stiffness: 280, damping: 20 }}
                  onClick={() => {
                    setActiveIndex(i);
                    setViewMode('deck');
                  }}
                >
                  <div className="bento-top">
                    <span className="bento-icon" style={{ color: card.accent, borderColor: card.glow }}>
                      <Icon size={17} />
                    </span>
                    <small>{card.index}</small>
                    <strong style={{ color: card.accent }}>{card.metric}</strong>
                  </div>
                  <h3>{card.title}</h3>
                  <p>{card.description}</p>
                  <span className="bento-open">
                    Inspect in Deck <ArrowUpRight size={13} />
                  </span>
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
