import { z } from "zod";
import { HttpError } from "../http-error.js";
import { getAgentWorkspace, listAgentWorkspaces } from "../agent-workspace-repository.js";
import { submitAgentWorkspace, decideAgentWorkspace, getWorkspaceMedia, getWorkspaceText, listAgentContributions, getAgentContribution, workspaceRequestSchema } from "../agent-workspace-service.js";
import { createRateLimitMiddleware } from "../rate-limit-service.js";
import { requireAIClientContract, requireAgentWorkspaceContract, requireSiteDocumentContract, requireWorkspaceContributionsContract, requestsWorkspacePlan, workspaceContributionsContractHeader } from "../ai-client-contract.js";

const params = z.object({ workspaceId: z.string().uuid() }).strict();
const list = z.object({ limit: z.coerce.number().int().min(1).max(50).default(30) }).strict();
const contributionPage = z.object({ before: z.string().uuid().optional() }).strict();
export const workspaceActionSchema = z.object({
  revision: z.number().int().positive(), operation: z.enum(["cancel", "confirm", "reject", "reply", "continue", "approve_plan"]),
  approvalId: z.string().uuid().optional(), text: z.string().trim().min(1).max(2000).optional(),
  idempotencyKey: z.string().min(8).max(160).optional(),
}).strict().superRefine((value, context) => {
  if ((value.operation === "confirm") !== Boolean(value.approvalId)
      || (["reply", "continue"].includes(value.operation)) !== Boolean(value.text)
      || (value.operation === "continue") !== Boolean(value.idempotencyKey)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Only confirm requires approvalId; reply and continue require text; only continue requires idempotencyKey" });
  }
});
const submitLimit = createRateLimitMiddleware({ action: "agent_workspace.submit", limit: 10, windowMs: 60000, message: "协作任务提交过于频繁，请稍后重试。" });
const decisionLimit = createRateLimitMiddleware({ action: "agent_workspace.decision", limit: 60, windowMs: 60000, message: "协作操作过于频繁，请稍后重试。" });

function presentWorkspace(req, workspace) {
  if (workspace.status !== "awaiting_plan_confirmation" || requestsWorkspacePlan(req)) return workspace;
  // Clients without the plan contract can still read or cancel the task.
  const question = "请更新应用后确认协作计划。";
  return { ...workspace, status: "waiting_input", question, inputRequest: { kind: "clarification", question },
    allowedActions: workspace.allowedActions.filter(action => action === "cancel"),
    rounds: workspace.rounds.map(round => round.number === workspace.currentRound ? { ...round, status: "waiting_input" } : round) };
}

export function registerAgentWorkspaceRoutes(app, { authenticate, asyncHandler,
  service = { submitAgentWorkspace, decideAgentWorkspace, getWorkspaceMedia, getWorkspaceText, listAgentContributions, getAgentContribution },
  repository = { getAgentWorkspace, listAgentWorkspaces },
} = {}) {
  const guard = [authenticate, requireAIClientContract, requireAgentWorkspaceContract];
  app.get("/api/agent-workspaces", ...guard, asyncHandler(async (req, res) => {
    const workspaces = await repository.listAgentWorkspaces({ userId: req.user.id, ...list.parse(req.query) });
    res.json({ data: workspaces.map(workspace => presentWorkspace(req, workspace)) });
  }));
  app.post("/api/agent-workspaces", ...guard, submitLimit, asyncHandler(async (req, res) => {
    const workspace = await service.submitAgentWorkspace({
      user: req.user, requirePlanApproval: requestsWorkspacePlan(req), ...workspaceRequestSchema.parse(req.body),
    });
    res.status(202).json({ data: presentWorkspace(req, workspace) });
  }));
  app.get("/api/agent-workspaces/contributions/:agentId", ...guard, requireWorkspaceContributionsContract, asyncHandler(async (req, res) => {
    const { agentId } = z.object({ agentId: z.string().regex(/^[a-z0-9-]{1,80}$/) }).strict().parse(req.params);
    const contract = req.get(workspaceContributionsContractHeader);
    const pagination = contract !== "2";
    const page = (pagination ? contributionPage : z.object({}).strict()).parse(req.query);
    res.set("Cache-Control", "no-store").json({ data: await service.listAgentContributions({ userId: req.user.id, agentId, ...page, pagination,
      includeUnavailableReasons: contract === "4" }) });
  }));
  app.get("/api/agent-workspaces/contributions/:agentId/:nodeId", ...guard, requireWorkspaceContributionsContract, asyncHandler(async (req, res) => {
    const ids = z.object({ agentId: z.string().regex(/^[a-z0-9-]{1,80}$/), nodeId: z.string().uuid() }).strict().parse(req.params);
    res.set("Cache-Control", "no-store").json({ data: await service.getAgentContribution({ userId: req.user.id, ...ids }) });
  }));
  app.get("/api/agent-workspaces/:workspaceId", ...guard, asyncHandler(async (req, res) => {
    const data = await repository.getAgentWorkspace({ userId: req.user.id, ...params.parse(req.params) });
    if (!data) throw new HttpError(404, "协作任务不存在。", { code: "WORKSPACE_NOT_FOUND" });
    res.json({ data: presentWorkspace(req, data) });
  }));
  app.get("/api/agent-workspaces/:workspaceId/media/:assetId", ...guard, asyncHandler(async (req, res) => {
    const ids = params.extend({ assetId: z.string().uuid() }).parse(req.params);
    res.json({ data: await service.getWorkspaceMedia({ userId: req.user.id, ...ids }) });
  }));
  app.get("/api/agent-workspaces/:workspaceId/text/:nodeId", ...guard, asyncHandler(async (req, res) => {
    const ids = params.extend({ nodeId: z.string().uuid() }).parse(req.params);
    res.json({ data: await service.getWorkspaceText({ userId: req.user.id, ...ids }) });
  }));
  app.post("/api/agent-workspaces/:workspaceId/decision", ...guard, decisionLimit, asyncHandler(async (req, res) => {
    const decision = workspaceActionSchema.parse(req.body);
    if (decision.operation === "confirm") requireSiteDocumentContract(req);
    if (decision.operation === "approve_plan" && !requestsWorkspacePlan(req)) {
      throw new HttpError(426, "请更新应用后确认协作计划。", { code: "WORKSPACE_PLAN_CLIENT_UPDATE_REQUIRED", requiredContract: 1 });
    }
    const workspace = await service.decideAgentWorkspace({ userId: req.user.id, ...params.parse(req.params), ...decision });
    res.json({ data: presentWorkspace(req, workspace) });
  }));
}
