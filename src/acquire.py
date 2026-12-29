"""Download the raw source files into data/raw/ and record where each came from."""

import hashlib
import json
import time
from datetime import UTC, datetime
from pathlib import Path

import requests

from src import config

USER_AGENT = "nc-health-workforce-pipeline/0.1"
TIMEOUT_SECONDS = 60
PAUSE_BETWEEN_REQUESTS = 1.0


def sheps_file(profession_id: str) -> Path:
    return config.SHEPS_DIR / f"supply_{profession_id}.json"


def sheps_region_file(profession_id: str) -> Path:
    return config.SHEPS_DIR / f"supply_{config.REGION_TYPE}_{profession_id}.json"


def sources() -> list[tuple[str, Path]]:
    """Every (url, destination) pair the pipeline depends on."""
    sheps = [
        (f"{config.SHEPS_API_URL}?type={types}&profession_id={pid}", path(pid))
        for types, path in (("county,state", sheps_file), (config.REGION_TYPE, sheps_region_file))
        for pid in config.PROFESSIONS
    ]
    return [
        *sheps,
        (config.COUNTY_REGIONS_URL, config.COUNTY_REGIONS_FILE),
        (config.RUCC_URL, config.RUCC_FILE),
        (config.COUNTY_BOUNDARIES_URL, config.COUNTY_BOUNDARIES_FILE),
        (config.ROADS_URL, config.ROADS_FILE),
        (config.URBAN_AREAS_URL, config.URBAN_AREAS_FILE),
        (config.URBAN_POPULATION_URL, config.URBAN_POPULATION_FILE),
    ]


def download(url: str, dest: Path) -> dict:
    """Fetch url to dest and return its manifest entry."""
    response = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=TIMEOUT_SECONDS)
    response.raise_for_status()
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(response.content)
    return {
        "file": dest.relative_to(config.RAW_DIR).as_posix(),
        "url": url,
        "retrieved_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "bytes": len(response.content),
        "sha256": hashlib.sha256(response.content).hexdigest(),
    }


def acquire(refresh: bool = False) -> None:
    """Download any missing source file; with refresh=True, download all of them again.

    The manifest keeps the retrieval date and checksum of every file, so the processed
    data can always be traced to the exact raw files it was built from.
    """
    manifest = {}
    if config.MANIFEST_FILE.exists():
        manifest = {entry["file"]: entry for entry in json.loads(config.MANIFEST_FILE.read_text())}

    for url, dest in sources():
        if dest.exists() and not refresh:
            continue
        print(f"Downloading {url}")
        entry = download(url, dest)
        manifest[entry["file"]] = entry
        time.sleep(PAUSE_BETWEEN_REQUESTS)

    config.MANIFEST_FILE.parent.mkdir(parents=True, exist_ok=True)
    entries = [manifest[key] for key in sorted(manifest)]
    config.MANIFEST_FILE.write_text(json.dumps(entries, indent=2) + "\n")


if __name__ == "__main__":
    acquire()
