from collections.abc import Awaitable, Callable
from typing import Any

from jobs.exchange_rate_lookup import refresh_supported_rates

JobFunction = Callable[[dict[str, Any]], Awaitable[None]]


class UnknownJobError(KeyError):
    pass


async def exchange_rate_sync(payload: dict[str, Any]) -> None:
    await refresh_supported_rates()


JOBS: dict[str, JobFunction] = {
    "exchange_rate_sync": exchange_rate_sync,
}


def get_job(name: str) -> JobFunction:
    try:
        return JOBS[name]
    except KeyError as error:
        raise UnknownJobError(f"Unknown job {name!r}") from error
