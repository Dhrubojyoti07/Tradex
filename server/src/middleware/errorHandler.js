export function sanitizeErrorMessage(message = 'Internal server error') {
  return String(message).replace(/mongodb(\+srv)?:\/\/\S+/gi, '[REDACTED_URI]');
}

export function errorHandler(err, _req, res, _next) {
  if (err?.name === 'ZodError') {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: err.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      message: 'Invalid JSON payload',
    });
  }

  if (err?.code === 11000) {
    const message = err?.keyPattern?.email
      ? 'An account with this email already exists'
      : 'A duplicate resource conflict occurred';
    return res.status(409).json({
      success: false,
      message,
    });
  }

  const statusCode =
    err.statusCode || (res.statusCode >= 400 ? res.statusCode : 500);
  const safeMessage = sanitizeErrorMessage(err.message);

  if (statusCode >= 500) {
    console.error('Server error:', safeMessage);
  }

  return res.status(statusCode).json({
    success: false,
    message: statusCode >= 500 ? 'Internal server error' : safeMessage,
    ...(err.errors ? { errors: err.errors } : {}),
  });
}
