const { AppError } = require('./errorHandler');

function validate(schema, source = 'body') {
  return (req, res, next) => {
    const target = source === 'all'
      ? { body: req.body, params: req.params, query: req.query }
      : req[source];

    const result = schema.safeParse(target);

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return next(new AppError('VALIDATION_ERROR', 'One or more fields are invalid.', 422, { fields: details }));
    }

    if (source === 'all') {
      req.body = result.data.body;
      req.params = result.data.params;
      req.query = result.data.query;
    } else {
      req[source] = result.data;
    }

    return next();
  };
}

module.exports = { validate };