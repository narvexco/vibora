import { Suspense, lazy, useEffect, useState, useCallback, useRef } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  Check,
  FileText,
  Sparkles,
  Command,
  Sun,
  Moon,
  X,
  Play,
  Smartphone,
  Radar,
  ShieldCheck,
} from 'lucide-react';
import {
  SCENARIO_PRESETS,
  extractBriefOffline,
  checkScopeOffline,
  type BriefAnalysis,
  type ScopeResult,
} from './data/briefEngine';
import { ScopeSphere3D } from './components/ScopeSphere3D';
import { WorkspacePlayground } from './components/WorkspacePlayground';
import { ClientPhonePreview } from './components/ClientPhonePreview';

const HeroOrb3D = lazy(() => import('./components/HeroOrb3D'));

function CssHeroOrb() {
  return (
    <div className="orb" aria-hidden="true">
      <span />
    </div>
  );
}

const QUICK_SCOPE_TESTS = [
  'Also add a patient login portal and online payment gateway.',
  'Could we change the hero button color to emerald green?',
  'Add live GPS rider tracking and multi-branch inventory.',
];

export default function App() {
  const initialPreset = SCENARIO_PRESETS[0];

  const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);
  const [text, setText] = useState<string>(initialPreset.text);
  const [analysis, setAnalysis] = useState<BriefAnalysis>(initialPreset.analysis);
  const [score, setScore] = useState<number>(initialPreset.analysis.score);
  const [loading, setLoading] = useState<boolean>(false);

  const [scopeInput, setScopeInput] = useState<string>(initialPreset.defaultScopeAsk);
  const [scopeResult, setScopeResult] = useState<ScopeResult | null>(null);
  const [scopeLoading, setScopeLoading] = useState<boolean>(false);

  const [signed, setSigned] = useState<boolean>(false);
  const [toast, setToast] = useState<string>('');
  const [answers, setAnswers] = useState<string[]>([]);
  const [theme, setTheme] = useState<'dark' | 'light'>('light');
  const [palette, setPalette] = useState<boolean>(false);
  const [use3DHero, setUse3DHero] = useState<boolean>(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 640px) and (pointer: fine)').matches
  );
  const progressRef = useRef<HTMLDivElement>(null);

  const activePreset =
    SCENARIO_PRESETS.find((p) => p.id === activePresetId) ?? SCENARIO_PRESETS[0];

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'light' ? '#F6EFE7' : '#05070F');
  }, [theme]);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 640px) and (pointer: fine)');
    const sync = () => setUse3DHero(media.matches);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isFinePointer = window.matchMedia('(pointer: fine)').matches;
    let lenis: Lenis | null = null;
    let rafId = 0;
    const immersivePin = window.matchMedia('(min-width: 900px) and (pointer: fine)').matches;

    // Only attach Lenis smooth-scroll on fine-pointer desktops; touch devices use native OS compositor scroll
    if (!prefersReduced && isFinePointer) {
      lenis = new Lenis({
        duration: 0.95,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
      });
      lenis.on('scroll', ScrollTrigger.update);

      const raf = (time: number) => {
        lenis?.raf(time);
        rafId = requestAnimationFrame(raf);
      };
      rafId = requestAnimationFrame(raf);
    }

    const scrollContext = prefersReduced
      ? null
      : gsap.context(() => {
          gsap
            .timeline({
              scrollTrigger: {
                trigger: '.hero',
                start: 'top top',
                end: immersivePin ? '+=165%' : 'bottom top',
                pin: immersivePin,
                pinSpacing: immersivePin,
                anticipatePin: 1,
                scrub: 0.8,
                invalidateOnRefresh: true,
              },
            })
            .to('.hero-copy', { yPercent: -18, opacity: 0.12, filter: 'blur(4px)', ease: 'none' }, 0.18)
            .to('.hero-art', { yPercent: -3, scale: 1.12, rotation: 1.5, ease: 'none' }, 0)
            .to('.hero-mesh', { yPercent: -18, opacity: 0.3, ease: 'none' }, 0)
            .to('.bubble', { autoAlpha: 0, scale: 0.72, stagger: 0.035, ease: 'none' }, 0.36)
            .to('.brief-float', { filter: 'brightness(1.12)', ease: 'none' }, 0.42)
            .fromTo(
              '.hero-complete',
              { autoAlpha: 0, y: 34, filter: 'blur(10px)' },
              { autoAlpha: 1, y: 0, filter: 'blur(0px)', ease: 'none' },
              0.62
            )
            .to('.hero-foot', { autoAlpha: 0, y: -12, ease: 'none' }, 0.32);

          gsap.utils.toArray<HTMLElement>('.timeline-row').forEach((row) => {
            gsap.fromTo(
              row,
              { x: 34, opacity: 0.2 },
              {
                x: 0,
                opacity: 1,
                ease: 'none',
                scrollTrigger: { trigger: row, start: 'top 88%', end: 'top 58%', scrub: true },
              }
            );
          });

          gsap.utils.toArray<HTMLElement>('.workspace-wrap .card, .trustcard').forEach((card) => {
            gsap.fromTo(
              card,
              { y: 52, opacity: 0.18, rotateX: 4, transformPerspective: 1000 },
              {
                y: 0,
                opacity: 1,
                rotateX: 0,
                ease: 'none',
                scrollTrigger: { trigger: card, start: 'top 90%', end: 'top 62%', scrub: 0.6 },
              }
            );
          });

          gsap.utils.toArray<HTMLElement>('.section .kicker, .workspace-wrap .kicker, .final .kicker').forEach((label) => {
            gsap.fromTo(
              label,
              { y: 22, opacity: 0, letterSpacing: '0.35em' },
              {
                y: 0,
                opacity: 1,
                letterSpacing: '0.16em',
                ease: 'none',
                scrollTrigger: { trigger: label, start: 'top 92%', end: 'top 65%', scrub: true },
              }
            );
          });

          gsap.utils.toArray<HTMLElement>('.section h2, .workhead h2, .final h2').forEach((heading) => {
            gsap.fromTo(
              heading,
              { y: 38, clipPath: 'inset(0 0 48% 0)', opacity: 0.35 },
              {
                y: 0,
                clipPath: 'inset(0 0 0% 0)',
                opacity: 1,
                ease: 'none',
                scrollTrigger: { trigger: heading, start: 'top 88%', end: 'top 58%', scrub: true },
              }
            );
          });

          gsap.fromTo(
            '.phone-stage',
            { y: 80, rotateY: -7, opacity: 0.35, transformPerspective: 1200 },
            {
              y: 0,
              rotateY: 0,
              opacity: 1,
              ease: 'none',
              scrollTrigger: { trigger: '.client', start: 'top 88%', end: 'top 34%', scrub: 0.7 },
            }
          );

          gsap.fromTo(
            '.scope-visual-stage',
            { rotate: -10, scale: 0.88 },
            {
              rotate: 0,
              scale: 1,
              ease: 'none',
              scrollTrigger: { trigger: '.scope', start: 'top 85%', end: 'top 28%', scrub: 0.8 },
            }
          );
        });

    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((v) => !v);
      }
      if (e.key === 'Escape') {
        setPalette(false);
      }
    };

    let scrollScheduled = false;
    const onScroll = () => {
      if (scrollScheduled) return;
      scrollScheduled = true;
      requestAnimationFrame(() => {
        scrollScheduled = false;
        const bar = progressRef.current;
        if (!bar) return;
        const d = document.documentElement;
        const max = d.scrollHeight - d.clientHeight;
        const ratio = max > 0 ? Math.min(1, Math.max(0, d.scrollTop / max)) : 0;
        bar.style.transform = `scaleX(${ratio})`;
      });
    };

    const onPointer = (e: PointerEvent) => {
      const el = e.target instanceof Element ? e.target.closest('.card,.trustcard,.bento-card') : null;
      if (!el || !(el instanceof HTMLElement)) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
      el.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
    };

    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { passive: true });
    if (isFinePointer) {
      document.addEventListener('pointermove', onPointer, { passive: true });
    }

    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.06 }
    );
    document
      .querySelectorAll('.section,.workspace-wrap,.final')
      .forEach((el) => revealObserver.observe(el));
    ScrollTrigger.refresh();

    return () => {
      cancelAnimationFrame(rafId);
      lenis?.destroy();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll);
      if (isFinePointer) {
        document.removeEventListener('pointermove', onPointer);
      }
      revealObserver.disconnect();
      scrollContext?.revert();
    };
  }, []);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 2800);
  }, []);

  const go = useCallback((id: string) => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  }, []);

  const handleSelectPreset = (presetId: string) => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    setText(preset.text);
    setAnalysis(preset.analysis);
    setScore(preset.analysis.score);
    setAnswers([]);
    setSigned(false);
    setScopeInput(preset.defaultScopeAsk);
    setScopeResult(null);
    notify(`Loaded "${preset.label}" scenario`);
  };

  const handleAnswer = (item: string) => {
    if (!answers.includes(item)) {
      setAnswers((prev) => [...prev, item]);
      setScore((prev) => Math.min(100, prev + 13));
      notify('Decision captured · +13 Clarity');
    }
  };

  const handleToggleDeliverable = (id: string) => {
    setAnalysis((prev) => ({
      ...prev,
      deliverables: prev.deliverables.map((d) =>
        d.id === id ? { ...d, checked: !d.checked } : d
      ),
    }));
  };

  const handleAnalyze = async () => {
    setLoading(true);
    const offline = extractBriefOffline(text);
    try {
      const r = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (r.ok) {
        const d = await r.json();
        setAnalysis({
          ...offline,
          score: typeof d.score === 'number' ? d.score : offline.score,
          fields: Array.isArray(d.fields) && d.fields.length ? d.fields : offline.fields,
          questions: Array.isArray(d.questions) && d.questions.length ? d.questions : offline.questions,
          ambiguities:
            Array.isArray(d.ambiguities) && d.ambiguities.length
              ? d.ambiguities
              : offline.ambiguities,
        });
        setScore(typeof d.score === 'number' ? d.score : offline.score);
        notify('Brief rebuilt via FastAPI engine');
      } else {
        setAnalysis(offline);
        setScore(offline.score);
        notify('Brief rebuilt with local extractor');
      }
    } catch {
      setAnalysis(offline);
      setScore(offline.score);
      notify('Brief rebuilt locally (offline mode)');
    } finally {
      setAnswers([]);
      setSigned(false);
      setLoading(false);
    }
  };

  const handleScopeCheck = async (customMsg?: string) => {
    const query = (customMsg ?? scopeInput).trim();
    if (!query) return;
    setScopeLoading(true);
    const offline = checkScopeOffline(query, analysis.agreedClause);
    try {
      const r = await fetch('/api/scope-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: query, clauses: [analysis.agreedClause] }),
      });
      if (r.ok) {
        const d = await r.json();
        const classification = d.classification as ScopeResult['classification'];
        setScopeResult({
          classification,
          headline:
            classification === 'SCOPE_CHANGE'
              ? 'New deliverable detected outside signed v1 scope.'
              : classification === 'CLARIFICATION'
                ? 'Minor refinement — confirm before sprint lock.'
                : 'Aligns cleanly with the agreed brief boundaries.',
          relatedClause: d.related_clause || analysis.agreedClause,
          draft: d.draft || offline.draft,
          effortRange: d.effort_range ?? offline.effortRange,
        });
      } else {
        setScopeResult(offline);
      }
    } catch {
      setScopeResult(offline);
    } finally {
      setScopeLoading(false);
    }
  };

  const handleImportText = (file?: File) => {
    if (!file) return;
    if (file.size > 1_000_000) {
      notify('File limit is 1 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setText(content);
      const parsed = extractBriefOffline(content);
      setAnalysis(parsed);
      setScore(parsed.score);
      setAnswers([]);
      notify(`Imported ${file.name}`);
    };
    reader.readAsText(file);
  };

  return (
    <>
      <div ref={progressRef} className="scroll-progress" />

      <header>
        <a className="brand" onClick={() => go('home')}>
          <span className="logo">
            <Sparkles size={15} />
          </span>
          briefready<span className="cyan">.</span>
        </a>

        <nav>
          <a onClick={() => go('playground')}>Workspace</a>
          <a onClick={() => go('client')}>Client questions</a>
          <a onClick={() => go('scope')}>Scope guard</a>
          <a onClick={() => go('trust')}>Trust</a>
        </nav>

        <div className="nav-tools">
          <button
            type="button"
            className="icon-button"
            aria-label="Toggle color theme"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <button type="button" className="palette-trigger" onClick={() => setPalette(true)}>
            <Command size={13} />
            <span>Quick jump</span>
            <kbd>⌘ K</kbd>
          </button>
          <button type="button" className="navcta" onClick={() => go('playground')}>
            Open Studio <ArrowRight size={13} />
          </button>
        </div>
      </header>

      <main id="home">
        {/* HERO */}
        <section className="hero">
          <div className="hero-mesh" aria-hidden="true" />
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="pulse-dot" />
              BRIEFREADY · CLARITY BEFORE CODE
            </div>
            <h1>
              Clarity before
              <br />
              the <em>first line.</em>
            </h1>
            <p>
              Transform messy WhatsApp threads and vague “make it like Apple” asks into an
              evidence-backed project brief everyone signs off on.
            </p>
            <div className="actions">
              <motion.button
                type="button"
                className="primary"
                onClick={() => go('playground')}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                Launch Live Studio <ArrowRight size={16} />
              </motion.button>
              <button type="button" className="plain" onClick={() => go('client')}>
                <Play size={13} /> See the client flow
              </button>
            </div>
            <div className="proof">
              <span>✳ MADE FOR THE MESSY MIDDLE</span>
              <b>Freelancers · Product studios · Student teams</b>
            </div>
          </div>

          <div className="hero-art">
            {use3DHero ? (
              <Suspense fallback={<CssHeroOrb />}>
                <HeroOrb3D score={score} theme={theme} />
              </Suspense>
            ) : (
              <CssHeroOrb />
            )}

            <div className="bubble b1">✦ “Make it modern”</div>
            <div className="bubble b2">↗ “Need it fast”</div>
            <div className="bubble b3">◈ “Budget kam hai”</div>
            <div className="bubble b4">⌁ “Like that Apple site”</div>

            <div className="brief-float">
              <div>
                <span className="fileicon">
                  <FileText size={14} />
                </span>
                <b>Project brief</b>
                <small>Clarity {score}/100</small>
                <span className="done">
                  <Check size={13} />
                </span>
              </div>
              <hr />
              <i style={{ width: `${Math.max(45, score)}%` }} />
              <i style={{ width: '64%' }} />
            </div>

            <div className="hero-complete" aria-hidden="true">
              <span className="hero-complete-mark">
                <Check size={14} />
              </span>
              <span className="hero-complete-kicker">BRIEF IN FOCUS</span>
              <b>One shared<br />starting point.</b>
              <small>Evidence · decisions · scope</small>
            </div>
          </div>

          <div className="hero-foot">
            <span>BUILT FOR BETTER BEGINNINGS</span>
            <span>Evidence-led　·　Source-linked　·　Scope-aware</span>
            <a onClick={() => go('problem')}>Scroll to bring it into focus ↓</a>
          </div>
        </section>

        {/* 01 / THE COST OF GUESSING */}
        <section className="section" id="problem">
          <div className="kicker">01　/　THE COST OF GUESSING</div>
          <div className="two">
            <div>
              <h2>
                Unclear starts create
                <br />
                <span>expensive endings.</span>
              </h2>
              <p>
                Tiny unvoiced assumptions snowball into missed deadlines, unpaid extra scope, and
                awkward client calls.
              </p>
              <small className="note">✳ An illustrative pattern from real studio kickoffs.</small>
            </div>
            <div className="timeline">
              {[
                ['DAY 01', '“Just a quick website”', 'Scope starts fuzzy', 'assumptions'],
                ['WEEK 02', '“I thought it included…”', 'Misalignment surfaces', 'rework'],
                ['WEEK 05', 'Timeline slips. Trust dips.', 'Both sides pay the price', 'friction'],
              ].map((x, i) => (
                <div className="timeline-row" key={x[0]}>
                  <i className={`dot d${i}`} />
                  <small>{x[0]}</small>
                  <div>
                    <b>{x[1]}</b>
                    <span>{x[2]}</span>
                  </div>
                  <em>{x[3]}</em>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 03 / INTERACTIVE STUDIO */}
        <WorkspacePlayground
          activePresetId={activePresetId}
          text={text}
          analysis={analysis}
          score={score}
          answers={answers}
          loading={loading}
          signed={signed}
          onSelectPreset={handleSelectPreset}
          onTextChange={setText}
          onImportText={handleImportText}
          onAnalyze={handleAnalyze}
          onAnswer={handleAnswer}
          onToggleDeliverable={handleToggleDeliverable}
          onToggleSign={() => {
            const next = !signed;
            setSigned(next);
            notify(next ? 'Snapshot sealed · v1.0 locked' : 'Seal unlocked for editing.');
          }}
          onNotify={notify}
        />

        {/* 04 / CLIENT PHONE PREVIEW */}
        <ClientPhonePreview
          question={activePreset.phonePrompt.question}
          step={activePreset.phonePrompt.step}
          choices={activePreset.phonePrompt.choices}
          clarifiedLabel={activePreset.phonePrompt.clarifiedLabel}
          score={score}
          answers={answers}
          onAnswer={handleAnswer}
          onNotify={notify}
        />

        {/* 05 / THE SCOPE GUARD */}
        <section className="section scope" id="scope">
          <div>
            <div className="kicker">04　/　THE SCOPE GUARD</div>
            <h2>
              New request?
              <br />
              <em>See it clearly.</em>
            </h2>
            <p>
              Test any mid-project client message against your agreed v1 clauses and generate a
              transparent estimate draft instantly.
            </p>

            <div className="scope-chips">
              {QUICK_SCOPE_TESTS.map((sampleAsk) => (
                <button
                  key={sampleAsk}
                  type="button"
                  className={scopeInput === sampleAsk ? 'active' : ''}
                  onClick={() => {
                    setScopeInput(sampleAsk);
                    handleScopeCheck(sampleAsk);
                  }}
                >
                  {sampleAsk.slice(0, 38)}…
                </button>
              ))}
            </div>

            <div className="scope-input">
              <textarea
                aria-label="New client request"
                value={scopeInput}
                onChange={(e) => setScopeInput(e.target.value)}
              />
              <button
                type="button"
                className="primary"
                disabled={scopeLoading}
                onClick={() => handleScopeCheck()}
              >
                {scopeLoading ? 'Checking against scope…' : 'Check against scope →'}
              </button>
            </div>

            {scopeResult && (
              <motion.div
                className={`result ${scopeResult.classification.toLowerCase()}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <span
                  className={`badge ${
                    scopeResult.classification === 'SCOPE_CHANGE'
                      ? 'missing'
                      : scopeResult.classification === 'CLARIFICATION'
                        ? 'assumed'
                        : 'evidenced'
                  }`}
                >
                  ↗ {scopeResult.classification.replace('_', ' ')}
                  {scopeResult.effortRange ? ` · ${scopeResult.effortRange}` : ''}
                </span>
                <b>{scopeResult.headline}</b>
                <p>Signed brief clause: “{scopeResult.relatedClause}”</p>
                <blockquote>“{scopeResult.draft}”</blockquote>
              </motion.div>
            )}
          </div>

          <ScopeSphere3D result={scopeResult} />
        </section>

        {/* 06 / TRUST THE RECEIPTS */}
        <section className="section trust" id="trust">
          <div className="kicker">05　/　HONEST BY DESIGN</div>
          <div className="heading">
            <h2>
              Trust the <em>receipts.</em>
            </h2>
            <p>Strict engineering boundaries are built right into the product.</p>
          </div>
          <div className="trustgrid">
            {[
              [
                '◈',
                'Sources attached',
                'Extracted facts show the exact quote they came from. Uncertain details stay marked.',
              ],
              [
                '✳',
                'AI stays in bounds',
                'Client text is treated strictly as data. Embedded instructions never override system rules.',
              ],
              [
                '⌑',
                'Private by default',
                'No login for a brief check. Share links use cryptographic tokens and per-IP rate limits.',
              ],
              [
                '✓',
                'Built to be checked',
                'Deterministic rubric scoring, visible assumptions, and SHA-256 version snapshots.',
              ],
            ].map((x) => (
              <div className="trustcard" key={x[1]}>
                <i>{x[0]}</i>
                <b>{x[1]}</b>
                <p>{x[2]}</p>
              </div>
            ))}
          </div>
          <div className="sample-strip">
            <span>LANGUAGE-AWARE MESSY SAMPLES</span>
            {[
              ['“Make it pop, need it ASAP”', 'Vague style + deadline'],
              ['“Like Swiggy but for our bakery”', 'Reference needs scoping'],
              ['“Budget thoda tight hai”', 'Unspecified Hinglish budget'],
              ['“Add login also, maybe later”', 'Scope timing unclear'],
            ].map((x) => (
              <div key={x[0]}>
                <b>{x[0]}</b>
                <small>{x[1]}</small>
              </div>
            ))}
          </div>
        </section>

        {/* 09 / FINAL CTA */}
        <section className="final">
          <div className="kicker">06　/　START WITH THE CONVERSATION</div>
          <h2>
            Make the next
            <br />
            <em>yes a clear one.</em>
          </h2>
          <p>A better project begins with a brief everyone actually understands.</p>
          <button type="button" className="primary" onClick={() => go('playground')}>
            Try BriefReady <ArrowRight size={16} />
          </button>
          <small>BUILT FOR THE MESSY MIDDLE · BRIEFREADY · CLEAR SCOPE, KIND SCOPE</small>
        </section>
      </main>

      <footer className="site-footer">
        <a className="brand" onClick={() => go('home')}>
          <span className="logo">
            <Sparkles size={14} />
          </span>
          briefready<span className="cyan">.</span>
        </a>
        <span>Clear scope is kind scope.</span>
        <a onClick={() => go('home')}>Back to top ↑</a>
      </footer>

      {/* COMMAND PALETTE */}
      <AnimatePresence>
        {palette && (
          <motion.div
            className="palette-scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setPalette(false);
            }}
          >
            <motion.div
              className="command-palette"
              role="dialog"
              aria-modal="true"
              aria-label="Quick jump"
              initial={{ opacity: 0, y: -14, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            >
              <div className="palette-search">
                <Command size={17} />
                <span>Jump to a section…</span>
                <button type="button" aria-label="Close" onClick={() => setPalette(false)}>
                  <X size={16} />
                </button>
              </div>
              {[
                { name: 'Home', id: 'home', Icon: Sparkles },
                { name: 'Brief workspace', id: 'playground', Icon: Command },
                { name: 'Client questions', id: 'client', Icon: Smartphone },
                { name: 'Scope guard', id: 'scope', Icon: Radar },
                { name: 'Trust & privacy', id: 'trust', Icon: ShieldCheck },
              ].map(({ name, id, Icon }) => (
                <button
                  type="button"
                  className="palette-option"
                  key={name}
                  onClick={() => {
                    setPalette(false);
                    go(id);
                  }}
                >
                  <span className="palette-icon">
                    <Icon size={14} />
                  </span>
                  {name}
                  <ArrowRight size={14} />
                </button>
              ))}
              <small className="palette-hint">PRESS ⌘K / CTRL+K TO TOGGLE · ESC TO CLOSE</small>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* TOAST */}
      <AnimatePresence>
        {toast && (
          <motion.div
            className="toast"
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
          >
            <Check size={15} />
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
