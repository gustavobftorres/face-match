# Core Configuration Tests

Unit tests for `app/core/config.py` that run without external services.

- `test_config_hub.py`: `HUB_HOSTS` matching is case-insensitive and `SESSION_COOKIE_SECURE` defaults to `true`.
- `test_config_paths.py`: the settings module imports correctly with the container file layout (`/app/app/core/config.py`).
