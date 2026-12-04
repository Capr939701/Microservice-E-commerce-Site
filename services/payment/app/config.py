import os

DATABASE_URL = os.environ["DATABASE_URL"]
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
INTERNAL_API_KEY = os.getenv("INTERNAL_API_KEY", "")

PAYMENT_PROVIDER = os.getenv("PAYMENT_PROVIDER", "mock").lower()
MOCK_PAYMENT_SECRET = os.getenv("MOCK_PAYMENT_SECRET", "")

ORDER_URL = os.getenv("ORDER_URL", "http://order:8000")
ORDER_TIMEOUT = float(os.getenv("ORDER_TIMEOUT", "2.0"))
ORDER_RETRIES = int(os.getenv("ORDER_RETRIES", "1"))
