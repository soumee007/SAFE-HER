import html
import json
import os
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from dotenv import dotenv_values

PROJECT_ROOT = Path(__file__).resolve().parents[2]
LOCALE_DIR = PROJECT_ROOT / 'src' / 'locales'
ENV_FILE = PROJECT_ROOT / 'backend' / '.env'
GOOGLE_TRANSLATE_URL = 'https://translation.googleapis.com/language/translate/v2'


def main():
    env_values = dotenv_values(ENV_FILE)
    api_key = os.environ.get('GOOGLE_TRANSLATE_API_KEY') or env_values.get('GOOGLE_TRANSLATE_API_KEY')
    if not api_key:
        raise SystemExit(
            'Set GOOGLE_TRANSLATE_API_KEY privately in backend/.env or the process environment.'
        )

    source = json.loads((LOCALE_DIR / 'en.json').read_text(encoding='utf-8'))
    languages = json.loads((LOCALE_DIR / 'languages.json').read_text(encoding='utf-8'))
    keys = list(source)
    values = [source[key] for key in keys]

    for language in languages:
        code = language['code']
        if code == 'en':
            continue

        payload = json.dumps({
            'q': values,
            'source': 'en',
            'target': code,
            'format': 'text',
        }, ensure_ascii=False).encode('utf-8')
        request = Request(
            GOOGLE_TRANSLATE_URL,
            data=payload,
            headers={
                'Content-Type': 'application/json; charset=utf-8',
                'X-Goog-Api-Key': api_key,
            },
            method='POST',
        )
        try:
            with urlopen(request, timeout=45) as response:
                translated = json.loads(response.read().decode('utf-8'))
        except HTTPError as error:
            raise SystemExit(
                f"Google Translation failed for {code} with HTTP {error.code}; generation stopped."
            ) from None
        except URLError:
            raise SystemExit(
                f"Google Translation could not be reached for {code}; generation stopped."
            ) from None

        translated_values = translated['data']['translations']
        if len(translated_values) != len(keys):
            raise SystemExit(f'Google Translation returned an incomplete catalog for {code}; generation stopped.')
        catalog = {
            key: html.unescape(item['translatedText'])
            for key, item in zip(keys, translated_values)
        }
        output = LOCALE_DIR / f'{code}.messages.json'
        output.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=2) + '\n',
            encoding='utf-8',
        )
        print(f'Generated unverified draft catalog: {language["name"]} ({code})')


if __name__ == '__main__':
    main()
