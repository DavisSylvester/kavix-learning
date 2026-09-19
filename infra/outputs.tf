output "ecr_repository_url" {
  value       = aws_ecr_repository.digest.repository_url
  description = "ECR repository URL for docker push"
}

output "lambda_function_name" {
  value       = aws_lambda_function.digest.function_name
  description = "Lambda function name"
}

output "s3_bucket" {
  value       = aws_s3_bucket.data.id
  description = "S3 bucket for persistent data"
}

output "schedule" {
  value       = "${aws_scheduler_schedule.digest_daily.schedule_expression} (${aws_scheduler_schedule.digest_daily.schedule_expression_timezone})"
  description = "EventBridge schedule"
}
