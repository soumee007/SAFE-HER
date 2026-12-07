import unittest

from fastapi import HTTPException

from app.image_inspection import MAX_FILE_BYTES, image_inspection_status, inspect_file


class InspectFileTests(unittest.TestCase):
    def setUp(self):
        self.png = (
            b'\x89PNG\r\n\x1a\n'
            + b'\x00' * 8
            + (640).to_bytes(4, 'big')
            + (480).to_bytes(4, 'big')
        )

    def test_reports_signature_size_and_png_dimensions_without_filename(self):
        result = inspect_file(self.png, 'image/png', 'private-name.png')

        self.assertEqual(result['detected_format'], 'image/png')
        self.assertEqual(result['size_bytes'], len(self.png))
        self.assertEqual(result['dimensions'], {'width': 640, 'height': 480})
        self.assertFalse(result['stored'])
        self.assertNotIn('private-name.png', str(result))

    def test_reports_mime_and_extension_mismatch(self):
        result = inspect_file(self.png, 'image/jpeg', 'evidence.jpg')

        self.assertFalse(result['declared_type_matches'])
        self.assertFalse(result['extension_matches'])
        self.assertEqual(len(result['warnings']), 2)

    def test_rejects_unrecognized_signature(self):
        with self.assertRaises(HTTPException) as error:
            inspect_file(b'not an image', 'image/png', 'evidence.png')

        self.assertEqual(error.exception.status_code, 415)

    def test_rejects_file_over_size_limit(self):
        with self.assertRaises(HTTPException) as error:
            inspect_file(b'x' * (MAX_FILE_BYTES + 1), 'image/png', 'evidence.png')

        self.assertEqual(error.exception.status_code, 413)

    def test_accepts_file_at_25_mb_limit(self):
        content = self.png + b'\x00' * (MAX_FILE_BYTES - len(self.png))

        result = inspect_file(content, 'image/png', 'upload.png')

        self.assertEqual(MAX_FILE_BYTES, 25 * 1024 * 1024)
        self.assertEqual(result['size_bytes'], MAX_FILE_BYTES)

    def test_status_reports_live_file_check_limits_and_capabilities(self):
        status = image_inspection_status()

        self.assertEqual(status['status'], 'available')
        self.assertEqual(status['max_file_bytes'], MAX_FILE_BYTES)
        self.assertFalse(status['stored'])
        self.assertFalse(status['model_connected'])
        self.assertFalse(status['malware_scanner_connected'])


if __name__ == '__main__':
    unittest.main()
