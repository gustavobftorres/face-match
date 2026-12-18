from pydantic import BaseModel, ConfigDict, Field, model_validator


class PublicSearchRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    target_face: str | None = None
    target_faces: list[str] | None = Field(default=None, min_length=1, max_length=3)
    tolerance: float = Field(default=0.6, gt=0, le=0.6)
    consent_accepted: bool = True

    @model_validator(mode="after")
    def _validate_faces(self):
        if not self.consent_accepted:
            raise ValueError("Consentimento LGPD obrigatório para busca facial.")
        if not self.target_face and not self.target_faces:
            raise ValueError("Envie ao menos uma selfie para buscar suas fotos.")
        return self

    def resolved_faces(self) -> list[str]:
        if self.target_faces:
            return [face for face in self.target_faces if face.strip()][:3]
        return [self.target_face] if self.target_face else []


class PhotoRemovalRequestBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    file_id: str = Field(min_length=1, max_length=128)
    requester_contact: str = Field(min_length=3, max_length=254)
    reason: str | None = Field(default=None, max_length=500)


class CreateOrderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    file_ids: list[str] = Field(min_length=1, max_length=100)
    buyer_email: str = Field(min_length=3, max_length=254)
    buyer_name: str | None = Field(default=None, max_length=120)
    fee_passed_to_buyer: bool = True


class HubSignupRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=120)
    slug: str = Field(min_length=3, max_length=40, pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")
    owner_email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=8, max_length=128)
    category: str = Field(default="comunidades", pattern=r"^(esportes|festas|comunidades|corporativo)$")
    listed_on_hub: bool = True
