"""Deepfake / synthetic-media analysis.

Two layers:
1. Local image forensics (always on, fast enough for live camera/video frames):
   error-level analysis, noise-residual consistency, frequency-spectrum artifacts,
   and metadata/provenance markers.
2. Optional AI vision review through Vercel AI Gateway for full scans.

Results are probabilistic indicators, never proof. Media is processed in memory
and never stored.
"""

import base64
import json
import logging
import os
import re
from io import BytesIO
from pathlib import Path
from threading import Lock
from time import monotonic

import httpx
import numpy as np
from dotenv import dotenv_values
from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from PIL import Image, ImageFilter, ImageOps, UnidentifiedImageError

logger = logging.getLogger(__name__)
router = APIRouter()

MAX_FULL_BYTES = 15 * 1024 * 1024
MAX_FRAME_BYTES = 4 * 1024 * 1024
GATEWAY_URL = 'https://ai-gateway.vercel.sh/v1/chat/completions'
VISION_MODEL = os.environ.get('DEEPFAKE_VISION_MODEL', 'google/gemini-2.5-flash')
BACKEND_DIR = Path(__file__).resolve().parent.parent

AI_MARKERS = (
    b'stable diffusion', b'midjourney', b'dall-e', b'dall\xc2\xb7e', b'firefly',
    b'novelai', b'comfyui', b'invokeai', b'leonardo.ai', b'imagen', b'flux',
    b'trainedalgorithmicmedia', b'compositewithtrainedalgorithmicmedia',
)

_limit_lock = Lock()
_limit_buckets: dict[str, tuple[float, int]] = {}
LIMITS = {'frame': (600, 10 * 60), 'full': (40, 60 * 60)}


def _rate_limit(request: Request, kind: str) -> None:
    max_requests, window = LIMITS[kind]
    client = f"{kind}:{request.client.host if request.client else 'unknown'}"
    now = monotonic()
    with _limit_lock:
        for key in [k for k, (start, _) in _limit_buckets.items() if now - start >= window]:
            del _limit_buckets[key]
        started, count = _limit_buckets.get(client, (now, 0))
        if count >= max_requests:
            raise HTTPException(429, 'Deepfake analysis rate limit reached. Please wait and retry.')
        _limit_buckets[client] = (started, count + 1)


def _gateway_token() -> str | None:
    for name in ('AI_GATEWAY_API_KEY', 'VERCEL_OIDC_TOKEN'):
        value = os.environ.get(name)
        if value:
            return value
    for env_file in (BACKEND_DIR / '.env.development.local', BACKEND_DIR.parent / '.env.development.local'):
        if env_file.exists():
            values = dotenv_values(env_file)
            for name in ('AI_GATEWAY_API_KEY', 'VERCEL_OIDC_TOKEN'):
                if values.get(name):
                    return values[name]
    return None


def ai_vision_available() -> bool:
    return _gateway_token() is not None


