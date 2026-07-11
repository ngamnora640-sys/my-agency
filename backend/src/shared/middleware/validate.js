const { AppError } = require('./errorHandler');

/**
 * Runs a module's Zod schema against req[property] (default: body).
 * On failure, raises a VALIDATION_ERROR AppError (422) with a joined message —
 * matches the VALIDATION_ERROR entry in api-contracts.md's error code table.
 *
 * Usage: router.post('/login', validate(authValidation.login), authController.login)
 */
function validate(schema, property = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[property]);

    if (!result.success) {
      const message = result.error.issues.map((issue) => issue.message).join('; ');
      return next(new AppError('VALIDATION_ERROR', message, 422));
    }

    req[property] = result.data;
    return next();
  };
}

module.exports = { validate };
