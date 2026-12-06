from typing import Literal

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import docker_ctl, schemas
from .observability import setup_observability
from .security import require_admin

app = FastAPI(title="Control Service")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
setup_observability(app, "control")


@app.get("/health")
def health():
    return {"service": "control", "status": "ok", "dependencies": {}}


@app.get("/control/services", response_model=list[schemas.ServiceStatusOut])
def list_services(
    _admin: dict = Depends(require_admin),
    client=Depends(docker_ctl.get_docker_client),
):
    return docker_ctl.list_services(client)


@app.post(
    "/control/services/{name}/{action}",
    response_model=schemas.ServiceStatusOut,
)
def control_service(
    name: str,
    action: Literal["stop", "start", "restart"],
    admin: dict = Depends(require_admin),
    client=Depends(docker_ctl.get_docker_client),
):
    actor = admin.get("email") or f"admin:{admin.get('sub', 'unknown')}"
    return docker_ctl.run_service_action(client, name, action, actor)


@app.get("/control/log", response_model=list[schemas.ActionLogOut])
def action_log(_admin: dict = Depends(require_admin)):
    return docker_ctl.get_action_log()
