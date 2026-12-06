import pytest

from chart_studio_api.security import origin_allowed

PUBLIC = "https://chart.example.com"


@pytest.mark.parametrize(
    ("origin", "hosts", "allowed"),
    [
        ("http://localhost:5173", ["localhost:5173", None], True),
        ("http://LOCALHOST:5173", ["localhost:5173", None], True),
        # The public address, when a proxy sends the request on with another Host.
        ("https://chart.example.com", ["backend:8000", None], True),
        # A development proxy that changed Host but said where the request came from.
        ("http://127.0.0.1:5173", ["localhost:8000", "127.0.0.1:5173"], True),
        ("http://localhost:5174", ["localhost:5173", None], False),
        ("https://evil.example", ["chart.example.com", None], False),
        ("https://evil.example", ["localhost:8000", "chart.example.com"], False),
        ("https://chart.example.com.evil.example", ["localhost", None], False),
        ("null", ["localhost:5173", None], False),
        ("", ["localhost:5173", None], False),
        ("http://localhost:5173", [None, None], False),
    ],
)
def test_only_the_site_itself_counts_as_its_origin(
    origin: str, hosts: list[str | None], allowed: bool
) -> None:
    assert origin_allowed(origin, hosts, PUBLIC) is allowed
