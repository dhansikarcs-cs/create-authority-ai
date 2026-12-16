import { NextResponse } from "next/server";
import { z } from "zod";
import { getDemoScenario, parseDemoAction } from "@/lib/authority/demo-policies";
import { verifyAuthority } from "@/lib/authority/engine";

const schema = z.object({
  scenario: z.enum(["valid", "revoked", "expired", "delegation", "amount"]).default("valid"),
  agentId: z.string().min(1).max(100).default("invoice-agent"),
  action: z.string().min(1).max(60).default("prepare_payment"),
  resource: z.string().min(1).max(100).default("payments"),
  amount: z.number().nonnegative().max(1_000_000).default(25000),
});

export async function POST(request: Request) {
  const demoEnabled =
    process.env.REMIT_DEMO_MODE === "true" || process.env.AUTHORITYCHECK_DEMO_MODE === "true";
  if (!demoEnabled) {
    return NextResponse.json({ error: "Demo verification is disabled." }, { status: 404 });
  }
  try {
    const input = schema.parse(await request.json());
    const { policy, ancestors, agent } = getDemoScenario(input.scenario);
    const agentId = input.scenario === "delegation" ? "invoice-checker" : input.agentId;
    const action = input.scenario === "delegation" ? "prepare_payment" : parseDemoAction(input.action);
    const amount = input.scenario === "amount" ? 75000 : input.amount;

    const result = verifyAuthority(
      { agentId, action, resource: input.resource, amount },
      policy,
      { agent, ancestors },
    );

    return NextResponse.json({
      mode: "SIMULATED_DEMO",
      result,
      policy: {
        id: policy.id,
        name: policy.name,
        principal: policy.principal,
        agentId: policy.agentId,
        allowedActions: policy.allowedActions,
        allowedResources: policy.allowedResources,
        maxAmount: policy.maxAmount,
        expiresAt: policy.expiresAt,
        revokedAt: policy.revokedAt,
        version: policy.version,
        delegatedFrom: policy.delegatedFrom ?? null,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid request", details: error.issues }, { status: 400 });
    }
    return NextResponse.json({ error: "Unable to verify this demo request." }, { status: 500 });
  }
}
