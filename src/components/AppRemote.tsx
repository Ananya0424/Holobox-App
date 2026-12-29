import { ArrowLeft, ExternalLink, Mic, MicOff, Radio, RotateCw, Send } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useStage } from '../context/StageContext';
import { sendMicTrigger } from '../services/api';
import type { AppItem } from '../services/types';
import { Artwork } from './Artwork';
import { Touchpad } from './Touchpad';

type SpeechCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function AvatarMicPanel({ topic }: { topic: string }) {
  const [listening, setListening] = useState(false);
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const recognitionRef = useRef<InstanceType<SpeechCtor> | null>(null);

  const SpeechApi = (window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor }).SpeechRecognition ||
    (window as unknown as { webkitSpeechRecognition?: SpeechCtor }).webkitSpeechRecognition;

  const trigger = async (payload: string, note: string) => {
    setBusy(true);
    setStatus('');
    try {
      await sendMicTrigger(topic, payload);
      setStatus(note);
    } catch (error) {
      setStatus((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const togglePhoneMic = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    if (!SpeechApi) {
      setStatus('Voice input not supported in this browser. Type below or use Holobox mic.');
      return;
    }
    const rec = new SpeechApi();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const spoken = event.results[0]?.[0]?.transcript?.trim();
      if (spoken) {
        setText(spoken);
        void trigger(spoken, `Sent to Holobox: "${spoken}"`);
      }
    };
    rec.onerror = () => {
      setListening(false);
      setStatus('Could not hear speech. Try again or type below.');
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    setStatus('Listening on phone… speak now');
    rec.start();
  };

  const submitText = (event: FormEvent) => {
    event.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    setText('');
    void trigger(message, `Sent to Holobox: "${message}"`);
  };

  return (
    <div className="glass flex flex-1 flex-col justify-center gap-4 rounded-3xl p-5">
      <button
        type="button"
        onClick={togglePhoneMic}
        disabled={busy}
        className={`flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl transition active:scale-[.98] ${
          listening ? 'bg-rose text-white shadow-[0_0_2.5rem_rgb(207_69_133/.4)]' : 'bg-ink text-canvas'
        }`}
      >
        {listening ? <MicOff className="size-10 animate-pulse" /> : <Mic className="size-10" />}
        <span className="font-display text-lg font-light">{listening ? 'Tap to stop' : 'Speak from phone'}</span>
        <span className="text-xs opacity-75">Avatar replies on the Holobox</span>
      </button>

      <form onSubmit={submitText} className="flex gap-2">
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Or type message for avatar…"
          className="h-12 min-w-0 flex-1 rounded-2xl border border-ink/12 bg-surface px-4 text-sm outline-none focus:border-ink/40"
        />
        <button type="submit" disabled={!text.trim() || busy} aria-label="Send message" className="grid size-12 shrink-0 place-items-center rounded-2xl bg-ink text-canvas disabled:opacity-40">
          <Send className="size-4.5" />
        </button>
      </form>

      <button
        type="button"
        disabled={busy}
        onClick={() => void trigger('mic-toggle', 'Toggled Holobox mic')}
        className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-ink/12 bg-ink/6 text-sm font-medium active:bg-ink/12"
      >
        <Radio className="size-4" /> Toggle Holobox Mic
      </button>

      {status && <p className="text-center text-xs text-muted">{status}</p>}
    </div>
  );
}

export function AppRemote({ app }: { app: AppItem }) {
  const { stage, send, presence } = useStage();
  const { status, message, viaBridge, mode } = stage.app;
  const text = {
    idle: '', checking: 'Opening', loading: 'Opening', slow: 'Still loading', ready: 'Open on the Holobox',
    unreachable: message, blocked: 'Touch “Open project” on the Holobox once to allow new windows.',
    detached: 'This project opened in a separate window. Close that window on the Holobox when you finish.',
  }[status];
  const problem = status === 'unreachable' || status === 'blocked' || status === 'detached';
  const touchpad = presence.touchpad && (status === 'ready' || status === 'slow') && (mode === 'embed' || viaBridge);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-5 pb-4">
      <div className="flex items-center gap-4">
        <Artwork item={app} className="aspect-[4/3] w-24 shrink-0 rounded-2xl ring-1 ring-ink/10" />
        <div className="min-w-0 flex-1">
          <h1 className="line-clamp-2 font-display text-lg leading-snug font-light">{app.name}</h1>
          <p className={`mt-1 text-sm leading-snug ${problem ? 'text-amber' : 'text-muted'}`} role="status">{text}</p>
        </div>
      </div>

      {app.micTopic ? (
        <AvatarMicPanel topic={app.micTopic} />
      ) : touchpad ? (
        <Touchpad />
      ) : (
        <div className="grid flex-1 place-content-center gap-4 px-6 text-center leading-relaxed text-muted">
          {status === 'unreachable' ? (
            <button type="button" onClick={() => send({ type: 'app.open', id: app.id, force: true })} className="h-13 rounded-2xl bg-ink px-6 font-medium text-canvas">
              Open it anyway
            </button>
          ) : (
            !problem &&
            status === 'ready' && (
              <>
                <p>Use the project on the Holobox screen, or open it on this phone.</p>
                <a
                  href={app.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mx-auto flex h-12 items-center gap-2 rounded-2xl border border-ink/15 bg-ink/6 px-5 text-sm font-medium text-ink active:bg-ink/12"
                >
                  <ExternalLink className="size-4" /> Open on this phone
                </a>
              </>
            )
          )}
        </div>
      )}

      <div className="flex gap-2.5">
        <button type="button" onClick={() => send({ type: 'view', view: 'apps' })} className="flex h-14 flex-1 items-center justify-center gap-3 rounded-2xl bg-ink font-medium text-canvas active:bg-ink/80">
          <ArrowLeft className="size-5" /> All applications
        </button>
        <button type="button" onClick={() => send({ type: 'app.reload' })} aria-label="Reload project" className="grid size-14 place-items-center rounded-2xl border border-ink/12 bg-ink/6 active:bg-ink/12">
          <RotateCw className="size-5" />
        </button>
      </div>
    </div>
  );
}
