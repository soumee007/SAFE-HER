import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity, Camera, CameraOff, Cpu, Film, Image as ImageIcon, Layers, Pause, Play,
  ScanFace, ShieldCheck, Sparkles, Upload,
} from 'lucide-react';

const browserHost = window.location.hostname || 'localhost';
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL
  || (import.meta.env.DEV || window.location.protocol === 'https:' ? '' : `http://${browserHost}:8000`);

const HISTORY_KEY = 'safeher-deepfake-scans';
const FRAME_INTERVAL_MS = 1000;
const TIMELINE_LENGTH = 48;

type Verdict = 'likely_authentic' | 'inconclusive' | 'likely_manipulated';
type Signal = { id: string; label: string; score: number; detail: string };
type AiReview = { model: string; synthetic_probability?: number; manipulation_probability?: number; score?: number; observations?: string[]; error?: string };
type AnalysisResult = {
  score: number;
  verdict: Verdict;
  signals: Signal[];
  metadata_findings?: string[];
  heatmap?: string | null;
  forensic_score?: number;
  ai?: AiReview | null;
  interpretation?: string;
};
type EngineStatus = { forensics: string; ai_vision: string; model: string };
export type DeepfakeScanRecord = { id: string; source: string; score: number; verdict: Verdict; created: string; ai: boolean };
type Mode = 'image' | 'video' | 'camera';

const verdictCopy: Record<Verdict, { label: string; tone: string }> = {
  likely_authentic: { label: 'Likely authentic', tone: 'safe' },
  inconclusive: { label: 'Inconclusive', tone: 'warn' },
  likely_manipulated: { label: 'Likely manipulated / AI-generated', tone: 'alert' },
};

export function readDeepfakeHistory(): DeepfakeScanRecord[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistory(record: DeepfakeScanRecord) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify([record, ...readDeepfakeHistory()].slice(0, 25)));
}

function verdictFor(score: number): Verdict {
  if (score >= 65) return 'likely_manipulated';
  if (score >= 40) return 'inconclusive';
  return 'likely_authentic';
}

