import { accountService } from "../account-service.js";
import { createRateLimitMiddleware } from "../rate-limit-service.js";
import { accountDeletionSchema, accountPasswordChangeSchema } from "../schemas.js";

const accountDeletionLimit = createRateLimitMiddleware({
  action: "account.delete",
  limit: 5,
  windowMs: 60 * 60 * 1000,
  message: "账号验证尝试过于频繁，请稍后再试。",
});

const accountPasswordLimit = createRateLimitMiddleware({
  action: "account.password.change",
  limit: 5,
  windowMs: 60 * 60 * 1000,
  message: "账号验证尝试过于频繁，请稍后再试。",
});

export function registerAccountRoutes(app, {
  authenticate,
  asyncHandler,
  service = accountService,
  sendRealtimeToUser = () => {},
} = {}) {
  app.patch(
    "/api/account/password",
    authenticate,
    accountPasswordLimit,
    asyncHandler(async (req, res) => {
      const passwords = accountPasswordChangeSchema.parse(req.body);
      res.json({ data: await service.updatePassword({ ...passwords, userId: req.user.id, sessionId: req.sessionId }) });
    }),
  );
  app.delete(
    "/api/account",
    authenticate,
    accountDeletionLimit,
    asyncHandler(async (req, res) => {
      const body = accountDeletionSchema.parse(req.body);
      const { changedGroupUserIds = [], ...data } = await service.deleteAccount({
        userId: req.user.id,
        password: body.password,
      });
      for (const userId of changedGroupUserIds) sendRealtimeToUser(userId, { type: 'threads.changed' });
      res.json({ data });
    }),
  );
}
