import { Router } from "express";

const router = Router();

router.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    service: "hiver-email-challenge",
    timestamp: new Date().toISOString(),
  });
});

export default router;
