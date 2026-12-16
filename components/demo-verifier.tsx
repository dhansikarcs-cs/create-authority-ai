"use client";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, LoaderCircle, ShieldCheck, XCircle } from "lucide-react";

type Result = { allowed: boolean; code: string; reason: string; policyId: string; policyVersion: number; checkedAt: string };
const scenarios = [
  { id: "valid", label: "Valid authorization", detail: "₹25,000 payment within scope" },
  { id: "revoked", label: "Revoked permission", detail: "Manager has withdrawn authority" },
  { id: "expired", label: "Expired permission", detail: "Authorization is past its expiry" },
  { id: "amount", label: "Amount exceeds limit", detail: "₹75,000 against a ₹50,000 cap" },
  { id: "delegation", label: "Delegation violation", detail: "Subagent attempts a payment action" },
];
export function DemoVerifier() {
  const [scenario, setScenario] = useState("valid");
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function verify() {
    setLoading(true); setError(""); setResult(null);
    try {
      const response = await fetch("/api/demo/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scenario, agentId: "invoice-agent", action: "prepare_payment", resource: "payments", amount: 25000 }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Verification failed");
      setResult(data.result);
    } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setLoading(false); }
  }
  return <div className="panel p-5 sm:p-6">
    <div className="flex items-center justify-between gap-3"><div><p className="eyebrow">POLICY TESTING PLAYGROUND</p><h3 className="mt-1 text-lg font-semibold">Test a fixed policy scenario</h3></div><span className="rounded-full border border-cyan-400/20 bg-cyan-400/10 px-2.5 py-1 text-[11px] font-medium text-cyan-200">SAMPLE POLICY</span></div>
    <p className="mt-2 text-sm leading-6 text-slate-400">Choose a scenario and run it through the same deterministic engine used in production. These are fixed sample policies: nothing in your workspace is read or written, and no external action is performed.</p>
    <div className="mt-5 space-y-2">{scenarios.map(s => <button key={s.id} onClick={() => { setScenario(s.id); setResult(null); }} className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition ${scenario === s.id ? "border-cyan-400/50 bg-cyan-400/[0.08]" : "border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.05]"}`}><span><span className="block text-sm font-medium text-slate-100">{s.label}</span><span className="mt-0.5 block text-xs text-slate-500">{s.detail}</span></span><span className={`h-3 w-3 rounded-full border ${scenario === s.id ? "border-cyan-300 bg-cyan-300 ring-4 ring-cyan-300/10" : "border-slate-600"}`} /></button>)}</div>
    <button onClick={verify} disabled={loading} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-300 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-wait disabled:opacity-70">{loading ? <><LoaderCircle className="h-4 w-4 animate-spin"/> Verifying authority…</> : <><ShieldCheck className="h-4 w-4"/> Verify scenario</>}</button>
    {error && <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p>}
    {result && <div aria-live="polite" className={`mt-5 rounded-xl border p-4 ${result.allowed ? "border-emerald-400/25 bg-emerald-400/[0.06]" : "border-rose-400/25 bg-rose-400/[0.06]"}`}><div className="flex items-center gap-2">{result.allowed ? <CheckCircle2 className="h-5 w-5 text-emerald-300"/> : <XCircle className="h-5 w-5 text-rose-300"/>}<span className={`text-sm font-semibold ${result.allowed ? "text-emerald-200" : "text-rose-200"}`}>{result.allowed ? "ACTION AUTHORIZED" : "ACTION BLOCKED"}</span></div><p className="mt-2 text-sm leading-6 text-slate-300">{result.reason}</p><div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-500"><span>Decision code<br/><b className="mt-1 inline-block text-slate-300">{result.code}</b></span><span>Policy version<br/><b className="mt-1 inline-block text-slate-300">v{result.policyVersion}</b></span></div><p className="mt-3 border-t border-white/[0.08] pt-3 text-[11px] text-slate-500">Checked {new Date(result.checkedAt).toLocaleString()}</p></div>}
    <p className="mt-4 flex items-start gap-2 text-[11px] leading-5 text-slate-500"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0"/>A successful playground result is not proof that an external action was protected. Enforcement applies to traffic sent through the authenticated gateway. To test your own policies, use the verification console.</p>
  </div>;
}
