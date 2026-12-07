import os
import unittest
from unittest.mock import Mock

from fastapi import HTTPException
from sqlalchemy.exc import SQLAlchemyError

os.environ['DATABASE_URL'] = 'sqlite:///:memory:'

from app.main import health, modules, root


class StatusEndpointTests(unittest.TestCase):
    def test_root_reports_api_identity_and_timestamp(self):
        response = root()

        self.assertEqual(response['name'], 'SAFE HER API')
        self.assertEqual(response['message'], 'API is running')
        self.assertTrue(response['timestamp'])

    def test_health_checks_database_and_reports_unconfigured_integrations(self):
        response = health(db=Mock())

        self.assertEqual(response['api'], 'healthy')
        self.assertEqual(response['database'], 'connected')
        self.assertIn(response['ai_engine'], {'connected', 'forensics_only'})
        self.assertEqual(response['deepfake_engine'], 'active')
        self.assertEqual(response['police_integration'], 'not_configured')

    def test_health_returns_503_when_database_check_fails(self):
        db = Mock()
        db.execute.side_effect = SQLAlchemyError('database unavailable')

        with self.assertRaises(HTTPException) as raised:
            health(db=db)

        self.assertEqual(raised.exception.status_code, 503)

    def test_modules_report_available_prototype_capabilities_without_claiming_integrations(self):
        response = modules()
        module_status = {module['id']: module for module in response['modules']}

        self.assertEqual(module_status['file_properties']['status'], 'available')
        self.assertEqual(module_status['fraud_monitoring']['status'], 'report_preparation_only')
        self.assertIn('no live feeds', module_status['fraud_monitoring']['capability'])
        self.assertEqual(module_status['deepfake_analysis']['status'], 'available')
        self.assertIn('Probabilistic indicator only', module_status['deepfake_analysis']['capability'])
        self.assertEqual(module_status['police_reporting']['status'], 'official_links_only')
        self.assertEqual(module_status['otp_identity']['status'], 'provider_required')
        self.assertIn('no SMS', module_status['otp_identity']['capability'])


if __name__ == '__main__':
    unittest.main()
