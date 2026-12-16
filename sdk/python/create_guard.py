"""CREATE guard — automatic authority/policy monitoring for AI agents (Python).

Drop this into your agent runtime. Every action is checked against human-granted
authority (scope, budgets, expiry, delegation, revocation) and recorded as evidence.
A denied action raises PermissionError so the agent stops.

Usage:
    from create_guard import CreateGuard
    guard = CreateGuard("invoice-agent")  # external_id of the registered agent

    # Before executing a real action (checked + recorded automatically):
    guard.check("prepare_payment", "payments", amount=2500, event_type="financial")

    # Tool/model usage:
    guard.check("read_invoice", "invoices", tool_name="erp.lookup",
                event_type="tool_call", input_tokens=1840, output_tokens=320)

Environment:
    CREATE_URL       = https://your-create-host
    CREATE_AGENT_KEY = create_...   (issue in CREATE → Settings; shown once)
"""

from __future__ import annotations

import os
from typing import Any, Optional

import requests


class CreateDenied(PermissionError):
    def __init__(self, decision: dict[str, Any]):
        self.decision = decision
        reason = decision.get("reason") or decision.get("error") or "denied"
        super().__init__(f"CREATE denied: {reason}")


class CreateGuard:
    def __init__(self, agent_external_id: str, *, url: Optional[str] = None, key: Optional[str] = None, timeout: float = 10.0):
        self.agent = agent_external_id
        self.url = (url or os.environ["CREATE_URL"]).rstrip("/")
        self.key = key or os.environ["CREATE_AGENT_KEY"]
        self.timeout = timeout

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
        """Evaluate an action against CREATE authority and record it.

        Returns the decision dict when allowed. Raises CreateDenied when denied.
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
            raise CreateDenied(decision)
        if r.status_code >= 400:
            raise RuntimeError(f"CREATE gateway error {r.status_code}: {decision}")
        return decision