function captureFrame(video: HTMLVideoElement, maxSide: number): Promise<Blob | null> {
  const { videoWidth, videoHeight } = video;
  if (!videoWidth || !videoHeight) return Promise.resolve(null);
  const scale = Math.min(1, maxSide / Math.max(videoWidth, videoHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(videoWidth * scale);
  canvas.height = Math.round(videoHeight * scale);
  canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
}

async function postAnalysis(path: 'frame' | 'analyze', blob: Blob, filename: string): Promise<AnalysisResult> {
  const body = new FormData();
  body.append('file', blob, filename);
  body.append('consent_to_process', 'true');
  const response = await fetch(`${API_BASE_URL}/api/v1/deepfake/${path}`, { method: 'POST', body });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.detail || 'Analysis failed. Please try again.');
  return payload as AnalysisResult;
}

export default function DeepfakeLab({ setToast }: { setToast: (message: string) => void }) {
  const [mode, setMode] = useState<Mode>('camera');
  const [consent, setConsent] = useState(false);
  const [engine, setEngine] = useState<EngineStatus | null>(null);
  const [engineError, setEngineError] = useState('');

  const [imageUrl, setImageUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [streaming, setStreaming] = useState(false);

  const [liveScore, setLiveScore] = useState<number | null>(null);
  const [liveSignals, setLiveSignals] = useState<Signal[]>([]);
  const [timeline, setTimeline] = useState<number[]>([]);
  const [framesAnalyzed, setFramesAnalyzed] = useState(0);

  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inFlight = useRef(false);
  const imageFileRef = useRef<File | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE_URL}/api/v1/deepfake/status`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('offline'))))
      .then(setEngine)
      .catch((reason) => { if (reason.name !== 'AbortError') setEngineError('Analysis engine is offline. Start the backend API to enable scans.'); });
    return () => controller.abort();
  }, []);

  const resetLive = useCallback(() => {
    setLiveScore(null);
    setLiveSignals([]);
    setTimeline([]);
    setFramesAnalyzed(0);
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOn(false);
    setStreaming(false);
  }, []);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => () => { if (imageUrl) URL.revokeObjectURL(imageUrl); }, [imageUrl]);
  useEffect(() => () => { if (videoUrl) URL.revokeObjectURL(videoUrl); }, [videoUrl]);

  const analyzeCurrentFrame = useCallback(async () => {
    const video = videoRef.current;
    if (!video || inFlight.current || video.readyState < 2) return;
    inFlight.current = true;
    try {
      const blob = await captureFrame(video, 512);
      if (!blob) return;
      const frame = await postAnalysis('frame', blob, 'frame.jpg');
      setLiveScore(frame.score);
      setLiveSignals(frame.signals);
      setTimeline((previous) => [...previous, frame.score].slice(-TIMELINE_LENGTH));
      setFramesAnalyzed((count) => count + 1);
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Frame analysis failed');
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    if (!streaming || !consent) return;
    const timer = window.setInterval(analyzeCurrentFrame, FRAME_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [streaming, consent, analyzeCurrentFrame]);

  function switchMode(next: Mode) {
    if (next !== 'camera') stopCamera();
    setMode(next);
    setResult(null);
    setError('');
    resetLive();
  }

  async function startCamera() {
    if (!consent) { setError('Confirm consent before starting live analysis.'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      resetLive();
      setCameraOn(true);
      setStreaming(true);
      setError('');
    } catch {
      setError('Camera permission was denied or no camera is available.');
    }
  }

  function chooseImage(file: File | undefined) {
    if (!file) return;
    imageFileRef.current = file;
    setImageUrl(URL.createObjectURL(file));
    setResult(null);
    setShowHeatmap(false);
  }

  function chooseVideo(file: File | undefined) {
    if (!file) return;
    resetLive();
    setResult(null);
    setVideoUrl(URL.createObjectURL(file));
  }

  async function runFullScan(blob: Blob, filename: string, source: string) {
    if (!consent) { setError('Confirm consent before running a scan.'); return; }
    setBusy(true);
    setError('');
    try {
      const analysis = await postAnalysis('analyze', blob, filename);
      setResult(analysis);
      setShowHeatmap(false);
      saveHistory({
        id: crypto.randomUUID(),
        source,
        score: analysis.score,
        verdict: analysis.verdict,
        created: new Date().toISOString(),
        ai: Boolean(analysis.ai && analysis.ai.score !== undefined),
      });
      setToast(`Deep scan complete: ${verdictCopy[analysis.verdict].label} (${analysis.score}%)`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Scan failed');
    } finally {
      setBusy(false);
    }
  }

  async function deepScanFrame() {
    const video = videoRef.current;
    if (!video) return;
    const blob = await captureFrame(video, 1280);
    if (blob) await runFullScan(blob, 'frame.jpg', mode === 'camera' ? 'Live camera frame' : 'Video frame');
  }

  const aiConnected = engine?.ai_vision === 'connected';
  const average = timeline.length ? Math.round(timeline.reduce((sum, value) => sum + value, 0) / timeline.length) : null;
  const peak = timeline.length ? Math.max(...timeline) : null;

  return (
    <div className="dfl">
      <div className="page-heading">
        <div>
          <span className="eyebrow">REAL-TIME DEEPFAKE ANALYSIS</span>
          <h1>Deepfake Lab</h1>
          <p>Scan a photo, a video while it plays, or your live camera. Every frame is checked for compression, noise, frequency and metadata traces of manipulation{aiConnected ? ', and deep scans add an AI vision review' : ''}.</p>
        </div>
      </div>

      <div className="dfl-status">
        <span className={engine ? 'on' : 'off'}><i /> Forensic engine {engine ? 'active' : engineError ? 'offline' : 'connecting'}</span>
        <span className={aiConnected ? 'on' : 'off'}><i /> AI vision {aiConnected ? `connected · ${engine?.model}` : 'not connected'}</span>
        <span className="on"><i /> Media never stored</span>
      </div>
      {engineError && <p className="dfl-error" role="alert">{engineError}</p>}

      <label className="dfl-consent">
        <input type="checkbox" checked={consent} onChange={(event) => { setConsent(event.target.checked); if (!event.target.checked) setStreaming(false); }} />
        <span>I have the right to analyze this media, it is not an intimate image, and I consent to it being processed in memory for this scan only.</span>
      </label>

      <div className="dfl-tabs" role="tablist" aria-label="Analysis source">
        {([['camera', Camera, 'Live camera'], ['video', Film, 'Video file'], ['image', ImageIcon, 'Photo']] as const).map(([id, Icon, label]) => (
          <button key={id} role="tab" aria-selected={mode === id} className={mode === id ? 'active' : ''} onClick={() => switchMode(id)}>
            <Icon size={18} /> {label}
          </button>
        ))}
      </div>

      <div className="dfl-grid">
        <section className="panel dfl-stage">
          {mode === 'image' ? (
            <div className="dfl-viewport">
              {imageUrl ? (
                <>
                  <img src={showHeatmap && result?.heatmap ? result.heatmap : imageUrl} alt={showHeatmap ? 'Error-level heatmap of the uploaded image' : 'Uploaded image being analyzed'} />
                  {busy && <div className="dfl-scanline" aria-hidden="true" />}
                </>
              ) : (
                <label className="dfl-empty">
                  <Upload size={28} />
                  <b>Drop or choose a photo</b>
                  <small>PNG, JPEG or WEBP up to 15 MB</small>
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => chooseImage(event.target.files?.[0])} />
                </label>
              )}
            </div>
          ) : (
            <div className="dfl-viewport">
              <video
                ref={videoRef}
                src={mode === 'video' ? videoUrl || undefined : undefined}
                playsInline
                muted
                controls={mode === 'video' && Boolean(videoUrl)}
                onPlay={() => mode === 'video' && setStreaming(true)}
                onPause={() => mode === 'video' && setStreaming(false)}
                onEnded={() => mode === 'video' && setStreaming(false)}
                className={(mode === 'camera' && cameraOn) || (mode === 'video' && videoUrl) ? '' : 'hidden'}
              />
              {streaming && consent && <div className="dfl-scanline" aria-hidden="true" />}
              {streaming && consent && liveScore !== null && (
                <div className={`dfl-overlay ${verdictCopy[verdictFor(liveScore)].tone}`} aria-live="polite">
                  <Activity size={14} /> LIVE {liveScore}%
                </div>
              )}
              {mode === 'camera' && !cameraOn && (
                <div className="dfl-empty">
                  <ScanFace size={30} />
                  <b>Live camera analysis</b>
                  <small>Point at a screen showing a suspicious video call or clip.</small>
                </div>
              )}
              {mode === 'video' && !videoUrl && (
                <label className="dfl-empty">
                  <Film size={28} />
                  <b>Choose a video</b>
                  <small>Frames are sampled every second while it plays</small>
                  <input type="file" accept="video/*" className="sr-only" onChange={(event) => chooseVideo(event.target.files?.[0])} />
                </label>
              )}
            </div>
          )}

          <div className="dfl-controls">
            {mode === 'camera' && (cameraOn
              ? <button className="button secondary" onClick={stopCamera}><CameraOff size={17} /> Stop camera</button>
              : <button className="button primary" onClick={startCamera} disabled={!consent || !engine}><Camera size={17} /> Start live analysis</button>)}
            {mode === 'camera' && cameraOn && (
              <button className="button secondary" onClick={() => setStreaming((value) => !value)}>
                {streaming ? <><Pause size={17} /> Pause</> : <><Play size={17} /> Resume</>}
              </button>
            )}
            {mode === 'video' && videoUrl && (
              <label className="button secondary">
                <Film size={17} /> Change video
                <input type="file" accept="video/*" className="sr-only" onChange={(event) => chooseVideo(event.target.files?.[0])} />
              </label>
            )}
            {mode === 'image' && imageUrl && (
              <>
                <button className="button primary" disabled={busy || !consent || !engine} onClick={() => imageFileRef.current && runFullScan(imageFileRef.current, imageFileRef.current.name, 'Uploaded photo')}>
                  <Sparkles size={17} /> {busy ? 'Scanning…' : 'Run deep scan'}
                </button>
                <label className="button secondary">
                  <Upload size={17} /> Change photo
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => chooseImage(event.target.files?.[0])} />
                </label>
                {result?.heatmap && (
                  <button className="button secondary" aria-pressed={showHeatmap} onClick={() => setShowHeatmap((value) => !value)}>
                    <Layers size={17} /> {showHeatmap ? 'Show original' : 'Show heatmap'}
                  </button>
                )}
              </>
            )}
            {mode !== 'image' && ((mode === 'camera' && cameraOn) || (mode === 'video' && videoUrl)) && (
              <button className="button primary" disabled={busy || !consent || !engine} onClick={deepScanFrame}>
                <Sparkles size={17} /> {busy ? 'Scanning…' : 'Deep scan this frame'}
              </button>
            )}
          </div>

          {mode !== 'image' && (
            <div className="dfl-timeline">
              <div className="dfl-timeline-head">
                <b>Frame-by-frame likelihood</b>
                <span>{framesAnalyzed} frames · avg {average ?? '—'}% · peak {peak ?? '—'}%</span>
              </div>
              <div className="dfl-bars" aria-label="Deepfake likelihood per analyzed frame" role="img">
                {Array.from({ length: TIMELINE_LENGTH }, (_, index) => {
                  const value = timeline[index - (TIMELINE_LENGTH - timeline.length)];
                  return <span key={index} className={value === undefined ? '' : verdictCopy[verdictFor(value)].tone} style={{ height: value === undefined ? '4%' : `${Math.max(value, 4)}%` }} />;
                })}
              </div>
            </div>
          )}
          {error && <p className="dfl-error" role="alert">{error}</p>}
        </section>

        <aside className="panel dfl-result">
          {result ? (
            <ResultView result={result} />
          ) : mode !== 'image' && liveScore !== null ? (
            <>
              <Gauge score={liveScore} caption="Live frame score" />
              <SignalList signals={liveSignals} />
              <p className="dfl-note"><Cpu size={16} /> Live mode runs fast pixel forensics on every frame. Use “Deep scan this frame” for a full review{aiConnected ? ' with AI vision' : ''}.</p>
            </>
          ) : (
            <div className="dfl-placeholder">
              <ShieldCheck size={30} />
              <b>No scan yet</b>
              <span>{mode === 'image' ? 'Choose a photo and run a deep scan.' : mode === 'video' ? 'Choose a video and press play to analyze in real time.' : 'Start the camera to analyze frames in real time.'}</span>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function Gauge({ score, caption }: { score: number; caption: string }) {
  const verdict = verdictFor(score);
  const circumference = 2 * Math.PI * 52;
  return (
    <div className={`dfl-gauge ${verdictCopy[verdict].tone}`}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="52" className="track" />
        <circle cx="60" cy="60" r="52" className="value" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - score / 100)} />
      </svg>
      <div><b>{score}%</b><span>{caption}</span></div>
      <strong>{verdictCopy[verdict].label}</strong>
    </div>
  );
}

function SignalList({ signals }: { signals: Signal[] }) {
  return (
    <ul className="dfl-signals">
      {signals.map((signal) => (
        <li key={signal.id}>
          <div><b>{signal.label}</b><span>{signal.score}%</span></div>
          <div className="meter"><i className={verdictCopy[verdictFor(signal.score)].tone} style={{ width: `${Math.max(signal.score, 2)}%` }} /></div>
          <small>{signal.detail}</small>
        </li>
      ))}
    </ul>
  );
}

function ResultView({ result }: { result: AnalysisResult }) {
  const ai = result.ai;
  return (
    <>
      <Gauge score={result.score} caption="Deepfake likelihood" />
      {ai && ai.score !== undefined && (
        <div className="dfl-split">
          <span><small>AI vision</small><b>{ai.score}%</b></span>
          <span><small>Forensics</small><b>{result.forensic_score}%</b></span>
        </div>
      )}
      {ai?.observations && ai.observations.length > 0 && (
        <div className="dfl-ai">
          <h3><Sparkles size={15} /> AI vision observations</h3>
          <ul>{ai.observations.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
      )}
      {ai?.error && <p className="dfl-note">{ai.error} Forensic score shown.</p>}
      <SignalList signals={result.signals} />
      {result.metadata_findings && result.metadata_findings.length > 1 && (
        <ul className="dfl-findings">{result.metadata_findings.slice(1).map((item) => <li key={item}>{item}</li>)}</ul>
      )}
      <p className="dfl-note"><ShieldCheck size={16} /> {result.interpretation}</p>
    </>
  );
}
