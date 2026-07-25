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

## Wishlist endpoints (tools you want/are watching)
Separate resource, same API and same `x-api-key` auth. Base path: `/wishlist`.

**Fields:**
- `toolName` (required)
- `brand`
- `model`
- `currentPrice`
- `category` — one of: `drill`, `saw`, `blade`, `drill-attachment`, `bits`, `drill-bits`, `sockets`, `wrench`, `ratchet`, `electrical`, `general` (defaults to `general`)
- `watchUrls` — array of URLs where you're watching the price/listing
- `youtubeReviewUrls` — array of YouTube review links
- `reviewWebsites` — array of review site links
- `notes`

```
# Create a wishlist item
curl -X POST https://YOUR-API-URL/wishlist \
  -H "x-api-key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "toolName": "Impact Driver",
    "brand": "Milwaukee",
    "model": "2853-20",
    "currentPrice": 129.00,
    "category": "drill",
    "watchUrls": ["https://www.homedepot.com/example"],
    "youtubeReviewUrls": ["https://youtube.com/watch?v=example"],
    "reviewWebsites": ["https://www.protoolreviews.com/example"],
    "notes": "Wait for Black Friday pricing"
  }'

# List all wishlist items
curl https://YOUR-API-URL/wishlist -H "x-api-key: $API_KEY"

# Get one
curl https://YOUR-API-URL/wishlist/ITEM_ID -H "x-api-key: $API_KEY"

# Update (e.g. price dropped)
curl -X PUT https://YOUR-API-URL/wishlist/ITEM_ID \
  -H "x-api-key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"currentPrice": 99.00}'

# Delete (e.g. you bought it)
curl -X DELETE https://YOUR-API-URL/wishlist/ITEM_ID -H "x-api-key: $API_KEY"
```

## Login portal (Cognito-backed)
Adds real user accounts on top of the existing API. **This changes how `/tools` and `/wishlist`
are protected** — they now require a logged-in user's token instead of the shared `x-api-key`.
(The API key authorizer is still deployed but unused by default; `/auth/login` remains public.)

**What's included:**
- **Amazon Cognito User Pool** — handles secure password storage (never stored in plaintext,
  Cognito hashes and salts internally), email verification, and forgot-password codes.
- **Password policy**: min 10 characters, upper/lower/number/symbol required.
- **Hard lockout**: a custom `/auth/login` endpoint (Lambda) tracks failed attempts per user in
  DynamoDB. After 5 failed attempts, the account is locked for 15 minutes (configurable via the
  `MAX_ATTEMPTS` / `LOCKOUT_MINUTES` environment variables on `LoginFunction` in `template.yaml`).
  This is on top of Cognito's own throttling — Cognito alone only slows repeated attempts, it
  doesn't hard-lock, so this fills that gap.
- **5 static pages** in `web/`: `login.html`, `signup.html`, `confirm.html` (email verification
  code), `forgot-password.html` (request + reset in one flow), `tools.html` (protected — shows
  Inventory and Wishlist in tabs, with add/edit/delete).

### 1. Deploy the backend changes
```
sam build
sam deploy --guided
```
Same stack name (`tool-inventory-poc`), same `ApiKeyValue` as before. This adds the Cognito
User Pool, the login Lambda, and switches `/tools` + `/wishlist` over to Cognito auth.

**Note:** your existing Bruno requests for `/tools` and `/wishlist` will start returning 401,
since those routes no longer accept `x-api-key`. To keep testing via Bruno, call
`POST {{baseUrl}}/auth/login` with a JSON body of `{"username": "...", "password": "..."}`,
copy the `accessToken` from the response, and use `Authorization: Bearer <token>` instead of
`x-api-key` on your other requests.

### 2. Fill in the frontend config
After deploy, get your outputs:
```
aws cloudformation describe-stacks --stack-name tool-inventory-poc --query "Stacks[0].Outputs" --output table
```
Open `web/config.js` and fill in `REGION`, `USER_POOL_CLIENT_ID`, and `API_URL` from those outputs.

### 3. Host it on S3
```
BUCKET_NAME=tool-inventory-web-$(openssl rand -hex 4)

aws s3 mb s3://$BUCKET_NAME

aws s3 website s3://$BUCKET_NAME --index-document login.html

aws s3api put-public-access-block --bucket $BUCKET_NAME --public-access-block-configuration \
  "BlockPublicAcls=false,IgnorePublicAcls=false,BlockPublicPolicy=false,RestrictPublicBuckets=false"

cat > /tmp/bucket-policy.json << EOF
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "PublicRead",
    "Effect": "Allow",
    "Principal": "*",
    "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::$BUCKET_NAME/*"
  }]
}
EOF
aws s3api put-bucket-policy --bucket $BUCKET_NAME --policy file:///tmp/bucket-policy.json

aws s3 sync web/ s3://$BUCKET_NAME --exclude ".DS_Store"

echo "Your site: http://$BUCKET_NAME.s3-website-$(aws configure get region).amazonaws.com/login.html"
```

