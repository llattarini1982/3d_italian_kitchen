import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { Recipe } from '@/data/types';
import { analyse, peaks, type Analysis } from '@/voice/analyse';
import { closeVoice, decode, load, playBuffer, playTake, stopVoice, unlockVoice } from '@/voice/player.web';
import { starterScript, type Edits, type Language, type VoiceScene } from '@/voice/scenes';
import { ASSETS } from '@/webar/assets';
import { findStation } from '@/webar/stations';

import { act, upload, type Recording, type StudioData } from './api';
import { dropDraft, findDraft, keepDraft, keepLive } from './drafts';
import { clock, day, heardSeconds, progressOf, slotOf, takesOf, writtenScript } from './progress';
import { Icon, LanguageTabs, openPreview, photoOf, StatusChip, useAction, useStudioLanguage } from './Studio.web';
import { canRecord, MAX_SECONDS, useVoiceRecorder } from './useVoiceRecorder';

/** How he likes to read, kept in this browser. */
const DEFAULTS = { size: 28, scroll: false, speed: 130, countdown: true, quietRoom: true, focus: false };
type Prefs = typeof DEFAULTS;
const PREFS = 'chef-studio.prompter';
const readJson = <T,>(key: string, fallback: T): T => {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
  } catch {
    return fallback;
  }
};
const store = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private browsing: it lasts until the page closes.
  }
};

/** The picture beside the script: the last thing that appears in this WebAR scene, or the dish. */
function pictureOf(recipe: Recipe, scene: VoiceScene): string {
  const station = findStation(recipe.id);
  const step = station?.steps.find((item) => item.id === scene.id);
  const shown = [...(step?.actions ?? [])].sort((a, b) => a.at - b.at).flatMap((action) => (action.do === 'show' ? [action.id] : action.do === 'swap' ? [action.with] : [])).at(-1);
  const object = station?.objects.find((item) => (scene.ingredient ? item.ingredient === scene.ingredient : item.id === shown));
  // Water or loose salt says nothing in a small picture. What matters has a name.
  return object?.ingredient || object?.label ? ASSETS[object.asset].thumbnail : photoOf(recipe);
}

export default function Booth({ recipe, sceneId, data }: { recipe: Recipe; sceneId: string; data: StudioData }) {
  const language = useStudioLanguage();
  const progress = progressOf(recipe, language, data);
  const all = [...progress.core, ...progress.extras];
  const index = all.findIndex((scene) => scene.id === sceneId);
  if (index < 0) {
    return (
      <section className="studio-gate">
        <h1>This scene is not in the recipe</h1>
        <button type="button" className="studio-main" onClick={() => router.replace(`/studio/voice/${recipe.id}` as Href)}>All its recordings</button>
      </section>
    );
  }
  // Another scene or language is another recording: nothing of the last one may stay behind.
  return <Scene key={slotOf(recipe.id, sceneId, language)} recipe={recipe} scene={all[index]} next={all[index + 1]} place={index + 1} total={all.length} language={language} data={data} />;
}

const NO_SOUND = 'There is no sound in this recording, so it was not saved. Your microphone is muted, or blocked for this browser. Turn it on, or open the studio in Chrome or on your phone, and try again.';

type NewTake = { audio: Blob; buffer: AudioBuffer; analysis: Analysis; edits: Edits | null };

