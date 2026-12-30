import React, { useEffect, useMemo, useState } from "react";
import Card from "@shared/components/ui/Card";
import { Loader2, Save, Trash2 } from "lucide-react";
import { useToast } from "@shared/components/ui/Toast";
import { adminSettingsApi } from "../services/api/settingsApi";
import { adminCatalogApi } from "../services/api/catalogApi";
import { categoryChoices, codAdvanceProblem, codAdvanceRows, codAdvancePayload } from "../utils/codAdvanceForm";

/**
 * "COD advance": categories whose Cash on Delivery orders need part of the money paid online first.
 * Saved on its own (it does not touch the payment mode switches above).
 */
const CodAdvanceSection = () => {
  const { showToast } = useToast();
  const [rows, setRows] = useState(null);
  const [choices, setChoices] = useState([]);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let alive = true;
    Promise.all([adminSettingsApi.getSettings(), adminCatalogApi.getCategoryTree({ catalogType: "all" })])
      .then(([settingsRes, treeRes]) => {
        if (!alive) return;
        setRows(codAdvanceRows(settingsRes.data?.result?.codAdvanceRules));
        setChoices(categoryChoices(treeRes.data?.results || treeRes.data?.result || []));
      })
      .catch((err) => alive && setLoadError(err?.response?.data?.message || "Could not load COD advance settings"));
    return () => {
      alive = false;
    };
  }, []);

  const nameOf = useMemo(() => new Map(choices.map((c) => [c.id, c.label])), [choices]);
  const free = useMemo(() => {
    const used = new Set((rows || []).map((r) => r.category));
    return choices.filter((c) => !used.has(c.id));
  }, [choices, rows]);

  const change = (category, patch) =>
    setRows((list) => list.map((r) => (r.category === category ? { ...r, ...patch } : r)));

  const problem = rows ? codAdvanceProblem(rows) : "";

  const save = async () => {
    if (problem) {
      showToast(problem, "error");
      return;
    }
    setSaving(true);
    try {
      const res = await adminSettingsApi.saveCodAdvance(codAdvancePayload(rows));
      setRows(codAdvanceRows(res.data?.result?.codAdvanceRules));
      showToast("COD advance saved", "success");
    } catch (err) {
      showToast(err?.response?.data?.message || "Could not save COD advance", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-5 space-y-3 border-none ring-1 ring-slate-100">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-slate-900">COD advance</h2>
          <p className="text-xs text-slate-500 mt-0.5 max-w-xl">
            For the categories below, a Cash on Delivery order is placed only after the customer pays an advance online
            (through Razorpay). The rest is collected on delivery. One order pays one advance, even with many items; if
            two categories match, the bigger amount is used. Works for local delivery and Shiprocket.
          </p>
        </div>
        <button
          type="button"
          onClick={save}
          disabled={saving || !rows || Boolean(problem)}
          data-testid="cod-advance-save"
          className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold flex items-center gap-2 disabled:opacity-60"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          Save COD advance
        </button>
      </div>

      <p className="text-xs font-bold text-amber-800 bg-amber-50 ring-1 ring-amber-200 rounded-xl p-3">
        The advance is NOT given back when the customer cancels or does not take the delivery. It is given back to their
        wallet when the seller, the admin or the system cancels the order.
      </p>

      {loadError ? (
        <p className="text-xs font-bold text-rose-600">{loadError}</p>
      ) : !rows ? (
        <div className="py-6 flex justify-center">
          <Loader2 className="animate-spin text-blue-600" size={22} />
        </div>
      ) : (
        <>
          {rows.length === 0 && (
            <p className="text-xs text-slate-500" data-testid="cod-advance-empty">
              No category added. Cash on Delivery needs no advance.
            </p>
          )}
          {rows.map((row) => (
            <div
              key={row.category}
              data-testid="cod-advance-row"
              className="flex flex-wrap items-center gap-2.5 p-3 rounded-xl border border-slate-100 bg-slate-50/60"
            >
              <span className="text-sm font-extrabold text-slate-800 min-w-0 flex-1 basis-48 break-words">
                {nameOf.get(row.category) || "Deleted category"}
              </span>
              <select
                value={row.type}
                onChange={(e) => change(row.category, { type: e.target.value })}
                aria-label="Advance type"
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold"
              >
                <option value="fixed">Fixed amount (₹)</option>
                <option value="percent">Percent (%)</option>
              </select>
              <input
                type="number"
                min="1"
                max={row.type === "percent" ? 100 : 100000}
                value={row.value}
                onChange={(e) => change(row.category, { value: e.target.value })}
                placeholder={row.type === "percent" ? "10" : "500"}
                aria-label="Advance value"
                className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm font-bold"
              />
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={row.enabled}
                  onChange={(e) => change(row.category, { enabled: e.target.checked })}
                  className="h-4 w-4"
                />
                On
              </label>
              <button
                type="button"
                onClick={() => setRows((list) => list.filter((r) => r.category !== row.category))}
                aria-label="Remove category"
                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}

          <select
            value=""
            onChange={(e) => {
              const category = e.target.value;
              if (category) setRows((list) => [...list, { category, type: "fixed", value: "", enabled: true }]);
            }}
            data-testid="cod-advance-add"
            aria-label="Add a category"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-700"
          >
            <option value="">+ Add a category</option>
            {free.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          {problem && <p className="text-xs font-bold text-rose-600">{problem}</p>}
        </>
      )}
    </Card>
  );
};

export default CodAdvanceSection;
