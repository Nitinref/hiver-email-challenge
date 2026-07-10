import { Router } from "express";

import healthRoutes from "./health.js";
import generateRoutes from "./generate.js";
import evaluateRoutes from "./evaluate.js";

const router = Router();

router.use(healthRoutes);
router.use(generateRoutes);
router.use(evaluateRoutes);

export default router;
