# Schemas Module

## Responsibilities
This module defines Pydantic models for data validation and serialization.

## Files
- `requests.py`: `PublicSearchRequest` (base64 selfie and positive tolerance capped at 0.6) for `POST /api/v1/public/events/{id}/search`.
- `auth.py`: OAuth callback and token response schemas.
