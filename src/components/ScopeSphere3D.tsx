import { motion } from 'framer-motion';
import { ShieldCheck, AlertTriangle } from 'lucide-react';
import type { ScopeResult } from '../data/briefEngine';

interface ScopeSphere3DProps {
  result: ScopeResult | null;
}

export function ScopeSphere3D({ result }: ScopeSphere3DProps) {
  const isChange = result?.classification === 'SCOPE_CHANGE';
  const isInScope = result?.classification === 'IN_SCOPE';

  return (
    <div className={`scope-visual-stage ${isChange ? 'is-creep' : isInScope ? 'is-clean' : ''}`}>
      <motion.div
        className="sphere-glass"
        animate={{
          scale: isChange ? [1, 1.03, 1] : 1,
          boxShadow: isChange
            ? 'inset -24px -16px 50px rgba(3,4,11,0.8), 0 0 80px rgba(251,113,133,0.32)'
            : isInScope
              ? 'inset -24px -16px 50px rgba(3,4,11,0.7), 0 0 80px rgba(52,211,153,0.3)'
              : 'inset -24px -16px 50px rgba(3,4,11,0.85), 0 0 70px rgba(99,104,236,0.24)',
        }}
        transition={{ duration: 1.2, repeat: isChange ? Infinity : 0, repeatType: 'reverse' }}
      >
        <div className="sphere-ring r1" />
        <div className="sphere-ring r2" />

        {(!result || isChange) && (
          <motion.div
            className="scope-bulge"
            initial={{ scale: 0.85, opacity: 0.7 }}
            animate={{ scale: isChange ? [1, 1.16, 1] : [0.94, 1.04, 0.94], opacity: 1 }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          >
            <small>{isChange ? '+5–8d' : 'NEW ASK'}</small>
          </motion.div>
        )}

        <div className="sphere-core-label">
          {isChange ? (
            <AlertTriangle size={20} className="text-rose" />
          ) : (
            <ShieldCheck size={20} className="text-cyan" />
          )}
          <span>{isChange ? 'OUTSIDE v1 BOUNDARY' : isInScope ? 'INSIDE v1 SCOPE' : 'AGREED SCOPE'}</span>
        </div>
      </motion.div>
    </div>
  );
}
