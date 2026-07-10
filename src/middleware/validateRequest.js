function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeRequiredFields(requiredFields) {
  return Array.isArray(requiredFields) ? requiredFields : [];
}

function validateStringField(body, field) {
  const value = body[field];
  return typeof value === "string" && value.trim().length > 0;
}

function validateNumberField(body, field) {
  const value = body[field];
  return typeof value === "number" && Number.isFinite(value);
}

export function validateRequest({ requiredStrings = [], requiredNumbers = [] }) {
  const stringFields = normalizeRequiredFields(requiredStrings);
  const numberFields = normalizeRequiredFields(requiredNumbers);

  return (req, res, next) => {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        error: "Request body must be a valid JSON object",
      });
    }

    const missingFields = [];

    for (const field of stringFields) {
      if (!validateStringField(req.body, field)) {
        missingFields.push(field);
      }
    }

    for (const field of numberFields) {
      if (!validateNumberField(req.body, field)) {
        missingFields.push(field);
      }
    }

    if (missingFields.length > 0) {
      return res.status(400).json({
        error: "Missing or invalid required fields",
        missingFields,
      });
    }

    return next();
  };
}
