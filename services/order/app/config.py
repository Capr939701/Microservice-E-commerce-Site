import os

DATABASE_URL = os.environ["DATABASE_URL"]
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
INTERNAL_API_KEY = os.getenv("INTERNAL_API_KEY", "")

CART_URL = os.getenv("CART_URL", "http://cart:8000")
PRODUCTS_URL = os.getenv("PRODUCTS_URL", "http://products:8000")

# Inter-service call budget: fail fast instead of hanging the user's request.
CART_TIMEOUT = float(os.getenv("CART_TIMEOUT", "2.0"))
CART_RETRIES = int(os.getenv("CART_RETRIES", "1"))
PRODUCTS_TIMEOUT = float(os.getenv("PRODUCTS_TIMEOUT", "2.0"))
PRODUCTS_RETRIES = int(os.getenv("PRODUCTS_RETRIES", "1"))
CB_FAILURE_THRESHOLD = int(os.getenv("CB_FAILURE_THRESHOLD", "5"))
CB_RECOVERY_TIMEOUT = float(os.getenv("CB_RECOVERY_TIMEOUT", "15.0"))