def _clip(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return float(max(low, min(high, value)))


def _load_image(content: bytes) -> Image.Image:
    try:
        image = Image.open(BytesIO(content))
        image.load()
    except (UnidentifiedImageError, OSError) as error:
        raise HTTPException(415, 'Upload a PNG, JPEG or WEBP image (video frames are sampled in the browser).') from error
    if image.format not in {'PNG', 'JPEG', 'WEBP', 'MPO'}:
        raise HTTPException(415, 'Supported image formats: PNG, JPEG, WEBP')
    return image


def _block_stats(values: np.ndarray, block: int) -> np.ndarray:
    h, w = values.shape
    h, w = h - h % block, w - w % block
    if h < block or w < block:
        return np.array([values.mean()])
    trimmed = values[:h, :w]
    return trimmed.reshape(h // block, block, w // block, block).mean(axis=(1, 3))


def error_level_analysis(rgb: Image.Image, with_heatmap: bool) -> tuple[dict, str | None]:
    buffer = BytesIO()
    rgb.save(buffer, 'JPEG', quality=90)
    buffer.seek(0)
    resaved = Image.open(buffer).convert('RGB')
    diff = np.abs(np.asarray(rgb, dtype=np.float32) - np.asarray(resaved, dtype=np.float32)).max(axis=2)

    blocks = _block_stats(diff, 16)
    mean = float(blocks.mean()) + 1e-6
    cv = float(blocks.std() / mean)
    hotspot_fraction = float((blocks > mean + 3 * blocks.std()).mean()) if blocks.size > 4 else 0.0
    score = _clip((cv - 0.55) / 1.1) * 0.75 + _clip(hotspot_fraction * 12) * 0.25

    heatmap = None
    if with_heatmap:
        scaled = np.clip(diff * (255.0 / max(np.percentile(diff, 99.5), 1.0)), 0, 255).astype(np.uint8)
        gray = Image.fromarray(scaled).filter(ImageFilter.GaussianBlur(1.2))
        tinted = ImageOps.colorize(gray, black='#0b0912', mid='#a3245f', white='#ffd2e6')
        tinted.thumbnail((480, 480))
        out = BytesIO()
        tinted.save(out, 'PNG', optimize=True)
        heatmap = 'data:image/png;base64,' + base64.b64encode(out.getvalue()).decode()

    return {
        'id': 'ela',
        'label': 'Compression consistency (ELA)',
        'score': round(score * 100),
        'detail': (
            'Uneven re-compression error suggests edited or pasted regions.'
            if score > 0.5 else 'Compression error is fairly uniform across the frame.'
        ),
    }, heatmap


def noise_consistency(gray: np.ndarray) -> dict:
    image = Image.fromarray(gray.astype(np.uint8))
    residual = gray - np.asarray(image.filter(ImageFilter.MedianFilter(3)), dtype=np.float32)
    local_energy = _block_stats(residual ** 2, 32)
    block_noise = np.sqrt(local_energy)
    mean_noise = float(block_noise.mean()) + 1e-6
    cv = float(block_noise.std() / mean_noise)
    smoothness = _clip((1.6 - mean_noise) / 1.4)
    inconsistency = _clip((cv - 0.45) / 0.9)
    score = inconsistency * 0.6 + smoothness * 0.4
    if smoothness > 0.6:
        detail = 'Sensor noise is unusually low — common in AI-generated or heavily smoothed images.'
    elif inconsistency > 0.5:
        detail = 'Noise level varies sharply between regions, a sign of compositing.'
    else:
        detail = 'Natural sensor-like noise is present and consistent.'
    return {'id': 'noise', 'label': 'Sensor noise pattern', 'score': round(score * 100), 'detail': detail}


def spectral_artifacts(gray: np.ndarray) -> dict:
    image = Image.fromarray(gray.astype(np.uint8)).resize((256, 256), Image.Resampling.BICUBIC)
    data = np.asarray(image, dtype=np.float32)
    data = (data - data.mean()) * np.outer(np.hanning(256), np.hanning(256))
    spectrum = np.log1p(np.abs(np.fft.fftshift(np.fft.fft2(data))))

    y, x = np.indices(spectrum.shape)
    radius = np.hypot(x - 128, y - 128).astype(int)
    radial = np.bincount(radius.ravel(), spectrum.ravel()) / np.maximum(np.bincount(radius.ravel()), 1)
    band = np.arange(8, 120)
    fit = np.polyfit(np.log(band), radial[band], 1)
    residual = radial[band] - np.polyval(fit, np.log(band))
    high_band_bump = float(np.clip(residual[-40:], 0, None).mean())

    mask = (radius > 40) & (radius < 125)
    mask[126:131, :] = False
    mask[:, 126:131] = False
    region = spectrum[mask]
    peak_ratio = float((region.max() - np.median(region)) / (region.std() + 1e-6))

    score = _clip(high_band_bump / 0.35) * 0.5 + _clip((peak_ratio - 6.0) / 6.0) * 0.5
    return {
        'id': 'spectrum',
        'label': 'Frequency-domain artifacts',
        'score': round(score * 100),
        'detail': (
            'Periodic high-frequency peaks resemble generator upsampling artifacts.'
            if score > 0.5 else 'Frequency spectrum decays like a natural camera image.'
        ),
    }


def metadata_signals(image: Image.Image, content: bytes) -> tuple[dict, bool, list[str]]:
    findings: list[str] = []
    lowered = content[:2_000_000].lower()
    generator_hit = next((marker.decode('utf-8', 'ignore') for marker in AI_MARKERS if marker in lowered), None)
    png_prompt = any(key in image.info for key in ('parameters', 'prompt', 'workflow', 'Dream'))
    has_c2pa = b'c2pa' in lowered or b'jumbf' in lowered

    exif = image.getexif()
    make, model, software = exif.get(271), exif.get(272), exif.get(305)
    if make or model:
        findings.append(f'Camera EXIF present: {" ".join(str(v) for v in (make, model) if v)}.')
    if software:
        findings.append(f'Editing software tag: {software}.')
    if has_c2pa:
        findings.append('Content Credentials (C2PA) manifest detected — check it with a C2PA verifier.')
    if generator_hit:
        findings.append(f'Generator marker found in file: "{generator_hit}".')
    if png_prompt:
        findings.append('Embedded generation prompt/workflow found in PNG metadata.')

    strong = bool(generator_hit or png_prompt)
    if strong:
        score = 0.97
    elif software and re.search(r'photoshop|gimp|facetune|snapseed|faceapp|remini', str(software), re.I):
        score = 0.55
    elif make or model:
        score = 0.12
    else:
        score = 0.35
        findings.append('No camera metadata (often stripped by apps and messengers; not conclusive).')

    return {
        'id': 'metadata',
        'label': 'Metadata & provenance',
        'score': round(score * 100),
        'detail': findings[0] if findings else 'No notable metadata markers.',
    }, strong, findings


def verdict_for(score: int) -> str:
    if score >= 65:
        return 'likely_manipulated'
    if score >= 40:
        return 'inconclusive'
    return 'likely_authentic'


def run_forensics(content: bytes, *, full: bool) -> dict:
    image = _load_image(content)
    rgb = ImageOps.exif_transpose(image).convert('RGB')
    rgb.thumbnail((1024, 1024) if full else (512, 512))
    gray = np.asarray(rgb.convert('L'), dtype=np.float32)

    ela, heatmap = error_level_analysis(rgb, with_heatmap=full)
    noise = noise_consistency(gray)
    spectrum = spectral_artifacts(gray)
    meta, strong_marker, meta_findings = metadata_signals(image, content)

    pixel_score = 0.36 * ela['score'] + 0.32 * noise['score'] + 0.32 * spectrum['score']
    combined = max(meta['score'], pixel_score) if strong_marker else 0.85 * pixel_score + 0.15 * meta['score']
    score = int(round(_clip(combined / 100, 0.02, 0.99) * 100))

    return {
        'score': score,
        'verdict': verdict_for(score),
        'signals': [ela, noise, spectrum, meta],
        'metadata_findings': meta_findings,
        'heatmap': heatmap,
        'dimensions': {'width': image.width, 'height': image.height},
        'image_for_ai': rgb,
    }


async def ai_vision_review(rgb: Image.Image) -> dict | None:
    token = _gateway_token()
    if not token:
        return None
    copy = rgb.copy()
    copy.thumbnail((1024, 1024))
    buffer = BytesIO()
    copy.save(buffer, 'JPEG', quality=88)
    data_url = 'data:image/jpeg;base64,' + base64.b64encode(buffer.getvalue()).decode()

    prompt = (
        'You are a digital media forensics assistant helping a women\'s-safety app detect deepfakes '
        'and AI-generated or manipulated images. Examine the image for synthetic-media artifacts: '
        'inconsistent lighting/shadows, warped backgrounds or text, irregular hands/teeth/ears/jewelry, '
        'hairline blending, face-swap seams, skin that is too smooth, mismatched reflections, '
        'and generator-typical textures. Do NOT identify or guess who any person is. '
        'Reply with JSON only: {"synthetic_probability": 0-100, "manipulation_probability": 0-100, '
        '"verdict": "likely_authentic" | "inconclusive" | "likely_manipulated", '
        '"observations": [up to 5 short strings describing concrete visual evidence]}'
    )
    payload = {
        'model': VISION_MODEL,
        'messages': [{
            'role': 'user',
            'content': [
                {'type': 'text', 'text': prompt},
                {'type': 'image_url', 'image_url': {'url': data_url}},
            ],
        }],
        'response_format': {'type': 'json_object'},
        'temperature': 0.1,
    }
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(GATEWAY_URL, json=payload, headers={'Authorization': f'Bearer {token}'})
        response.raise_for_status()
        text = response.json()['choices'][0]['message']['content']
        match = re.search(r'\{.*\}', text, re.S)
        parsed = json.loads(match.group(0) if match else text)
        synthetic = int(_clip(float(parsed.get('synthetic_probability', 0)) / 100) * 100)
        manipulation = int(_clip(float(parsed.get('manipulation_probability', 0)) / 100) * 100)
        observations = [str(item)[:200] for item in parsed.get('observations', [])][:5]
        return {
            'model': VISION_MODEL,
            'synthetic_probability': synthetic,
            'manipulation_probability': manipulation,
            'score': max(synthetic, manipulation),
            'observations': observations,
        }
    except httpx.HTTPStatusError as error:
        logger.warning('AI vision review failed: %s', error.response.text[:300])
        if error.response.status_code == 403 and 'customer_verification_required' in error.response.text:
            message = 'AI vision review needs AI Gateway activation (add a card in Vercel AI Gateway settings).'
        elif error.response.status_code == 429:
            message = 'AI vision review is rate limited right now.'
        else:
            message = 'AI vision review was unavailable for this scan.'
        return {'model': VISION_MODEL, 'error': message}
    except (httpx.HTTPError, KeyError, ValueError, json.JSONDecodeError) as error:
        logger.warning('AI vision review failed: %s', error)
        return {'model': VISION_MODEL, 'error': 'AI vision review was unavailable for this scan.'}


async def _read_upload(file: UploadFile, limit: int) -> bytes:
    content = bytearray()
    try:
        while chunk := await file.read(64 * 1024):
            content.extend(chunk)
            if len(content) > limit:
                raise HTTPException(413, f'Images must be {limit // (1024 * 1024)} MB or smaller')
    finally:
        await file.close()
    if not content:
        raise HTTPException(400, 'The selected file is empty')
    return bytes(content)


def _require_consent(consent: bool) -> None:
    if not consent:
        raise HTTPException(400, 'Consent to process this non-intimate media is required')


@router.get('/api/v1/deepfake/status')
def deepfake_status():
    return {
        'status': 'active',
        'forensics': 'active',
        'ai_vision': 'connected' if ai_vision_available() else 'not_configured',
        'model': VISION_MODEL,
        'realtime': True,
        'max_full_bytes': MAX_FULL_BYTES,
        'max_frame_bytes': MAX_FRAME_BYTES,
        'stored': False,
    }


@router.post('/api/v1/deepfake/frame')
async def analyze_frame(request: Request, file: UploadFile = File(...), consent_to_process: bool = Form(...)):
    _rate_limit(request, 'frame')
    _require_consent(consent_to_process)
    content = await _read_upload(file, MAX_FRAME_BYTES)
    result = run_forensics(content, full=False)
    result.pop('image_for_ai')
    result.pop('heatmap')
    return {**result, 'mode': 'frame', 'stored': False}


@router.post('/api/v1/deepfake/analyze')
async def analyze_full(
    request: Request,
    file: UploadFile = File(...),
    consent_to_process: bool = Form(...),
    use_ai: bool = Form(True),
):
    _rate_limit(request, 'full')
    _require_consent(consent_to_process)
    content = await _read_upload(file, MAX_FULL_BYTES)
    result = run_forensics(content, full=True)
    rgb = result.pop('image_for_ai')

    ai = await ai_vision_review(rgb) if use_ai else None
    forensic_score = result['score']
    final = forensic_score
    if ai and 'score' in ai:
        final = int(round(0.65 * ai['score'] + 0.35 * forensic_score))
        if any(s['id'] == 'metadata' and s['score'] >= 90 for s in result['signals']):
            final = max(final, 90)

    return {
        **result,
        'mode': 'full',
        'forensic_score': forensic_score,
        'score': final,
        'verdict': verdict_for(final),
        'ai': ai,
        'stored': False,
        'interpretation': (
            'This is a probabilistic indicator from image forensics'
            + (' and an AI vision model' if ai and 'score' in ai else '')
            + '. It is not proof of manipulation or authenticity and does not identify anyone.'
        ),
    }
