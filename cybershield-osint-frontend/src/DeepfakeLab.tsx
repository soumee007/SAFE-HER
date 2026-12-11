import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity, Camera, CameraOff, Film, Image as ImageIcon, Pause, Play,
  ScanFace, ShieldCheck, Sparkles, Upload,
} from 'lucide-react';

const FRAME_INTERVAL_MS = 1200;
const TIMELINE_LENGTH = 48;
const MAX_FILE_BYTES = 15 * 1024 * 1024;

type Signal = { id: string; label: string; score: number; detail: string };
type AnalysisResult = {
  score: number;
  signals: Signal[];
  interpretation: string;
};
export type DeepfakeScanRecord = {
  id: string;
  source: string;
  score: number;
  verdict: 'inconclusive';
  created: string;
  ai: false;
};
type Mode = 'image' | 'video' | 'camera';

const HISTORY_KEY = 'safeher-deepfake-scans';

export function readDeepfakeHistory(): DeepfakeScanRecord[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(parsed) ? parsed as DeepfakeScanRecord[] : [];
  } catch {
    return [];
  }
}

function saveHistory(record: DeepfakeScanRecord) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([record, ...readDeepfakeHistory()].slice(0, 25)));
  } catch {
    // Analysis remains available if browser storage is disabled or full.
  }
}

function clamp(value: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

/** Experimental pixel statistics only. This is not a validated deepfake detector. */
async function analyzeLocally(blob: Blob): Promise<AnalysisResult> {
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('This browser could not create a local image analysis canvas.');
    context.drawImage(bitmap, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height).data;
    const gray = new Float32Array(width * height);
    for (let i = 0, p = 0; i < pixels.length; i += 4, p++) {
      gray[p] = pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114;
    }

    const blockMeans: number[] = [];
    const blockVariances: number[] = [];
    const block = 16;
    for (let by = 0; by < height; by += block) {
      for (let bx = 0; bx < width; bx += block) {
        let sum = 0;
        let sumSq = 0;
        let count = 0;
        for (let y = by; y < Math.min(by + block, height); y++) {
          for (let x = bx; x < Math.min(bx + block, width); x++) {
            const value = gray[y * width + x];
            sum += value;
            sumSq += value * value;
            count++;
          }
        }
        if (count) {
          const average = sum / count;
          blockMeans.push(average);
          blockVariances.push(Math.max(0, sumSq / count - average * average));
        }
      }
    }

    const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
    const variance = (values: number[]) => {
      const average = mean(values);
      return mean(values.map((value) => (value - average) ** 2));
    };
    const meanVariance = mean(blockVariances);
    const blockContrast = clamp(Math.sqrt(variance(blockMeans)) / 1.8);
    const textureVariation = clamp(Math.sqrt(variance(blockVariances)) / (meanVariance + 30) * 55);
    let edgeSum = 0;
    let edgeCount = 0;
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width - 1; x += 2) {
        edgeSum += Math.abs(gray[y * width + x] - gray[y * width + x + 1]);
        edgeCount++;
      }
    }
    const edgeVariation = clamp(Math.abs(mean(Array.from(blockVariances)) - (edgeSum / Math.max(edgeCount, 1)) ** 2) / 18);
    const score = Math.round((blockContrast + textureVariation + edgeVariation) / 3);
    return {
      score,
      signals: [
        { id: 'contrast', label: 'Block contrast variation', score: Math.round(blockContrast), detail: 'Variation in brightness between small image regions; strongly affected by lighting and scene content.' },
        { id: 'texture', label: 'Texture variation', score: Math.round(textureVariation), detail: 'Differences in local pixel texture; compression, blur, and resizing can change this signal.' },
        { id: 'edges', label: 'Edge-pattern variation', score: Math.round(edgeVariation), detail: 'A simple edge statistic, not a trained model or proof of manipulation.' },
      ],
      interpretation: 'Experimental browser-only pixel statistics. This score is not a probability, has not been validated for deepfake detection, and cannot determine whether media is authentic or manipulated. No media was uploaded or saved by this scan.',
    };
  } finally {
    bitmap.close();
  }
}

function captureFrame(video: HTMLVideoElement, maxSide = 512): Promise<Blob | null> {
  if (!video.videoWidth || !video.videoHeight) return Promise.resolve(null);
  const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) return Promise.resolve(null);
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
}

