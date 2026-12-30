import React, { useEffect, useState } from "react";
import Card from "@shared/components/ui/Card";
import { Loader2, Save } from "lucide-react";
import { useToast } from "@shared/components/ui/Toast";
import { adminSettingsApi } from "../services/api/settingsApi";
import { adminCatalogApi } from "../services/api/catalogApi";
import { headerChoices, codAdvanceProblem, codAdvanceRows, codAdvancePayload } from "../utils/codAdvanceForm";

const emptyRow = (category) => ({ category, type: "fixed", value: "", enabled: false });

/**
 * "COD advance": header categories whose Cash on Delivery orders need part of the money paid online first.
 * Saved on its own (it does not touch the payment mode switches above).
 */
const CodAdvanceSection = () => {
  const { showToast } = useToast();
  const [rows, setRows] = useState(null);
  const [headers, setHeaders] = useState([]);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let alive = true;
    Promise.all([adminSettingsApi.getSettings(), adminCatalogApi.getCategoryTree({ catalogType: "all" })])
      .then(([settingsRes, treeRes]) => {
        if (!alive) return;
        setRows(codAdvanceRows(settingsRes.data?.result?.codAdvanceRules));
        setHeaders(headerChoices(treeRes.data?.results || treeRes.data?.result || []));
      })
      .catch((err) => alive && setLoadError(err?.response?.data?.message || "Could not load COD advance settings"));
    return () => {
      alive = false;
    };
  }, []);

  const headerIds = new Set(headers.map((h) => h.id));
  const shown = (rows || []).filter((r) => headerIds.has(r.category));
  // Saved earlier on a sub category: not listed here any more, and removed by the next save.
  const hidden = (rows || []).length - shown.length;

  const rowOf = (id) => shown.find((r) => r.category === id) || emptyRow(id);
  const change = (id, patch) =>
    setRows((list) =>
      list.some((r) => r.category === id)
        ? list.map((r) => (r.category === id ? { ...r, ...patch } : r))
        : [...list, { ...emptyRow(id), ...patch }],
    );

  const problem = codAdvanceProblem(shown);

  const save = async () => {
    if (problem) {
      showToast(problem, "error");
      return;
    }
    setSaving(true);
    try {
      const res = await adminSettingsApi.saveCodAdvance(codAdvancePayload(shown));
      setRows(codAdvanceRows(res.data?.result?.codAdvanceRules));
      showToast("COD advance saved", "success");
    } catch (err) {
      showToast(err?.response?.data?.message || "Could not save COD advance", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border-none ring-1 ring-slate-100" contentClassName="space-y-4">
      <div>
        <h2 className="text-base font-extrabold text-slate-900">COD advance</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Switch on a category to take some money online before a Cash on Delivery order. The rest is paid on delivery.
        </p>
      </div>

      {loadError ? (
        <p className="text-xs font-bold text-rose-600">{loadError}</p>
      ) : !rows ? (
        <div className="py-6 flex justify-center">
          <Loader2 className="animate-spin text-blue-600" size={22} />
        </div>
      ) : (
        <>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
            {headers.length === 0 && <li className="p-3 text-xs text-slate-500">No header category found.</li>}
            {headers.map((header) => {
              const row = rowOf(header.id);
              return (
                <li key={header.id} data-testid="cod-advance-row" className="px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-extrabold text-slate-800 min-w-0 break-words">{header.name}</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={row.enabled}
                      aria-label={`COD advance for ${header.name}`}
                      onClick={() => change(header.id, { enabled: !row.enabled })}
                      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${row.enabled ? "bg-blue-600" : "bg-slate-300"}`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${row.enabled ? "translate-x-5" : ""}`}
                      />
                    </button>
                  </div>

                  {row.enabled && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-500">Advance</span>
                      <input
                        type="number"
                        min="1"
                        max={row.type === "percent" ? 100 : 100000}
                        value={row.value}
                        onChange={(e) => change(header.id, { value: e.target.value })}
                        placeholder={row.type === "percent" ? "10" : "500"}
                        aria-label={`Advance for ${header.name}`}
                        className="w-28 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-bold"
                      />
                      <div className="flex rounded-lg bg-slate-100 p-0.5">
                        {[
                          ["fixed", "₹"],
                          ["percent", "%"],
                        ].map(([type, sign]) => (
                          <button
                            key={type}
                            type="button"
                            aria-pressed={row.type === type}
                            aria-label={type === "fixed" ? "Fixed amount in rupees" : "Percent of the price"}
                            onClick={() => change(header.id, { type })}
                            className={`w-9 rounded-md py-1 text-sm font-extrabold ${row.type === type ? "bg-white text-blue-600 shadow-sm" : "text-slate-500"}`}
                          >
                            {sign}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {hidden > 0 && (
            <p className="text-xs font-bold text-amber-800" data-testid="cod-advance-hidden">
              {hidden} older advance setting(s) on sub categories are still active. Press Save to remove them.
            </p>
          )}

          <p className="text-xs text-slate-500">
            One order takes only one advance (the bigger one). It is <b>not refunded</b> if the customer cancels or
            refuses delivery. If the seller, admin or system cancels, it goes back to the customer&apos;s wallet.
          </p>

          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="text-xs font-bold text-rose-600">{problem}</p>
            <button
              type="button"
              onClick={save}
              disabled={saving || Boolean(problem)}
              data-testid="cod-advance-save"
              className="ml-auto px-5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold flex items-center gap-2 disabled:opacity-60"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Save
            </button>
          </div>
        </>
      )}
    </Card>
  );
};

export default CodAdvanceSection;
