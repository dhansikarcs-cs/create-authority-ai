"""Remit guard — automatic authority/policy monitoring for AI agents (Python).

Drop this into your agent runtime. Every action is checked against human-granted
authority (scope, budgets, expiry, delegation, revocation) and recorded as evidence.
A denied action raises PermissionError so the agent stops.

Usage:
    from remit_guard import RemitGuard
    guard = RemitGuard("invoice-agent")  # external_id of the registered agent

    # Before executing a real action (checked + recorded automatically):
    guard.check("prepare_payment", "payments", amount=2500, event_type="financial")

    # Tool/model usage:
    guard.check("read_invoice", "invoices", tool_name="erp.lookup",
                event_type="tool_call", input_tokens=1840, output_tokens=320)

    # Stay visible to monitoring even while idle:
    guard.heartbeat()  # call every 60s from a background task

Environment:
    REMIT_URL       = https://your-remit-host
    REMIT_AGENT_KEY = remit_...   (issue in Remit → Settings; shown once)
"""

from __future__ import annotations

import os
from typing import Any, Optional

import requests


class RemitDenied(PermissionError):
    def __init__(self, decision: dict[str, Any]):
        self.decision = decision
        reason = decision.get("reason") or decision.get("error") or "denied"
        super().__init__(f"Remit denied: {reason}")


class RemitGuard:
    def __init__(self, agent_external_id: str, *, url: Optional[str] = None, key: Optional[str] = None, timeout: float = 10.0):
        self.agent = agent_external_id
        self.url = (url or os.environ["REMIT_URL"]).rstrip("/")
        self.key = key or os.environ["REMIT_AGENT_KEY"]
        self.timeout = timeout

    def heartbeat(self) -> dict[str, Any]:
        """Liveness only — call on an interval even when the agent has no actions.

        Updates Remit's last-seen timestamp. It is not an action: no authority
        decision is taken and no budget is consumed.
        """
        r = requests.post(
            f"{self.url}/api/v1/heartbeat",
            headers={"Authorization": f"Bearer {self.key}", "Content-Type": "application/json"},
            timeout=self.timeout,
        )
        try:
            payload = r.json()
        except Exception:
            r.raise_for_status()
            raise
        if r.status_code >= 400:
            raise RuntimeError(f"Remit heartbeat failed {r.status_code}: {payload}")
        return payload

    def check(
        self,
        action: str,
        resource: str,
        *,
        event_type: str = "tool_call",
        amount: Optional[float] = None,
        input_tokens: Optional[int] = None,
        output_tokens: Optional[int] = None,
        compute_seconds: Optional[float] = None,
        tool_name: Optional[str] = None,
        data_resource: Optional[str] = None,
        data_operation: Optional[str] = None,
        provider: Optional[str] = None,
        model: Optional[str] = None,
        request_id: Optional[str] = None,
    ) -> dict[str, Any]:
        """Evaluate an action against Remit authority and record it.

        Returns the decision dict when allowed. Raises RemitDenied when denied.
        Raises requests.HTTPError / RuntimeError on transport or gateway errors.
        """
        body: dict[str, Any] = {
            "agent": self.agent,
            "event_type": event_type,
            "source": "observed",
            "action": action,
            "resource": resource,
            "amount": amount,
            "input_tokens": input_tokens,
            "output_tokens": output_tokens,
            "compute_seconds": compute_seconds,
            "tool_name": tool_name,
            "data_resource": data_resource,
            "data_operation": data_operation,
            "provider": provider,
            "model": model,
            "request_id": request_id,
        }
        body = {k: v for k, v in body.items() if v is not None}

        r = requests.post(
            f"{self.url}/api/v1/events",
            headers={"Authorization": f"Bearer {self.key}", "Content-Type": "application/json"},
            json=body,
            timeout=self.timeout,
        )
        # 200 = allowed, 403 = denied by policy (both are valid decisions)
        try:
            decision = r.json()
        except Exception:
            r.raise_for_status()
            raise

        if r.status_code == 403 or not decision.get("allowed", False):
            raise RemitDenied(decision)
        if r.status_code >= 400:
            raise RuntimeError(f"Remit gateway error {r.status_code}: {decision}")
        return decision
