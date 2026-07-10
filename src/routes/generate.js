import { Router } from "express";

import { generateReply } from "../services/replyGenerator.js";
import { validateRequest } from "../middleware/validateRequest.js";

const router = Router();

router.post(
  "/generate",
  validateRequest({
    requiredStrings: ["email_subject", "email_body"],
  }),
  async (req, res, next) => {
    try {
      const { email_subject, email_body } = req.body;
      const result = await generateReply({ email_subject, email_body });

      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  }
);

export default router;
