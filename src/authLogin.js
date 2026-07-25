const {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
} = require("@aws-sdk/client-cognito-identity-provider");
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const {
  DynamoDBDocumentClient,
  GetCommand,
  UpdateCommand,
  DeleteCommand,
} = require("@aws-sdk/lib-dynamodb");

const cognito = new CognitoIdentityProviderClient({});
const ddbClient = new DynamoDBClient({});
const ddb = DynamoDBDocumentClient.from(ddbClient);

const CLIENT_ID = process.env.USER_POOL_CLIENT_ID;
const LOCKOUT_TABLE = process.env.LOCKOUT_TABLE_NAME;
const MAX_ATTEMPTS = parseInt(process.env.MAX_ATTEMPTS || "5", 10);
const LOCKOUT_MINUTES = parseInt(process.env.LOCKOUT_MINUTES || "15", 10);

const json = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

exports.handler = async (event) => {
  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "Invalid JSON body" });
  }

  const { username, password } = body;
  if (!username || !password) {
    return json(400, { error: "username and password are required" });
  }

  const normalizedUsername = username.toLowerCase().trim();
  const now = Math.floor(Date.now() / 1000);

  // Check current lockout status before attempting auth
  const existing = await ddb.send(
    new GetCommand({ TableName: LOCKOUT_TABLE, Key: { username: normalizedUsername } })
  );

  if (existing.Item?.lockedUntil && existing.Item.lockedUntil > now) {
    return json(423, {
      error: "Account temporarily locked due to too many failed attempts. Try again later.",
      retryAfterSeconds: existing.Item.lockedUntil - now,
    });
  }

  try {
    const authResult = await cognito.send(
      new InitiateAuthCommand({
        AuthFlow: "USER_PASSWORD_AUTH",
        ClientId: CLIENT_ID,
        AuthParameters: {
          USERNAME: normalizedUsername,
          PASSWORD: password,
        },
      })
    );

    // Success: clear any failed-attempt record
    if (existing.Item) {
      await ddb.send(
        new DeleteCommand({ TableName: LOCKOUT_TABLE, Key: { username: normalizedUsername } })
      );
    }

    const result = authResult.AuthenticationResult;
    return json(200, {
      idToken: result.IdToken,
      accessToken: result.AccessToken,
      refreshToken: result.RefreshToken,
      expiresIn: result.ExpiresIn,
    });
  } catch (err) {
    // Failed login: increment the attempt counter, lock if threshold reached
    const currentAttempts = (existing.Item?.attempts || 0) + 1;
    const isNowLocked = currentAttempts >= MAX_ATTEMPTS;

    const exprValues = { ":a": currentAttempts, ":t": now + 86400 };
    let updateExpr = "SET attempts = :a, ttl = :t";
    if (isNowLocked) {
      exprValues[":l"] = now + LOCKOUT_MINUTES * 60;
      updateExpr += ", lockedUntil = :l";
    }

    await ddb.send(
      new UpdateCommand({
        TableName: LOCKOUT_TABLE,
        Key: { username: normalizedUsername },
        UpdateExpression: updateExpr,
        ExpressionAttributeValues: exprValues,
      })
    );

    if (isNowLocked) {
      return json(423, {
        error: "Account temporarily locked due to too many failed attempts. Try again later.",
        retryAfterSeconds: LOCKOUT_MINUTES * 60,
      });
    }

    // Deliberately generic message — never reveal whether the username exists
    return json(401, {
      error: "Invalid username or password",
      attemptsRemaining: MAX_ATTEMPTS - currentAttempts,
    });
  }
};
