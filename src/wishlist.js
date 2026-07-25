const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  ScanCommand,
  UpdateCommand,
  DeleteCommand,
} = require("@aws-sdk/lib-dynamodb");
const { randomUUID } = require("crypto");

const client = new DynamoDBClient({});
const ddb = DynamoDBDocumentClient.from(client);
const TABLE_NAME = process.env.WISHLIST_TABLE_NAME;

const VALID_CATEGORIES = [
  "drill",
  "saw",
  "blade",
  "drill-attachment",
  "bits",
  "drill-bits",
  "sockets",
  "wrench",
  "ratchet",
  "electrical",
  "general",
];

const json = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

// Accepts an array of strings, or a single string, or undefined -> always returns an array
const toStringArray = (val) => {
  if (val === undefined || val === null) return [];
  if (Array.isArray(val)) return val.map(String);
  return [String(val)];
};

exports.handler = async (event) => {
  const routeKey = event.routeKey;
  const id = event.pathParameters?.id;

  try {
    switch (routeKey) {
      case "GET /wishlist": {
        const result = await ddb.send(new ScanCommand({ TableName: TABLE_NAME }));
        return json(200, result.Items || []);
      }

      case "GET /wishlist/{id}": {
        const result = await ddb.send(
          new GetCommand({ TableName: TABLE_NAME, Key: { itemId: id } })
        );
        if (!result.Item) return json(404, { error: "Wishlist item not found" });
        return json(200, result.Item);
      }

      case "POST /wishlist": {
        const body = JSON.parse(event.body || "{}");
        if (!body.toolName) return json(400, { error: "toolName is required" });

        if (body.category && !VALID_CATEGORIES.includes(body.category)) {
          return json(400, {
            error: `category must be one of: ${VALID_CATEGORIES.join(", ")}`,
          });
        }

        const item = {
          itemId: randomUUID(),
          toolName: body.toolName,
          brand: body.brand || "",
          model: body.model || "",
          currentPrice: body.currentPrice ?? null,
          category: body.category || "general",
          watchUrls: toStringArray(body.watchUrls),
          youtubeReviewUrls: toStringArray(body.youtubeReviewUrls),
          reviewWebsites: toStringArray(body.reviewWebsites),
          notes: body.notes || "",
          createdAt: new Date().toISOString(),
        };
        await ddb.send(new PutCommand({ TableName: TABLE_NAME, Item: item }));
        return json(201, item);
      }

      case "PUT /wishlist/{id}": {
        const body = JSON.parse(event.body || "{}");

        if (body.category && !VALID_CATEGORIES.includes(body.category)) {
          return json(400, {
            error: `category must be one of: ${VALID_CATEGORIES.join(", ")}`,
          });
        }

        const listFields = ["watchUrls", "youtubeReviewUrls", "reviewWebsites"];
        const scalarFields = ["toolName", "brand", "model", "currentPrice", "category", "notes"];
        const allowed = [...scalarFields, ...listFields];
        const updates = Object.keys(body).filter((k) => allowed.includes(k));
        if (updates.length === 0) return json(400, { error: "No valid fields to update" });

        const exprNames = {};
        const exprValues = {};
        const setClauses = updates.map((k, i) => {
          exprNames[`#f${i}`] = k;
          exprValues[`:v${i}`] = listFields.includes(k) ? toStringArray(body[k]) : body[k];
          return `#f${i} = :v${i}`;
        });

        const result = await ddb.send(
          new UpdateCommand({
            TableName: TABLE_NAME,
            Key: { itemId: id },
            UpdateExpression: "SET " + setClauses.join(", "),
            ExpressionAttributeNames: exprNames,
            ExpressionAttributeValues: exprValues,
            ReturnValues: "ALL_NEW",
            ConditionExpression: "attribute_exists(itemId)",
          })
        );
        return json(200, result.Attributes);
      }

      case "DELETE /wishlist/{id}": {
        await ddb.send(
          new DeleteCommand({
            TableName: TABLE_NAME,
            Key: { itemId: id },
            ConditionExpression: "attribute_exists(itemId)",
          })
        );
        return json(204, {});
      }

      default:
        return json(404, { error: "Route not found" });
    }
  } catch (err) {
    if (err.name === "ConditionalCheckFailedException") {
      return json(404, { error: "Wishlist item not found" });
    }
    console.error(err);
    return json(500, { error: "Internal server error" });
  }
};