function Scene({ recipe, scene, next, place, total, language, data }: { recipe: Recipe; scene: VoiceScene; next?: VoiceScene; place: number; total: number; language: Language; data: StudioData }) {
  const slot = slotOf(recipe.id, scene.id, language);
  const { versions, active, live } = takesOf(data, recipe.id, scene.id, language);
  const [prefs, setPrefs] = useState<Prefs>(() => readJson(PREFS, DEFAULTS));
  const change = (part: Partial<Prefs>) => {
    const all = { ...prefs, ...part };
    setPrefs(all);
    store(PREFS, JSON.stringify(all));
  };

  // ---------------------------------------------------------------- script
  const scriptKey = `chef-studio.script.${slot}`;
  const { saved, other } = writtenScript(data, recipe.id, scene, language);
  const starter = other === undefined ? starterScript(recipe, scene, language) : { text: other, translate: saved === undefined };
  const [script, setScript] = useState(() => readJson<{ text?: string }>(scriptKey, {}).text ?? saved ?? starter.text);
  const [editing, setEditing] = useState(false);
  const words = useAction();
  const finishEditing = async () => {
    setEditing(false);
    if (script === (saved ?? starter.text)) return store(scriptKey, null);
    if (await words.run(() => act({ action: 'script', recipeId: recipe.id, sceneId: scene.id, language, script }))) store(scriptKey, null);
  };

  // ---------------------------------------------------------------- recording
  const [take, setTake] = useState<NewTake | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [sharing, setSharing] = useState<number | null>(null);
  const [settings, setSettings] = useState(false);
  const save = useAction();
  const manage = useAction();

  const receive = useCallback(
    async (audio: Blob, seconds: number, edits?: Edits | null) => {
      let buffer: AudioBuffer;
      try {
        buffer = await decode(audio);
      } catch {
        // A take from the microphone is still in its place on the device: nothing is thrown away here.
        setNotice('This sound file cannot be played here. Record again, or choose another file.');
        return;
      }
      const analysis = analyse(buffer.getChannelData(0), buffer.sampleRate);
      if (analysis.silent) {
        // Saving it would replace a voice with silence. There is nothing in it to lose.
        setNotice(NO_SOUND);
        await dropDraft(slot).catch(() => undefined);
        return;
      }
      const kept = edits === undefined ? analysis.edits : edits;
      setTake({ audio, buffer, analysis, edits: kept });
      await keepDraft({ slot, audio, seconds, at: Date.now(), edits: kept }).catch(() =>
        setNotice('This browser cannot keep a copy on the device. Save before you leave the page.'),
      );
    },
    [slot, setNotice],
  );
  const recorder = useVoiceRecorder({
    onTake: (audio, seconds) => void receive(audio, seconds),
    onProgress: (audio, seconds) => void keepLive({ slot, audio, seconds, at: Date.now() }).catch(() => undefined),
    onNotice: setNotice,
  });
  const busy = recorder.state !== 'idle';

  // What was recorded here before the page closed.
  useEffect(() => {
    let here = true;
    findDraft(slot).then(
      (found) => {
        if (!found || !here) return;
        setNotice(found.cutOff ? 'Your last recording was cut off. This is everything that was saved of it.' : 'This recording is on your device but not saved to the studio yet.');
        void receive(found.draft.audio, found.draft.seconds, found.draft.edits);
      },
      () => undefined,
    );
    return () => {
      here = false;
      stopVoice();
    };
  }, [slot, receive]);

  const unsaved = busy || !!take;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [unsaved]);
  const leave = (path: string) => {
    if (busy && !confirm('You are still recording. Stop and leave?')) return;
    if (!busy && take && !confirm('This recording is not saved to the studio yet. It stays on this device. Leave the page?')) return;
    // Closes this page rather than putting the next one on top of it: a page underneath would keep the microphone.
    router.dismissTo(path as Href);
  };
  const record = () => {
    if (take && !confirm('Record again? The recording you just made will be replaced.')) return;
    stopVoice();
    setPlaying(null);
    setTake(null);
    void recorder.start({ countdown: prefs.countdown ? 3 : 0, quietRoom: prefs.quietRoom });
  };
  const editTake = (edits: Edits | null) => {
    if (!take) return;
    setTake({ ...take, edits });
    void keepDraft({ slot, audio: take.audio, seconds: take.buffer.duration, at: Date.now(), edits }).catch(() => undefined);
  };
  const discard = () => {
    if (!confirm('Delete the recording you just made? It is not saved anywhere else.')) return;
    stopVoice();
    setPlaying(null);
    setTake(null);
    setNotice(null);
    void dropDraft(slot).catch(() => undefined);
  };
  const saveTake = async (goOn: boolean) => {
    if (!take) return;
    stopVoice();
    setPlaying(null);
    setSharing(0);
    const done = await save.run(() =>
      upload(take.audio, { recipeId: recipe.id, scene, language, script, duration: Math.round(take.buffer.duration * 100) / 100, edits: take.edits, ready: goOn }, setSharing),
    );
    setSharing(null);
    if (!done) return;
    await dropDraft(slot).catch(() => undefined);
    setTake(null);
    setNotice(null);
    if (goOn) router.dismissTo((next ? `/studio/voice/${recipe.id}/${next.id}` : `/studio/voice/${recipe.id}`) as Href);
  };

  // ---------------------------------------------------------------- listening
  const listen = (id: string, start: (over: () => void) => void) => {
    if (playing === id) {
      stopVoice();
      return setPlaying(null);
    }
    unlockVoice();
    setPlaying(id);
    start(() => setPlaying((now) => (now === id ? null : now)));
  };
  const hear = (recording: Recording) =>
    listen(recording.id, (over) =>
      playTake({ ...recording, preview: true }, {
        onEnd: over,
        onError: () => {
          over();
          setNotice('This recording could not be loaded. Check your connection.');
        },
      }),
    );

  const ask = (question: string, work: () => Promise<unknown>) => {
    if (confirm(question)) void manage.run(work);
  };
  const paused = recorder.state === 'paused';
  const onAir = recorder.state === 'recording' || paused;
  const problem = save.problem ?? manage.problem ?? words.problem;

  return (
    <div className={`booth ${prefs.focus && busy ? 'is-focus' : ''}`}>
      <header className="booth-top">
        <button type="button" className="studio-round" aria-label="Back to the recipe" onClick={() => leave(`/studio/voice/${recipe.id}`)}><Icon name="chevron-back" size={22} /></button>
        <div>
          <p>{recipe.name}</p>
          <h1>{scene.number ? `${scene.number}. ` : ''}{scene.title}</h1>
        </div>
        <button type="button" className="studio-round" aria-label="Reading settings" aria-expanded={settings} onClick={() => setSettings(!settings)}><Icon name="text-outline" size={20} /></button>
        <div className="booth-place" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={place} aria-label={`Recording ${place} of ${total}`}>
          <span style={{ width: `${(100 * place) / total}%` }} />
        </div>
      </header>

      <div className="booth-middle">
        <div className="booth-bar">
          <LanguageTabs disabled={busy} />
          <StatusChip active={active} live={live} waiting={!!take} />
        </div>
        {settings ? <Settings prefs={prefs} onChange={change} /> : null}
        {starter.translate && !saved && !editing ? <p className="studio-note">There is no text in this language yet, so this is the English one. Tap Edit and translate it first.</p> : null}
        {editing ? (
          <div className="booth-edit">
            <textarea
              aria-label="Script"
              value={script}
              maxLength={5000}
              autoFocus
              style={{ fontSize: Math.max(16, prefs.size * 0.75) }}
              onChange={(event) => {
                setScript(event.target.value);
                store(scriptKey, JSON.stringify({ text: event.target.value }));
              }}
            />
            <div className="studio-row">
              <button type="button" className="studio-main" onClick={() => void finishEditing()}>Done</button>
              <button type="button" className="studio-second" onClick={() => setScript(starter.text)}>Use the original text</button>
            </div>
          </div>
        ) : (
          <>
            <Prompter script={script} prefs={prefs} seconds={recorder.seconds} running={recorder.state === 'recording'} />
            <div className="booth-tools">
              <img src={pictureOf(recipe, scene)} alt="" />
              <button type="button" className="studio-text" disabled={busy} onClick={() => setEditing(true)}><Icon name="create-outline" size={18} /> Edit</button>
              <button type="button" className="studio-text" aria-label="Smaller text" disabled={prefs.size <= 18} onClick={() => change({ size: prefs.size - 4 })}>A−</button>
              <button type="button" className="studio-text" aria-label="Larger text" disabled={prefs.size >= 54} onClick={() => change({ size: prefs.size + 4 })}>A+</button>
            </div>
          </>
        )}

        {!busy && !take && active ? (
          <section className="studio-saved" aria-label="Saved recording">
            <div className="studio-row">
              <button type="button" className="studio-second" onClick={() => hear(active)}><Icon name={playing === active.id ? 'stop' : 'play'} size={18} /> {playing === active.id ? 'Stop' : 'Play'} {clock(heardSeconds(active))}</button>
              <button type="button" className="studio-second" onClick={() => openPreview(recipe, scene)}><Icon name="eye-outline" size={18} /> See with Luca</button>
            </div>
            <p className="studio-quiet">Version {active.version}, recorded {day(active.createdAt)}{live && live !== active ? `. Visitors hear version ${live.version}.` : active.status === 'published' ? '. Visitors hear this one.' : '. Only you can hear it.'}</p>
            {/webm|ogg/.test(active.mime) ? <p className="studio-quiet">iPhones older than iOS 18.4 cannot play this file and use the kitchen’s other voice. Recording on your iPhone reaches everybody.</p> : null}
            <div className="studio-row">
              {active.status === 'published' ? (
                <button type="button" className="studio-second" disabled={manage.busy} onClick={() => ask(scene.added ? 'Take this recording offline? Visitors will no longer get it.' : 'Take this recording offline? Visitors will hear the kitchen’s other voice instead.', () => act({ action: 'unpublish', id: active.id }))}>Take offline</button>
              ) : (
                <button type="button" className="studio-main" disabled={manage.busy} onClick={() => ask(`Publish “${scene.title}”?\n\nEverybody who cooks ${recipe.name} will hear it.${live ? ' It replaces the version that is live now.' : ''}`, () => act({ action: 'publish', ids: [active.id] }))}>
                  <Icon name="cloud-upload-outline" size={18} /> Publish
                </button>
              )}
              {active.status === 'draft' || active.status === 'ready' ? (
                <button type="button" className="studio-second" aria-pressed={active.status === 'ready'} disabled={manage.busy} onClick={() => void manage.run(() => act({ action: 'ready', id: active.id, ready: active.status !== 'ready' }))}>
                  <Icon name={active.status === 'ready' ? 'checkmark-circle' : 'ellipse-outline'} size={18} /> Ready
                </button>
              ) : null}
            </div>
            <SavedSound key={active.id} recording={active} playing={playing === `${active.id}:edit`} listen={listen} onSave={(edits) => manage.run(() => act({ action: 'edit', id: active.id, edits }))} busy={manage.busy} />
            {versions.length > 1 ? (
              <details>
                <summary>Earlier versions ({versions.length - 1})</summary>
                <ul>
                  {versions.filter((item) => item !== active).map((item) => (
                    <li key={item.id}>
                      <button type="button" className="studio-round" aria-label={`${playing === item.id ? 'Stop' : 'Play'} version ${item.version}`} onClick={() => hear(item)}><Icon name={playing === item.id ? 'stop' : 'play'} size={16} /></button>
                      <span>Version {item.version}, {clock(heardSeconds(item))}, {day(item.createdAt)}{item.status === 'published' ? ', live' : ''}</span>
                      <button type="button" className="studio-text" disabled={manage.busy} onClick={() => void manage.run(() => act({ action: 'restore', id: item.id }))}>Use this one</button>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            {active.status === 'published' ? null : (
              <button type="button" className="studio-text is-danger" disabled={manage.busy} onClick={() => ask(`Delete version ${active.version} for good? This cannot be undone.${versions.length > 1 ? ' The other versions stay.' : ''}`, () => act({ action: 'delete', id: active.id }))}>
                <Icon name="trash-outline" size={18} /> Delete this version
              </button>
            )}
          </section>
        ) : null}
      </div>

      <footer className="booth-dock">
        {notice ? <p className="studio-note" role="status">{notice}</p> : null}
        {problem ? <p className="studio-problem" role="alert">{problem}</p> : null}
        {take ? (
          <>
            <SoundEditor buffer={take.buffer} analysis={take.analysis} edits={take.edits} onChange={editTake} playing={playing === 'new'} onPlay={() => listen('new', (over) => playBuffer(take.buffer, take.edits, { onEnd: over, onError: over }))} />
            {sharing === null ? null : <div className="studio-bar" role="progressbar" aria-label="Saving" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(sharing * 100)}><span style={{ width: `${sharing * 100}%` }} /><b>Saving {Math.round(sharing * 100)}%</b></div>}
            <div className="studio-row">
              <button type="button" className="studio-second" disabled={save.busy} onClick={record}><Icon name="refresh" size={18} /> Re-record</button>
              <button type="button" className="studio-second" disabled={save.busy} onClick={() => void saveTake(false)}>{save.problem ? 'Try again' : 'Save draft'}</button>
              <button type="button" className="studio-round" aria-label="Delete this recording" disabled={save.busy} onClick={discard}><Icon name="trash-outline" size={18} /></button>
            </div>
            <button type="button" className="studio-main is-wide" disabled={save.busy} onClick={() => void saveTake(true)}>{next ? 'Save as ready, next scene' : 'Save as ready'}</button>
          </>
        ) : (
          <>
            {recorder.analyser ? <LiveWave analyser={recorder.analyser} on={recorder.state === 'recording'} /> : null}
            <p className={`booth-clock ${onAir ? 'is-on' : ''}`} role="timer">
              {recorder.state === 'asking' ? 'Waiting for the microphone…' : recorder.state === 'counting' ? 'Get ready…' : paused ? `Paused at ${clock(recorder.seconds)}` : onAir ? `Recording ${clock(recorder.seconds)}` : active ? 'Tap to record a new version' : 'Tap to record'}
              {onAir && recorder.seconds > MAX_SECONDS - 30 ? `, ${Math.ceil(MAX_SECONDS - recorder.seconds)} s left` : ''}
            </p>
            <div className="booth-buttons">
              {onAir ? (
                <button type="button" className="booth-side" onClick={() => (paused ? recorder.resume() : recorder.pause())}><Icon name={paused ? 'play' : 'pause'} size={24} />{paused ? 'Resume' : 'Pause'}</button>
              ) : busy ? (
                <button type="button" className="booth-side" onClick={recorder.cancel}><Icon name="close" size={24} />Cancel</button>
              ) : (
                <label className="booth-side">
                  <Icon name="folder-open-outline" size={24} />Upload
                  <input
                    type="file"
                    accept="audio/*,.m4a,.mp3,.wav,.ogg,.opus,.aac,.webm"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (!file) return;
                      if (file.size > 4_000_000) return setNotice('This file is too large. Keep it under 4 MB, about four minutes.');
                      closeVoice();
                      void receive(file, 0);
                    }}
                  />
                </label>
              )}
              <button
                type="button"
                className={`booth-record ${onAir ? 'is-on' : ''}`}
                aria-label={onAir ? 'Stop recording' : 'Record'}
                disabled={!canRecord() || recorder.state === 'asking' || recorder.state === 'counting'}
                onClick={onAir ? recorder.stop : record}>
                <span>{recorder.state === 'counting' ? recorder.count : ''}</span>
              </button>
              {next && !busy ? (
                <button type="button" className="booth-side" onClick={() => leave(`/studio/voice/${recipe.id}/${next.id}`)}><Icon name="chevron-forward" size={24} />Next</button>
              ) : (
                <button type="button" className="booth-side" aria-pressed={prefs.focus} onClick={() => change({ focus: !prefs.focus })}><Icon name={prefs.focus ? 'contract-outline' : 'expand-outline'} size={24} />{prefs.focus ? 'Show all' : 'Only text'}</button>
              )}
            </div>
            {canRecord() ? null : <p className="studio-problem">This browser cannot record here. Open the page over https in Safari or Chrome, or upload a recording.</p>}
          </>
        )}
      </footer>
    </div>
  );
}

function Settings({ prefs, onChange }: { prefs: Prefs; onChange: (part: Partial<Prefs>) => void }) {
  const toggle = (key: 'scroll' | 'countdown' | 'quietRoom' | 'focus', name: string, more: string) => (
    <label>
      <span>{name}<small>{more}</small></span>
      <input type="checkbox" role="switch" checked={prefs[key]} onChange={(event) => onChange({ [key]: event.target.checked })} />
    </label>
  );
  return (
    <section className="booth-settings" aria-label="Reading settings">
      {toggle('countdown', 'Count down', '3, 2, 1 before recording starts')}
      {toggle('scroll', 'Move the text for me', 'Follows your reading speed while you record')}
      {prefs.scroll ? (
        <label>
          <span>Reading speed<small>{prefs.speed} words a minute</small></span>
          <input type="range" min={70} max={220} step={10} value={prefs.speed} onChange={(event) => onChange({ speed: Number(event.target.value) })} />
        </label>
      ) : null}
      {toggle('focus', 'Only the text while recording', 'Hides everything else')}
      {toggle('quietRoom', 'Reduce background noise', 'Your phone’s own filter. Off sounds more natural in a quiet room')}
    </section>
  );
}

/** Large text to read from. The paragraph being read stands out: by speed while recording, or by tapping one. */
function Prompter({ script, prefs, seconds, running }: { script: string; prefs: Prefs; seconds: number; running: boolean }) {
  const lines = useMemo(() => script.split(/\n+/).map((line) => line.trim()).filter(Boolean), [script]);
  const [tapped, setTapped] = useState(0);
  /** Words up to and including each paragraph. */
  const byTime = useMemo(() => lines.map((_, index) => lines.slice(0, index + 1).join(' ').split(/\s+/).length), [lines]);
  const following = prefs.scroll && running;
  const reached = byTime.findIndex((count) => count > (seconds * prefs.speed) / 60);
  const current = following ? (reached < 0 ? lines.length - 1 : reached) : Math.min(tapped, lines.length - 1);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!following) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.current?.children[current]?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
  }, [following, current]);
  if (!lines.length) return <p className="studio-empty">No text yet. Tap Edit to write what you want to say, or just speak.</p>;
  return (
    <div ref={list} className="booth-prompter" style={{ fontSize: prefs.size }}>
      {lines.map((line, index) => (
        <p key={index} className={index === current ? 'is-now' : ''} onClick={() => setTapped(index)}>{line}</p>
      ))}
    </div>
  );
}

