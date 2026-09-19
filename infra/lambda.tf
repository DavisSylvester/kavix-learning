resource "aws_cloudwatch_log_group" "digest" {
  name              = "/aws/lambda/${local.prefix}"
  retention_in_days = 30
}

resource "aws_lambda_function" "digest" {
  function_name = local.prefix
  role          = aws_iam_role.lambda.arn
  package_type  = "Image"
  image_uri     = "${aws_ecr_repository.digest.repository_url}:latest"
  timeout       = 300
  memory_size   = 1024

  environment {
    variables = {
      DATA_BUCKET          = aws_s3_bucket.data.id
      GOOGLE_CLIENT_ID     = var.google_client_id
      GOOGLE_CLIENT_SECRET = var.google_client_secret
      GOOGLE_REDIRECT_URI  = var.google_redirect_uri
      GOOGLE_REFRESH_TOKEN = var.google_refresh_token
      TELEGRAM_BOT_TOKEN   = var.telegram_bot_token
      TELEGRAM_CHAT_ID     = var.telegram_chat_id
      ANTHROPIC_API_KEY    = var.anthropic_api_key
      RESEND_API_KEY       = var.resend_api_key
      EMAIL_FROM           = var.email_from
      EMAIL_TO             = var.email_to
      TZ                   = "America/Chicago"
      LOG_LEVEL            = "info"
    }
  }

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.digest.name
  }

  depends_on = [
    aws_iam_role_policy_attachment.lambda_logs,
    aws_cloudwatch_log_group.digest,
  ]
}