export default function DeepfakeLab({ setToast }: { setToast: (message: string) => void }) {
  const [mode, setMode] = useState<Mode>('camera');
  const [consent, setConsent] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [timeline, setTimeline] = useState<number[]>([]);
  const [framesAnalyzed, setFramesAnalyzed] = useState(0);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [imageName, setImageName] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inFlight = useRef(false);
  const imageFileRef = useRef<File | null>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOn(false);
    setStreaming(false);
  }, []);
  useEffect(() => () => streamRef.current?.getTracks().forEach((track) => track.stop()), []);
  useEffect(() => () => { if (imageUrl) URL.revokeObjectURL(imageUrl); }, [imageUrl]);
  useEffect(() => () => { if (videoUrl) URL.revokeObjectURL(videoUrl); }, [videoUrl]);

  const analyzeCurrentFrame = useCallback(async () => {
    const video = videoRef.current;
    if (!video || inFlight.current || video.readyState < 2) return;
    inFlight.current = true;
    try {
      const blob = await captureFrame(video);
      if (!blob) return;
      const frame = await analyzeLocally(blob);
      setTimeline((previous) => [...previous, frame.score].slice(-TIMELINE_LENGTH));
      setFramesAnalyzed((count) => count + 1);
      setResult(frame);
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Local frame analysis failed.');
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    if (!streaming || !consent) return;
    const timer = window.setInterval(() => { void analyzeCurrentFrame(); }, FRAME_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [streaming, consent, analyzeCurrentFrame]);

  function switchMode(next: Mode) {
    if (next !== 'camera') stopCamera();
    setMode(next);
    setResult(null);
    setError('');
    setTimeline([]);
    setFramesAnalyzed(0);
  }

  async function startCamera() {
    if (!consent) { setError('Confirm consent before starting local analysis.'); return; }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError('Camera access requires HTTPS and a supported browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setTimeline([]);
      setFramesAnalyzed(0);
      setCameraOn(true);
      setStreaming(true);
      setError('');
    } catch {
      setError('Camera permission was denied or no camera is available.');
    }
  }

  function chooseImage(file?: File) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) { setError('Choose an image smaller than 15 MB.'); return; }
    if (!file.type.startsWith('image/')) { setError('Choose an image file.'); return; }
    setImageName(file.name);
    imageFileRef.current = file;
    setImageUrl(URL.createObjectURL(file));
    setResult(null);
    setError('');
  }

  function chooseVideo(file?: File) {
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) { setError('Choose a video smaller than 100 MB.'); return; }
    setVideoUrl(URL.createObjectURL(file));
    setResult(null);
    setTimeline([]);
    setFramesAnalyzed(0);
    setError('');
  }

  async function scanImage() {
    const file = imageFileRef.current;
    if (!file || !consent) { setError('Select a non-intimate image and confirm consent first.'); return; }
    setBusy(true);
    setError('');
    try {
      const analysis = await analyzeLocally(file);
      setResult(analysis);
      saveHistory({ id: crypto.randomUUID(), source: imageName || 'Local image', score: analysis.score, verdict: 'inconclusive', created: new Date().toISOString(), ai: false });
      setToast(`Local visual signal calculated (${analysis.score}/100). This is not a deepfake verdict.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Local image analysis failed.');
    } finally {
      setBusy(false);
    }
  }

  const average = timeline.length ? Math.round(timeline.reduce((sum, value) => sum + value, 0) / timeline.length) : null;
  const peak = timeline.length ? Math.max(...timeline) : null;

  return (
    <div className="dfl">
      <div className="page-heading"><div><span className="eyebrow">PRIVATE · BROWSER-ONLY MEDIA REVIEW</span><h1>Deepfake Lab</h1><p>Preview images, video frames, and your camera locally. This experimental pixel-statistics demo is not a validated deepfake detector and does not determine authenticity.</p></div></div>
      <div className="dfl-status"><span className="on"><i /> Local pixel analysis active</span><span className="off"><i /> AI vision not connected</span><span className="on"><i /> Media stays in this browser</span></div>
      <label className="dfl-consent"><input type="checkbox" checked={consent} onChange={(event) => { setConsent(event.target.checked); if (!event.target.checked) setStreaming(false); }} /><span>I have the right to analyze this media, it is not an intimate image, and I consent to local in-memory processing for this scan only.</span></label>
      <div className="dfl-tabs" role="tablist" aria-label="Analysis source">
        {([['camera', Camera, 'Live camera'], ['video', Film, 'Video file'], ['image', ImageIcon, 'Photo']] as const).map(([id, Icon, label]) => <button key={id} role="tab" aria-selected={mode === id} className={mode === id ? 'active' : ''} onClick={() => switchMode(id)}><Icon size={18} /> {label}</button>)}
      </div>
      <div className="dfl-grid">
        <section className="panel dfl-stage">
          {mode === 'image' ? <div className="dfl-viewport">{imageUrl ? <img src={imageUrl} alt="Selected image preview; processed locally" /> : <label className="dfl-empty"><Upload size={28} /><b>Choose a photo</b><small>PNG, JPEG or WEBP up to 15 MB · processed locally</small><input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => chooseImage(event.target.files?.[0])} /></label>}</div> : <div className="dfl-viewport">
            <video ref={videoRef} src={mode === 'video' ? videoUrl || undefined : undefined} playsInline muted controls={mode === 'video' && Boolean(videoUrl)} onPlay={() => mode === 'video' && consent && setStreaming(true)} onPause={() => mode === 'video' && setStreaming(false)} onEnded={() => mode === 'video' && setStreaming(false)} className={(mode === 'camera' && cameraOn) || (mode === 'video' && videoUrl) ? '' : 'hidden'} />
            {mode === 'camera' && !cameraOn && <div className="dfl-empty"><ScanFace size={30} /><b>Live camera local preview</b><small>Frames are analyzed in this browser after you consent.</small></div>}
            {mode === 'video' && !videoUrl && <label className="dfl-empty"><Film size={28} /><b>Choose a video</b><small>Frames are sampled while it plays; video is not uploaded.</small><input type="file" accept="video/*" className="sr-only" onChange={(event) => chooseVideo(event.target.files?.[0])} /></label>}
          </div>}
          <div className="dfl-controls">
            {mode === 'camera' && (cameraOn ? <button className="button secondary" onClick={stopCamera}><CameraOff size={17} /> Stop camera</button> : <button className="button primary" onClick={() => void startCamera()} disabled={!consent}><Camera size={17} /> Start live local analysis</button>)}
            {mode === 'camera' && cameraOn && <button className="button secondary" onClick={() => setStreaming((value) => !value)}>{streaming ? <><Pause size={17} /> Pause</> : <><Play size={17} /> Resume</>}</button>}
            {mode === 'video' && videoUrl && <label className="button secondary"><Film size={17} /> Change video<input type="file" accept="video/*" className="sr-only" onChange={(event) => chooseVideo(event.target.files?.[0])} /></label>}
            {mode === 'image' && imageUrl && <><button className="button primary" disabled={busy || !consent} onClick={() => void scanImage()}><Sparkles size={17} /> {busy ? 'Analyzing locally…' : 'Calculate local visual signal'}</button><label className="button secondary"><Upload size={17} /> Change photo<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => chooseImage(event.target.files?.[0])} /></label></>}
          </div>
          {mode !== 'image' && <div className="dfl-timeline"><div className="dfl-timeline-head"><b>Experimental visual signal by frame</b><span>{framesAnalyzed} frames · avg {average ?? '—'} · peak {peak ?? '—'} (0–100)</span></div><div className="dfl-bars" aria-label="Experimental local pixel signal per frame" role="img">{Array.from({ length: TIMELINE_LENGTH }, (_, index) => { const value = timeline[index - (TIMELINE_LENGTH - timeline.length)]; return <span key={index} style={{ height: value === undefined ? '4%' : `${Math.max(value, 4)}%` }} />; })}</div></div>}
          {error && <p className="dfl-error" role="alert">{error}</p>}
        </section>
        <aside className="panel dfl-result">{result ? <><div className="dfl-placeholder"><Activity size={26} /><b>Experimental local visual signal: {result.score}/100</b><span>This is not a probability or a deepfake/authenticity verdict.</span></div><ul className="dfl-signals">{result.signals.map((signal) => <li key={signal.id}><div><b>{signal.label}</b><span>{signal.score}/100</span></div><div className="meter"><i style={{ width: `${signal.score}%` }} /></div><small>{signal.detail}</small></li>)}</ul><p className="dfl-note"><ShieldCheck size={16} /> {result.interpretation}</p></> : <div className="dfl-placeholder"><ShieldCheck size={30} /><b>No local analysis yet</b><span>{mode === 'image' ? 'Choose a photo and calculate its experimental pixel signal.' : 'Allow consent, then start the camera or play a local video.'}</span></div>}</aside>
      </div>
    </div>
  );
}
