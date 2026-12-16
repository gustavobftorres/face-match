from pydantic import BaseModel, Field


class PublicSearchRequest(BaseModel):
    target_face: str
    tolerance: float = Field(default=0.6, gt=0, le=0.6)
