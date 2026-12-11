import { z } from "zod";
import { createRateLimitMiddleware } from "../rate-limit-service.js";
import { submitReport } from "../report-repository.js";

const reportSchema = z.object({
  targetType: z.enum(["user", "message"]),
  targetId: z.string().uuid().transform(id => id.toLowerCase()),
  reason: z.enum(["spam", "harassment", "other"]),
}).strict();

const reportLimit = createRateLimitMiddleware({
  action: "report.submit",
  limit: 20,
  windowMs: 60 * 60 * 1000,
  message: "举报次数过多，请稍后再试。",
});

export function registerReportRoutes(app, { authenticate, asyncHandler }) {
  app.post(
    "/api/reports",
    authenticate,
    reportLimit,
    asyncHandler(async (req, res) => {
      const data = await submitReport({
        ...reportSchema.parse(req.body),
        reporterUserId: req.user.id,
      });
      res.json({ data });
    }),
  );
}
