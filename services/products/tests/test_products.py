import re

import jwt
from test_internal_stock import _load_products_modules


def _make_token(role: str = "admin") -> str:
    return jwt.encode(
        {"sub": "1", "email": f"{role}@shop.com", "role": role},
        "test-jwt-secret-that-is-at-least-32-bytes",
        algorithm="HS256",
    )


def test_seed_catalog_and_category_filtering(tmp_path):
    from fastapi.testclient import TestClient

    database, main = _load_products_modules(tmp_path / "products_cat.db")
    try:
        with TestClient(main.app) as client:
            all_resp = client.get("/products")
            assert all_resp.status_code == 200
            products = all_resp.json()
            assert len(products) == 15

            expected_cats = {
                "Audio",
                "Computer Accessories",
                "Mobile & Charging",
                "Smart & Wearables",
                "Storage & Networking",
            }
            cats_resp = client.get("/products/categories")
            assert cats_resp.status_code == 200
            assert set(cats_resp.json()) == expected_cats

            for cat in expected_cats:
                filtered = client.get("/products", params={"category": cat})
                assert filtered.status_code == 200
                items = filtered.json()
                assert len(items) == 3
                assert all(item["category"] == cat for item in items)

            assert all(299 <= float(p["price"]) <= 5999 for p in products)
            assert sum(1 for p in products if p["stock"] < 10) == 3
            assert sum(1 for p in products if p["stock"] == 0) == 1
            for p in products:
                assert re.fullmatch(r"/products/[a-z0-9-]+\.webp", p["image_url"])
    finally:
        database.engine.dispose()


def test_admin_crud_with_category_and_image_url(tmp_path):
    from fastapi.testclient import TestClient

    database, main = _load_products_modules(tmp_path / "products_crud.db")
    admin_hdr = {"Authorization": f"Bearer {_make_token('admin')}"}
    user_hdr = {"Authorization": f"Bearer {_make_token('user')}"}
    try:
        with TestClient(main.app) as client:
            payload = {
                "name": "Desk Webcam",
                "description": "A compact clip-on camera for video calls.",
                "category": "Computer Accessories",
                "price": 2499,
                "stock": 14,
                "image_url": "/products/desk-webcam.webp",
            }
            assert client.post("/products", json=payload, headers=user_hdr).status_code == 403

            created = client.post("/products", json=payload, headers=admin_hdr)
            assert created.status_code == 201
            prod = created.json()
            assert prod["category"] == "Computer Accessories"
            assert prod["image_url"] == "/products/desk-webcam.webp"

            updated = client.put(
                f"/products/{prod['id']}",
                json={**payload, "category": "Audio", "stock": 9},
                headers=admin_hdr,
            )
            assert updated.status_code == 200
            assert updated.json()["category"] == "Audio"
            assert updated.json()["stock"] == 9
    finally:
        database.engine.dispose()
