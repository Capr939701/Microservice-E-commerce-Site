import { useCallback, useEffect, useState } from "react";
import { api } from "../../api/client";
import { Banner } from "../../components/Banner";

const EMPTY_FORM = { name: "", description: "", price: "", stock: "", image_url: "" };

function formatPrice(amount) {
  return `₹${Number(amount).toFixed(2)}`;
}

function validateProductForm(form) {
  const name = form.name.trim();
  if (!name || name.length > 200) {
    return "Name is required (1–200 characters).";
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
          <p className="muted">Create, edit, or delete catalogue items. Rows with stock &lt; 10 are highlighted.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          New product
        </button>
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
        <div className="card form-panel">
          <h2>{editingId === null ? "Create product" : `Edit product #${editingId}`}</h2>
          <Banner variant="error" title="Validation" message={validationError} />
          <form onSubmit={handleSave} className="form" noValidate>
            <div className="form-grid">
              <label className="field">
                <span>Name</span>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Wireless Mouse"
                />
              </label>
              <label className="field">
                <span>Price (₹, &gt; 0)</span>
                <input
                  type="number"
                  step="0.01"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  placeholder="799"
                />
              </label>
              <label className="field">
                <span>Stock (&ge; 0)</span>
                <input
                  type="number"
                  step="1"
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                  placeholder="25"
                />
              </label>
              <label className="field">
                <span>Image URL (optional)</span>
                <input
                  type="text"
                  value={form.image_url}
                  onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                  placeholder="https://..."
                />
              </label>
            </div>
            <label className="field">
              <span>Description (optional)</span>
              <input
                type="text"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Product description"
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-outline"
                disabled={saving}
                onClick={() => setShowForm(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? "Saving..." : editingId === null ? "Create" : "Save changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <div className="state-box">Loading products...</div>
      ) : loadError ? (
        <div className="empty-card">
          <h3>Products could not be loaded</h3>
        </div>
      ) : products.length === 0 ? (
        <div className="empty-card">
          <h3>No products yet</h3>
          <p className="muted">Create your first product to populate the shop.</p>
        </div>
      ) : (
        <div className="card table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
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
                    <td>{formatPrice(product.price)}</td>
                    <td>
                      <span className={`stock-badge ${isLow ? "out" : "in"}`}>
                        {product.stock} {isLow ? "(Low)" : ""}
                      </span>
                    </td>
                    <td className="table-actions">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => openEdit(product)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => setConfirmDelete(product)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {confirmDelete && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="delete-title">
          <div className="card modal-card">
            <h2 id="delete-title">Delete product</h2>
            <p className="muted">
              Are you sure you want to delete <strong>{confirmDelete.name}</strong>?
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-outline"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deleting}
                onClick={handleDelete}
              >
                {deleting ? "Deleting..." : "Confirm delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
