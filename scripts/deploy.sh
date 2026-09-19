#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
INFRA_DIR="$PROJECT_ROOT/infra"

# Get outputs from Terraform
cd "$INFRA_DIR"
ECR_URL=$(terraform output -raw ecr_repository_url)
REGION=$(terraform output -raw -state=terraform.tfstate 2>/dev/null || echo "us-east-1")
FUNCTION_NAME=$(terraform output -raw lambda_function_name)

ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
ECR_REGISTRY="$ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com"

echo "=== Building Docker image ==="
cd "$PROJECT_ROOT"
docker build -t "$ECR_URL:latest" .

echo "=== Logging into ECR ==="
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$ECR_REGISTRY"

echo "=== Pushing image ==="
docker push "$ECR_URL:latest"

echo "=== Updating Lambda function ==="
aws lambda update-function-code \
  --function-name "$FUNCTION_NAME" \
  --image-uri "$ECR_URL:latest" \
  --region "$REGION" \
  --no-cli-pager

echo ""
echo "=== Deploy complete ==="
echo "Function: $FUNCTION_NAME"
echo "Image:    $ECR_URL:latest"
echo ""
echo "Test with: aws lambda invoke --function-name $FUNCTION_NAME /dev/stdout"
