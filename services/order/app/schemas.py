from datetime import datetime

from pydantic import BaseModel


class OrderItemOut(BaseModel):
    product_id: int
    name: str
    unit_price: float
    qty: int
    line_total: float


class OrderOut(BaseModel):
    id: int
    user_id: int
    total: float
    status: str
    created_at: datetime
    updated_at: datetime
    items: list[OrderItemOut]
