import { useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform, MotionValue, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Layers,
  WandSparkles,
  Smartphone,
  ShieldCheck,
  Radar,
  Command,
  Sun,
  Moon,
} from 'lucide-react';

interface DockItem {
  id: string;
  label: string;
  icon: typeof Sparkles;
  accent?: string;
}

const DOCK_ITEMS: DockItem[] = [
  { id: 'home', label: 'Overview', icon: Sparkles },
  { id: 'deck', label: 'AppleDeck', icon: Layers, accent: '#76f0e6' },
  { id: 'playground', label: 'Live Studio', icon: WandSparkles, accent: '#7da9ff' },
  { id: 'client', label: 'Client Link', icon: Smartphone, accent: '#a78bfa' },
  { id: 'scope', label: 'Scope Guard', icon: Radar, accent: '#fb7185' },
  { id: 'trust', label: 'Trust & Specs', icon: ShieldCheck },
];

interface AppleDockProps {
  activeSection: string;
  score: number;
  theme: 'dark' | 'light';
  onNavigate: (id: string) => void;
  onToggleTheme: () => void;
  onOpenPalette: () => void;
}

function DockIcon({
  item,
  mouseX,
  isActive,
  enableMagnify,
  onClick,
}: {
  item: DockItem;
  mouseX: MotionValue<number>;
  isActive: boolean;
  enableMagnify: boolean;
  onClick: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [hovered, setHovered] = useState(false);

  const distance = useTransform(mouseX, (val: number) => {
    if (!enableMagnify || val === Infinity) return 200;
    const bounds = ref.current?.getBoundingClientRect() ?? { x: 0, width: 0 };
    return val - bounds.x - bounds.width / 2;
  });

  const sizeSync = useTransform(distance, [-130, 0, 130], [42, 62, 42]);
  const size = useSpring(sizeSync, { mass: 0.12, stiffness: 210, damping: 15 });
  const Icon = item.icon;

  return (
    <div className="dock-item-wrap">
      <AnimatePresence>
        {enableMagnify && hovered && (
          <motion.span
            className="dock-tooltip"
            initial={{ opacity: 0, y: 6, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.94 }}
            transition={{ duration: 0.15 }}
          >
            {item.label}
          </motion.span>
        )}
      </AnimatePresence>
      <motion.button
        ref={ref}
        type="button"
        style={enableMagnify ? { width: size, height: size } : undefined}
        className={`dock-btn ${isActive ? 'is-active' : ''}`}
        aria-label={item.label}
        onClick={onClick}
        onMouseEnter={enableMagnify ? () => setHovered(true) : undefined}
        onMouseLeave={enableMagnify ? () => setHovered(false) : undefined}
        whileTap={{ scale: 0.9 }}
      >
        <Icon size={18} strokeWidth={1.9} />
      </motion.button>
      <span className={`dock-dot ${isActive ? 'visible' : ''}`} />
    </div>
  );
}

export function AppleDock({
  activeSection,
  score,
  theme,
  onNavigate,
  onToggleTheme,
  onOpenPalette,
}: AppleDockProps) {
  const mouseX = useMotionValue(Infinity);
  const enableMagnify =
    typeof window !== 'undefined' &&
    window.matchMedia('(pointer: fine)').matches &&
    window.innerWidth > 640;

  return (
    <div className="apple-dock-shell" role="navigation" aria-label="AppleDeck quick dock">
      <motion.div
        className="apple-dock"
        onMouseMove={enableMagnify ? (e) => mouseX.set(e.pageX) : undefined}
        onMouseLeave={enableMagnify ? () => mouseX.set(Infinity) : undefined}
        initial={{ y: 60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 210, damping: 24, delay: 0.15 }}
      >
        {DOCK_ITEMS.map((item) => (
          <DockIcon
            key={item.id}
            item={item}
            mouseX={mouseX}
            isActive={activeSection === item.id}
            enableMagnify={enableMagnify}
            onClick={() => onNavigate(item.id)}
          />
        ))}

        <div className="dock-divider" aria-hidden="true" />

        <button
          type="button"
          className={`dock-score-pill ${score >= 80 ? 'ready' : ''}`}
          onClick={() => onNavigate('playground')}
          title="Live Brief Clarity Score"
        >
          <span className="dock-score-dot" />
          <strong>{score}</strong>
          <small>/100</small>
        </button>

        <button
          type="button"
          className="dock-utility-btn"
          onClick={onOpenPalette}
          aria-label="Open Quick Jump (Cmd+K)"
          title="Quick Jump (Cmd/Ctrl + K)"
        >
          <Command size={15} />
        </button>

        <button
          type="button"
          className="dock-utility-btn"
          onClick={onToggleTheme}
          aria-label="Toggle color theme"
          title={theme === 'dark' ? 'Switch to Apple Light' : 'Switch to Obsidian Dark'}
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </motion.div>
    </div>
  );
}
