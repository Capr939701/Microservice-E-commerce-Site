import { useCallback, useEffect, useState } from "react";
import { PackagePlus } from "lucide-react";
import { api } from "../../api/client";
import { Banner } from "../../components/Banner";
import { Badge, Button, Card, EmptyState, Modal, TableSkeleton } from "../../components/ui";
import { formatPrice } from "../../utils/format";

const EMPTY_FORM = { name: "", category: "", description: "", price: "", stock: "", image_url: "" };

function validateProductForm(form) {
  const name = form.name.trim();
  if (!name || name.length > 200) {
    return "Name is required (1–200 characters).";
  }
  const category = form.category.trim();
  if (!category || category.length > 100) {
    return "Category is required (1–100 characters).";
  }
  const price = Number(form.price);
  if (!Number.isFinite(price) || price <= 0) {
    return "Price must be greater than 0.";
  }
  const stock = Number(form.stock);
  if (!Number.isInteger(stock) || stock < 0) {
    return "Stock must be a whole number 0 or greater.";
  }
  return null;
}

export function AdminProductsPage() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [notice, setNotice] = useState("");

  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [validationError, setValidationError] = useState("");
  const [saving, setSaving] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.getProducts();
      setProducts(Array.isArray(data) ? data : []);
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setValidationError("");
    setActionError(null);
    setShowForm(true);
  }

  function openEdit(product) {
    setEditingId(product.id);
    setForm({
      name: product.name,
      category: product.category || "",
      description: product.description || "",
      price: String(product.price),
      stock: String(product.stock),
      image_url: product.image_url || "",
    });
    setValidationError("");
    setActionError(null);
    setShowForm(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setValidationError("");
    setActionError(null);
    setNotice("");

    const errMsg = validateProductForm(form);
    if (errMsg) {
      setValidationError(errMsg);
      return;
    }

    const payload = {
      name: form.name.trim(),
      category: form.category.trim(),
      description: form.description.trim(),
      price: Number(form.price),
      stock: Number(form.stock),
      image_url: form.image_url.trim(),
    };

    setSaving(true);
    try {
      if (editingId === null) {
        const created = await api.createProduct(payload);
        setProducts((prev) => [...prev, created]);
        setNotice(`Created "${created.name}".`);
      } else {
        const updated = await api.updateProduct(editingId, payload);
        setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        setNotice(`Updated "${updated.name}".`);
      }
      setShowForm(false);
      setForm(EMPTY_FORM);
      setEditingId(null);
    } catch (err) {
      setActionError(err);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    setActionError(null);
    setNotice("");
    try {
      await api.deleteProduct(confirmDelete.id);
      setProducts((prev) => prev.filter((p) => p.id !== confirmDelete.id));
      setNotice(`Deleted "${confirmDelete.name}".`);
      setConfirmDelete(null);
    } catch (err) {
      setActionError(err);
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h1>Manage Products</h1>
          <p className="muted">
            Create, edit, or delete catalogue items. Rows with stock &lt; 10 are highlighted.
          </p>
        </div>
        <Button variant="primary" onClick={openCreate}>
          New product
        </Button>
      </div>

      <Banner
        variant={loadError?.isServiceUnavailable ? "warning" : "error"}
        title={loadError?.isServiceUnavailable ? "Catalogue unavailable" : "Could not load products"}
        message={loadError?.message}
        onRetry={loadProducts}
      />
      <Banner
        variant={actionError?.isServiceUnavailable ? "warning" : "error"}
        title="Action failed"
        message={actionError?.message}
      />
      <Banner variant="success" message={notice} />

      {showForm && (
        <Card className="form-panel">
          <h2>{editingId === null ? "Create product" : `Edit product #${editingId}`}</h2>
          <Banner variant="error" title="Validation" message={validationError} />
          <form onSubmit={handleSave} className="form" noValidate>
            <div className="form-grid">
              <label className="field" htmlFor="prod-name">
                <span>Name</span>
                <input
                  id="prod-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Wireless Over-Ear Headphones"
                />
              </label>
              <label className="field" htmlFor="prod-category">
                <span>Category</span>
                <input
                  id="prod-category"
                  type="text"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  placeholder="Audio"
                />
              </label>
              <label className="field" htmlFor="prod-price">
                <span>Price (₹, &gt; 0)</span>
                <input
                  id="prod-price"
                  type="number"
                  step="0.01"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  placeholder="799"
                />
              </label>
              <label className="field" htmlFor="prod-stock">
                <span>Stock (&ge; 0)</span>
                <input
                  id="prod-stock"
                  type="number"
                  step="1"
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                  placeholder="25"
                />
              </label>
              <label className="field" htmlFor="prod-image">
                <span>Image URL (optional)</span>
                <input
                  id="prod-image"
                  type="text"
                  value={form.image_url}
                  onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                  placeholder="https://..."
                />
              </label>
            </div>
            <label className="field" htmlFor="prod-desc">
              <span>Description (optional)</span>
              <input
                id="prod-desc"
                type="text"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Product description"
              />
            </label>
            <div className="modal-actions">
              <Button
                variant="secondary"
                disabled={saving}
                onClick={() => setShowForm(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                {saving ? "Saving..." : editingId === null ? "Create" : "Save changes"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading ? (
        <TableSkeleton rows={5} />
      ) : loadError ? (
        <EmptyState
          icon={PackagePlus}
          title="Products could not be loaded"
          action={
            <Button variant="secondary" onClick={loadProducts}>
              Retry
            </Button>
          }
        />
      ) : products.length === 0 ? (
        <EmptyState
          icon={PackagePlus}
          title="No products yet"
          description="Create your first product to populate the shop."
          action={
            <Button variant="primary" onClick={openCreate}>
              New product
            </Button>
          }
        />
      ) : (
        <Card className="table-wrap" padded={false}>
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Category</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => {
                const isLow = product.stock < 10;
                return (
                  <tr key={product.id} className={isLow ? "low-stock-row" : ""}>
                    <td>#{product.id}</td>
                    <td>
                      <strong>{product.name}</strong>
                      {product.description && (
                        <div className="muted small-text">{product.description}</div>
                      )}
                    </td>
                    <td>{product.category || "—"}</td>
                    <td>{formatPrice(product.price)}</td>
                    <td>
                      <Badge tone={product.stock <= 0 ? "danger" : isLow ? "warning" : "success"}>
                        {product.stock} {isLow ? "(Low)" : ""}
                      </Badge>
                    </td>
                    <td className="table-actions">
                      <Button variant="secondary" size="sm" onClick={() => openEdit(product)}>
                        Edit
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => setConfirmDelete(product)}>
                        Delete
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      <Modal
        open={Boolean(confirmDelete)}
        title="Delete product"
        titleId="delete-title"
        onClose={() => setConfirmDelete(null)}
        preventClose={deleting}
      >
        {confirmDelete && (
          <>
            <p className="muted">
              Are you sure you want to delete <strong>{confirmDelete.name}</strong>?
            </p>
            <div className="modal-actions">
              <Button
                variant="secondary"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
              >
                Cancel
              </Button>
              <Button variant="danger" loading={deleting} onClick={handleDelete}>
                {deleting ? "Deleting..." : "Confirm delete"}
              </Button>
            </div>
          </>
        )}
      </Modal>
    </section>
  );
}
