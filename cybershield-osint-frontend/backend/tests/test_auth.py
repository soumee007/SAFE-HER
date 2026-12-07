import unittest
from http.cookies import SimpleCookie

from fastapi import HTTPException, Request, Response
from pydantic import ValidationError
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.auth import (
    SESSION_COOKIE,
    LoginIn,
    ProfileNameIn,
    RegisterIn,
    login,
    logout,
    me,
    register,
    require_secure_transport,
    require_trusted_origin,
    update_profile,
)
from app.db import Base
from app.models import AccountUser
from app.settings import settings


ORIGIN = 'http://testserver'


class AccountAuthTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            'sqlite://',
            connect_args={'check_same_thread': False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(bind=self.engine)
        self.session_factory = sessionmaker(bind=self.engine, autoflush=False, autocommit=False)
        self.original_origins = settings.cors_origins
        settings.cors_origins = ORIGIN

        self.db = self.session_factory()

    def tearDown(self):
        self.db.close()
        Base.metadata.drop_all(bind=self.engine)
        self.engine.dispose()
        settings.cors_origins = self.original_origins

    def request(
        self,
        origin=ORIGIN,
        cookie=None,
        host='localhost',
        scheme='http',
        fetch_site=None,
        forwarded_host=None,
        forwarded_proto=None,
    ):
        headers = [(b'host', host.encode('ascii')), (b'origin', origin.encode('ascii'))]
        if cookie:
            headers.append((b'cookie', f'{SESSION_COOKIE}={cookie}'.encode('ascii')))
        if fetch_site:
            headers.append((b'sec-fetch-site', fetch_site.encode('ascii')))
        if forwarded_host:
            headers.append((b'x-forwarded-host', forwarded_host.encode('ascii')))
        if forwarded_proto:
            headers.append((b'x-forwarded-proto', forwarded_proto.encode('ascii')))
        return Request({
            'type': 'http',
            'method': 'POST',
            'path': '/api/v1/auth',
            'headers': headers,
            'scheme': scheme,
            'server': (host, 80),
            'client': ('testclient', 12345),
            'query_string': b'',
            'root_path': '',
        })

    def cookie_value(self, response):
        parsed = SimpleCookie()
        parsed.load(response.headers['set-cookie'])
        return parsed[SESSION_COOKIE].value

    def test_registration_login_session_and_logout(self):
        response = Response()
        created = register(
            RegisterIn(email='  Person@Example.com ', password='a-long-passphrase-123', display_name='Person'),
            self.request(),
            response,
            self.db,
        )

        self.assertEqual(created['email'], 'person@example.com')
        cookie = self.cookie_value(response)
        self.assertTrue(cookie)

        user = self.db.scalar(select(AccountUser).where(AccountUser.email == 'person@example.com'))
        self.assertIsNotNone(user)
        self.assertNotEqual(user.password_hash, 'a-long-passphrase-123')
        self.assertTrue(user.password_hash.startswith('pbkdf2_sha256$'))
        self.assertEqual(me(self.request(cookie=cookie), self.db)['email'], 'person@example.com')
        updated = update_profile(
            ProfileNameIn(display_name='  Safe Her User  '),
            self.request(cookie=cookie),
            self.db,
        )
        self.assertEqual(updated['display_name'], 'Safe Her User')

        logout(self.request(cookie=cookie), Response(), self.db)
        with self.assertRaises(HTTPException) as expired:
            me(self.request(cookie=cookie), self.db)
        self.assertEqual(expired.exception.status_code, 401)

        login_response = Response()
        signed_in = login(
            LoginIn(email='PERSON@example.com', password='a-long-passphrase-123'),
            self.request(),
            login_response,
            self.db,
        )
        self.assertEqual(signed_in['email'], 'person@example.com')
        self.assertTrue(self.cookie_value(login_response))

    def test_registration_rejects_short_password_and_untrusted_origin(self):
        with self.assertRaises(ValidationError):
            RegisterIn(email='person@example.com', password='short')
        with self.assertRaises(HTTPException) as untrusted_origin:
            register(
                RegisterIn(email='person@example.com', password='a-long-passphrase-123'),
                self.request(origin='https://attacker.example'),
                Response(),
                self.db,
            )
        self.assertEqual(untrusted_origin.exception.status_code, 403)

    def test_login_rejects_invalid_password(self):
        with self.assertRaises(HTTPException) as invalid:
            login(
                LoginIn(email='unknown@example.com', password='incorrect-password'),
                self.request(),
                Response(),
                self.db,
            )
        self.assertEqual(invalid.exception.status_code, 401)

    def test_profile_name_requires_an_authenticated_session(self):
        with self.assertRaises(ValidationError):
            ProfileNameIn(display_name='   ')
        with self.assertRaises(HTTPException) as unauthenticated:
            update_profile(
                ProfileNameIn(display_name='A Name'),
                self.request(),
                self.db,
            )
        self.assertEqual(unauthenticated.exception.status_code, 401)

    def test_account_access_requires_https_off_loopback(self):
        with self.assertRaises(HTTPException) as insecure:
            require_secure_transport(self.request(host='192.0.2.10'))
        self.assertEqual(insecure.exception.status_code, 400)
        require_secure_transport(self.request(host='safeher.example', scheme='https'))

    def test_same_origin_vite_proxy_supports_https_tunnel_without_open_cors(self):
        request = self.request(
            origin='https://safeher-test.trycloudflare.com',
            host='127.0.0.1',
            fetch_site='same-origin',
            forwarded_host='safeher-test.trycloudflare.com',
            forwarded_proto='https',
        )
        require_trusted_origin(request)
        require_secure_transport(request)
        response = Response()
        register(
            RegisterIn(email='proxy@example.com', password='a-long-passphrase-123'),
            request,
            response,
            self.db,
        )
        self.assertIn('Secure', response.headers['set-cookie'])

        cross_site = self.request(
            origin='https://attacker.example',
            host='127.0.0.1',
            fetch_site='cross-site',
            forwarded_host='safeher-test.trycloudflare.com',
            forwarded_proto='https',
        )
        with self.assertRaises(HTTPException) as denied:
            require_trusted_origin(cross_site)
        self.assertEqual(denied.exception.status_code, 403)


if __name__ == '__main__':
    unittest.main()
