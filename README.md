# Tool Inventory POC — Deploy Guide (from your phone)

Stack: Lambda (Node.js) + API Gateway (HTTP API) + DynamoDB, deployed with AWS SAM.
No servers to manage, scales to zero, costs pennies at POC volume.

## 1. Open AWS CloudShell (no install needed)
On your phone's browser:
1. Go to the AWS Console and sign in.
2. Search "CloudShell" in the top search bar and open it.
   (It's a terminal that runs in your browser, with AWS CLI and SAM CLI pre-installed.)

## 2. Get the project files into CloudShell
Easiest on mobile: upload the zip.
1. In CloudShell, click the **Actions** menu (top right) → **Upload file**.
2. Upload `tool-inventory.zip` (attached below).
3. Then run:
   ```
   unzip tool-inventory.zip -d tool-inventory
   cd tool-inventory
   ```

## 3. Generate an API key
This is the secret clients will need to call your API. Generate one in CloudShell:
```
openssl rand -hex 24
```
Copy the output somewhere safe — you'll enter it in the next step and need it for every request.

## 4. Build and deploy
```
sam build
sam deploy --guided
```
When prompted:
- **Stack Name**: `tool-inventory-poc`
- **AWS Region**: pick your preferred region (e.g. `us-east-1`)
- **Parameter ApiKeyValue**: paste the key you generated in step 3
- **Confirm changes before deploy**: Y
- **Allow SAM CLI IAM role creation**: Y
- Save arguments to config file: **N** (recommended — this avoids writing your API key to a plaintext config file; you'll just re-paste it on future deploys)

Deployment takes 1–3 minutes. At the end, SAM prints an **ApiUrl** output — that's your live API base URL.

## 5. Test it
Every request now needs the `x-api-key` header, or you'll get a 401.
```
export API_KEY="paste-your-key-here"

# Create a tool
curl -X POST https://YOUR-API-URL/tools \
  -H "x-api-key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name":"Cordless Drill","category":"power tools","quantity":2,"location":"garage shelf 3"}'

# List tools
curl https://YOUR-API-URL/tools -H "x-api-key: $API_KEY"

# Get one (use the toolId returned above)
curl https://YOUR-API-URL/tools/TOOL_ID -H "x-api-key: $API_KEY"

# Update
curl -X PUT https://YOUR-API-URL/tools/TOOL_ID \
  -H "x-api-key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"quantity":3}'

# Delete
curl -X DELETE https://YOUR-API-URL/tools/TOOL_ID -H "x-api-key: $API_KEY"
```

**Note on this POC's auth:** this is a single shared secret suitable for a POC or personal use
(no per-user identity, no key rotation, no revocation). For anything beyond a POC — multiple
users, production data — swap this for Amazon Cognito or per-client keys via Secrets Manager,
and I can help set that up when you're ready.

## Tearing it down later
```
sam delete
```
This removes the Lambda, API Gateway, and DynamoDB table — no leftover costs.

## Adding Route 53 later
Once you register a domain, come back and I'll add a custom domain mapping
(ACM certificate + API Gateway custom domain + Route 53 alias record) on top
of this same stack.
# tool-inventory
