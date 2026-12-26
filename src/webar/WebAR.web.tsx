import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import qr from 'qrcode-generator';
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';

import { useRecipe, useRecipes } from '@/data/recipes';
import { ingredientAmount } from '@/data/scaleAmount';
import { stepMinutes } from '@/data/stepDuration';
import type { Recipe, Station } from '@/data/types';
import { AR_AVATAR_MODEL, hasFilmedVoice } from '@/hologram/config';
import { API_URL } from '@/runtime/environment';
import { answerQuestion, type ChefTurn } from '@/services/chefService';
import { canListen, listen } from '@/services/voice';
import { usePro } from '@/state/ProContext';
import { isAskChefLimitReached, recordAskChefQuestion } from '@/state/proAccess';
import { pauseTimer, resetTimer, startTimer, timerKey, useTimer } from '@/state/timers';
import { useProRecipeGate } from '@/state/useProRecipeGate';
import { playTake, stopVoice, unlockVoice } from '@/voice/player';
import { cheerAt, extraScenes, ingredientScene, LANGUAGES, voiceSource, type Language, type Take } from '@/voice/scenes';
import { getLanguage, setLanguage } from '@/voice/session';
import { useNarration, useRecordings } from '@/voice/useNarration';

import { ASSETS } from './assets';
import { interpret, MAX_SERVINGS, type AssistantAction } from './assistant';
import { muteLuca, silenceLuca, unlockLuca, type ChefChoice, type ChefCue } from './Chef';
import { canSpeak, chime, hush, speak } from './speech.web';
import Stage, { type Mode, type Playback, type StageHandle } from './Stage';
import { askedStep, filmedStep, findStation, stationOf, STATIONS, stepText } from './stations';
import { detectAR, hasWebGL, sceneViewerUrl, type ARSupport } from './support.web';
import './webar.css';

const SIDE_BY_SIDE = '(min-width: 900px), (orientation: landscape) and (max-height: 500px)';
const BADGE_KEY = 'italian-kitchen-3d.webar.badges';
/** The whole recipe, animated, for the phones' own AR viewers. Built by scripts/blender/build_station.py. */
const stationFile = (station: Station, kind: 'usdz' | 'glb') => `/webar-assets/ar/${station.slug}.${kind}`;

type IconName = ComponentProps<typeof Ionicons>['name'];
type Panel = 'none' | 'place' | 'ask' | 'settings';

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <Ionicons name={name} size={size} color="currentColor" aria-hidden />;
}

function readBadges(): string[] {
  try {
    return JSON.parse(localStorage.getItem(BADGE_KEY) ?? '[]');
  } catch {
    return [];
  }
}

const clock = (ms: number) => `${Math.floor(Math.ceil(ms / 1000) / 60)}:${String(Math.ceil(ms / 1000) % 60).padStart(2, '0')}`;

/** Apple Quick Look only opens from a link whose first child is a picture. */
function QuickLookLink({ href, className, children, onAction, action }: { href: string; className: string; children: ReactNode; onAction?: () => void; action?: string }) {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const element = link.current;
    const listener = (event: Event) => {
      if ((event as MessageEvent).data === '_apple_ar_quicklook_button_tapped') onAction?.();
    };
    element?.addEventListener('message', listener);
    return () => element?.removeEventListener('message', listener);
  }, [onAction]);
  // Our own buttons cannot appear inside Quick Look; its banner can carry one that comes back here.
  const banner = action ? `#allowsContentScaling=1&callToAction=${encodeURIComponent(action)}&checkoutTitle=${encodeURIComponent('Cook with Luca')}&checkoutSubtitle=${encodeURIComponent('Step-by-step, with timers')}` : '#allowsContentScaling=1';
  return (
    <a ref={link} rel="ar" href={href + banner} className={className}>
      <img src="/webar-assets/thumbs/carbonara-finished.webp" alt="" className="webar-ql" />
      {children}
    </a>
  );
}

