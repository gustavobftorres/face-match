from app.core.config import Settings


def test_settings_identifies_hub_hosts_case_insensitively():
    cfg = Settings(
        _env_file=None,
        HUB_HOSTS=["localhost", "facematch.com", "www.facematch.com"],
        APP_BASE_DOMAIN="facematch.com",
    )
    assert cfg.is_hub_host("localhost") is True
    assert cfg.is_hub_host("FACEMATCH.COM") is True
    assert cfg.is_hub_host("www.facematch.com") is True
    assert cfg.is_hub_host("siqui.facematch.com") is False
    assert cfg.is_hub_host("siqui.localhost") is False


def test_settings_defaults_secure_cookie_true():
    cfg = Settings(_env_file=None)
    assert cfg.SESSION_COOKIE_SECURE is True
