// Fill these in with the values from:
// aws cloudformation describe-stacks --stack-name tool-inventory-poc --query "Stacks[0].Outputs" --output table
const CONFIG = {
  REGION: "us-east-1",              // Region output
  USER_POOL_CLIENT_ID: "",          // UserPoolClientId output
  API_URL: "",                      // ApiUrl output, e.g. https://xxxx.execute-api.us-east-1.amazonaws.com
};
