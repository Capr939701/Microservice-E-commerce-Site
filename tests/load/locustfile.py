import random
import uuid

from locust import HttpUser, between, task


class BrowseUser(HttpUser):
    weight = 8
    wait_time = between(0.2, 0.8)
    product_ids = [1, 2, 3, 4]

    @task(2)
    def list_products(self):
        with self.client.get("/products", name="GET /products", catch_response=True) as resp:
            if resp.status_code == 200:
                items = resp.json()
                if items:
                    self.product_ids = [p["id"] for p in items]
            else:
                resp.failure(f"HTTP {resp.status_code}")

    @task(1)
    def product_detail(self):
        pid = random.choice(self.product_ids)
        self.client.get(f"/products/{pid}", name="GET /products/{id}")


class CartUser(HttpUser):
    weight = 3
    wait_time = between(0.3, 1.0)
    product_ids = [1, 2, 3, 4]

    def on_start(self):
        email = f"load_cart_{uuid.uuid4().hex[:10]}@shop.com"
        password = "Password@123"
        self.client.post("/auth/register", json={"email": email, "password": password}, name="POST /auth/register")
        resp = self.client.post("/auth/login", json={"email": email, "password": password}, name="POST /auth/login")
        token = resp.json().get("access_token", "")
        self.auth_headers = {"Authorization": f"Bearer {token}"}

    @task(1)
    def add_to_cart(self):
        pid = random.choice(self.product_ids)
        self.client.post(
            "/cart/items",
            json={"product_id": pid, "qty": 1},
            headers=self.auth_headers,
            name="POST /cart/items",
        )

    @task(2)
    def view_cart(self):
        self.client.get("/cart", headers=self.auth_headers, name="GET /cart")


class OrderUser(HttpUser):
    weight = 1
    wait_time = between(0.5, 1.5)
    product_ids = [1, 2, 3, 4]

    def on_start(self):
        email = f"load_order_{uuid.uuid4().hex[:10]}@shop.com"
        password = "Password@123"
        self.client.post("/auth/register", json={"email": email, "password": password}, name="POST /auth/register")
        resp = self.client.post("/auth/login", json={"email": email, "password": password}, name="POST /auth/login")
        token = resp.json().get("access_token", "")
        self.auth_headers = {"Authorization": f"Bearer {token}"}

    @task
    def checkout_and_pay(self):
        pid = random.choice(self.product_ids)
        add_resp = self.client.post(
            "/cart/items",
            json={"product_id": pid, "qty": 1},
            headers=self.auth_headers,
            name="POST /cart/items",
        )
        if add_resp.status_code != 201:
            return

        order_resp = self.client.post("/orders", headers=self.auth_headers, name="POST /orders")
        if order_resp.status_code != 201:
            return
        order_id = order_resp.json()["id"]

        pay_resp = self.client.post(
            "/payments/create",
            json={"order_id": order_id},
            headers=self.auth_headers,
            name="POST /payments/create",
        )
        if pay_resp.status_code != 200:
            return
        payment_id = pay_resp.json()["payment_id"]

        sim_resp = self.client.post(
            "/payments/mock/simulate",
            json={"payment_id": payment_id, "outcome": "success"},
            headers=self.auth_headers,
            name="POST /payments/mock/simulate",
        )
        if sim_resp.status_code != 200:
            return
        sim = sim_resp.json()

        self.client.post(
            "/payments/verify",
            json={
                "provider_order_id": sim["provider_order_id"],
                "provider_payment_id": sim["provider_payment_id"],
                "signature": sim["signature"],
            },
            headers=self.auth_headers,
            name="POST /payments/verify",
        )