function QRCode({ url }: { url: string }) {
  const { path, size } = useMemo(() => {
    const code = qr(0, 'M');
    code.addData(url);
    code.make();
    const count = code.getModuleCount();
    let d = '';
    for (let y = 0; y < count; y += 1) for (let x = 0; x < count; x += 1) if (code.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { path: d, size: count };
  }, [url]);
  return (
    <svg className="webar-qr" viewBox={`-3 -3 ${size + 6} ${size + 6}`} role="img" aria-label={`QR code for ${url}`} shapeRendering="crispEdges">
      <rect x="-3" y="-3" width={size + 6} height={size + 6} fill="#fffdf9" />
      <path d={path} fill="#2c241c" />
    </svg>
  );
}

function Servings({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div className="webar-servings" role="group" aria-label="Servings">
      <button type="button" aria-label="Fewer servings" disabled={value <= 1} onClick={() => onChange(value - 1)}>
        <Icon name="remove" />
      </button>
      <output aria-live="polite">
        <b>{value}</b> {value === 1 ? 'person' : 'people'}
      </output>
      <button type="button" aria-label="More servings" disabled={value >= MAX_SERVINGS} onClick={() => onChange(value + 1)}>
        <Icon name="add" />
      </button>
    </div>
  );
}

function TimerChip({ id, label }: { id: string; label?: string }) {
  const timer = useTimer(id);
  const rang = useRef(false);
  useEffect(() => {
    if (timer?.done && !rang.current) chime();
    rang.current = !!timer?.done;
  }, [timer?.done]);
  if (!timer) return null;
  return (
    <div className={`webar-timer ${timer.done ? 'is-done' : ''}`} role="timer" aria-label={label ?? timer.label}>
      <Icon name="timer-outline" size={18} />
      <span>
        <span className="webar-timer-name">{label ?? timer.label} </span>
        <b>{timer.done ? 'Ready!' : clock(timer.leftMs)}</b>
      </span>
      {timer.done ? null : (
        <button
          type="button"
          aria-label={timer.endsAt ? 'Pause timer' : 'Resume timer'}
          onClick={() => (timer.endsAt ? pauseTimer(id) : startTimer(id, timer.durationMs, timer.label))}>
          <Icon name={timer.endsAt ? 'pause' : 'play'} size={16} />
        </button>
      )}
      <button type="button" aria-label="Remove timer" onClick={() => resetTimer(id)}>
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}

/** If 3D fails on this device, the recipe itself must still be usable. */
class StageBoundary extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.warn('The 3D kitchen stopped.', error);
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function WebAR({ recipeId }: { recipeId: string }) {
  const id = findStation(recipeId)?.recipeId;
  const recipe = useRecipe(id);
  const station = recipe && stationOf(recipe);
  const blocked = useProRecipeGate(id);
  if (blocked) return null;
  if (!station || !recipe) {
    return (
      <main className="webar webar-missing">
        <h1>Not on the counter yet</h1>
        <p>Luca is still preparing this one in AR. The Carbonara is ready now.</p>
        <button type="button" className="webar-primary" onClick={() => router.replace('/webar/carbonara')}>
          Cook the Carbonara
        </button>
      </main>
    );
  }
  // Steps added in Chef Studio can arrive a moment after the page: start over with the right ones.
  return <Experience key={station.steps.map((step) => step.id).join()} station={station} recipe={recipe} />;
}

function Experience({ station, recipe }: { station: Station; recipe: Recipe }) {
  const params = useLocalSearchParams<{ mode?: string; step?: string; people?: string; preview?: string }>();
  const view: Mode | 'landing' = params.mode === 'cook' || params.mode === 'explore' || params.mode === 'practice' ? params.mode : 'landing';
  const mode: Mode = view === 'landing' ? 'explore' : view;
  const { isPro } = usePro();

  const root = useRef<HTMLElement>(null);
  const stage = useRef<StageHandle | null>(null);
  const [servings, setServings] = useState(() => Math.min(MAX_SERVINGS, Math.max(1, Number(params.people) || recipe.servings)));
  const [step, setStep] = useState(() => Math.min(station.steps.length, Math.max(1, Number(params.step) || 1)) - 1);
  const [status, setStatus] = useState<'playing' | 'paused' | 'ended'>('playing');
  const [take, setTake] = useState(0);
  const [done, setDone] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>('none');
  const [open, setOpen] = useState(true);
  const [voice, setVoice] = useState(true);
  const [welcome, setWelcome] = useState(0);
  const [showLabels, setShowLabels] = useState(true);
  const [chef, setChef] = useState<ChefChoice>('luca');
  const [progress, setProgress] = useState({ loaded: 0, total: 1 });
  const [support, setSupport] = useState<ARSupport | null>(null);
  const [session, setSession] = useState<XRSession | null>(null);
  const [placed, setPlaced] = useState(false);
  const [surface, setSurface] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [works3D, setWorks3D] = useState(hasWebGL);
  const [badges, setBadges] = useState(readBadges);

  const playback = useRef<Playback>({ mode, step, time: 0, playing: true, done: 0 });
  const speaking = useRef(false);
  const onSpeaking = useCallback((value: boolean) => {
    speaking.current = value;
  }, []);

  useEffect(() => {
    detectAR().then(setSupport);
    return () => {
      hush();
      stopVoice();
      silenceLuca();
    };
  }, []);

  /** Everything said outside the running order goes through these two, so only one voice is ever heard. */
  const say = useCallback(
    (line: string) => {
      stopVoice();
      muteLuca();
      speak(line, onSpeaking);
    },
    [onSpeaking],
  );
  const playOne = useCallback(
    (recording: Take) => {
      muteLuca();
      playTake(recording, { onStart: () => onSpeaking(true), onEnd: () => onSpeaking(false), onError: () => onSpeaking(false) });
    },
    [onSpeaking],
  );
  const quiet = () => {
    hush();
    stopVoice();
    muteLuca();
    onSpeaking(false);
  };

  const go = useCallback(
    (next: Mode | 'landing') => {
      router.setParams({ mode: next === 'landing' ? undefined : next } as never);
      setSelected(null);
      setPanel('none');
      setOpen(true);
    },
    [],
  );

  // ---------------------------------------------------------------- what Luca says and does
  const scene = station.steps[step];
  const text = stepText(recipe, scene);
  const inAR = !!session;
  const ready = progress.loaded >= progress.total;
  const canRun = !inAR || placed;

  // Whose voice: Luca's studio recording, then the sound of his filmed clip, then the browser's reading voice.
  const recordings = useRecordings(recipe.id, !!params.preview);
  const greeting = mode === 'explore' && welcome > 0;
  const last = step === station.steps.length - 1;
  const narration = useNarration({
    recordings,
    // His goodbye follows the last scene, but only in the same voice as that scene.
    scenes: view === 'cook' ? (last && recordings.find(scene.id) ? [scene.id, 'conclusion'] : [scene.id]) : greeting ? ['welcome'] : [],
    next: view === 'cook' ? station.steps[step + 1]?.id : station.steps[0].id,
    on: voice && (view === 'cook' ? canRun : greeting),
    take: view === 'cook' ? take : welcome,
    paused: view === 'cook' && status === 'paused',
    onSpeaking,
  });
  const source = voiceSource({
    loading: recordings.loading,
    takes: narration.takes,
    failed: narration.failed,
    // Filmed sound belongs to the filmed Luca: a 3D avatar has none.
    recorded: chef === 'luca' && !AR_AVATAR_MODEL && (mode === 'explore' || hasFilmedVoice(recipe.id, scene.id)),
  });
  const saidIt = source === 'mine' && narration.finished;

  const cue: ChefCue = {
    recipeId: recipe.id,
    clip: saidIt ? 99 : mode === 'cook' ? filmedStep(recipe, scene.recipeStep) : greeting ? 0 : 99,
    // Counts up as well when his filmed sound takes over, so that clip starts from its first word.
    take: (mode === 'cook' ? take : welcome) * 2 + (source === 'clip' ? 1 : 0),
    voice: voice && source === 'clip' && mode !== 'practice',
    playing: mode !== 'cook' || status !== 'paused',
  };

  useEffect(() => {
    const play = playback.current;
    if (play.mode !== mode || play.step !== step) play.time = 0;
    Object.assign(play, { mode, step });
  }, [mode, step]);
  useEffect(() => {
    playback.current.playing = mode === 'cook' ? status !== 'paused' && ready : true;
  }, [mode, status, ready]);

  // The browser's voice reads only what Luca has not recorded.
  useEffect(() => {
    if (view !== 'cook' || !voice || !canRun || source !== 'speech') return hush();
    speak([scene.intro, text].filter(Boolean).join(' '), onSpeaking);
    return hush;
    // `take` makes Replay speak again.
  }, [view, voice, source, scene, text, take, canRun, onSpeaking]);

  const goStep = useCallback(
    (next: number) => {
      const index = Math.min(station.steps.length - 1, Math.max(0, next));
      unlockVoice();
      playback.current.time = 0;
      setStep(index);
      setTake((value) => value + 1);
      setStatus('playing');
      if (view !== 'cook') go('cook');
      setOpen(true);
    },
    [station, view, go],
  );
  const replay = () => goStep(step);

  const startCooking = () => {
    unlockVoice();
    unlockLuca(recipe.id, filmedStep(recipe, scene.recipeStep));
    go('cook');
    goStep(step);
  };
  const startPractice = () => {
    Object.assign(playback.current, { done: 0, time: 0 });
    setDone(0);
    setFeedback(null);
    go('practice');
  };

  // ---------------------------------------------------------------- AR
  const startWebXR = async () => {
    try {
      const next = await navigator.xr!.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test'],
        optionalFeatures: ['dom-overlay', 'anchors', 'local-floor'],
        domOverlay: root.current ? { root: root.current } : undefined,
      } as XRSessionInit);
      next.addEventListener('end', () => {
        setSession(null);
        setPlaced(false);
        setSurface(false);
      });
      setNotice(null);
      setSession(next);
      if (view === 'landing') startCooking();
      setPanel('none');
    } catch (error) {
      const name = (error as Error).name;
      setNotice(
        name === 'NotAllowedError'
          ? 'The camera is off for this site, so AR cannot start. You can allow it in the browser’s site settings, or keep cooking in 3D.'
          : 'AR could not start on this phone. The full 3D kitchen works just the same.',
      );
      if (view === 'landing') go('explore');
    }
  };
  const arButton = (className: string, label: ReactNode) => {
    if (support === 'quicklook') {
      return (
        <QuickLookLink href={stationFile(station, 'usdz')} className={className} action="Guide me" onAction={startCooking}>
          {label}
        </QuickLookLink>
      );
    }
    if (support === 'sceneviewer') {
      return (
        <a className={className} href={sceneViewerUrl(stationFile(station, 'glb'), `${recipe.name} with Luca`)}>
          {label}
        </a>
      );
    }
    return (
      <button
        type="button"
        className={className}
        onClick={support === 'webxr' ? startWebXR : () => (view === 'landing' ? document.getElementById('webar-phone')?.scrollIntoView({ behavior: 'smooth' }) : setPanel('place'))}>
        {label}
      </button>
    );
  };

  // ---------------------------------------------------------------- ingredients
  const amounts = useMemo(
    () => Object.fromEntries(recipe.ingredients.map((item) => [item.name, ingredientAmount(recipe, item, servings)])),
    [recipe, servings],
  );
  const labels = useMemo(() => {
    const seen = new Set<string>();
    const out: Record<string, string> = {};
    for (const object of station.objects) {
      if (object.ingredient) {
        // Several eggs are one label.
        if (seen.has(object.ingredient)) continue;
        seen.add(object.ingredient);
        out[object.id] = `${object.ingredient} · ${amounts[object.ingredient] ?? ''}`;
      } else if (object.label) out[object.id] = object.label;
    }
    return out;
  }, [station, amounts]);
  /** Recorded extras that belong to no scene: tips, common mistakes, substitutions. */
  const advice = [...extraScenes(recipe), ...recordings.own].filter((item) => (item.type === 'cooking_tip' || item.type === 'substitution') && recordings.find(item.id));
  const chosen = selected ? station.objects.find((object) => object.id === selected) : undefined;
  const chosenIngredient = chosen?.ingredient ? recipe.ingredients.find((item) => item.name === chosen.ingredient) : undefined;
  const select = useCallback(
    (id: string | null) => {
      // Any egg of a group stands for the group, so its label shows.
      const name = station.objects.find((object) => object.id === id)?.ingredient;
      setSelected(name ? station.objects.find((object) => object.ingredient === name)!.id : id);
      if (id) {
        setPanel('none');
        setOpen(true);
      }
    },
    [station],
  );

  // ---------------------------------------------------------------- practice
  const tasks = station.practice.tasks;
  const [feedback, setFeedback] = useState<{ good: boolean; text: string } | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const onDrop = useCallback(
    (dropped: string, target: string) => {
      const task = tasks[playback.current.done];
      if (!task || playback.current.mode !== 'practice') return;
      const item = dropped.startsWith('egg-') && dropped !== 'egg-mix' ? 'egg-1' : dropped;
      const name = station.objects.find((object) => object.id === target)?.label?.toLowerCase() ?? target;
      setHeld(null);
      if (item !== task.item) return setFeedback({ good: false, text: `Not yet, amico. ${task.hint}` });
      if (target !== task.target) return setFeedback({ good: false, text: `The right choice! But it does not go in the ${name}.` });
      const next = playback.current.done + 1;
      Object.assign(playback.current, { done: next, time: 0 });
      setDone(next);
      setFeedback({ good: true, text: task.praise });
      if (voice) {
        const cheer = recordings.find(cheerAt(next - 1, recordings.own));
        if (cheer) playOne(cheer);
        else say(task.praise);
      }
      if (next === tasks.length) {
        const all = [...new Set([...readBadges(), recipe.id])];
        try {
          localStorage.setItem(BADGE_KEY, JSON.stringify(all));
        } catch {
          // Private browsing: the badge still shows now.
        }
        setBadges(all);
      }
    },
    [tasks, station, recipe.id, voice, recordings, say, playOne],
  );
  const onStepEnd = useCallback(() => {
    if (playback.current.mode === 'cook') setStatus('ended');
  }, []);
  const onProgress = useCallback((loaded: number, total: number) => setProgress({ loaded, total }), []);

  // ---------------------------------------------------------------- timers
  const suggested = recipe.steps[scene.recipeStep]?.timerMinutes ?? stepMinutes(text) ?? scene.timerMinutes;
  const stepTimer = timerKey(recipe.id, scene.recipeStep);
  const askTimer = `${recipe.id}:luca`;
  const running = useTimer(stepTimer);
  const asked = useTimer(askTimer);

  // ---------------------------------------------------------------- Ask Luca
  const [chat, setChat] = useState<ChefTurn[]>([]);
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const [listening, setListening] = useState(false);
  const stopListening = useRef<(() => void) | null>(null);
  const perform = (action: AssistantAction) => {
    switch (action.type) {
      case 'step':
        return goStep(action.step);
      case 'replay':
        return replay();
      case 'play':
        if (view !== 'cook') return goStep(step);
        return status === 'ended' ? replay() : setStatus('playing');
      case 'pause':
        return setStatus('paused');
      case 'timer':
        resetTimer(askTimer);
        return startTimer(askTimer, action.minutes * 60000, 'Timer');
      case 'cancelTimer':
        resetTimer(askTimer);
        return resetTimer(stepTimer);
      case 'servings':
        return setServings(action.servings);
      case 'ingredients':
        return go('explore');
      case 'practice':
        return startPractice();
      case 'focus':
        return select(action.object);
    }
  };
  const ask = async (question: string) => {
    const said = question.trim();
    if (!said || thinking) return;
    setDraft('');
    setChat((turns) => [...turns, { role: 'user', content: said }]);
    const describe = (label: string, timer: typeof running) => (timer && !timer.done ? [`${label}: ${clock(timer.leftMs)} left`] : []);
    const timers = [...describe(scene.title, running), ...describe('Your timer', asked)];
    let reply: string;
    const command = interpret(said, { recipe, station, step, servings, playing: status === 'playing', timers });
    if (command) {
      reply = command.reply;
      if (command.action) {
        perform(command.action);
        setPanel(command.action.type === 'step' || command.action.type === 'replay' ? 'none' : 'ask');
      }
    } else if (isAskChefLimitReached(isPro)) {
      reply = 'You have used your free questions for now. I can still take you through the steps, the ingredients and the timers.';
    } else {
      setThinking(true);
      recordAskChefQuestion();
      // The service already knows the recipe and step; the rest of the counter goes with the question.
      const context = `(Cooking for ${servings}. On screen: ${scene.title}, ${status}. ${timers.join('. ') || 'No timer'}.) `;
      const answer = await answerQuestion((context + said).slice(0, 500), { recipeId: recipe.id, stepNumber: askedStep(recipe, scene.recipeStep), history: chat });
      reply = answer.answer;
      setThinking(false);
    }
    setChat((turns) => [...turns, { role: 'assistant', content: reply }]);
    // A step change is already spoken, by Luca or the narrator.
    if (voice && command?.action?.type !== 'step' && command?.action?.type !== 'replay') say(reply);
  };
  const toggleMic = async () => {
    if (listening) return stopListening.current?.();
    quiet();
    setListening(true);
    stopListening.current = await listen({
      onResult: (heard, final) => {
        setDraft(heard);
        if (final) void ask(heard);
      },
      onEnd: (problem) => {
        setListening(false);
        if (problem) setChat((turns) => [...turns, { role: 'assistant', content: `${problem} You can also type to me.` }]);
      },
    });
    if (!stopListening.current) setListening(false);
  };
  const chatEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ block: 'nearest' });
  }, [chat, thinking]);

  // ---------------------------------------------------------------- sharing
  const shareUrl = `${location.origin}/webar/${station.slug}`;
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Cook with Luca', text: recipe.name, url: shareUrl });
      else {
        await navigator.clipboard.writeText(shareUrl);
        setNotice('Link copied.');
      }
    } catch {
      // Closed the share sheet.
    }
  };

  const leave = () => {
    if (session) return void session.end();
    if (view !== 'landing') return go('landing');
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  // The camera frames the scene in whatever the dock leaves free, so it follows the dock's real height.
  const dock = useRef<HTMLDivElement>(null);
  const [inset, setInset] = useState(0.46);
  const [insetRight, setInsetRight] = useState(0);
  useEffect(() => {
    const measure = () => {
      const phone = !matchMedia(SIDE_BY_SIDE).matches;
      setInsetRight(!phone && dock.current ? dock.current.offsetWidth + 20 : 0);
      setInset(view === 'landing' ? (phone ? 0.46 : 0) : phone && dock.current ? Math.min(0.6, dock.current.offsetHeight / innerHeight) : 0);
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (dock.current) observer.observe(dock.current);
    addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      removeEventListener('resize', measure);
    };
  }, [view]);

  return (
    <main ref={root} className={`webar view-${view} ${inAR ? 'is-ar' : ''}`}>
      <div className="webar-room" aria-hidden />
      {works3D ? (
        <StageBoundary onFail={() => setWorks3D(false)}>
          <Stage
            station={station}
            playback={playback}
            mode={mode}
            step={step}
            labels={labels}
            showLabels={showLabels && view !== 'landing'}
            selected={selected}
            onSelect={select}
            onDrop={onDrop}
            onStepEnd={onStepEnd}
            onProgress={onProgress}
            chef={chef}
            cue={cue}
            speaking={speaking}
            onSpeaking={onSpeaking}
            session={session}
            onPlaced={setPlaced}
            onSurface={setSurface}
            handle={stage}
            inset={inset}
            insetRight={insetRight}
          />
        </StageBoundary>
      ) : (
        <img className="webar-no3d" src="/webar-assets/thumbs/carbonara-finished.webp" alt={recipe.name} />
      )}

      {view === 'landing' ? (
        <Landing
          recipe={recipe}
          amounts={amounts}
          servings={servings}
          onServings={setServings}
          onStart={startCooking}
          onExplore={() => {
            unlockVoice();
            unlockLuca(recipe.id, 0);
            setWelcome((value) => value + 1);
            go('explore');
          }}
          onHear={() => {
            unlockVoice();
            unlockLuca(recipe.id, 0);
            setWelcome((value) => value + 1);
          }}
          onBack={leave}
          arButton={arButton('webar-secondary', <><Icon name="cube-outline" /> View in AR</>)}
          support={support}
          shareUrl={shareUrl}
          onShare={share}
          notice={notice}
          badge={badges.includes(recipe.id)}
          works3D={works3D}
        />
      ) : (
        <>
          <header className="webar-top">
            <button type="button" className="webar-round" aria-label={inAR ? 'Leave AR' : 'Back to the recipe'} onClick={leave}>
              <Icon name="chevron-back" size={22} />
            </button>
            <h1>{recipe.name}</h1>
            <button type="button" className="webar-round" aria-label="Settings" aria-expanded={panel === 'settings'} onClick={() => setPanel(panel === 'settings' ? 'none' : 'settings')}>
              <Icon name="options-outline" size={22} />
            </button>
          </header>

          <div className="webar-floats">
            <TimerChip id={stepTimer} label={scene.title} />
            <TimerChip id={askTimer} />
            {recordings.preview ? <p className="webar-pill">Studio preview, with your unpublished recordings</p> : null}
            {!works3D ? null : !ready ? (
              <p className="webar-pill" role="status">
                Setting the counter… {Math.round((100 * progress.loaded) / Math.max(1, progress.total))}%
              </p>
            ) : inAR && !placed ? (
              <p className="webar-pill" role="status">
                {surface ? 'Tap to put Luca on the counter' : 'Point at your counter and move slowly'}
              </p>
            ) : null}
            {notice ? (
              <p className="webar-pill" role="alert">
                {notice}{' '}
                <button type="button" onClick={() => setNotice(null)}>
                  OK
                </button>
              </p>
            ) : null}
          </div>

          <div ref={dock} className="webar-dock">
            {panel === 'settings' ? (
              <section className="webar-card" aria-label="Settings">
                <h2>Settings</h2>
                <label className="webar-row">
                  <span>Voice{canSpeak ? '' : ' (Luca’s recordings only)'}</span>
                  <input type="checkbox" role="switch" checked={voice} onChange={(event) => { if (!event.target.checked) quiet(); setVoice(event.target.checked); }} />
                </label>
                {API_URL ? <LanguageRow /> : null}
                <label className="webar-row">
                  <span>Ingredient labels</span>
                  <input type="checkbox" role="switch" checked={showLabels} onChange={(event) => setShowLabels(event.target.checked)} />
                </label>
                <label className="webar-row">
                  <span>
                    Generic 3D chef<small>A temporary stand-in, not Luca</small>
                  </span>
                  <input type="checkbox" role="switch" checked={chef === 'stand-in'} onChange={(event) => setChef(event.target.checked ? 'stand-in' : 'luca')} />
                </label>
                <Servings value={servings} onChange={setServings} />
              </section>
            ) : null}

            {panel === 'place' ? (
              <section className="webar-card" aria-label="Place on your counter">
                <h2>Put Luca on your counter</h2>
                {inAR ? (
                  <>
                    <p>Drag to move. Pinch to resize. Twist with two fingers to turn.</p>
                    <button type="button" className="webar-primary" onClick={() => { stage.current?.resetPlacement(); setPanel('none'); }}>
                      <Icon name="refresh" /> Choose another spot
                    </button>
                  </>
                ) : support === 'none' ? (
                  <div className="webar-phone">
                    <QRCode url={shareUrl} />
                    <p>This device has no AR camera. Scan the code with your phone, or keep cooking here in 3D.</p>
                  </div>
                ) : (
                  <>
                    <p>
                      {support === 'webxr'
                        ? 'Luca, the ingredients and every step appear on your real counter.'
                        : 'Opens your phone’s own AR viewer and plays the whole recipe on your counter. Come back here for timers, practice and questions.'}
                    </p>
                    {arButton('webar-primary', <><Icon name="cube-outline" /> Open AR</>)}
                  </>
                )}
                {inAR ? null : (
                  <button type="button" className="webar-text" onClick={() => { setSelected(null); stage.current?.resetView(); setPanel('none'); }}>
                    Reset the view
                  </button>
                )}
              </section>
            ) : null}

            {panel === 'ask' ? (
              <section className="webar-card webar-ask" aria-label="Ask Luca">
                <div className="webar-chat" role="log" aria-live="polite">
                  {chat.length === 0 ? (
                    <div className="webar-chips">
                      {['What is the next step?', 'How much cheese do I need?', 'Can I replace guanciale?', 'Start a timer for 8 minutes'].map((line) => (
                        <button key={line} type="button" onClick={() => void ask(line)}>
                          {line}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {chat.map((turn, index) => (
                    <p key={index} className={turn.role === 'user' ? 'is-you' : 'is-luca'}>
                      {turn.content}
                    </p>
                  ))}
                  {thinking ? <p className="is-luca">Un momento…</p> : null}
                  <div ref={chatEnd} />
                </div>
                <form
                  onSubmit={(event: FormEvent) => {
                    event.preventDefault();
                    void ask(draft);
                  }}>
                  <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={listening ? 'I am listening…' : 'Ask about this step'} aria-label="Your question" maxLength={300} enterKeyHint="send" />
                  {canListen ? (
                    <button type="button" className={`webar-round ${listening ? 'is-on' : ''}`} aria-label={listening ? 'Stop listening' : 'Speak to Luca'} aria-pressed={listening} onClick={() => void toggleMic()}>
                      <Icon name="mic" />
                    </button>
                  ) : null}
                  <button type="submit" className="webar-round is-send" aria-label="Send" disabled={!draft.trim() || thinking}>
                    <Icon name="arrow-up" />
                  </button>
                </form>
              </section>
            ) : null}

            {panel === 'none' && view === 'explore' ? (
              <section className="webar-card" aria-label="Ingredients">
                <CardHandle open={open} onToggle={() => setOpen(!open)} title={chosen ? (chosen.ingredient ?? chosen.label ?? '') : 'Ingredients'} />
                {!open ? null : chosen ? (
                  <>
                    <p className="webar-meta">
                      {chosenIngredient ? `${amounts[chosenIngredient.name]} for ${servings} · ` : ''}
                      {ASSETS[chosen.asset].size.map((n) => +(n * 100).toFixed(n < 0.1 ? 1 : 0)).join(' × ')} cm
                    </p>
                    {chosenIngredient?.chefTip ? <p>{chosenIngredient.chefTip}</p> : null}
                    <div className="webar-actions">
                      <button type="button" onClick={() => setSelected(null)}>
                        <Icon name="chevron-back" size={18} /> All
                      </button>
                      {chosenIngredient && (recordings.find(ingredientScene(chosenIngredient.name)) || (chosenIngredient.chefTip && canSpeak)) ? (
                        <button
                          type="button"
                          onClick={() => {
                            unlockVoice();
                            const mine = recordings.find(ingredientScene(chosenIngredient.name));
                            if (mine) playOne(mine);
                            else say(chosenIngredient.chefTip!);
                          }}>
                          <Icon name="volume-high-outline" size={18} /> Listen
                        </button>
                      ) : null}
                      {support === 'quicklook' ? (
                        <QuickLookLink href={ASSETS[chosen.asset].usdz} className="webar-link">
                          <Icon name="cube-outline" size={18} /> On my table
                        </QuickLookLink>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <>
                    <Servings value={servings} onChange={setServings} />
                    <ul className="webar-shelf">
                      {recipe.ingredients.map((item) => {
                        const object = station.objects.find((candidate) => candidate.ingredient === item.name);
                        return (
                          <li key={item.name}>
                            <button type="button" disabled={!object} style={object ? undefined : { opacity: 1 }} onClick={() => object && select(object.id)}>
                              {object ? <img src={ASSETS[object.asset].thumbnail} alt="" loading="lazy" /> : null}
                              <b>{item.name}</b>
                              <span>{amounts[item.name]}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    {advice.length ? (
                      <div className="webar-chips" role="group" aria-label="Luca’s advice">
                        {advice.map((item) => (
                          <button key={item.id} type="button" onClick={() => { unlockVoice(); playOne(recordings.find(item.id)!); }}>
                            <Icon name="volume-high-outline" size={16} /> {item.title}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </>
                )}
              </section>
            ) : null}

            {panel === 'none' && view === 'cook' ? (
              <section className="webar-card" aria-label={`Step ${step + 1} of ${station.steps.length}`}>
                <CardHandle open={open} onToggle={() => setOpen(!open)} title={scene.title} count={`${step + 1}/${station.steps.length}`} />
                <div className="webar-progress" role="progressbar" aria-valuemin={1} aria-valuemax={station.steps.length} aria-valuenow={step + 1} aria-label="Recipe progress">
                  {station.steps.map((item, index) => (
                    <button key={item.id} type="button" aria-label={`Go to step ${index + 1}, ${item.title}`} className={index < step ? 'is-past' : index === step ? 'is-now' : ''} onClick={() => goStep(index)} />
                  ))}
                </div>
                {open ? (
                  <div className="webar-copy" aria-live="polite">
                    {text.split('\n').map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                    {suggested && !running ? (
                      <button type="button" className="webar-text" onClick={() => startTimer(stepTimer, suggested * 60000, scene.title)}>
                        <Icon name="timer-outline" size={18} /> Start a {suggested} minute timer
                      </button>
                    ) : null}
                  </div>
                ) : null}
                <div className="webar-controls">
                  <button type="button" aria-label="Previous step" disabled={step === 0} onClick={() => goStep(step - 1)}>
                    <Icon name="chevron-back" size={22} />
                  </button>
                  <button type="button" aria-label="Replay this step" onClick={replay}>
                    <Icon name="refresh" size={20} />
                  </button>
                  {status === 'ended' ? null : (
                    <button type="button" aria-label={status === 'paused' ? 'Play' : 'Pause'} onClick={() => { if (status === 'playing') hush(); else unlockVoice(); setStatus(status === 'paused' ? 'playing' : 'paused'); }}>
                      <Icon name={status === 'paused' ? 'play' : 'pause'} size={20} />
                    </button>
                  )}
                  {step < station.steps.length - 1 ? (
                    <button type="button" className={`is-next ${status === 'ended' ? 'is-ready' : ''}`} onClick={() => goStep(step + 1)}>
                      Next <Icon name="chevron-forward" size={18} />
                    </button>
                  ) : (
                    <button type="button" className="is-next is-ready" onClick={startPractice}>
                      Your turn
                    </button>
                  )}
                </div>
              </section>
            ) : null}

            {panel === 'none' && view === 'practice' ? (
              <section className="webar-card" aria-label="Practice">
                {done === tasks.length ? (
                  <div className="webar-badge">
                    <Medal />
                    <div>
                      <h2>Maestro di Carbonara</h2>
                      <p>You cooked the whole recipe in the right order. No cream in sight.</p>
                    </div>
                    <button type="button" className="webar-primary" onClick={() => go('landing')}>
                      Finish
                    </button>
                    <button type="button" className="webar-text" onClick={startPractice}>
                      Practice again
                    </button>
                  </div>
                ) : (
                  <>
                    <CardHandle open={open} onToggle={() => setOpen(!open)} title={tasks[done].prompt} count={`${done + 1}/${tasks.length}`} />
                    {open ? (
                      <>
                        <p className={`webar-feedback ${feedback ? (feedback.good ? 'is-good' : 'is-hint') : ''}`} role="status">
                          {feedback?.text ?? 'Drag it where it belongs, or pick it here.'}
                        </p>
                        <PracticeButtons station={station} done={done} held={held} onHold={setHeld} onDrop={onDrop} />
                        <button type="button" className="webar-text" onClick={() => setFeedback({ good: false, text: tasks[done].hint })}>
                          Give me a hint
                        </button>
                      </>
                    ) : null}
                  </>
                )}
              </section>
            ) : null}

            <nav className="webar-nav" aria-label="Kitchen">
              <NavButton label="Place" icon="scan-outline" on={panel === 'place'} onPress={() => setPanel(panel === 'place' ? 'none' : 'place')} />
              <NavButton label="Ingredients" icon="basket-outline" on={panel === 'none' && view === 'explore'} onPress={() => go('explore')} />
              <NavButton
                label="Cook"
                icon="flame-outline"
                on={panel === 'none' && view !== 'explore'}
                onPress={() => (view === 'explore' ? startCooking() : panel === 'none' && view === 'practice' ? startCooking() : setPanel('none'))}
              />
              <NavButton label="Ask Luca" icon="chatbubble-ellipses-outline" on={panel === 'ask'} onPress={() => setPanel(panel === 'ask' ? 'none' : 'ask')} />
            </nav>
          </div>
        </>
      )}
    </main>
  );
}

function LanguageRow() {
  const [value, setValue] = useState(getLanguage);
  return (
    <label className="webar-row">
      <span>
        Luca speaks<small>English where he has not recorded yours</small>
      </span>
      <select
        value={value}
        onChange={(event) => {
          setValue(event.target.value as Language);
          setLanguage(event.target.value as Language);
        }}>
        {LANGUAGES.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function NavButton({ label, icon, on, onPress }: { label: string; icon: IconName; on: boolean; onPress: () => void }) {
  return (
    <button type="button" aria-current={on ? 'true' : undefined} onClick={onPress}>
      <Icon name={icon} size={22} />
      {label}
    </button>
  );
}

function CardHandle({ open, onToggle, title, count }: { open: boolean; onToggle: () => void; title: string; count?: string }) {
  return (
    <button type="button" className="webar-handle" aria-expanded={open} onClick={onToggle}>
      {count ? <span className="webar-count">{count}</span> : null}
      <h2>{title}</h2>
      <Icon name={open ? 'chevron-down' : 'chevron-up'} size={20} />
    </button>
  );
}

/** Practice without dragging: for keyboards, screen readers and AR. Pick one thing, then its place. */
function PracticeButtons({ station, done, held, onHold, onDrop }: { station: Station; done: number; held: string | null; onHold: (id: string | null) => void; onDrop: (item: string, target: string) => void }) {
  const { tasks } = station.practice;
  const object = (id: string) => station.objects.find((item) => item.id === id)!;
  const name = (id: string) => (id === 'egg-1' ? 'Eggs' : (object(id).ingredient ?? object(id).label ?? id));
  if (held) {
    return (
      <div className="webar-chips webar-pick" role="group" aria-label={`Where does it go: ${name(held)}`}>
        {['pot', 'pan', 'bowl', 'plate'].filter((id) => id !== held).map((id) => (
          <button key={id} type="button" onClick={() => onDrop(held, id)}>
            <img src={ASSETS[object(id).asset].thumbnail} alt="" /> {object(id).label}
          </button>
        ))}
        <button type="button" onClick={() => onHold(null)}>
          Put back
        </button>
      </div>
    );
  }
  // What is still to be used, in alphabetical order so the list gives nothing away. Some only exist after cooking.
  const cooked = ['pasta', 'carbonara'];
  const left = tasks
    .slice(done)
    .map((task) => task.item)
    .filter((id) => !cooked.includes(id) || tasks[done].item === id)
    .sort((a, b) => name(a).localeCompare(name(b)));
  return (
    <div className="webar-chips webar-pick" role="group" aria-label="Pick something">
      {left.map((id) => (
        <button key={id} type="button" onClick={() => onHold(id)}>
          <img src={ASSETS[object(id).asset].thumbnail} alt="" /> {name(id)}
        </button>
      ))}
    </div>
  );
}

function Medal() {
  return (
    <svg viewBox="0 0 96 96" className="webar-medal" role="img" aria-label="Completion badge">
      <path d="M30 54 20 92l16-8 12 10 12-10 16 8-10-38z" fill="#9e3e2a" />
      <path d={Array.from({ length: 48 }, (_, i) => { const r = i % 2 ? 36 : 32; const a = (i / 48) * Math.PI * 2; return `${i ? 'L' : 'M'}${(48 + r * Math.sin(a)).toFixed(1)} ${(38 - r * Math.cos(a)).toFixed(1)}`; }).join('') + 'Z'} fill="#f2b63c" />
      <circle cx="48" cy="38" r="26" fill="#fbf6ee" />
      <g fill="none" stroke="#c4533a" strokeWidth="2.6" strokeLinecap="round">
        <path d="M32 42c4-14 28-14 32 0M35 44c4-10 22-10 26 0M39 46c3-6 15-6 18 0M30 47h36" />
        <path d="M34 47c1 8 27 8 28 0" />
      </g>
    </svg>
  );
}

function Landing({
  recipe,
  amounts,
  servings,
  onServings,
  onStart,
  onExplore,
  onHear,
  onBack,
  arButton,
  support,
  shareUrl,
  onShare,
  notice,
  badge,
  works3D,
}: {
  recipe: Recipe;
  amounts: Record<string, string>;
  servings: number;
  onServings: (value: number) => void;
  onStart: () => void;
  onExplore: () => void;
  onHear: () => void;
  onBack: () => void;
  arButton: ReactNode;
  support: ARSupport | null;
  shareUrl: string;
  onShare: () => void;
  notice: string | null;
  badge: boolean;
  works3D: boolean;
}) {
  const station = stationOf(recipe)!;
  const others = useRecipes().filter((item) => !STATIONS.some((ready) => ready.recipeId === item.id));
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  return (
    <div className="webar-landing">
      <header className="webar-top">
        <button type="button" className="webar-round" aria-label="Back" onClick={onBack}>
          <Icon name="chevron-back" size={22} />
        </button>
        <button type="button" className="webar-hear" onClick={onHear}>
          <Icon name="volume-high-outline" size={18} /> Hear Luca
        </button>
      </header>
      <div className="webar-window" aria-hidden />
      <article className="webar-sheet">
        <p className="webar-kicker">Cook with Luca</p>
        <h1>{recipe.name}</h1>
        <p className="webar-lede">{recipe.description} Luca stands on your counter and cooks it with you.</p>
        <dl className="webar-facts">
          <div>
            <dt>Time</dt>
            <dd>{recipe.timeMinutes} min</dd>
          </div>
          <div>
            <dt>Difficulty</dt>
            <dd>{recipe.difficulty}</dd>
          </div>
          <div>
            <dt>From</dt>
            <dd>{recipe.regionName}</dd>
          </div>
        </dl>
        {notice ? (
          <p className="webar-notice" role="alert">
            {notice}
          </p>
        ) : null}
        <div className="webar-cta">
          <button type="button" className="webar-primary" onClick={onStart}>
            Start Cooking
          </button>
          {arButton}
          {works3D ? (
            <button type="button" className="webar-secondary" onClick={onExplore}>
              <Icon name="eye-outline" /> Explore in 3D
            </button>
          ) : null}
        </div>
        {badge ? (
          <p className="webar-earned">
            <Medal /> You are a Maestro di Carbonara
          </p>
        ) : null}

        <section>
          <div className="webar-heading">
            <h2>Ingredients</h2>
            <Servings value={servings} onChange={onServings} />
          </div>
          <ul className="webar-list">
            {recipe.ingredients.map((item) => {
              const object = station.objects.find((candidate) => candidate.ingredient === item.name);
              return (
                <li key={item.name}>
                  {object ? <img src={ASSETS[object.asset].thumbnail} alt="" loading="lazy" width={52} height={52} /> : null}
                  <span>{item.name}</span>
                  <b>{amounts[item.name]}</b>
                </li>
              );
            })}
          </ul>
        </section>

        <section>
          <h2>What you will cook</h2>
          <ol className="webar-steps">
            {station.steps.map((step) => (
              <li key={step.id}>{step.title}</li>
            ))}
          </ol>
        </section>

        <section id="webar-phone" className="webar-phone">
          <QRCode url={shareUrl} />
          <div>
            <h2>{support === 'none' ? 'Open it on your phone' : 'Share the recipe'}</h2>
            <p>
              {support === 'none' ? 'AR needs a phone camera. Scan this code to put Luca on your real counter.' : 'Let a friend scan this and cook along.'}
              {local ? ' This address only works on this computer until the site is published.' : ''}
            </p>
            <button type="button" className="webar-text" onClick={onShare}>
              <Icon name="share-outline" size={18} /> Share link
            </button>
          </div>
        </section>

        <section>
          <h2>Next in Luca’s kitchen</h2>
          <ul className="webar-next">
            {others.map((item) => (
              <li key={item.id}>
                {item.name}
                <span>Coming soon</span>
              </li>
            ))}
          </ul>
        </section>
      </article>
    </div>
  );
}
