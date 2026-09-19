resource "aws_scheduler_schedule" "digest_daily" {
  name       = "${local.prefix}-daily"
  group_name = "default"

  schedule_expression          = "cron(0 4 * * ? *)"
  schedule_expression_timezone = "America/Chicago"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = aws_lambda_function.digest.arn
    role_arn = aws_iam_role.scheduler.arn

    retry_policy {
      maximum_retry_attempts       = 2
      maximum_event_age_in_seconds = 3600
    }
  }
}
