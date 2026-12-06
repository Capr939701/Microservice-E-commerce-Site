import os

JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
COMPOSE_PROJECT = os.getenv("COMPOSE_PROJECT", "")
ALLOWED_SERVICES = ("auth", "products", "cart", "order", "payment")
