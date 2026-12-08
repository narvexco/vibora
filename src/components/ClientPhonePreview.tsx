import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, Sparkles, ArrowRight } from 'lucide-react';

interface ClientPhonePreviewProps {
  question: string;
  step: string;
  choices: string[];
  clarifiedLabel: string;
  score: number;
  answers: string[];
  onAnswer: (choice: string) => void;
  onNotify: (msg: string) => void;
}

export function ClientPhonePreview({
  question,
  step,
  choices,
  clarifiedLabel,
  score,
  answers,
  onAnswer,
  onNotify,
}: ClientPhonePreviewProps) {
  const [islandPulse, setIslandPulse] = useState<string | null>(null);

  const handleSelect = (choice: string) => {
    const already = answers.includes(choice);
    onAnswer(choice);
    if (!already) {
      setIslandPulse('+13 Clarity');
      setTimeout(() => setIslandPulse(null), 2100);
    }
  };

  return (
    <section className="section client" id="client">
      <div>
        <div className="kicker">03　/　CLIENT QUESTIONS</div>
        <h2>
          Clarity is a
          <br />
          <em>conversation.</em>
        </h2>
        <p>
          Share one clean link. Clients answer a few focused questions, and their decisions update
          the brief right away.
        </p>
        <ul>
          <li>✓ No client account or app install</li>
          <li>✓ Real-time clarity gauge updates</li>
          <li>✓ Immutable version snapshot on sign-off</li>
        </ul>
        <button
          type="button"
          className="plain client-link-btn"
          onClick={() => onNotify('Client link flow previewed — connect FastAPI for live tokenized URLs.')}
        >
          Preview the client link <ArrowRight size={14} />
        </button>
      </div>

      <div className="phone-stage">
        <motion.div
          className="phone"
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.55 }}
        >
          {/* Apple Dynamic Island */}
          <motion.div
            className={`dynamic-island ${islandPulse ? 'expanded' : ''}`}
            layout
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
          >
            <AnimatePresence mode="wait">
              {islandPulse ? (
                <motion.div
                  key="pulse"
                  className="island-content"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                >
                  <Sparkles size={11} />
                  <span>{islandPulse}</span>
                </motion.div>
              ) : (
                <motion.div key="idle" className="island-cam" />
              )}
            </AnimatePresence>
          </motion.div>

          <small>✳ BRIEFREADY · CLIENT LINK</small>
          <div className="progress">
            <motion.i
              animate={{ width: `${Math.min(100, Math.max(25, score))}%` }}
              transition={{ duration: 0.6 }}
            />
          </div>

          <div className="phonebody">
            <small>{step}</small>
            <h3>{question}</h3>
            <p>Tap the closest match — takes 3 seconds.</p>
            {choices.map((choice, i) => {
              const selected = answers.includes(choice);
              return (
                <motion.button
                  key={choice}
                  type="button"
                  className={selected ? 'selected' : ''}
                  onClick={() => handleSelect(choice)}
                  whileTap={{ scale: 0.98 }}
                >
                  <span>{String.fromCharCode(65 + i)}</span>
                  <span className="choice-label">{choice}</span>
                  {selected && <Check size={14} />}
                </motion.button>
              );
            })}
            <motion.button
              type="button"
              className="send"
              whileTap={{ scale: 0.97 }}
              onClick={() => onNotify('Client answer synced to living brief.')}
            >
              Send my answer →
            </motion.button>
          </div>
        </motion.div>

        <motion.div
          className="update"
          initial={{ opacity: 0, x: 20 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.55, delay: 0.1 }}
        >
          <small>● LIVE UPDATE</small>
          <b>{clarifiedLabel}</b>
          <span>Synced to brief v1.0</span>
          <strong>
            {score}
            <small> / 100</small>
          </strong>
          <div className="bar">
            <i style={{ width: `${score}%` }} />
          </div>
        </motion.div>
      </div>
    </section>
  );
}
