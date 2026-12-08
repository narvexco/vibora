import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Check,
  LockKeyhole,
  MessageCircle,
  Plus,
  Shield,
  WandSparkles,
  Upload,
  Sparkles,
  ChevronDown,
} from 'lucide-react';
import {
  SCENARIO_PRESETS,
  computeQuickHash,
  type BriefAnalysis,
  type DeliverableItem,
} from '../data/briefEngine';

interface WorkspacePlaygroundProps {
  activePresetId: string;
  text: string;
  analysis: BriefAnalysis;
  score: number;
  answers: string[];
  loading: boolean;
  signed: boolean;
  onSelectPreset: (presetId: string) => void;
  onTextChange: (next: string) => void;
  onImportText: (file?: File) => void;
  onAnalyze: () => void;
  onAnswer: (item: string) => void;
  onToggleDeliverable: (id: string) => void;
  onToggleSign: () => void;
  onNotify: (msg: string) => void;
}

export function WorkspacePlayground({
  activePresetId,
  text,
  analysis,
  score,
  answers,
  loading,
  signed,
  onSelectPreset,
  onTextChange,
  onImportText,
  onAnalyze,
  onAnswer,
  onToggleDeliverable,
  onToggleSign,
  onNotify,
}: WorkspacePlaygroundProps) {
  const [openAmbIndex, setOpenAmbIndex] = useState<number>(0);

  const sealedHash = computeQuickHash(text + score + answers.join('|'));
  const checkedCount = analysis.deliverables.filter((d: DeliverableItem) => d.checked).length;

  return (
    <section className="workspace-wrap" id="playground">
      <div className="workhead">
        <div>
          <div className="kicker">02　/　THE BRIEF WORKSPACE</div>
          <h2>
            From messy chat to <em>clear.</em>
          </h2>
          <p>Switch presets or paste your own WhatsApp transcript. Works seamlessly offline or with FastAPI.</p>
        </div>

        <div className="workhead-right">
          <div className="preset-pills" role="group" aria-label="Sample conversations">
            {SCENARIO_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`preset-pill ${activePresetId === preset.id ? 'active' : ''}`}
                onClick={() => onSelectPreset(preset.id)}
              >
                <span>{preset.label}</span>
                <small>{preset.tag}</small>
              </button>
            ))}
          </div>
          <span className="live">
            <i className="live-dot" /> INTERACTIVE STUDIO
          </span>
        </div>
      </div>

      <div className="workspace">
        {/* Panel 01: Transcript Input */}
        <motion.div
          className="card input-card"
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.45 }}
        >
          <div className="panelhead">
            <span>01</span>
            <b>Drop in the conversation</b>
            <small>PRIVATE BY DESIGN</small>
          </div>

          <div className="tabs">
            <span>
              <MessageCircle size={14} /> Chat transcript
            </span>
            <label className="import-label">
              <Upload size={12} /> Import .txt
              <input
                type="file"
                accept=".txt,text/plain"
                hidden
                onChange={(e) => onImportText(e.target.files?.[0])}
              />
            </label>
            <button type="button" onClick={() => onSelectPreset('clinic')}>
              Reset sample
            </button>
          </div>

          <textarea
            aria-label="Client conversation"
            maxLength={15000}
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            placeholder="Paste WhatsApp, Slack, or email messages here..."
          />

          <div className="inputfoot">
            <span>{text.length.toLocaleString()} / 15,000 characters</span>
            <span>
              <Shield size={12} /> Treated strictly as data
            </span>
          </div>

          <motion.button
            type="button"
            className="primary build"
            onClick={onAnalyze}
            disabled={loading || text.trim().length === 0}
            whileTap={{ scale: 0.985 }}
          >
            {loading ? 'Reading between the lines…' : 'Build my brief'}
            <WandSparkles size={15} />
          </motion.button>

          <small className="privacy">
            <LockKeyhole size={12} /> Deterministic extraction runs locally if backend API is offline.
          </small>
        </motion.div>

        {/* Panel 02: Living Brief & Score */}
        <motion.div
          className="card brief-card"
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.45, delay: 0.05 }}
        >
          <div className="panelhead">
            <span>02</span>
            <b>Your living brief</b>
            <small className="ai">
              <Sparkles size={11} /> EXPLAINABLE · REVIEW SOURCES
            </small>
          </div>

          <div className="scorerow">
            <div
              className={`gauge ${score >= 80 ? 'is-ready' : ''}`}
              style={{ '--pct': `${score * 3.6}deg` } as React.CSSProperties}
            >
              <motion.b
                key={score}
                initial={{ scale: 0.85, opacity: 0.5 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 18 }}
              >
                {score}
              </motion.b>
              <small>CLARITY</small>
            </div>
            <div>
              <small className="status">
                {score >= 90 ? 'CRYSTAL CLEAR' : score >= 80 ? 'READY TO ALIGN' : 'ROOM TO CLARIFY'}
              </small>
              <b>
                {score >= 90
                  ? 'Locked and crystal clear.'
                  : score >= 80
                    ? 'Strong alignment — ready to seal.'
                    : 'A promising first draft.'}
              </b>
              <p>Rule-based scoring; answer questions or resolve ambiguities to raise clarity.</p>
              <div className="bar">
                <i style={{ width: `${score}%` }} />
              </div>
            </div>
          </div>

          <div className="legend">
            <span className="ev">● EVIDENCED</span>
            <span className="as">◒ ASSUMED</span>
            <span className="mi">○ MISSING</span>
          </div>

          <div className="fields">
            {analysis.fields.slice(0, 6).map((field, i) => (
              <div className="field" key={`${field.name}-${i}`}>
                <span className={`badge ${field.status.toLowerCase()}`}>{field.status}</span>
                <div>
                  <b>{field.name}</b>
                  <p>{field.value}</p>
                  {field.quote && <small>“{field.quote}”</small>}
                </div>
                <i>0{i + 1}</i>
              </div>
            ))}
          </div>

          <div className="questions">
            <div className="qhead">
              <b>
                <MessageCircle size={14} /> QUESTIONS THAT MATTER
              </b>
              <span>{Math.max(0, analysis.questions.length - answers.filter((a) => analysis.questions.includes(a)).length)} OPEN</span>
            </div>
            {analysis.questions.slice(0, 3).map((q, i) => {
              const answered = answers.includes(q);
              return (
                <div className={`qrow ${answered ? 'is-answered' : ''}`} key={q}>
                  <small>0{i + 1}</small>
                  <span>{q}</span>
                  <button
                    type="button"
                    aria-label={answered ? 'Answered' : 'Mark clarified'}
                    onClick={() => onAnswer(q)}
                  >
                    {answered ? <Check size={14} /> : <Plus size={14} />}
                  </button>
                </div>
              );
            })}
          </div>
        </motion.div>

        {/* Panel 03: Ambiguity Radar */}
        <motion.div
          className="card ambiguity"
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.45, delay: 0.1 }}
        >
          <div className="panelhead">
            <span>03</span>
            <b>Ambiguity radar</b>
            <small>{analysis.ambiguities.length} NEED CLARITY</small>
          </div>
          <p>Tap an option to replace subjective phrasing with a concrete decision.</p>

          {analysis.ambiguities.map((item, i) => {
            const isOpen = openAmbIndex === i;
            return (
              <div className={`amb-item ${isOpen ? 'open' : ''}`} key={item.text}>
                <button
                  type="button"
                  className="amb-trigger"
                  onClick={() => setOpenAmbIndex(isOpen ? -1 : i)}
                >
                  <i>!</i>
                  <span>“{item.text}”</span>
                  <ChevronDown size={14} className={isOpen ? 'rotated' : ''} />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      className="amb-body"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22 }}
                    >
                      <p>{item.why}</p>
                      <div className="options">
                        {item.options.map((opt, j) => {
                          const picked = answers.includes(opt);
                          return (
                            <button
                              key={opt}
                              type="button"
                              className={picked ? 'picked' : ''}
                              onClick={() => onAnswer(opt)}
                            >
                              <span>{String.fromCharCode(65 + j)}</span>
                              {opt}
                              {picked && <Check size={13} className="picked-check" />}
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </motion.div>

        {/* Panel 04: First pass deliverables */}
        <motion.div
          className="card deliverables"
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.45, delay: 0.15 }}
        >
          <div className="panelhead">
            <span>04</span>
            <b>First pass deliverables</b>
            <button
              type="button"
              onClick={() => onNotify(`${checkedCount} deliverables locked into current scope.`)}
              aria-label="Sync checklist"
            >
              <Check size={13} />
            </button>
          </div>
          <p>Suggested from the conversation; toggle to include in v1.</p>

          {analysis.deliverables.map((d) => (
            <label className="deliverable" key={d.id}>
              <input
                type="checkbox"
                checked={d.checked}
                onChange={() => onToggleDeliverable(d.id)}
              />
              <span>{d.label}</span>
              <small>{d.estimate}</small>
            </label>
          ))}

          <div className="effort">
            ◷ Early effort · {analysis.effortRange}
            <small>ESTIMATE</small>
          </div>
        </motion.div>
      </div>

      <div className="workspace-foot">
        <span>
          <Shield size={15} />
          {signed
            ? `Immutable snapshot sealed · sha256:${sealedHash}`
            : 'Every field has a source, assumption or open question.'}
        </span>
        <motion.button
          type="button"
          className={signed ? 'primary' : 'seal'}
          onClick={onToggleSign}
          whileTap={{ scale: 0.97 }}
        >
          {signed ? <Check size={15} /> : <LockKeyhole size={15} />}
          {signed ? 'Version sealed · v1.0' : 'Seal this version'}
        </motion.button>
      </div>
    </section>
  );
}
