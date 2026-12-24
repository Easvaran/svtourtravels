"use client";

import { FormEvent, useEffect, useState } from "react";
import { ArrowRight, Loader2, MapPin, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";
import ConfirmModal from "@/components/admin/ConfirmModal";

type PopularRoute = {
  _id: string;
  from: string;
  to: string;
  status: "active" | "inactive";
  sortOrder: number;
};

type RouteForm = {
  from: string;
  to: string;
  status: "active" | "inactive";
  sortOrder: string;
};

const emptyForm: RouteForm = { from: "", to: "", status: "active", sortOrder: "0" };

export default function AdminPopularRoutesPage() {
  const [routes, setRoutes] = useState<PopularRoute[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [form, setForm] = useState<RouteForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PopularRoute | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadRoutes = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const response = await fetch("/api/popular-routes", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load popular routes.");
      setRoutes(Array.isArray(data) ? data : []);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Unable to load popular routes.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRoutes();
  }, []);

  const startCreate = () => {
    setEditingId(null);
    setForm({ ...emptyForm, sortOrder: String(routes.length) });
    setFormOpen(true);
  };

  const startEdit = (route: PopularRoute) => {
    setEditingId(route._id);
    setForm({
      from: route.from,
      to: route.to,
      status: route.status,
      sortOrder: String(route.sortOrder),
    });
    setFormOpen(true);
  };

  const saveRoute = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await fetch(editingId ? `/api/popular-routes/${editingId}` : "/api/popular-routes", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, sortOrder: Number(form.sortOrder) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save popular route.");
      toast.success(editingId ? "Route updated." : "Route added.");
      setFormOpen(false);
      await loadRoutes();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save popular route.");
    } finally {
      setSaving(false);
    }
  };

  const deleteRoute = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/popular-routes/${deleteTarget._id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to delete popular route.");
      setRoutes((current) => current.filter((route) => route._id !== deleteTarget._id));
      toast.success("Route deleted.");
      setDeleteTarget(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to delete popular route.");
    } finally {
      setDeleting(false);
    }
  };

  const filteredRoutes = routes.filter((route) =>
    `${route.from} ${route.to}`.toLowerCase().includes(searchTerm.trim().toLowerCase())
  );

  return (
    <div className="space-y-8 pb-24">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="mb-2 text-xs font-black uppercase tracking-[0.18em] text-[#0870b8]">Website content</p>
          <h1 className="text-3xl font-black text-gray-900">Popular Routes</h1>
          <p className="mt-2 font-medium text-gray-500">Manage the routes shown in the website footer.</p>
        </div>
        <button
          type="button"
          onClick={startCreate}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#0870b8] px-5 py-3 font-bold text-white transition-colors hover:bg-[#065a94]"
        >
          <Plus size={18} /> Add route
        </button>
      </div>

      <div className="flex flex-col gap-4 border-y border-gray-200 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-md">
          <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search origin or destination"
            aria-label="Search popular routes"
            className="w-full rounded-lg border border-gray-300 bg-white py-3 pl-10 pr-3 text-sm text-gray-900 outline-none focus:border-[#0870b8] focus:ring-2 focus:ring-[#0870b8]/15"
          />
        </div>
        <p className="text-sm font-semibold text-gray-500">{routes.length} {routes.length === 1 ? "route" : "routes"}</p>
      </div>

      {loadError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">
          <span>{loadError}</span>
          <button type="button" onClick={() => void loadRoutes()} className="underline underline-offset-2">Retry</button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1fr)_110px_90px_100px] gap-4 border-b border-gray-200 bg-gray-50 px-5 py-3 text-[11px] font-black uppercase tracking-wider text-gray-500 md:grid">
          <span>Origin</span><span>Destination</span><span>Display order</span><span>Status</span><span className="text-right">Actions</span>
        </div>
        {loading ? (
          <div className="flex items-center justify-center gap-2 px-5 py-16 text-sm font-semibold text-gray-500">
            <Loader2 size={18} className="animate-spin" /> Loading routes
          </div>
        ) : filteredRoutes.length ? (
          <ul className="divide-y divide-gray-100">
            {filteredRoutes.map((route) => (
              <li key={route._id} className="grid grid-cols-1 gap-3 px-4 py-4 sm:px-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_110px_90px_100px] md:items-center md:gap-4">
                <div className="flex items-center gap-3 font-bold text-gray-900">
                  <MapPin size={16} className="shrink-0 text-[#0870b8]" />
                  <span>{route.from}</span>
                </div>
                <div className="flex items-center gap-3 pl-7 font-bold text-gray-900 md:pl-0">
                  <ArrowRight size={15} className="shrink-0 text-gray-400" />
                  <span>{route.to}</span>
                </div>
                <span className="pl-7 text-sm font-medium text-gray-500 md:pl-0">Order {route.sortOrder}</span>
                <span className={`ml-7 w-fit rounded-full px-2.5 py-1 text-xs font-bold md:ml-0 ${route.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-600"}`}>
                  {route.status === "active" ? "Active" : "Inactive"}
                </span>
                <div className="flex gap-2 pl-7 md:justify-end md:pl-0">
                  <button
                    type="button"
                    onClick={() => startEdit(route)}
                    aria-label={`Edit ${route.from} to ${route.to}`}
                    title="Edit route"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-gray-200 text-gray-600 transition-colors hover:border-[#0870b8] hover:text-[#0870b8]"
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(route)}
                    aria-label={`Delete ${route.from} to ${route.to}`}
                    title="Delete route"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-gray-200 text-red-600 transition-colors hover:border-red-300 hover:bg-red-50"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="px-5 py-16 text-center">
            <MapPin size={32} className="mx-auto mb-3 text-gray-300" />
            <p className="font-bold text-gray-900">{searchTerm ? "No matching routes" : "No routes found"}</p>
            {!searchTerm && <p className="mt-1 text-sm text-gray-500">Add a route to display it in the footer.</p>}
          </div>
        )}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-gray-950/50 p-4" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) setFormOpen(false);
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="route-form-title" className="w-full max-w-lg rounded-xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-gray-200 p-5 sm:p-6">
              <div>
                <h2 id="route-form-title" className="text-xl font-black text-gray-900">{editingId ? "Edit route" : "Add route"}</h2>
                <p className="mt-1 text-sm text-gray-500">Set the route label, visibility, and display order.</p>
              </div>
              <button type="button" onClick={() => setFormOpen(false)} disabled={saving} aria-label="Close" className="rounded-md p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={saveRoute} className="space-y-5 p-5 sm:p-6">
              <label className="block text-sm font-bold text-gray-700">
                Origin
                <input required maxLength={100} value={form.from} onChange={(event) => setForm({ ...form, from: event.target.value })} className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-3 font-medium outline-none focus:border-[#0870b8] focus:ring-2 focus:ring-[#0870b8]/15" />
              </label>
              <label className="block text-sm font-bold text-gray-700">
                Destination
                <input required maxLength={100} value={form.to} onChange={(event) => setForm({ ...form, to: event.target.value })} className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-3 font-medium outline-none focus:border-[#0870b8] focus:ring-2 focus:ring-[#0870b8]/15" />
              </label>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block text-sm font-bold text-gray-700">
                  Display order
                  <input type="number" min={0} max={9999} step={1} required value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: event.target.value })} className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-3 font-medium outline-none focus:border-[#0870b8] focus:ring-2 focus:ring-[#0870b8]/15" />
                </label>
                <label className="block text-sm font-bold text-gray-700">
                  Visibility
                  <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as RouteForm["status"] })} className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-3 font-medium outline-none focus:border-[#0870b8] focus:ring-2 focus:ring-[#0870b8]/15">
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </label>
              </div>
              <div className="flex flex-col-reverse gap-3 border-t border-gray-100 pt-5 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setFormOpen(false)} disabled={saving} className="rounded-lg border border-gray-300 px-5 py-3 text-sm font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0870b8] px-5 py-3 text-sm font-bold text-white hover:bg-[#065a94] disabled:opacity-60">
                  {saving && <Loader2 size={16} className="animate-spin" />}
                  {editingId ? "Save changes" : "Add route"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={deleteRoute}
        isLoading={deleting}
        title="Delete popular route?"
        message={deleteTarget ? `Remove ${deleteTarget.from} to ${deleteTarget.to} from the website?` : "Remove this route from the website?"}
        confirmText="Delete route"
      />
    </div>
  );
}