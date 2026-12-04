from pydantic import BaseModel, Field


class AddItemIn(BaseModel):
    product_id: int = Field(gt=0)
    qty: int = Field(gt=0, le=99)


class UpdateItemIn(BaseModel):
    qty: int = Field(gt=0, le=99)


class ItemOut(BaseModel):
    product_id: int
    name: str
    unit_price: float
    qty: int
    line_total: float


class CartOut(BaseModel):
    items: list[ItemOut]
    item_count: int
    total: float
