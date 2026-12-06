from pydantic import BaseModel, ConfigDict, Field


class ProductIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = ""
    category: str = Field(default="General", min_length=1, max_length=100)
    price: float = Field(gt=0)
    stock: int = Field(ge=0)
    image_url: str = ""


class ProductOut(ProductIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class StockItemIn(BaseModel):
    product_id: int = Field(gt=0)
    qty: int = Field(gt=0)


class StockBatchIn(BaseModel):
    items: list[StockItemIn] = Field(min_length=1)
