from pydantic import BaseModel


class ServiceStatusOut(BaseModel):
    name: str
    state: str
    health: str
    replicas: int
    uptime: str


class ActionLogOut(BaseModel):
    who: str
    what: str
    service: str
    action: str
    when: str
