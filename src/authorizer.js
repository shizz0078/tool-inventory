// Simple request authorizer for API Gateway HTTP API (payload format 2.0).
// Checks the `x-api-key` header against a value provided at deploy time.

exports.handler = async (event) => {
  const providedKey = event.headers?.["x-api-key"];
  const expectedKey = process.env.API_KEY;

  const isAuthorized = Boolean(providedKey) && providedKey === expectedKey;

  return {
    isAuthorized,
  };
};
