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
const TABLE_NAME = process.env.TABLE_NAME;

const json = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

exports.handler = async (event) => {
  const routeKey = event.routeKey; // e.g. "GET /tools", "GET /tools/{id}"
  const id = event.pathParameters?.id;

  try {
    switch (routeKey) {
      case "GET /tools": {
        const result = await ddb.send(new ScanCommand({ TableName: TABLE_NAME }));
        return json(200, result.Items || []);
      }

      case "GET /tools/{id}": {
        const result = await ddb.send(
          new GetCommand({ TableName: TABLE_NAME, Key: { toolId: id } })
        );
        if (!result.Item) return json(404, { error: "Tool not found" });
        return json(200, result.Item);
      }

      case "POST /tools": {
        const body = JSON.parse(event.body || "{}");
        if (!body.name) return json(400, { error: "name is required" });

        const item = {
          toolId: randomUUID(),
          name: body.name,
          category: body.category || "uncategorized",
          quantity: body.quantity ?? 1,
          location: body.location || "",
          condition: body.condition || "unknown",
          createdAt: new Date().toISOString(),
        };
        await ddb.send(new PutCommand({ TableName: TABLE_NAME, Item: item }));
        return json(201, item);
      }

      case "PUT /tools/{id}": {
        const body = JSON.parse(event.body || "{}");
        const allowed = ["name", "category", "quantity", "location", "condition"];
        const updates = Object.keys(body).filter((k) => allowed.includes(k));
        if (updates.length === 0) return json(400, { error: "No valid fields to update" });

        const exprNames = {};
        const exprValues = {};
        const setClauses = updates.map((k, i) => {
          exprNames[`#f${i}`] = k;
          exprValues[`:v${i}`] = body[k];
          return `#f${i} = :v${i}`;
        });

        const result = await ddb.send(
          new UpdateCommand({
            TableName: TABLE_NAME,
            Key: { toolId: id },
            UpdateExpression: "SET " + setClauses.join(", "),
            ExpressionAttributeNames: exprNames,
            ExpressionAttributeValues: exprValues,
            ReturnValues: "ALL_NEW",
            ConditionExpression: "attribute_exists(toolId)",
          })
        );
        return json(200, result.Attributes);
      }

      case "DELETE /tools/{id}": {
        await ddb.send(
          new DeleteCommand({
            TableName: TABLE_NAME,
            Key: { toolId: id },
            ConditionExpression: "attribute_exists(toolId)",
          })
        );
        return json(204, {});
      }

      default:
        return json(404, { error: "Route not found" });
    }
  } catch (err) {
    if (err.name === "ConditionalCheckFailedException") {
      return json(404, { error: "Tool not found" });
    }
    console.error(err);
    return json(500, { error: "Internal server error" });
  }
};
