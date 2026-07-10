import { Router } from "express";

import { evaluateReply } from "../services/evaluator.js";
import { validateRequest } from "../middleware/validateRequest.js";

const router = Router();

router.post(
  "/evaluate",
  validateRequest({
    requiredStrings: ["email_subject", "email_body", "expected_reply", "generated_reply"],
    requiredNumbers: ["benchmark_id"],
  }),
    async (req, res, next) => {
    try {
      const { email_subject, email_body, expected_reply, generated_reply, benchmark_id } =
        req.body;

      const result = await evaluateReply({
        benchmarkId: benchmark_id,
        email_subject,
        email_body,
        expectedReply: expected_reply,
        generatedReply: generated_reply,
      });

      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  }
);

export default router;
