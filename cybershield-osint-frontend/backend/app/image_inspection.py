from threading import Lock
from time import monotonic

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile

router = APIRouter()
MAX_FILE_BYTES = 25 * 1024 * 1024
RATE_LIMIT_REQUESTS = 20
RATE_LIMIT_WINDOW_SECONDS = 60 * 60
_rate_lock = Lock()
_rate_buckets: dict[str, tuple[float, int]] = {}

FORMATS = {
    'image/png': (b'\x89PNG\r\n\x1a\n', '.png'),
    'image/jpeg': (b'\xff\xd8\xff', '.jpg'),
    'image/webp': (None, '.webp'),
    'video/mp4': (None, '.mp4'),
}


def inspect_file(content: bytes | bytearray, declared_type: str, filename: str) -> dict:
    if not content:
        raise HTTPException(status_code=400, detail='The selected file is empty')
    if len(content) > MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail='Files must be 25 MB or smaller')

    detected_type = None
    if content.startswith(FORMATS['image/png'][0]):
        detected_type = 'image/png'
    elif content.startswith(FORMATS['image/jpeg'][0]):
        detected_type = 'image/jpeg'
    elif len(content) >= 12 and content[:4] == b'RIFF' and content[8:12] == b'WEBP':
        detected_type = 'image/webp'
    elif len(content) >= 12 and content[4:8] == b'ftyp':
        detected_type = 'video/mp4'

    if detected_type is None:
        raise HTTPException(
            status_code=415,
            detail='Supported file signatures: PNG, JPEG, WEBP, and MP4',
        )

    warnings = []
    if declared_type and declared_type != detected_type:
        warnings.append('The browser-declared media type does not match the file signature.')

    suffix = '.' + filename.rsplit('.', 1)[-1].lower() if '.' in filename else ''
    expected_suffix = FORMATS[detected_type][1]
    if detected_type == 'image/jpeg':
        extension_matches = suffix in {'.jpg', '.jpeg'}
    else:
        extension_matches = suffix == expected_suffix
    if suffix and not extension_matches:
        warnings.append('The filename extension does not match the detected file signature.')

    dimensions = None
    if detected_type == 'image/png' and len(content) >= 24:
        width = int.from_bytes(content[16:20], byteorder='big')
        height = int.from_bytes(content[20:24], byteorder='big')
        if width > 0 and height > 0:
            dimensions = {'width': width, 'height': height}

    return {
        'result_type': 'technical-file-preflight',
        'detected_format': detected_type,
        'declared_type_matches': not declared_type or declared_type == detected_type,
        'extension_matches': extension_matches if suffix else None,
        'size_bytes': len(content),
        'dimensions': dimensions,
        'warnings': warnings,
        'stored': False,
        'model_connected': False,
        'malware_scanner_connected': False,
        'interpretation': (
            'This checks limited file properties only. It cannot determine authenticity, '
            'consent, identity, intent, or whether an image was manipulated.'
        ),
    }


def enforce_rate_limit(request: Request) -> None:
    client = request.client.host if request.client else 'unknown'
    now = monotonic()
    with _rate_lock:
        expired = [
            address for address, (started_at, _) in _rate_buckets.items()
            if now - started_at >= RATE_LIMIT_WINDOW_SECONDS
        ]
        for address in expired:
            del _rate_buckets[address]

        if client not in _rate_buckets and len(_rate_buckets) >= 4096:
            oldest = min(_rate_buckets, key=lambda address: _rate_buckets[address][0])
            del _rate_buckets[oldest]

        started_at, count = _rate_buckets.get(client, (now, 0))
        if count >= RATE_LIMIT_REQUESTS:
            raise HTTPException(status_code=429, detail='Image inspection rate limit exceeded')
        _rate_buckets[client] = (started_at, count + 1)


@router.get('/api/v1/image/status')
def image_inspection_status():
    return {
        'status': 'available',
        'max_file_bytes': MAX_FILE_BYTES,
        'supported_formats': ['image/png', 'image/jpeg', 'image/webp', 'video/mp4'],
        'stored': False,
        'model_connected': False,
        'malware_scanner_connected': False,
    }


@router.post('/api/v1/image/inspect')
async def inspect_uploaded_file(
    request: Request,
    file: UploadFile = File(...),
    consent_to_process: bool = Form(...),
):
    enforce_rate_limit(request)
    if not consent_to_process:
        raise HTTPException(
            status_code=400,
            detail='Explicit consent to send this non-intimate file to the server is required',
        )

    content = bytearray()
    try:
        while True:
            chunk = await file.read(64 * 1024)
            if not chunk:
                break
            content.extend(chunk)
            if len(content) > MAX_FILE_BYTES:
                raise HTTPException(status_code=413, detail='Files must be 25 MB or smaller')
        return inspect_file(content, file.content_type or '', file.filename or '')
    finally:
        await file.close()