This makes the site publicly reachable at that URL — anyone with the link can view the login
page, but they can't get past it without a valid account, and account creation still requires
verifying a real email address. For a personal POC this is a reasonable tradeoff; if you want
it fully private later, that's a job for CloudFront + signed cookies or a Cognito-gated
distribution, which we can add on top of this.

### 4. Try it
Visit the site URL, click **Create an account**, verify the email code Cognito sends you,
sign in, and you should land on the Tools page with both tabs ready to use.

### Redeploying frontend changes later
Anytime you edit files in `web/`, just re-run the `aws s3 sync web/ s3://$BUCKET_NAME` command.

## Deploying via GitHub Actions (CI/CD)
Instead of running `sam deploy` by hand, pushes to `main` will build and deploy automatically —
backend first, then the frontend synced to S3. Uses **OIDC**: GitHub proves its identity to AWS
for each run and gets temporary credentials, so no AWS access keys are stored in GitHub at all.

### 1. Create an OIDC trust between GitHub and AWS (one-time, run on your Mac)
```
# Get your AWS account ID
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)

# Create the OIDC identity provider (skip this if you've used GitHub Actions with AWS before —
# run `aws iam list-open-id-connect-providers` first to check)
aws iam create-open-id-connect-provider \
  --url https://token.actions.githubusercontent.com \
  --client-id-list sts.amazonaws.com \
  --thumbprint-list 6938fd4d98bab03faadb97b34396831e3780aea1
```

### 2. Create the deploy role
Replace `YOUR_GITHUB_USERNAME` below with your actual username:
```
cat > /tmp/trust-policy.json << EOF
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": {
      "Federated": "arn:aws:iam::${ACCOUNT_ID}:oidc-provider/token.actions.githubusercontent.com"
    },
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Condition": {
      "StringEquals": { "token.actions.githubusercontent.com:aud": "sts.amazonaws.com" },
      "StringLike": { "token.actions.githubusercontent.com:sub": "repo:YOUR_GITHUB_USERNAME/tool-inventory:*" }
    }
  }]
}
EOF

aws iam create-role \
  --role-name github-actions-tool-inventory \
  --assume-role-policy-document file:///tmp/trust-policy.json

# POC-level convenience — same tradeoff as your fin-cli user; scope this down before
# using this pattern on anything beyond a personal project.
aws iam attach-role-policy \
  --role-name github-actions-tool-inventory \
  --policy-arn arn:aws:iam::aws:policy/AdministratorAccess

aws iam get-role --role-name github-actions-tool-inventory --query "Role.Arn" --output text
```
Copy the role ARN that prints — you'll need it in step 4.

### 3. Create the S3 bucket for the frontend (if you haven't already)
```
BUCKET_NAME=tool-inventory-web-$(openssl rand -hex 4)
echo "Bucket name: $BUCKET_NAME"   # save this — you'll need it in step 4

aws s3 mb s3://$BUCKET_NAME
aws s3 website s3://$BUCKET_NAME --index-document login.html
aws s3api put-public-access-block --bucket $BUCKET_NAME --public-access-block-configuration \
  "BlockPublicAcls=false,IgnorePublicAcls=false,BlockPublicPolicy=false,RestrictPublicBuckets=false"

cat > /tmp/bucket-policy.json << EOF
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "PublicRead", "Effect": "Allow", "Principal": "*",
    "Action": "s3:GetObject", "Resource": "arn:aws:s3:::$BUCKET_NAME/*"
  }]
}
EOF
aws s3api put-bucket-policy --bucket $BUCKET_NAME --policy file:///tmp/bucket-policy.json
```

### 4. Add secrets and variables in GitHub
Go to your repo on GitHub → **Settings** → **Secrets and variables** → **Actions**.

**Secrets** tab → **New repository secret**, add two:
| Name | Value |
|---|---|
| `AWS_ROLE_ARN` | the role ARN from step 2 |
| `API_KEY_VALUE` | your existing API key (the same one from your first deploy) |

**Variables** tab → **New repository variable**, add two:
| Name | Value |
|---|---|
| `AWS_REGION` | `us-east-1` |
| `S3_BUCKET_NAME` | the bucket name from step 3 |

### 5. Push and watch it run
```
cd ~/Downloads/tool-inventory
git add .
git commit -m "Add GitHub Actions CI/CD pipeline"
git push
```
On GitHub, go to the **Actions** tab of your repo — you'll see the workflow running. It builds
the SAM app, deploys the stack, reads the fresh outputs, generates `web/config.js` from them,
and syncs `web/` to your S3 bucket. Click into the run to watch each step's logs live.

From now on, any push to `main` redeploys both backend and frontend automatically — that's the
whole point of CI/CD: you `git push` and the pipeline does the rest.

## Tearing it down later
```
sam delete
```
This removes the Lambda, API Gateway, and DynamoDB table — no leftover costs.

## Adding Route 53 later
Once you register a domain, come back and I'll add a custom domain mapping
(ACM certificate + API Gateway custom domain + Route 53 alias record) on top
of this same stack.
