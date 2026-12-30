from fastapi.testclient import TestClient

from app.main import create_app


def test_security_headers_on_errors_and_docs():
    client = TestClient(create_app(), base_url="https://testserver")
    for path in ("/missing", "/docs", "/redoc", "/docs/oauth2-redirect"):
        headers = client.get(path).headers
        policy = headers["content-security-policy"]
        assert "frame-ancestors 'none'" in policy
        assert "default-src 'none'" in policy
        assert ("cdn.jsdelivr.net" in policy) == (path != "/missing")
        assert headers["x-frame-options"] == "DENY"
        assert headers["x-content-type-options"] == "nosniff"
        assert headers["strict-transport-security"] == "max-age=31536000"
        assert headers["referrer-policy"] == "no-referrer"
    assert "strict-transport-security" not in TestClient(create_app()).get("/missing").headers