/** Moving bars of the last few seconds, and in words whether he is too far away or too close. */
function LiveWave({ analyser, on }: { analyser: AnalyserNode; on: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const bars = useRef<number[]>([]);
  useEffect(() => {
    const wave = new Float32Array(analyser.fftSize);
    let frame = 0;
    let last = 0;
    let loudest = 0;
    let began = 0;
    const draw = (time: number) => {
      frame = requestAnimationFrame(draw);
      analyser.getFloatTimeDomainData(wave);
      let top = 0;
      for (const value of wave) top = Math.max(top, Math.abs(value));
      loudest = Math.max(top, loudest * 0.992);
      const view = canvas.current;
      const pen = view?.getContext('2d');
      if (!view || !pen || time - last < 45) return;
      last = time;
      const scale = devicePixelRatio;
      if (view.width !== view.clientWidth * scale) Object.assign(view, { width: view.clientWidth * scale, height: view.clientHeight * scale });
      const count = Math.floor(view.clientWidth / 5);
      bars.current = [...bars.current, top].slice(-count);
      pen.clearRect(0, 0, view.width, view.height);
      bars.current.forEach((bar, index) => {
        const height = Math.max(3, Math.min(1, bar * 1.6) * view.clientHeight) * scale;
        pen.fillStyle = bar > 0.97 ? '#8c2f2f' : on ? '#b8482f' : '#b9a48f';
        pen.beginPath();
        pen.roundRect((count - bars.current.length + index) * 5 * scale, (view.height - height) / 2, 3 * scale, height, 2 * scale);
        pen.fill();
      });
      began ||= time;
      const words = loudest < 0.0005 && time - began > 1500 ? 'No sound! Your microphone is muted or blocked.' : loudest > 0.97 ? 'Too loud. Move back a little.' : loudest < 0.03 ? 'Very quiet. Come closer.' : 'Good level';
      if (hint.current && hint.current.textContent !== words) {
        hint.current.textContent = words;
        hint.current.dataset.good = String(words === 'Good level');
        hint.current.dataset.silent = String(words.startsWith('No sound'));
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [analyser, on]);
  return (
    <div className="booth-wave">
      <canvas ref={canvas} aria-hidden />
      <p ref={hint} />
    </div>
  );
}

/** Trim and clean up. It only writes down where to start, stop and how loud: the recording itself never changes. */
function SoundEditor({ buffer, analysis, edits, onChange, playing, onPlay }: { buffer: AudioBuffer; analysis: Analysis; edits: Edits | null; onChange: (edits: Edits | null) => void; playing: boolean; onPlay: () => void }) {
  const shape = useMemo(() => {
    const all = peaks(buffer.getChannelData(0), 90);
    const top = Math.max(0.05, ...all);
    return all.map((value) => Math.max(0.03, value / top));
  }, [buffer]);
  const { duration } = analysis;
  const [start, end] = edits ? [edits.start, edits.end] : [0, duration];
  const trim = (part: Partial<Edits>) => {
    const now = { ...(edits ?? { ...analysis.edits, start: 0, end: duration }), ...part };
    // The handles never cross, and always leave half a second.
    if (part.start !== undefined) now.start = Math.max(0, Math.min(part.start, now.end - 0.5));
    if (part.end !== undefined) now.end = Math.min(duration, Math.max(part.end, now.start + 0.5));
    onChange(now);
  };
  return (
    <div className="sound">
      {analysis.warnings.map((warning) => <p key={warning} className="studio-note" role="status">{warning}</p>)}
      <div className="sound-shape">
        <button type="button" className="studio-round is-solid" aria-label={playing ? 'Stop' : 'Play the recording'} onClick={onPlay}><Icon name={playing ? 'stop' : 'play'} size={20} /></button>
        <svg viewBox="0 0 90 40" preserveAspectRatio="none" aria-hidden>
          {shape.map((height, index) => {
            const at = ((index + 0.5) / 90) * duration;
            return <rect key={index} x={index + 0.2} y={20 - height * 19} width={0.6} height={height * 38} className={at < start || at > end ? 'is-cut' : ''} />;
          })}
        </svg>
        <span>{clock(end - start)}</span>
      </div>
      <div className="studio-tabs" role="group" aria-label="Sound">
        <button type="button" aria-pressed={!edits} onClick={() => onChange(null)}>Original</button>
        <button type="button" aria-pressed={!!edits} onClick={() => onChange(edits ?? analysis.edits)}>Enhanced</button>
      </div>
      {edits && duration > 1 ? (
        <div className="sound-trim">
          <label>Start<input type="range" min={0} max={duration} step={0.05} value={start} onChange={(event) => trim({ start: Number(event.target.value) })} /></label>
          <label>End<input type="range" min={0} max={duration} step={0.05} value={end} onChange={(event) => trim({ end: Number(event.target.value) })} /></label>
        </div>
      ) : null}
    </div>
  );
}

/** The same editor for a recording that is already saved. It is downloaded only when he opens it. */
function SavedSound({ recording, playing, listen, onSave, busy }: { recording: Recording; playing: boolean; listen: (id: string, start: (over: () => void) => void) => void; onSave: (edits: Edits | null) => Promise<boolean>; busy: boolean }) {
  const [sound, setSound] = useState<{ buffer: AudioBuffer; analysis: Analysis } | null>(null);
  const [edits, setEdits] = useState(recording.edits);
  const loading = useAction();
  if (!sound) {
    return (
      <>
        <button
          type="button"
          className="studio-text"
          disabled={loading.busy}
          onClick={() =>
            void loading.run(async () => {
              const buffer = await load({ ...recording, preview: true });
              setSound({ buffer, analysis: analyse(buffer.getChannelData(0), buffer.sampleRate) });
            })
          }>
          <Icon name="cut-outline" size={18} /> {loading.busy ? 'Loading…' : 'Trim or adjust the sound'}
        </button>
        {loading.problem ? <p className="studio-problem" role="alert">The recording could not be loaded. Check your connection.</p> : null}
      </>
    );
  }
  const same = JSON.stringify(edits) === JSON.stringify(recording.edits);
  return (
    <>
      <SoundEditor buffer={sound.buffer} analysis={sound.analysis} edits={edits} onChange={setEdits} playing={playing} onPlay={() => listen(`${recording.id}:edit`, (over) => playBuffer(sound.buffer, edits, { onEnd: over, onError: over }))} />
      <button type="button" className="studio-second" disabled={busy || same} onClick={() => void onSave(edits)}>{recording.status === 'published' ? 'Save as a new draft' : 'Save the changes'}</button>
    </>
  );
}
