import logging
import threading
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .db import SessionLocal, init_db
from .engine.templates import load_templates
from .llm import client as llm
from .routers import analytics, auth, core, patients, records, reports, visits
from .seed import seed

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger("asha")


def _warm_model() -> None:
    """Wait until the model is downloaded, then load it into memory."""
    for _ in range(360):  # up to ~30 minutes for the first download
        if llm.status()["model_ready"]:
            ok = llm.warm_up()
            log.info("Model warm-up %s", "done" if ok else "failed")
            return
        time.sleep(5)
    log.warning("Model was not ready after waiting; AI features will retry on demand.")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()  # waits for Postgres, runs Alembic migrations
    with SessionLocal() as db:
        load_templates(db)
        if seed(db):
            log.info("Demo data created.")
    threading.Thread(target=_warm_model, daemon=True).start()
    yield


app = FastAPI(title="ASHA Voice API", version="1.0.0", lifespan=lifespan)


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError):
    """Return one readable message instead of pydantic's nested list."""
    first = exc.errors()[0] if exc.errors() else {}
    where = ".".join(str(p) for p in first.get("loc", [])[1:])
    msg = first.get("msg", "Invalid input").replace("Value error, ", "")
    return JSONResponse(status_code=422, content={"detail": f"{where}: {msg}" if where else msg})


for r in (auth, core, patients, visits, records, reports, analytics):
    app.include_router(r.router, prefix="/api")
