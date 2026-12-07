from pydantic_settings import BaseSettings, SettingsConfigDict
class Settings(BaseSettings):
    database_url: str = 'postgresql+psycopg://cybershield:cybershield@localhost:5432/cybershield'
    cors_origins: str = 'http://localhost:5173,http://127.0.0.1:5173'
    sathi_api_key: str = ''
    model_config = SettingsConfigDict(env_file='.env', extra='ignore')
settings=Settings()
