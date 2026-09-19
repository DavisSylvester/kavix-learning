variable "aws_region" {
  type    = string
  default = "us-east-1"
}

# ── Google OAuth 2.0 ──

variable "google_client_id" {
  type      = string
  sensitive = true
}

variable "google_client_secret" {
  type      = string
  sensitive = true
}

variable "google_redirect_uri" {
  type    = string
  default = "http://localhost:3456"
}

variable "google_refresh_token" {
  type      = string
  sensitive = true
}

# ── Telegram ──

variable "telegram_bot_token" {
  type      = string
  sensitive = true
}

variable "telegram_chat_id" {
  type = string
}

# ── Anthropic ──

variable "anthropic_api_key" {
  type      = string
  sensitive = true
}

# ── Resend Email (optional) ──

variable "resend_api_key" {
  type      = string
  default   = ""
  sensitive = true
}

variable "email_from" {
  type    = string
  default = ""
}

variable "email_to" {
  type    = string
  default = ""
}
