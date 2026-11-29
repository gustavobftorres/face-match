from pydantic import BaseModel


class PublicSearchRequest(BaseModel):
    target_face: str
    tolerance: float = 0.6
