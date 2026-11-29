import os

import pytest

REQUIRE_DB_TESTS = os.getenv("REQUIRE_DB_TESTS") == "1"


def pytest_collection_modifyitems(items):
    items.sort(key=lambda item: 0 if item.name == "test_lookup_backfill_triggers_and_default_privileges" else 1)


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item, call):
    outcome = yield
    report = outcome.get_result()
    if REQUIRE_DB_TESTS and report.skipped and not hasattr(report, "wasxfail"):
        report.outcome = "failed"
        report.longrepr = f"database test skipped while REQUIRE_DB_TESTS=1: {report.longrepr}"
